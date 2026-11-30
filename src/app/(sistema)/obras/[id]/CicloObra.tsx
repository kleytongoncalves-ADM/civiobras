import Link from "next/link";
import { ArrowRight, CircleCheck, CircleDot, Lock } from "lucide-react";
import { moeda } from "@/lib/formato";
import type { CicloDaObra } from "@/servicos/obras";
import { rotuloOrcamento } from "@/servicos/orcamentos";

type Estado = "feito" | "andamento" | "livre" | "bloqueado";
type Parte = { nome: string; estado: Estado; linha: string; acao?: { rotulo: string; href: string } };

const ROTULO_ESTADO: Record<Estado, string> = { feito: "Concluído", andamento: "Em andamento", livre: "Pode começar", bloqueado: "Aguardando" };

/**
 * Ciclo da obra: orçamento, contrato, cronograma, medições e pagamentos. Cada parte mostra de onde veio
 * (número do orçamento, do contrato, da medição) e o próximo passo; o que ainda não pode ser feito diz o
 * motivo e leva ao que resolve.
 */
export function CicloObra({ obraId, c }: { obraId: string; c: CicloDaObra }) {
  const o = c.orcamentos, k = c.contrato, m = c.medicoes;
  const vigente = k?.situacao === "vigente" || k?.situacao === "encerrado";
  const partes: Parte[] = [
    o.aprovado
      ? { nome: "Orçamento", estado: "feito", linha: `Orçamento ${rotuloOrcamento(o.aprovado)} aprovado`, acao: { rotulo: "Abrir", href: `/orcamentos/${o.aprovado.id}` } }
      : o.rascunho
        ? { nome: "Orçamento", estado: "andamento", linha: `Orçamento ${rotuloOrcamento(o.rascunho)} em elaboração · ${o.itens} ${o.itens === 1 ? "serviço" : "serviços"}`, acao: { rotulo: "Continuar", href: o.itens ? `/orcamentos/${o.rascunho.id}` : `/orcamentos/${o.rascunho.id}/montar` } }
        : { nome: "Orçamento", estado: "livre", linha: "Nenhum orçamento ainda", acao: { rotulo: "Criar orçamento", href: `/orcamentos/novo?obra=${obraId}` } },
    k
      ? { nome: "Contrato", estado: vigente ? "feito" : "andamento", linha: `Contrato ${k.numero}${k.empresa ? ` · ${k.empresa}` : ""} · ${moeda(k.valor)}`, acao: { rotulo: vigente ? "Abrir" : "Concluir", href: `/contratos/${k.id}` } }
      : o.aprovado
        ? { nome: "Contrato", estado: "livre", linha: `Sai do orçamento ${rotuloOrcamento(o.aprovado)}, sem redigitar`, acao: { rotulo: "Criar contrato", href: `/contratos/novo?orcamento=${o.aprovado.id}` } }
        : { nome: "Contrato", estado: "bloqueado", linha: "Falta aprovar um orçamento desta obra", acao: o.rascunho ? { rotulo: "Abrir orçamento", href: `/orcamentos/${o.rascunho.id}` } : undefined },
    !k || !k.assinado
      ? { nome: "Cronograma", estado: "bloqueado", linha: "A linha de base é guardada na assinatura do contrato", acao: k ? { rotulo: "Abrir contrato", href: `/contratos/${k.id}` } : undefined }
      : c.cronograma?.linhaBase
        ? { nome: "Cronograma", estado: "feito", linha: `Linha de base, versão ${c.cronograma.versao}`, acao: { rotulo: "Abrir", href: `/obras/${obraId}/cronograma` } }
        : { nome: "Cronograma", estado: "andamento", linha: "Contrato assinado, cronograma em elaboração", acao: { rotulo: "Abrir", href: `/obras/${obraId}/cronograma` } },
    !vigente
      ? { nome: "Medições", estado: "bloqueado", linha: "Precisa de contrato vigente" }
      : m.total === 0
        ? { nome: "Medições", estado: "livre", linha: `Do contrato ${k!.numero}`, acao: { rotulo: "Lançar medição", href: `/obras/${obraId}/medicoes` } }
        : { nome: "Medições", estado: "andamento", linha: `${m.aprovadas} de ${m.total} aprovadas · ${moeda(m.medido)} medidos`, acao: { rotulo: m.ultima ? `Medição ${m.ultima.numero}` : "Abrir", href: m.ultima ? `/medicoes/${m.ultima.id}` : `/obras/${obraId}/medicoes` } },
    m.aprovadas === 0
      ? { nome: "Pagamentos", estado: "bloqueado", linha: "Depois de uma medição aprovada" }
      : { nome: "Pagamentos", estado: c.pagamentos.total ? "andamento" : "livre", linha: c.pagamentos.total ? `${moeda(c.pagamentos.pago)} pagos em ${c.pagamentos.total} ${c.pagamentos.total === 1 ? "pagamento" : "pagamentos"}` : "Medição aprovada aguardando pagamento", acao: { rotulo: "Abrir", href: "/pagamentos" } },
  ];
  const proxima = partes.find((p) => p.estado === "andamento" || p.estado === "livre");
  return (
    <section className="cartao ciclo-obra surgir" aria-label="Ciclo da obra">
      <div className="ciclo-cabecalho">
        <h2 className="cartao-titulo">Ciclo da obra</h2>
        {proxima?.acao && <Link href={proxima.acao.href} className="botao botao-primario botao-pequeno">Próximo: {proxima.acao.rotulo} <ArrowRight /></Link>}
      </div>
      <ol className="ciclo-partes">
        {partes.map((p) => (
          <li key={p.nome} className={`ciclo-${p.estado}`}>
            <span className="ciclo-icone" aria-hidden="true">{p.estado === "feito" ? <CircleCheck /> : p.estado === "bloqueado" ? <Lock /> : <CircleDot />}</span>
            <div className="ciclo-texto">
              <b>{p.nome}</b>
              <small className="ciclo-estado">{ROTULO_ESTADO[p.estado]}</small>
              <span>{p.linha}</span>
              {p.acao && <Link href={p.acao.href} className="botao-texto">{p.acao.rotulo}</Link>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
