import type { Metadata } from "next";
import { Save } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { perfilDaEmpresa, podeMudarPerfilDaEmpresa, ROTULO_PAPEL, ROTULO_SETOR } from "@/servicos/empresa";
import { acaoPerfilDaEmpresa } from "../acoes";

export const metadata: Metadata = { title: "Perfil da empresa" };

const SETORES = [
  { valor: "publico", texto: "Prefeitura, órgão ou empresa pública. Valem a Lei 14.133/2021 (limites de aditivo), o empenho no pagamento e ordem de serviço, ART e fiscal para iniciar a obra." },
  { valor: "privado", texto: "Empresa privada. Vale o que o contrato diz: sem limite legal de aditivo, sem empenho e sem exigências de órgão público para iniciar a obra." },
] as const;
const PAPEIS = [
  { valor: "contratante", texto: "A empresa contrata construtoras e prestadores e registra os pagamentos feitos a elas." },
  { valor: "executora", texto: "A empresa executa obras para clientes e registra os recebimentos. Onde se lê Pagamentos, passa a ler Recebimentos." },
] as const;

export default async function PerfilDaEmpresa() {
  const u = await exigirUsuario();
  const ator = comoAtor(u);
  const p = await perfilDaEmpresa(ator);
  const edita = podeMudarPerfilDaEmpresa(ator);
  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">Configurações</div>
          <h1 className="titulo">Perfil da empresa</h1>
          <p className="subtitulo">{u.orgaoNome}. O perfil ajusta as regras e os nomes do sistema à rotina da empresa. Pode ser mudado depois sem perder nenhum registro.</p>
        </div>
      </div>
      <FormAcao acao={acaoPerfilDaEmpresa} className="grade" mostrarOk>
        <fieldset className="cartao perfil-opcoes" disabled={!edita}>
          <legend className="cartao-titulo">Setor</legend>
          {SETORES.map((s) => (
            <label key={s.valor} className="perfil-opcao">
              <input type="radio" name="setor" value={s.valor} defaultChecked={p.setor === s.valor} required />
              <span><b>{ROTULO_SETOR[s.valor]}</b><small>{s.texto}</small></span>
            </label>
          ))}
        </fieldset>
        <fieldset className="cartao perfil-opcoes" disabled={!edita}>
          <legend className="cartao-titulo">Papel nos contratos</legend>
          {PAPEIS.map((s) => (
            <label key={s.valor} className="perfil-opcao">
              <input type="radio" name="papel" value={s.valor} defaultChecked={p.papel === s.valor} required />
              <span><b>{ROTULO_PAPEL[s.valor]}</b><small>{s.texto}</small></span>
            </label>
          ))}
        </fieldset>
        {edita ? <div><BotaoEnviar className="botao botao-primario"><Save /> Salvar perfil</BotaoEnviar></div>
          : <p className="fraco">Só a direção e os administradores mudam o perfil da empresa.</p>}
      </FormAcao>
    </>
  );
}
