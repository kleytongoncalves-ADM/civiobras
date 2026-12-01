-- Dependências entre as etapas do orçamento, para conferir a sequência do cronograma estimado.
-- A etapa só começa (ou termina) depois da predecessora, no tipo e com a defasagem em dias de trabalho.
create table orcamento_etapa_dependencia (
  etapa_id uuid not null references orcamento_etapa(id) on delete cascade,
  predecessora_id uuid not null references orcamento_etapa(id) on delete cascade,
  orgao_id uuid not null references orgao(id),
  tipo text not null default 'TI' check (tipo in ('TI', 'II', 'TT', 'IT')),
  defasagem integer not null default 0 check (defasagem between -365 and 365),
  primary key (etapa_id, predecessora_id),
  check (etapa_id <> predecessora_id)
);
create index orcamento_etapa_dependencia_por_predecessora on orcamento_etapa_dependencia (predecessora_id);
alter table orcamento_etapa_dependencia enable row level security;
alter table orcamento_etapa_dependencia force row level security;
create policy orcamento_etapa_dependencia_por_orgao on orcamento_etapa_dependencia using (orgao_id = ctx_orgao()) with check (orgao_id = ctx_orgao());
