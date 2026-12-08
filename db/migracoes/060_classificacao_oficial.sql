-- Classificação oficial do SINAPI na base de preços: macrotema, classe (29 siglas do manual da Caixa),
-- grupo e código estruturado, sem mexer no código de referência numérico nem nos preços.
-- Quando o arquivo mensal traz só o código numérico, a classe sai do grupo oficial publicado no mesmo
-- arquivo, por uma tabela de correspondência que registra origem, situação e quem validou.
-- Grupo sem correspondência segura fica sem classe e aparece para revisão (nunca recebe classe presumida).

select set_config('app.carga_precos', 'sim', true);

-- 1. Macrotemas (lotes do código estruturado) e classes, com os rótulos do manual
-- "SINAPI – Metodologias e Conceitos" (item 3.2.6).
create table sinapi_macrotema (
  numero smallint primary key check (numero between 1 and 99),
  nome text not null
);
insert into sinapi_macrotema (numero, nome) values
  (1, 'Habitação, Fundações e Estruturas'),
  (2, 'Instalações Hidráulicas e Elétricas Prediais e Redes de Distribuição de Energia Elétrica'),
  (3, 'Saneamento e Infraestrutura Urbana');

create table sinapi_classe (
  sigla text primary key check (sigla ~ '^[A-Z]{4}$'),
  nome text not null
);
insert into sinapi_classe (sigla, nome) values
  ('ASTU', 'Assentamento de tubos e peças'),
  ('CANT', 'Canteiro de obras'),
  ('CHOR', 'Custos horários de máquinas e equipamentos'),
  ('COBE', 'Cobertura'),
  ('DROP', 'Drenagem, obras de contenção, poços de visita e caixas'),
  ('ESCO', 'Escoramento'),
  ('ESQV', 'Esquadrias, ferragens e vidros'),
  ('FOMA', 'Fornecimento de materiais e equipamentos'),
  ('FUES', 'Fundações e estruturas'),
  ('IMPE', 'Impermeabilizações e proteções diversas'),
  ('INEL', 'Instalação elétrica, eletrificação e iluminação externa'),
  ('INES', 'Instalações especiais'),
  ('INHI', 'Instalações hidrossanitárias'),
  ('INPR', 'Instalações de produção'),
  ('LIPR', 'Ligações prediais de água, esgoto, energia e telefone'),
  ('MOVT', 'Movimento de terra'),
  ('PARE', 'Paredes e painéis'),
  ('PAVI', 'Pavimentação'),
  ('PINT', 'Pinturas'),
  ('PISO', 'Pisos'),
  ('REVE', 'Revestimento e tratamento de superfícies'),
  ('SEDI', 'Serviços diversos'),
  ('SEEM', 'Serviços empreitados'),
  ('SEES', 'Serviços especiais'),
  ('SEOP', 'Serviços operacionais'),
  ('SERP', 'Serviços preliminares'),
  ('SERT', 'Serviços técnicos'),
  ('TRAN', 'Transportes, cargas e descargas'),
  ('URBA', 'Urbanização');

-- 2. Correspondência entre o grupo publicado no arquivo mensal e a classe.
-- correspondente: o nome do grupo cabe numa única classe; a_revisar: mais de uma classe possível (candidatas);
-- validado: alguém conferiu e confirmou; sem_classe: tabela de parâmetros ou custo horário que não é serviço.
create table sinapi_grupo_classe (
  grupo text primary key check (btrim(grupo) <> ''),
  classe text references sinapi_classe(sigla),
  macrotema smallint references sinapi_macrotema(numero),
  candidatas text[] not null default '{}',
  situacao text not null check (situacao in ('correspondente', 'a_revisar', 'validado', 'sem_classe')),
  origem text not null default 'Nome do grupo no arquivo da Caixa',
  validado_por uuid references dono_plataforma(id),
  validado_por_nome text,
  validado_em timestamptz,
  observacao text,
  check ((situacao in ('correspondente', 'validado')) = (classe is not null)),
  check (situacao <> 'validado' or validado_em is not null)
);

alter table sinapi_macrotema enable row level security; alter table sinapi_macrotema force row level security;
alter table sinapi_classe enable row level security; alter table sinapi_classe force row level security;
alter table sinapi_grupo_classe enable row level security; alter table sinapi_grupo_classe force row level security;
create policy sinapi_macrotema_leitura on sinapi_macrotema for select using (true);
create policy sinapi_classe_leitura on sinapi_classe for select using (true);
create policy sinapi_grupo_classe_leitura on sinapi_grupo_classe for select using (true);
create policy sinapi_grupo_classe_escrita on sinapi_grupo_classe for all
  using (coalesce(current_setting('app.carga_precos', true), '') = 'sim')
  with check (coalesce(current_setting('app.carga_precos', true), '') = 'sim');

insert into sinapi_grupo_classe (grupo, classe, macrotema, situacao, candidatas, observacao) values
  ('Alvenaria de Vedação', 'PARE', 1, 'correspondente', '{}', null),
  ('Alvenaria Estrutural - Blocos Cerâmicos', 'PARE', 1, 'correspondente', '{}', null),
  ('Alvenaria Estrutural - Blocos de Concreto', 'PARE', 1, 'correspondente', '{}', null),
  ('Alvenarias Diversas', 'PARE', 1, 'correspondente', '{}', null),
  ('Instalações de Divisórias Diversas', 'PARE', 1, 'correspondente', '{}', null),
  ('Paredes em Drywall', 'PARE', 1, 'correspondente', '{}', null),
  ('Vergas, contravergas e fixação de alvenaria', 'PARE', 1, 'correspondente', '{}', null),
  ('Armação de Estacas', 'FUES', 1, 'correspondente', '{}', null),
  ('Armação para Estruturas de Concreto Armado', 'FUES', 1, 'correspondente', '{}', null),
  ('Arrasamento de Estacas', 'FUES', 1, 'correspondente', '{}', null),
  ('Concretagem para Estruturas de Concreto Armado', 'FUES', 1, 'correspondente', '{}', null),
  ('Concreto Protendido', 'FUES', 1, 'correspondente', '{}', null),
  ('Escadas', 'FUES', 1, 'correspondente', '{}', null),
  ('Estacas Broca, Strauss e Escavada com Fluido Estabilizante', 'FUES', 1, 'correspondente', '{}', null),
  ('Estacas em Hélice Contínua', 'FUES', 1, 'correspondente', '{}', null),
  ('Estacas Escavadas Sem Fluido Estabilizante', 'FUES', 1, 'correspondente', '{}', null),
  ('Estacas Metálicas', 'FUES', 1, 'correspondente', '{}', null),
  ('Estacas Pré-Moldadas', 'FUES', 1, 'correspondente', '{}', null),
  ('Estacas Raiz', 'FUES', 1, 'correspondente', '{}', null),
  ('Estruturas de Madeira', 'FUES', 1, 'correspondente', '{}', null),
  ('Estruturas Pré-Fabricadas e Pré-Moldadas', 'FUES', 1, 'correspondente', '{}', null),
  ('Fôrmas Curvas para Paredes de Reservatórios de Concreto', 'FUES', 1, 'correspondente', '{}', null),
  ('Fôrmas para Estruturas de Concreto Armado', 'FUES', 1, 'correspondente', '{}', null),
  ('Fôrmas para Pilares Circulares', 'FUES', 1, 'correspondente', '{}', null),
  ('Fundações Rasas (Blocos, Sapatas, Vigas Baldrame)', 'FUES', 1, 'correspondente', '{}', null),
  ('Lajes Pré-Moldadas', 'FUES', 1, 'correspondente', '{}', null),
  ('Solda de Topo em Elementos de Aço', 'FUES', 1, 'correspondente', '{}', null),
  ('Tubulões', 'FUES', 1, 'correspondente', '{}', null),
  ('Estrutura e Trama para Cobertura', 'COBE', 1, 'correspondente', '{}', null),
  ('Telhamento para Cobertura', 'COBE', 1, 'correspondente', '{}', null),
  ('Esquadrias - Janelas', 'ESQV', 1, 'correspondente', '{}', null),
  ('Esquadrias - Portas', 'ESQV', 1, 'correspondente', '{}', null),
  ('Guarda-Corpo, Corrimão e Grade para Esquadrias', 'ESQV', 1, 'correspondente', '{}', null),
  ('Pele de Vidro em Fachadas', 'ESQV', 1, 'correspondente', '{}', null),
  ('Vidros e Espelhos', 'ESQV', 1, 'correspondente', '{}', null),
  ('Impermeabilização, Proteção Mecânica e Tratamento de Junta', 'IMPE', 1, 'correspondente', '{}', null),
  ('Pintura em Madeira', 'PINT', 1, 'correspondente', '{}', null),
  ('Pintura em Superfícies Metálicas', 'PINT', 1, 'correspondente', '{}', null),
  ('Pintura Externa', 'PINT', 1, 'correspondente', '{}', null),
  ('Pintura Interna', 'PINT', 1, 'correspondente', '{}', null),
  ('Pintura para Pisos', 'PINT', 1, 'correspondente', '{}', null),
  ('Contrapiso', 'PISO', 1, 'correspondente', '{}', null),
  ('Pisos', 'PISO', 1, 'correspondente', '{}', null),
  ('Chapisco', 'REVE', 1, 'correspondente', '{}', null),
  ('Fachadas com Placas Cerâmicas e Granito - Insertadas', 'REVE', 1, 'correspondente', '{}', null),
  ('Gesso', 'REVE', 1, 'correspondente', '{}', null),
  ('Massa Única Externa', 'REVE', 1, 'correspondente', '{}', null),
  ('Massa Única Interna', 'REVE', 1, 'correspondente', '{}', null),
  ('Monocapa', 'REVE', 1, 'correspondente', '{}', null),
  ('Revestimentos Cerâmicos Externos', 'REVE', 1, 'correspondente', '{}', null),
  ('Revestimentos Cerâmicos Internos', 'REVE', 1, 'correspondente', '{}', null),
  ('Equipamentos de Proteção Coletiva', 'CANT', 1, 'correspondente', '{}', null),
  ('Instalações para Canteiros de Obras', 'CANT', 1, 'correspondente', '{}', null),
  ('Locação de Obras', 'SERP', 1, 'correspondente', '{}', null),
  ('Caixas de Água para Edificações', 'INHI', 2, 'correspondente', '{}', null),
  ('Instalações em Cobre', 'INHI', 2, 'correspondente', '{}', null),
  ('Instalações Hidráulicas - Reservação e Bombas de Recalque', 'INHI', 2, 'correspondente', '{}', null),
  ('Instalações Hidráulicas em PEX', 'INHI', 2, 'correspondente', '{}', null),
  ('Instalações Hidráulicas em PPR', 'INHI', 2, 'correspondente', '{}', null),
  ('Instalações Prediais de Água Fria em PVC', 'INHI', 2, 'correspondente', '{}', null),
  ('Instalações Prediais de Água Quente em CPVC', 'INHI', 2, 'correspondente', '{}', null),
  ('Instalações Prediais de Águas Pluviais - Tubos, Conexões, Caixas e Ralos', 'INHI', 2, 'correspondente', '{}', null),
  ('Instalações Prediais de Esgoto - Caixas e Ralos', 'INHI', 2, 'correspondente', '{}', null),
  ('Instalações Prediais de Esgoto - Tubos e Conexões', 'INHI', 2, 'correspondente', '{}', null),
  ('Louças e Metais', 'INHI', 2, 'correspondente', '{}', null),
  ('Válvulas e Registros para Sistemas Prediais', 'INHI', 2, 'correspondente', '{}', null),
  ('Eletrocalhas', 'INEL', 2, 'correspondente', '{}', null),
  ('Iluminação Predial e Monitoramento', 'INEL', 2, 'correspondente', '{}', null),
  ('Instalações Elétricas - Eletrodutos Embutidos, Cabos, Caixas, Tomadas e Interruptores', 'INEL', 2, 'correspondente', '{}', null),
  ('Instalações Elétricas - Eletrodutos, Conexões e Conduletes Aparentes', 'INEL', 2, 'correspondente', '{}', null),
  ('Instalações Elétricas - Quadros, Cabos, Disjuntores, Contatores e Barramentos Blindados', 'INEL', 2, 'correspondente', '{}', null),
  ('Instalações Elétricas - Rede de Distribuição', 'INEL', 2, 'correspondente', '{}', null),
  ('Redes Enterradas de Distribuição Elétrica', 'INEL', 2, 'correspondente', '{}', null),
  ('Sistema de Proteção contra Descargas Atmosféricas - SPDA', 'INEL', 2, 'correspondente', '{}', null),
  ('Transformadores', 'INEL', 2, 'correspondente', '{}', null),
  ('Luminárias Externas', 'INEL', null, 'correspondente', '{}', 'Iluminação externa: pode estar no macrotema 2 ou 3.'),
  ('Postes de Concreto e Metálicos', 'INEL', null, 'correspondente', '{}', 'Iluminação externa: pode estar no macrotema 2 ou 3.'),
  ('Instalações de ar condicionado', 'INES', 2, 'correspondente', '{}', null),
  ('Instalações de ar condicionado em cobre', 'INES', 2, 'correspondente', '{}', null),
  ('Dutos para ar condicionado', 'INES', 2, 'correspondente', '{}', null),
  ('Sistemas Hospitalares - Pontos de Consumo', 'INES', 2, 'correspondente', '{}', null),
  ('Assentamento de Tubos de Esgoto em PVC e PEAD', 'ASTU', 3, 'correspondente', '{}', null),
  ('Assentamento de tubos de esgoto ou drenagem pluvial em concreto', 'ASTU', 3, 'correspondente', '{}', null),
  ('Assentamento de Tubos de PVC e Metálicos em Redes de Água', 'ASTU', 3, 'correspondente', '{}', null),
  ('Redes de Água e Esgoto em PEAD Liso (Tubos e Conexões)', 'ASTU', 3, 'correspondente', '{}', null),
  ('Tubulação Flangeada para Redes de Água', 'ASTU', 3, 'correspondente', '{}', null),
  ('Válvulas para Redes de Saneamento', 'ASTU', 3, 'correspondente', '{}', null),
  ('Bocas para Bueiros', 'DROP', 3, 'correspondente', '{}', null),
  ('Caixas Enterradas', 'DROP', 3, 'correspondente', '{}', null),
  ('Canaletas, Grelhas e Caixas com Grelha para Drenagem', 'DROP', 3, 'correspondente', '{}', null),
  ('Dissipadores de Energia', 'DROP', 3, 'correspondente', '{}', null),
  ('Drenagem com geocompostos', 'DROP', 3, 'correspondente', '{}', null),
  ('Drenos', 'DROP', 3, 'correspondente', '{}', null),
  ('Estruturas de Contenção - Estacas, Paredes Diafragma e Mureta Guia', 'DROP', 3, 'correspondente', '{}', null),
  ('Estruturas de Contenção - Perfis Pranchados, Cortinas e Muros de Arrimo', 'DROP', 3, 'correspondente', '{}', null),
  ('Execução de Grampo para Solo Grampeado', 'DROP', 3, 'correspondente', '{}', null),
  ('Execução de Tirantes', 'DROP', 3, 'correspondente', '{}', null),
  ('Gabiões - Execução de Muro e Proteção Superficial', 'DROP', 3, 'correspondente', '{}', null),
  ('Galerias com Aduelas de Concreto', 'DROP', 3, 'correspondente', '{}', null),
  ('Geodrenos Verticais', 'DROP', 3, 'correspondente', '{}', null),
  ('Poços de Visita e Caixas para Bocas de Lobo', 'DROP', 3, 'correspondente', '{}', null),
  ('Aterro e Reaterro de Valas', 'MOVT', 3, 'correspondente', '{}', null),
  ('Dragagem', 'MOVT', 3, 'correspondente', '{}', null),
  ('Escavação de Valas', 'MOVT', 3, 'correspondente', '{}', null),
  ('Escavação em Material de 3ª Categoria', 'MOVT', 3, 'correspondente', '{}', null),
  ('Escavação Horizontal', 'MOVT', 3, 'correspondente', '{}', null),
  ('Escavação Vertical a Céu Aberto', 'MOVT', 3, 'correspondente', '{}', null),
  ('Escoramento e Preparo de Fundo de Valas', 'ESCO', 3, 'correspondente', '{}', null),
  ('Asfalto', 'PAVI', 3, 'correspondente', '{}', null),
  ('Pavimentações Diversas - Paralelepípedos e Pedras Poliédricas', 'PAVI', 3, 'correspondente', '{}', null),
  ('Pavimento Intertravado', 'PAVI', 3, 'correspondente', '{}', null),
  ('Pavimento Rígido de Concreto', 'PAVI', 3, 'correspondente', '{}', null),
  ('Recomposição de Pavimentos', 'PAVI', 3, 'correspondente', '{}', null),
  ('Tratamentos Superficiais', 'PAVI', 3, 'correspondente', '{}', null),
  ('Usinagens', 'PAVI', 3, 'correspondente', '{}', null),
  ('Cercas, Protetores e Alambrados', 'URBA', 3, 'correspondente', '{}', null),
  ('Mobiliário Urbano', 'URBA', 3, 'correspondente', '{}', null),
  ('Paisagismo - Plantio', 'URBA', 3, 'correspondente', '{}', null),
  ('Parquinhos e Equipamentos de Ginástica ao Ar Livre', 'URBA', 3, 'correspondente', '{}', null),
  ('Quadras e seus Equipamentos', 'URBA', 3, 'correspondente', '{}', null),
  ('Ligações Prediais de Água e Esgoto', 'LIPR', 3, 'correspondente', '{}', null),
  ('Transporte de Materiais dentro do Canteiro de Obras', 'TRAN', null, 'correspondente', '{}', null),
  ('Transporte Fluvial - Carga e Descarga', 'TRAN', null, 'correspondente', '{}', null),
  ('Transporte Fluvial - Momento de Transporte', 'TRAN', null, 'correspondente', '{}', null),
  ('Transporte, Carga e Descarga de Materiais', 'TRAN', null, 'correspondente', '{}', null),
  ('Custos Horários Produtivo e Improdutivo dos Equipamentos', 'CHOR', null, 'correspondente', '{}', null),
  ('Depreciação, Juros, Impostos e Seguros, Manutenção e Materiais na Operação dos Equipamentos', 'CHOR', null, 'correspondente', '{}', null),
  ('Livro SINAPI: Cálculos e Parâmetros', null, null, 'sem_classe', '{}', 'Parâmetros de cálculo da Caixa; não são serviços de obra.'),
  ('Acessibilidade', null, null, 'a_revisar', '{URBA,PISO}', 'Pisos táteis e rampas: urbanização ou pisos.'),
  ('Argamassas', null, null, 'a_revisar', '{REVE,PARE,SEDI}', 'Composição auxiliar usada em várias classes.'),
  ('Aterros, Bases, Sub bases e Imprimações', null, 3, 'a_revisar', '{PAVI,MOVT}', 'Bases e imprimações são pavimentação; aterros podem ser movimento de terra.'),
  ('Bombas Hidráulicas - Centrífugas, Horizontais e Submersíveis', null, null, 'a_revisar', '{INHI,INES}', null),
  ('Brises', null, 1, 'a_revisar', '{ESQV,REVE}', null),
  ('Concreto Projetado', null, null, 'a_revisar', '{DROP,FUES}', 'Usado em contenção e em estruturas.'),
  ('Demolições e Remoções', null, null, 'a_revisar', '{SERP,SEDI}', null),
  ('Detecção de incêndio e alarme', null, 2, 'a_revisar', '{INES,INEL}', null),
  ('Dispositivos Auxiliares Viários', null, 3, 'a_revisar', '{URBA,PAVI}', null),
  ('Drenagem de ar condicionado', null, 2, 'a_revisar', '{INHI,INES}', null),
  ('Energia Solar para Edificações', null, 2, 'a_revisar', '{INEL,INES}', null),
  ('Esgotamento de Vala e Rebaixamento do Lençol Freático', null, 3, 'a_revisar', '{MOVT,SEES}', null),
  ('Forros', null, 1, 'a_revisar', '{REVE,PARE}', null),
  ('Fossas e Sumidouros', null, null, 'a_revisar', '{INHI,LIPR}', null),
  ('Graute e Armação', null, 1, 'a_revisar', '{PARE,FUES}', 'Auxiliar da alvenaria estrutural.'),
  ('Guias e sarjetas', null, 3, 'a_revisar', '{DROP,PAVI,URBA}', null),
  ('Instalações de Gás e Incêndio em Aço e Ferro Galvanizado', null, 2, 'a_revisar', '{INHI,INES}', null),
  ('Instalações de Gás em PEX Multicamadas', null, 2, 'a_revisar', '{INHI,INES}', null),
  ('Lastro', null, null, 'a_revisar', '{MOVT,FUES,PISO}', null),
  ('Limpeza de Obra', null, null, 'a_revisar', '{SEDI,SERP}', null),
  ('Mobilização e desmobilização de equipamentos pesados', null, null, 'a_revisar', '{SERP,SEOP,CANT}', null),
  ('Montagem de gruas e cremalheiras', null, 1, 'a_revisar', '{CANT,SEOP}', null),
  ('Paredes de Concreto - Armação', null, 1, 'a_revisar', '{PARE,FUES}', null),
  ('Paredes de Concreto - Concretagem', null, 1, 'a_revisar', '{PARE,FUES}', null),
  ('Paredes de Concreto - Estucamento', null, 1, 'a_revisar', '{PARE,REVE}', null),
  ('Paredes de Concreto - Fôrmas', null, 1, 'a_revisar', '{PARE,FUES}', null),
  ('Passeios de Concreto', null, null, 'a_revisar', '{PISO,URBA,PAVI}', null),
  ('Peitoris e Chapins', null, 1, 'a_revisar', '{REVE,ESQV}', null),
  ('Peneiramento e Ensacamento de Areia em Obra', null, null, 'a_revisar', '{SEDI,SEOP}', null),
  ('Perfuração Horizontal Direcional - HDD', null, 3, 'a_revisar', '{MOVT,ASTU,SEES}', null),
  ('Produção de Concreto', null, null, 'a_revisar', '{FUES,SEDI}', 'Composição auxiliar.'),
  ('Produção de Concretos e Argamassas Utilizando Agregado Reciclado', null, null, 'a_revisar', '{FUES,SEDI}', 'Composição auxiliar.'),
  ('Quadros de automação de bombas', null, 2, 'a_revisar', '{INEL,INHI}', null),
  ('Radier, Piso de Concreto e Laje sobre Solo', null, 1, 'a_revisar', '{FUES,PISO}', null),
  ('Rasgos e Fixações', null, null, 'a_revisar', '{SEDI,REVE,INEL}', null),
  ('Redes de Lógica, Telefonia e Imagem', null, 2, 'a_revisar', '{INEL,INES}', null),
  ('Remoção de Entulho e Descarte', null, null, 'a_revisar', '{TRAN,SEDI}', null),
  ('Reservatórios de Concreto e Metálicos', null, null, 'a_revisar', '{FUES,INHI}', null),
  ('Sinalização Horizontal Viária', null, 3, 'a_revisar', '{URBA,PAVI}', null),
  ('Sinalização Vertical Viária', null, 3, 'a_revisar', '{URBA,PAVI}', null),
  ('Sistemas de Medição', null, null, 'a_revisar', '{INHI,LIPR}', null),
  ('Sistemas de Medição de Gás', null, 2, 'a_revisar', '{INHI,INES}', null),
  ('Supressão Vegetal', null, null, 'a_revisar', '{SERP,MOVT}', null),
  ('Tunnel Liner', null, 3, 'a_revisar', '{DROP,SEES}', null);

-- 3. Classificação na própria composição. O código numérico continua sendo o código de referência.
alter table composicao
  add column codigo_estruturado text check (codigo_estruturado is null or codigo_estruturado ~ '^\d{2}\.[A-Z]{4}\.'),
  add column classe text references sinapi_classe(sigla),
  add column classe_origem text check (classe_origem in ('arquivo', 'grupo'));
alter table composicao add constraint composicao_classe_com_origem check ((classe is null) = (classe_origem is null));
create index composicao_por_classe on composicao (classe) where orgao_id is null;

-- Classifica as composições públicas do SINAPI: classe do código estruturado quando o arquivo traz;
-- senão, a classe do grupo quando a correspondência é única ou foi validada. Também liga o grupo à
-- classificação navegável e refaz os assuntos (composições novas de uma carga entram sem ficar de fora).
create function classificar_sinapi() returns int language plpgsql set search_path = public, pg_temp as $$
declare n int;
begin
  insert into classificacao (fonte, nivel, codigo, nome)
  select distinct 'sinapi'::fonte_preco, 1, grupo, grupo from composicao
   where orgao_id is null and fonte = 'sinapi' and grupo is not null
  on conflict do nothing;
  update composicao k set classificacao_id = cl.id
    from classificacao cl
   where cl.fonte = 'sinapi' and cl.nivel = 1 and cl.codigo = k.grupo
     and k.fonte = 'sinapi' and k.orgao_id is null and k.classificacao_id is distinct from cl.id;

  update composicao k
     set classe = x.classe, classe_origem = x.origem
    from (
      select k2.id,
             coalesce(substring(k2.codigo_estruturado from '^\d{2}\.([A-Z]{4})\.'), g.classe) as classe,
             case when substring(k2.codigo_estruturado from '^\d{2}\.([A-Z]{4})\.') is not null then 'arquivo'
                  when g.classe is not null then 'grupo' end as origem
        from composicao k2
        left join sinapi_grupo_classe g on g.grupo = k2.grupo and g.situacao in ('correspondente', 'validado')
       where k2.fonte = 'sinapi' and k2.orgao_id is null
    ) x
   where k.id = x.id and (k.classe, k.classe_origem) is distinct from (x.classe, x.origem);
  get diagnostics n = row_count;
  perform classificar_assuntos('sinapi');
  return n;
end $$;

select classificar_sinapi();
