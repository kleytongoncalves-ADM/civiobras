-- 041: anexos da cotação e rodada de negociação.
--
-- Anexos: a equipe anexa projeto, especificação ou memorial para os fornecedores, e cada
-- fornecedor anexa catálogo, ficha técnica ou planilha junto da proposta. O arquivo fica no
-- armazenamento (ou no banco, sem armazenamento), com tamanho e SHA-256.
--
-- Rodada de negociação: depois do encerramento, a equipe chama alguns fornecedores que já
-- responderam para melhorar a oferta até um novo prazo. Só eles enviam nova versão; as
-- versões anteriores continuam guardadas e a apuração usa a última.

create table anexo_cotacao (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  solicitacao_id uuid not null references solicitacao_cotacao(id) on delete cascade,
  -- Vazio: anexo da equipe, visível a todos os convidados. Preenchido: anexo do fornecedor.
  convite_id uuid references convite_cotacao(id) on delete cascade,
  nome_arquivo text not null check (btrim(nome_arquivo) <> ''),
  descricao text,
  mime text not null,
  tamanho int not null check (tamanho > 0),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  conteudo bytea,
  arquivo text,
  enviado_por uuid references usuario(id),
  enviado_em timestamptz not null default now(),
  check ((conteudo is null) <> (arquivo is null)),
  check (convite_id is not null or enviado_por is not null)
);
create index anexo_cotacao_por_solicitacao on anexo_cotacao (solicitacao_id, enviado_em);

create table rodada_negociacao (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  solicitacao_id uuid not null references solicitacao_cotacao(id) on delete cascade,
  numero int not null check (numero > 0),
  convites uuid[] not null check (cardinality(convites) > 0),
  prazo timestamptz not null,
  mensagem text not null check (length(btrim(mensagem)) >= 10),
  aberta_por uuid references usuario(id),
  aberta_em timestamptz not null default now(),
  encerrada_em timestamptz,
  unique (solicitacao_id, numero)
);
create unique index rodada_aberta_unica on rodada_negociacao (solicitacao_id) where encerrada_em is null;

alter table anexo_cotacao enable row level security;
alter table anexo_cotacao force row level security;
create policy anexo_cotacao_por_orgao on anexo_cotacao using (orgao_id = ctx_orgao()) with check (orgao_id = ctx_orgao());
alter table rodada_negociacao enable row level security;
alter table rodada_negociacao force row level security;
create policy rodada_negociacao_por_orgao on rodada_negociacao using (orgao_id = ctx_orgao()) with check (orgao_id = ctx_orgao());

-- Anexo da equipe só sai enquanto a solicitação está em elaboração; depois do envio, fica.
create function proteger_anexo_cotacao() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare s situacao_solicitacao;
begin
  select situacao into s from solicitacao_cotacao where id = coalesce(new.solicitacao_id, old.solicitacao_id);
  if tg_op = 'UPDATE' then
    raise exception 'Anexo enviado não muda. Envie um novo arquivo.' using errcode = 'P0001';
  end if;
  if tg_op = 'DELETE' then
    if s is not null and (old.convite_id is not null or s <> 'rascunho') then
      raise exception 'Depois do envio da solicitação, os anexos ficam guardados.' using errcode = 'P0001';
    end if;
    return old;
  end if;
  if s = 'cancelada' then
    raise exception 'Solicitação cancelada não recebe anexos.' using errcode = 'P0001';
  end if;
  if new.convite_id is not null then
    if not exists (select 1 from convite_cotacao where id = new.convite_id and solicitacao_id = new.solicitacao_id) then
      raise exception 'O convite não é desta solicitação.' using errcode = 'P0001';
    end if;
    if s <> 'aberta' then
      raise exception 'O prazo desta cotação terminou.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger anexo_cotacao_protecao before insert or update or delete on anexo_cotacao for each row execute function proteger_anexo_cotacao();

-- Rodada: abre com a solicitação encerrada, só com convidados que responderam; depois só pode ser encerrada.
create function proteger_rodada() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare s record; fora int;
begin
  if tg_op = 'DELETE' then
    raise exception 'Rodada de negociação não é excluída.' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' then
    if old.encerrada_em is not null or new.encerrada_em is null
       or (to_jsonb(new) - 'encerrada_em') is distinct from (to_jsonb(old) - 'encerrada_em') then
      raise exception 'A rodada de negociação só pode ser encerrada.' using errcode = 'P0001';
    end if;
    return new;
  end if;
  select situacao into s from solicitacao_cotacao where id = new.solicitacao_id;
  if s.situacao <> 'encerrada' then
    raise exception 'A rodada de negociação abre depois do encerramento e antes da homologação.' using errcode = 'P0001';
  end if;
  if new.prazo <= now() then
    raise exception 'O prazo da rodada precisa estar no futuro.' using errcode = 'P0001';
  end if;
  select count(*) into fora from unnest(new.convites) x(id)
   where not exists (select 1 from convite_cotacao cv where cv.id = x.id and cv.solicitacao_id = new.solicitacao_id and cv.situacao = 'respondeu');
  if fora > 0 then
    raise exception 'Só fornecedores que enviaram proposta participam da negociação.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger rodada_protecao before insert or update or delete on rodada_negociacao for each row execute function proteger_rodada();

-- Quando a solicitação deixa de estar aberta (prazo vencido, encerramento, cancelamento), a rodada termina junto.
create function encerrar_rodada() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.situacao is distinct from old.situacao and new.situacao <> 'aberta' then
    update rodada_negociacao set encerrada_em = now() where solicitacao_id = new.id and encerrada_em is null;
  end if;
  return new;
end $$;
create trigger solicitacao_encerra_rodada after update on solicitacao_cotacao for each row execute function encerrar_rodada();

-- Proposta: além do prazo, durante uma rodada só os fornecedores chamados enviam nova versão.
create or replace function proteger_proposta() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare s record;
begin
  select sc.id, sc.situacao, sc.prazo into s from convite_cotacao cv join solicitacao_cotacao sc on sc.id = cv.solicitacao_id where cv.id = new.convite_id;
  if s.situacao <> 'aberta' or s.prazo < now() then
    raise exception 'O prazo desta cotação terminou.' using errcode = 'P0001';
  end if;
  if exists (select 1 from rodada_negociacao r where r.solicitacao_id = s.id and r.encerrada_em is null and not (new.convite_id = any(r.convites))) then
    raise exception 'Esta cotação está em rodada de negociação só com os fornecedores chamados.' using errcode = 'P0001';
  end if;
  if new.versao <> (select coalesce(max(versao), 0) + 1 from proposta where convite_id = new.convite_id) then
    raise exception 'Versão de proposta fora de ordem.' using errcode = 'P0001';
  end if;
  return new;
end $$;
