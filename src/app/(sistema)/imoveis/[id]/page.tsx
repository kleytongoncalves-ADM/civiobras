import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { notFound } from "next/navigation";
import { Box, FileText, MapPin, Pencil } from "lucide-react";
import { AbasRolagem } from "@/componentes/AbasRolagem";
import { SemAcesso } from "@/componentes/SemAcesso";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { conteudoDoImovel, linkPlanta3D, plantasDoImovel, ROTULO_SITUACAO_IMOVEL, ROTULO_TIPO_IMOVEL, type PlantaDoImovel } from "@/servicos/imoveis";
import { pode, SemPermissao } from "@/servicos/permissoes";
import { AbaEstoque } from "./abas/AbaEstoque";
import { AbaGeral } from "./abas/AbaGeral";
import { AbaHistorico } from "./abas/AbaHistorico";
import { AbaObras } from "./abas/AbaObras";
import { AbaOrcamentos } from "./abas/AbaOrcamentos";
import { AbaOS } from "./abas/AbaOS";
import { AbaVeiculos } from "./abas/AbaVeiculos";

export const metadata: Metadata = { title: "Imóvel" };

export type Aba = "geral" | "obras" | "orcamentos" | "estoque" | "veiculos" | "os" | "historico";

/**
 * Ficha do imóvel como área de trabalho: cada aba trata de um assunto do local
 * (obras, orçamentos, estoque, veículos e ordens de serviço), sem repetir o que a outra mostra.
 */
export default async function FichaImovel({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string }> }) {
  const [{ id }, q] = await Promise.all([params, searchParams]);
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "imovel.ver")) return <SemAcesso modulo="os imóveis" />;
  let dados: Awaited<ReturnType<typeof conteudoDoImovel>>;
  let plantas: PlantaDoImovel[];
  try {
    [dados, plantas] = await Promise.all([conteudoDoImovel(ator, id), plantasDoImovel(ator, id)]);
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) notFound();
    throw e;
  }
  const i = dados.imovel;
  const abas: { aba: Aba; rotulo: string }[] = [
    { aba: "geral", rotulo: "Visão geral" },
    { aba: "obras", rotulo: `Obras (${dados.obras.length})` },
    ...(dados.verOrcamentos ? [{ aba: "orcamentos" as Aba, rotulo: `Orçamentos (${dados.orcamentos.length})` }] : []),
    ...(pode(ator, "suprimentos.ver") ? [{ aba: "estoque" as Aba, rotulo: "Estoque" }] : []),
    ...(pode(ator, "veiculo.ver") ? [{ aba: "veiculos" as Aba, rotulo: "Veículos" }] : []),
    ...(pode(ator, "os.ver") ? [{ aba: "os" as Aba, rotulo: "Ordens de serviço" }] : []),
    { aba: "historico", rotulo: "Histórico" },
  ];
  const aba: Aba = abas.some((a) => a.aba === q.aba) ? (q.aba as Aba) : "geral";
  const local = [i.endereco, i.cep ? `CEP ${i.cep.slice(0, 5)}-${i.cep.slice(5)}` : null, `${i.municipio}${i.uf ? ` / ${i.uf}` : ""}`].filter(Boolean).join(" · ");

  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo"><Link href="/imoveis">Imóveis</Link><span>/</span><span>{ROTULO_TIPO_IMOVEL[i.tipo]}</span>{i.situacao !== "ativo" && <><span>/</span><span>{ROTULO_SITUACAO_IMOVEL[i.situacao]}</span></>}</div>
          <h1 className="titulo">{i.nome}</h1>
          <p className="subtitulo" style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}><MapPin aria-hidden="true" style={{ width: 15, height: 15, flex: "none" }} /><span>{local}{i.codigo ? ` · ${i.codigo}` : ""}</span></p>
        </div>
        <div className="barra-acoes">
          {plantas.length > 0 && (
            <Link href={plantas.length === 1 ? linkPlanta3D(i.id, plantas[0].id) : `/imoveis/${i.id}?aba=obras#projeto-3d`} className="botao botao-neutro"
              title={plantas.length === 1 ? `Planta de ${plantas[0].obraNome}` : `${plantas.length} plantas: escolha qual abrir`}><Box /> Projeto 3D</Link>
          )}
          <Link href={`/imoveis/${i.id}/relatorio`} className="botao botao-neutro" title="Resumo financeiro e custo médio por dia, mês e ano"><FileText /> Relatório</Link>
          {pode(ator, "imovel.gerenciar") && <Link href={`/imoveis/${i.id}/editar`} className="botao botao-neutro"><Pencil /> Editar</Link>}
        </div>
      </div>

      {i.situacao !== "ativo" && (
        <div className="aviso aviso-info" role="status" style={{ marginBottom: 16 }}>
          Imóvel inativo. O que já existe fica para consulta; novos cadastros ficam bloqueados até reativar.
        </div>
      )}

      <AbasRolagem rotulo="Assuntos do imóvel">
        {abas.map((x) => (
          <Link key={x.aba} href={x.aba === "geral" ? `/imoveis/${i.id}` : `/imoveis/${i.id}?aba=${x.aba}`} className={`aba ${aba === x.aba ? "aba-ativa" : ""}`} aria-current={aba === x.aba ? "page" : undefined}>{x.rotulo}</Link>
        ))}
      </AbasRolagem>

      {aba === "geral" && <AbaGeral ator={ator} dados={dados} />}
      {aba === "obras" && <AbaObras ator={ator} dados={dados} plantas={plantas} />}
      {aba === "orcamentos" && <AbaOrcamentos ator={ator} dados={dados} />}
      {aba === "estoque" && <AbaEstoque ator={ator} imovel={i} />}
      {aba === "veiculos" && <AbaVeiculos ator={ator} imovel={i} />}
      {aba === "os" && <AbaOS ator={ator} imovel={i} />}
      {aba === "historico" && <AbaHistorico historico={dados.historico} />}
    </>
  );
}
