-- Obra arquivada: sai das listas, dos painéis, do mapa e da busca, sem perder nenhum registro.
-- A regra fica no banco para valer em toda consulta; só quem pede para ver as arquivadas as enxerga.
alter table obra add column arquivada_em timestamptz, add column arquivada_por uuid references usuario(id);
create policy obra_fora_do_arquivo on obra as restrictive
  using (arquivada_em is null or current_setting('app.ver_arquivadas', true) = 'sim');
