import Link from "@/componentes/Ligacao";
import { ArrowRightLeft, Car, Plus } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { dataCurta } from "@/lib/formato";
import type { Imovel } from "@/servicos/imoveis";
import type { Ator } from "@/servicos/obras";
import { pode } from "@/servicos/permissoes";
import { anoDoVeiculo, listarVeiculos, placaFormatada, ROTULO_TIPO_VEICULO } from "@/servicos/veiculos";
import { EtiquetaVeiculo } from "../../../veiculos/EtiquetaVeiculo";
import { acaoLotarAqui } from "../acoes";

export async function AbaVeiculos({ ator, imovel: i }: { ator: Ator; imovel: Imovel }) {
  const gerencia = i.situacao === "ativo" && pode(ator, "veiculo.gerenciar");
  const todos = await listarVeiculos(ator);
  const aqui = todos.filter((v) => v.imovelId === i.id);
  const outros = gerencia ? todos.filter((v) => v.imovelId !== i.id && v.situacao !== "baixado") : [];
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
              <thead><tr><th>Placa</th><th>Veículo</th><th className="lp-opcional">Desde</th><th className="lp-opcional">Responsável</th><th>Situação</th></tr></thead>
              <tbody>
                {aqui.map((v) => (
                  <tr key={v.id}>
                    <td><Link href={`/veiculos/${v.id}`} className="forte num">{placaFormatada(v.placa)}</Link></td>
                    <td>{[v.marca, v.modelo].filter(Boolean).join(" ")}<br /><span className="fraco">{ROTULO_TIPO_VEICULO[v.tipo]} · {anoDoVeiculo(v.anoFabricacao, v.anoModelo)}</span></td>
                    <td className="num lp-opcional">{dataCurta(v.lotadoDesde)}</td>
                    <td className="lp-opcional">{v.responsavel ?? "—"}</td>
                    <td><EtiquetaVeiculo situacao={v.situacao} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {gerencia && outros.length > 0 && (
        <section className="cartao" id="lotar">
          <h2 className="cartao-titulo">Trazer veículo para este imóvel</h2>
          <p className="cartao-sub">A lotação anterior termina no dia anterior ao início desta.</p>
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
    </div>
  );
}
