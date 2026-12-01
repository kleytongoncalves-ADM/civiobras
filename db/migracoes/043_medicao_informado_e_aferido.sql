-- 043: quantidade informada e quantidade aferida no item medido.
--
-- Quem elabora o boletim (engenharia ou direção) informa a quantidade; o fiscal confere em campo e,
-- se corrigir, a quantidade do item passa a ser a aferida. A informada fica guardada para mostrar a
-- diferença entre informado, aferido, glosado e aprovado. Vazia quando o próprio fiscal lançou o item.
alter table item_medido add column quantidade_informada numeric(16,4);

-- Aditivo sem data de eficácia vale a partir da assinatura (antes valia para qualquer data, o que
-- mudava o contratado de medições anteriores à assinatura). Assim a medição já aprovada continua
-- reproduzível depois de um aditivo, e o saldo na data bate com a posição do contrato.
create or replace function quantidade_vigente_em(item uuid, dia date) returns numeric
language sql stable set search_path = public, pg_temp as $$
  select i.quantidade + coalesce((select sum(ai.quantidade) from aditivo_item ai join aditivo a on a.id = ai.aditivo_id
                                   where ai.item_servico_id = i.id and a.situacao = 'assinado'
                                     and coalesce(a.data_eficacia, a.data_assinatura) <= dia), 0)
    from item_servico i where i.id = item
$$;

create or replace function item_vigente_em(item uuid, dia date) returns boolean
language sql stable set search_path = public, pg_temp as $$
  select i.aditivo_id is null or exists (select 1 from aditivo a where a.id = i.aditivo_id and a.situacao = 'assinado'
                                           and coalesce(a.data_eficacia, a.data_assinatura) <= dia)
    from item_servico i where i.id = item
$$;
