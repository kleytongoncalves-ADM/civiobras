"use client";

import { useEffect } from "react";
import { numeroDigitado } from "@/lib/decimal";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const qtd = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 4 });

/**
 * Conferência na própria linha do boletim enquanto a pessoa digita: valor estimado (quantidade × preço do contrato),
 * quantidade acima do saldo e memória de cálculo que falta. O valor final continua sendo calculado no servidor ao salvar.
 */
export function BoletimAoVivo({ formId }: { formId: string }) {
  useEffect(() => {
    const form = document.getElementById(formId);
    if (!form) return;
    const conferir = (campo: HTMLInputElement) => {
      const id = campo.dataset.item!;
      const aviso = form.querySelector<HTMLElement>(`[data-aviso="${id}"]`);
      const valor = form.querySelector<HTMLElement>(`[data-valor="${id}"]`);
      const memoria = form.querySelector<HTMLInputElement>(`input[name="m_${id}"]`);
      const q = campo.value.trim() === "" ? 0 : numeroDigitado(campo.value);
      const pu = Number(campo.dataset.pu), disponivel = Number(campo.dataset.disponivel), und = campo.dataset.und ?? "";
      const avisos: string[] = [];
      let grave = false;
      if (Number.isNaN(q)) { avisos.push("Número inválido"); grave = true; }
      else if (q > disponivel + 0.00005) { avisos.push(`Passa do saldo em ${qtd(q - disponivel)} ${und}`); grave = true; }
      else if (q < 0 && campo.dataset.ajuste !== "sim") { avisos.push("Quantidade negativa só em medição de ajuste"); grave = true; }
      if (!Number.isNaN(q) && q !== 0 && memoria && !memoria.value.trim()) avisos.push("Falta a memória de cálculo");
      campo.toggleAttribute("aria-invalid", grave);
      campo.classList.toggle("entrada-erro", grave);
      if (aviso) { aviso.textContent = avisos.join(" · "); aviso.hidden = !avisos.length; aviso.classList.toggle("grave", grave); }
      if (valor) valor.textContent = !Number.isNaN(q) && q !== 0 ? brl(Math.round(q * pu * 100) / 100) : "—";
    };
    const todos = () => form.querySelectorAll<HTMLInputElement>("input[data-item]").forEach(conferir);
    // Alterou o boletim e ainda não salvou: o atesto espera, para não fechar o boletim sem as mudanças.
    const marcarAlterado = (alterado: boolean) => {
      document.querySelectorAll<HTMLElement>("[data-aviso-salvar]").forEach((aviso) => {
        aviso.hidden = !alterado;
        const botao = aviso.closest("form")?.querySelector<HTMLButtonElement>("button[type=submit], button:not([type])");
        if (!botao) return;
        if (alterado && botao.dataset.antes === undefined) { botao.dataset.antes = botao.disabled ? "1" : "0"; botao.disabled = true; }
        else if (!alterado && botao.dataset.antes !== undefined) { botao.disabled = botao.dataset.antes === "1"; delete botao.dataset.antes; }
      });
    };
    const aoEnviar = () => marcarAlterado(false);
    form.addEventListener("submit", aoEnviar);
    const aoDigitar = (e: Event) => {
      marcarAlterado(true);
      const alvo = e.target as HTMLInputElement;
      if (alvo.dataset?.item) conferir(alvo);
      else if (alvo.name?.startsWith("m_")) {
        const campo = form.querySelector<HTMLInputElement>(`input[data-item="${alvo.name.slice(2)}"]`);
        if (campo) conferir(campo);
      }
    };
    todos();
    form.addEventListener("input", aoDigitar);
    form.addEventListener("change", aoDigitar);
    // Preencher pelas sugestões muda vários campos de uma vez.
    const preenchido = () => { todos(); marcarAlterado(true); };
    form.addEventListener("boletim:preenchido", preenchido);
    return () => { form.removeEventListener("submit", aoEnviar); form.removeEventListener("boletim:preenchido", preenchido); form.removeEventListener("input", aoDigitar); form.removeEventListener("change", aoDigitar); };
  }, [formId]);
  return null;
}
