import Link from "@/componentes/Ligacao";
import { Plus, Wrench } from "lucide-react";
import { dataCurta } from "@/lib/formato";
import type { Imovel } from "@/servicos/imoveis";
import type { Ator } from "@/servicos/obras";
import { listarOrdensServico, ROTULO_PRIORIDADE_OS, ROTULO_TIPO_OS, rotuloOS } from "@/servicos/ordens-servico";
import { pode } from "@/servicos/permissoes";
import { EtiquetaOS } from "../../../ordens-servico/EtiquetaOS";

export async function AbaOS({ ator, imovel: i }: { ator: Ator; imovel: Imovel }) {
  const ordens = await listarOrdensServico(ator, { imovel: i.id });
  const abertas = ordens.filter((o) => o.situacao === "aberta" || o.situacao === "em_andamento");
  const encerradas = ordens.filter((o) => !abertas.includes(o)).slice(0, 20);
  const cria = i.situacao === "ativo" && pode(ator, "os.gerenciar");
  const tabela = (lista: typeof ordens) => (
    <div className="tabela-caixa">
      <table className="tabela">
        <thead><tr><th>Ordem de serviço</th><th className="lp-opcional">Natureza</th><th className="lp-opcional">Responsável</th><th>Prazo</th><th>Situação</th></tr></thead>
        <tbody>
          {lista.map((o) => (
            <tr key={o.id}>
              <td><Link href={`/ordens-servico/${o.id}`}><span className="forte num">{rotuloOS(o)}</span> {o.titulo}</Link>{o.obraCodigo && <><br /><span className="fraco num">Obra {o.obraCodigo}</span></>}{(o.prioridade === "urgente" || o.prioridade === "alta") && <><br /><span className="fraco">Prioridade {ROTULO_PRIORIDADE_OS[o.prioridade].toLowerCase()}</span></>}</td>
              <td className="lp-opcional">{ROTULO_TIPO_OS[o.tipo]}</td>
              <td className="lp-opcional">{o.responsavelNome ?? <span className="fraco">A definir</span>}</td>
              <td className="num">{o.prazo ? dataCurta(o.prazo) : "—"}{o.atrasada && <><br /><span className="etiqueta et-vermelha">Atrasada</span></>}</td>
              <td><EtiquetaOS situacao={o.situacao} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <section className="cartao">
        <div className="cartao-cabecalho">
          <h2 className="cartao-titulo"><Wrench aria-hidden="true" /> Em aberto</h2>
          {cria && <Link href={`/ordens-servico/nova?imovel=${i.id}`} className="botao botao-primario"><Plus /> Nova ordem de serviço</Link>}
        </div>
        {abertas.length === 0 ? <p className="cartao-sub">Nenhuma ordem de serviço em aberto neste imóvel.</p> : tabela(abertas)}
      </section>
      {encerradas.length > 0 && (
        <section className="cartao">
          <h2 className="cartao-titulo">Encerradas</h2>
          {tabela(encerradas)}
          <p className="dica" style={{ marginTop: 8 }}><Link href={`/ordens-servico?imovel=${i.id}&situacao=todas`}>Ver todas na página Ordens de serviço</Link></p>
        </section>
      )}
    </div>
  );
}
