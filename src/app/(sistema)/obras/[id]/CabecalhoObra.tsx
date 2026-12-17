import Link from "@/componentes/Ligacao";
import { ArrowRight, CircleAlert, CircleCheck, Pencil } from "lucide-react";
import { AbasRolagem } from "@/componentes/AbasRolagem";
import { perfilDaEmpresa } from "@/servicos/empresa";
import { EtiquetaSituacao } from "@/componentes/Situacao";
import { FaixaSaldoAberto } from "@/componentes/SaldoAberto";
import type { SaldoAbertoDaObra } from "@/servicos/saldo-obra-concluida";
import type { Obra } from "@/servicos/obras";
import { ROTULO_FASE, type Fase } from "@/servicos/panorama-obras";
import { contarPorAba, type AbaObra, type PendenciasDaObra } from "@/servicos/pendencias-obra";
import { ROTULO_FORMA, ROTULO_INTERVENCAO, ROTULO_TIPO } from "@/servicos/rotulos";
import { pode, type Acao } from "@/servicos/permissoes";
import { comoAtor, usuarioAtual } from "@/lib/sessao";

type Aba = AbaObra | "linha" | "pagamentos";

/** Nove seções. Acompanhamento reúne o dia a dia da obra (diário, qualidade, segurança, suprimentos e equipes) em sub-abas. */
const ABAS: { aba: Aba; rotulo: string; caminho: string }[] = [
  { aba: "resumo", rotulo: "Resumo", caminho: "" },
  { aba: "orcamento", rotulo: "Planejamento e orçamento", caminho: "/orcamento" },
  { aba: "contrato", rotulo: "Contratos", caminho: "/contrato" },
  { aba: "cronograma", rotulo: "Cronograma", caminho: "/cronograma" },
  { aba: "diario", rotulo: "Acompanhamento", caminho: "/diario" },
  { aba: "medicoes", rotulo: "Medições", caminho: "/medicoes" },
  { aba: "pagamentos", rotulo: "Pagamentos", caminho: "/pagamentos" },
  { aba: "documentos", rotulo: "Documentos", caminho: "/documentos" },
  { aba: "linha", rotulo: "Histórico", caminho: "/linha-do-tempo" },
];
const ACOMPANHAMENTO: { aba: Aba; rotulo: string; caminho: string }[] = [
  { aba: "diario", rotulo: "Diário", caminho: "/diario" },
  { aba: "qualidade", rotulo: "Qualidade", caminho: "/qualidade" },
  { aba: "seguranca", rotulo: "Segurança", caminho: "/seguranca" },
  { aba: "suprimentos", rotulo: "Suprimentos", caminho: "/suprimentos" },
  { aba: "equipes", rotulo: "Equipes", caminho: "/equipes" },
];
const DO_ACOMPANHAMENTO = new Set<Aba>(ACOMPANHAMENTO.map((x) => x.aba));

/** Abas que só aparecem para quem consegue abrir a página. */
const ACAO_DA_ABA: Partial<Record<Aba, Acao>> = {
  orcamento: "orcamento.ver", contrato: "contrato.ver", cronograma: "cronograma.ver", medicoes: "medicao.ver", pagamentos: "medicao.ver", diario: "diario.ver",
  qualidade: "qualidade.ver", seguranca: "seguranca.ver", suprimentos: "suprimentos.ver", equipes: "equipes.ver", documentos: "documentos.ver",
};

type ObraCab = Obra & { fase?: { chave: Fase; proximo: { rotulo: string; href: string } | null } | null; pendencias?: PendenciasDaObra; saldoAberto?: SaldoAbertoDaObra | null };

export async function CabecalhoObra({ obra, aba, podeEditar }: { obra: ObraCab; aba: Aba; podeEditar: boolean }) {
  const u = await usuarioAtual();
  const ator = u ? comoAtor(u) : null;
  const executora = ator ? (await perfilDaEmpresa(ator)).papel === "executora" : false;
  const permitida = (x: { aba: Aba }) => x.aba === aba || !ator || !ACAO_DA_ABA[x.aba] || pode(ator, ACAO_DA_ABA[x.aba]!);
  const sub = ACOMPANHAMENTO.filter(permitida);
  // A aba Acompanhamento abre na primeira sub-aba que a pessoa pode ver.
  const abas = ABAS.map((x) => (x.aba === "diario" && sub.length ? { ...x, caminho: sub[0].caminho } : x.aba === "pagamentos" && executora ? { ...x, rotulo: "Recebimentos" } : x))
    .filter((x) => (x.aba === "diario" ? sub.length > 0 : permitida(x)));
  const contagem = contarPorAba(obra.pendencias ?? {});
  const contar = (x: Aba) => {
    if (x === "linha" || x === "pagamentos") return undefined;
    if (x === "diario") {
      const l = sub.map((s) => contagem[s.aba as AbaObra]).filter(Boolean) as { n: number; grave: boolean }[];
      return l.length ? { n: l.reduce((t, c) => t + c.n, 0), grave: l.some((c) => c.grave) } : undefined;
    }
    return contagem[x as AbaObra];
  };
  const noAcompanhamento = DO_ACOMPANHAMENTO.has(aba);
  const daAba = aba === "linha" || aba === "pagamentos" ? [] : (obra.pendencias?.[aba] ?? []);
  const aqui = `/obras/${obra.id}${[...ABAS, ...ACOMPANHAMENTO].find((x) => x.aba === aba)?.caminho ?? ""}`;
  const proximo = obra.fase?.proximo && aba !== "resumo" && obra.fase.proximo.href.split(/[?#]/)[0] !== aqui ? obra.fase.proximo : null;
  return (
    <>
      <div className="cabecalho">
        <div style={{ minWidth: 0 }}>
          <div className="sobretitulo">
            <Link href="/obras">Obras</Link><span>/</span><span className="num">{obra.codigo}</span>
          </div>
          <h1 className="titulo">{obra.nome}</h1>
          <p className="subtitulo" style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
            {obra.fase && !["execucao", "concluida", "cancelada", "paralisada"].includes(obra.fase.chave) && <span className={`fase-etiqueta fase-${obra.fase.chave}`} title="Fase da obra no caminho orçamento, cotação, contrato e execução">{ROTULO_FASE[obra.fase.chave]}</span>}
            <EtiquetaSituacao situacao={obra.situacao} />
            <span>{[ROTULO_TIPO[obra.tipo], obra.intervencao && ROTULO_INTERVENCAO[obra.intervencao] !== ROTULO_TIPO[obra.tipo] ? ROTULO_INTERVENCAO[obra.intervencao] : null, ROTULO_FORMA[obra.formaExecucao], [obra.municipio, obra.uf].filter(Boolean).join(" / ")].filter(Boolean).join(" · ")}</span>
            {obra.imovelId && obra.imovelNome && <span>{ator && pode(ator, "imovel.ver") ? <Link href={`/imoveis/${obra.imovelId}`}>{obra.imovelNome}</Link> : obra.imovelNome}</span>}
          </p>
        </div>
        <div className="barra-acoes">
          {proximo && <Link href={proximo.href} className="botao botao-neutro">{proximo.rotulo} <ArrowRight /></Link>}
          {podeEditar && <Link href={`/obras/${obra.id}/editar`} className="botao botao-neutro"><Pencil /> Editar dados</Link>}
        </div>
      </div>
      {obra.saldoAberto && <FaixaSaldoAberto saldo={obra.saldoAberto} />}
      <AbasRolagem rotulo="Seções da obra">
        {abas.map((x) => {
          const n = contar(x.aba);
          const ativa = aba === x.aba || (x.aba === "diario" && noAcompanhamento);
          return (
            <Link key={x.aba} href={`/obras/${obra.id}${x.caminho}`} className={`aba ${ativa ? "aba-ativa" : ""}`}
              title={n && x.aba !== "diario" ? (obra.pendencias?.[x.aba as AbaObra] ?? []).map((p) => p.texto).join(" · ") : undefined}>
              {x.rotulo}{n && <span className={`aba-contador${n.grave ? " aba-contador-grave" : ""}`} aria-label={`${n.n} pendentes`}>{n.n}</span>}
            </Link>
          );
        })}
      </AbasRolagem>
      {noAcompanhamento && sub.length > 1 && (
        <nav className="chips sub-abas" aria-label="Acompanhamento da obra">
          {sub.map((x) => {
            const n = contagem[x.aba as AbaObra];
            return (
              <Link key={x.aba} href={`/obras/${obra.id}${x.caminho}`} className={`chip ${aba === x.aba ? "chip-ativo" : ""}`} aria-current={aba === x.aba ? "page" : undefined}>
                {x.rotulo}{n && <small className="num">{n.n}</small>}
              </Link>
            );
          })}
        </nav>
      )}
      {aba !== "linha" && aba !== "resumo" && aba !== "pagamentos" && obra.pendencias && <FaixaPendencias pendencias={daAba} />}
    </>
  );
}

/** "Para preencher": o que falta nesta aba, cada item com o atalho para resolver. Sem pendência, uma linha verde. */
function FaixaPendencias({ pendencias }: { pendencias: { texto: string; href: string; acao: string; grave: boolean }[] }) {
  if (!pendencias.length) return <p className="faixa-em-dia"><CircleCheck aria-hidden="true" /> Nenhuma pendência registrada nesta aba.</p>;
  return (
    <section className="faixa-preencher" aria-label="Pendências da aba">
      <h2><CircleAlert aria-hidden="true" /> Pendências desta aba</h2>
      <ul>
        {pendencias.map((p) => (
          <li key={p.texto} className={p.grave ? "grave" : undefined}>
            <span>{p.texto}</span>
            <Link href={p.href} className="botao botao-neutro botao-pequeno">{p.acao} <ArrowRight /></Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
