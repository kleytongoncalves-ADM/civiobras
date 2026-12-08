"use client";

import { startTransition, useActionState, useState } from "react";
import { Send } from "lucide-react";
import { Avisos } from "@/componentes/Avisos";
import { acaoResponderPonto, type Estado } from "./acoes";
import { ehPdf, prepararPlanta } from "./prepararPlanta";

const LIMITE = 3.5 * 1024 * 1024;

/** Resposta da contratada a um ponto: causa, solução e planta anexada (PDF ou imagem). */
export function ResponderPonto({ obraId, pontoId, causa, solucao, anexo }: { obraId: string; pontoId: string; causa: string | null; solucao: string | null; anexo: string | null }) {
  const [estado, enviar, pendente] = useActionState<Estado, FormData>(acaoResponderPonto.bind(null, obraId, pontoId), {});
  const [erro, setErro] = useState<string>();
  const [preparando, setPreparando] = useState(false);

  async function aoEnviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErro(undefined);
    const f = new FormData(e.currentTarget);
    const arquivo = f.get("arquivo");
    if (arquivo instanceof File && arquivo.size) {
      if (arquivo.size > LIMITE) { setErro("A planta anexada passa de 3,5 MB."); return; }
      // Do PDF, a primeira folha vira a imagem que aparece no relatório comparativo.
      if (ehPdf(arquivo, arquivo.name)) {
        setPreparando(true);
        try {
          const p = await prepararPlanta(arquivo, arquivo.name, 1600, 0.8);
          f.set("previa", p.blob, "previa.jpg");
        } catch {
          setErro("Não foi possível ler o PDF da planta. Confira o arquivo e envie de novo.");
          setPreparando(false);
          return;
        }
        setPreparando(false);
      }
    } else f.delete("arquivo");
    startTransition(() => enviar(f));
  }

  return (
    <form onSubmit={aoEnviar} className="grade-form" style={{ marginTop: 8 }}>
      {(erro ?? estado.erro ?? estado.ok) && <div className="c12"><Avisos erro={erro ?? estado.erro} ok={erro ? undefined : estado.ok} /></div>}
      <div className="campo c6"><label htmlFor={`causa-${pontoId}`}>Causa</label><textarea id={`causa-${pontoId}`} name="causa" className="entrada-texto" rows={3} maxLength={2000} defaultValue={causa ?? ""} required /></div>
      <div className="campo c6"><label htmlFor={`solucao-${pontoId}`}>Solução</label><textarea id={`solucao-${pontoId}`} name="solucao" className="entrada-texto" rows={3} maxLength={2000} defaultValue={solucao ?? ""} required /></div>
      <div className="campo c12"><label htmlFor={`planta-${pontoId}`}>Planta anexada (PDF ou imagem, até 3,5 MB)</label>
        <input id={`planta-${pontoId}`} name="arquivo" type="file" className="entrada-texto" accept="application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp" />
        {anexo && <small className="ajuda">Anexada: {anexo}. Escolha outro arquivo para trocar.</small>}</div>
      <div className="c12 rodape-form">
        <button type="submit" className="botao botao-primario botao-pequeno" disabled={pendente || preparando}><Send /> {preparando ? "Lendo a planta…" : pendente ? "Salvando…" : causa ? "Salvar alteração" : "Salvar resposta"}</button>
      </div>
    </form>
  );
}
