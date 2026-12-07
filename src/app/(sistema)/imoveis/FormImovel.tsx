"use client";

import Link from "@/componentes/Ligacao";
import { useActionState } from "react";
import { Save } from "lucide-react";
import { Avisos } from "@/componentes/Avisos";
import { acaoSalvarImovel, type Estado } from "./acoes";

const TIPOS = [
  { id: "sede", nome: "Sede" }, { id: "unidade", nome: "Unidade" }, { id: "inspetoria", nome: "Inspetoria" }, { id: "posto", nome: "Posto" },
];

type Props = { id: string | null; iniciais: Record<string, string>; cancelar: string };

export function FormImovel({ id, iniciais, cancelar }: Props) {
  const [estado, acao, enviando] = useActionState<Estado, FormData>(acaoSalvarImovel.bind(null, id), {});
  const v = (k: string) => estado.valores?.[k] ?? iniciais[k] ?? "";
  const e = (k: string) => estado.erros?.[k];
  const campo = (nome: string, rotulo: string, cls: string, extra: React.InputHTMLAttributes<HTMLInputElement> & { dica?: string } = {}) => {
    const { dica, ...resto } = extra;
    return (
      <div className={`campo ${cls}`}>
        <label htmlFor={nome}>{rotulo}</label>
        <input id={nome} name={nome} className="entrada-texto" defaultValue={v(nome)} aria-invalid={!!e(nome)} aria-describedby={e(nome) ? `${nome}-erro` : undefined} {...resto} />
        {e(nome) ? <span className="erro" id={`${nome}-erro`}>{e(nome)}</span> : dica ? <span className="dica">{dica}</span> : null}
      </div>
    );
  };

  return (
    <form action={acao} style={{ display: "grid", gap: 18, maxWidth: 1000 }} key={JSON.stringify(estado.valores ?? {})}>
      <Avisos erro={estado.erro} />
      <section className="cartao">
        <h2 className="cartao-titulo">Identificação</h2>
        <div className="grade-form">
          {campo("nome", "Nome do imóvel", "c8", { required: true, maxLength: 160, placeholder: "Inspetoria de Rio das Ostras" })}
          <div className="campo c4">
            <label htmlFor="tipo">Tipo</label>
            <select id="tipo" name="tipo" className="entrada-texto" defaultValue={v("tipo") || "unidade"} aria-invalid={!!e("tipo")}>
              {TIPOS.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </select>
            {e("tipo") && <span className="erro">{e("tipo")}</span>}
          </div>
          {campo("codigo", "Identificação interna", "c4", { maxLength: 30, placeholder: "IMV-012", dica: "Opcional. Código do patrimônio ou do cadastro do órgão." })}
        </div>
      </section>
      <section className="cartao">
        <h2 className="cartao-titulo">Localização</h2>
        <div className="grade-form">
          {campo("endereco", "Endereço", "c12", { placeholder: "Rua, número, bairro" })}
          {campo("municipio", "Município", "c8", { required: true })}
          {campo("uf", "UF", "c4", { maxLength: 2, placeholder: "RJ", style: { textTransform: "uppercase" } })}
          {campo("latitude", "Latitude", "c3", { inputMode: "decimal", placeholder: "-22,527100" })}
          {campo("longitude", "Longitude", "c3", { inputMode: "decimal", placeholder: "-41,945000" })}
          <div className="campo c12">
            <label htmlFor="observacao">Observação</label>
            <textarea id="observacao" name="observacao" className="entrada-texto" rows={2} defaultValue={v("observacao")} />
          </div>
        </div>
      </section>
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
        <Link href={cancelar} className="botao botao-neutro">Cancelar</Link>
        <button className="botao botao-primario" disabled={enviando}><Save />{enviando ? "Salvando…" : id ? "Salvar alterações" : "Cadastrar imóvel"}</button>
      </div>
    </form>
  );
}
