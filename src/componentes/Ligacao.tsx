"use client";

import { enderecoDoLink } from "@/lib/areas-civi";
import NextLink from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useLayoutEffect, type ComponentProps } from "react";

/** Posição guardada no clique, para a próxima tela abrir no mesmo ponto. */
let rolagemPendente: { y: number; caminho: string } | null = null;

/**
 * Link do sistema. Quando o destino é a mesma página (filtros, "ver mais") ou uma aba
 * (as abas da obra, por exemplo), a tela não volta para o topo: só muda o conteúdo.
 * Para outras páginas, segue o padrão.
 */
export default function Link(props: ComponentProps<typeof NextLink>) {
  const atual = usePathname();
  const secao = useSearchParams().get("secao");
  const href = typeof props.href === "string" ? props.href : (props.href.pathname ?? "");
  const url = typeof props.href === "string" && !props.as && !props.download ? enderecoDoLink(href, atual, secao) : props.href;
  const destino = (typeof url === "string" ? url : href).split(/[?#]/)[0];
  const mesmaPagina = destino === "" || destino === atual;
  const aba = /(^|\s)aba(\s|$)/.test(String(props.className ?? "")) && !href.includes("#");
  const manter = props.scroll === undefined && (mesmaPagina || aba);
  if (!manter) return <NextLink {...props} href={url} />;
  return (
    <NextLink
      {...props}
      href={url}
      scroll={false}
      onClick={(e) => {
        props.onClick?.(e);
        if (!e.defaultPrevented) rolagemPendente = { y: window.scrollY, caminho: destino || atual };
      }}
    />
  );
}

/** Fica na moldura, depois do conteúdo: quando a nova tela entra, devolve a posição guardada. */
export function ManterRolagem() {
  const caminho = usePathname();
  const busca = useSearchParams().toString();
  useLayoutEffect(() => {
    const p = rolagemPendente;
    if (!p || p.caminho !== caminho) return;
    rolagemPendente = null;
    window.scrollTo({ top: p.y, behavior: "instant" });
  }, [caminho, busca]);
  return null;
}
