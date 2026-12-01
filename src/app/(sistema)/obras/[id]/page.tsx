import type { Metadata } from "next";
import { Check, Circle, Info } from "lucide-react";
import Link from "@/componentes/Ligacao";
import { dataCurta, numero } from "@/lib/formato";
import { cicloDaObra, listarVinculos } from "@/servicos/obras";
import { pode, podeAbrir } from "@/servicos/permissoes";
import { proximasSituacoes, ROTULO_PAPEL, ROTULO_PERFIL, ROTULO_SITUACAO } from "@/servicos/rotulos";
import { listarUsuarios } from "@/servicos/usuarios";
import { CabecalhoObra } from "./CabecalhoObra";
import { CicloObra } from "./CicloObra";
import { PainelFicha, type PendenciaFicha } from "@/componentes/PainelFicha";
import { tarefasDaObra, ultimasMovimentacoes } from "@/servicos/tarefas-obra";
import { rotuloOrcamento } from "@/servicos/orcamentos";
import { carregarObra } from "./carregar";
import { encerramentoDaObra } from "@/servicos/encerramento";
import { BotaoArquivarObra, BotaoEncerrarVinculo, FormVinculo, PainelSituacao } from "./Paineis";

export const metadata: Metadata = { title: "Obra" };

export default async function FichaObra({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { ator, obra } = await carregarObra(id);
  const podeVincular = pode(ator, "obra.vincular");
  const [vinculos, usuarios, ciclo, quadro, historico, encerramento] = await Promise.all([
    listarVinculos(ator, id),
    podeVincular ? listarUsuarios(ator, { somenteAtivos: true }) : Promise.resolve([]),
    cicloDaObra(ator, id),
    tarefasDaObra(ator, id),
    ultimasMovimentacoes(ator, id, [], 3),
    encerramentoDaObra(ator, id).catch((e) => { console.error("Encerramento da obra", e); return null; }),
  ]);
  const proximas = proximasSituacoes(obra.situacao, obra.formaExecucao);
  const podeMudar = pode(ator, "obra.mudar_situacao");
  const temFiscal = vinculos.some((v) => v.papel === "fiscal");
  // Checklist de início: as mesmas conferências que o banco faz ao registrar "Em execução".
  const checklist: { texto: string; ok: boolean; href?: string }[] = [];
  if (proximas.includes("em_execucao")) {
    const k = ciclo.contrato;
    checklist.push({ texto: "Orçamento aprovado", ok: !!ciclo.orcamentos.aprovado, href: ciclo.orcamentos.rascunho ? `/orcamentos/${ciclo.orcamentos.rascunho.id}` : `/orcamentos/novo?obra=${id}` });
    if (obra.formaExecucao === "contratada") {
      checklist.push({ texto: "Contrato assinado", ok: k?.situacao === "vigente", href: k ? `/contratos/${k.id}` : ciclo.orcamentos.aprovado ? `/contratos/novo?orcamento=${ciclo.orcamentos.aprovado.id}` : undefined });
      checklist.push({ texto: "Linha de base do cronograma", ok: !!ciclo.cronograma?.linhaBase, href: k ? `/obras/${id}/cronograma` : undefined });
    }
    checklist.push({ texto: "Ordem de serviço com data", ok: !!obra.ordemServicoNumero && !!obra.ordemServicoData, href: `/obras/${id}/editar` });
    checklist.push({ texto: "ART ou RRT", ok: !!obra.artNumero, href: `/obras/${id}/editar` });
    checklist.push({ texto: "Fiscal vinculado", ok: temFiscal, href: "#equipe-da-obra" });
    for (const c of checklist) if (c.href && !podeAbrir(ator, c.href)) c.href = undefined;
  }
  // Pendências de todas as abas, as atrasadas primeiro, com quem resolve.
  const QUEM: Record<string, string> = {
    resumo: "engenharia ou administrativo", orcamento: "engenharia", contrato: "gestão de contratos", cronograma: "engenharia",
    medicoes: "fiscal", diario: "campo e fiscal", qualidade: "fiscal", seguranca: "segurança do trabalho", suprimentos: "compras",
    equipes: "engenharia", documentos: "responsável pelos documentos",
  };
  const pendencias: PendenciaFicha[] = Object.entries(obra.pendencias ?? {})
    .flatMap(([aba, lista]) => (lista ?? []).map((p) => ({ texto: p.texto, quem: QUEM[aba], href: p.href, acao: p.acao, grave: p.grave })))
    // O que já é tarefa de alguém (medição aberta, visto do diário) aparece em "Minha próxima ação" ou "Em andamento".
    .filter((p) => !quadro.todas.some((t) => t.href.split("#")[0] === p.href.split("#")[0]))
    .sort((x, y) => Number(!!y.grave) - Number(!!x.grave)).slice(0, 6);
  const fiscal = vinculos.find((v) => v.papel === "fiscal"), gestor = vinculos.find((v) => v.papel === "gestor_contrato");
  const orcRef = ciclo.orcamentos.aprovado ?? ciclo.orcamentos.rascunho;
  const d = (rotulo: string, valor: React.ReactNode) => (<div><dt>{rotulo}</dt><dd>{valor || "—"}</dd></div>);

  return (
    <>
      <CabecalhoObra obra={obra} aba="resumo" podeEditar={pode(ator, "obra.editar")} />
      <PainelFicha
        quadro={quadro}
        historico={historico}
        pendencias={pendencias}
        identificacao={[
          { rotulo: "Obra", valor: <span className="num">{obra.codigo}</span> },
          { rotulo: "Situação", valor: ROTULO_SITUACAO[obra.situacao] },
          { rotulo: "Orçamento de referência", valor: orcRef ? `${rotuloOrcamento(orcRef)} · ${ciclo.orcamentos.aprovado ? "aprovado" : "em elaboração"}` : null },
          { rotulo: ciclo.contratos.length > 1 ? `Contratos (${ciclo.contratos.length} lotes)` : "Contrato", valor: ciclo.contratos.length > 1
            ? <Link href={`/obras/${id}/contrato`}>{ciclo.contratos.map((x) => x.numero).join(", ")}</Link>
            : ciclo.contrato ? `${ciclo.contrato.numero}${ciclo.contrato.empresa ? ` · ${ciclo.contrato.empresa}` : ""}` : null },
          { rotulo: "Fiscal", valor: fiscal?.nome },
          { rotulo: "Gestor do contrato", valor: gestor?.nome },
        ]}
      />
      <CicloObra obraId={id} c={ciclo} quem={ator} />
      <div className="grade duas-colunas" style={{ gridTemplateColumns: "minmax(0, 1.6fr) minmax(0, 1fr)", alignItems: "start" }}>
        <div className="grade">
          <section className="cartao surgir" style={{ "--i": 0 } as React.CSSProperties}>
            <h2 className="cartao-titulo" style={{ marginBottom: 16 }}>Dados da obra</h2>
            <dl className="dados">
              {d("Endereço", obra.endereco)}
              {d("Área", obra.areaM2 != null ? `${numero(obra.areaM2)} m²` : null)}
              {d("Extensão", obra.extensaoM != null ? `${numero(obra.extensaoM)} m` : null)}
              {d("Coordenadas", obra.latitude != null ? `${numero(obra.latitude, 6)}, ${numero(obra.longitude, 6)}` : null)}
              {d("Início previsto", obra.dataInicioPrevista && dataCurta(obra.dataInicioPrevista))}
              {d("Término previsto", obra.dataFimPrevista && dataCurta(obra.dataFimPrevista))}
            </dl>
          </section>
          <section className="cartao surgir" style={{ "--i": 1 } as React.CSSProperties}>
            <h2 className="cartao-titulo" style={{ marginBottom: 16 }}>Processo e documentos de início</h2>
            <dl className="dados">
              {d("Processo administrativo", obra.processoAdministrativo)}
              {d("Licitação", obra.licitacao)}
              {d("Fonte de recurso", obra.fonteRecurso)}
              {d("Convênio", obra.convenio)}
              {d("ART ou RRT", obra.artNumero)}
              {d("Ordem de serviço", obra.ordemServicoNumero && `${obra.ordemServicoNumero} · ${dataCurta(obra.ordemServicoData)}`)}
            </dl>
          </section>
          <section className="cartao surgir" id="equipe-da-obra" style={{ "--i": 2 } as React.CSSProperties}>
            <h2 className="cartao-titulo">Equipe da obra</h2>
            <p className="cartao-sub" style={{ marginBottom: 8 }}>Quem responde pela obra. O fiscal vinculado aqui assina vistos do diário e atesta medições.</p>
            {vinculos.length === 0 ? (
              <p className="cartao-sub">Ninguém vinculado ainda.</p>
            ) : (
              <div style={{ display: "grid", gap: 8 }}>
                {vinculos.map((v) => (
                  <div key={v.id} className="vinculo-linha">
                    <span className="vinculo-nome"><b>{v.nome}</b><span className="cartao-sub">desde {dataCurta(v.inicio)}</span></span>
                    <span className="etiqueta et-azul">{ROTULO_PAPEL[v.papel]}</span>
                    {podeVincular ? <BotaoEncerrarVinculo obraId={id} vinculoId={v.id} nome={v.nome} /> : <span />}
                  </div>
                ))}
              </div>
            )}
            {podeVincular && (
              <FormVinculo obraId={id} usuarios={usuarios.map((u) => ({ id: u.id, nome: u.nome, perfil: ROTULO_PERFIL[u.perfil] }))} />
            )}
          </section>
        </div>

        <section className="cartao surgir" id="situacao" style={{ "--i": 3 } as React.CSSProperties}>
          <h2 className="cartao-titulo">Situação</h2>
          <p className="cartao-sub" style={{ marginBottom: 14 }}>
            Hoje: <b style={{ color: "var(--texto)" }}>{ROTULO_SITUACAO[obra.situacao]}</b>.
          </p>
          {checklist.length > 0 && (
            <>
              <h3 className="cartao-titulo" style={{ fontSize: 14, marginBottom: 8 }}>Para iniciar a execução</h3>
              <ul className="checklist">
                {checklist.map((c) => (
                  <li key={c.texto} className={c.ok ? "ok" : "falta"}>
                    {c.ok ? <Check aria-label="Feito" /> : <Circle aria-label="Falta" />}
                    {c.ok || !c.href ? <span>{c.texto}</span> : <Link href={c.href}>{c.texto}</Link>}
                  </li>
                ))}
              </ul>
            </>
          )}
          {encerramento?.mostrar && (
            <>
              <h3 className="cartao-titulo" id="encerramento" style={{ fontSize: 14, marginBottom: 4 }}>Conclusão, recebimento e encerramento</h3>
              <p className="cartao-sub" style={{ marginBottom: 8 }}>{encerramento.feitos} de {encerramento.passos.length} concluídos.</p>
              <ul className="checklist checklist-detalhada">
                {encerramento.passos.map((c) => (
                  <li key={c.chave} className={c.ok ? "ok" : "falta"}>
                    {c.ok ? <Check aria-label="Feito" /> : <Circle aria-label="Falta" />}
                    <span>
                      {c.href ? <Link href={c.href}>{c.texto}</Link> : c.texto}
                      <small>{[c.detalhe, c.ok ? null : c.quem].filter(Boolean).join(" · ")}</small>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {proximas.length === 0 ? (
            <p className="cartao-sub">Situação final.</p>
          ) : podeMudar ? (
            <PainelSituacao obraId={id} proximas={proximas}
              sugerida={encerramento?.passos.find((p) => p.chave === "medido")?.ok && encerramento.passos.find((p) => p.chave === "andamento")?.ok ? "concluida" : undefined} />
          ) : (
            <div className="aviso aviso-info">
              <Info />
              <span>Próximas situações possíveis: {proximas.map((s) => ROTULO_SITUACAO[s]).join(", ")}. Quem registra a mudança: direção, engenheiro responsável ou gestor de contrato.</span>
            </div>
          )}
          {pode(ator, "obra.ver_todas") && <div style={{ marginTop: 14 }}><BotaoArquivarObra obraId={id} /></div>}
        </section>
      </div>
    </>
  );
}
