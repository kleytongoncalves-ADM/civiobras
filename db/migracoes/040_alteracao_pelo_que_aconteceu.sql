-- 040: alterações do contrato classificadas pelo que aconteceu.
--
-- 1. Reequilíbrio econômico-financeiro é alteração por acordo entre as partes (Lei 14.133/2021, art. 124, II, d)
--    e passa a ser efeito de termo aditivo, com evento, pedido, matriz de riscos, memória de cálculo e parecer.
--    Apostila fica para o que não altera o contrato, como o reajuste previsto nele (art. 136, I).
-- 2. A revisão de preço guarda o instrumento que a formalizou: apostila ou termo aditivo.
--    Os reequilíbrios já registrados como apostila ficam como estão, marcados, para preservar o histórico.
-- 3. O aditivo guarda o que aconteceu (quantidade, especificação, prazo, evento extraordinário).

alter table aditivo add column if not exists ocorrencias text[] not null default '{}';
alter table aditivo add column if not exists reequilibrio_percentual numeric(9,4);
alter table aditivo add column if not exists reequilibrio_inicio date;
alter table aditivo add column if not exists reequilibrio_evento text;
alter table aditivo add column if not exists reequilibrio_risco text;
alter table aditivo add column if not exists reequilibrio_pedido_em date;
alter table aditivo add column if not exists reequilibrio_documento text;
alter table aditivo add column if not exists reequilibrio_memoria text;
alter table aditivo drop constraint if exists aditivo_reequilibrio_check;
alter table aditivo add constraint aditivo_reequilibrio_check check (
  (reequilibrio_percentual is null or (reequilibrio_percentual > -100 and reequilibrio_percentual <> 0))
  and (reequilibrio_evento is null or reequilibrio_evento in ('forca_maior', 'caso_fortuito', 'fato_principe', 'tributos', 'fato_administracao', 'imprevisivel', 'alteracao_unilateral'))
  and (reequilibrio_risco is null or reequilibrio_risco in ('contratante', 'contratado', 'compartilhado', 'sem_matriz'))
  and ocorrencias <@ array['quantidade', 'especificacao', 'atraso', 'evento']::text[]
);
comment on column aditivo.ocorrencias is 'O que aconteceu com o contrato: quantidade, especificacao, atraso, evento.';
comment on column aditivo.reequilibrio_percentual is 'Reequilíbrio econômico-financeiro formalizado por este termo (sobre os preços a partir de reequilibrio_inicio).';

alter table revisao_preco add column if not exists instrumento text not null default 'apostila';
alter table revisao_preco add column if not exists aditivo_id uuid references aditivo(id);
alter table revisao_preco add column if not exists fundamento text;
alter table revisao_preco drop constraint if exists revisao_instrumento_check;
alter table revisao_preco add constraint revisao_instrumento_check check (
  instrumento in ('apostila', 'aditivo') and (instrumento = 'apostila') = (aditivo_id is null)
);
create unique index if not exists revisao_por_aditivo on revisao_preco (aditivo_id) where aditivo_id is not null;
comment on column revisao_preco.instrumento is 'apostila: reajuste previsto no contrato (art. 136, I). aditivo: reequilíbrio formalizado por termo aditivo (art. 124, II, d).';

create or replace function proteger_aditivo() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  k contrato%rowtype;
  base numeric;
  limite_acr numeric;
  acr numeric;
  sup numeric;
  acr_total numeric;
  sup_total numeric;
  vig date;
  item record;
begin
  select * into k from contrato where id = new.contrato_id;
  if tg_op = 'INSERT' then
    if new.situacao <> 'rascunho' then
      raise exception 'O aditivo começa em elaboração.' using errcode = 'P0001';
    end if;
    if k.situacao <> 'vigente' then
      raise exception 'Só contrato vigente recebe aditivo.' using errcode = 'P0001';
    end if;
    return new;
  end if;
  if old.situacao <> 'rascunho' then
    raise exception 'Aditivo assinado ou cancelado não pode ser alterado.' using errcode = 'P0001';
  end if;
  if new.contrato_id is distinct from old.contrato_id or new.numero is distinct from old.numero then
    raise exception 'Contrato e número do aditivo não mudam.' using errcode = 'P0001';
  end if;
  if new.situacao = 'rascunho' then return new; end if;
  if new.situacao = 'cancelado' then return new; end if;

  -- Assinatura
  if k.situacao <> 'vigente' then
    raise exception 'Só contrato vigente recebe aditivo.' using errcode = 'P0001';
  end if;
  vig := vigencia_vigente(k.id);
  if new.data_assinatura is null then
    raise exception 'Informe a data de assinatura do aditivo.' using errcode = 'P0001';
  end if;
  if new.data_assinatura < k.data_assinatura or new.data_assinatura > vig then
    raise exception 'O aditivo é assinado dentro da vigência do contrato (até %).', to_char(vig, 'DD/MM/YYYY') using errcode = 'P0001';
  end if;
  if new.nova_vigencia is not null and new.nova_vigencia <= vig then
    raise exception 'A nova vigência deve ser posterior à atual (%).', to_char(vig, 'DD/MM/YYYY') using errcode = 'P0001';
  end if;
  if exists (select 1 from item_servico where aditivo_id = new.id and not exists (select 1 from aditivo_item where item_servico_id = item_servico.id and aditivo_id = new.id)) then
    raise exception 'Há item novo sem quantidade no aditivo.' using errcode = 'P0001';
  end if;
  select coalesce(sum(valor) filter (where valor > 0), 0), coalesce(-sum(valor) filter (where valor < 0), 0)
    into acr, sup from aditivo_item where aditivo_id = new.id;
  if acr = 0 and sup = 0 and new.prazo_dias = 0 and new.nova_vigencia is null and new.reequilibrio_percentual is null then
    raise exception 'O aditivo não altera valor, prazo, vigência nem preços.' using errcode = 'P0001';
  end if;

  -- Reequilíbrio econômico-financeiro (Lei 14.133/2021, art. 124, II, d; arts. 130, 131 e 134).
  if new.reequilibrio_percentual is not null then
    if new.reequilibrio_evento is null then
      raise exception 'Informe o evento que motivou o reequilíbrio.' using errcode = 'P0001';
    end if;
    if new.reequilibrio_inicio is null then
      raise exception 'Informe a data a partir da qual valem os novos preços.' using errcode = 'P0001';
    end if;
    if new.reequilibrio_inicio < k.data_assinatura then
      raise exception 'Os novos preços não podem valer antes da assinatura do contrato.' using errcode = 'P0001';
    end if;
    if coalesce(btrim(new.reequilibrio_memoria), '') = '' then
      raise exception 'Informe a memória de cálculo do reequilíbrio.' using errcode = 'P0001';
    end if;
    if coalesce(btrim(new.reequilibrio_documento), '') = '' then
      raise exception 'Informe o processo ou parecer que analisou o reequilíbrio.' using errcode = 'P0001';
    end if;
    if new.reequilibrio_pedido_em is not null and (new.reequilibrio_pedido_em < k.data_assinatura or new.reequilibrio_pedido_em > vig) then
      raise exception 'O pedido de reequilíbrio deve ser feito durante a vigência do contrato (Lei 14.133/2021, art. 131, parágrafo único).' using errcode = 'P0001';
    end if;
    if new.reequilibrio_risco = 'contratado' and new.reequilibrio_evento not in ('tributos', 'alteracao_unilateral') then
      raise exception 'O evento está atribuído ao contratado na matriz de riscos. Nesse caso não cabe reequilíbrio (Lei 14.133/2021, art. 103, § 5º).' using errcode = 'P0001';
    end if;
  end if;

  -- Limites: sobre o valor inicial atualizado pelos reajustes, sem compensação.
  base := round(k.valor_inicial * fator_revisao(k.id, new.data_assinatura, true), 2);
  limite_acr := round(base * case when k.natureza = 'reforma' then 0.50 else 0.25 end, 2);
  select coalesce(sum(valor_acrescimo), 0), coalesce(sum(valor_supressao), 0) into acr_total, sup_total
    from aditivo where contrato_id = k.id and situacao = 'assinado';
  if acr_total + acr > limite_acr then
    raise exception 'Os acréscimos somam R$ % e passam do limite de % do valor inicial atualizado (R$ %).',
      moeda_br(acr_total + acr), case when k.natureza = 'reforma' then '50%' else '25%' end, moeda_br(limite_acr) using errcode = 'P0001';
  end if;
  if sup_total + sup > round(base * 0.25, 2) then
    raise exception 'As supressões somam R$ % e passam do limite de 25%% do valor inicial atualizado (R$ %).',
      moeda_br(sup_total + sup), moeda_br(round(base * 0.25, 2)) using errcode = 'P0001';
  end if;

  -- Supressão não fica abaixo do já medido.
  for item in
    select i.numero, quantidade_vigente(i.id) + ai.quantidade as nova,
           (select coalesce(sum(x.quantidade), 0) from item_medido x join medicao y on y.id = x.medicao_id
             where x.item_servico_id = i.id and y.situacao <> 'cancelada') as medido
      from aditivo_item ai join item_servico i on i.id = ai.item_servico_id
     where ai.aditivo_id = new.id and ai.quantidade < 0
  loop
    if item.nova < item.medido then
      raise exception 'Item %: a supressão deixa a quantidade abaixo do já medido (%).', item.numero,
        replace(trim_scale(item.medido)::text, '.', ',') using errcode = 'P0001';
    end if;
  end loop;

  new.valor_acrescimo := acr;
  new.valor_supressao := sup;
  new.assinado_por := coalesce(new.assinado_por, ctx_usuario());
  new.assinado_em := coalesce(new.assinado_em, now());
  return new;
end $$;

create or replace function validar_revisao() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  k contrato%rowtype;
  ad aditivo%rowtype;
  ultimo date;
  aniversario date;
begin
  select * into k from contrato where id = new.contrato_id for update;
  if k.situacao <> 'vigente' then
    raise exception 'Só contrato vigente recebe revisão de preço.' using errcode = 'P0001';
  end if;
  if new.inicio < k.data_assinatura then
    raise exception 'O início da revisão é anterior à assinatura do contrato.' using errcode = 'P0001';
  end if;
  if new.tipo = 'reajuste' then
    if new.instrumento <> 'apostila' then
      raise exception 'O reajuste previsto no contrato é registrado por apostila.' using errcode = 'P0001';
    end if;
    if new.percentual <> round((new.indice_atual / new.indice_base - 1) * 100, 4) then
      raise exception 'O percentual do reajuste não confere com os índices.' using errcode = 'P0001';
    end if;
    select max(inicio) into ultimo from revisao_preco where contrato_id = k.id and tipo = 'reajuste';
    aniversario := (coalesce(ultimo, k.data_base, k.data_assinatura) + interval '1 year')::date;
    if new.inicio < aniversario then
      raise exception 'O reajuste só vale após 12 meses da % (a partir de %).',
        case when ultimo is null then 'data-base do orçamento' else 'último reajuste' end, to_char(aniversario, 'DD/MM/YYYY') using errcode = 'P0001';
    end if;
  else
    -- Reequilíbrio: só pelo termo aditivo assinado que o formaliza, com o mesmo percentual e início.
    if new.instrumento <> 'aditivo' then
      raise exception 'O reequilíbrio econômico-financeiro é formalizado por termo aditivo (Lei 14.133/2021, art. 124, II, d), não por apostila.' using errcode = 'P0001';
    end if;
    select * into ad from aditivo where id = new.aditivo_id;
    if ad.id is null or ad.contrato_id <> k.id or ad.situacao <> 'assinado'
       or ad.reequilibrio_percentual is distinct from new.percentual or ad.reequilibrio_inicio is distinct from new.inicio then
      raise exception 'O reequilíbrio não confere com o termo aditivo assinado.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

create or replace function evento_aditivo() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  k contrato%rowtype;
  partes text[] := '{}';
begin
  if new.situacao = 'assinado' and old.situacao = 'rascunho' then
    select * into k from contrato where id = new.contrato_id;
    if new.valor_acrescimo - new.valor_supressao <> 0 then partes := partes || ('R$ ' || moeda_br(new.valor_acrescimo - new.valor_supressao)); end if;
    if new.prazo_dias > 0 then partes := partes || ('+' || new.prazo_dias || ' dias de prazo'); end if;
    if new.reequilibrio_percentual is not null then
      partes := partes || ('reequilíbrio de ' || replace(trim_scale(new.reequilibrio_percentual)::text, '.', ',') || '% a partir de ' || to_char(new.reequilibrio_inicio, 'DD/MM/YYYY'));
    end if;
    insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
    values (new.orgao_id, k.obra_id, 'contrato',
            lpad(new.numero::text, 2, '0') || 'º termo aditivo do contrato ' || k.numero || ' assinado'
            || case when cardinality(partes) > 0 then ': ' || array_to_string(partes, ', ') else '' end || '.',
            ctx_usuario(), 'aditivo', new.id);
  end if;
  return new;
end $$;

-- O reequilíbrio já aparece no evento do aditivo; a revisão gerada por ele não repete o registro.
create or replace function evento_revisao() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare k contrato%rowtype;
begin
  if new.instrumento = 'aditivo' then return new; end if;
  select * into k from contrato where id = new.contrato_id;
  insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
  values (new.orgao_id, k.obra_id, 'contrato',
          case new.tipo when 'reajuste' then 'Reajuste' else 'Reequilíbrio' end || ' de '
          || replace(trim_scale(new.percentual)::text, '.', ',') || '% no contrato ' || k.numero
          || ', a partir de ' || to_char(new.inicio, 'DD/MM/YYYY') || ', por apostila.', ctx_usuario(), 'contrato', new.contrato_id);
  return new;
end $$;
