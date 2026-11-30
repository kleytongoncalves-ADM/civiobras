import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";

export const metadata: Metadata = { title: "Termos de uso" };

export default function Termos() {
  return (
    <>
      <h1>Termos de uso</h1>
      <p className="legal-data">Última atualização: 30 de novembro de 2026</p>
      <p>Estes termos trazem as regras de uso do CiviObras, sistema de gestão de obras civis. O sistema está em fase de implantação, e este texto será revisado quando a empresa responsável for constituída.</p>

      <h2>1. Quem oferece o sistema</h2>
      <p>O CiviObras ainda não tem empresa constituída. Razão social, CNPJ, endereço e contato serão informados nesta página quando forem definidos. Até lá, dúvidas devem ser encaminhadas ao administrador do sistema no órgão ou na empresa em que você tem acesso.</p>

      <h2>2. Quem pode usar</h2>
      <ul>
        <li>Usuários cadastrados pelo órgão ou empresa contratante, cada um com seu próprio acesso.</li>
        <li>Fornecedores, que se cadastram com o CNPJ da empresa para responder a cotações.</li>
      </ul>

      <h2>3. Responsabilidades do usuário</h2>
      <ul>
        <li>Trocar a senha recebida no primeiro acesso, em “Minha conta”.</li>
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
      <p>Nesta fase de implantação o sistema pode passar por manutenções e mudanças sem aviso prévio. Compromissos de disponibilidade e suporte serão definidos no contrato de cada órgão ou empresa.</p>

      <h2>7. Dados pessoais</h2>
      <p>O tratamento de dados pessoais segue a <Link href="/privacidade">Política de privacidade</Link> e a <Link href="/cookies">Política de cookies</Link>.</p>

      <h2>8. Encerramento do acesso</h2>
      <p>O contratante pode desativar o acesso de seus usuários a qualquer momento. As regras de encerramento e de devolução dos dados serão definidas no contrato de cada órgão ou empresa.</p>

      <h2>9. Lei aplicável</h2>
      <p>Aplica-se a lei brasileira.</p>
    </>
  );
}
