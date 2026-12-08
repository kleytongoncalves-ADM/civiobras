"use client";

import { startTransition, useActionState, useEffect, useMemo, useRef, useState } from "react";
import { ClipboardCheck } from "lucide-react";
import { Avisos } from "@/componentes/Avisos";
import { GRADE, gradeSugerida } from "@/servicos/vistoria-grade";
import type { PlantasDaObra } from "@/servicos/vistoria";
import { acaoIniciarVistoria, type Estado } from "./acoes";
import { prepararPlanta, type PlantaPronta } from "./prepararPlanta";

type Origem = "estudo" | "documento" | "arquivo";

/** Abertura da vistoria: escolha da planta (estudo ligado, projeto anexado à obra ou outro arquivo) e da grade. */
export function NovaVistoria({ obraId, plantas, hoje }: { obraId: string; plantas: PlantasDaObra; hoje: string }) {
  const pavimentos = useMemo(() => plantas.estudos.flatMap((e) => e.pavimentos.map((p) => ({
    valor: `${e.id}|${p.id}`, rotulo: e.pavimentos.length > 1 ? `${e.nome} · ${p.nome}` : e.nome, largura: p.largura, altura: p.altura,
  }))), [plantas.estudos]);
  const [origem, setOrigem] = useState<Origem>(pavimentos.length ? "estudo" : "arquivo");
  const [pavimento, setPavimento] = useState(pavimentos[0]?.valor ?? "");
  const [documento, setDocumento] = useState(plantas.documentos[0]?.versaoId ?? "");
  const [pronta, setPronta] = useState<(PlantaPronta & { nome: string; url: string }) | null>(null);
  const [lendo, setLendo] = useState(false);
  const [erroLocal, setErroLocal] = useState<string>();
  const [grade, setGrade] = useState(() => (pavimentos[0] ? gradeSugerida(pavimentos[0].largura, pavimentos[0].altura) : { colunas: 10, linhas: 8 }));
  const [estado, enviar, pendente] = useActionState<Estado, FormData>(acaoIniciarVistoria.bind(null, obraId), {});
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => () => { if (pronta) URL.revokeObjectURL(pronta.url); }, [pronta]);

  async function ler(arquivo: Blob, nome: string) {
    setLendo(true); setErroLocal(undefined);
    try {
      const p = await prepararPlanta(arquivo, nome);
      setPronta({ ...p, nome: p.folhas > 1 ? `${nome} · folha 1 de ${p.folhas}` : nome, url: URL.createObjectURL(p.blob) });
      setGrade(gradeSugerida(p.largura, p.altura));
    } catch {
      setPronta(null);
      setErroLocal("Não foi possível ler a planta. Envie um PDF ou uma imagem JPEG, PNG ou WebP.");
    } finally {
      setLendo(false);
    }
  }
  async function lerDocumento(versaoId: string) {
    const d = plantas.documentos.find((x) => x.versaoId === versaoId);
    if (!d) return;
    setLendo(true); setErroLocal(undefined);
    try {
      const r = await fetch(`/documentos/arquivo/${versaoId}`);
      if (!r.ok) throw new Error();
      await ler(await r.blob(), d.arquivo);
    } catch {
      setPronta(null); setLendo(false);
      setErroLocal("Não foi possível abrir o projeto anexado.");
    }
  }
  function trocarOrigem(o: Origem) {
    setOrigem(o); setPronta(null); setErroLocal(undefined);
    if (o === "estudo") { const p = pavimentos.find((x) => x.valor === pavimento); if (p) setGrade(gradeSugerida(p.largura, p.altura)); }
    if (o === "documento" && documento) void lerDocumento(documento);
  }

  function aoEnviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    f.delete("arquivoDaPlanta");
    if (origem === "estudo") f.set("origem", "estudo");
    else {
      if (!pronta) { setErroLocal(origem === "arquivo" ? "Escolha o arquivo da planta." : "Escolha o projeto anexado."); return; }
      f.set("origem", "arquivo");
      f.set("imagem", pronta.blob, "planta.jpg");
      f.set("nomeDaPlanta", pronta.nome);
      f.set("largura", String(pronta.largura));
      f.set("altura", String(pronta.altura));
    }
    startTransition(() => enviar(f));
  }

  return (
    <form ref={form} onSubmit={aoEnviar} className="grade-form" style={{ marginTop: 12 }}>
      {(erroLocal ?? estado.erro) && <div className="c12"><Avisos erro={erroLocal ?? estado.erro} /></div>}
      <fieldset className="campo c12" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Planta da obra</legend>
        <div className="vis-escolha">
          {pavimentos.length > 0 && <label><input type="radio" name="fonte" checked={origem === "estudo"} onChange={() => trocarOrigem("estudo")} /> Planta do estudo ligado à obra</label>}
          {plantas.documentos.length > 0 && <label><input type="radio" name="fonte" checked={origem === "documento"} onChange={() => trocarOrigem("documento")} /> Projeto anexado aos documentos da obra</label>}
          <label><input type="radio" name="fonte" checked={origem === "arquivo"} onChange={() => trocarOrigem("arquivo")} /> Anexar a planta em PDF ou imagem</label>
        </div>
      </fieldset>

      {origem === "estudo" && (
        <div className="campo c12"><label htmlFor="vis-pav">Planta e pavimento</label>
          <select id="vis-pav" name="pavimento" className="entrada-texto" value={pavimento}
            onChange={(e) => { setPavimento(e.target.value); const p = pavimentos.find((x) => x.valor === e.target.value); if (p) setGrade(gradeSugerida(p.largura, p.altura)); }}>
            {pavimentos.map((p) => <option key={p.valor} value={p.valor}>{p.rotulo}</option>)}
          </select></div>
      )}
      {origem === "documento" && (
        <div className="campo c12"><label htmlFor="vis-doc">Projeto</label>
          <select id="vis-doc" className="entrada-texto" value={documento} onChange={(e) => { setDocumento(e.target.value); void lerDocumento(e.target.value); }}>
            {plantas.documentos.map((d) => <option key={d.versaoId} value={d.versaoId}>{d.titulo} ({d.arquivo})</option>)}
          </select></div>
      )}
      {origem === "arquivo" && (
        <div className="campo c12"><label htmlFor="vis-arq">Arquivo da planta</label>
          <input id="vis-arq" name="arquivoDaPlanta" type="file" className="entrada-texto" accept="application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp"
            onChange={(e) => { const a = e.target.files?.[0]; if (a) void ler(a, a.name); else setPronta(null); }} />
          <small className="ajuda">Do PDF, entra a primeira folha.</small></div>
      )}
      {origem !== "estudo" && (lendo || pronta) && (
        <div className="c12">
          {lendo ? <p className="ajuda">Lendo a planta…</p> : pronta && (
            // eslint-disable-next-line @next/next/no-img-element
            <div className="vis-previa"><img src={pronta.url} alt={`Planta: ${pronta.nome}`} /><small className="ajuda">{pronta.nome}</small></div>
          )}
        </div>
      )}

      <div className="campo c3"><label htmlFor="vis-col">Colunas da grade</label>
        <input id="vis-col" name="colunas" type="number" inputMode="numeric" className="entrada-texto" min={GRADE.colunasMin} max={GRADE.colunasMax} value={grade.colunas}
          onChange={(e) => setGrade((g) => ({ ...g, colunas: Number(e.target.value) }))} required /></div>
      <div className="campo c3"><label htmlFor="vis-lin">Linhas da grade</label>
        <input id="vis-lin" name="linhas" type="number" inputMode="numeric" className="entrada-texto" min={GRADE.linhasMin} max={GRADE.linhasMax} value={grade.linhas}
          onChange={(e) => setGrade((g) => ({ ...g, linhas: Number(e.target.value) }))} required /></div>
      <div className="campo c6"><label htmlFor="vis-data">Data da vistoria</label><input id="vis-data" name="data" type="date" className="entrada-texto" defaultValue={hoje} max={hoje} required /></div>
      <div className="campo c12"><label htmlFor="vis-obs">Observação (opcional)</label><textarea id="vis-obs" name="observacao" className="entrada-texto" rows={2} maxLength={500} /></div>
      <div className="c12 rodape-form">
        <button type="submit" className="botao botao-primario" disabled={pendente || lendo}><ClipboardCheck /> {pendente ? "Abrindo…" : "Abrir vistoria"}</button>
        <span className="ajuda">A planta e a grade ficam guardadas na vistoria e não mudam depois.</span>
      </div>
    </form>
  );
}
