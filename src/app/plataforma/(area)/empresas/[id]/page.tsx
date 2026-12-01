import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { exigirDono } from "@/lib/sessao";
import { listarFuncionarios, obterEmpresa, ROTULO_ESFERA } from "@/servicos/plataforma";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { situacaoDemonstracaoCrea } from "@/servicos/demonstracao-crea";
import { ROTULO_SITUACAO } from "@/servicos/rotulos";
import { acaoPrepararDemonstracao } from "../../../acoes";
import { AcoesEmpresa, Equipe } from "../../Equipe";

export const metadata: Metadata = { title: "Empresa · Administração" };

export default async function PaginaEmpresa({ params }: { params: Promise<{ id: string }> }) {
  await exigirDono();
  const { id } = await params;
  // As duas consultas saem juntas: a página espera uma ida ao banco, não duas.
  const [empresa, funcionarios] = await Promise.all([obterEmpresa(id), listarFuncionarios(id)]);
  if (!empresa) notFound();
  const demonstracao = await situacaoDemonstracaoCrea(id);

  const ativos = funcionarios.filter((f) => f.ativo);
  const indicadores: [string, number][] = [
    ["Ativos", ativos.length],
    ["Administradores", ativos.filter((f) => f.administrador).length],
    ["Bloqueados", funcionarios.filter((f) => f.bloqueado).length],
    ["Inativos", funcionarios.length - ativos.length],
  ];

  return (
    <>
      <div className="cabecalho">
        <div style={{ minWidth: 0 }}>
          <div className="sobretitulo"><Link href="/plataforma" className="voltar"><ArrowLeft size={14} />Empresas</Link></div>
          <h1 className="titulo">
            {empresa.nome}
            {!empresa.ativo && <span className="etiqueta et-neutra titulo-etiqueta">Inativa</span>}
          </h1>
          <p className="subtitulo">
            {ROTULO_ESFERA[empresa.esfera]}
            {empresa.cnpj && <> · CNPJ <span className="num">{empresa.cnpj}</span></>}
            {" · "}{empresa.municipio ? `${empresa.municipio}/` : ""}{empresa.uf}
          </p>
        </div>
        <AcoesEmpresa
          empresa={{ id: empresa.id, nome: empresa.nome, cnpj: empresa.cnpj ?? "", esfera: empresa.esfera, uf: empresa.uf, municipio: empresa.municipio ?? "", ativo: empresa.ativo }}
        />
      </div>

      {demonstracao && (
        <section className="cartao" style={{ marginBottom: 16 }}>
          <h2 className="cartao-titulo">Obra de demonstração</h2>
          <p className="fraco" style={{ margin: "6px 0 12px" }}>
            UNIDADE CREA-RJ RIO DAS OSTRAS, hoje {ROTULO_SITUACAO[demonstracao.situacao as keyof typeof ROTULO_SITUACAO]?.toLowerCase() ?? demonstracao.situacao}.
            {demonstracao.pronta
              ? " Contrato, cronograma, medição de outubro e medição de novembro em aberto já estão montados."
              : " O preparo aprova o orçamento, assina um contrato fictício de 12 meses, grava a linha de base, inicia a execução e lança as medições de outubro e novembro. Todos os dados criados são simulados."}
          </p>
          {/* Já pronta, o mesmo preparo só acrescenta os exemplos que faltam; o que existe não é refeito nem duplicado. */}
          {demonstracao.pronta ? (
            <FormAcao acao={acaoPrepararDemonstracao.bind(null, id)} confirmar="Completar a obra de demonstração com os exemplos que faltam? O que já existe não muda.">
              <BotaoEnviar enviando="Completando…">Completar exemplos</BotaoEnviar>
            </FormAcao>
          ) : (
            <FormAcao acao={acaoPrepararDemonstracao.bind(null, id)} confirmar="Preparar a obra de demonstração com dados fictícios?">
              <BotaoEnviar enviando="Preparando…">Preparar obra de demonstração</BotaoEnviar>
            </FormAcao>
          )}
        </section>
      )}

      <div className="resumo-equipe">
        {indicadores.map(([rotulo, n]) => (
          <div key={rotulo} className={`resumo-item ${rotulo === "Bloqueados" && n > 0 ? "resumo-alerta" : ""}`}>
            <b className="num">{n}</b><span>{rotulo}</span>
          </div>
        ))}
      </div>

      <Equipe empresaId={empresa.id} pessoas={funcionarios} />
    </>
  );
}
