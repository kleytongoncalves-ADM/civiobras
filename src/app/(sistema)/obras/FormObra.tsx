"use client";

import Link from "@/componentes/Ligacao";
import { useActionState } from "react";
import { Save } from "lucide-react";
import { Avisos } from "@/componentes/Avisos";
import { FORMAS_EXECUCAO, INTERVENCOES, ROTULO_FORMA, ROTULO_INTERVENCAO, ROTULO_TIPO, TIPOS_OBRA } from "@/servicos/rotulos";
import { acaoSalvarObra, type Estado } from "./acoes";

type OpcaoImovel = { id: string; nome: string; tipo: string; municipio: string; situacao: string };
type Props = { id: string | null; iniciais: Record<string, string>; cancelar: string; imoveis?: OpcaoImovel[]; imovelFixo?: OpcaoImovel | null; emAndamento?: boolean };

const TIPO_IMOVEL: Record<string, string> = { sede: "Sede", unidade: "Unidade", inspetoria: "Inspetoria", posto: "Posto" };

export function FormObra({ id, iniciais, cancelar, imoveis = [], imovelFixo, emAndamento }: Props) {
  const [estado, acao, enviando] = useActionState<Estado, FormData>(acaoSalvarObra.bind(null, id), {});
  const v = (k: string) => estado.valores?.[k] ?? iniciais[k] ?? "";
  const e = (k: string) => estado.erros?.[k];
  // Edição, campo já preenchido ou erro em um deles: os detalhes abrem sozinhos.
  const DETALHES = ["intervencao", "endereco", "latitude", "longitude", "areaM2", "extensaoM", "processoAdministrativo", "licitacao", "fonteRecurso", "convenio", "artNumero", "ordemServicoNumero", "ordemServicoData"];
  const abrirDetalhes = !!id || DETALHES.some((k) => !!e(k) || (!!v(k) && k !== "intervencao"));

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
    <form action={acao} style={{ display: "grid", gap: 18 }} key={JSON.stringify(estado.valores ?? {})}>
      <Avisos erro={estado.erro} />
      {emAndamento && <input type="hidden" name="andamento" value="1" />}

      <section className="cartao surgir" style={{ "--i": 0 } as React.CSSProperties}>
        <h2 className="cartao-titulo">Dados principais</h2>
        <div className="grade-form">
          {campo("codigo", "Código", "c4", { required: true, maxLength: 30, placeholder: "OB-2026-001" })}
          {campo("nome", "Nome da obra", "c8", { required: true, placeholder: "Reforma da Unidade de Saúde Central" })}
          <div className="campo c6">
            <label htmlFor="tipo">Tipo</label>
            <select id="tipo" name="tipo" className="entrada-texto" defaultValue={v("tipo") || "edificacao"}>
              {TIPOS_OBRA.map((t) => <option key={t} value={t}>{ROTULO_TIPO[t]}</option>)}
            </select>
            {e("tipo") && <span className="erro">{e("tipo")}</span>}
          </div>
          <div className="campo c6">
            <label htmlFor="formaExecucao">Forma de execução</label>
            <select id="formaExecucao" name="formaExecucao" className="entrada-texto" defaultValue={v("formaExecucao") || "contratada"}>
              {FORMAS_EXECUCAO.map((t) => <option key={t} value={t}>{ROTULO_FORMA[t]}</option>)}
            </select>
          </div>
          {imovelFixo ? (
            <div className="campo c12">
              <span className="rotulo-campo">Imóvel</span>
              <input type="hidden" name="imovelId" value={imovelFixo.id} />
              <p className="campo-fixo"><b>{imovelFixo.nome}</b> · {TIPO_IMOVEL[imovelFixo.tipo] ?? imovelFixo.tipo} · {imovelFixo.municipio}</p>
              <span className="dica">A obra já nasce vinculada a este imóvel.</span>
            </div>
          ) : imoveis.length > 0 && (
            <div className="campo c12">
              <label htmlFor="imovelId">Imóvel</label>
              <select id="imovelId" name="imovelId" className="entrada-texto" defaultValue={v("imovelId")} aria-invalid={!!e("imovelId")}>
                <option value="">Sem imóvel</option>
                {imoveis.filter((i) => i.situacao === "ativo" || i.id === v("imovelId")).map((i) => (
                  <option key={i.id} value={i.id}>{i.nome} · {TIPO_IMOVEL[i.tipo] ?? i.tipo} · {i.municipio}{i.situacao !== "ativo" ? " (inativo)" : ""}</option>
                ))}
              </select>
              {e("imovelId") ? <span className="erro">{e("imovelId")}</span> : <span className="dica">Sede, unidade, inspetoria ou posto atendido. Pode ficar sem imóvel e ser vinculada depois.</span>}
            </div>
          )}
          {campo("municipio", "Município", "c6")}
          {campo("uf", "UF", "c2", { maxLength: 2, placeholder: "RJ", style: { textTransform: "uppercase" } })}
          {campo("dataInicioPrevista", "Início previsto", "c2", { type: "date" })}
          {campo("dataFimPrevista", "Término previsto", "c2", { type: "date" })}
        </div>
      </section>

      <details className="cartao mais-detalhes" open={abrirDetalhes || undefined}>
        <summary><span className="cartao-titulo">Mais detalhes</span><span className="cartao-sub">Endereço, porte, processo, ART e ordem de serviço. Pode completar depois.</span></summary>
        <h3 className="mais-detalhes-titulo">Localização e porte</h3>
        <div className="grade-form">
          <div className="campo c4">
            <label htmlFor="intervencao">Intervenção</label>
            <select id="intervencao" name="intervencao" className="entrada-texto" defaultValue={v("intervencao")} aria-invalid={!!e("intervencao")}>
              <option value="">Não informada</option>
              {INTERVENCOES.map((t) => <option key={t} value={t}>{ROTULO_INTERVENCAO[t]}</option>)}
            </select>
            {e("intervencao") && <span className="erro">{e("intervencao")}</span>}
          </div>
          {campo("endereco", "Endereço", "c8", { placeholder: "Rua, número, bairro" })}
          {campo("latitude", "Latitude", "c3", { inputMode: "decimal", placeholder: "-22,906847" })}
          {campo("longitude", "Longitude", "c3", { inputMode: "decimal", placeholder: "-43,172896" })}
          {campo("areaM2", "Área (m²)", "c3", { inputMode: "decimal", dica: "Para edificações e reformas." })}
          {campo("extensaoM", "Extensão (m)", "c3", { inputMode: "decimal", dica: "Para vias, redes e muros." })}
        </div>
        <h3 className="mais-detalhes-titulo">Processo e recursos</h3>
        <div className="grade-form">
          {campo("processoAdministrativo", "Processo administrativo", "c6")}
          {campo("licitacao", "Licitação (modalidade e número)", "c6")}
          {campo("fonteRecurso", "Fonte de recurso", "c6")}
          {campo("convenio", "Convênio", "c6")}
        </div>
        <h3 className="mais-detalhes-titulo">Documentos de início</h3>
        <div className="grade-form">
          {campo("artNumero", "ART ou RRT", "c4", { placeholder: "Número do registro" })}
          {campo("ordemServicoNumero", "Ordem de serviço", "c4", { placeholder: "OS 12/2026" })}
          {campo("ordemServicoData", "Data da ordem de serviço", "c4", { type: "date" })}
        </div>
      </details>

      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
        <Link href={cancelar} className="botao botao-neutro">Cancelar</Link>
        <button className="botao botao-primario" disabled={enviando}><Save />{enviando ? "Salvando…" : id ? "Salvar alterações" : "Cadastrar obra"}</button>
      </div>
    </form>
  );
}
