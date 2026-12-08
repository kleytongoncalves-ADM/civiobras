const LETRAS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/**
 * Moldura da planta da vistoria: letras nas colunas, números nas linhas, o desenho e, por cima, a grade
 * (interativa ou parada), que vem como filho.
 */
export function QuadroDaPlanta({ colunas, linhas, proporcao, desenho, children }: {
  colunas: number; linhas: number; proporcao: number; desenho: React.ReactNode; children: React.ReactNode;
}) {
  const estilo = { "--vis-colunas": colunas, "--vis-linhas": linhas, "--vis-proporcao": proporcao } as React.CSSProperties;
  return (
    <div className="vis-rolagem" tabIndex={0}>
      <div className="vis-quadro" style={estilo}>
        <div className="vis-letras" aria-hidden>{Array.from({ length: colunas }, (_, i) => <span key={i}>{LETRAS[i]}</span>)}</div>
        <div className="vis-numeros" aria-hidden>{Array.from({ length: linhas }, (_, i) => <span key={i}>{i + 1}</span>)}</div>
        <div className="vis-planta" style={{ aspectRatio: String(proporcao) }}>
          {desenho}
          {children}
        </div>
      </div>
    </div>
  );
}

/** Grade parada, com os pontos marcados em vermelho (relatório e vistoria já concluída). */
export function GradeParada({ colunas, linhas, pontos }: { colunas: number; linhas: number; pontos: { numero: number; coluna: number; linha: number }[] }) {
  const de = new Map(pontos.map((p) => [`${p.coluna}:${p.linha}`, p.numero]));
  return (
    <div className="vis-grade">
      {Array.from({ length: linhas * colunas }, (_, i) => {
        const coluna = (i % colunas) + 1, linha = Math.floor(i / colunas) + 1;
        const n = de.get(`${coluna}:${linha}`);
        return n ? <a key={i} href={`#ponto-${n}`} className="vis-celula marcada" title={`Ponto ${n} · quadro ${LETRAS[coluna - 1]}${linha}`}><b>{n}</b></a> : <span key={i} className="vis-celula" />;
      })}
    </div>
  );
}
