"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import { enderecoDaArea } from "@/lib/areas-civi";
import { useRouter } from "next/navigation";
import { ArrowRight, ClipboardList, Layers, PencilRuler } from "lucide-react";
import Link from "@/componentes/Ligacao";
import { BotaoEnviar } from "@/componentes/FormAcao";
import { Dica } from "@/componentes/Dica";
import { CATEGORIAS_OBRA, tipoObra, tiposDaCategoria } from "@/servicos/planta/tipos-obra";
import { FOTO_TIPO_OBRA, fotoDaCategoria } from "@/servicos/planta/imagens-catalogo";
import { temRoteiro } from "@/servicos/planta/roteiro-tipo";

type ObraOpcao = { id: string; rotulo: string };

/** Campo Obra com a marca "Orçamento livre, sem obra vinculada" logo abaixo. */
export function CampoObra({ obras, inicial }: { obras: ObraOpcao[]; inicial: string | null }) {
  const [livre, setLivre] = useState(!inicial || !obras.some((o) => o.id === inicial));
  const [obra, setObra] = useState(inicial && obras.some((o) => o.id === inicial) ? inicial : obras[0]?.id ?? "");
  const semObras = obras.length === 0;
  return (
    <div className="campo c6">
      <label htmlFor="obraId">Obra</label>
      {livre ? <input type="hidden" name="obraId" value="livre" /> : null}
      <select id="obraId" name={livre ? undefined : "obraId"} className="entrada-texto" value={livre ? "" : obra} disabled={livre} onChange={(e) => setObra(e.target.value)} required={!livre}>
        {livre && <option value="">Sem obra vinculada</option>}
        {obras.map((o) => <option key={o.id} value={o.id}>{o.rotulo}</option>)}
      </select>
      <label className="marca-livre">
        <input type="checkbox" checked={livre} disabled={semObras} onChange={(e) => setLivre(e.target.checked)} />
        <span>Orçamento livre, sem obra vinculada</span>
        <Dica texto="Para estimativas pontuais e rápidas. O orçamento fica sozinho e pode ser vinculado a uma obra ou a um imóvel depois, em BDI e dados." lado="esquerda" />
      </label>
      {livre ? <p className="faixa-livre" role="status">Orçamento livre sem obra vinculada</p>
        : <small className="ajuda">Com obra, o orçamento aparece também no imóvel da obra.</small>}
      {semObras && <small className="ajuda">Nenhuma obra aberta. O orçamento começa livre.</small>}
    </div>
  );
}

type Forma = "assunto" | "livre" | "planta";
const FORMAS: { id: Forma; nome: string; texto: string; icone: typeof Layers }[] = [
  { id: "assunto", nome: "Planilha por assunto", texto: "Escolha as partes da obra (fundação, alvenaria, pintura, instalações). Cada assunto vira uma etapa com os serviços e materiais certos.", icone: Layers },
  { id: "livre", nome: "Planilha por busca", texto: "Procure serviço ou material pelo nome ou código e escolha tipo e tamanho. Para orçamentos pontuais e rápidos.", icone: ClipboardList },
  { id: "planta", nome: "Desenho", texto: "Abre o modo construção com esta categoria e tipo. O custo aparece enquanto você desenha e vira orçamento quando pedir.", icone: PencilRuler },
];

/**
 * Vias públicas e estruturas especiais: o orçamento começa pelos serviços do tipo, com a conta por trecho.
 * O mapa continua disponível, como caminho opcional para gerar o modelo de referência.
 */
const FORMAS_POR_TRECHO: Record<Forma, { nome: string; texto: (tipo: string) => string }> = {
  assunto: { nome: "Serviços e trechos", texto: (t) => `Escolha os serviços de ${t.toLowerCase()} e informe as medidas de cada trecho. A quantidade sai na unidade de cada composição.` },
  livre: { nome: "Planilha por busca", texto: () => "Procure serviço ou material pelo nome ou código, nas bases SINAPI, SICRO e SCO-Rio." },
  planta: { nome: "Modelo pelo mapa (opcional)", texto: () => "Abre o modo construção para importar a rua e desenhar o modelo de referência. Recortar a área no mapa não gera orçamento." },
};

/** Categoria → Tipo de obra → Forma de começar, na mesma lógica do modo construção. */
export function PassosOrcamento({ tipoInicial, cancelar }: { tipoInicial: string; cancelar: string }) {
  const router = useRouter();
  const inicial = tipoObra(tipoInicial) ?? tipoObra("casa")!;
  const [categoria, setCategoria] = useState(inicial.categoria);
  const [tipo, setTipo] = useState(inicial.id);
  const [forma, setForma] = useState<Forma>("assunto");
  const tipos = useMemo(() => tiposDaCategoria(categoria), [categoria]);
  const porTrecho = temRoteiro(tipo);
  const nomeTipo = tipos.find((x) => x.id === tipo)?.nome ?? "";

  const escolherCategoria = (c: string) => { if (c === categoria) return; setCategoria(c); setTipo(tiposDaCategoria(c)[0]?.id ?? ""); };
  const abrirPlanta = () => {
    const livre = (document.querySelector('input[type="hidden"][name="obraId"]') as HTMLInputElement | null)?.value === "livre";
    const obra = livre ? "" : (document.getElementById("obraId") as HTMLSelectElement | null)?.value ?? "";
    const p = new URLSearchParams({ tipo });
    const tabela = document.querySelector<HTMLSelectElement>("#tabelaId");
    if (tabela?.value) p.set("tabela", tabela.value);
    if (obra) p.set("obra", obra);
    router.push(enderecoDaArea(`/estudos?${p.toString()}#novo-estudo`));
  };

  return (
    <div className="nv orc-passos">
      <input type="hidden" name="tipoConstrucao" value={tipo} />
      <ol className="nv-passos">
        <li>
          <h3><span>1</span> Categoria</h3>
          <div className="nv-categorias" role="radiogroup" aria-label="Categoria">
            {CATEGORIAS_OBRA.map((c) => (
              <label key={c.id} className={`nv-categoria ${c.id === categoria ? "ativo" : ""}`} title={c.resumo}>
                <input type="radio" name="categoriaOrcamento" value={c.id} checked={c.id === categoria} onChange={() => escolherCategoria(c.id)} />
                <Image className="nv-foto" src={fotoDaCategoria(c.id)} alt="" width={480} height={360} unoptimized />
                <b>{c.nome}</b>
              </label>
            ))}
          </div>
        </li>
        <li>
          <h3><span>2</span> Tipo de obra <Dica texto="Organiza os assuntos sugeridos e define o BDI inicial pelo Acórdão TCU 2.622/2013." /></h3>
          <div className="nv-tipos" role="radiogroup" aria-label="Tipo de obra">
            {tipos.map((x) => (
              <label key={x.id} className={`nv-tipo ${x.id === tipo ? "ativo" : ""}`}>
                <input type="radio" name="tipoEscolhido" value={x.id} checked={x.id === tipo} onChange={() => setTipo(x.id)} />
                {FOTO_TIPO_OBRA[x.id] && <Image className="nv-tipo-foto" src={FOTO_TIPO_OBRA[x.id]} alt="" width={80} height={64} unoptimized />}
                <span><b>{x.nome}</b><small>{x.resumo}</small></span>
              </label>
            ))}
          </div>
        </li>
        <li>
          <h3><span>3</span> Forma de começar</h3>
          <div className="nv-inicios" role="radiogroup" aria-label="Forma de começar">
            {FORMAS.map((f) => (
              <label key={f.id} className={`nv-inicio ${f.id === forma ? "ativo" : ""}`}>
                <input type="radio" name={f.id === "planta" ? "formaPlanta" : "modo"} value={f.id} checked={f.id === forma} onChange={() => setForma(f.id)} />
                <span><b><f.icone aria-hidden="true" className="orc-forma-icone" /> {porTrecho ? FORMAS_POR_TRECHO[f.id].nome : f.nome}</b><small>{porTrecho ? FORMAS_POR_TRECHO[f.id].texto(nomeTipo) : f.texto}</small></span>
              </label>
            ))}
          </div>
        </li>
      </ol>
      <div className="nav-passos">
        <Link href={cancelar} className="botao botao-neutro">Cancelar</Link>
        {forma === "planta"
          ? <button type="button" className="botao botao-primario" onClick={abrirPlanta}>Abrir o modo construção <ArrowRight /></button>
          : <BotaoEnviar enviando="Criando…">{forma === "assunto" ? (porTrecho ? "Criar e escolher os serviços" : "Criar e escolher os assuntos") : "Criar e escolher os itens"} <ArrowRight /></BotaoEnviar>}
      </div>
    </div>
  );
}
