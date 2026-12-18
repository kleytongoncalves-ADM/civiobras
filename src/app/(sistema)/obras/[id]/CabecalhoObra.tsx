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

/** Os endereços originais continuam válidos nas cinco áreas da ficha. */
const ABAS: { aba: Aba; rotulo: string; caminho: string }[] = [
  { aba: "resumo", rotulo: "Resumo", caminho: "" },
  { aba: "orcamento", rotulo: "Orçamento", caminho: "/orcamento" },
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
const GRUPOS: { rotulo: string; abas: Aba[] }[] = [
  { rotulo: "Resumo", abas: ["resumo"] },
  { rotulo: "Planejamento", abas: ["orcamento", "cronograma"] },
  { rotulo: "Execução", abas: ACOMPANHAMENTO.map(x => x.aba) },
  { rotulo: "Contratos e pagamentos", abas: ["contrato", "medicoes", "pagamentos"] },
  { rotulo: "Documentos e histórico", abas: ["documentos", "linha"] },
];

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
  const contagem = contarPorAba(obra.pendencias ?? {});
  const opcoes = [...ACOMPANHAMENTO, ...ABAS].filter(permitida);
  const grupos = GRUPOS.map(g => {
    const itens = g.abas.flatMap(chave => {
      const opcao = opcoes.find(x => x.aba === chave);
      return opcao ? [opcao] : [];
    });
    const avisos = itens.map(x => contagem[x.aba as AbaObra]).filter(Boolean);
    return {
      rotulo: executora && g.abas.includes("pagamentos") ? "Contratos e recebimentos" : g.rotulo,
      itens, n: avisos.reduce((total, a) => total + (a?.n ?? 0), 0),
      grave: avisos.some(a => a?.grave),
    };
  }).filter(g => g.itens.length);
  const grupo = grupos.find(g => g.itens.some(x => x.aba === aba));
  const sub = grupo?.itens ?? [];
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
        {grupos.map(g => (
          <Link key={g.rotulo} href={`/obras/${obra.id}${g.itens.find(x => x.aba === aba)?.caminho ?? g.itens[0].caminho}`}
            className={grupo === g ? "aba aba-ativa" : "aba"} aria-current={grupo === g ? "page" : undefined}>
            {g.rotulo}{g.n > 0 && <span className={`aba-contador${g.grave ? " aba-contador-grave" : ""}`} aria-label={`${g.n} pendentes`}>{g.n}</span>}
          </Link>
        ))}
      </AbasRolagem>
      {sub.length > 1 && (
        <nav className="chips sub-abas" aria-label={grupo?.rotulo}>
          {sub.map((x) => {
            const n = contagem[x.aba as AbaObra];
            return (
              <Link key={x.aba} href={`/obras/${obra.id}${x.caminho}`} className={`chip ${aba === x.aba ? "chip-ativo" : ""}`} aria-current={aba === x.aba ? "page" : undefined}>
                {executora && x.aba === "pagamentos" ? "Recebimentos" : x.rotulo}{n && <small className="num">{n.n}</small>}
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
