-- Reunião marcada com o fornecedor selecionado, depois de autorizado o resultado da escolha da contratada.
--
-- Guarda data, hora e local ou link. A reunião aparece na contratação, nas pendências da obra e na
-- área do fornecedor. Não muda o fluxo: não é etapa obrigatória e não reabre nada já concluído.
-- Remarcar altera a própria reunião; cancelar e concluir ficam registrados.

create table reuniao_selecao (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  contratacao_id uuid not null references contratacao(id),
  proposta_id uuid not null references contratacao_proposta(id),
  empresa_id uuid not null references empresa(id),
  obra_id uuid not null references obra(id),
  data date not null,
  hora time not null,
  local text check (local is null or btrim(local) <> ''),
  link text check (link is null or link ~* '^https://[^\s]+$'),
  observacao text,
  situacao text not null default 'marcada' check (situacao in ('marcada', 'realizada', 'cancelada')),
  motivo_cancelamento text,
  -- Envio do aviso: manual (a equipe envia a mensagem pronta) ou automático por e-mail, quando ligado.
  aviso_email text check (aviso_email is null or aviso_email in ('enviado', 'falhou')),
  criado_por uuid references usuario(id),
  criado_em timestamptz not null default now(),
  alterado_por uuid references usuario(id),
  alterado_em timestamptz,
  check (local is not null or link is not null),
  check (situacao <> 'cancelada' or coalesce(btrim(motivo_cancelamento), '') <> '')
);
-- Uma reunião em aberto por fornecedor selecionado em cada contratação.
create unique index reuniao_selecao_uma_marcada on reuniao_selecao (contratacao_id, empresa_id) where situacao = 'marcada';
create index reuniao_selecao_por_obra on reuniao_selecao (obra_id, situacao);

alter table reuniao_selecao enable row level security;
alter table reuniao_selecao force row level security;
create policy reuniao_selecao_por_orgao on reuniao_selecao using (orgao_id = ctx_orgao()) with check (orgao_id = ctx_orgao());
create trigger reuniao_selecao_carimbo before insert or update on reuniao_selecao for each row execute function carimbar();
create trigger reuniao_selecao_sem_exclusao before delete on reuniao_selecao for each row execute function proibir_exclusao();

-- Contratação, proposta, empresa e obra da reunião ficam no mesmo órgão, e a obra é a da contratação.
create function conferir_reuniao_selecao() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from contratacao t join contratacao_proposta p on p.contratacao_id = t.id
                  where t.id = new.contratacao_id and t.orgao_id = new.orgao_id and t.obra_id = new.obra_id
                    and p.id = new.proposta_id and p.empresa_id = new.empresa_id) then
    raise exception 'A reunião precisa ser de uma proposta desta contratação.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger reuniao_selecao_conferir before insert or update of contratacao_id, proposta_id, empresa_id, obra_id on reuniao_selecao
  for each row execute function conferir_reuniao_selecao();

-- Índice da área do fornecedor: por qual documento (CNPJ ou CPF) a reunião pode ser procurada, sem abrir os dados do órgão.
create table reuniao_selecao_portal (
  reuniao_id uuid primary key references reuniao_selecao(id) on delete cascade,
  orgao_id uuid not null references orgao(id),
  cnpj text not null check (cnpj ~ '^(\d{11}|\d{14})$')
);
create index reuniao_selecao_portal_por_cnpj on reuniao_selecao_portal (cnpj);
alter table reuniao_selecao_portal enable row level security;
alter table reuniao_selecao_portal force row level security;
create policy reuniao_selecao_portal_so_o_sistema on reuniao_selecao_portal
  using (current_user not in ('anon', 'authenticated')) with check (current_user not in ('anon', 'authenticated'));
