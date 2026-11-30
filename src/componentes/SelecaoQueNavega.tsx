"use client";

import { useRouter } from "next/navigation";

/** Select que, ao mudar, recarrega a página com o valor escolhido na URL (para refazer as sugestões do formulário). */
export function SelecaoQueNavega({ parametro, opcoes, valor, ...resto }: {
  parametro: string; opcoes: { valor: string; rotulo: string }[]; valor?: string;
} & Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "onChange" | "defaultValue" | "value">) {
  const router = useRouter();
  return (
    <select {...resto} defaultValue={valor} onChange={(e) => router.replace(`?${parametro}=${encodeURIComponent(e.target.value)}`, { scroll: false })}>
      {opcoes.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
    </select>
  );
}
