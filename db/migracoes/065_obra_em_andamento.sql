-- 065: obra que já estava em andamento quando entrou no sistema.
--
-- A obra existente entra sem refazer orçamento, cotação ou contratação. O que aconteceu antes
-- fica registrado como saldo inicial, numa data de corte:
-- - na obra: o percentual físico já executado;
-- - em cada contrato: o valor já medido e aprovado (vira a "medição inicial") e o já pago.
-- Depois da data de corte, tudo segue pelos registros normais.

alter table obra add column if not exists inicio_no_sistema date;
alter table obra add column if not exists executado_inicial_pct numeric(7,4)
  check (executado_inicial_pct is null or (executado_inicial_pct >= 0 and executado_inicial_pct <= 100));

alter table medicao add column if not exists inicial boolean not null default false;
create unique index if not exists medicao_uma_inicial on medicao (contrato_id) where inicial;
alter table pagamento add column if not exists inicial boolean not null default false;

create table if not exists contrato_saldo_inicial (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  contrato_id uuid not null unique references contrato(id),
  data_corte date not null,
  executado_pct numeric(7,4) check (executado_pct is null or (executado_pct >= 0 and executado_pct <= 100)),
  medido_valor numeric(16,2) not null default 0 check (medido_valor >= 0),
  pago_valor numeric(16,2) not null default 0 check (pago_valor >= 0),
  medicao_id uuid references medicao(id),
  observacao text,
  criado_por uuid references usuario(id),
  criado_em timestamptz not null default now()
);
alter table contrato_saldo_inicial enable row level security;
alter table contrato_saldo_inicial force row level security;
drop policy if exists contrato_saldo_inicial_por_orgao on contrato_saldo_inicial;
create policy contrato_saldo_inicial_por_orgao on contrato_saldo_inicial using (orgao_id = ctx_orgao()) with check (orgao_id = ctx_orgao());
drop trigger if exists contrato_saldo_inicial_carimbo on contrato_saldo_inicial;
create trigger contrato_saldo_inicial_carimbo before insert on contrato_saldo_inicial for each row execute function carimbar();
drop trigger if exists contrato_saldo_inicial_auditoria on contrato_saldo_inicial;
create trigger contrato_saldo_inicial_auditoria after insert on contrato_saldo_inicial for each row execute function auditar();
drop trigger if exists contrato_saldo_inicial_sem_exclusao on contrato_saldo_inicial;
create trigger contrato_saldo_inicial_sem_exclusao before delete on contrato_saldo_inicial for each row execute function proibir_exclusao();
drop trigger if exists contrato_saldo_inicial_sem_alteracao on contrato_saldo_inicial;
create trigger contrato_saldo_inicial_sem_alteracao before update on contrato_saldo_inicial for each row execute function proibir_alteracao();

-- O saldo inicial só entra num contrato vigente que ainda não tem medição nem pagamento,
-- com a data de corte entre a assinatura e hoje.
create or replace function validar_saldo_inicial() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare k contrato%rowtype;
begin
  select * into k from contrato where id = new.contrato_id;
  if k.situacao is distinct from 'vigente' then
    raise exception 'O saldo inicial é registrado em contrato vigente.' using errcode = 'P0001';
  end if;
  if new.data_corte > hoje_local() then
    raise exception 'A data de corte não pode ser futura.' using errcode = 'P0001';
  end if;
  if k.data_assinatura is not null and new.data_corte < k.data_assinatura then
    raise exception 'A data de corte não pode ser anterior à assinatura do contrato.' using errcode = 'P0001';
  end if;
  if exists (select 1 from medicao m where m.contrato_id = k.id and not m.inicial and m.situacao <> 'cancelada')
     or exists (select 1 from pagamento p where p.contrato_id = k.id and not p.inicial) then
    raise exception 'O contrato já tem medições ou pagamentos registrados. O saldo inicial vale só para o que aconteceu antes.' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists contrato_saldo_inicial_valida on contrato_saldo_inicial;
create trigger contrato_saldo_inicial_valida before insert on contrato_saldo_inicial for each row execute function validar_saldo_inicial();

-- A obra em andamento passa direto a "em execução": orçamento, contratação, ordem de serviço e ART
-- aconteceram fora do sistema. Vale uma vez, antes de qualquer execução registrada.
create or replace function registrar_obra_em_andamento(p_obra uuid, p_data date, p_executado numeric, p_documento text)
returns void language plpgsql set search_path = public, pg_temp as $$
declare o obra%rowtype;
begin
  select * into o from obra where id = p_obra for update;
  if not found then
    raise exception 'Obra não encontrada.' using errcode = 'P0001';
  end if;
  if o.situacao not in ('em_estudo', 'orcada', 'licitada', 'contratada') then
    raise exception 'A obra já passou do início da execução.' using errcode = 'P0001';
  end if;
  if p_data is null or p_data > hoje_local() then
    raise exception 'Informe a data de corte (até hoje).' using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_documento), '') = '' then
    raise exception 'Informe o documento que comprova a execução em andamento.' using errcode = 'P0001';
  end if;
  perform set_config('app.mudando_situacao', 'sim', true);
  update obra set situacao = 'em_execucao', inicio_no_sistema = p_data, executado_inicial_pct = p_executado where id = o.id;
  perform set_config('app.mudando_situacao', '', true);

  insert into obra_mudanca_situacao (orgao_id, obra_id, de, para, documento, justificativa, usuario_id)
  values (o.orgao_id, o.id, o.situacao, 'em_execucao', btrim(p_documento), 'Obra já em andamento quando entrou no sistema.', ctx_usuario());

  insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id)
  values (o.orgao_id, o.id, 'situacao',
          'Obra registrada em andamento, com corte em ' || to_char(p_data, 'DD/MM/YYYY')
          || case when p_executado is not null then ' e ' || replace(trim_scale(p_executado)::text, '.', ',') || '% já executado' else '' end
          || '. Documento: ' || btrim(p_documento), ctx_usuario());
end $$;
