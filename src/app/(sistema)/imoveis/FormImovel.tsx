"use client";

import Link from "@/componentes/Ligacao";
import { useActionState, useRef, useState } from "react";
import { Save, Search } from "lucide-react";
import { Avisos } from "@/componentes/Avisos";
import { acaoBuscarCep, acaoSalvarImovel, type Estado } from "./acoes";

const TIPOS = [
  { id: "sede", nome: "Sede" }, { id: "unidade", nome: "Unidade" }, { id: "inspetoria", nome: "Inspetoria" }, { id: "posto", nome: "Posto" },
];

type Props = { id: string | null; iniciais: Record<string, string>; cancelar: string };

export function FormImovel({ id, iniciais, cancelar }: Props) {
  const [estado, acao, enviando] = useActionState<Estado, FormData>(acaoSalvarImovel.bind(null, id), {});
  const v = (k: string) => estado.valores?.[k] ?? iniciais[k] ?? "";
  const formulario = useRef<HTMLFormElement>(null);
  const [cepAviso, setCepAviso] = useState<string | null>(null);
  const [buscandoCep, setBuscandoCep] = useState(false);
  async function buscarCep() {
    const f = formulario.current;
    if (!f) return;
    const cep = (f.elements.namedItem("cep") as HTMLInputElement).value.replace(/\D/g, "");
    if (cep.length !== 8) { setCepAviso("Digite os 8 números do CEP."); return; }
    setBuscandoCep(true); setCepAviso(null);
    try {
      const d = await acaoBuscarCep(cep);
      if (!d) { setCepAviso("CEP não encontrado. Preencha o endereço à mão."); return; }
      const preencher = (nome: string, valor: string | null) => { const el = f.elements.namedItem(nome) as HTMLInputElement | null; if (el && valor) el.value = valor; };
      preencher("endereco", [d.logradouro, d.bairro].filter(Boolean).join(", "));
      preencher("municipio", d.cidade); preencher("uf", d.uf);
      setCepAviso("Endereço preenchido pelo CEP. Complete com o número.");
      (f.elements.namedItem("endereco") as HTMLInputElement | null)?.focus();
    } catch { setCepAviso("A consulta do CEP não respondeu. Preencha o endereço à mão."); }
    finally { setBuscandoCep(false); }
  }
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
    <form ref={formulario} action={acao} style={{ display: "grid", gap: 18, maxWidth: 1000 }} key={JSON.stringify(estado.valores ?? {})}>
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
          <div className="campo c4">
            <label htmlFor="cep">CEP</label>
            <div style={{ display: "flex", gap: 6 }}>
              <input id="cep" name="cep" className="entrada-texto" inputMode="numeric" maxLength={9} placeholder="28890-000" defaultValue={v("cep")}
                aria-invalid={!!e("cep")} onKeyDown={(ev) => { if (ev.key === "Enter") { ev.preventDefault(); void buscarCep(); } }} />
              <button type="button" className="botao botao-neutro" onClick={buscarCep} disabled={buscandoCep} title="Preenche rua, bairro, município e UF pelo CEP"><Search />{buscandoCep ? "Buscando…" : "Buscar"}</button>
            </div>
            {e("cep") ? <span className="erro">{e("cep")}</span> : <span className="dica" aria-live="polite">{cepAviso ?? "Preenche o endereço pelo CEP."}</span>}
          </div>
          {campo("endereco", "Endereço", "c8", { placeholder: "Rua, número, bairro" })}
          {campo("municipio", "Município", "c8", { required: true })}
          {campo("uf", "UF", "c4", { maxLength: 2, placeholder: "RJ", style: { textTransform: "uppercase" } })}
          {campo("latitude", "Latitude", "c3", { inputMode: "decimal", placeholder: "-22,527100" })}
          {campo("longitude", "Longitude", "c3", { inputMode: "decimal", placeholder: "-41,945000" })}
          <p className="dica c6" style={{ alignSelf: "end", margin: 0 }}>Sem coordenadas, o sistema localiza o imóvel pelo endereço ao salvar e o mostra no mapa das obras.</p>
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
