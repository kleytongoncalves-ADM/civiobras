-- 042: paralisação ligada ao cronograma e pedido de prazo com evidências e impacto.
--
-- No diário, a paralisação passa a indicar a atividade do cronograma atingida e para onde a equipe
-- foi remanejada. O pedido de prazo guarda as paralisações usadas como evidência, o impacto calculado
-- no momento do pedido (na etapa e na entrega da obra) e o documento da decisão.

alter table diario_ocorrencia
  add column atividade_id uuid references atividade(id),
  add column remanejamento text check (remanejamento is null or btrim(remanejamento) <> ''),
  add constraint diario_ocorrencia_atividade_so_paralisacao check (tipo = 'paralisacao' or (atividade_id is null and remanejamento is null));
create index diario_ocorrencia_por_atividade on diario_ocorrencia (atividade_id) where atividade_id is not null;

alter table pedido_prazo
  add column ocorrencias uuid[] not null default '{}',
  add column impacto jsonb,
  add column documento_decisao text check (documento_decisao is null or btrim(documento_decisao) <> '');

-- Depois de decidido, o pedido só recebe o vínculo com o aditivo (evidências, impacto e documento também ficam).
create or replace function travar_pedido_prazo() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if old.situacao <> 'em_analise' and (new.situacao, new.dias_concedidos, new.parecer, new.dias_solicitados, new.justificativa, new.ocorrencias, new.impacto, new.documento_decisao)
       is distinct from (old.situacao, old.dias_concedidos, old.parecer, old.dias_solicitados, old.justificativa, old.ocorrencias, old.impacto, old.documento_decisao) then
    raise exception 'Pedido de prazo já decidido não pode ser alterado.' using errcode = 'P0001';
  end if;
  return new;
end $$;
