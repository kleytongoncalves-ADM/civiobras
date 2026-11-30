/** Dado que só a empresa responsável pode informar. Fica marcado até ser preenchido. */
export function Falta({ o }: { o: string }) {
  return <span className="legal-falta" title={o}>[INFORMAÇÃO NÃO ENCONTRADA]</span>;
}
