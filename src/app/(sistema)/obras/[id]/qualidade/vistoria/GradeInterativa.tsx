"use client";

const LETRAS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Grade da planta para o inspetor: clicar num quadro livre escolhe o lugar do ponto; num quadro vermelho, leva ao ponto. */
export function GradeInterativa({ colunas, linhas, pontos, escolhido, aoEscolher }: {
  colunas: number; linhas: number; pontos: { numero: number; coluna: number; linha: number }[];
  escolhido: { coluna: number; linha: number } | null; aoEscolher: (q: { coluna: number; linha: number }) => void;
}) {
  const de = new Map(pontos.map((p) => [`${p.coluna}:${p.linha}`, p.numero]));
  return (
    <div className="vis-grade" role="group" aria-label="Quadros da planta">
      {Array.from({ length: linhas * colunas }, (_, i) => {
        const coluna = (i % colunas) + 1, linha = Math.floor(i / colunas) + 1;
        const nome = `${LETRAS[coluna - 1]}${linha}`;
        const n = de.get(`${coluna}:${linha}`);
        if (n) {
          return (
            <button key={i} type="button" className="vis-celula marcada" title={`Ponto ${n} · quadro ${nome}`} aria-label={`Quadro ${nome}: ponto ${n}`}
              onClick={() => document.getElementById(`ponto-${n}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}><b>{n}</b></button>
          );
        }
        const ativo = escolhido?.coluna === coluna && escolhido.linha === linha;
        return <button key={i} type="button" className={`vis-celula${ativo ? " escolhida" : ""}`} title={`Marcar ponto no quadro ${nome}`} aria-label={`Quadro ${nome}`} aria-pressed={ativo} onClick={() => aoEscolher({ coluna, linha })} />;
      })}
    </div>
  );
}
