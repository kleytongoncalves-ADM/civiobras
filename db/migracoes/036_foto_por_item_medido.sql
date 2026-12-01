-- Foto como evidência de um item da medição. A foto aponta para a medição e para o item
-- do contrato (a linha medida é regravada a cada vez que o boletim é salvo).
alter table foto add column medicao_id uuid references medicao(id);
alter table foto add column item_servico_id uuid references item_servico(id);
alter table foto drop constraint foto_check;
alter table foto add constraint foto_um_destino
  check (num_nonnulls(diario_id, nao_conformidade_id, ocorrencia_seguranca_id, inspecao_id, medicao_id) <= 1);
alter table foto add constraint foto_item_com_medicao check (item_servico_id is null or medicao_id is not null);
create index foto_por_medicao on foto (medicao_id) where medicao_id is not null;

-- Foto de medição: entra e sai só enquanto a medição está em elaboração.
create or replace function validar_foto() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare d diario%rowtype; s text; o uuid;
begin
  if coalesce(new.diario_id, old.diario_id) is not null then
    select * into d from diario where id = coalesce(new.diario_id, old.diario_id);
    if d.situacao <> 'rascunho' then
      raise exception 'Diário assinado não recebe nem perde fotos.' using errcode = 'P0001';
    end if;
    if tg_op = 'INSERT' and d.obra_id <> new.obra_id then
      raise exception 'A foto não é desta obra.' using errcode = 'P0001';
    end if;
  elsif coalesce(new.medicao_id, old.medicao_id) is not null then
    select m.situacao, k.obra_id into s, o from medicao m join contrato k on k.id = m.contrato_id where m.id = coalesce(new.medicao_id, old.medicao_id);
    if s <> 'rascunho' then
      raise exception 'Medição atestada não recebe nem perde fotos.' using errcode = 'P0001';
    end if;
    if tg_op = 'INSERT' and o <> new.obra_id then
      raise exception 'A foto não é desta obra.' using errcode = 'P0001';
    end if;
  elsif tg_op = 'DELETE' then
    raise exception 'Foto de evidência não se exclui.' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;
