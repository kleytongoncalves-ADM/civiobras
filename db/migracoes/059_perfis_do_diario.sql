-- Perfis que preenchem o diário de obra e perfis que dão o visto, por obra.
--
-- Obra sem linha nesta tabela segue o padrão do sistema: preenchem direção, engenheiro, fiscal, equipe de campo
-- e contratada; dão o visto direção, gestor de contrato e fiscal. A configuração só escolhe entre os perfis que
-- já consultam o diário e nunca tira a direção. Não dá acesso a quem não participa da obra: o vínculo com a
-- obra continua valendo. A assinatura do diário não muda.

create table obra_diario_perfis (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  obra_id uuid not null unique references obra(id),
  preenchem perfil_usuario[] not null,
  visto perfil_usuario[] not null,
  criado_por uuid references usuario(id),
  criado_em timestamptz not null default now(),
  alterado_por uuid references usuario(id),
  alterado_em timestamptz,
  constraint obra_diario_perfis_minimo check (cardinality(preenchem) >= 1 and cardinality(visto) >= 1),
  constraint obra_diario_perfis_direcao check ('direcao' = any(preenchem) and 'direcao' = any(visto)),
  constraint obra_diario_perfis_consultam check (
    preenchem <@ array['direcao', 'gestor_contrato', 'engenheiro', 'fiscal', 'administrativo', 'campo', 'contratada']::perfil_usuario[]
    and visto <@ array['direcao', 'gestor_contrato', 'engenheiro', 'fiscal', 'administrativo', 'campo', 'contratada']::perfil_usuario[])
);

alter table obra_diario_perfis enable row level security;
alter table obra_diario_perfis force row level security;
create policy obra_diario_perfis_por_orgao on obra_diario_perfis using (orgao_id = ctx_orgao()) with check (orgao_id = ctx_orgao());
create trigger obra_diario_perfis_carimbo before insert or update on obra_diario_perfis for each row execute function carimbar();
create trigger obra_diario_perfis_auditoria after insert or update on obra_diario_perfis for each row execute function auditar();
create trigger obra_diario_perfis_sem_exclusao before delete on obra_diario_perfis for each row execute function proibir_exclusao();

-- A obra é do mesmo órgão e a linha não troca de obra. Toda mudança entra na linha do tempo da obra.
create function evento_perfis_do_diario() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  nomes constant jsonb := '{"direcao":"direção","gestor_contrato":"gestor de contrato","engenheiro":"engenheiro","fiscal":"fiscal","administrativo":"administrativo","campo":"equipe de campo","contratada":"contratada"}';
  lista_preenchem text;
  lista_visto text;
begin
  if not exists (select 1 from obra o where o.id = new.obra_id and o.orgao_id = new.orgao_id) then
    raise exception 'Obra não encontrada.' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' then
    if new.obra_id <> old.obra_id or new.orgao_id <> old.orgao_id then
      raise exception 'A configuração do diário não muda de obra.' using errcode = 'P0001';
    end if;
    if new.preenchem = old.preenchem and new.visto = old.visto then
      return new;
    end if;
  end if;
  select string_agg(nomes ->> p::text, ', ' order by array_position(enum_range(null::perfil_usuario), p)) into lista_preenchem from unnest(new.preenchem) p;
  select string_agg(nomes ->> p::text, ', ' order by array_position(enum_range(null::perfil_usuario), p)) into lista_visto from unnest(new.visto) p;
  insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id)
  values (new.orgao_id, new.obra_id, 'diario',
          'Diário de obra: preenchem ' || lista_preenchem || '; dão o visto ' || lista_visto || '.', ctx_usuario());
  return new;
end $$;
create trigger obra_diario_perfis_evento after insert or update on obra_diario_perfis for each row execute function evento_perfis_do_diario();
