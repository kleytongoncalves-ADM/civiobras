import type { Metadata } from "next";
<<<<<<< HEAD
=======
import { Falta } from "../Falta";
>>>>>>> origin/claude/project-thread-yp1zxs

export const metadata: Metadata = { title: "Política de cookies" };

export default function Cookies() {
  return (
    <>
      <h1>Política de cookies</h1>
<<<<<<< HEAD
      <p className="legal-data">Última atualização: 30 de novembro de 2026</p>
=======
      <p className="legal-data">Última atualização: <Falta o="Data de aprovação deste texto" /></p>
>>>>>>> origin/claude/project-thread-yp1zxs
      <p>O CiviObras usa somente cookies e armazenamento necessários para o funcionamento do sistema. Não há cookies de publicidade, de redes sociais nem de análise de audiência. Por isso o sistema não pede consentimento: sem esses itens não é possível entrar nem usar as telas.</p>

      <h2>Cookies de sessão</h2>
      <div className="legal-rolagem">
        <table>
          <thead><tr><th>Nome</th><th>Para quê</th><th>Duração</th><th>Proteções</th></tr></thead>
          <tbody>
            <tr><td>civiobra_sessao</td><td>Manter a sessão do usuário do órgão ou empresa contratante</td><td>8 horas</td><td>Não pode ser lido por scripts, só trafega por HTTPS e não é enviado a pedido de outros sites</td></tr>
<<<<<<< HEAD
            <tr><td>civiobra_etapa2</td><td>Guardar a entrada enquanto o código da verificação em duas etapas é conferido</td><td>5 minutos</td><td>As mesmas, e só vale na tela de entrada</td></tr>
=======
>>>>>>> origin/claude/project-thread-yp1zxs
            <tr><td>civiobra_fornecedor</td><td>Manter a sessão do fornecedor</td><td>8 horas</td><td>As mesmas</td></tr>
            <tr><td>civiobra_plataforma</td><td>Manter a sessão da administração da plataforma</td><td>8 horas</td><td>As mesmas, com restrição total de envio a partir de outros sites</td></tr>
          </tbody>
        </table>
      </div>
      <p>Ao sair do sistema, a sessão é encerrada no servidor e o cookie é apagado.</p>

      <h2>Dados guardados no aparelho</h2>
      <div className="legal-rolagem">
        <table>
          <thead><tr><th>Item</th><th>Para quê</th><th>Até quando</th></tr></thead>
          <tbody>
            <tr><td>Preferência de tema (claro ou escuro)</td><td>Abrir o sistema com a aparência escolhida</td><td>Até ser trocada ou apagada no navegador</td></tr>
<<<<<<< HEAD
            <tr><td>Diário de campo sem internet</td><td>Guardar no aparelho os lançamentos e fotos feitos sem conexão, até o envio ao servidor</td><td>Até sair do sistema depois do envio, ou até apagar os dados do site no navegador</td></tr>
=======
            <tr><td>Diário de campo sem internet</td><td>Guardar no aparelho os lançamentos e fotos feitos sem conexão, até o envio ao servidor</td><td>Até o envio, ou até apagar os dados do site no navegador</td></tr>
>>>>>>> origin/claude/project-thread-yp1zxs
            <tr><td>Cópia das telas do diário de campo</td><td>Abrir o diário de campo sem conexão</td><td>Até uma nova versão do sistema ou até apagar os dados do site no navegador</td></tr>
          </tbody>
        </table>
      </div>
<<<<<<< HEAD
      <p>Em aparelho compartilhado, envie os lançamentos pendentes do diário de campo e saia do sistema antes de entregar o aparelho a outra pessoa. Ao sair, os lançamentos já enviados são apagados do aparelho.</p>
=======
      <p>Em aparelho compartilhado, saia do sistema ao terminar e envie os lançamentos pendentes do diário de campo antes de entregar o aparelho a outra pessoa.</p>
>>>>>>> origin/claude/project-thread-yp1zxs

      <h2>Como apagar</h2>
      <p>É possível apagar cookies e dados do site nas configurações do navegador. Depois disso será preciso entrar de novo, e lançamentos do diário de campo ainda não enviados serão perdidos.</p>

      <h2>Serviços de terceiros</h2>
      <p>As imagens de satélite do mapa vêm da Esri. Esse serviço recebe o endereço de rede do aparelho ao entregar as imagens, como qualquer site visitado. O CiviObras não grava cookies desse serviço.</p>
    </>
  );
}
