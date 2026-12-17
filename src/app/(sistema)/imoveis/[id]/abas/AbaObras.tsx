import Link from "@/componentes/Ligacao";
import { Box, Building2, Link2, Plus } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { EtiquetaSituacao } from "@/componentes/Situacao";
import { EtiquetaSaldoAberto } from "@/componentes/SaldoAberto";
import { dataCurta, diaLocal } from "@/lib/formato";
import { linkPlanta3D, type PlantaDoImovel } from "@/servicos/imoveis";
import { saldosAbertosDasObras, type SaldoAbertoDaObra } from "@/servicos/saldo-obra-concluida";
import { listarObras, type Ator } from "@/servicos/obras";
import { pode } from "@/servicos/permissoes";
import type { Situacao } from "@/servicos/rotulos";
import { acaoVincularObraAoImovel } from "../acoes";
import type { ConteudoImovel } from "./tipos";

export async function AbaObras({ ator, dados, plantas }: { ator: Ator; dados: ConteudoImovel; plantas: PlantaDoImovel[] }) {
  const { imovel: i, obras } = dados;
  const ativo = i.situacao === "ativo";
  const criaObra = ativo && pode(ator, "obra.criar");
  const vincula = ativo && pode(ator, "obra.editar");
  const livres = vincula ? await listarObras(ator, { semImovel: true }) : [];
  const saldos = await saldosAbertosDasObras(ator, obras.map((o) => o.id)).catch(() => new Map<string, SaldoAbertoDaObra>());
  const semPlanta = !pode(ator, "orcamento.ver") ? "Seu perfil não abre plantas. Elas seguem o acesso aos orçamentos."
    : obras.length === 0 ? "As plantas das obras deste imóvel aparecem aqui."
    : pode(ator, "obra.ver_todas") ? "Nenhuma obra deste imóvel tem planta no modo construção."
    : "Nenhuma planta disponível: as obras deste imóvel às quais você tem acesso ainda não têm planta.";
  return (
    <div style={{ display: "grid", gap: 16, gridTemplateColumns: "minmax(0, 1fr)" }}>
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
                  <td><EtiquetaSituacao situacao={o.situacao as Situacao} />{saldos.get(o.id) && <><br /><EtiquetaSaldoAberto saldo={saldos.get(o.id)!} /></>}</td>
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

    <section className="cartao" id="projeto-3d">
      <h2 className="cartao-titulo"><Box aria-hidden="true" /> Projeto 3D</h2>
      {plantas.length === 0 ? <p className="cartao-sub">{semPlanta}</p> : (
        <>
          {plantas.length > 1 && <p className="cartao-sub">Este imóvel tem {plantas.length} plantas. Escolha qual abrir.</p>}
          <div className="tabela-caixa">
            <table className="tabela">
              <thead><tr><th>Planta</th><th>Obra</th><th className="lp-opcional">Atualizada em</th><th><span className="sr-only">Abrir</span></th></tr></thead>
              <tbody>
                {plantas.map((p) => (
                  <tr key={p.id}>
                    <td><Link href={linkPlanta3D(i.id, p.id)} className="forte">{p.nome}</Link></td>
                    <td><Link href={`/obras/${p.obraId}`}>{p.obraNome}</Link><br /><span className="fraco num">{p.obraCodigo}</span></td>
                    <td className="num lp-opcional">{dataCurta(diaLocal(p.alteradoEm))}</td>
                    <td style={{ textAlign: "right" }}><Link href={linkPlanta3D(i.id, p.id)} className="botao botao-neutro botao-pequeno"><Box /> Abrir em 3D</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
    </div>
  );
}
