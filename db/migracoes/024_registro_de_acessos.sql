-- Registro de acessos: entradas, saídas, tentativas recusadas e trocas de senha
-- das três áreas (sistema, fornecedor e administração da plataforma).
-- Serve de trilha de segurança e de base para o limite de tentativas por endereço de rede.
-- Não guarda senha, token nem cookie; o endereço de rede fica só como resumo (hash).

create table registro_acesso (
  id bigint generated always as identity primary key,
  quando timestamptz not null default now(),
  area text not null check (area in ('sistema', 'fornecedor', 'plataforma')),
  evento text not null check (evento in ('entrada', 'entrada_recusada', 'saida', 'senha_trocada', 'senha_pedida', 'senha_redefinida', 'cadastro')),
  email text,
  rede_hash text
);
create index registro_acesso_por_rede on registro_acesso (rede_hash, quando desc);
create index registro_acesso_por_email on registro_acesso (lower(email), quando desc);

-- Mesma proteção das demais tabelas sem isolamento por órgão (ver 002).
alter table registro_acesso enable row level security;
alter table registro_acesso force row level security;
create policy registro_acesso_so_o_sistema on registro_acesso
  using (current_user not in ('anon', 'authenticated'))
  with check (current_user not in ('anon', 'authenticated'));

-- Funções com caminho de busca fixo (recomendação de segurança do banco).
alter function hoje_local() set search_path = public;
alter function sinal_movimento(tipo_movimento) set search_path = public;
