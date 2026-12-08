import Link from "@/componentes/Ligacao";
import { Building2, Link2, Plus } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { EtiquetaSituacao } from "@/componentes/Situacao";
import { dataCurta } from "@/lib/formato";
import { listarObras, type Ator } from "@/servicos/obras";
import { pode } from "@/servicos/permissoes";
import type { Situacao } from "@/servicos/rotulos";
import { acaoVincularObraAoImovel } from "../acoes";
import type { ConteudoImovel } from "./tipos";

export async function AbaObras({ ator, dados }: { ator: Ator; dados: ConteudoImovel }) {
  const { imovel: i, obras } = dados;
  const ativo = i.situacao === "ativo";
  const criaObra = ativo && pode(ator, "obra.criar");
  const vincula = ativo && pode(ator, "obra.editar");
  const livres = vincula ? await listarObras(ator, { semImovel: true }) : [];
  return (
    <section className="cartao">
      <div className="cartao-cabecalho">
        <h2 className="cartao-titulo"><Building2 aria-hidden="true" /> Obras do imóvel</h2>
        {criaObra && <Link href={`/obras/nova?imovel=${i.id}`} className="botao botao-primario"><Plus /> Nova obra</Link>}
      </div>
      {obras.length === 0 ? (
        <p className="cartao-sub">Nenhuma obra neste imóvel{pode(ator, "obra.ver_todas") ? "." : " à qual você tenha acesso."}</p>
      ) : (
        <div className="tabela-caixa">
          <table className="tabela">
            <thead><tr><th>Obra</th><th>Situação</th><th className="lp-opcional">Término previsto</th></tr></thead>
            <tbody>
              {obras.map((o) => (
                <tr key={o.id}>
                  <td><Link href={`/obras/${o.id}`}><span className="forte">{o.nome}</span><br /><span className="fraco num">{o.codigo}</span></Link></td>
                  <td><EtiquetaSituacao situacao={o.situacao as Situacao} /></td>
                  <td className="num lp-opcional">{o.dataFimPrevista ? dataCurta(o.dataFimPrevista) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {vincula && livres.length > 0 && (
        <FormAcao acao={acaoVincularObraAoImovel.bind(null, i.id)} className="form-linha" style={{ marginTop: 14 }} confirmar={`Vincular a obra selecionada a ${i.nome}?`}>
          <select name="obraId" className="entrada-texto" aria-label="Obra sem imóvel para vincular" defaultValue="" required>
            <option value="" disabled>Obra sem imóvel…</option>
            {livres.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nome}</option>)}
          </select>
          <BotaoEnviar enviando="Vinculando…" className="botao botao-neutro"><Link2 /> Vincular a este imóvel</BotaoEnviar>
        </FormAcao>
      )}
    </section>
  );
}
