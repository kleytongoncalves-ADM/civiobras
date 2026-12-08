-- Fornecedor pessoa física ou jurídica: a coluna cnpj passa a guardar o documento da conta
-- (CPF com 11 dígitos ou CNPJ com 14). O nome da coluna fica, para não mexer nas consultas existentes.
alter table conta_fornecedor drop constraint conta_fornecedor_cnpj_check;
alter table conta_fornecedor add constraint conta_fornecedor_cnpj_check check (cnpj ~ '^(\d{11}|\d{14})$');
alter table empresa drop constraint empresa_cnpj_check;
alter table empresa add constraint empresa_cnpj_check check (cnpj ~ '^(\d{11}|\d{14})$');
alter table contratacao_convite_portal drop constraint contratacao_convite_portal_cnpj_check;
alter table contratacao_convite_portal add constraint contratacao_convite_portal_cnpj_check check (cnpj ~ '^(\d{11}|\d{14})$');

alter table conta_fornecedor
  add column tipo_pessoa text not null default 'juridica' check (tipo_pessoa in ('juridica', 'fisica')),
  add column cep text check (cep ~ '^\d{8}$'),
  add column logradouro text,
  add column numero text,
  add column complemento text,
  add column bairro text,
  -- Resultado da conferência na Receita Federal (base pública do CNPJ), feita no cadastro.
  --   socio_conferido: CNPJ ativo e o responsável aparece no quadro de sócios (nome e dígitos do CPF conferem)
  --   cnpj_ativo: CNPJ ativo, responsável não encontrado no quadro (pode ser funcionário ou procurador)
  --   nao_conferido: consulta indisponível no momento, ou pessoa física (CPF não tem consulta pública)
  add column conferencia text not null default 'nao_conferido' check (conferencia in ('socio_conferido', 'cnpj_ativo', 'nao_conferido')),
  add column conferido_em timestamptz,
  add constraint conta_fornecedor_tipo_documento check ((tipo_pessoa = 'fisica') = (length(cnpj) = 11));

-- CPF de quem tem o acesso (o responsável). Na conta de pessoa física é o próprio documento da conta.
alter table acesso_fornecedor add column cpf text check (cpf ~ '^\d{11}$');
