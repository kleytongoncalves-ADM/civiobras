-- Verificação em duas etapas (opcional) para os usuários do contratante.
-- O segredo é o que o aplicativo autenticador usa para gerar os códigos.
-- Fica em tabela própria para o segredo não entrar na trilha de auditoria da tabela de usuários.
create table segundo_fator (
  usuario_id uuid primary key references usuario(id),
  segredo text not null,
  ativado_em timestamptz,
  ultimo_contador bigint,
  criado_em timestamptz not null default now()
);
alter table segundo_fator enable row level security;
alter table segundo_fator force row level security;
create policy segundo_fator_so_o_sistema on segundo_fator
  using (current_user not in ('anon', 'authenticated'))
  with check (current_user not in ('anon', 'authenticated'));

-- Entrada à espera do código: a senha já foi conferida, falta a segunda etapa. Vale 5 minutos.
create table entrada_pendente (
  token_hash text primary key,
  usuario_id uuid not null references usuario(id),
  tentativas int not null default 0,
  criada_em timestamptz not null default now(),
  expira_em timestamptz not null
);
create index entrada_pendente_por_usuario on entrada_pendente (usuario_id);
alter table entrada_pendente enable row level security;
alter table entrada_pendente force row level security;
create policy entrada_pendente_so_o_sistema on entrada_pendente
  using (current_user not in ('anon', 'authenticated'))
  with check (current_user not in ('anon', 'authenticated'));

alter table registro_acesso drop constraint registro_acesso_evento_check;
alter table registro_acesso add constraint registro_acesso_evento_check
  check (evento in ('entrada', 'entrada_recusada', 'saida', 'senha_trocada', 'senha_pedida', 'senha_redefinida', 'cadastro',
                    'segunda_etapa_ativada', 'segunda_etapa_desativada'));

-- Índices nas ligações entre tabelas que mais aparecem em buscas e que crescem com o uso.
create index if not exists sessao_por_usuario on sessao (usuario_id);
create index if not exists sessao_fornecedor_por_acesso on sessao_fornecedor (acesso_id);
create index if not exists usuario_por_orgao on usuario (orgao_id);
create index if not exists vinculo_obra_por_usuario on vinculo_obra (usuario_id);
create index if not exists cronograma_por_obra on cronograma (obra_id);
create index if not exists orcamento_cronograma_por_orcamento on orcamento_cronograma (orcamento_id);
create index if not exists orcamento_por_orgao on orcamento (orgao_id);
create index if not exists orcamento_item_por_composicao on orcamento_item (composicao_id);
create index if not exists orcamento_item_por_insumo on orcamento_item (insumo_id);
create index if not exists composicao_item_por_insumo on composicao_item (insumo_id);
create index if not exists composicao_item_por_subcomposicao on composicao_item (subcomposicao_id);
create index if not exists item_servico_por_orcamento_item on item_servico (orcamento_item_id);
create index if not exists item_servico_por_aditivo on item_servico (aditivo_id);
create index if not exists atividade_por_item_servico on atividade (item_servico_id);
create index if not exists dependencia_por_predecessora on dependencia (predecessora_id);
create index if not exists diario_servico_por_atividade on diario_servico (atividade_id);
create index if not exists diario_envio_por_obra on diario_envio (obra_id);
create index if not exists glosa_por_medicao on glosa (medicao_id);
create index if not exists retencao_por_medicao on retencao (medicao_id);
create index if not exists documento_por_contrato on documento (contrato_id);
create index if not exists garantia_por_contrato on garantia (contrato_id);
create index if not exists contrato_por_empresa on contrato (empresa_id);
create index if not exists cotacao_por_item on cotacao (item_id);
create index if not exists convite_cotacao_por_empresa on convite_cotacao (empresa_id);
create index if not exists evento_cotacao_por_convite on evento_cotacao (convite_id);
create index if not exists mensagem_fornecedor_por_convite on mensagem_fornecedor (convite_id);
create index if not exists conversa_por_solicitacao on conversa (solicitacao_id);
create index if not exists conversa_por_conta on conversa (conta_id);
create index if not exists registro_comunicacao_por_solicitacao on registro_comunicacao (solicitacao_id);
create index if not exists pedido_por_requisicao on pedido (requisicao_id);
create index if not exists pedido_por_cotacao on pedido (cotacao_id);
create index if not exists pedido_item_por_requisicao_item on pedido_item (requisicao_item_id);
create index if not exists recebimento_item_por_pedido_item on recebimento_item (pedido_item_id);
create index if not exists movimento_estoque_por_material on movimento_estoque (material_id);
create index if not exists movimento_estoque_por_recebimento_item on movimento_estoque (recebimento_item_id);
create index if not exists foto_por_inspecao on foto (inspecao_id);
create index if not exists nao_conformidade_por_inspecao on nao_conformidade (inspecao_id);
create index if not exists apontamento_por_pessoa on apontamento (pessoa_id);
create index if not exists obra_mudanca_situacao_por_obra on obra_mudanca_situacao (obra_id);
