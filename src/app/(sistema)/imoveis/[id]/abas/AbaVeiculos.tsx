import Link from "@/componentes/Ligacao";
import { ArrowRightLeft, Car, History, Plus, Wrench } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { dataCurta } from "@/lib/formato";
import type { Imovel } from "@/servicos/imoveis";
import type { Ator } from "@/servicos/obras";
import { listarOrdensServico, rotuloOS, type OrdemServico } from "@/servicos/ordens-servico";
import { pode } from "@/servicos/permissoes";
import { anoDoVeiculo, listarVeiculos, lotacoesEncerradasDoImovel, placaFormatada, ROTULO_TIPO_VEICULO } from "@/servicos/veiculos";
import { EtiquetaVeiculo } from "../../../veiculos/EtiquetaVeiculo";
import { acaoLotarAqui } from "../acoes";

/** Ordens em aberto do veículo: uma abre direto; várias abrem a lista já filtrada. */
function OrdensDoVeiculo({ veiculoId, ordens }: { veiculoId: string; ordens: OrdemServico[] }) {
  if (!ordens.length) return <span className="fraco">—</span>;
  if (ordens.length === 1) return <Link href={`/ordens-servico/${ordens[0].id}`} className="num">{rotuloOS(ordens[0])}</Link>;
  return <Link href={`/ordens-servico?veiculo=${veiculoId}`}>{ordens.length} em aberto</Link>;
}

export async function AbaVeiculos({ ator, imovel: i }: { ator: Ator; imovel: Imovel }) {
  const gerencia = i.situacao === "ativo" && pode(ator, "veiculo.gerenciar");
  const verOS = pode(ator, "os.ver");
  const [todos, anteriores, abertas] = await Promise.all([
    listarVeiculos(ator),
    lotacoesEncerradasDoImovel(ator, i.id),
    // Ordens em aberto de todos os veículos: as deste imóvel chegam direto ou pela obra vinculada a ele.
    verOS ? listarOrdensServico(ator, { abertas: true }) : Promise.resolve([] as OrdemServico[]),
  ]);
  const aqui = todos.filter((v) => v.imovelId === i.id);
  const outros = gerencia ? todos.filter((v) => v.imovelId !== i.id && v.situacao !== "baixado") : [];
  const doVeiculo = (id: string) => abertas.filter((o) => o.veiculoId === id);
  // Veículo lotado em outro lugar (ou sem lotação) com ordem em aberto neste imóvel ou em obra dele.
  const emServico = todos
    .filter((v) => v.imovelId !== i.id)
    .map((v) => ({ v, ordens: abertas.filter((o) => o.veiculoId === v.id && o.imovelId === i.id) }))
    .filter((x) => x.ordens.length > 0);
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <section className="cartao">
        <div className="cartao-cabecalho">
          <h2 className="cartao-titulo"><Car aria-hidden="true" /> Veículos lotados</h2>
          {gerencia && <Link href={`/veiculos/novo?imovel=${i.id}`} className="botao botao-primario"><Plus /> Novo veículo</Link>}
        </div>
        {aqui.length === 0 ? <p className="cartao-sub">Nenhum veículo lotado neste imóvel.</p> : (
          <div className="tabela-caixa">
            <table className="tabela">
              <thead><tr><th>Placa</th><th>Veículo</th><th className="lp-opcional">Desde</th><th className="lp-opcional">Responsável</th>{verOS && <th>Ordem de serviço</th>}<th>Situação</th></tr></thead>
              <tbody>
                {aqui.map((v) => (
                  <tr key={v.id}>
                    <td><Link href={`/veiculos/${v.id}`} className="forte num">{placaFormatada(v.placa)}</Link></td>
                    <td><Link href={`/veiculos/${v.id}`}>{[v.marca, v.modelo].filter(Boolean).join(" ")}</Link><br /><span className="fraco">{ROTULO_TIPO_VEICULO[v.tipo]} · {anoDoVeiculo(v.anoFabricacao, v.anoModelo)}</span></td>
                    <td className="num lp-opcional">{dataCurta(v.lotadoDesde)}</td>
                    <td className="lp-opcional">{v.responsavel ?? "—"}</td>
                    {verOS && <td><OrdensDoVeiculo veiculoId={v.id} ordens={doVeiculo(v.id)} /></td>}
                    <td><EtiquetaVeiculo situacao={v.situacao} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {emServico.length > 0 && (
        <section className="cartao">
          <h2 className="cartao-titulo"><Wrench aria-hidden="true" /> Em serviço neste imóvel</h2>
          <p className="cartao-sub">Veículos de outra lotação com ordem de serviço em aberto aqui ou em obra deste imóvel.</p>
          <div className="tabela-caixa">
            <table className="tabela">
              <thead><tr><th>Placa</th><th>Veículo</th><th className="lp-opcional">Lotação</th><th>Ordem de serviço</th></tr></thead>
              <tbody>
                {emServico.map(({ v, ordens }) => (
                  <tr key={v.id}>
                    <td><Link href={`/veiculos/${v.id}`} className="forte num">{placaFormatada(v.placa)}</Link></td>
                    <td>{[v.marca, v.modelo].filter(Boolean).join(" ")}</td>
                    <td className="lp-opcional">{v.imovelNome ?? <span className="fraco">Sem lotação</span>}</td>
                    <td>{ordens.map((o) => (
                      <div key={o.id}><Link href={`/ordens-servico/${o.id}`}><span className="num">{rotuloOS(o)}</span> {o.titulo}</Link>{o.obraCodigo && <span className="fraco num"> · obra {o.obraCodigo}</span>}</div>
                    ))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {gerencia && outros.length > 0 && (
        <section className="cartao" id="lotar">
          <h2 className="cartao-titulo">Trazer veículo para este imóvel</h2>
          <p className="cartao-sub">A lotação anterior termina no dia anterior ao início desta e fica no histórico do veículo e do imóvel de origem.</p>
          <FormAcao acao={acaoLotarAqui.bind(null, i.id)} className="grade-form" mostrarOk>
            <div className="campo c4">
              <label htmlFor="lotar-veiculo">Veículo</label>
              <select id="lotar-veiculo" name="veiculoId" className="entrada-texto" required defaultValue="">
                <option value="" disabled>Escolha o veículo</option>
                {outros.map((v) => <option key={v.id} value={v.id}>{placaFormatada(v.placa)} · {v.modelo} · {v.imovelNome ?? "sem lotação"}</option>)}
              </select>
            </div>
            <div className="campo c2"><label htmlFor="lotar-desde">Desde</label><input id="lotar-desde" name="inicio" type="date" className="entrada-texto" defaultValue={hoje} max={hoje} /></div>
            <div className="campo c3"><label htmlFor="lotar-resp">Responsável</label><input id="lotar-resp" name="responsavel" className="entrada-texto" maxLength={120} /></div>
            <div className="campo c3"><label htmlFor="lotar-motivo">Motivo</label><input id="lotar-motivo" name="motivo" className="entrada-texto" maxLength={300} /></div>
            <div className="c12"><BotaoEnviar enviando="Salvando…" className="botao botao-neutro"><ArrowRightLeft /> Lotar aqui</BotaoEnviar></div>
          </FormAcao>
        </section>
      )}

      {anteriores.length > 0 && (
        <section className="cartao" id="anteriores">
          <h2 className="cartao-titulo"><History aria-hidden="true" /> Já estiveram aqui</h2>
          <div className="tabela-caixa">
            <table className="tabela">
              <thead><tr><th>Placa</th><th>Veículo</th><th>Período</th><th className="lp-opcional">Responsável</th><th>Onde está hoje</th></tr></thead>
              <tbody>
                {anteriores.map((l) => (
                  <tr key={l.id}>
                    <td><Link href={`/veiculos/${l.veiculoId}`} className="forte num">{placaFormatada(l.placa)}</Link></td>
                    <td>{[l.marca, l.modelo].filter(Boolean).join(" ")}</td>
                    <td className="num">{dataCurta(l.inicio)} a {dataCurta(l.fim)}{l.motivo && <><br /><span className="fraco">{l.motivo}</span></>}</td>
                    <td className="lp-opcional">{l.responsavel ?? "—"}</td>
                    <td>{l.situacao === "baixado" ? <span className="fraco">Baixado</span>
                      : l.imovelAtualId === i.id ? "Neste imóvel"
                      : l.imovelAtualId ? <Link href={`/imoveis/${l.imovelAtualId}?aba=veiculos`}>{l.imovelAtualNome}</Link>
                      : <span className="fraco">Sem lotação</span>}</td>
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
