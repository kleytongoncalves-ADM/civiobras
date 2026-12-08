import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { notFound } from "next/navigation";
import { ArrowRightLeft, Landmark, Plus, Wrench } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { SemAcesso } from "@/componentes/SemAcesso";
import { ErroDeRegra } from "@/lib/db";
import { dataCurta } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { listarImoveis } from "@/servicos/imoveis";
import { listarOrdensServico, ROTULO_SITUACAO_OS, rotuloOS } from "@/servicos/ordens-servico";
import { pode, SemPermissao } from "@/servicos/permissoes";
import { anoDoVeiculo, obterVeiculo, placaFormatada, ROTULO_TIPO_VEICULO } from "@/servicos/veiculos";
import { acaoEncerrarLotacao, acaoLotarVeiculo } from "../acoes";
import { EtiquetaVeiculo } from "../EtiquetaVeiculo";
import { FormVeiculo } from "../FormVeiculo";

export const metadata: Metadata = { title: "Veículo" };

export default async function FichaVeiculo({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "veiculo.ver")) return <SemAcesso modulo="os veículos" />;
  let v: Awaited<ReturnType<typeof obterVeiculo>>;
  try { v = await obterVeiculo(ator, id); } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) notFound();
    throw e;
  }
  const gerencia = pode(ator, "veiculo.gerenciar");
  const [imoveis, ordens] = await Promise.all([
    gerencia ? listarImoveis(ator, { situacao: "ativo" }) : Promise.resolve([]),
    pode(ator, "os.ver") ? listarOrdensServico(ator, { veiculo: id }) : Promise.resolve(null),
  ]);
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const baixado = v.situacao === "baixado";

  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo"><Link href="/veiculos">Veículos</Link><span>/</span><span>{ROTULO_TIPO_VEICULO[v.tipo]}</span></div>
          <h1 className="titulo num">{placaFormatada(v.placa)}</h1>
          <p className="subtitulo">{[v.marca, v.modelo].filter(Boolean).join(" ")} · {anoDoVeiculo(v.anoFabricacao, v.anoModelo)} · <EtiquetaVeiculo situacao={v.situacao} /></p>
        </div>
        {ordens && pode(ator, "os.gerenciar") && !baixado && (
          <div className="barra-acoes"><Link href={`/ordens-servico/nova?veiculo=${v.id}${v.imovelId ? `&imovel=${v.imovelId}` : ""}`} className="botao botao-neutro"><Wrench /> Nova OS do veículo</Link></div>
        )}
      </div>

      <section className="cartao" style={{ marginBottom: 16 }}>
        <div className="cartao-cabecalho"><h2 className="cartao-titulo"><Landmark aria-hidden="true" /> Lotação</h2></div>
        <p style={{ margin: "6px 0 0" }}>
          {v.imovelId ? <>Em <Link href={`/imoveis/${v.imovelId}?aba=veiculos`} className="forte">{v.imovelNome}</Link> desde <span className="num">{dataCurta(v.lotadoDesde)}</span>{v.responsavel && <> · responsável {v.responsavel}</>}</>
            : <span className="fraco">Sem lotação.</span>}
        </p>
        {gerencia && !baixado && (
          <div style={{ display: "grid", gap: 12, marginTop: 14 }}>
            <FormAcao acao={acaoLotarVeiculo.bind(null, v.id)} className="grade-form" mostrarOk>
              <div className="campo c4">
                <label htmlFor="lotar-imovel">{v.imovelId ? "Transferir para" : "Lotar em"}</label>
                <select id="lotar-imovel" name="imovelId" className="entrada-texto" required defaultValue="">
                  <option value="" disabled>Escolha o imóvel</option>
                  {imoveis.filter((i) => i.id !== v.imovelId).map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
                </select>
              </div>
              <div className="campo c2"><label htmlFor="lotar-inicio">Desde</label><input id="lotar-inicio" name="inicio" type="date" className="entrada-texto" defaultValue={hoje} max={hoje} /></div>
              <div className="campo c3"><label htmlFor="lotar-resp">Responsável</label><input id="lotar-resp" name="responsavel" className="entrada-texto" maxLength={120} /></div>
              <div className="campo c3"><label htmlFor="lotar-motivo">Motivo</label><input id="lotar-motivo" name="motivo" className="entrada-texto" maxLength={300} /></div>
              <div className="c12"><BotaoEnviar enviando="Salvando…" className="botao botao-neutro"><ArrowRightLeft /> {v.imovelId ? "Transferir" : "Lotar"}</BotaoEnviar></div>
            </FormAcao>
            {v.imovelId && (
              <FormAcao acao={acaoEncerrarLotacao.bind(null, v.id)} className="form-linha" confirmar={`Encerrar a lotação em ${v.imovelNome}?`}>
                <label htmlFor="fim" className="fraco">Encerrar a lotação em</label>
                <input id="fim" name="fim" type="date" className="entrada-texto" defaultValue={hoje} max={hoje} style={{ maxWidth: 170 }} />
                <BotaoEnviar enviando="Salvando…" className="botao botao-texto">Encerrar lotação</BotaoEnviar>
              </FormAcao>
            )}
          </div>
        )}
        {v.lotacoes.length > 0 && (
          <div className="tabela-caixa" style={{ marginTop: 14 }}>
            <table className="tabela">
              <thead><tr><th>Imóvel</th><th>Período</th><th className="lp-opcional">Responsável</th><th className="lp-opcional">Motivo</th></tr></thead>
              <tbody>
                {v.lotacoes.map((l) => (
                  <tr key={l.id}>
                    <td><Link href={`/imoveis/${l.imovelId}`}>{l.imovelNome}</Link></td>
                    <td className="num">{dataCurta(l.inicio)} a {l.fim ? dataCurta(l.fim) : "hoje"}</td>
                    <td className="lp-opcional">{l.responsavel ?? "—"}</td>
                    <td className="lp-opcional">{l.motivo ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {ordens && (
        <section className="cartao" style={{ marginBottom: 16 }}>
          <div className="cartao-cabecalho"><h2 className="cartao-titulo"><Wrench aria-hidden="true" /> Ordens de serviço</h2></div>
          {ordens.length === 0 ? <p className="cartao-sub">Nenhuma ordem de serviço deste veículo.</p> : (
            <ul className="lista-simples">
              {ordens.map((o) => (
                <li key={o.id}><Link href={`/ordens-servico/${o.id}`}><span className="num forte">{rotuloOS(o)}</span> {o.titulo}</Link> <span className="fraco">· {ROTULO_SITUACAO_OS[o.situacao]}</span></li>
              ))}
            </ul>
          )}
        </section>
      )}

      {gerencia ? (
        <FormVeiculo id={v.id} voltar="/veiculos" iniciais={{
          placa: placaFormatada(v.placa), tipo: v.tipo, marca: v.marca ?? "", modelo: v.modelo, anoFabricacao: v.anoFabricacao ? String(v.anoFabricacao) : "",
          anoModelo: v.anoModelo ? String(v.anoModelo) : "", renavam: v.renavam ?? "", patrimonio: v.patrimonio ?? "", situacao: v.situacao, observacao: v.observacao ?? "",
        }} />
      ) : (
        <section className="cartao">
          <h2 className="cartao-titulo">Cadastro</h2>
          <dl className="dados">
            <dt>Renavam</dt><dd className="num">{v.renavam ?? "—"}</dd>
            <dt>Patrimônio</dt><dd className="num">{v.patrimonio ?? "—"}</dd>
            <dt>Observação</dt><dd>{v.observacao ?? "—"}</dd>
          </dl>
        </section>
      )}
      {gerencia && !v.imovelId && !baixado && imoveis.length === 0 && (
        <p className="dica"><Plus aria-hidden="true" style={{ width: 14, height: 14 }} /> Cadastre um imóvel para lotar o veículo.</p>
      )}
    </>
  );
}
