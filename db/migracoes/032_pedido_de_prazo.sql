-- Pedido de prorrogação de prazo: nasce do atraso apontado em campo, passa por análise e,
-- se deferido, vira aditivo de prazo. O prazo do contrato só muda com o aditivo assinado.
create table pedido_prazo (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  contrato_id uuid not null references contrato(id),
  numero integer not null,
  atividade_id uuid references atividade(id),
  dias_parados integer check (dias_parados > 0),
  dias_solicitados integer not null check (dias_solicitados > 0 and dias_solicitados <= 3650),
  justificativa text not null check (btrim(justificativa) <> ''),
  situacao text not null default 'em_analise' check (situacao in ('em_analise', 'deferido', 'indeferido')),
  dias_concedidos integer check (dias_concedidos > 0),
  parecer text,
  decidido_por uuid references usuario(id),
  decidido_em timestamptz,
  aditivo_id uuid references aditivo(id),
  criado_por uuid references usuario(id),
  criado_em timestamptz not null default now(),
  alterado_por uuid references usuario(id),
  alterado_em timestamptz,
  unique (contrato_id, numero),
  check (situacao = 'em_analise' or (decidido_por is not null and decidido_em is not null and btrim(coalesce(parecer, '')) <> '')),
  check ((situacao = 'deferido') = (dias_concedidos is not null)),
  check (aditivo_id is null or situacao = 'deferido')
);
create index pedido_prazo_por_contrato on pedido_prazo (contrato_id, numero desc);
alter table pedido_prazo enable row level security;
alter table pedido_prazo force row level security;
create policy pedido_prazo_por_orgao on pedido_prazo using (orgao_id = ctx_orgao()) with check (orgao_id = ctx_orgao());
create trigger pedido_prazo_carimbo before insert or update on pedido_prazo for each row execute function carimbar();
create trigger pedido_prazo_auditoria after insert or update on pedido_prazo for each row execute function auditar();
create trigger pedido_prazo_sem_exclusao before delete on pedido_prazo for each row execute function proibir_exclusao();

-- Depois de decidido, o pedido só recebe o vínculo com o aditivo.
create function travar_pedido_prazo() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if old.situacao <> 'em_analise' and (new.situacao, new.dias_concedidos, new.parecer, new.dias_solicitados, new.justificativa)
       is distinct from (old.situacao, old.dias_concedidos, old.parecer, old.dias_solicitados, old.justificativa) then
    raise exception 'Pedido de prazo já decidido não pode ser alterado.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger pedido_prazo_travado before update on pedido_prazo for each row execute function travar_pedido_prazo();
