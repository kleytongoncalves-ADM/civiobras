-- Seleção da contratada por lote (etapa do orçamento) ou por item, além da global.
-- Cada lote ou item tem a sua vencedora; cada empresa vencedora recebe um contrato só com o que venceu.
alter table contratacao add column julgamento text not null default 'global' check (julgamento in ('global', 'lote', 'item'));
alter table contratacao add constraint contratacao_julgamento_so_na_selecao check (julgamento = 'global' or caminho = 'selecao');

create table contratacao_vencedor (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  contratacao_id uuid not null references contratacao(id),
  proposta_id uuid not null references contratacao_proposta(id),
  etapa_id uuid references orcamento_etapa(id),
  item_id uuid references orcamento_item(id),
  valor numeric(16,2) not null check (valor >= 0),
  referencia numeric(16,2) not null check (referencia >= 0),
  check ((etapa_id is null) <> (item_id is null)),
  unique (contratacao_id, etapa_id),
  unique (contratacao_id, item_id)
);
create index contratacao_vencedor_por_proposta on contratacao_vencedor (proposta_id);
alter table contratacao_vencedor enable row level security;
alter table contratacao_vencedor force row level security;
create policy contratacao_vencedor_por_orgao on contratacao_vencedor using (orgao_id = ctx_orgao()) with check (orgao_id = ctx_orgao());

-- As vencedoras são gravadas na autorização e não mudam depois.
create function travar_vencedor_da_contratacao() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare s text;
begin
  select situacao into s from contratacao where id = coalesce(new.contratacao_id, old.contratacao_id);
  if s <> 'em_analise' then
    raise exception 'Resultado já autorizado ou cancelado: as vencedoras não podem ser alteradas.' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;
create trigger contratacao_vencedor_travado before insert or update or delete on contratacao_vencedor
  for each row execute function travar_vencedor_da_contratacao();

-- Com a seleção por lote ou item, um orçamento pode ter um contrato por proposta vencedora.
drop index contrato_um_por_orcamento;
create unique index contrato_um_por_orcamento on contrato (orcamento_id, coalesce(proposta_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where situacao in ('rascunho', 'vigente');
