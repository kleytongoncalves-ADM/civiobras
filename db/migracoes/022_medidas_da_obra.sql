-- Medidas da obra no orçamento: o engenheiro informa uma vez (paredes, vãos, pisos, cobertura,
-- áreas molhadas) e cada conjunto de serviços tira dela a sua quantidade, com a memória de cálculo.
alter table orcamento add column if not exists medidas jsonb not null default '{}'::jsonb;
comment on column orcamento.medidas is 'Medidas da obra informadas no orçamento (chave -> número), usadas para calcular as quantidades pelos serviços que andam juntos.';
