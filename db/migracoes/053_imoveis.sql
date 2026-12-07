-- Imóveis: sedes, unidades, inspetorias e postos atendidos pelo CiviObras.
-- Cada imóvel reúne as obras e os orçamentos feitos para ele. A obra e o orçamento podem nascer
-- sem imóvel e receber o vínculo depois. Quando o orçamento tem obra, vale o imóvel da obra:
-- por isso o orçamento só guarda imóvel próprio enquanto não tem obra (assim ele aparece uma vez só).

create table imovel (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  codigo text check (codigo is null or length(codigo) between 1 and 30),
  nome text not null check (length(trim(nome)) > 0),
  tipo text not null check (tipo in ('sede', 'unidade', 'inspetoria', 'posto')),
  municipio text not null check (length(trim(municipio)) > 0),
  uf char(2) not null default 'RJ',
  endereco text,
  cep char(8) check (cep is null or cep ~ '^[0-9]{8}$'),
  latitude numeric(9,6) check (latitude between -90 and 90),
  longitude numeric(9,6) check (longitude between -180 and 180),
  situacao text not null default 'ativo' check (situacao in ('ativo', 'inativo')),
  observacao text,
  criado_por uuid references usuario(id),
  criado_em timestamptz not null default now(),
  alterado_por uuid references usuario(id),
  alterado_em timestamptz,
  check ((latitude is null) = (longitude is null))
);
create unique index imovel_codigo_unico on imovel (orgao_id, upper(codigo)) where codigo is not null;
create unique index imovel_nome_unico on imovel (orgao_id, lower(nome), lower(municipio));
create index imovel_por_orgao on imovel (orgao_id, tipo, municipio);

alter table obra add column imovel_id uuid references imovel(id);
alter table orcamento add column imovel_id uuid references imovel(id);
alter table orcamento add constraint orcamento_imovel_so_sem_obra check (obra_id is null or imovel_id is null);
create index obra_por_imovel on obra (imovel_id) where imovel_id is not null;
create index orcamento_por_imovel on orcamento (imovel_id) where imovel_id is not null;

-- Imóvel e vínculos ficam no mesmo órgão.
create function conferir_imovel_do_orgao() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.imovel_id is not null and not exists (select 1 from imovel i where i.id = new.imovel_id and i.orgao_id = new.orgao_id) then
    raise exception 'Imóvel de outro órgão.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger obra_imovel_do_orgao before insert or update of imovel_id on obra for each row execute function conferir_imovel_do_orgao();
create trigger orcamento_imovel_do_orgao before insert or update of imovel_id on orcamento for each row execute function conferir_imovel_do_orgao();

-- Histórico do imóvel: cadastro, alterações e cada vínculo feito ou desfeito. Não se altera nem se apaga.
create table imovel_evento (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  imovel_id uuid not null references imovel(id),
  quando timestamptz not null default now(),
  tipo text not null,
  resumo text not null,
  usuario_id uuid references usuario(id),
  registro_tipo text,
  registro_id uuid
);
create index imovel_evento_por_imovel on imovel_evento (imovel_id, quando desc);
create trigger imovel_evento_sem_exclusao before delete on imovel_evento for each row execute function proibir_exclusao();
create trigger imovel_evento_sem_alteracao before update on imovel_evento for each row execute function proibir_alteracao();

create function evento_imovel() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare mudou text[] := '{}';
begin
  if tg_op = 'INSERT' then
    insert into imovel_evento (orgao_id, imovel_id, tipo, resumo, usuario_id)
    values (new.orgao_id, new.id, 'cadastro', 'Imóvel cadastrado.', ctx_usuario());
    return new;
  end if;
  if new.situacao is distinct from old.situacao then
    insert into imovel_evento (orgao_id, imovel_id, tipo, resumo, usuario_id)
    values (new.orgao_id, new.id, 'situacao', case new.situacao when 'inativo' then 'Imóvel inativado.' else 'Imóvel reativado.' end, ctx_usuario());
  end if;
  if new.nome is distinct from old.nome then mudou := array_append(mudou, 'nome'); end if;
  if new.tipo is distinct from old.tipo then mudou := array_append(mudou, 'tipo'); end if;
  if new.codigo is distinct from old.codigo then mudou := array_append(mudou, 'identificação'); end if;
  if new.municipio is distinct from old.municipio or new.uf is distinct from old.uf then mudou := array_append(mudou, 'município'); end if;
  if new.endereco is distinct from old.endereco or new.cep is distinct from old.cep or new.latitude is distinct from old.latitude or new.longitude is distinct from old.longitude then mudou := array_append(mudou, 'endereço'); end if;
  if new.observacao is distinct from old.observacao then mudou := array_append(mudou, 'observação'); end if;
  if array_length(mudou, 1) > 0 then
    insert into imovel_evento (orgao_id, imovel_id, tipo, resumo, usuario_id)
    values (new.orgao_id, new.id, 'dados', 'Dados alterados: ' || array_to_string(mudou, ', ') || '.', ctx_usuario());
  end if;
  return new;
end $$;
create trigger imovel_evento after insert or update on imovel for each row execute function evento_imovel();

-- Vínculo de obra com imóvel: anota no imóvel que saiu, no que entrou e na linha do tempo da obra.
create function evento_vinculo_obra_imovel() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare antigo uuid := case when tg_op = 'UPDATE' then old.imovel_id end;
        nome_novo text; nome_antigo text;
begin
  if new.imovel_id is not distinct from antigo then return new; end if;
  select nome into nome_novo from imovel where id = new.imovel_id;
  select nome into nome_antigo from imovel where id = antigo;
  if antigo is not null then
    insert into imovel_evento (orgao_id, imovel_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
    values (new.orgao_id, antigo, 'obra', 'Obra ' || new.codigo || ' desvinculada' || coalesce(' (passou para ' || nome_novo || ')', '') || '.', ctx_usuario(), 'obra', new.id);
  end if;
  if new.imovel_id is not null then
    insert into imovel_evento (orgao_id, imovel_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
    values (new.orgao_id, new.imovel_id, 'obra', 'Obra ' || new.codigo || case when tg_op = 'INSERT' then ' cadastrada neste imóvel.' else ' vinculada.' end, ctx_usuario(), 'obra', new.id);
  end if;
  if tg_op = 'UPDATE' then
    insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
    values (new.orgao_id, new.id, 'imovel',
            case when new.imovel_id is null then 'Obra desvinculada do imóvel ' || nome_antigo || '.'
                 when antigo is null then 'Obra vinculada ao imóvel ' || nome_novo || '.'
                 else 'Imóvel alterado de ' || nome_antigo || ' para ' || nome_novo || '.' end,
            ctx_usuario(), 'imovel', coalesce(new.imovel_id, antigo));
  end if;
  return new;
end $$;
create trigger obra_vinculo_imovel after insert or update of imovel_id on obra for each row execute function evento_vinculo_obra_imovel();

-- Vínculo direto de orçamento sem obra com imóvel, e a passagem do orçamento para uma obra.
create function evento_vinculo_orcamento_imovel() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare antigo uuid := case when tg_op = 'UPDATE' then old.imovel_id end;
        rotulo text := lpad(new.numero::text, 3, '0') || ' v' || new.versao;
        obra_txt text;
begin
  if new.imovel_id is not distinct from antigo then return new; end if;
  if antigo is not null then
    select codigo into obra_txt from obra where id = new.obra_id;
    insert into imovel_evento (orgao_id, imovel_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
    values (new.orgao_id, antigo, 'orcamento',
            'Orçamento ' || new.nome || ' (' || rotulo || ') ' ||
            case when obra_txt is not null then 'passou para a obra ' || obra_txt else 'desvinculado' end || '.',
            ctx_usuario(), 'orcamento', new.id);
  end if;
  if new.imovel_id is not null then
    insert into imovel_evento (orgao_id, imovel_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
    values (new.orgao_id, new.imovel_id, 'orcamento',
            'Orçamento ' || new.nome || ' (' || rotulo || ') ' || case when tg_op = 'INSERT' and new.versao_anterior_id is null then 'criado neste imóvel' when tg_op = 'INSERT' then 'em nova versão' else 'vinculado' end || '.',
            ctx_usuario(), 'orcamento', new.id);
  end if;
  return new;
end $$;
create trigger orcamento_vinculo_imovel after insert or update of imovel_id on orcamento for each row execute function evento_vinculo_orcamento_imovel();

create trigger imovel_carimbo before insert or update on imovel for each row execute function carimbar();
create trigger imovel_auditoria after insert or update on imovel for each row execute function auditar();
create trigger imovel_sem_exclusao before delete on imovel for each row execute function proibir_exclusao();

alter table imovel enable row level security;
alter table imovel force row level security;
create policy imovel_por_orgao on imovel using (orgao_id = ctx_orgao()) with check (orgao_id = ctx_orgao());
alter table imovel_evento enable row level security;
alter table imovel_evento force row level security;
create policy imovel_evento_por_orgao on imovel_evento using (orgao_id = ctx_orgao()) with check (orgao_id = ctx_orgao());

-- O imóvel de um orçamento sem obra pode ser vinculado ou trocado mesmo depois de aprovado:
-- não muda valores, só onde o orçamento aparece. Qualquer outra alteração continua bloqueada.
create or replace function proteger_orcamento() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if old.situacao = 'rascunho' then
    if new.situacao not in ('rascunho', 'aprovado', 'cancelado') then
      raise exception 'Mudança de situação do orçamento não permitida.' using errcode = 'P0001';
    end if;
    return new;
  end if;
  if new.situacao = old.situacao and new.obra_id is null
     and (to_jsonb(new) - 'imovel_id' - 'alterado_por' - 'alterado_em') = (to_jsonb(old) - 'imovel_id' - 'alterado_por' - 'alterado_em') then
    return new;
  end if;
  if (to_jsonb(new) - 'situacao' - 'alterado_por' - 'alterado_em') is distinct from (to_jsonb(old) - 'situacao' - 'alterado_por' - 'alterado_em')
     or not (old.situacao = 'aprovado' and new.situacao in ('substituido', 'cancelado')) then
    raise exception 'Orçamento aprovado não pode ser alterado. Crie uma nova versão.' using errcode = 'P0001';
  end if;
  return new;
end $$;
