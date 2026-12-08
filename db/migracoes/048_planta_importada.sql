-- Anexar planta: PDF anexado a um estudo do modo construção, o que o leitor reconheceu nele,
-- as decisões da conferência e o que foi aplicado ao desenho. O original fica no armazenamento
-- de arquivos (em partes de até 4 MB); aqui ficam o hash, a leitura e o histórico.
-- O mesmo arquivo (mesmo hash) entra uma vez por estudo: anexar de novo abre a conferência existente.
create table planta_importada (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  estudo_id uuid not null references estudo_planta(id) on delete cascade,
  arquivo text not null check (length(trim(arquivo)) between 1 and 200),
  hash text not null check (hash ~ '^[0-9a-f]{64}$'),
  tamanho bigint not null check (tamanho > 0),
  paginas int not null check (paginas between 1 and 500),
  partes int not null default 0,
  versao_leitor text not null,
  -- Leitura por folha (paredes, aberturas, ambientes, cotas, pendências), em metros.
  leitura jsonb not null,
  decisoes jsonb not null default '{}',
  situacao text not null default 'aguardando_revisao'
    check (situacao in ('recebido', 'aguardando_revisao', 'parcialmente_aplicado', 'aplicado', 'substituido', 'cancelado', 'falhou')),
  -- Elementos que a aplicação colocou no desenho (para não recolocar o que a pessoa apagou depois).
  elementos_aplicados text[] not null default '{}',
  resumo jsonb,
  aplicado_na_revisao int,
  aplicado_por uuid references usuario(id),
  aplicado_em timestamptz,
  criado_por uuid references usuario(id),
  criado_em timestamptz not null default now(),
  alterado_por uuid references usuario(id),
  alterado_em timestamptz,
  unique (estudo_id, hash)
);
create index planta_importada_por_estudo on planta_importada (estudo_id, criado_em desc);
alter table planta_importada enable row level security;
alter table planta_importada force row level security;
create policy planta_importada_por_orgao on planta_importada using (orgao_id = ctx_orgao()) with check (orgao_id = ctx_orgao());
create trigger planta_importada_carimbo before insert or update on planta_importada for each row execute function carimbar();
