-- Posição do contrato numa data de corte: um retrato numerado, que não muda com lançamentos posteriores.
-- Se algo anterior ao corte for corrigido depois, a nova emissão entra como outra versão do mesmo número.
create table posicao_mensal (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  contrato_id uuid not null references contrato(id),
  numero integer not null,
  versao integer not null default 1,
  data_corte date not null,
  retrato jsonb not null,
  criado_por uuid references usuario(id),
  criado_em timestamptz not null default now(),
  unique (contrato_id, data_corte, versao),
  unique (contrato_id, numero, versao)
);
create index posicao_mensal_por_contrato on posicao_mensal (contrato_id, data_corte desc, versao desc);
alter table posicao_mensal enable row level security;
alter table posicao_mensal force row level security;
create policy posicao_mensal_por_orgao on posicao_mensal using (orgao_id = ctx_orgao()) with check (orgao_id = ctx_orgao());
create trigger posicao_mensal_carimbo before insert on posicao_mensal for each row execute function carimbar();
create trigger posicao_mensal_auditoria after insert on posicao_mensal for each row execute function auditar();
create trigger posicao_mensal_sem_exclusao before delete on posicao_mensal for each row execute function proibir_exclusao();
create trigger posicao_mensal_sem_alteracao before update on posicao_mensal for each row execute function proibir_alteracao();

create function validar_posicao_mensal() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.data_corte > hoje_local() then
    raise exception 'A data de corte não pode ser futura.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger posicao_mensal_valida before insert on posicao_mensal for each row execute function validar_posicao_mensal();
