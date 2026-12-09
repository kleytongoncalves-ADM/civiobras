import Link from "@/componentes/Ligacao";
import { CircleCheck, CircleDot, Lock } from "lucide-react";
import { dataCurta, moeda } from "@/lib/formato";
import { podeAbrir, type Quem } from "@/servicos/permissoes";
import type { CicloDaObra } from "@/servicos/obras";
import { rotuloOrcamento } from "@/servicos/orcamentos";

type Estado = "feito" | "andamento" | "livre" | "bloqueado" | "opcional";
type Parte = { nome: string; estado: Estado; linha: string; acao?: { rotulo: string; href: string } };

const ROTULO_ESTADO: Record<Estado, string> = { feito: "Concluído", andamento: "Em andamento", livre: "Pode começar", bloqueado: "Aguardando", opcional: "Opcional" };

/**
 * Ciclo da obra: orçamento, cotação (opcional), contrato, cronograma, medições e pagamentos. Cada parte mostra de onde veio
 * (número do orçamento, do contrato, da medição) e o próximo passo; o que ainda não pode ser feito diz o
 * motivo e leva ao que resolve.
 */
export function CicloObra({ obraId, c, quem }: { obraId: string; c: CicloDaObra; quem: Quem }) {
  const o = c.orcamentos, k = c.contrato, m = c.medicoes;
  const vigente = k?.situacao === "vigente" || k?.situacao === "encerrado";
  const ct = c.cotacoes;
  const orcCotar = o.rascunho ?? o.aprovado;
  // Obra que já tem contrato (cadastrado direto ou de obra em andamento) segue sem orçamento no sistema.
  const temContrato = c.contratos.length > 0 || !!k;
  const cotacao: Parte = ct.abertas && k
    ? { nome: "Cotação", estado: "feito", linha: `Pesquisa encerrada · ${ct.respostas} de ${ct.convidados} fornecedores responderam`, acao: { rotulo: "Abrir", href: `/cotacoes/${ct.principal!.id}` } }
    : ct.abertas
    ? { nome: "Cotação", estado: "andamento", linha: `${ct.respostas} de ${ct.convidados} fornecedores responderam${ct.prazo ? ` · prazo ${dataCurta(ct.prazo.slice(0, 10))}` : ""}`, acao: { rotulo: "Acompanhar", href: `/cotacoes/${ct.principal!.id}` } }
    : ct.apuradas
      ? { nome: "Cotação", estado: "feito", linha: `${ct.apuradas === 1 ? "Cotação apurada" : `${ct.apuradas} cotações apuradas`}${ct.economia && Number(ct.economia) > 0 ? ` · economia de ${moeda(ct.economia)}` : ""}`, acao: { rotulo: "Abrir", href: `/cotacoes/${ct.principal!.id}` } }
      : orcCotar && o.itens > 0
        ? { nome: "Cotação", estado: "livre", linha: "Opcional: pedir preço dos materiais a fornecedores", acao: { rotulo: "Pedir cotação", href: `/orcamentos/${orcCotar.id}/cotacoes/nova` } }
        : { nome: "Cotação", estado: temContrato ? "opcional" : "bloqueado", linha: temContrato ? "Pode ser feita fora e registrada depois" : "Opcional, depois que o orçamento tiver serviços" };
  const partes: Parte[] = [
    o.aprovado
      ? { nome: "Orçamento", estado: "feito", linha: `Orçamento ${rotuloOrcamento(o.aprovado)} aprovado`, acao: { rotulo: "Abrir", href: `/orcamentos/${o.aprovado.id}` } }
      : o.rascunho
        ? { nome: "Orçamento", estado: "andamento", linha: `Orçamento ${rotuloOrcamento(o.rascunho)} em elaboração · ${o.itens} ${o.itens === 1 ? "serviço" : "serviços"}`, acao: { rotulo: "Continuar", href: o.itens ? `/orcamentos/${o.rascunho.id}` : `/orcamentos/${o.rascunho.id}/montar` } }
        : temContrato
          ? { nome: "Orçamento", estado: "opcional", linha: "A obra segue pelo contrato; o orçamento pode ser registrado quando quiser", acao: { rotulo: "Criar orçamento", href: `/orcamentos/novo?obra=${obraId}` } }
          : { nome: "Orçamento", estado: "livre", linha: "Nenhum orçamento ainda", acao: { rotulo: "Criar orçamento", href: `/orcamentos/novo?obra=${obraId}` } },
    cotacao,
    c.contratos.length > 1
      ? { nome: "Contratos", estado: c.contratos.every((x) => x.situacao === "vigente" || x.situacao === "encerrado") ? "feito" : "andamento",
          linha: `${c.contratos.length} contratos (${c.contratos.map((x) => x.numero).join(", ")}) · ${moeda(c.contratos.reduce((t, x) => t + Number(x.valor), 0))}`, acao: { rotulo: "Ver todos", href: `/obras/${obraId}/contrato` } }
      : k
      ? { nome: "Contrato", estado: vigente ? "feito" : "andamento", linha: `Contrato ${k.numero}${k.empresa ? ` · ${k.empresa}` : ""} · ${moeda(k.valor)}`, acao: { rotulo: vigente ? "Abrir" : "Concluir", href: `/contratos/${k.id}` } }
      : o.aprovado
        ? { nome: "Contrato", estado: "livre", linha: `Sai do orçamento ${rotuloOrcamento(o.aprovado)}, sem redigitar`, acao: { rotulo: "Criar contrato", href: `/contratos/novo?orcamento=${o.aprovado.id}` } }
        : { nome: "Contrato", estado: "livre", linha: "Cadastre o contrato já assinado ou gere um a partir do orçamento aprovado", acao: { rotulo: "Cadastrar contrato", href: `/contratos/novo?forma=existente&obra=${obraId}` } },
    !k || !k.assinado
      ? { nome: "Cronograma", estado: "bloqueado", linha: "A linha de base é guardada na assinatura do contrato", acao: k ? { rotulo: "Abrir contrato", href: `/contratos/${k.id}` } : undefined }
      : c.cronograma?.linhaBase
        ? { nome: "Cronograma", estado: "feito", linha: `Linha de base, versão ${c.cronograma.versao}`, acao: { rotulo: "Abrir", href: `/obras/${obraId}/cronograma` } }
        : { nome: "Cronograma", estado: "andamento", linha: "Contrato assinado, cronograma em elaboração", acao: { rotulo: "Abrir", href: `/obras/${obraId}/cronograma` } },
    !vigente
      ? { nome: "Medições", estado: "bloqueado", linha: "Precisa de contrato vigente" }
      : m.total === 0
        ? { nome: "Medições", estado: "livre", linha: c.contratos.length > 1 ? `Dos ${c.contratos.length} contratos da obra` : `Do contrato ${k!.numero}`, acao: { rotulo: "Registrar serviços executados", href: `/obras/${obraId}/medicoes#nova-medicao` } }
        : { nome: "Medições", estado: "andamento", linha: `${m.aprovadas} de ${m.total} aprovadas · ${moeda(m.medido)} medidos`, acao: m.ultima && (m.ultima.situacao === "rascunho" || m.ultima.situacao === "atestada") ? { rotulo: `Continuar medição ${String(m.ultima.numero).padStart(2, "0")}`, href: `/medicoes/${m.ultima.id}` } : { rotulo: "Registrar serviços executados", href: `/obras/${obraId}/medicoes#nova-medicao` } },
    !vigente && m.aprovadas === 0
      ? { nome: "Pagamentos", estado: "bloqueado", linha: "Precisa de contrato vigente" }
      : m.aprovadas === 0 && !c.pagamentos.total
      ? { nome: "Pagamentos", estado: "livre", linha: "Registre pagamentos feitos fora do sistema, com ou sem medição", acao: { rotulo: "Registrar pagamento", href: k ? `/pagamentos/registrar?contrato=${k.id}` : "/pagamentos/registrar" } }
      : { nome: "Pagamentos", estado: c.pagamentos.total ? "andamento" : "livre", linha: c.pagamentos.total ? `${moeda(c.pagamentos.pago)} pagos em ${c.pagamentos.total} ${c.pagamentos.total === 1 ? "pagamento" : "pagamentos"}` : "Medição aprovada aguardando pagamento", acao: { rotulo: "Abrir", href: `/obras/${obraId}/pagamentos` } },
  ];
  // A cotação é opcional: só vira o próximo passo quando está aberta e a obra ainda não tem contrato.
  // Atalho só aparece para quem consegue abrir o destino.
  for (const p of partes) if (p.acao && !podeAbrir(quem, p.acao.href)) p.acao = undefined;
  return (
    <section className="cartao ciclo-obra surgir" aria-label="Ciclo da obra">
      <div className="ciclo-cabecalho">
        <h2 className="cartao-titulo">Ciclo da obra</h2>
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
