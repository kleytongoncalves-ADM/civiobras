import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import Link from "@/componentes/Ligacao";
import { dataHora } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { obrasArquivadas } from "@/servicos/obras";
import { pode } from "@/servicos/permissoes";
import { BotaoRestaurarObra } from "../[id]/Paineis";

export const metadata: Metadata = { title: "Obras arquivadas" };

export default async function Arquivo() {
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "obra.ver_todas")) return <div className="cartao vazio"><b>Só a direção acessa as obras arquivadas</b></div>;
  const obras = await obrasArquivadas(ator);
  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo"><Link href="/obras">Obras</Link></div>
          <h1 className="titulo">Obras arquivadas</h1>
          <p className="subtitulo">Ficam fora das listas, dos painéis, do mapa e da busca. Os registros continuam guardados.</p>
        </div>
        <div className="barra-acoes"><Link href="/obras" className="botao botao-neutro" data-voltar><ArrowLeft /> Voltar</Link></div>
      </div>
      {obras.length === 0 ? <div className="cartao vazio"><b>Nenhuma obra arquivada</b></div> : (
        <div className="tabela-caixa">
          <table className="tabela">
            <thead><tr><th>Obra</th><th>Arquivada em</th><th /></tr></thead>
            <tbody>
              {obras.map((o) => (
                <tr key={o.id}>
                  <td><span className="forte num">{o.codigo}</span><br /><span className="fraco">{o.nome}</span></td>
                  <td className="num">{dataHora(new Date(o.arquivadaEm))}{o.arquivadaPor && <><br /><span className="fraco">{o.arquivadaPor}</span></>}</td>
                  <td className="dir"><BotaoRestaurarObra obraId={o.id} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
