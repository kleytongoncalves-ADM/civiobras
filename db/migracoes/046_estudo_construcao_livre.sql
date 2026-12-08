-- 046: tipo de estudo "Construção livre" (todos os itens do catálogo, para estudos que misturam tipos de obra).

alter table estudo_planta drop constraint if exists estudo_planta_tipo_check;
alter table estudo_planta add constraint estudo_planta_tipo_check
  check (tipo in ('edificacao', 'reforma', 'urbanizacao', 'drenagem', 'manutencao', 'livre'));
