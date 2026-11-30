-- Escolha da contratada a partir do orçamento aprovado, por um de três caminhos:
-- seleção (várias propostas comparadas), contratação direta (uma proposta com fundamento)
-- e processo externo (resultado de procedimento feito fora do sistema).
-- O resultado autorizado alimenta o contrato: empresa, preços e prazo vêm da proposta aceita.
create table contratacao (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  obra_id uuid not null references obra(id),
  orcamento_id uuid not null references orcamento(id),
  numero integer not null,
  caminho text not null check (caminho in ('selecao', 'direta', 'externo')),
  objeto text not null check (btrim(objeto) <> ''),
  criterio text not null default 'menor_preco' check (criterio in ('menor_preco', 'maior_desconto')),
  -- Contratação direta
  hipotese text,
  fundamento text,
  justificativa_preco text,
  razao_escolha text,
  -- Processo externo
  processo_externo text,
  modalidade_externa text,
  data_resultado date,
  documento text,
  situacao text not null default 'em_analise' check (situacao in ('em_analise', 'autorizada', 'cancelada')),
  vencedora_id uuid,
  justificativa text,
  autorizado_por uuid references usuario(id),
  autorizado_em timestamptz,
  motivo_cancelamento text,
  criado_por uuid references usuario(id),
  criado_em timestamptz not null default now(),
  alterado_por uuid references usuario(id),
  alterado_em timestamptz,
  unique (orgao_id, numero),
  check (situacao <> 'autorizada' or (vencedora_id is not null and autorizado_por is not null and autorizado_em is not null)),
  check (situacao <> 'cancelada' or btrim(coalesce(motivo_cancelamento, '')) <> ''),
  check (situacao <> 'autorizada' or caminho <> 'direta' or
         (btrim(coalesce(hipotese, '')) <> '' and btrim(coalesce(fundamento, '')) <> ''
          and btrim(coalesce(justificativa_preco, '')) <> '' and btrim(coalesce(razao_escolha, '')) <> '')),
  check (situacao <> 'autorizada' or caminho <> 'externo' or (btrim(coalesce(processo_externo, '')) <> '' and data_resultado is not null))
);
create index contratacao_por_orcamento on contratacao (orcamento_id);
create index contratacao_por_obra on contratacao (obra_id);
-- Um resultado em andamento ou autorizado por orçamento.
create unique index contratacao_uma_ativa on contratacao (orcamento_id) where situacao <> 'cancelada';

create table contratacao_proposta (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  contratacao_id uuid not null references contratacao(id),
  empresa_id uuid not null references empresa(id),
  forma text not null default 'desconto' check (forma in ('desconto', 'itens')),
  desconto numeric(9,4) not null default 0 check (desconto > -100 and desconto < 100),
  valor_total numeric(16,2) not null default 0 check (valor_total >= 0),
  prazo_dias integer check (prazo_dias > 0 and prazo_dias <= 3650),
  validade date,
  recebida_em date,
  observacao text,
  situacao text not null default 'classificada' check (situacao in ('classificada', 'desclassificada')),
  motivo text,
  criado_por uuid references usuario(id),
  criado_em timestamptz not null default now(),
  alterado_por uuid references usuario(id),
  alterado_em timestamptz,
  unique (contratacao_id, empresa_id),
  check (situacao <> 'desclassificada' or btrim(coalesce(motivo, '')) <> '')
);
create index contratacao_proposta_por_contratacao on contratacao_proposta (contratacao_id);
alter table contratacao add constraint contratacao_vencedora_fk foreign key (vencedora_id) references contratacao_proposta(id);

create table contratacao_proposta_item (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  proposta_id uuid not null references contratacao_proposta(id) on delete cascade,
  orcamento_item_id uuid not null references orcamento_item(id),
  preco_unitario numeric(16,2) not null check (preco_unitario >= 0),
  unique (proposta_id, orcamento_item_id)
);

-- Origem do contrato e a proposta que o alimentou.
alter table contrato add column origem text not null default 'orcamento' check (origem in ('orcamento', 'selecao', 'direta', 'externo'));
alter table contrato add column contratacao_id uuid references contratacao(id);
alter table contrato add column proposta_id uuid references contratacao_proposta(id);
alter table contrato add column justificativa_diferencas text;
alter table contrato add constraint contrato_origem_com_proposta check ((origem = 'orcamento') = (contratacao_id is null) and (contratacao_id is null) = (proposta_id is null));

-- Reunião de formalização (opcional), com as pendências que saem dela.
create table reuniao_formalizacao (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  contrato_id uuid not null references contrato(id),
  data date not null,
  local text,
  participantes text not null check (btrim(participantes) <> ''),
  pauta text,
  ata text,
  criado_por uuid references usuario(id),
  criado_em timestamptz not null default now(),
  alterado_por uuid references usuario(id),
  alterado_em timestamptz
);
create index reuniao_formalizacao_por_contrato on reuniao_formalizacao (contrato_id, data);

create table reuniao_pendencia (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  reuniao_id uuid not null references reuniao_formalizacao(id),
  descricao text not null check (btrim(descricao) <> ''),
  responsavel text,
  prazo date,
  resolvida_em timestamptz,
  resolvida_por uuid references usuario(id),
  criado_por uuid references usuario(id),
  criado_em timestamptz not null default now(),
  alterado_por uuid references usuario(id),
  alterado_em timestamptz
);
create index reuniao_pendencia_por_reuniao on reuniao_pendencia (reuniao_id);

do $$
declare t text;
begin
  foreach t in array array['contratacao', 'contratacao_proposta', 'contratacao_proposta_item', 'reuniao_formalizacao', 'reuniao_pendencia'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('create policy %I on %I using (orgao_id = ctx_orgao()) with check (orgao_id = ctx_orgao())', t || '_por_orgao', t);
  end loop;
  foreach t in array array['contratacao', 'contratacao_proposta', 'reuniao_formalizacao', 'reuniao_pendencia'] loop
    execute format('create trigger %I before insert or update on %I for each row execute function carimbar()', t || '_carimbo', t);
    execute format('create trigger %I after insert or update on %I for each row execute function auditar()', t || '_auditoria', t);
  end loop;
  foreach t in array array['contratacao', 'reuniao_formalizacao', 'reuniao_pendencia'] loop
    execute format('create trigger %I before delete on %I for each row execute function proibir_exclusao()', t || '_sem_exclusao', t);
  end loop;
end $$;

-- Depois de autorizada ou cancelada, a contratação e as suas propostas não mudam mais.
create function travar_contratacao() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if old.situacao = 'em_analise' then return new; end if;
  -- Depois de autorizado, a única mudança aceita é o cancelamento, com motivo.
  if old.situacao = 'autorizada' and new.situacao = 'cancelada'
     and (to_jsonb(new) - array['situacao', 'motivo_cancelamento', 'alterado_por', 'alterado_em']) = (to_jsonb(old) - array['situacao', 'motivo_cancelamento', 'alterado_por', 'alterado_em']) then
    return new;
  end if;
  raise exception 'Resultado já autorizado ou cancelado não pode ser alterado.' using errcode = 'P0001';
end $$;
-- O nome começa com "z" para rodar depois do carimbo.
create trigger z_contratacao_travada before update on contratacao for each row execute function travar_contratacao();

create function travar_proposta_da_contratacao() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare s text;
begin
  select situacao into s from contratacao where id = coalesce(new.contratacao_id, old.contratacao_id);
  if s <> 'em_analise' then
    raise exception 'Resultado já autorizado ou cancelado: as propostas não podem ser alteradas.' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;
create trigger contratacao_proposta_travada before insert or update or delete on contratacao_proposta
  for each row execute function travar_proposta_da_contratacao();
