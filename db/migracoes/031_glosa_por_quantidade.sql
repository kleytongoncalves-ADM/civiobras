-- Glosa por quantidade: o fiscal informa quanto do item não aceita e o sistema calcula o valor
-- pelo preço unitário da medição (com o reajuste do período, quando houver).
-- A glosa por valor continua valendo para a medição inteira ou para um item.
alter table glosa add column quantidade numeric(16,4) check (quantidade > 0);
alter table glosa add constraint glosa_quantidade_com_item check (quantidade is null or item_servico_id is not null);
