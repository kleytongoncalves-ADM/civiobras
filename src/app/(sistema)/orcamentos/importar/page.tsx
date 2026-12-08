import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { SemAcesso } from "@/componentes/SemAcesso";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { imoveisParaEscolher } from "@/servicos/imoveis";
import { listarObras } from "@/servicos/obras";
import { obterOrcamento, rotuloOrcamento } from "@/servicos/orcamentos";
import { pode } from "@/servicos/permissoes";
import { EnviarPlanilhas } from "./EnviarPlanilhas";

export const metadata: Metadata = { title: "Importar planilhas" };

const ENCERRADAS = ["concluida", "recebida_provisoriamente", "recebida_definitivamente", "cancelada"];

export default async function ImportarPlanilhas({ searchParams }: { searchParams: Promise<{ imovel?: string; obra?: string; orcamento?: string }> }) {
  const q = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "orcamento.editar")) return <SemAcesso modulo="a elaboração de orçamentos" />;
  const [imoveis, obras, base] = await Promise.all([
    q.imovel ? imoveisParaEscolher(ator) : Promise.resolve([]),
    listarObras(ator),
    q.orcamento ? obterOrcamento(ator, q.orcamento).catch(() => null) : Promise.resolve(null),
  ]);
  const imovel = imoveis.find((i) => i.id === q.imovel && i.situacao === "ativo") ?? null;
  const revisao = base && base.situacao === "aprovado" && base.obraId ? base : null;
  const abertas = obras.filter((o) => !ENCERRADAS.includes(o.situacao));
  const obra = revisao ? abertas.find((o) => o.id === revisao.obraId) ?? null : abertas.find((o) => o.id === q.obra) ?? null;
  const voltar = revisao ? `/orcamentos/${revisao.id}` : imovel ? `/imoveis/${imovel.id}?aba=orcamentos` : obra ? `/obras/${obra.id}/orcamento` : "/orcamentos";
  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">
            {imovel ? <><Link href="/imoveis">Imóveis</Link><span>/</span><Link href={voltar}>{imovel.nome}</Link></> : <Link href="/orcamentos">Orçamentos</Link>}
            <span>/</span><span>Importar planilhas</span>
          </div>
          <h1 className="titulo">{revisao ? "Revisar orçamento por planilha" : "Importar planilhas de orçamento"}</h1>
          <p className="subtitulo">
            {revisao ? `Gera a versão seguinte de ${rotuloOrcamento(revisao)} ${revisao.nome}. Antes de gravar, você vê o que mudou.`
              : imovel ? `Orçamento em ${imovel.nome}. ` : ""}
            {!revisao && "Você confere tudo antes de gravar: itens, composições, BDI e totais, com a célula de origem de cada valor."}
          </p>
        </div>
      </div>
      {q.orcamento && !revisao && <div className="aviso aviso-info" role="status" style={{ marginBottom: 16 }}>Só orçamento aprovado de obra recebe revisão por planilha. Um rascunho se edita direto.</div>}
      <EnviarPlanilhas imovelId={imovel?.id ?? null} obraId={obra?.id ?? null} orcamentoBaseId={revisao?.id ?? null} voltar={voltar}
        obras={abertas.filter((o) => !imovel || o.imovelId === imovel.id).map((o) => ({ id: o.id, rotulo: `${o.codigo} · ${o.nome}` }))} />
    </>
  );
}
