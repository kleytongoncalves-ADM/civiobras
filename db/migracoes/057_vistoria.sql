-- Vistoria da obra concluída (inspeção pós-obra), na aba Qualidade.
--
-- A) O inspetor abre a vistoria sobre a planta da obra (do estudo ligado ou de um PDF anexado), dividida em
--    grade. Cada quadro marcado vira um ponto, e cada ponto abre uma não conformidade.
-- B) Com a vistoria concluída, quem corrige (o engenheiro da contratada) responde ponto a ponto: causa,
--    solução e planta anexada.
-- C) Com A e B prontos, o relatório comparativo sai dos próprios registros.
-- O fluxo é reto: em andamento → concluída → respondida. A planta e a grade não mudam depois de abertas.

alter table nao_conformidade drop constraint nao_conformidade_origem_check;
alter table nao_conformidade add constraint nao_conformidade_origem_check check (origem in ('manual', 'inspecao', 'ensaio', 'seguranca', 'vistoria'));

create table vistoria (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  obra_id uuid not null references obra(id),
  numero int not null check (numero > 0),
  data date not null,
  -- A planta fica guardada na vistoria: o estudo pode mudar depois, a vistoria não.
  planta_origem text not null check (planta_origem in ('estudo', 'arquivo')),
  planta_nome text not null check (btrim(planta_nome) <> ''),
  planta_geometria jsonb,
  planta_mime text check (planta_mime is null or planta_mime in ('image/jpeg', 'image/png', 'image/webp')),
  planta_largura int check (planta_largura between 1 and 6000),
  planta_altura int check (planta_altura between 1 and 6000),
  planta_conteudo bytea check (planta_conteudo is null or octet_length(planta_conteudo) <= 4000000),
  planta_arquivo text,
  colunas int not null check (colunas between 2 and 26),
  linhas int not null check (linhas between 2 and 40),
  observacao text,
  situacao text not null default 'em_andamento' check (situacao in ('em_andamento', 'concluida', 'respondida')),
  parecer text,
  concluida_por uuid references usuario(id),
  concluida_em timestamptz,
  respondida_por uuid references usuario(id),
  respondida_em timestamptz,
  -- Reunião de apresentação do relatório comparativo (opcional).
  apresentacao_data date,
  apresentacao_hora time,
  apresentacao_local text,
  apresentacao_link text check (apresentacao_link is null or apresentacao_link ~* '^https://[^\s]+$'),
  apresentacao_por uuid references usuario(id),
  criado_por uuid references usuario(id),
  criado_em timestamptz not null default now(),
  alterado_por uuid references usuario(id),
  alterado_em timestamptz,
  unique (obra_id, numero),
  check ((planta_origem = 'estudo') = (planta_geometria is not null)),
  check (planta_origem <> 'arquivo' or (planta_mime is not null and planta_largura is not null and planta_altura is not null and (planta_conteudo is not null or planta_arquivo is not null))),
  check (situacao = 'em_andamento' or (concluida_por is not null and concluida_em is not null)),
  check (situacao <> 'respondida' or (respondida_por is not null and respondida_em is not null)),
  check ((apresentacao_data is null) = (apresentacao_hora is null)),
  check (apresentacao_data is null or apresentacao_local is not null or apresentacao_link is not null)
);
-- Uma vistoria em andamento por obra.
create unique index vistoria_uma_em_andamento on vistoria (obra_id) where situacao = 'em_andamento';
create index vistoria_por_obra on vistoria (obra_id, numero desc);

create table vistoria_ponto (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  vistoria_id uuid not null references vistoria(id),
  numero int not null check (numero > 0),
  coluna int not null check (coluna >= 1),
  linha int not null check (linha >= 1),
  descricao text not null check (btrim(descricao) <> ''),
  nao_conformidade_id uuid not null references nao_conformidade(id),
  retirado_em timestamptz,
  retirado_motivo text,
  -- Resposta da contratada
  causa text,
  solucao text,
  respondido_por uuid references usuario(id),
  respondido_em timestamptz,
  criado_por uuid references usuario(id),
  criado_em timestamptz not null default now(),
  alterado_por uuid references usuario(id),
  alterado_em timestamptz,
  unique (vistoria_id, numero),
  unique (nao_conformidade_id),
  check ((retirado_em is null) = (retirado_motivo is null)),
  check ((causa is null) = (solucao is null) and (causa is null) = (respondido_em is null))
);
create unique index vistoria_ponto_um_por_quadro on vistoria_ponto (vistoria_id, coluna, linha) where retirado_em is null;

-- Planta anexada à resposta de um ponto: o arquivo enviado (PDF ou imagem) e a imagem que vai ao relatório
-- lado a lado (a primeira folha, quando o anexo é PDF). Fica fora da auditoria campo a campo por ser binário.
create table vistoria_anexo (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  ponto_id uuid not null references vistoria_ponto(id),
  nome text not null check (btrim(nome) <> ''),
  mime text not null check (mime in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  tamanho int not null check (tamanho between 1 and 4194304),
  conteudo bytea,
  arquivo text,
  previa_conteudo bytea check (previa_conteudo is null or octet_length(previa_conteudo) <= 3000000),
  previa_arquivo text,
  criado_por uuid references usuario(id),
  criado_em timestamptz not null default now(),
  unique (ponto_id),
  check (conteudo is not null or arquivo is not null),
  check (previa_conteudo is null or previa_arquivo is null)
);
alter table vistoria_anexo enable row level security;
alter table vistoria_anexo force row level security;
create policy vistoria_anexo_por_orgao on vistoria_anexo using (orgao_id = ctx_orgao()) with check (orgao_id = ctx_orgao());
create trigger vistoria_anexo_carimbo before insert on vistoria_anexo for each row execute function carimbar();

do $$
declare t text;
begin
  foreach t in array array['vistoria', 'vistoria_ponto'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('create policy %I on %I using (orgao_id = ctx_orgao()) with check (orgao_id = ctx_orgao())', t || '_por_orgao', t);
    execute format('create trigger %I before insert or update on %I for each row execute function carimbar()', t || '_carimbo', t);
    execute format('create trigger %I after insert or update on %I for each row execute function auditar()', t || '_auditoria', t);
    execute format('create trigger %I before delete on %I for each row execute function proibir_exclusao()', t || '_sem_exclusao', t);
  end loop;
end $$;
create trigger vistoria_numero before insert on vistoria for each row execute function numerar_por_obra();

-- A vistoria só abre com a obra concluída ou recebida provisoriamente; a planta e a grade não mudam;
-- a situação só avança.
create function proteger_vistoria() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    if new.situacao <> 'em_andamento' then
      raise exception 'A vistoria nasce em andamento.' using errcode = 'P0001';
    end if;
    if not exists (select 1 from obra o where o.id = new.obra_id and o.orgao_id = new.orgao_id and o.situacao in ('concluida', 'recebida_provisoriamente')) then
      raise exception 'A vistoria é feita com a obra concluída ou em recebimento provisório.' using errcode = 'P0001';
    end if;
    return new;
  end if;
  if new.obra_id <> old.obra_id or new.numero <> old.numero or new.planta_origem <> old.planta_origem or new.planta_nome <> old.planta_nome
     or new.planta_geometria is distinct from old.planta_geometria or new.planta_conteudo is distinct from old.planta_conteudo
     or new.planta_arquivo is distinct from old.planta_arquivo or new.colunas <> old.colunas or new.linhas <> old.linhas then
    raise exception 'A planta e a grade da vistoria não mudam.' using errcode = 'P0001';
  end if;
  if new.situacao <> old.situacao then
    if not ((old.situacao = 'em_andamento' and new.situacao = 'concluida') or (old.situacao = 'concluida' and new.situacao = 'respondida')) then
      raise exception 'A vistoria não volta a uma etapa já concluída.' using errcode = 'P0001';
    end if;
    if new.situacao = 'concluida' then
      new.concluida_por := ctx_usuario();
      new.concluida_em := now();
    else
      if exists (select 1 from vistoria_ponto p where p.vistoria_id = new.id and p.retirado_em is null and p.respondido_em is null) then
        raise exception 'Responda todos os pontos antes de concluir a resposta.' using errcode = 'P0001';
      end if;
      new.respondida_por := ctx_usuario();
      new.respondida_em := now();
    end if;
  elsif old.situacao <> 'em_andamento' and (new.data <> old.data or new.observacao is distinct from old.observacao or new.parecer is distinct from old.parecer) then
    raise exception 'Vistoria concluída não se altera.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger vistoria_protegida before insert or update on vistoria for each row execute function proteger_vistoria();

-- Ponto: marcado e retirado só com a vistoria em andamento; respondido só depois de concluída e antes
-- de a resposta ser concluída.
create function proteger_ponto_da_vistoria() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare v record;
begin
  select situacao, obra_id, orgao_id, colunas, linhas into v from vistoria where id = new.vistoria_id for update;
  if v is null or v.orgao_id <> new.orgao_id then
    raise exception 'Vistoria não encontrada.' using errcode = 'P0001';
  end if;
  if tg_op = 'INSERT' then
    if v.situacao <> 'em_andamento' then
      raise exception 'Os pontos são marcados com a vistoria em andamento.' using errcode = 'P0001';
    end if;
    if new.coluna > v.colunas or new.linha > v.linhas then
      raise exception 'Quadro fora da grade da planta.' using errcode = 'P0001';
    end if;
    if new.causa is not null or new.retirado_em is not null then
      raise exception 'O ponto nasce sem resposta.' using errcode = 'P0001';
    end if;
    if not exists (select 1 from nao_conformidade n where n.id = new.nao_conformidade_id and n.obra_id = v.obra_id and n.origem = 'vistoria') then
      raise exception 'O ponto precisa da não conformidade aberta pela vistoria.' using errcode = 'P0001';
    end if;
    return new;
  end if;
  if new.vistoria_id <> old.vistoria_id or new.numero <> old.numero or new.coluna <> old.coluna or new.linha <> old.linha
     or new.descricao <> old.descricao or new.nao_conformidade_id <> old.nao_conformidade_id then
    raise exception 'O registro do inspetor não muda.' using errcode = 'P0001';
  end if;
  if new.retirado_em is distinct from old.retirado_em then
    if old.retirado_em is not null or v.situacao <> 'em_andamento' then
      raise exception 'O ponto só é retirado com a vistoria em andamento.' using errcode = 'P0001';
    end if;
  end if;
  if new.causa is distinct from old.causa or new.solucao is distinct from old.solucao then
    if v.situacao <> 'concluida' then
      raise exception '%', case v.situacao when 'em_andamento' then 'A resposta abre depois que a vistoria é concluída.' else 'A resposta já foi concluída.' end using errcode = 'P0001';
    end if;
    if old.retirado_em is not null then
      raise exception 'Ponto retirado não recebe resposta.' using errcode = 'P0001';
    end if;
    new.respondido_por := ctx_usuario();
    new.respondido_em := now();
  end if;
  return new;
end $$;
create trigger vistoria_ponto_protegido before insert or update on vistoria_ponto for each row execute function proteger_ponto_da_vistoria();

-- O anexo entra e é trocado só enquanto a resposta está aberta (vistoria concluída e ainda não respondida).
create function proteger_anexo_da_vistoria() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare s text;
declare retirado timestamptz;
begin
  if tg_op = 'UPDATE' then
    raise exception 'O anexo não se altera; envie outro no lugar.' using errcode = 'P0001';
  end if;
  select v.situacao, p.retirado_em into s, retirado from vistoria_ponto p join vistoria v on v.id = p.vistoria_id
   where p.id = coalesce(new.ponto_id, old.ponto_id) for update of v;
  if s is distinct from 'concluida' or retirado is not null then
    raise exception '%', case s when 'em_andamento' then 'A resposta abre depois que a vistoria é concluída.' when 'respondida' then 'A resposta já foi concluída.' else 'Ponto não encontrado.' end using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;
create trigger vistoria_anexo_protegido before insert or update or delete on vistoria_anexo for each row execute function proteger_anexo_da_vistoria();
