-- Atividade recente abre o registro exato: cada evento da obra guarda de que registro veio.
alter table obra_evento add column registro_tipo text, add column registro_id uuid;
alter table obra_evento add constraint obra_evento_registro_check check ((registro_tipo is null) = (registro_id is null));

create or replace function evento_orcamento() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare rotulo_n text := lpad(new.numero::text, 3, '0') || ' v' || new.versao;
begin
  if tg_op = 'INSERT' then
    insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
    values (new.orgao_id, new.obra_id, 'orcamento', 'Orçamento ' || rotulo_n || ' criado: ' || new.nome || '.', ctx_usuario(), 'orcamento', new.id);
  elsif new.situacao is distinct from old.situacao then
    insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
    values (new.orgao_id, new.obra_id, 'orcamento',
            'Orçamento ' || rotulo_n || ' ' || case new.situacao when 'aprovado' then 'aprovado' when 'substituido' then 'substituído por nova versão'
              when 'cancelado' then 'cancelado' else 'alterado' end || '.', ctx_usuario(), 'orcamento', new.id);
  end if;
  return new;
end $$;

create or replace function evento_contrato() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare rotulo_c text := case when new.regime = 'direta' then 'Execução direta ' else 'Contrato ' end || new.numero;
begin
  if tg_op = 'INSERT' then
    insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
    values (new.orgao_id, new.obra_id, 'contrato', rotulo_c || ' cadastrado.', ctx_usuario(), 'contrato', new.id);
  elsif new.situacao is distinct from old.situacao then
    insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
    values (new.orgao_id, new.obra_id, 'contrato',
            rotulo_c || ' ' || case new.situacao when 'vigente' then 'assinado' when 'encerrado' then 'encerrado'
              when 'rescindido' then 'rescindido' else 'alterado' end || '.', ctx_usuario(), 'contrato', new.id);
  end if;
  return new;
end $$;

create or replace function evento_cronograma() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' and new.situacao = 'linha_base' and old.situacao = 'rascunho' then
    insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
    values (new.orgao_id, new.obra_id, 'cronograma',
            'Linha de base do cronograma gravada (versão ' || new.versao || ')' ||
            case when new.motivo is not null then ': ' || new.motivo else '' end || '.', ctx_usuario(), 'cronograma', new.id);
  end if;
  return new;
end $$;

create or replace function evento_medicao() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  k contrato%rowtype;
begin
  if tg_op = 'UPDATE' and new.situacao is distinct from old.situacao and new.situacao in ('aprovada', 'cancelada') then
    select * into k from contrato where id = new.contrato_id;
    insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
    values (new.orgao_id, k.obra_id, 'medicao',
            'Medição ' || lpad(new.numero::text, 2, '0') || case when new.ajuste then ' (ajuste)' else '' end || ' do contrato ' || k.numero || ' '
            || case new.situacao when 'aprovada' then 'aprovada: R$ ' || moeda_br(new.valor_bruto) else 'cancelada' end || '.',
            ctx_usuario(), 'medicao', new.id);
  end if;
  return new;
end $$;

create or replace function evento_aditivo() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare k contrato%rowtype;
begin
  if new.situacao = 'assinado' and old.situacao = 'rascunho' then
    select * into k from contrato where id = new.contrato_id;
    insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
    values (new.orgao_id, k.obra_id, 'contrato',
            lpad(new.numero::text, 2, '0') || 'º termo aditivo do contrato ' || k.numero || ' assinado'
            || case when new.valor_acrescimo - new.valor_supressao <> 0
                    then ': R$ ' || moeda_br(new.valor_acrescimo - new.valor_supressao) else '' end
            || case when new.prazo_dias > 0 then case when new.valor_acrescimo - new.valor_supressao <> 0 then ', ' else ': ' end
                    || '+' || new.prazo_dias || ' dias de prazo' else '' end || '.',
            ctx_usuario(), 'aditivo', new.id);
  end if;
  return new;
end $$;

create or replace function evento_revisao() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare k contrato%rowtype;
begin
  select * into k from contrato where id = new.contrato_id;
  insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
  values (new.orgao_id, k.obra_id, 'contrato',
          case new.tipo when 'reajuste' then 'Reajuste' else 'Reequilíbrio' end || ' de '
          || replace(trim_scale(new.percentual)::text, '.', ',') || '% no contrato ' || k.numero
          || ', a partir de ' || to_char(new.inicio, 'DD/MM/YYYY') || '.', ctx_usuario(), 'contrato', new.contrato_id);
  return new;
end $$;

create or replace function evento_diario() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  s record;
  anterior numeric;
begin
  if new.situacao = 'assinado' and old.situacao = 'rascunho' then
    for s in select x.atividade_id, max(x.avanco_pct) as pct from diario_servico x
               join atividade a on a.id = x.atividade_id join cronograma c on c.id = a.cronograma_id
              where x.diario_id = new.id and x.avanco_pct is not null and c.situacao = 'linha_base' and c.inicio <= new.data
              group by x.atividade_id loop
      select percentual into anterior from avanco where atividade_id = s.atividade_id and data <= new.data order by data desc, criado_em desc limit 1;
      if s.pct > coalesce(anterior, 0)
         and not exists (select 1 from avanco where atividade_id = s.atividade_id and data > new.data and percentual < s.pct) then
        insert into avanco (orgao_id, atividade_id, data, percentual, origem, justificativa)
        values (new.orgao_id, s.atividade_id, new.data, s.pct, 'diario', 'Diário nº ' || new.numero);
      end if;
    end loop;
    insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
    values (new.orgao_id, new.obra_id, 'diario', 'Diário nº ' || new.numero || ' de ' || to_char(new.data, 'DD/MM/YYYY') || ' assinado.', ctx_usuario(), 'diario', new.id);
  end if;
  return new;
end $$;

create or replace function evento_nc() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
    values (new.orgao_id, new.obra_id, new.area, 'Não conformidade nº ' || new.numero || ' aberta: ' || new.titulo
            || case when new.impeditiva then ' (impeditiva)' else '' end || '.', ctx_usuario(), 'nao_conformidade', new.id);
  elsif new.situacao <> old.situacao and new.situacao in ('encerrada', 'cancelada') then
    insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
    values (new.orgao_id, new.obra_id, new.area, 'Não conformidade nº ' || new.numero
            || case new.situacao when 'encerrada' then ' encerrada.' else ' cancelada.' end, ctx_usuario(), 'nao_conformidade', new.id);
  end if;
  return new;
end $$;

create or replace function ocorrencia_no_diario() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  d diario%rowtype;
  texto text;
  s situacao_obra;
begin
  texto := case new.tipo when 'acidente_com_afastamento' then 'Acidente com afastamento'
                         when 'acidente_sem_afastamento' then 'Acidente sem afastamento'
                         when 'quase_acidente' then 'Quase acidente' else 'Risco grave e iminente' end
           || ' (ocorrência de segurança nº ' || new.numero || '): ' || new.descricao;
  select * into d from diario where obra_id = new.obra_id and data = new.data;
  if not found then
    select situacao into s from obra where id = new.obra_id;
    if s not in ('em_execucao', 'paralisada', 'concluida') then return new; end if;
    insert into diario (orgao_id, obra_id, data) values (new.orgao_id, new.obra_id, new.data) returning * into d;
  end if;
  if d.situacao = 'rascunho' then
    insert into diario_ocorrencia (orgao_id, diario_id, tipo, motivo, horas, descricao, ocorrencia_seguranca_id)
    values (new.orgao_id, d.id, case when new.paralisacao then 'paralisacao' else 'ocorrencia' end,
            case when new.paralisacao then 'seguranca'::motivo_paralisacao end,
            case when new.paralisacao then new.horas_paralisadas end, texto, new.id);
  else
    insert into diario_complemento (orgao_id, diario_id, texto)
    values (new.orgao_id, d.id, texto || case when new.paralisacao then ' Frente paralisada por ' || replace(trim_scale(new.horas_paralisadas)::text, '.', ',') || ' h.' else '' end);
  end if;
  insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
  values (new.orgao_id, new.obra_id, 'seguranca', texto || '.', ctx_usuario(), 'ocorrencia_seguranca', new.id);
  return new;
end $$;

-- Eventos já gravados: liga os que identificam o registro sem ambiguidade.
alter table obra_evento disable trigger evento_sem_alteracao;
update obra_evento e set registro_tipo = 'medicao', registro_id = m.id
  from medicao m join contrato k on k.id = m.contrato_id
 where e.tipo = 'medicao' and e.registro_id is null and k.obra_id = e.obra_id
   and e.resumo like 'Medição ' || lpad(m.numero::text, 2, '0') || case when m.ajuste then ' (ajuste)' else '' end || ' do contrato ' || k.numero || ' %';
update obra_evento e set registro_tipo = 'orcamento', registro_id = o.id
  from orcamento o
 where e.tipo = 'orcamento' and e.registro_id is null and o.obra_id = e.obra_id
   and e.resumo like 'Orçamento ' || lpad(o.numero::text, 3, '0') || ' v' || o.versao || ' %';
update obra_evento e set registro_tipo = 'contrato', registro_id = k.id
  from contrato k
 where e.tipo = 'contrato' and e.registro_id is null and k.obra_id = e.obra_id
   and (e.resumo like 'Contrato ' || k.numero || ' %' or e.resumo like 'Execução direta ' || k.numero || ' %'
        or e.resumo like '%contrato ' || k.numero || ' %' or e.resumo like '%contrato ' || k.numero || ', %');
update obra_evento e set registro_tipo = 'diario', registro_id = d.id
  from diario d
 where e.tipo = 'diario' and e.registro_id is null and d.obra_id = e.obra_id
   and e.resumo like 'Diário nº ' || d.numero || ' de %';
alter table obra_evento enable trigger evento_sem_alteracao;
