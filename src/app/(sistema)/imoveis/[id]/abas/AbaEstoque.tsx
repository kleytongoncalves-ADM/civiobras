import Link from "@/componentes/Ligacao";
import { Boxes, Building2, History, Save } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { dataCurta, moeda, numero, unidadeMedida } from "@/lib/formato";
import { estoqueDoImovel, ROTULO_MOVIMENTO_IMOVEL } from "@/servicos/estoque-imovel";
import type { Imovel } from "@/servicos/imoveis";
import type { Ator } from "@/servicos/obras";
import { acaoMinimoImovel, acaoMovimentoImovel } from "../acoes";
import { FormMovimentoImovel } from "./FormMovimentoImovel";

/**
 * Estoque do imóvel: o almoxarifado próprio do local (movimenta aqui) e, à parte, o material que pertence
 * às obras deste imóvel (movimenta na obra). Os dois não se misturam.
 */
export async function AbaEstoque({ ator, imovel: i }: { ator: Ator; imovel: Imovel }) {
  const e = await estoqueDoImovel(ator, i.id);
  if (!e) return <div className="cartao vazio"><b>Seu perfil não consulta estoque</b></div>;
  const ativo = i.situacao === "ativo";
  const saldoDe = new Map(e.proprio.map((l) => [l.materialId, l.saldo]));
  const comSaldo = e.proprio.filter((l) => l.saldo > 0 || l.minimo != null);

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="indicadores">
        <div className="indicador"><span>Materiais com saldo</span><b className="num">{e.proprio.filter((l) => l.saldo > 0).length}</b></div>
        <div className="indicador"><span>Valor em estoque</span><b className="num">{moeda(e.valor)}</b><small>pelo custo médio</small></div>
        <div className="indicador"><span>Abaixo do mínimo</span><b className="num">{e.abaixoMinimo}</b></div>
        <div className="indicador"><span>Material nas obras</span><b className="num">{moeda(e.nasObras.reduce((s, o) => s + o.valor, 0))}</b><small>{e.nasObras.length} {e.nasObras.length === 1 ? "obra" : "obras"}</small></div>
      </div>

      <section className="cartao">
        <h2 className="cartao-titulo"><Boxes aria-hidden="true" /> Estoque próprio do imóvel</h2>
        {comSaldo.length === 0 ? <p className="cartao-sub">Nenhum material guardado neste imóvel. Registre a entrada abaixo.</p> : (
          <div className="tabela-caixa">
            <table className="tabela">
              <thead><tr><th>Material</th><th className="dir">Saldo</th><th className="dir lp-opcional">Valor</th><th>Mínimo e local</th></tr></thead>
              <tbody>
                {comSaldo.map((l) => (
                  <tr key={l.materialId}>
                    <td><span className="forte">{l.descricao}</span>{l.codigo && <><br /><span className="fraco num">{l.codigo}</span></>}{l.ultimoMovimento && <><br /><span className="fraco">último movimento {dataCurta(l.ultimoMovimento)}</span></>}</td>
                    <td className="dir num">{numero(l.saldo, 2)} {unidadeMedida(l.unidade)}{l.abaixoMinimo && <><br /><span className="etiqueta et-vermelha">Abaixo do mínimo</span></>}</td>
                    <td className="dir num lp-opcional">{moeda(l.valor)}</td>
                    <td>
                      {e.podeMovimentar && ativo ? (
                        <FormAcao acao={acaoMinimoImovel.bind(null, i.id, l.materialId)} className="form-linha" style={{ flexWrap: "nowrap", gap: 6 }}>
                          <input name="minimo" className="entrada-texto num" inputMode="decimal" defaultValue={l.minimo != null ? String(l.minimo).replace(".", ",") : ""} placeholder="Mínimo" aria-label={`Estoque mínimo de ${l.descricao}`} style={{ width: 90 }} />
                          <input name="local" className="entrada-texto" defaultValue={l.local ?? ""} placeholder="Local de armazenagem" aria-label={`Local de armazenagem de ${l.descricao}`} maxLength={120} style={{ minWidth: 140 }} />
                          <BotaoEnviar enviando="…" className="botao botao-texto"><Save /> Salvar</BotaoEnviar>
                        </FormAcao>
                      ) : <>{l.minimo != null ? `Mínimo ${numero(l.minimo, 2)}` : "Sem mínimo"}{l.local && <><br /><span className="fraco">{l.local}</span></>}</>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {e.podeMovimentar && ativo && (
        <section className="cartao" id="movimentar">
          <h2 className="cartao-titulo">Registrar movimento</h2>
          <p className="cartao-sub" style={{ marginBottom: 10 }}>Compra de material entra pela obra, em Suprimentos. Aqui ficam entradas por inventário ou doação, consumo, perdas e transferências.</p>
          <FormMovimentoImovel acao={acaoMovimentoImovel.bind(null, i.id)} destinos={e.destinos}
            materiais={e.materiais.map((m) => ({ id: m.id, descricao: m.descricao, unidade: unidadeMedida(m.unidade), saldo: saldoDe.get(m.id) ?? null }))} />
        </section>
      )}

      {e.nasObras.length > 0 && (
        <section className="cartao">
          <h2 className="cartao-titulo"><Building2 aria-hidden="true" /> Material das obras deste imóvel</h2>
          <p className="cartao-sub">Pertence à obra e se movimenta nela.</p>
          <div className="tabela-caixa" style={{ marginTop: 8 }}>
            <table className="tabela">
              <thead><tr><th>Obra</th><th className="dir">Materiais</th><th className="dir">Valor</th></tr></thead>
              <tbody>
                {e.nasObras.map((o) => (
                  <tr key={o.obraId}>
                    <td><Link href={`/obras/${o.obraId}/suprimentos`}><span className="forte">{o.obraNome}</span><br /><span className="fraco num">{o.obraCodigo}</span></Link></td>
                    <td className="dir num">{o.materiais}</td>
                    <td className="dir num">{moeda(o.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {e.movimentos.length > 0 && (
        <section className="cartao">
          <h2 className="cartao-titulo"><History aria-hidden="true" /> Movimentos recentes</h2>
          <div className="tabela-caixa" style={{ marginTop: 8 }}>
            <table className="tabela">
              <thead><tr><th>Data</th><th>Movimento</th><th className="dir">Quantidade</th><th className="lp-opcional">Origem ou destino</th><th className="lp-opcional">Observação</th></tr></thead>
              <tbody>
                {e.movimentos.map((m) => (
                  <tr key={m.id}>
                    <td className="num">{dataCurta(m.data)}</td>
                    <td>{ROTULO_MOVIMENTO_IMOVEL[m.tipo]}<br /><span className="fraco">{m.material}</span></td>
                    <td className="dir num">{numero(m.quantidade, 2)} {unidadeMedida(m.unidade)}</td>
                    <td className="lp-opcional">{m.origemDestino ?? "—"}</td>
                    <td className="lp-opcional">{m.observacao ?? "—"}{m.por && <><br /><span className="fraco">{m.por}</span></>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
