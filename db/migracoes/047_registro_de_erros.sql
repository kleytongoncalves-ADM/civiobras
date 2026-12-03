-- Monitor de erros: anota quando um usuário real dá de cara com um erro, no navegador ou no servidor.
-- Erros iguais (mesma origem, mensagem e tipo de página) viram uma linha só, com contador.
-- Não guarda dados digitados, senha, token nem cookie: só a mensagem técnica, o caminho da página
-- e quem estava usando, para o dono da plataforma conferir em /plataforma/erros.

create table erro_registrado (
  id bigint generated always as identity primary key,
  chave text not null unique,
  origem text not null check (origem in ('navegador', 'servidor')),
  mensagem text not null,
  pilha text,
  pagina text,
  navegador text,
  usuario_id uuid,
  orgao_id uuid,
  ocorrencias integer not null default 1,
  primeira_em timestamptz not null default now(),
  ultima_em timestamptz not null default now(),
  resolvido_em timestamptz
);
create index erro_registrado_recentes on erro_registrado (ultima_em desc);

-- Mesma proteção das demais tabelas sem isolamento por órgão (ver 002 e 024).
alter table erro_registrado enable row level security;
alter table erro_registrado force row level security;
create policy erro_registrado_so_o_sistema on erro_registrado
  using (current_user not in ('anon', 'authenticated'))
  with check (current_user not in ('anon', 'authenticated'));
