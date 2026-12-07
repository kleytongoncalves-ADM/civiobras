-- Intervenção da obra: obra nova, reforma, manutenção ou inspeção pós-obra.
--
-- O campo Tipo continua dizendo o que é construído (edificação, pavimentação, saneamento...).
-- A intervenção diz que serviço é feito no local e serve de filtro na lista de obras e de
-- separação no relatório por imóvel. Obras já cadastradas ficam sem intervenção informada.

alter table obra add column intervencao text
  check (intervencao is null or intervencao in ('obra_nova', 'reforma', 'manutencao', 'inspecao_pos_obra'));

create index obra_por_intervencao on obra (orgao_id, intervencao) where intervencao is not null;
