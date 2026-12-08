import type { Metadata } from "next";
import { ArrowRight } from "lucide-react";
import Link from "@/componentes/Ligacao";
import { dataCurta, dataHora, moeda } from "@/lib/formato";
import { exigirFornecedor } from "@/lib/sessao";
import { ReunioesMarcadas } from "@/componentes/fornecedor/ReunioesMarcadas";
import { reunioesDoFornecedor } from "@/servicos/reuniao-selecao";
import { ROTULO_ESTADO_SELECAO, selecoesDoFornecedor, type EstadoDaSelecao } from "@/servicos/portal-selecao";

export const metadata: Metadata = { title: "Seleções de obra · Fornecedor" };

const COR: Record<EstadoDaSelecao, string> = { aberta: "et-laranja", enviada: "et-azul", encerrada: "et-neutra", vencedora: "et-verde", nao_vencedora: "et-neutra", cancelada: "et-neutra" };

export default async function Selecoes() {
  const f = await exigirFornecedor();
  const [lista, reunioes] = await Promise.all([selecoesDoFornecedor(f), reunioesDoFornecedor(f)]);
  return (
    <div className="grade">
      <div>
        <div className="sobretitulo">Área do fornecedor</div>
        <h1 className="titulo">Seleções de obra</h1>
      </div>
      <ReunioesMarcadas reunioes={reunioes} titulo="Reuniões com o órgão" />
      {lista.length === 0 ? (
        <div className="cartao vazio"><b>Nenhum convite para seleção</b>Quando um órgão convidar a sua empresa para executar uma obra, o convite aparece aqui.</div>
      ) : (
        <div className="forn-cotacoes">
          {lista.map((s) => (
            <Link key={s.conviteId} href={`/fornecedor/selecoes/${s.conviteId}`} className="cartao forn-selecao surgir">
              <span className={`etiqueta ${COR[s.estado]}`}>{ROTULO_ESTADO_SELECAO[s.estado]}</span>
              <b>{s.objeto}</b>
              <span className="fraco">{s.orgao} · {s.obra}</span>
              <span className="num">
                {s.estado === "aberta" ? (s.prazo ? `Enviar até ${dataCurta(s.prazo)}` : "Sem data limite informada")
                  : s.enviadaEm ? `Proposta de ${moeda(s.valor)} enviada em ${dataHora(s.enviadaEm)}` : s.prazo ? `Prazo até ${dataCurta(s.prazo)}` : ""}
              </span>
              <span className="botao botao-texto" style={{ justifySelf: "start", paddingLeft: 0 }}>{s.estado === "aberta" ? "Montar proposta" : "Abrir"} <ArrowRight /></span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
