-- Rerratificação: corrige erro material de um documento do contrato sem mudar valor, prazo nem quantidade.
-- O texto original fica guardado ao lado do corrigido; depois de aprovada, não muda.
create table rerratificacao (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  contrato_id uuid not null references contrato(id),
  numero integer not null,
  aditivo_id uuid references aditivo(id),
  documento text not null check (btrim(documento) <> ''),
  texto_original text not null check (btrim(texto_original) <> ''),
  texto_corrigido text not null check (btrim(texto_corrigido) <> ''),
  pontos_ratificados text,
  motivo text not null check (btrim(motivo) <> ''),
  toca_valores boolean not null default false,
  situacao text not null default 'em_analise' check (situacao in ('em_analise', 'aprovada', 'recusada')),
  parecer text,
  decidido_por uuid references usuario(id),
  decidido_em timestamptz,
  criado_por uuid references usuario(id),
  criado_em timestamptz not null default now(),
  alterado_por uuid references usuario(id),
  alterado_em timestamptz,
  unique (contrato_id, numero),
  check (situacao = 'em_analise' or (decidido_por is not null and decidido_em is not null)),
  check (situacao <> 'aprovada' or not toca_valores)
);
create index rerratificacao_por_contrato on rerratificacao (contrato_id, numero desc);
alter table rerratificacao enable row level security;
alter table rerratificacao force row level security;
create policy rerratificacao_por_orgao on rerratificacao using (orgao_id = ctx_orgao()) with check (orgao_id = ctx_orgao());
create trigger rerratificacao_carimbo before insert or update on rerratificacao for each row execute function carimbar();
create trigger rerratificacao_auditoria after insert or update on rerratificacao for each row execute function auditar();
create trigger rerratificacao_sem_exclusao before delete on rerratificacao for each row execute function proibir_exclusao();

create function travar_rerratificacao() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if old.situacao <> 'em_analise' then
    raise exception 'Rerratificação já decidida não pode ser alterada.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger rerratificacao_travada before update on rerratificacao for each row execute function travar_rerratificacao();
