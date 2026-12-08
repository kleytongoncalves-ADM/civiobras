"use client";

import { useEffect, useRef, useState } from "react";
import { MapPinPlus } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { rotuloDoQuadro } from "@/servicos/vistoria-grade";
import { acaoMarcarPonto } from "./acoes";
import { GradeInterativa } from "./GradeInterativa";
import { QuadroDaPlanta } from "./QuadroDaPlanta";

type Quadro = { coluna: number; linha: number };
const GRAVIDADES = [["leve", "Leve", 15], ["moderada", "Moderada", 7], ["grave", "Grave", 3]] as const;

/**
 * Grade da planta para o inspetor. O desenho (planta técnica ou imagem) vem pronto do servidor;
 * aqui ficam o quadro escolhido e o formulário do ponto.
 */
export function MarcarPontos({ obraId, vistoriaId, colunas, linhas, proporcao, pontos, responsavel, desenho }: {
  obraId: string; vistoriaId: string; colunas: number; linhas: number; proporcao: number; pontos: { numero: number; coluna: number; linha: number }[]; responsavel: string;
  desenho: React.ReactNode;
}) {
  const [quadro, setQuadro] = useState<Quadro | null>(null);
  const caixa = useRef<HTMLDivElement>(null);
  // Ponto gravado: o quadro escolhido passa a vermelho e o formulário fecha.
  const aberto = quadro && !pontos.some((p) => p.coluna === quadro.coluna && p.linha === quadro.linha) ? quadro : null;
  useEffect(() => {
    if (!aberto) return;
    caixa.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    caixa.current?.querySelector<HTMLTextAreaElement>("textarea")?.focus({ preventScroll: true });
  }, [aberto]);

  return (
    <>
      <QuadroDaPlanta colunas={colunas} linhas={linhas} proporcao={proporcao} desenho={desenho}>
        <GradeInterativa colunas={colunas} linhas={linhas} pontos={pontos} escolhido={aberto} aoEscolher={setQuadro} />
      </QuadroDaPlanta>
      <p className="vis-legenda"><span><i /> Clique no quadro onde está o problema</span><span><i className="lg-marcado" /> Ponto marcado</span></p>
      <div ref={caixa}>
        {aberto && (
          <FormAcao key={`${aberto.coluna}:${aberto.linha}`} acao={acaoMarcarPonto.bind(null, obraId, vistoriaId)} className="grade-form" style={{ marginTop: 14 }}>
            <input type="hidden" name="coluna" value={aberto.coluna} />
            <input type="hidden" name="linha" value={aberto.linha} />
            <div className="c12"><h3 className="cartao-titulo" style={{ fontSize: 15 }}>Ponto no quadro {rotuloDoQuadro(aberto.coluna, aberto.linha)}</h3></div>
            <div className="campo c12"><label htmlFor="pt-desc">Problema encontrado</label><textarea id="pt-desc" name="descricao" className="entrada-texto" rows={3} maxLength={2000} required /></div>
            <div className="campo c4"><label htmlFor="pt-grav">Gravidade</label>
              <select id="pt-grav" name="gravidade" className="entrada-texto" defaultValue="moderada">
                {GRAVIDADES.map(([v, r, d]) => <option key={v} value={v}>{r} · prazo de {d} dias</option>)}
              </select></div>
            <div className="campo c8"><label htmlFor="pt-resp">Responsável pela correção</label><input id="pt-resp" name="responsavel" className="entrada-texto" defaultValue={responsavel} maxLength={160} required /></div>
            <div className="c12 rodape-form">
              <BotaoEnviar enviando="Marcando…"><MapPinPlus /> Marcar ponto</BotaoEnviar>
              <button type="button" className="botao botao-texto" onClick={() => setQuadro(null)}>Desistir</button>
              <span className="ajuda">O ponto abre uma não conformidade. A foto é anexada em seguida, no próprio ponto.</span>
            </div>
          </FormAcao>
        )}
      </div>
    </>
  );
}
