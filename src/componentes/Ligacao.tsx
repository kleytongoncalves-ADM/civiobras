"use client";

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
  const href = typeof props.href === "string" ? props.href : (props.href.pathname ?? "");
  const destino = href.split(/[?#]/)[0];
  const mesmaPagina = destino === "" || destino === atual;
  const aba = /(^|\s)aba(\s|$)/.test(String(props.className ?? "")) && !href.includes("#");
  const ancora = href.includes("#") ? href.slice(href.indexOf("#") + 1) : "";
  // Atalho para um ponto da página ("Ver", "Registrar" das pendências): rola até lá, abre o bloco fechado e destaca.
  if (ancora && props.scroll === undefined) {
    return (
      <NextLink
        {...props}
        scroll={false}
        onClick={(e) => {
          props.onClick?.(e);
          if (!e.defaultPrevented) irParaAncora(decodeURIComponent(ancora), href.split("#")[0] || undefined);
        }}
      />
    );
  }
  const manter = props.scroll === undefined && (mesmaPagina || aba);
  if (!manter) return <NextLink {...props} />;
  return (
    <NextLink
      {...props}
      scroll={false}
      onClick={(e) => {
        props.onClick?.(e);
        if (!e.defaultPrevented) rolagemPendente = { y: window.scrollY, caminho: destino || atual };
      }}
    />
  );
}

/**
 * Espera o destino aparecer (a navegação pode trocar a tela) e leva o usuário até ele:
 * abre os blocos recolhidos em volta, rola com folga para o topo fixo, destaca por um instante
 * e põe o foco no primeiro campo, quando houver.
 */
export function irParaAncora(id: string, destino?: string) {
  rolagemPendente = null;
  const inicio = Date.now();
  const chegou = () => {
    if (!destino) return true;
    const u = new URL(destino, window.location.href);
    return u.pathname === window.location.pathname && (!u.search || u.search === window.location.search);
  };
  const tentar = () => {
    const alvo = chegou() ? document.getElementById(id) : null;
    if (!alvo) {
      if (Date.now() - inicio < 4000) window.setTimeout(tentar, 60);
      return;
    }
    for (let p: HTMLElement | null = alvo; p; p = p.parentElement) if (p instanceof HTMLDetailsElement) p.open = true;
    if (alvo instanceof HTMLDetailsElement) alvo.open = true;
    const topo = document.querySelector<HTMLElement>(".topo");
    const folga = (topo ? topo.getBoundingClientRect().bottom : 0) + 16;
    window.scrollTo({ top: Math.max(0, alvo.getBoundingClientRect().top + window.scrollY - folga), behavior: "smooth" });
    alvo.classList.remove("destaque-ancora");
    void alvo.offsetWidth;
    alvo.classList.add("destaque-ancora");
    window.setTimeout(() => alvo.classList.remove("destaque-ancora"), 2200);
    const campo = alvo.querySelector<HTMLElement>("input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled])");
    if (campo && alvo.matches("form, section, div") && alvo.querySelector("form")) campo.focus({ preventScroll: true });
  };
  // Dá tempo de a nova tela entrar antes de procurar o destino.
  window.setTimeout(tentar, 30);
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
