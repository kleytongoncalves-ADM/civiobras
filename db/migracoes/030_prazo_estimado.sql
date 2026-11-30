-- Prazo estimado de cada serviço do orçamento. As bases de preços publicam o consumo de mão de obra
-- (horas por unidade), não o prazo: a duração nasce da equipe e da espera que o engenheiro assume aqui.
create table orcamento_item_prazo (
  item_id uuid primary key references orcamento_item(id) on delete cascade,
  orgao_id uuid not null references orgao(id),
  equipe integer check (equipe between 1 and 200),
  espera_dias integer not null default 0 check (espera_dias between 0 and 365),
  duracao_informada integer check (duracao_informada between 1 and 3650),
  alterado_por uuid references usuario(id),
  alterado_em timestamptz not null default now()
);
alter table orcamento_item_prazo enable row level security;
alter table orcamento_item_prazo force row level security;
create policy orcamento_item_prazo_por_orgao on orcamento_item_prazo using (orgao_id = ctx_orgao()) with check (orgao_id = ctx_orgao());
