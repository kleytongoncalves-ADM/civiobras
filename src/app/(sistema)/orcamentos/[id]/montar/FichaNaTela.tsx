"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

import { EVENTO_SERVICO_INCLUIDO } from "./eventos";

/**
 * Leva a tela até a ficha do serviço escolhido, com o cursor em Quantidade, e depois de incluir
 * devolve a pessoa ao ponto da lista em que ela clicou em Selecionar.
 */
export function FichaNaTela({ aberta, fechar }: { aberta: string | null; fechar: string }) {
  const router = useRouter();
  /** Quanto da lista já tinha passado pelo topo da tela no clique em Selecionar. */
  const posicao = useRef<number | null>(null);
  const voltar = useRef(false);
  const destino = useRef(fechar);
  useEffect(() => { destino.current = fechar; }, [fechar]);

  useEffect(() => {
    const clique = (e: MouseEvent) => {
      const alvo = e.target instanceof Element ? e.target.closest("a.servico-selecionar") : null;
      const lista = document.getElementById("servicos");
      if (alvo && lista) posicao.current = -lista.getBoundingClientRect().top;
    };
    const incluido = () => { voltar.current = true; router.replace(destino.current, { scroll: false }); };
    document.addEventListener("click", clique, true);
    window.addEventListener(EVENTO_SERVICO_INCLUIDO, incluido);
    return () => { document.removeEventListener("click", clique, true); window.removeEventListener(EVENTO_SERVICO_INCLUIDO, incluido); };
  }, [router]);

  useEffect(() => {
    if (aberta) {
      const ficha = document.getElementById("ficha-servico");
      const campo = document.getElementById("quantidade");
      if (!ficha) return;
      ficha.scrollIntoView({ block: "start", behavior: "instant" });
      if (campo) {
        // Em tela baixa ou no celular, o campo pode ficar abaixo da dobra mesmo com a ficha no topo.
        const r = campo.getBoundingClientRect();
        if (r.top < 0 || r.bottom > window.innerHeight - 12) campo.scrollIntoView({ block: "center", behavior: "instant" });
        campo.focus({ preventScroll: true });
      }
      return;
    }
    if (!voltar.current) return;
    voltar.current = false;
    const lista = document.getElementById("servicos");
    if (lista && posicao.current != null) window.scrollTo({ top: Math.max(0, lista.getBoundingClientRect().top + window.scrollY + posicao.current), behavior: "instant" });
  }, [aberta]);

  return null;
}
