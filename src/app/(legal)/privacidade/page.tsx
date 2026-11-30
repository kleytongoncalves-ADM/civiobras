import type { Metadata } from "next";
import Link from "next/link";
<<<<<<< HEAD
=======
import { Falta } from "../Falta";
>>>>>>> origin/claude/project-thread-yp1zxs

export const metadata: Metadata = { title: "Política de privacidade" };

export default function Privacidade() {
  return (
    <>
      <h1>Política de privacidade</h1>
<<<<<<< HEAD
      <p className="legal-data">Última atualização: 30 de novembro de 2026</p>
      <p>Esta página explica quais dados pessoais o CiviObras trata, para quê e quais são os direitos de quem usa o sistema, conforme a Lei Geral de Proteção de Dados (Lei 13.709/2018).</p>

      <h2>1. Quem é responsável</h2>
      <p>O CiviObras está em fase de implantação e ainda não tem empresa constituída. Razão social, CNPJ, endereço e encarregado pelo tratamento de dados pessoais serão informados nesta página quando forem definidos.</p>
      <p>Os órgãos e empresas que usam o CiviObras decidem quais dados de suas obras, servidores e fornecedores são lançados no sistema. Até a definição do encarregado, pedidos sobre dados pessoais devem ser feitos ao administrador do sistema no órgão ou na empresa em que a pessoa tem acesso.</p>
=======
      <p className="legal-data">Última atualização: <Falta o="Data de aprovação deste texto" /></p>
      <p>Esta página explica quais dados pessoais o CiviObras trata, para quê e quais são os direitos de quem usa o sistema, conforme a Lei Geral de Proteção de Dados (Lei 13.709/2018).</p>

      <h2>1. Quem é responsável</h2>
      <p>Empresa responsável pelo CiviObras: <Falta o="Razão social" />, CNPJ <Falta o="CNPJ" />, com sede em <Falta o="Endereço" />.</p>
      <p>Encarregado pelo tratamento de dados pessoais: <Falta o="Nome do encarregado" />, contato <Falta o="E-mail ou canal do encarregado" />.</p>
      <p>Os órgãos e empresas que contratam o CiviObras decidem quais dados de suas obras, servidores e fornecedores são lançados no sistema. O papel de cada parte (controlador e operador) em cada contrato: <Falta o="Definição de controlador e operador" />.</p>
>>>>>>> origin/claude/project-thread-yp1zxs

      <h2>2. Dados tratados</h2>
      <div className="legal-rolagem">
        <table>
          <thead><tr><th>Quem</th><th>Dados</th><th>Para quê</th></tr></thead>
          <tbody>
            <tr><td>Usuários do órgão ou da empresa contratante</td><td>Nome, e-mail, perfil de acesso, registro profissional (quando informado) e senha guardada de forma cifrada e irreversível</td><td>Dar acesso ao sistema e identificar quem lançou, aprovou ou assinou cada registro</td></tr>
            <tr><td>Fornecedores</td><td>CNPJ, razão social, nome fantasia, cidade e UF, nome e cargo do usuário, e-mail, telefone e WhatsApp (quando informados), experiências declaradas e propostas enviadas</td><td>Receber convites de cotação, enviar propostas e conversar com o contratante</td></tr>
            <tr><td>Pessoas citadas nos registros da obra</td><td>Nomes de trabalhadores em entregas de EPI, ocorrências de segurança, equipes e diário de obra</td><td>Cumprir os controles de execução, qualidade e segurança da obra</td></tr>
            <tr><td>Todos os usuários</td><td>Data e hora de entradas, saídas, tentativas recusadas e trocas de senha, com o e-mail usado e um resumo irreversível do endereço de rede</td><td>Segurança: detectar tentativas indevidas de acesso</td></tr>
            <tr><td>Quem envia fotos</td><td>A imagem, a data e, quando o aparelho permite, a posição geográfica da foto</td><td>Comprovar o andamento e a localização dos serviços</td></tr>
          </tbody>
        </table>
      </div>
      <p>O sistema não pede dados de cartão, não exibe publicidade e não usa ferramentas de rastreamento ou de análise de audiência.</p>

      <h2>3. Bases legais</h2>
<<<<<<< HEAD
      <p>A base legal de cada finalidade será indicada nesta página junto com os dados da empresa responsável. As finalidades de cada tratamento estão na tabela acima.</p>
=======
      <p>Bases legais aplicadas a cada finalidade: <Falta o="Bases legais definidas pelo responsável (por exemplo: execução de contrato, obrigação legal, execução de políticas públicas, legítimo interesse)" />.</p>
>>>>>>> origin/claude/project-thread-yp1zxs

      <h2>4. Com quem os dados são compartilhados</h2>
      <p>Os dados ficam separados por órgão ou empresa contratante: um contratante não vê os dados de outro. Para o sistema funcionar, são usados estes prestadores de serviço:</p>
      <ul>
        <li>Hospedagem do site: Netlify.</li>
        <li>Banco de dados e guarda de arquivos: Supabase, em servidores na região de São Paulo.</li>
        <li>Envio de e-mails (quando ativado pelo contratante): Resend.</li>
        <li>Envio de mensagens por WhatsApp (quando ativado pelo contratante): Meta.</li>
        <li>Imagens de satélite do mapa: Esri. Ao abrir o mapa, o navegador busca as imagens direto nesse serviço.</li>
      </ul>
<<<<<<< HEAD
      <p>Netlify, Resend, Meta e Esri são empresas com sede fora do Brasil, e parte do tráfego passa por servidores no exterior.</p>

      <h2>5. Por quanto tempo os dados são guardados</h2>
      <p>Os registros de obra, medições, contratos e documentos não são apagados pelo sistema, porque formam o histórico da obra pública. Os lançamentos do diário de campo guardados no aparelho são apagados depois de enviados, quando a pessoa sai do sistema. Ainda não há prazo definido para descarte dos demais dados.</p>
=======
      <p>Contratos e cláusulas de proteção de dados firmados com esses prestadores, e eventual transferência internacional: <Falta o="Situação dos contratos com os prestadores" />.</p>

      <h2>5. Por quanto tempo os dados são guardados</h2>
      <p>Os registros de obra, medições, contratos e documentos não são apagados pelo sistema, porque formam o histórico da obra pública. Prazos de guarda e de descarte: <Falta o="Prazos de retenção definidos pelo responsável" />.</p>
>>>>>>> origin/claude/project-thread-yp1zxs

      <h2>6. Segurança</h2>
      <ul>
        <li>Conexão sempre cifrada (HTTPS).</li>
        <li>Senhas guardadas apenas como resumo criptográfico, nunca em texto.</li>
        <li>Sessão com duração de 8 horas e bloqueio temporário após várias tentativas erradas.</li>
<<<<<<< HEAD
        <li>Verificação em duas etapas opcional, com código gerado em aplicativo autenticador.</li>
        <li>Troca de senha pelo próprio usuário, que encerra as sessões abertas em outros aparelhos.</li>
=======
>>>>>>> origin/claude/project-thread-yp1zxs
        <li>Cada perfil vê e altera somente o que sua função permite, com conferência feita no servidor.</li>
        <li>Arquivos e fotos ficam em área privada, liberados só para quem tem acesso à obra.</li>
      </ul>

      <h2>7. Direitos do titular</h2>
      <p>A lei garante ao titular confirmar se há tratamento, acessar, corrigir, pedir anonimização, bloqueio ou eliminação de dados desnecessários, pedir portabilidade, saber com quem os dados foram compartilhados e revogar consentimento, quando o tratamento se basear nele.</p>
<<<<<<< HEAD
      <p>Para exercer esses direitos, procure o administrador do sistema no órgão ou na empresa em que você tem acesso. Fornecedores podem corrigir os dados da empresa e dos usuários na área “Minha empresa”.</p>
=======
      <p>Canal para exercer esses direitos: <Falta o="Canal de atendimento ao titular" />. Prazo de resposta: <Falta o="Prazo de resposta" />.</p>
>>>>>>> origin/claude/project-thread-yp1zxs

      <h2>8. Cookies</h2>
      <p>O sistema usa apenas cookies necessários para manter a sessão. Os detalhes estão na <Link href="/cookies">Política de cookies</Link>.</p>

      <h2>9. Alterações</h2>
      <p>Esta política pode ser atualizada. A data no topo indica a versão em vigor.</p>
    </>
  );
}
