# CiviObras

Sistema web de gestão de obras civis para prefeituras, órgãos e empresas públicas.

O sistema cobre o caminho completo da obra pública: cadastro, orçamento (SINAPI, SICRO e SCO), cotação, contrato e aditivos, cronograma, medição e pagamento, diário de obra, qualidade, segurança, suprimentos, equipes, documentos e painel gerencial.

## O que o sistema faz

**Base**

- Login com e-mail e senha, verificação em duas etapas opcional, limite de tentativas e registro de acessos.
- Oito perfis (direção, gestor de contrato, engenheiro, fiscal, administrativo, financeiro, campo e contratada) e a área do dono em `/plataforma`.
- Isolamento por órgão feito no banco (RLS), auditoria campo a campo e histórico que não se apaga.

**Do orçamento ao contrato**

- **Obras:** cadastro, fases, busca geral, mapa, arquivo de obras e checklist para iniciar a execução.
- **Orçamento:** composições SINAPI, SICRO e SCO, BDI e encargos pela tabela, cronograma físico-financeiro, prazo estimado, curva ABC, planilhas e relatórios no modelo CiviObras.
- **Cotações de materiais:** convites, portal do fornecedor, mapa comparativo, apuração e compra.
- **Contratação:** seleção da contratada com propostas classificadas, contratação direta ou processo externo; o resultado autorizado define empresa, preços e prazo do contrato.
- **Contrato:** planilha contratual, garantias, designação de gestor e fiscal, conferência entre orçamento, proposta e contrato, e reunião de formalização.

**Execução**

- **Cronograma** com caminho crítico, linha de base e avanço; página de prazo com simulação de atraso e pedido de prorrogação.
- **Medições:** boletim com memória, local e foto por item, glosa por valor ou quantidade, atesto e aprovação por pessoas diferentes, nota fiscal, retenções e pagamentos.
- **Aditivos, apostilamentos e rerratificações**, com data de eficácia e efeitos discriminados.
- **Posição do contrato** por data de corte, numerada e versionada, e painel gerencial.
- **Campo:** diário de obra (também sem conexão), qualidade, segurança, suprimentos, equipes e documentos.

Os mesmos totais aparecem na tela, no Excel, na posição do contrato e no painel; um teste automático compara os canais (`tests/medicao.test.ts`).

## Como rodar

Requisitos: Node.js 22 e PostgreSQL 16.

```bash
cp .env.example .env        # ajuste a conexão com o banco
npm install
npm run migrar              # cria as tabelas
npm run semear              # opcional: carrega a obra de demonstração
npm run dev                 # http://localhost:3000
```

A obra de demonstração é uma só: UNIDADE CREA-RJ RIO DAS OSTRAS (OB-2026-006), com o orçamento da planilha de referência (`db/demonstracao`). O comando cria o órgão de teste, um login por perfil (senha em `SENHA_DEMO`, no `.env`) e leva a obra até a execução com seleção da contratada, contrato, reunião de formalização, cronograma, medições e pagamento fictícios, sempre pelas regras do sistema (`src/servicos/demonstracao-crea.ts`). Em produção, o mesmo preparo é acionado pelo dono na área da plataforma.

## Testes

```bash
npm test
```

Os testes usam um banco separado (`DATABASE_URL_TESTE`), recriado a cada execução.

## Organização

| Pasta | Conteúdo |
|---|---|
| `db/migracoes` | Estrutura do banco e regras de integridade, em SQL |
| `src/servicos` | Regras de negócio, separadas das telas e cobertas por testes |
| `src/app` | Telas e ações |
| `src/componentes` | Componentes de interface |
| `scripts` | Migração, cargas de preços e obra de demonstração |
| `tests` | Testes automatizados |

## Publicação

O sistema é publicado na Vercel, ligada a este repositório (cada mescla no ramo de produção publica sozinha), com um banco PostgreSQL gerenciado.

1. **Estrutura do banco.** Aplique os arquivos de `db/migracoes`, em ordem, como administrador do banco.
2. **Papel do sistema.** Rode `db/producao/papel-do-sistema.sql`. Ele cria o papel `civiobra_app`, sem senha e sem poder de ignorar a proteção por órgão. Defina a senha com `alter role civiobra_app password '...'`.
3. **Variáveis na Vercel.**
   - `DATABASE_URL`: a conexão do papel `civiobra_app` (no pooler em modo transação, porta 6543, o usuário é `civiobra_app.<id do projeto>`).
   - `CODIGO_INSTALACAO`: um texto longo, pedido uma única vez na tela de primeiro acesso.
   - `SUPABASE_URL` e `SUPABASE_SECRET_KEY`: armazenamento das fotos e dos arquivos de documentos (Supabase Storage, bucket privado `arquivos`). Sem as duas, os arquivos ficam dentro do banco.
4. **Acesso do dono.** Não existe cadastro público: o login do dono da plataforma é criado direto no banco, com `NOME="..." EMAIL="..." SENHA="..." npm run criar-dono` (usando a conexão de administrador do banco). Depois ele troca a senha em `/plataforma/minha-conta`.
5. **Empresas e funcionários.** O dono entra em `/plataforma` e cadastra as empresas e o acesso de cada funcionário, com e-mail, senha e cargo. Os funcionários entram em `/login`.

Em produção o sistema se recusa a funcionar se o papel do banco for administrativo (`superuser` ou `bypassrls`), porque isso desligaria o isolamento entre órgãos. A conexão com banco remoto é sempre cifrada e com o certificado conferido.

### Fotos e documentos no armazenamento

Fotos (diário, qualidade, segurança) e arquivos de documentos (ART/RRT, projetos, licenças) ficam no Supabase Storage, num bucket privado. O banco guarda só o caminho, o tamanho e o SHA-256. Ninguém acessa o bucket direto: o servidor confere empresa, obra e perfil e só então busca o arquivo com a chave secreta. Os caminhos começam pelo id da empresa (`<empresa>/fotos/<obra>/...`, `<empresa>/documentos/<obra>/<documento>/...`).

Para levar ao armazenamento os arquivos que ainda estão no banco:

1. `npm run mover-arquivos` copia cada arquivo, lê de volta, confere o SHA-256 e grava o caminho. O conteúdo continua no banco. Cria o bucket privado se ele não existir.
2. `npm run mover-arquivos -- --liberar` confere de novo cada arquivo com o conteúdo do banco e só então apaga o conteúdo do banco.
3. Opcional: `vacuum full foto, documento_versao;` devolve o espaço ao disco.

Use a conexão de administrador em `ARMAZENAMENTO_DATABASE_URL`. O script pode rodar quantas vezes for preciso e retoma de onde parou; um arquivo com falha fica no banco.
