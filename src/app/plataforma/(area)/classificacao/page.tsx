import type { Metadata } from "next";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { dataHora } from "@/lib/formato";
import { exigirDono } from "@/lib/sessao";
import { gruposParaValidar } from "@/servicos/matriz-classificacao";
import { ROTULO_FONTE } from "@/servicos/precos";
import { acaoValidarGrupo } from "../../acoes";

export const metadata: Metadata = { title: "Classes dos serviços · Administração" };

export default async function ValidarClasses() {
  await exigirDono();
  const grupos = await gruposParaValidar();
  const pendentes = grupos.filter((g) => g.situacao === "a_revisar").length;
  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">Administração</div>
          <h1 className="titulo">Classes dos serviços</h1>
          <p className="subtitulo"><b>{pendentes}</b> {pendentes === 1 ? "grupo espera" : "grupos esperam"} a confirmação da classe no SINAPI, SICRO ou SCO. A escolha vale para a base pública de todas as empresas.</p>
        </div>
      </div>
      <div className="tabela-caixa">
        <table className="tabela tabela-compacta">
          <thead><tr><th>Base</th><th>Grupo publicado</th><th className="dir">Composições</th><th>Observação</th><th>Classe</th></tr></thead>
          <tbody>
            {grupos.map((g) => (
              <tr key={`${g.fonte}|${g.grupo}`}>
                <td>{ROTULO_FONTE[g.fonte] ?? g.fonte}</td>
                <td className="forte">{g.fonte === "sinapi" ? g.grupo : `${g.grupo} · ${g.nome}`}
                  {g.validadoEm && <small className="fraco" style={{ display: "block", fontWeight: 400 }}>Validado por {g.validadoPor ?? "—"} em {dataHora(g.validadoEm)}</small>}</td>
                <td className="dir num">{g.composicoes.toLocaleString("pt-BR")}</td>
                <td className="fraco">{g.observacao ?? "—"}</td>
                <td>
                  <FormAcao acao={acaoValidarGrupo.bind(null, g.fonte, g.grupo)} className="form-linha">
                    <select name="classe" className="entrada-texto" defaultValue={g.classe ?? ""} aria-label={`Classe do grupo ${g.nome}`} style={{ width: 260 }}>
                      <option value="">A revisar</option>
                      <optgroup label="Possíveis">
                        {g.candidatas.map((s) => <option key={s} value={s}>{s} · {g.classes.find((c) => c.sigla === s)?.nome}</option>)}
                      </optgroup>
                      <optgroup label="Todas as classes">
                        {g.classes.filter((c) => !g.candidatas.includes(c.sigla)).map((c) => <option key={c.sigla} value={c.sigla}>{c.sigla} · {c.nome}</option>)}
                      </optgroup>
                    </select>
                    <BotaoEnviar className="botao botao-neutro botao-pequeno" enviando="…">Salvar</BotaoEnviar>
                  </FormAcao>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
