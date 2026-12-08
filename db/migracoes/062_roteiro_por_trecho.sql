-- Orçamento por trechos (obras em vias públicas e estruturas especiais).
--
-- Guarda, no próprio orçamento, os trechos informados (nome, comprimento e largura), os serviços
-- escolhidos com as opções e as medidas de cada trecho, e o vínculo de cada serviço com o item
-- que ele gerou na planilha. É a memória de cálculo rastreável: o item consolida os trechos, e a
-- conta de cada trecho continua guardada aqui. Nada muda nos orçamentos que já existem.
-- Sem "not null": cargas que copiam orçamentos linha a linha (demonstração) trazem o campo vazio.
alter table orcamento add column roteiro jsonb default '{}'::jsonb;
