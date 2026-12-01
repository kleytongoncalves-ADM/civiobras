-- 044: encerramento do contrato e liberação da garantia.
--
-- O contrato assinado só muda de situação (proteger_contrato). O termo de encerramento fica numa tabela
-- própria, gravada na mesma transação que passa o contrato a "encerrado". A garantia ganha a data e o
-- documento da liberação, que só podem ser registrados uma vez.

create table if not exists contrato_encerramento (
  id uuid primary key default gen_random_uuid(),
  contrato_id uuid not null unique references contrato(id),
  orgao_id uuid not null references orgao(id),
  data date not null,
  documento text not null check (btrim(documento) <> ''),
  observacao text check (observacao is null or btrim(observacao) <> ''),
  criado_por uuid references usuario(id),
  criado_em timestamptz not null default now()
);
alter table contrato_encerramento enable row level security;
alter table contrato_encerramento force row level security;
drop policy if exists contrato_encerramento_por_orgao on contrato_encerramento;
create policy contrato_encerramento_por_orgao on contrato_encerramento using (orgao_id = ctx_orgao()) with check (orgao_id = ctx_orgao());
drop trigger if exists contrato_encerramento_carimbo on contrato_encerramento;
create trigger contrato_encerramento_carimbo before insert on contrato_encerramento for each row execute function carimbar();
drop trigger if exists contrato_encerramento_auditoria on contrato_encerramento;
create trigger contrato_encerramento_auditoria after insert on contrato_encerramento for each row execute function auditar();
drop trigger if exists contrato_encerramento_sem_exclusao on contrato_encerramento;
create trigger contrato_encerramento_sem_exclusao before delete on contrato_encerramento for each row execute function proibir_exclusao();
drop trigger if exists contrato_encerramento_sem_alteracao on contrato_encerramento;
create trigger contrato_encerramento_sem_alteracao before update on contrato_encerramento for each row execute function proibir_alteracao();

-- O termo só entra com o contrato vigente, a obra recebida em definitivo, sem medição em andamento,
-- sem saldo a pagar e sem tributo retido por recolher. Caução e garantia aparecem como pendência, sem bloquear:
-- a garantia pode ser executada em vez de devolvida, e isso se registra na liberação.
create or replace function validar_encerramento_contrato() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare k contrato%rowtype;
begin
  select * into k from contrato where id = new.contrato_id for update;
  if k.situacao is distinct from 'vigente' then
    raise exception 'Só contrato vigente pode ser encerrado.' using errcode = 'P0001';
  end if;
  if new.data < k.data_assinatura then
    raise exception 'O encerramento não pode ser anterior à assinatura do contrato.' using errcode = 'P0001';
  end if;
  if new.data > hoje_local() then
    raise exception 'A data do encerramento não pode ser futura.' using errcode = 'P0001';
  end if;
  if (select o.situacao from obra o where o.id = k.obra_id) is distinct from 'recebida_definitivamente' then
    raise exception 'O contrato só é encerrado depois do recebimento definitivo da obra.' using errcode = 'P0001';
  end if;
  if exists (select 1 from medicao m where m.contrato_id = k.id and m.situacao in ('rascunho', 'atestada')) then
    raise exception 'Há medição em andamento neste contrato. Aprove ou cancele antes de encerrar.' using errcode = 'P0001';
  end if;
  if k.regime <> 'direta' then
    if exists (select 1 from medicao m where m.contrato_id = k.id and m.situacao = 'aprovada'
                 and m.valor_liquido > coalesce((select sum(p.valor) from pagamento p where p.medicao_id = m.id), 0) + 0.004) then
      raise exception 'Há medição aprovada com saldo a pagar. Registre o pagamento antes de encerrar.' using errcode = 'P0001';
    end if;
    if exists (select 1 from retencao r join medicao m on m.id = r.medicao_id
                where m.contrato_id = k.id and m.situacao = 'aprovada' and r.tipo <> 'caucao'
                  and not exists (select 1 from recolhimento x where x.retencao_id = r.id)) then
      raise exception 'Há tributo retido sem recolhimento registrado. Registre o recolhimento antes de encerrar.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists contrato_encerramento_valida on contrato_encerramento;
create trigger contrato_encerramento_valida before insert on contrato_encerramento for each row execute function validar_encerramento_contrato();

-- O contrato só passa a "encerrado" com o termo gravado.
create or replace function exigir_termo_de_encerramento() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.situacao = 'encerrado' and old.situacao is distinct from 'encerrado'
     and not exists (select 1 from contrato_encerramento e where e.contrato_id = new.id) then
    raise exception 'Registre o termo de encerramento do contrato.' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists contrato_exige_termo_encerramento on contrato;
create trigger contrato_exige_termo_encerramento before update of situacao on contrato for each row execute function exigir_termo_de_encerramento();

alter table garantia
  add column if not exists liberada_em date,
  add column if not exists liberacao_documento text check (liberacao_documento is null or btrim(liberacao_documento) <> '');
do $$ begin
  alter table garantia add constraint garantia_liberacao_completa check ((liberada_em is null) = (liberacao_documento is null));
exception when duplicate_object then null; end $$;

-- Garantia registrada não muda; só recebe a liberação, uma vez.
create or replace function travar_garantia() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if (to_jsonb(new) - 'liberada_em' - 'liberacao_documento') is distinct from (to_jsonb(old) - 'liberada_em' - 'liberacao_documento') then
    raise exception 'Garantia registrada não pode ser alterada.' using errcode = 'P0001';
  end if;
  if old.liberada_em is not null and (new.liberada_em, new.liberacao_documento) is distinct from (old.liberada_em, old.liberacao_documento) then
    raise exception 'A liberação desta garantia já foi registrada.' using errcode = 'P0001';
  end if;
  if new.liberada_em is not null and new.liberada_em < new.inicio then
    raise exception 'A liberação não pode ser anterior ao início da garantia.' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists garantia_travada on garantia;
create trigger garantia_travada before update on garantia for each row execute function travar_garantia();
