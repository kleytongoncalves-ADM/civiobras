-- Modo construção: estudo de planta desenhado no terreno, que vira quantidades e orçamento.
-- O estudo existe sem obra; ao gerar o orçamento ele passa a apontar para a obra e o orçamento.
-- A geometria fica num jsonb (elementos com id estável); as quantidades se recalculam dela.
create table estudo_planta (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  obra_id uuid references obra(id),
  orcamento_id uuid references orcamento(id),
  nome text not null check (length(trim(nome)) between 1 and 160),
  tipo text not null check (tipo in ('edificacao', 'reforma', 'urbanizacao', 'drenagem', 'manutencao')),
  tabela_id uuid not null references tabela_preco(id),
  geometria jsonb not null default '{"versao":1,"terreno":{"largura":20,"profundidade":30},"elementos":[]}',
  revisao int not null default 1,
  gerado_em timestamptz,
  gerado_na_revisao int,
  criado_por uuid references usuario(id),
  criado_em timestamptz not null default now(),
  alterado_por uuid references usuario(id),
  alterado_em timestamptz
);
create index estudo_planta_por_obra on estudo_planta (obra_id);
alter table estudo_planta enable row level security;
alter table estudo_planta force row level security;
create policy estudo_planta_por_orgao on estudo_planta using (orgao_id = ctx_orgao()) with check (orgao_id = ctx_orgao());
create trigger estudo_planta_carimbo before insert or update on estudo_planta for each row execute function carimbar();

-- Itens do orçamento que vieram do estudo, com a quantidade gerada: se alguém mudou o item no orçamento,
-- a próxima geração não sobrescreve e mostra o conflito. Itens lançados à mão não aparecem aqui.
create table estudo_planta_item (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  estudo_id uuid not null references estudo_planta(id) on delete cascade,
  orcamento_id uuid not null references orcamento(id),
  item_id uuid references orcamento_item(id) on delete set null,
  chave text not null,
  codigo text,
  quantidade_gerada numeric(18,4) not null,
  criado_em timestamptz not null default now(),
  unique (estudo_id, orcamento_id, chave)
);
alter table estudo_planta_item enable row level security;
alter table estudo_planta_item force row level security;
create policy estudo_planta_item_por_orgao on estudo_planta_item using (orgao_id = ctx_orgao()) with check (orgao_id = ctx_orgao());

-- Memória por elemento: de qual desenho saiu cada parte da quantidade (planta ↔ orçamento).
create table estudo_planta_lancamento (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  estudo_id uuid not null references estudo_planta(id) on delete cascade,
  revisao int not null,
  elemento_id text not null,
  regra text not null,
  chave text not null,
  codigo text,
  quantidade numeric(18,4) not null,
  memoria text not null
);
create index estudo_planta_lancamento_por_estudo on estudo_planta_lancamento (estudo_id, chave);
alter table estudo_planta_lancamento enable row level security;
alter table estudo_planta_lancamento force row level security;
create policy estudo_planta_lancamento_por_orgao on estudo_planta_lancamento using (orgao_id = ctx_orgao()) with check (orgao_id = ctx_orgao());

-- Revisões guardadas a cada geração, para comparar o que mudou entre uma e outra.
create table estudo_planta_revisao (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  estudo_id uuid not null references estudo_planta(id) on delete cascade,
  revisao int not null,
  geometria jsonb not null,
  total numeric(18,2),
  criado_por uuid references usuario(id),
  criado_em timestamptz not null default now(),
  unique (estudo_id, revisao)
);
alter table estudo_planta_revisao enable row level security;
alter table estudo_planta_revisao force row level security;
create policy estudo_planta_revisao_por_orgao on estudo_planta_revisao using (orgao_id = ctx_orgao()) with check (orgao_id = ctx_orgao());
create trigger estudo_planta_revisao_carimbo before insert on estudo_planta_revisao for each row execute function carimbar();
