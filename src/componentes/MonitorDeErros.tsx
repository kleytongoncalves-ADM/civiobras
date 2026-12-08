"use client";

import { useEffect } from "react";

const enviados = new Set<string>();
const MAX_POR_PAGINA = 5;

/** Ruído que não é defeito do sistema: extensões do navegador, scripts de terceiros, aviso benigno do navegador. */
function ignorar(mensagem: string, pilha: string) {
  return /ResizeObserver loop|^Script error\.?$|chrome-extension:|moz-extension:|safari-extension:/i.test(`${mensagem}\n${pilha}`);
}

/** Envia um erro visto na tela para o monitor (/api/erros). Nunca lança: falhar aqui não pode virar outro erro. */
export function avisarErro(erro: unknown) {
  try {
    const e = erro instanceof Error ? erro : new Error(typeof erro === "string" ? erro : "Erro sem mensagem");
    const mensagem = (e.message || e.name || "Erro sem mensagem").slice(0, 500);
    const pilha = (e.stack || "").slice(0, 4000);
    const digest = (e as Error & { digest?: string }).digest;
    if (ignorar(mensagem, pilha)) return;
    const chave = `${mensagem}|${location.pathname}`;
    if (enviados.has(chave) || enviados.size >= MAX_POR_PAGINA) return;
    enviados.add(chave);
    fetch("/api/erros", {
      method: "POST",
      keepalive: true,
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mensagem: digest ? `${mensagem} (servidor ${digest})` : mensagem, pilha, pagina: location.pathname }),
    }).catch(() => {});
  } catch {}
}

/** Fica no layout principal e escuta erros de JavaScript que escapam das telas. */
export function MonitorDeErros() {
  useEffect(() => {
    const aoErro = (ev: ErrorEvent) => avisarErro(ev.error ?? ev.message);
    const aoRecusa = (ev: PromiseRejectionEvent) => avisarErro(ev.reason);
    window.addEventListener("error", aoErro);
    window.addEventListener("unhandledrejection", aoRecusa);
    return () => {
      window.removeEventListener("error", aoErro);
      window.removeEventListener("unhandledrejection", aoRecusa);
    };
  }, []);
  return null;
}
