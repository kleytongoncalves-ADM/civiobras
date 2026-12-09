"use client";

import Link, { ManterRolagem } from "@/componentes/Ligacao";
import { usePathname } from "next/navigation";
import { Suspense, useState, useRef } from "react";
import {
  BookOpen, Building2, Gauge, Landmark, Calculator, CalendarRange, ClipboardCheck, FileSignature, FolderOpen, HardHat, History,
  LayoutDashboard, LogOut, Map as IconeMapa, Menu, MessagesSquare, Moon, PencilRuler, Plus, Ruler, Search, Send, Sun, Tags, Truck, Users, UsersRound, Wallet, Wrench, X, Car,
  type LucideIcon,
} from "lucide-react";
import { acaoSair } from "@/app/login/acoes";
import { limparAoSair } from "@/app/campo/armazenamento";
import { LogoHorizontal } from "./Logo";
import { BotaoVoltar } from "./BotaoVoltar";
import { limparRascunhos } from "./FormAcao";
import { BarraProgresso } from "./BarraProgresso";
import Form from "next/form";

type Props = {
  nome: string;
  perfil: string;
  orgao: string;
  totalObras: number;
  podeCriarObra: boolean;
  /** Alguma das quatro entradas (obra, obra em andamento, orçamento, contrato). */
  podeComecar: boolean;
  podeGerenciarUsuarios: boolean;
  podeVerAuditoria: boolean;
  podeVerOrcamento: boolean;
  podeVerContratos: boolean;
  podeVerCronograma: boolean;
  podeVerMedicoes: boolean;
  podeVerPagamentos?: boolean;
  podeVerDiario: boolean;
  podeVerQualidade: boolean;
  podeVerSeguranca: boolean;
  podeVerSuprimentos: boolean;
  podeVerEquipes: boolean;
  podeVerVeiculos: boolean;
  podeVerOS: boolean;
  podeVerDocumentos: boolean;
  podeVerGerencial: boolean;
  podeVerImoveis?: boolean;
  conversasNaoLidas?: number;
  children: React.ReactNode;
};

type Item = { rotulo: string; icone: LucideIcon; href?: string; etapa?: number; contagem?: number };

const iniciais = (nome: string) =>
  nome.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");

export function Casca(p: Props) {
  const caminho = usePathname();
  const [aberta, setAberta] = useState(false);

  // O tema mora no <html>, não no React: assim a tela não pisca ao carregar.
  // Ao sair, o diário de campo guardado no aparelho é limpo; o que ainda não foi enviado fica, com aviso.
  const saidaLiberada = useRef(false);
  function aoSair(e: React.FormEvent<HTMLFormElement>) {
    if (saidaLiberada.current) return;
    e.preventDefault();
    const form = e.currentTarget;
    const seguir = () => { saidaLiberada.current = true; limparRascunhos(); form.requestSubmit(); };
    limparAoSair().then((pendentes) => {
      if (pendentes > 0 && !window.confirm(`${pendentes === 1 ? "Há 1 lançamento" : `Há ${pendentes} lançamentos`} do diário de campo neste aparelho que ainda não ${pendentes === 1 ? "foi enviado" : "foram enviados"}. ${pendentes === 1 ? "Ele continua guardado" : "Eles continuam guardados"} aqui até o envio. Sair mesmo assim?`)) return;
      seguir();
    }).catch(seguir);
  }

  function alternarTema() {
    const novo = document.documentElement.dataset.tema !== "escuro";
    if (novo) document.documentElement.dataset.tema = "escuro";
    else delete document.documentElement.dataset.tema;
    try { localStorage.setItem("civiobra-tema", novo ? "escuro" : "claro"); } catch {}
  }

  const grupos: { titulo: string; itens: Item[] }[] = [
    { titulo: "Visão geral", itens: [
      { rotulo: "Início", icone: LayoutDashboard, href: "/inicio" },
      ...(p.podeVerImoveis ? [{ rotulo: "Imóveis", icone: Landmark, href: "/imoveis" }] : []),
      { rotulo: "Obras", icone: Building2, href: "/obras", contagem: p.totalObras },
      { rotulo: "Mapa das obras", icone: IconeMapa, href: "/mapa" },
      ...(p.podeVerGerencial ? [{ rotulo: "Painel gerencial", icone: Gauge, href: "/gerencial" }] : []),
    ] },
    { titulo: "Orçar", itens: [
      ...(p.podeVerOrcamento ? [
        { rotulo: "Orçamentos", icone: Calculator, href: "/orcamentos" },
        { rotulo: "Modo construção", icone: PencilRuler, href: "/estudos" },
        { rotulo: "Cotações", icone: Send, href: "/cotacoes" },
        { rotulo: "Comunicações", icone: MessagesSquare, href: "/comunicacoes", contagem: p.conversasNaoLidas },
        { rotulo: "Base de preços", icone: Tags, href: "/precos" },
      ] : []),
    ] },
    { titulo: "Contratar e medir", itens: [
      ...(p.podeVerContratos ? [{ rotulo: "Contratos", icone: FileSignature, href: "/contratos" }] : []),
      ...(p.podeVerCronograma ? [{ rotulo: "Cronograma", icone: CalendarRange, href: "/cronograma" }] : []),
      ...(p.podeVerMedicoes ? [{ rotulo: "Medições", icone: Ruler, href: "/medicoes" }] : []),
      ...(p.podeVerPagamentos ? [{ rotulo: "Pagamentos", icone: Wallet, href: "/pagamentos" }] : []),
    ] },
    { titulo: "Executar", itens: [
      ...(p.podeVerDiario ? [{ rotulo: "Diário de obra", icone: BookOpen, href: "/diario" }] : []),
      ...(p.podeVerSuprimentos ? [{ rotulo: "Suprimentos", icone: Truck, href: "/suprimentos" }] : []),
      ...(p.podeVerEquipes ? [{ rotulo: "Equipes", icone: UsersRound, href: "/equipes" }] : []),
      ...(p.podeVerOS ? [{ rotulo: "Ordens de serviço", icone: Wrench, href: "/ordens-servico" }] : []),
      ...(p.podeVerVeiculos ? [{ rotulo: "Veículos", icone: Car, href: "/veiculos" }] : []),
    ] },
    { titulo: "Controlar", itens: [
      ...(p.podeVerQualidade ? [{ rotulo: "Qualidade", icone: ClipboardCheck, href: "/qualidade" }] : []),
      ...(p.podeVerSeguranca ? [{ rotulo: "Segurança", icone: HardHat, href: "/seguranca" }] : []),
      ...(p.podeVerDocumentos ? [{ rotulo: "Documentos", icone: FolderOpen, href: "/documentos" }] : []),
    ] },
  ];
  const sistema: Item[] = [];
  if (p.podeGerenciarUsuarios) sistema.push({ rotulo: "Usuários", icone: Users, href: "/administracao/usuarios" });
  if (p.podeVerAuditoria) sistema.push({ rotulo: "Auditoria", icone: History, href: "/administracao/auditoria" });
  if (sistema.length) grupos.push({ titulo: "Sistema", itens: sistema });

  const ativo = (href: string) => caminho === href || caminho.startsWith(href + "/");

  return (
    <div className="casca">
      <a href="#conteudo" className="pular-conteudo">Ir para o conteúdo</a>
      {aberta && <div className="veu" onClick={() => setAberta(false)} aria-hidden="true" />}
      <aside className="vidro lateral" data-aberta={aberta} aria-label="Módulos do sistema">
        <div className="marca">
          <Link href="/inicio" aria-label="CiviObras, ir para o início" style={{ minWidth: 0 }}>
            <LogoHorizontal largura={172} />
            <div className="marca-sub" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginTop: 4, paddingLeft: 2 }}>{p.orgao}</div>
          </Link>
          <button className="redondo so-celular" style={{ marginLeft: "auto", width: 36, height: 36 }} onClick={() => setAberta(false)} aria-label="Fechar menu">
            <X />
          </button>
        </div>
        <nav className="lateral-rolagem" onClick={() => setAberta(false)}>
          {grupos.filter((g) => g.itens.length).map((g) => {
            const itens = g.itens.map((i) =>
                i.href ? (
                  <Link key={i.rotulo} href={i.href} className={`item ${ativo(i.href) ? "item-ativo" : ""}`} aria-current={ativo(i.href) ? "page" : undefined}>
                    <i.icone />
                    {i.rotulo}
                    {i.contagem != null && i.contagem > 0 && <span className="contagem num">{i.contagem}</span>}
                  </Link>
                ) : (
                  <span key={i.rotulo} className="item item-futuro" title="Em breve">
                    <i.icone />
                    {i.rotulo}
                    <span className="etiqueta-etapa">Em breve</span>
                  </span>
                ),
              );
            // Itens de uso raro (usuários, auditoria) ficam recolhidos; abrem sozinhos quando a página atual está ali.
            if (g.titulo === "Sistema") return (
              <details key={g.titulo} className="grupo-recolhido" open={g.itens.some((i) => i.href && ativo(i.href)) || undefined}>
                <summary className="grupo" onClick={(e) => e.stopPropagation()}>{g.titulo}</summary>
                {itens}
              </details>
            );
            return <div key={g.titulo}><div className="grupo">{g.titulo}</div>{itens}</div>;
          })}
        </nav>
      </aside>

      <div className="coluna">
        <Suspense fallback={null}><BarraProgresso /></Suspense>
      <header className="vidro topo">
          <button className="redondo so-celular" onClick={() => setAberta(true)} aria-label="Abrir menu">
            <Menu />
          </button>
          <Form action="/busca" className="busca" role="search">
            <Search />
            <input name="q" type="search" placeholder={p.podeVerImoveis ? "Buscar obra, imóvel, contrato, orçamento…" : "Buscar obra, contrato, orçamento, empresa…"} aria-label="Buscar no sistema" />
          </Form>
          <span className="espaco" style={{ flex: 1 }} />
          <button className="redondo" onClick={alternarTema} aria-label="Alternar entre tema claro e escuro" title="Tema claro ou escuro">
            <Sun className="so-tema-escuro" />
            <Moon className="so-tema-claro" />
          </button>
          {p.podeComecar && (
            <Link href="/comecar" className="redondo redondo-destaque" aria-label="Começar: nova obra, obra em andamento, orçamento ou contrato" title="Começar">
              <Plus />
            </Link>
          )}
          <Link href="/minha-conta" className="pessoa pessoa-link" title="Minha conta: senha e verificação em duas etapas">
            <span className="avatar" aria-hidden="true">{iniciais(p.nome)}</span>
            <span className="pessoa-texto">
              <span className="pessoa-nome" style={{ display: "block" }}>{p.nome}</span>
              <span className="pessoa-perfil" style={{ display: "block" }}>{p.perfil}</span>
            </span>
          </Link>
          <form action={acaoSair} onSubmit={aoSair}>
            <button className="redondo" aria-label="Sair do sistema" title="Sair">
              <LogOut />
            </button>
          </form>
        </header>
        <main className="painel" id="conteudo" tabIndex={-1}>
          <BotaoVoltar inicio="/inicio" ocultarEm={grupos.flatMap((g) => g.itens.flatMap((i) => (i.href ? [i.href] : [])))} />
          {p.children}
        </main>
      <Suspense fallback={null}><ManterRolagem /></Suspense>
      </div>
    </div>
  );
}
