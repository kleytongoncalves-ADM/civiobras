import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { ArrowRight } from "lucide-react";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { entradasPermitidas } from "./entradas";

export const metadata: Metadata = { title: "Começar" };

/** Os quatro jeitos de entrar com trabalho no sistema. Convivem: nada é cadastrado duas vezes. */
export default async function Comecar() {
  const ator = comoAtor(await exigirUsuario());
  const entradas = entradasPermitidas(ator);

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
