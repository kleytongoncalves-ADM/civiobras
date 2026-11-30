import type { Metadata } from "next";
import Link from "next/link";
<<<<<<< HEAD
=======
import { Falta } from "../Falta";
>>>>>>> origin/claude/project-thread-yp1zxs

export const metadata: Metadata = { title: "Termos de uso" };

export default function Termos() {
  return (
    <>
      <h1>Termos de uso</h1>
<<<<<<< HEAD
      <p className="legal-data">Última atualização: 30 de novembro de 2026</p>
      <p>Estes termos trazem as regras de uso do CiviObras, sistema de gestão de obras civis. O sistema está em fase de implantação, e este texto será revisado quando a empresa responsável for constituída.</p>

      <h2>1. Quem oferece o sistema</h2>
      <p>O CiviObras ainda não tem empresa constituída. Razão social, CNPJ, endereço e contato serão informados nesta página quando forem definidos. Até lá, dúvidas devem ser encaminhadas ao administrador do sistema no órgão ou na empresa em que você tem acesso.</p>
=======
      <p className="legal-data">Última atualização: <Falta o="Data de aprovação deste texto" /></p>
      <p>Estes termos trazem as regras de uso do CiviObras, sistema de gestão de obras civis. O texto abaixo é uma estrutura inicial e precisa de revisão jurídica antes de valer como contrato.</p>

      <h2>1. Quem oferece o sistema</h2>
      <p><Falta o="Razão social" />, CNPJ <Falta o="CNPJ" />, com sede em <Falta o="Endereço" />. Contato: <Falta o="E-mail ou telefone de contato" />.</p>
>>>>>>> origin/claude/project-thread-yp1zxs

      <h2>2. Quem pode usar</h2>
      <ul>
        <li>Usuários cadastrados pelo órgão ou empresa contratante, cada um com seu próprio acesso.</li>
        <li>Fornecedores, que se cadastram com o CNPJ da empresa para responder a cotações.</li>
      </ul>
<<<<<<< HEAD

      <h2>3. Responsabilidades do usuário</h2>
      <ul>
        <li>Trocar a senha recebida no primeiro acesso, em “Minha conta”.</li>
=======
      <p>Condições comerciais, vigência e suporte para contratantes: <Falta o="Condições do contrato de prestação do serviço" />.</p>

      <h2>3. Responsabilidades do usuário</h2>
      <ul>
>>>>>>> origin/claude/project-thread-yp1zxs
        <li>Manter a senha em sigilo e não compartilhar o acesso. Os lançamentos, aprovações e assinaturas ficam registrados no nome de quem estava com a sessão aberta.</li>
        <li>Informar dados verdadeiros e manter o cadastro atualizado.</li>
        <li>Enviar apenas arquivos e fotos ligados à obra e que tenha o direito de usar.</li>
        <li>Não tentar acessar dados de outro órgão, empresa ou fornecedor, nem burlar os controles do sistema.</li>
      </ul>

      <h2>4. Registros e histórico</h2>
      <p>O sistema mantém o histórico dos lançamentos. Registros de obra, medições, contratos e documentos não são excluídos: correções são feitas com novo lançamento, para preservar a trilha de auditoria.</p>

      <h2>5. Preços de referência</h2>
      <p>As tabelas SINAPI, SICRO e demais referências são reproduzidas das fontes oficiais na data indicada em cada tela. A conferência dos preços e do orçamento final cabe ao responsável técnico pela obra.</p>

      <h2>6. Disponibilidade e limites de responsabilidade</h2>
<<<<<<< HEAD
      <p>Nesta fase de implantação o sistema pode passar por manutenções e mudanças sem aviso prévio. Compromissos de disponibilidade e suporte serão definidos no contrato de cada órgão ou empresa.</p>
=======
      <p>Compromissos de disponibilidade, manutenção e limites de responsabilidade: <Falta o="Cláusulas definidas pelo responsável" />.</p>
>>>>>>> origin/claude/project-thread-yp1zxs

      <h2>7. Dados pessoais</h2>
      <p>O tratamento de dados pessoais segue a <Link href="/privacidade">Política de privacidade</Link> e a <Link href="/cookies">Política de cookies</Link>.</p>

      <h2>8. Encerramento do acesso</h2>
<<<<<<< HEAD
      <p>O contratante pode desativar o acesso de seus usuários a qualquer momento. As regras de encerramento e de devolução dos dados serão definidas no contrato de cada órgão ou empresa.</p>

      <h2>9. Lei aplicável</h2>
      <p>Aplica-se a lei brasileira.</p>
=======
      <p>O contratante pode desativar o acesso de seus usuários a qualquer momento. Regras para encerramento do contrato e devolução dos dados: <Falta o="Regras de encerramento e devolução de dados" />.</p>

      <h2>9. Lei aplicável e foro</h2>
      <p>Aplica-se a lei brasileira. Foro: <Falta o="Foro definido pelo responsável" />.</p>
>>>>>>> origin/claude/project-thread-yp1zxs
    </>
  );
}
