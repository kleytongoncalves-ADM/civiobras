-- Portal: a empresa convidada envia a própria proposta da seleção, pela área do fornecedor.
-- O convite fica no órgão; o índice por CNPJ (sem órgão) é o que a área do fornecedor consulta,
-- do mesmo jeito que convite_da_conta faz para as cotações.
alter table contratacao add column prazo_propostas date;

create table contratacao_convite (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  contratacao_id uuid not null references contratacao(id),
  empresa_id uuid not null references empresa(id),
  aberto_em timestamptz,
  criado_por uuid references usuario(id),
  criado_em timestamptz not null default now(),
  alterado_por uuid references usuario(id),
  alterado_em timestamptz,
  unique (contratacao_id, empresa_id)
);
alter table contratacao_convite enable row level security;
alter table contratacao_convite force row level security;
create policy contratacao_convite_por_orgao on contratacao_convite using (orgao_id = ctx_orgao()) with check (orgao_id = ctx_orgao());
create trigger contratacao_convite_carimbo before insert or update on contratacao_convite for each row execute function carimbar();

create table contratacao_convite_portal (
  convite_id uuid primary key references contratacao_convite(id) on delete cascade,
  orgao_id uuid not null references orgao(id),
  cnpj text not null check (cnpj ~ '^\d{14}$')
);
create index contratacao_convite_portal_por_cnpj on contratacao_convite_portal (cnpj);
alter table contratacao_convite_portal enable row level security;
alter table contratacao_convite_portal force row level security;
create policy contratacao_convite_portal_so_o_sistema on contratacao_convite_portal
  using (current_user not in ('anon', 'authenticated')) with check (current_user not in ('anon', 'authenticated'));

-- Proposta enviada pela própria empresa: quando e por qual conta.
alter table contratacao_proposta add column enviada_em timestamptz;
alter table contratacao_proposta add column enviada_pela_conta uuid references conta_fornecedor(id);

-- O aviso na caixa do fornecedor pode ser de uma seleção, sem convite de cotação.
alter table mensagem_fornecedor add column contratacao_convite_id uuid references contratacao_convite(id) on delete cascade;
