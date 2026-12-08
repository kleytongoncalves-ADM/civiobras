"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

const nada = () => () => {};

/** Leva o conteúdo para o fim do <body>: painéis fixos não ficam presos a ancestrais com transform. */
export function NoCorpo({ children }: { children: ReactNode }) {
  const noNavegador = useSyncExternalStore(nada, () => true, () => false);
  return noNavegador ? createPortal(children, document.body) : null;
}
