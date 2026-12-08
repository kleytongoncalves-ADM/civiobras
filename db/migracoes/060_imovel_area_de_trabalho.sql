-- Imóvel como área de trabalho: veículos lotados, estoque do próprio imóvel, ordens de serviço
-- e o registro das planilhas de orçamento importadas.
--
-- Nada muda nos registros existentes: o estoque das obras continua igual (obra_id), e o imóvel
-- passa a ter estoque próprio no mesmo livro de movimentos, com o mesmo catálogo de materiais.

-- ---------------------------------------------------------------------------
-- Veículos e lotação
-- ---------------------------------------------------------------------------
create table veiculo (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  -- Placa sem hífen, maiúscula: modelo antigo (ABC1234) ou Mercosul (ABC1D23).
  placa text not null check (placa ~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$'),
  tipo text not null default 'automovel'
    check (tipo in ('automovel', 'utilitario', 'caminhonete', 'caminhao', 'motocicleta', 'maquina', 'outro')),
  marca text,
  modelo text not null check (btrim(modelo) <> ''),
  ano_fabricacao int check (ano_fabricacao between 1950 and 2100),
  ano_modelo int check (ano_modelo between 1950 and 2101),
  renavam text check (renavam is null or renavam ~ '^[0-9]{9,11}$'),
  patrimonio text,
  situacao text not null default 'ativo' check (situacao in ('ativo', 'manutencao', 'baixado')),
  observacao text,
  criado_por uuid references usuario(id),
  criado_em timestamptz not null default now(),
  alterado_por uuid references usuario(id),
  alterado_em timestamptz,
  check (ano_modelo is null or ano_fabricacao is null or ano_modelo between ano_fabricacao and ano_fabricacao + 1)
);
create unique index veiculo_placa_unica on veiculo (orgao_id, placa);

-- Lotação: em que imóvel o veículo fica, desde quando e até quando. Uma lotação vigente por veículo.
create table veiculo_lotacao (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  veiculo_id uuid not null references veiculo(id),
  imovel_id uuid not null references imovel(id),
  inicio date not null,
  fim date,
  responsavel text,
  motivo text,
  criado_por uuid references usuario(id),
  criado_em timestamptz not null default now(),
  check (fim is null or fim >= inicio)
);
create unique index veiculo_lotacao_vigente on veiculo_lotacao (veiculo_id) where fim is null;
create index veiculo_lotacao_por_imovel on veiculo_lotacao (imovel_id, inicio desc);

create function validar_lotacao() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare placa_txt text; nome_imovel text;
begin
  if tg_op = 'UPDATE' then
    if new.veiculo_id <> old.veiculo_id or new.imovel_id <> old.imovel_id or new.inicio <> old.inicio then
      raise exception 'Só o fim da lotação muda.' using errcode = 'P0001';
    end if;
    if old.fim is not null and new.fim is distinct from old.fim then
      raise exception 'Lotação encerrada não se altera.' using errcode = 'P0001';
    end if;
    return new;
  end if;
  if not exists (select 1 from imovel i where i.id = new.imovel_id and i.orgao_id = new.orgao_id and i.situacao = 'ativo') then
    raise exception 'Escolha um imóvel ativo.' using errcode = 'P0001';
  end if;
  select placa into placa_txt from veiculo v where v.id = new.veiculo_id and v.orgao_id = new.orgao_id;
  if placa_txt is null then
    raise exception 'Veículo não encontrado.' using errcode = 'P0001';
  end if;
  if exists (select 1 from veiculo where id = new.veiculo_id and situacao = 'baixado') then
    raise exception 'Veículo baixado não recebe lotação.' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtext('lotacao:' || new.veiculo_id::text));
  -- Períodos do mesmo veículo não se sobrepõem.
  if exists (select 1 from veiculo_lotacao l where l.veiculo_id = new.veiculo_id
               and daterange(l.inicio, coalesce(l.fim, 'infinity'::date), '[]') && daterange(new.inicio, coalesce(new.fim, 'infinity'::date), '[]')) then
    select i.nome into nome_imovel from veiculo_lotacao l join imovel i on i.id = l.imovel_id
     where l.veiculo_id = new.veiculo_id and daterange(l.inicio, coalesce(l.fim, 'infinity'::date), '[]') && daterange(new.inicio, coalesce(new.fim, 'infinity'::date), '[]')
     order by l.inicio desc limit 1;
    raise exception 'O veículo % já está lotado em % nesse período. Encerre aquela lotação antes.', placa_txt, nome_imovel using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger veiculo_lotacao_valida before insert or update on veiculo_lotacao for each row execute function validar_lotacao();
create trigger veiculo_lotacao_sem_exclusao before delete on veiculo_lotacao for each row execute function proibir_exclusao();

-- A lotação aparece no histórico do imóvel.
create function evento_lotacao() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare placa_txt text;
begin
  select placa into placa_txt from veiculo where id = new.veiculo_id;
  if placa_txt ~ '^[A-Z]{3}[0-9]{4}$' then placa_txt := substr(placa_txt, 1, 3) || '-' || substr(placa_txt, 4); end if;
  if tg_op = 'INSERT' then
    insert into imovel_evento (orgao_id, imovel_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
    values (new.orgao_id, new.imovel_id, 'veiculo', 'Veículo ' || placa_txt || ' lotado neste imóvel.', ctx_usuario(), 'veiculo', new.veiculo_id);
  elsif new.fim is not null and old.fim is null then
    insert into imovel_evento (orgao_id, imovel_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
    values (new.orgao_id, new.imovel_id, 'veiculo', 'Lotação do veículo ' || placa_txt || ' encerrada.', ctx_usuario(), 'veiculo', new.veiculo_id);
  end if;
  return new;
end $$;
create trigger veiculo_lotacao_evento after insert or update on veiculo_lotacao for each row execute function evento_lotacao();

create trigger veiculo_carimbo before insert or update on veiculo for each row execute function carimbar();
create trigger veiculo_auditoria after insert or update on veiculo for each row execute function auditar();
create trigger veiculo_sem_exclusao before delete on veiculo for each row execute function proibir_exclusao();

-- ---------------------------------------------------------------------------
-- Estoque do imóvel: o mesmo livro de movimentos, com o local sendo a obra ou o imóvel
-- ---------------------------------------------------------------------------
alter table movimento_estoque alter column obra_id drop not null;
alter table movimento_estoque add column imovel_id uuid references imovel(id);
alter table movimento_estoque add column imovel_destino_id uuid references imovel(id);

do $$
declare r record;
begin
  -- Regras antigas que citam só a obra saem; entram as mesmas regras valendo para obra ou imóvel.
  for r in select conname from pg_constraint
            where conrelid = 'movimento_estoque'::regclass and contype = 'c'
              and (pg_get_constraintdef(oid) like '%transferencia_saida%obra_destino_id%'
                   or pg_get_constraintdef(oid) like '%saida%item_servico_id%') loop
    execute format('alter table movimento_estoque drop constraint %I', r.conname);
  end loop;
end $$;

alter table movimento_estoque add constraint movimento_um_local check (num_nonnulls(obra_id, imovel_id) = 1);
alter table movimento_estoque add constraint movimento_saida_com_destino check (
  tipo <> 'saida' or item_servico_id is not null or (imovel_id is not null and coalesce(btrim(observacao), '') <> ''));
alter table movimento_estoque add constraint movimento_item_so_na_obra check (item_servico_id is null or obra_id is not null);
alter table movimento_estoque add constraint movimento_transferencia_destino check (
  tipo <> 'transferencia_saida' or (
    num_nonnulls(obra_destino_id, imovel_destino_id) = 1
    and (obra_destino_id is null or obra_destino_id is distinct from obra_id)
    and (imovel_destino_id is null or imovel_destino_id is distinct from imovel_id)));
create index movimento_por_imovel on movimento_estoque (imovel_id, material_id, data) where imovel_id is not null;

create or replace function validar_movimento() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  saldo numeric;
  valor numeric;
  ok boolean;
  onde text := case when new.obra_id is not null then 'na obra' else 'no imóvel' end;
begin
  if new.data > hoje_local() then
    raise exception 'A data do movimento não pode ser futura.' using errcode = 'P0001';
  end if;
  if new.tipo = 'entrada' and new.recebimento_item_id is null then
    raise exception 'Entrada de material é feita pelo recebimento do pedido.' using errcode = 'P0001';
  end if;
  if new.tipo = 'transferencia_entrada' and new.par_id is null then
    raise exception 'Entrada por transferência nasce da saída do outro local.' using errcode = 'P0001';
  end if;
  if new.imovel_id is not null and new.tipo <> 'transferencia_entrada'
     and not exists (select 1 from imovel i where i.id = new.imovel_id and i.orgao_id = new.orgao_id and i.situacao = 'ativo') then
    raise exception 'Imóvel inativo não movimenta estoque.' using errcode = 'P0001';
  end if;
  if new.imovel_destino_id is not null
     and not exists (select 1 from imovel i where i.id = new.imovel_destino_id and i.orgao_id = new.orgao_id and i.situacao = 'ativo') then
    raise exception 'Escolha um imóvel ativo como destino.' using errcode = 'P0001';
  end if;
  if new.item_servico_id is not null then
    select true into ok from item_servico i join contrato k on k.id = i.contrato_id where i.id = new.item_servico_id and k.obra_id = new.obra_id;
    if ok is null then
      raise exception 'O item de serviço não é desta obra.' using errcode = 'P0001';
    end if;
  end if;
  perform pg_advisory_xact_lock(hashtext(coalesce(new.obra_id, new.imovel_id)::text || new.material_id::text));
  select coalesce(sum(sinal_movimento(tipo) * quantidade), 0), coalesce(sum(sinal_movimento(tipo) * quantidade * custo_unitario), 0)
    into saldo, valor from movimento_estoque
   where material_id = new.material_id
     and case when new.obra_id is not null then obra_id = new.obra_id else imovel_id = new.imovel_id end;
  if sinal_movimento(new.tipo) < 0 then
    if new.quantidade > saldo then
      raise exception 'Estoque insuficiente: saldo de % %.', replace(trim_scale(saldo)::text, '.', ','), onde using errcode = 'P0001';
    end if;
    -- Saída pelo custo médio do estoque.
    new.custo_unitario := case when saldo > 0 then round(greatest(valor, 0) / saldo, 4) else 0 end;
  elsif new.tipo = 'ajuste_entrada' and new.custo_unitario = 0 and saldo > 0 then
    new.custo_unitario := round(greatest(valor, 0) / saldo, 4);
  end if;
  return new;
end $$;

-- Transferência: a saída gera a entrada no destino (obra ou imóvel) pelo mesmo custo.
create or replace function transferir_estoque() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.tipo = 'transferencia_saida' then
    insert into movimento_estoque (orgao_id, obra_id, imovel_id, material_id, data, tipo, quantidade, custo_unitario, par_id, observacao, criado_por)
    values (new.orgao_id, new.obra_destino_id, new.imovel_destino_id, new.material_id, new.data, 'transferencia_entrada', new.quantidade,
            new.custo_unitario, new.id, new.observacao, new.criado_por);
  end if;
  return new;
end $$;

alter table estoque_minimo alter column obra_id drop not null;
alter table estoque_minimo add column imovel_id uuid references imovel(id);
alter table estoque_minimo add column local_armazenagem text;
alter table estoque_minimo add constraint estoque_minimo_um_local check (num_nonnulls(obra_id, imovel_id) = 1);
create unique index estoque_minimo_por_imovel on estoque_minimo (imovel_id, material_id) where imovel_id is not null;

-- ---------------------------------------------------------------------------
-- Ordens de serviço
-- ---------------------------------------------------------------------------
-- Duas naturezas: solicitação interna de manutenção (equipe própria, sem contrato) e ordem de execução
-- vinculada a um contrato. A ordem de serviço de início da obra continua na ficha da obra.
create table ordem_servico (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  ano int not null,
  numero int not null check (numero > 0),
  tipo text not null check (tipo in ('manutencao', 'execucao')),
  imovel_id uuid references imovel(id),
  obra_id uuid references obra(id),
  contrato_id uuid references contrato(id),
  veiculo_id uuid references veiculo(id),
  titulo text not null check (btrim(titulo) <> '' and length(titulo) <= 160),
  descricao text,
  solicitante text,
  responsavel_id uuid references usuario(id),
  prazo date,
  prioridade text not null default 'normal' check (prioridade in ('baixa', 'normal', 'alta', 'urgente')),
  situacao text not null default 'aberta' check (situacao in ('aberta', 'em_andamento', 'concluida', 'cancelada')),
  conclusao text,
  concluida_em timestamptz,
  motivo_cancelamento text,
  criado_por uuid references usuario(id),
  criado_em timestamptz not null default now(),
  alterado_por uuid references usuario(id),
  alterado_em timestamptz,
  unique (orgao_id, ano, numero),
  check (tipo <> 'execucao' or contrato_id is not null),
  check (num_nonnulls(imovel_id, obra_id, veiculo_id) > 0),
  check (situacao <> 'concluida' or coalesce(btrim(conclusao), '') <> ''),
  check (situacao <> 'cancelada' or coalesce(btrim(motivo_cancelamento), '') <> '')
);
create index ordem_servico_por_imovel on ordem_servico (imovel_id, situacao) where imovel_id is not null;
create index ordem_servico_por_obra on ordem_servico (obra_id) where obra_id is not null;

create table ordem_servico_evento (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  ordem_id uuid not null references ordem_servico(id),
  quando timestamptz not null default now(),
  resumo text not null,
  usuario_id uuid references usuario(id)
);
create index ordem_servico_evento_por_ordem on ordem_servico_evento (ordem_id, quando desc);
create trigger ordem_servico_evento_sem_exclusao before delete on ordem_servico_evento for each row execute function proibir_exclusao();
create trigger ordem_servico_evento_sem_alteracao before update on ordem_servico_evento for each row execute function proibir_alteracao();

create function validar_ordem_servico() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare k_obra uuid; b_imovel uuid; i_nome text; b_nome text;
begin
  if tg_op = 'UPDATE' then
    if new.numero <> old.numero or new.ano <> old.ano or new.tipo <> old.tipo then
      raise exception 'Número e natureza da ordem de serviço não mudam.' using errcode = 'P0001';
    end if;
    if old.situacao in ('concluida', 'cancelada') and (to_jsonb(new) - 'alterado_por' - 'alterado_em') is distinct from (to_jsonb(old) - 'alterado_por' - 'alterado_em') then
      raise exception 'Ordem de serviço encerrada não se altera.' using errcode = 'P0001';
    end if;
  end if;
  -- Contrato define a obra; a obra com imóvel define o imóvel.
  if new.contrato_id is not null then
    select obra_id into k_obra from contrato where id = new.contrato_id and orgao_id = new.orgao_id;
    if k_obra is null then raise exception 'Contrato não encontrado.' using errcode = 'P0001'; end if;
    if new.obra_id is not null and new.obra_id <> k_obra then
      raise exception 'O contrato é de outra obra.' using errcode = 'P0001';
    end if;
    new.obra_id := k_obra;
  end if;
  if new.obra_id is not null then
    select imovel_id, nome into b_imovel, b_nome from obra where id = new.obra_id and orgao_id = new.orgao_id;
    if not found then raise exception 'Obra não encontrada.' using errcode = 'P0001'; end if;
    if b_imovel is not null and new.imovel_id is not null and new.imovel_id <> b_imovel then
      select nome into i_nome from imovel where id = b_imovel;
      raise exception 'A obra % está no imóvel %. Escolha esse imóvel ou outra obra.', b_nome, i_nome using errcode = 'P0001';
    end if;
    new.imovel_id := coalesce(new.imovel_id, b_imovel);
  end if;
  if new.imovel_id is not null and (tg_op = 'INSERT' or new.imovel_id is distinct from old.imovel_id)
     and not exists (select 1 from imovel where id = new.imovel_id and orgao_id = new.orgao_id and situacao = 'ativo') then
    raise exception 'Escolha um imóvel ativo.' using errcode = 'P0001';
  end if;
  if new.veiculo_id is not null and not exists (select 1 from veiculo where id = new.veiculo_id and orgao_id = new.orgao_id) then
    raise exception 'Veículo não encontrado.' using errcode = 'P0001';
  end if;
  if new.situacao = 'concluida' and (tg_op = 'INSERT' or old.situacao <> 'concluida') then new.concluida_em := now(); end if;
  return new;
end $$;
create trigger ordem_servico_valida before insert or update on ordem_servico for each row execute function validar_ordem_servico();

create function evento_ordem_servico() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare rotulo text := 'OS ' || lpad(new.numero::text, 3, '0') || '/' || new.ano; mudou text[] := '{}';
begin
  if tg_op = 'INSERT' then
    insert into ordem_servico_evento (orgao_id, ordem_id, resumo, usuario_id) values (new.orgao_id, new.id, 'Ordem de serviço aberta.', ctx_usuario());
    if new.imovel_id is not null then
      insert into imovel_evento (orgao_id, imovel_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
      values (new.orgao_id, new.imovel_id, 'ordem_servico', rotulo || ' aberta: ' || new.titulo || '.', ctx_usuario(), 'ordem_servico', new.id);
    end if;
    return new;
  end if;
  if new.situacao is distinct from old.situacao then
    insert into ordem_servico_evento (orgao_id, ordem_id, resumo, usuario_id)
    values (new.orgao_id, new.id,
            case new.situacao when 'em_andamento' then 'Execução iniciada.' when 'concluida' then 'Concluída: ' || new.conclusao
                              when 'cancelada' then 'Cancelada: ' || new.motivo_cancelamento else 'Reaberta.' end, ctx_usuario());
    if new.imovel_id is not null and new.situacao in ('concluida', 'cancelada') then
      insert into imovel_evento (orgao_id, imovel_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
      values (new.orgao_id, new.imovel_id, 'ordem_servico', rotulo || case new.situacao when 'concluida' then ' concluída.' else ' cancelada.' end,
              ctx_usuario(), 'ordem_servico', new.id);
    end if;
  end if;
  if new.responsavel_id is distinct from old.responsavel_id then mudou := array_append(mudou, 'responsável'); end if;
  if new.prazo is distinct from old.prazo then mudou := array_append(mudou, 'prazo'); end if;
  if new.prioridade is distinct from old.prioridade then mudou := array_append(mudou, 'prioridade'); end if;
  if new.titulo is distinct from old.titulo or new.descricao is distinct from old.descricao then mudou := array_append(mudou, 'descrição'); end if;
  if new.obra_id is distinct from old.obra_id or new.contrato_id is distinct from old.contrato_id or new.veiculo_id is distinct from old.veiculo_id then
    mudou := array_append(mudou, 'vínculos');
  end if;
  if array_length(mudou, 1) > 0 then
    insert into ordem_servico_evento (orgao_id, ordem_id, resumo, usuario_id)
    values (new.orgao_id, new.id, 'Alterado: ' || array_to_string(mudou, ', ') || '.', ctx_usuario());
  end if;
  return new;
end $$;
create trigger ordem_servico_evento after insert or update on ordem_servico for each row execute function evento_ordem_servico();
create trigger ordem_servico_carimbo before insert or update on ordem_servico for each row execute function carimbar();
create trigger ordem_servico_auditoria after insert or update on ordem_servico for each row execute function auditar();
create trigger ordem_servico_sem_exclusao before delete on ordem_servico for each row execute function proibir_exclusao();

-- ---------------------------------------------------------------------------
-- Importação de orçamento (planilha sintética e analítica)
-- ---------------------------------------------------------------------------
-- Cada envio fica registrado com os arquivos, a leitura e as correções feitas na conferência.
-- Só vira orçamento quando a pessoa confirma; com divergência crítica, fica pendente.
create table orcamento_importacao (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  situacao text not null default 'conferencia' check (situacao in ('conferencia', 'concluida', 'descartada')),
  imovel_id uuid references imovel(id),
  obra_id uuid references obra(id),
  -- Orçamento existente que recebe a importação como nova versão (opcional).
  orcamento_base_id uuid references orcamento(id),
  -- Orçamento criado ao concluir.
  orcamento_id uuid references orcamento(id),
  nome text,
  assinatura text not null check (assinatura ~ '^[0-9a-f]{64}$'),
  leitura jsonb not null,
  ajustes jsonb not null default '{}',
  criado_por uuid references usuario(id),
  criado_em timestamptz not null default now(),
  alterado_por uuid references usuario(id),
  alterado_em timestamptz,
  concluida_por uuid references usuario(id),
  concluida_em timestamptz,
  check (situacao <> 'concluida' or orcamento_id is not null)
);
create index orcamento_importacao_por_assinatura on orcamento_importacao (orgao_id, assinatura);
create index orcamento_importacao_por_orcamento on orcamento_importacao (orcamento_id) where orcamento_id is not null;
create trigger orcamento_importacao_carimbo before insert or update on orcamento_importacao for each row execute function carimbar();
create trigger orcamento_importacao_sem_exclusao before delete on orcamento_importacao for each row execute function proibir_exclusao();

create table orcamento_importacao_arquivo (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  importacao_id uuid not null references orcamento_importacao(id),
  nome_arquivo text not null check (btrim(nome_arquivo) <> ''),
  mime text not null,
  tamanho int not null check (tamanho > 0),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  conteudo bytea,
  arquivo text,
  enviado_por uuid references usuario(id),
  enviado_em timestamptz not null default now(),
  check ((conteudo is null) <> (arquivo is null))
);
create index orcamento_importacao_arquivo_por_importacao on orcamento_importacao_arquivo (importacao_id);
create trigger orcamento_importacao_arquivo_sem_exclusao before delete on orcamento_importacao_arquivo for each row execute function proibir_exclusao();
create trigger orcamento_importacao_arquivo_sem_alteracao before update on orcamento_importacao_arquivo for each row execute function proibir_alteracao();

-- BDI informado na planilha importada: quando existe, vale no lugar do cálculo pelas parcelas, com a origem anotada.
alter table orcamento add column bdi_importado jsonb
  check (bdi_importado is null or (bdi_importado ? 'obra' and bdi_importado ? 'origem'));
-- Onde o item estava na planilha (arquivo, aba e linha) e os valores originais.
alter table orcamento_item add column origem_planilha jsonb;

-- ---------------------------------------------------------------------------
-- Proteção por empresa e acesso do papel do sistema
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['veiculo', 'veiculo_lotacao', 'ordem_servico', 'ordem_servico_evento', 'orcamento_importacao', 'orcamento_importacao_arquivo'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('create policy %I on %I using (orgao_id = ctx_orgao()) with check (orgao_id = ctx_orgao())', t || '_por_orgao', t);
    if exists (select 1 from pg_roles where rolname = 'civiobra_app') then
      execute format('grant select, insert, update, delete on %I to civiobra_app', t);
    end if;
  end loop;
end $$;
