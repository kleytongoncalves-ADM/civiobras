"use client";

import Link, { ManterRolagem } from "@/componentes/Ligacao";
import { rotaDaAba } from "@/lib/areas-civi";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useState, useRef, useEffect } from "react";
import {
  BarChart3, Building2, Landmark, Calculator, FileSignature, LayoutDashboard, LogOut, Menu, Moon, Plus, Search, BookOpen, Sun, X,
  type LucideIcon,
} from "lucide-react";
import { acaoSair } from "@/app/login/acoes";
import { limparAoSair } from "@/app/campo/armazenamento";
import { LogoHorizontal } from "./Logo";
import { BotaoVoltar } from "./BotaoVoltar";
import { limparRascunhos } from "./FormAcao";
import { BarraProgresso } from "./BarraProgresso";
import "./navegacao.css";
import Form from "next/form";

type Props = {
  nome: string;
  perfil: string;
  orgao: string;
  totalObras: number;
  entradas: { href: string; titulo: string; icone: React.ReactNode }[];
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
  podeVerRelatorios?: boolean;
  podeRegistrarPagamento?: boolean;
  /** Empresa que executa obras para clientes: vê Recebimentos no lugar de Pagamentos. */
  executora?: boolean;
  conversasNaoLidas?: number;
  children: React.ReactNode;
};

type Item = { rotulo: string; icone: LucideIcon; href?: string; etapa?: number; contagem?: number };
type Filho = { rotulo: string; href: string; contagem?: number };

const iniciais = (nome: string) =>
  nome.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");

export function Casca(p: Props) {
  const buscaAtual = useSearchParams();
  const caminho = rotaDaAba(usePathname(), buscaAtual.get("secao"));
  const novo = useRef<HTMLDialogElement>(null);
  const abrirNovo = caminho === "/inicio" && buscaAtual.get("novo") === "1";
  useEffect(() => {
    if (!abrirNovo) return;
    if (!novo.current?.open) novo.current?.showModal();
    const url = new URL(window.location.href);
    url.searchParams.delete("novo");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }, [abrirNovo]);
  const conta = useRef<HTMLDialogElement>(null);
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

  // Menu lateral: só os módulos. As páginas de cada módulo aparecem no menu de cima (abas do módulo).
  const so = <T,>(cond: boolean | undefined, x: T): T[] => (cond ? [x] : []);
  const opcoesConta: Filho[] = [
    { rotulo: "Minha conta", href: "/minha-conta" },
    { rotulo: "Perfil da empresa", href: "/configuracoes/empresa" },
    ...so(p.podeGerenciarUsuarios, { rotulo: "Usuários", href: "/administracao/usuarios" }),
    ...so(p.podeVerAuditoria, { rotulo: "Auditoria", href: "/administracao/auditoria" }),
  ];
  const modulos: (Item & { filhos: Filho[] })[] = [
    { rotulo: "Início", icone: LayoutDashboard, filhos: [
      { rotulo: "Início", href: "/inicio" },
      ...so(p.podeVerGerencial, { rotulo: "Painel gerencial", href: "/gerencial" }),
      { rotulo: "Mapa das obras", href: "/mapa" },
    ] },
    { rotulo: "Orçamentos", icone: Calculator, filhos: p.podeVerOrcamento ? [
      { rotulo: "Orçamentos", href: "/orcamentos" },
      { rotulo: "Cotações", href: "/cotacoes" },
      { rotulo: "Modo construção", href: "/estudos" },
    ] : [] },
    { rotulo: "Base de preços", icone: BookOpen, filhos: so(p.podeVerOrcamento, { rotulo: "Base de preços", href: "/precos" }) },
    { rotulo: "Obras", icone: Building2, contagem: p.totalObras, filhos: [
      { rotulo: "Obras", href: "/obras" },
      ...so(p.podeVerCronograma, { rotulo: "Cronograma", href: "/cronograma" }),
      ...so(p.podeVerDiario, { rotulo: "Diário de obra", href: "/diario" }),
      ...so(p.podeVerSuprimentos, { rotulo: "Suprimentos", href: "/suprimentos" }),
      ...so(p.podeVerEquipes, { rotulo: "Equipes", href: "/equipes" }),
      ...so(p.podeVerQualidade, { rotulo: "Qualidade", href: "/qualidade" }),
      ...so(p.podeVerSeguranca, { rotulo: "Segurança", href: "/seguranca" }),
      ...so(p.podeVerDocumentos, { rotulo: "Documentos", href: "/documentos" }),
    ] },
    { rotulo: "Contratos", icone: FileSignature, filhos: [
      ...so(p.podeVerContratos, { rotulo: "Contratos", href: "/contratos" }),
      ...so(p.podeVerMedicoes, { rotulo: "Medições", href: "/medicoes" }),
      ...so(p.podeVerPagamentos, { rotulo: p.executora ? "Recebimentos" : "Pagamentos", href: "/pagamentos" }),
    ] },
    { rotulo: "Relatórios", icone: BarChart3, filhos: so(p.podeVerRelatorios, { rotulo: "Relatórios", href: "/relatorios" }) },
    { rotulo: "Cadastros", icone: Landmark, contagem: p.podeVerOrcamento ? p.conversasNaoLidas : undefined, filhos: [
      ...so(p.podeVerImoveis, { rotulo: "Imóveis", href: "/imoveis" }),
      ...so(p.podeVerVeiculos, { rotulo: "Veículos", href: "/veiculos" }),
      ...so(p.podeVerOS, { rotulo: "Ordens de serviço", href: "/ordens-servico" }),
      ...so(p.podeVerContratos, { rotulo: "Empresas", href: "/contratos/empresas" }),
      ...so(p.podeVerSuprimentos, { rotulo: "Fornecedores", href: "/suprimentos/fornecedores" }),
      ...so(p.podeVerSuprimentos, { rotulo: "Materiais", href: "/suprimentos/materiais" }),
      ...so(p.podeVerOrcamento, { rotulo: "Comunicações", href: "/comunicacoes", contagem: p.conversasNaoLidas }),
    ] },
  ];
  const secoes = modulos.filter((m) => (m.filhos ?? []).length > 0).map((m) => ({ ...m, href: m.filhos[0].href }));
  // Páginas que pertencem a um módulo sem ser aba dele.
  const DA_SECAO: Record<string, string[]> = {
    "Início": ["/comecar", "/busca"],
    "Obras": ["/campo", "/inspecoes", "/nao-conformidades", "/fotos", "/pedidos", "/requisicoes"],
    "Contratos": ["/aditivos", "/apostilamentos", "/pagamentos/registrar"],
    "Cadastros": ["/cadastros"],
  };

  const ativo = (href: string) => caminho === href || caminho.startsWith(href + "/");
  // Módulo da página atual: o caminho mais específico ganha (/contratos/empresas fica em Cadastros).
  const candidatos = secoes.flatMap((m) => [...(m.filhos ?? []).map((f) => f.href), ...(DA_SECAO[m.rotulo] ?? [])].filter(ativo).map((h) => ({ m, h })));
  const moduloAtual = candidatos.sort((x, y) => y.h.length - x.h.length)[0]?.m;
  // Aba ativa: a aba cujo endereço é o mais específico entre os que batem com a página.
  const abaAtual = moduloAtual ? [...(moduloAtual.filhos ?? [])].filter((f) => ativo(f.href)).sort((x, y) => y.href.length - x.href.length)[0] : undefined;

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
          {secoes.map((sec) => {
            const esta = sec === moduloAtual;
            return (
              <Link key={sec.rotulo} href={sec.href} className={`item ${esta ? "item-ativo" : ""}`} aria-current={esta ? "page" : undefined}>
                <sec.icone />
                {sec.rotulo}
                {sec.contagem != null && sec.contagem > 0 && <span className="contagem num">{sec.contagem}</span>}
              </Link>
            );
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
          {p.entradas.length > 0 && (
            <button type="button" className="redondo redondo-destaque botao-novo" aria-label="Novo" aria-haspopup="dialog" onClick={() => novo.current?.showModal()}>
              <Plus /><span className="botao-novo-texto">Novo</span>
            </button>
          )}
          <button type="button" className="pessoa pessoa-link conta-topo" aria-haspopup="dialog" aria-label={`Conta de ${p.nome} e configurações`} onClick={() => conta.current?.showModal()}>
            <span className="avatar" aria-hidden="true">{iniciais(p.nome)}</span>
            <span className="pessoa-texto">
              <span className="pessoa-nome" style={{ display: "block" }}>{p.nome}</span>
              <span className="pessoa-perfil" style={{ display: "block" }}>{p.perfil}</span>
            </span>
          </button>
        </header>
        <dialog className="dialogo-navegacao" ref={novo} aria-labelledby="titulo-novo">
          <div>
            <h2 id="titulo-novo">O que deseja iniciar?</h2>
            <button type="button" aria-label="Fechar" onClick={() => novo.current?.close()}><X /></button>
          </div>
          {!p.entradas.length && <p role="status">Seu perfil não possui opções de cadastro neste menu.</p>}
          {p.entradas.map((e) => (
            <Link key={e.href} href={e.href} onClick={() => novo.current?.close()}>{e.icone}{e.titulo}</Link>
          ))}
        </dialog>
        <dialog className="dialogo-navegacao" ref={conta} aria-labelledby="titulo-conta">
          <div>
            <h2 id="titulo-conta">Conta e configurações</h2>
            <button type="button" aria-label="Fechar" onClick={() => conta.current?.close()}><X /></button>
          </div>
          {opcoesConta.map((o) => (
            <Link key={o.href} href={o.href} onClick={() => conta.current?.close()}>{o.rotulo}</Link>
          ))}
          <form action={acaoSair} onSubmit={aoSair}>
            <button type="submit">
              <LogOut /> Sair do sistema
            </button>
          </form>
        </dialog>
        <main className="painel" id="conteudo" tabIndex={-1}>
          <BotaoVoltar inicio="/inicio" ocultarEm={secoes.flatMap((x) => [x.href, ...(x.filhos ?? []).map((f) => f.href)])} />
          {moduloAtual && abaAtual && caminho === abaAtual.href && (moduloAtual.filhos ?? []).length > 1 && (
            <nav className="abas abas-modulo" aria-label={`Páginas de ${moduloAtual.rotulo}`}>
              {(moduloAtual.filhos ?? []).map((f) => (
                <Link key={f.href} href={f.href} className={`aba ${f === abaAtual ? "aba-ativa" : ""}`} aria-current={f === abaAtual ? "page" : undefined}>
                  {f.rotulo}
                  {f.contagem != null && f.contagem > 0 && <span className="contagem num">{f.contagem}</span>}
                </Link>
              ))}
            </nav>
          )}
          {p.children}
        </main>
      <Suspense fallback={null}><ManterRolagem /></Suspense>
      </div>
    </div>
  );
}
