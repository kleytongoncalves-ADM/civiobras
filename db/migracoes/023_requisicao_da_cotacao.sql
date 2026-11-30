-- Requisição de compra gerada a partir de uma cotação homologada: guarda de qual cotação veio,
-- para os preços dos vencedores entrarem prontos quando a requisição for aprovada.
alter table requisicao add column if not exists solicitacao_id uuid references solicitacao_cotacao(id);
comment on column requisicao.solicitacao_id is 'Cotação de materiais homologada que deu origem à requisição (opcional).';
create unique index if not exists requisicao_da_cotacao on requisicao (solicitacao_id)
  where solicitacao_id is not null and situacao not in ('recusada', 'cancelada');
