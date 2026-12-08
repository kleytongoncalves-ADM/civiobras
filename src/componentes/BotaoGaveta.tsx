"use client";

import { useEffect, useState } from "react";
import { Janela } from "./Janela";

/** Botão que abre um formulário na gaveta lateral. Fecha sozinho quando o formulário avisa o envio (evento `fechar`). */
export function BotaoGaveta({ rotulo, titulo, subtitulo, className = "botao botao-primario", largura = 500, fechar, abrirJa, children }: {
  rotulo: React.ReactNode; titulo: string; subtitulo?: string; className?: string; largura?: number;
  /** Nome do evento da janela que fecha a gaveta (o FormAcao dispara com `avisar`). */
  fechar?: string;
  /** Abre já na chegada (link direto para o formulário). */
  abrirJa?: boolean;
  children: React.ReactNode;
}) {
  const [aberta, setAberta] = useState(!!abrirJa);
  useEffect(() => {
    if (!fechar) return;
    const f = () => setAberta(false);
    window.addEventListener(fechar, f);
    return () => window.removeEventListener(fechar, f);
  }, [fechar]);
  return (
    <>
      <button type="button" className={className} onClick={() => setAberta(true)} aria-haspopup="dialog">{rotulo}</button>
      <Janela titulo={titulo} subtitulo={subtitulo} aberta={aberta} aoFechar={() => setAberta(false)} largura={largura} gaveta>{children}</Janela>
    </>
  );
}
