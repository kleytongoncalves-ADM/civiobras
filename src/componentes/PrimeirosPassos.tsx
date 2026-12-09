"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "@/componentes/Ligacao";
import { X } from "lucide-react";

const CHAVE = "civiobras-primeiros-passos-visto";

const PASSOS = [
  { titulo: "Cadastre pelo botão Novo", texto: "Obra nova, obra em andamento, só orçamento ou só contrato. Nada do que foi feito fora precisa ser refeito.", href: "/comecar", acao: "Abrir Começar" },
  { titulo: "Abra a obra", texto: "O resumo da obra mostra o próximo passo e as pendências de cada parte.", href: "/obras", acao: "Ver obras" },
  { titulo: "Registre o que aconteceu", texto: "Serviços executados e pagamentos ficam no contrato. O saldo é atualizado sozinho.", href: "/contratos", acao: "Ver contratos" },
  { titulo: "Acompanhe", texto: "O Início mostra o que fazer agora; Relatórios junta tudo para imprimir ou exportar.", href: "/relatorios", acao: "Ver relatórios" },
];

function assinar(aviso: () => void) {
  window.addEventListener("storage", aviso);
  return () => window.removeEventListener("storage", aviso);
}
function lerVisto() {
  try { return localStorage.getItem(CHAVE) === "1"; } catch { return true; }
}

/** Roteiro de primeiro acesso: aparece até a pessoa dispensar e não volta mais neste navegador. */
export function PrimeirosPassos({ podeCadastrar }: { podeCadastrar: boolean }) {
  const visto = useSyncExternalStore(assinar, lerVisto, () => true);
  const [dispensado, setDispensado] = useState(false);
  if (visto || dispensado) return null;
  const dispensar = () => { try { localStorage.setItem(CHAVE, "1"); } catch { /* ignora */ } setDispensado(true); };
  const passos = podeCadastrar ? PASSOS : PASSOS.slice(1);
  return (
    <section className="cartao primeiros-passos" aria-labelledby="primeiros-passos-titulo">
      <div className="primeiros-passos-topo">
        <h2 id="primeiros-passos-titulo" className="cartao-titulo">Primeiros passos</h2>
        <button type="button" className="botao botao-texto botao-pequeno" onClick={dispensar}><X aria-hidden="true" /> Entendi, não mostrar mais</button>
      </div>
      <ol>
        {passos.map((p, i) => (
          <li key={p.titulo}>
            <span className="num">{i + 1}</span>
            <div><b>{p.titulo}</b><small>{p.texto}</small><Link href={p.href} className="botao-texto">{p.acao}</Link></div>
          </li>
        ))}
      </ol>
    </section>
  );
}
