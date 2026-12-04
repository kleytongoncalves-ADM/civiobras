alter table orgao add column sede_latitude numeric(9,6), add column sede_longitude numeric(9,6);
alter table orgao add constraint orgao_coordenadas_sede check (
  (sede_latitude is null and sede_longitude is null)
  or (sede_latitude is not null and sede_longitude is not null
      and sede_latitude between -34.5 and 6 and sede_longitude between -74.5 and -28.5)
);
