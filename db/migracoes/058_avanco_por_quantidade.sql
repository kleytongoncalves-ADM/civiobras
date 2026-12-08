-- Avanço da atividade calculado pela quantidade lançada no diário de obra.
--
-- Atividade com item do contrato recebe no diário só a quantidade executada, na unidade do item.
-- Ao assinar o diário, o avanço acumulado é a soma das quantidades dos diários assinados dividida pela
-- quantidade prevista da atividade no contrato vigente (item × parcela), com duas casas e teto de 100%.
-- O que já estava informado antes (percentual digitado, avanço lançado no cronograma, medição aprovada
-- ou ajuste) é o ponto de partida: as quantidades posteriores somam sobre ele.
-- Atividade sem item continua com o percentual digitado. Nada daqui altera medição nem pagamento.

-- Ajuste do avanço de atividade com item: percentual informado com justificativa, no lugar da quantidade.
alter table diario_servico
  add column ajuste boolean not null default false,
  add constraint diario_servico_ajuste_completo check (
    not ajuste or (atividade_id is not null and avanco_pct is not null and quantidade is null
                   and length(btrim(coalesce(justificativa, ''))) >= 10));

-- calculado: o valor saiu da conta das quantidades. herdado: veio copiado da linha de base anterior
-- (vale como ponto de partida na nova, porque as quantidades antigas apontam para a atividade de origem).
alter table avanco
  add column calculado boolean not null default false,
  add column herdado boolean not null default false,
  add column quantidade_acumulada numeric(16,4),
  add column quantidade_prevista numeric(16,4),
  add constraint avanco_calculado_com_quantidade check (
    not calculado or (quantidade_acumulada is not null and quantidade_prevista > 0));

-- O recálculo regrava as datas seguintes na ordem; a checagem contra a data posterior fica para o fim dele.
create or replace function validar_avanco() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  s situacao_cronograma;
  ini date;
  anterior numeric;
  posterior numeric;
begin
  select c.situacao, c.inicio into s, ini from atividade a join cronograma c on c.id = a.cronograma_id where a.id = new.atividade_id;
  if s is distinct from 'linha_base' then
    raise exception 'O avanço é registrado na linha de base em vigor.' using errcode = 'P0001';
  end if;
  if new.data < ini then
    raise exception 'A data do avanço é anterior ao início do cronograma.' using errcode = 'P0001';
  end if;
  if new.data > current_date + 1 and coalesce(current_setting('app.copiando_avanco', true), '') <> 'sim' then
    raise exception 'A data do avanço não pode ser futura.' using errcode = 'P0001';
  end if;
  select percentual into anterior from avanco where atividade_id = new.atividade_id and data <= new.data order by data desc, criado_em desc limit 1;
  select percentual into posterior from avanco where atividade_id = new.atividade_id and data > new.data order by data, criado_em limit 1;
  if new.percentual < coalesce(anterior, 0) and not new.recuo then
    raise exception 'O avanço acumulado não pode ser menor que o registrado antes (% %%) sem justificativa.', replace(trim_scale(anterior)::text, '.', ',') using errcode = 'P0001';
  end if;
  if new.recuo and new.percentual >= coalesce(anterior, 0) then
    raise exception 'Só é recuo o avanço menor que o registrado antes (% %%).', replace(trim_scale(coalesce(anterior, 0))::text, '.', ',') using errcode = 'P0001';
  end if;
  if posterior is not null and new.percentual > posterior
     and coalesce(current_setting('app.recalculando_avanco', true), '') <> 'sim' then
    raise exception 'Já existe avanço menor registrado em data posterior (% %%).', replace(trim_scale(posterior)::text, '.', ',') using errcode = 'P0001';
  end if;
  return new;
end $$;

-- Refaz o avanço calculado de uma atividade a partir de uma data. Para cada dia com quantidade em diário
-- assinado: ponto de partida (último valor informado até o dia) + quantidade somada depois dele ÷ prevista.
-- O valor não passa de 100% nem do próximo valor informado em data posterior.
create function recalcular_avanco_por_quantidade(p_atividade uuid, p_desde date, p_diario int) returns void
language plpgsql set search_path = public, pg_temp as $$
declare
  at record;
  dia record;
  base record;
  teto numeric;
  soma numeric;
  valor numeric;
  atual numeric;
begin
  select a.orgao_id, (quantidade_vigente(i.id) * a.parcela / 100) as prevista
    into at from atividade a join item_servico i on i.id = a.item_servico_id where a.id = p_atividade;
  if not found or at.prevista is null or at.prevista <= 0 then
    return;
  end if;
  perform set_config('app.recalculando_avanco', 'sim', true);
  for dia in
    select x.data, max(x.numero) as numero
      from diario_servico s join diario x on x.id = s.diario_id
     where s.atividade_id = p_atividade and s.quantidade is not null and s.avanco_pct is null
       and x.situacao = 'assinado' and x.data >= p_desde
     group by x.data order by x.data
  loop
    select v.data, v.percentual, v.criado_em into base from avanco v
     where v.atividade_id = p_atividade and (not v.calculado or v.herdado) and v.data <= dia.data
     order by v.data desc, v.criado_em desc limit 1;
    -- Soma o que foi assinado depois do ponto de partida. No mesmo dia, só o diário assinado depois dele.
    select coalesce(sum(s.quantidade), 0) into soma
      from diario_servico s join diario x on x.id = s.diario_id
     where s.atividade_id = p_atividade and s.quantidade is not null and s.avanco_pct is null
       and x.situacao = 'assinado' and x.data <= dia.data
       and (base.data is null or x.data > base.data or (x.data = base.data and x.assinado_em > base.criado_em));
    valor := least(100, coalesce(base.percentual, 0) + round(soma / at.prevista * 100, 2));
    select v.percentual into teto from avanco v
     where v.atividade_id = p_atividade and (not v.calculado or v.herdado) and v.data > dia.data
     order by v.data, v.criado_em desc limit 1;
    select v.percentual into atual from avanco v
     where v.atividade_id = p_atividade and v.data <= dia.data order by v.data desc, v.criado_em desc limit 1;
    -- Diário assinado depois de um valor informado em data posterior: o avanço não passa do que foi informado.
    if valor > coalesce(atual, 0) and teto is not null and teto < valor then
      valor := greatest(teto, coalesce(atual, 0));
    end if;
    if valor > coalesce(atual, 0) then
      insert into avanco (orgao_id, atividade_id, data, percentual, origem, justificativa, calculado, quantidade_acumulada, quantidade_prevista, criado_em)
      values (at.orgao_id, p_atividade, dia.data, valor, 'diario',
              case when dia.numero = p_diario then 'Diário nº ' || p_diario else 'Diário nº ' || dia.numero || ', recalculado pelo diário nº ' || p_diario end,
              true, soma, at.prevista, clock_timestamp());
    elsif valor < coalesce(atual, 0) then
      insert into avanco (orgao_id, atividade_id, data, percentual, origem, justificativa, recuo, calculado, quantidade_acumulada, quantidade_prevista, criado_em)
      values (at.orgao_id, p_atividade, dia.data, valor, 'diario',
              'Diário nº ' || dia.numero || ', recalculado pelo diário nº ' || p_diario || ': mudou a quantidade prevista ou o valor informado antes.',
              true, true, soma, at.prevista, clock_timestamp());
    end if;
  end loop;
  perform set_config('app.recalculando_avanco', '', true);
end $$;

-- Assinatura do diário: o percentual digitado entra como antes (atividade sem item, ajuste e registros
-- antigos); depois as atividades com quantidade, ou com valor informado neste diário, são recalculadas.
create or replace function evento_diario() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  s record;
  anterior numeric;
begin
  if new.situacao = 'assinado' and old.situacao = 'rascunho' then
    for s in select x.atividade_id, max(x.avanco_pct) as pct, min(x.justificativa) filter (where x.justificativa is not null) as justificativa
               from diario_servico x
               join atividade a on a.id = x.atividade_id join cronograma c on c.id = a.cronograma_id
              where x.diario_id = new.id and x.avanco_pct is not null and c.situacao = 'linha_base' and c.inicio <= new.data
              group by x.atividade_id loop
      select percentual into anterior from avanco where atividade_id = s.atividade_id and data <= new.data order by data desc, criado_em desc limit 1;
      if s.pct > coalesce(anterior, 0)
         and not exists (select 1 from avanco where atividade_id = s.atividade_id and data > new.data and percentual < s.pct) then
        insert into avanco (orgao_id, atividade_id, data, percentual, origem, justificativa, criado_em)
        values (new.orgao_id, s.atividade_id, new.data, s.pct, 'diario', 'Diário nº ' || new.numero || coalesce(': ' || s.justificativa, ''), clock_timestamp());
      elsif s.pct < coalesce(anterior, 0) and s.justificativa is not null
         and not exists (select 1 from avanco where atividade_id = s.atividade_id and data > new.data) then
        insert into avanco (orgao_id, atividade_id, data, percentual, origem, justificativa, recuo, criado_em)
        values (new.orgao_id, s.atividade_id, new.data, s.pct, 'diario', 'Diário nº ' || new.numero || ': ' || s.justificativa, true, clock_timestamp());
      end if;
    end loop;
    for s in select distinct x.atividade_id
               from diario_servico x
               join atividade a on a.id = x.atividade_id join cronograma c on c.id = a.cronograma_id
              where x.diario_id = new.id and (x.quantidade is not null or x.avanco_pct is not null)
                and c.situacao = 'linha_base' and c.inicio <= new.data loop
      perform recalcular_avanco_por_quantidade(s.atividade_id, new.data, new.numero);
    end loop;
    insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
    values (new.orgao_id, new.obra_id, 'diario', 'Diário nº ' || new.numero || ' de ' || to_char(new.data, 'DD/MM/YYYY') || ' assinado.', ctx_usuario(), 'diario', new.id);
  end if;
  return new;
end $$;
