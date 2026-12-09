import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { ArrowRight, Building2, Calculator, FileSignature, HardHat } from "lucide-react";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { pode } from "@/servicos/permissoes";

export const metadata: Metadata = { title: "Começar" };

/** Os quatro jeitos de entrar com trabalho no sistema. Convivem: nada é cadastrado duas vezes. */
export default async function Comecar() {
  const ator = comoAtor(await exigirUsuario());
  const entradas = [
    { href: "/obras/nova", icone: Building2, titulo: "Nova obra", texto: "Obra que ainda vai começar. Orçamento, contratação e cronograma vêm em seguida, no ritmo da equipe.", pode: pode(ator, "obra.criar") },
    { href: "/comecar/em-andamento", icone: HardHat, titulo: "Obra em andamento", texto: "Obra que já está sendo executada. Registre a data de corte, os contratos e o que já foi medido e pago, sem refazer orçamento nem contratação.", pode: pode(ator, "obra.criar") || pode(ator, "obra.mudar_situacao") },
    { href: "/orcamentos/novo", icone: Calculator, titulo: "Só orçamento", texto: "Orçar sem obra cadastrada: estudo, estimativa ou planilha para licitação. A obra pode ser ligada depois.", pode: pode(ator, "orcamento.editar") },
    { href: "/contratos/novo?forma=existente", icone: FileSignature, titulo: "Só contratos", texto: "Acompanhar contratos já assinados, com ou sem obra: saldo, aditivos, vigência e pagamentos.", pode: pode(ator, "contrato.editar") },
  ].filter((e) => e.pode);

  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">Visão geral</div>
          <h1 className="titulo">Começar</h1>
          <p className="subtitulo">Escolha por onde entrar. O sistema acompanha a rotina da equipe e não pede o que já foi feito fora dele.</p>
        </div>
      </div>
      {entradas.length === 0 ? (
        <div className="cartao vazio"><b>Seu perfil não cadastra obras, orçamentos nem contratos</b>Peça o acesso ao administrador do sistema.</div>
      ) : (
        <div className="comecar-grade">
          {entradas.map((e) => (
            <Link key={e.href} href={e.href} className="cartao comecar-cartao">
              <e.icone aria-hidden="true" />
              <b>{e.titulo}</b>
              <span>{e.texto}</span>
              <small>Começar <ArrowRight /></small>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
