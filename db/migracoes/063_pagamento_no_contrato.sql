-- 063: pagamento e nota fiscal registrados no contrato, com a medição como vínculo opcional.
--
-- O CiviObras controla pagamentos feitos pela empresa nos próprios sistemas; ele não paga nada.
-- Até aqui o pagamento só existia preso a uma medição aprovada, com nota fiscal antes. Agora:
-- - pagamento e nota fiscal pertencem ao contrato; a medição é um vínculo opcional (adiantamento,
--   parcela fixa, fornecimento e contrato sem planilha também entram);
-- - o pagamento guarda a empresa que recebeu, o mês de referência, a nota fiscal que ele quita,
--   observação e comprovantes;
-- - pagamento continua sem alteração nem exclusão; o erro se corrige por estorno, um lançamento
--   negativo ligado ao original. As somas de pagamento já ficam líquidas do estorno.
-- Os registros existentes recebem o contrato pela medição e continuam valendo como estão.

-- ---------------------------------------------------------------------------
-- Pagamento
-- ---------------------------------------------------------------------------
alter table pagamento
  add column contrato_id uuid references contrato(id),
  add column empresa_id uuid references empresa(id),
  add column referencia text check (referencia ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  add column observacao text,
  add column estorno_de uuid references pagamento(id),
  add column estorno_motivo text;

alter table pagamento disable trigger pagamento_sem_alteracao;
update pagamento p set contrato_id = m.contrato_id, empresa_id = k.empresa_id, referencia = to_char(m.periodo_fim, 'YYYY-MM')
  from medicao m join contrato k on k.id = m.contrato_id where m.id = p.medicao_id;
alter table pagamento enable trigger pagamento_sem_alteracao;

alter table pagamento alter column contrato_id set not null, alter column medicao_id drop not null;
alter table pagamento drop constraint pagamento_valor_check;
alter table pagamento add constraint pagamento_valor_ou_estorno check (
  (estorno_de is null and valor > 0 and estorno_motivo is null)
  or (estorno_de is not null and valor < 0 and coalesce(btrim(estorno_motivo), '') <> ''));
create unique index pagamento_um_estorno on pagamento (estorno_de) where estorno_de is not null;
create index pagamento_por_contrato on pagamento (contrato_id, data);

comment on column pagamento.medicao_id is 'Medição que o pagamento quita, quando houver. Opcional: adiantamento, parcela e fornecimento não têm medição.';
comment on column pagamento.referencia is 'Mês de referência do pagamento (AAAA-MM), informado por quem registra.';
comment on column pagamento.estorno_de is 'Lançamento de estorno: valor negativo igual ao do pagamento original, com o motivo.';

-- ---------------------------------------------------------------------------
-- Nota fiscal
-- ---------------------------------------------------------------------------
alter table nota_fiscal add column contrato_id uuid references contrato(id), add column observacao text;
update nota_fiscal n set contrato_id = m.contrato_id from medicao m where m.id = n.medicao_id;
alter table nota_fiscal alter column contrato_id set not null, alter column medicao_id drop not null;
create unique index nota_fiscal_numero_no_contrato on nota_fiscal (contrato_id, upper(btrim(numero))) where medicao_id is null;
create index nota_fiscal_por_contrato on nota_fiscal (contrato_id, data);

alter table pagamento add column nota_fiscal_id uuid references nota_fiscal(id);
comment on column pagamento.nota_fiscal_id is 'Nota fiscal que o pagamento quita, quando informada.';

-- ---------------------------------------------------------------------------
-- Comprovantes e documentos do pagamento
-- ---------------------------------------------------------------------------
create table pagamento_anexo (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  pagamento_id uuid not null references pagamento(id),
  nome_arquivo text not null check (btrim(nome_arquivo) <> ''),
  mime text not null,
  tamanho int not null check (tamanho > 0),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  conteudo bytea,
  arquivo text,
  enviado_por uuid references usuario(id),
  enviado_em timestamptz not null default now(),
  check ((conteudo is null) <> (arquivo is null))
);
create index pagamento_anexo_por_pagamento on pagamento_anexo (pagamento_id);
alter table pagamento_anexo enable row level security;
alter table pagamento_anexo force row level security;
create policy pagamento_anexo_por_orgao on pagamento_anexo using (orgao_id = ctx_orgao()) with check (orgao_id = ctx_orgao());
create trigger pagamento_anexo_sem_alteracao before update on pagamento_anexo for each row execute function proibir_alteracao();
create trigger pagamento_anexo_sem_exclusao before delete on pagamento_anexo for each row execute function proibir_exclusao();
create trigger pagamento_anexo_auditoria after insert on pagamento_anexo for each row execute function auditar();

-- ---------------------------------------------------------------------------
-- Regras do registro
-- ---------------------------------------------------------------------------
create or replace function validar_pagamento() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  m medicao%rowtype;
  k contrato%rowtype;
  o pagamento%rowtype;
  n nota_fiscal%rowtype;
  pago numeric;
begin
  -- Contrato pela medição, para quem ainda grava só a medição.
  if new.contrato_id is null and new.medicao_id is not null then
    select contrato_id into new.contrato_id from medicao where id = new.medicao_id;
  end if;
  select * into k from contrato where id = new.contrato_id for update;
  if k.id is null then
    raise exception 'Contrato não encontrado.' using errcode = 'P0001';
  end if;
  if k.regime = 'direta' then
    raise exception 'Execução direta não tem pagamento à contratada.' using errcode = 'P0001';
  end if;
  if k.situacao = 'rascunho' then
    raise exception 'Contrato em rascunho ainda não recebe nota fiscal nem pagamento.' using errcode = 'P0001';
  end if;

  if new.medicao_id is not null then
    select * into m from medicao where id = new.medicao_id for update;
    if m.contrato_id is distinct from new.contrato_id then
      raise exception 'A medição escolhida é de outro contrato.' using errcode = 'P0001';
    end if;
    if m.situacao <> 'aprovada' then
      raise exception 'Só medição aprovada recebe nota fiscal e pagamento.' using errcode = 'P0001';
    end if;
  end if;

  if tg_table_name = 'pagamento' then
    if new.empresa_id is null then new.empresa_id := k.empresa_id; end if;

    if new.estorno_de is not null then
      select * into o from pagamento where id = new.estorno_de for update;
      if o.id is null or o.contrato_id <> new.contrato_id or o.estorno_de is not null then
        raise exception 'Pagamento a estornar não encontrado.' using errcode = 'P0001';
      end if;
      if new.valor <> -o.valor or new.medicao_id is distinct from o.medicao_id or new.nota_fiscal_id is distinct from o.nota_fiscal_id then
        raise exception 'O estorno repete o pagamento original com o valor negativo.' using errcode = 'P0001';
      end if;
      if new.data < o.data then
        raise exception 'O estorno não pode ser anterior ao pagamento.' using errcode = 'P0001';
      end if;
      return new;
    end if;

    if new.nota_fiscal_id is not null then
      select * into n from nota_fiscal where id = new.nota_fiscal_id;
      if n.contrato_id is distinct from new.contrato_id then
        raise exception 'A nota fiscal escolhida é de outro contrato.' using errcode = 'P0001';
      end if;
    end if;

    if new.medicao_id is not null then
      select coalesce(sum(valor), 0) into pago from pagamento where medicao_id = new.medicao_id;
      if pago + new.valor > m.valor_liquido then
        raise exception 'O pagamento passa do valor líquido a pagar (saldo de R$ %).',
          moeda_br(m.valor_liquido - pago) using errcode = 'P0001';
      end if;
    end if;
  end if;
  return new;
end $$;

-- Contrato da nota e do pagamento não muda depois de gravado.
create or replace function manter_contrato_do_lancamento() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.contrato_id is distinct from old.contrato_id or new.medicao_id is distinct from old.medicao_id then
    raise exception 'O contrato e a medição de uma nota fiscal não mudam depois de registrados.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger nota_fiscal_contrato_fixo before update on nota_fiscal for each row execute function manter_contrato_do_lancamento();

-- Linha do tempo da obra: pagamento e estorno registrados.
create or replace function evento_pagamento() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare k contrato%rowtype;
begin
  select * into k from contrato where id = new.contrato_id;
  if k.obra_id is not null then
    insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
    values (new.orgao_id, k.obra_id, 'contrato',
            case when new.estorno_de is null then 'Pagamento de R$ ' || moeda_br(new.valor) || ' registrado no contrato ' || k.numero || '.'
                 else 'Estorno de R$ ' || moeda_br(-new.valor) || ' no contrato ' || k.numero || ': ' || new.estorno_motivo end,
            ctx_usuario(), 'contrato', k.id);
  end if;
  return new;
end $$;
create trigger pagamento_evento after insert on pagamento for each row execute function evento_pagamento();
