"use client";

import Link, { ManterRolagem } from "@/componentes/Ligacao";
import { usePathname } from "next/navigation";
import { Suspense, useState, useRef } from "react";
import {
  BarChart3, Building2, Landmark, Calculator, FileSignature, LayoutDashboard, LogOut, Menu, Moon, Plus, Search, Send, Settings, Sun, X,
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

  // Menu lateral: só os módulos. As páginas de cada módulo aparecem no menu de cima (abas do módulo).
  const so = <T,>(cond: boolean | undefined, x: T): T[] => (cond ? [x] : []);
  const modulos: (Item & { filhos: Filho[] })[] = [
    { rotulo: "Início", icone: LayoutDashboard, filhos: [
      { rotulo: "Início", href: "/inicio" },
      ...so(p.podeVerGerencial, { rotulo: "Painel gerencial", href: "/gerencial" }),
      { rotulo: "Mapa das obras", href: "/mapa" },
    ] },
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
    { rotulo: "Imóveis", icone: Landmark, filhos: [
      ...so(p.podeVerImoveis, { rotulo: "Imóveis", href: "/imoveis" }),
      ...so(p.podeVerVeiculos, { rotulo: "Veículos", href: "/veiculos" }),
      ...so(p.podeVerOS, { rotulo: "Ordens de serviço", href: "/ordens-servico" }),
    ] },
    { rotulo: "Orçamentos", icone: Calculator, filhos: p.podeVerOrcamento ? [
      { rotulo: "Orçamentos", href: "/orcamentos" },
      { rotulo: "Modo construção", href: "/estudos" },
      { rotulo: "Base de preços", href: "/precos" },
    ] : [] },
    { rotulo: "Cotações", icone: Send, contagem: p.conversasNaoLidas, filhos: p.podeVerOrcamento ? [
      { rotulo: "Cotações", href: "/cotacoes" },
      ...so(p.podeVerSuprimentos, { rotulo: "Fornecedores", href: "/suprimentos/fornecedores" }),
      { rotulo: "Comunicações", href: "/comunicacoes", contagem: p.conversasNaoLidas },
    ] : [] },
    { rotulo: "Contratos", icone: FileSignature, filhos: [
      ...so(p.podeVerContratos, { rotulo: "Contratos", href: "/contratos" }),
      ...so(p.podeVerMedicoes, { rotulo: "Medições", href: "/medicoes" }),
      ...so(p.podeVerPagamentos, { rotulo: p.executora ? "Recebimentos" : "Pagamentos", href: "/pagamentos" }),
      ...so(p.podeVerContratos, { rotulo: "Empresas", href: "/contratos/empresas" }),
    ] },
    { rotulo: "Relatórios", icone: BarChart3, filhos: so(p.podeVerRelatorios, { rotulo: "Relatórios", href: "/relatorios" }) },
    { rotulo: "Configurações", icone: Settings, filhos: [
      { rotulo: "Perfil da empresa", href: "/configuracoes/empresa" },
      ...so(p.podeGerenciarUsuarios, { rotulo: "Usuários", href: "/administracao/usuarios" }),
      ...so(p.podeVerAuditoria, { rotulo: "Auditoria", href: "/administracao/auditoria" }),
      { rotulo: "Minha conta", href: "/minha-conta" },
    ] },
  ];
  const secoes = modulos.filter((m) => (m.filhos ?? []).length > 0).map((m) => ({ ...m, href: m.filhos[0].href }));
  // Páginas que pertencem a um módulo sem ser aba dele.
  const DA_SECAO: Record<string, string[]> = {
    "Início": ["/comecar", "/busca"],
    "Obras": ["/campo", "/inspecoes", "/nao-conformidades", "/fotos", "/pedidos", "/requisicoes"],
    "Contratos": ["/aditivos", "/apostilamentos", "/pagamentos/registrar"],
    "Configurações": ["/configuracoes", "/cadastros"],
  };

  const ativo = (href: string) => caminho === href || caminho.startsWith(href + "/");
  // Módulo da página atual: o caminho mais específico ganha (/contratos/empresas é a aba Empresas de Contratos).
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
          {p.podeComecar && (
            <Link href="/comecar" className="redondo redondo-destaque botao-novo" aria-label="Novo: obra, obra em andamento, orçamento ou contrato" title="Nova obra, obra em andamento, orçamento ou contrato">
              <Plus /><span className="botao-novo-texto">Novo</span>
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
