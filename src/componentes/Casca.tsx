"use client";

import Link, { ManterRolagem } from "@/componentes/Ligacao";
import { usePathname } from "next/navigation";
import { Suspense, useState, useRef } from "react";
import {
  BarChart3, Building2, Calculator, ChevronDown, FileSignature, FolderOpen, LayoutDashboard, LogOut, Menu, Moon, Plus, Search, Send, Settings, Sun, Wallet, X,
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
type Secao = Item & { href: string; filhos?: Filho[] };

const iniciais = (nome: string) =>
  nome.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");

export function Casca(p: Props) {
  const caminho = usePathname();
  const [aberta, setAberta] = useState(false);
  // Seções abertas ou fechadas pela setinha; sem escolha, abre a seção da página atual.
  const [escolha, setEscolha] = useState<Record<string, boolean>>({});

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

  // Nove seções. Cada uma abre os seus atalhos quando a página atual está nela.
  const secoes: Secao[] = [
    { rotulo: "Visão geral", icone: LayoutDashboard, href: "/inicio", filhos: [
      ...(p.podeVerGerencial ? [{ rotulo: "Painel gerencial", href: "/gerencial" }] : []),
      { rotulo: "Mapa das obras", href: "/mapa" },
      ...(p.podeComecar ? [{ rotulo: "Começar", href: "/comecar" }] : []),
    ] },
    { rotulo: "Obras", icone: Building2, href: "/obras", contagem: p.totalObras, filhos: [
      ...(p.podeVerCronograma ? [{ rotulo: "Cronograma", href: "/cronograma" }] : []),
      ...(p.podeVerDiario ? [{ rotulo: "Diário de obra", href: "/diario" }] : []),
      ...(p.podeVerSuprimentos ? [{ rotulo: "Suprimentos", href: "/suprimentos" }] : []),
      ...(p.podeVerEquipes ? [{ rotulo: "Equipes", href: "/equipes" }] : []),
      ...(p.podeVerQualidade ? [{ rotulo: "Qualidade", href: "/qualidade" }] : []),
      ...(p.podeVerSeguranca ? [{ rotulo: "Segurança", href: "/seguranca" }] : []),
      ...(p.podeVerDocumentos ? [{ rotulo: "Documentos", href: "/documentos" }] : []),
      ...(p.podeVerOS ? [{ rotulo: "Ordens de serviço", href: "/ordens-servico" }] : []),
    ] },
    ...(p.podeVerOrcamento ? [{ rotulo: "Orçamentos", icone: Calculator, href: "/orcamentos", filhos: [
      { rotulo: "Modo construção", href: "/estudos" },
      { rotulo: "Base de preços", href: "/precos" },
    ] }, { rotulo: "Cotações e fornecedores", icone: Send, href: "/cotacoes", contagem: p.conversasNaoLidas, filhos: [
      ...(p.podeVerSuprimentos ? [{ rotulo: "Fornecedores", href: "/suprimentos/fornecedores" }] : []),
      { rotulo: "Comunicações", href: "/comunicacoes", contagem: p.conversasNaoLidas },
    ] }] : []),
    ...(p.podeVerContratos || p.podeVerMedicoes ? [{ rotulo: "Contratos", icone: FileSignature, href: p.podeVerContratos ? "/contratos" : "/medicoes", filhos: [
      ...(p.podeVerContratos && p.podeVerMedicoes ? [{ rotulo: "Medições", href: "/medicoes" }] : []),
    ] }] : []),
    ...(p.podeVerPagamentos ? [{ rotulo: "Controle financeiro", icone: Wallet, href: "/pagamentos", filhos: [
      { rotulo: p.executora ? "Recebimentos" : "Pagamentos", href: "/pagamentos" },
      ...(p.podeRegistrarPagamento ? [{ rotulo: p.executora ? "Registrar recebimento" : "Registrar pagamento", href: "/pagamentos/registrar" }] : []),
    ] }] : []),
    ...(p.podeVerRelatorios ? [{ rotulo: "Relatórios", icone: BarChart3, href: "/relatorios" }] : []),
    { rotulo: "Cadastros", icone: FolderOpen, href: "/cadastros", filhos: [
      ...(p.podeVerImoveis ? [{ rotulo: "Imóveis", href: "/imoveis" }] : []),
      ...(p.podeVerContratos ? [{ rotulo: "Empresas", href: "/contratos/empresas" }] : []),
      ...(p.podeVerVeiculos ? [{ rotulo: "Veículos", href: "/veiculos" }] : []),
    ] },
    { rotulo: "Configurações", icone: Settings, href: "/configuracoes", filhos: [
      ...(p.podeGerenciarUsuarios ? [{ rotulo: "Usuários", href: "/administracao/usuarios" }] : []),
      ...(p.podeVerAuditoria ? [{ rotulo: "Auditoria", href: "/administracao/auditoria" }] : []),
      { rotulo: "Perfil da empresa", href: "/configuracoes/empresa" },
      { rotulo: "Minha conta", href: "/minha-conta" },
    ] },
  ];
  // Páginas que pertencem a uma seção sem estar na lista de atalhos.
  const DA_SECAO: Record<string, string[]> = {
    "/obras": ["/campo", "/inspecoes", "/nao-conformidades", "/fotos", "/pedidos", "/requisicoes"],
    "/contratos": ["/aditivos", "/apostilamentos"],
    "/cadastros": ["/imoveis", "/contratos/empresas", "/veiculos"],
  };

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
          {secoes.map((sec) => {
            const filhos = sec.filhos ?? [];
            // A seção mais específica ganha: /contratos/empresas é de Cadastros, não de Contratos.
            const casa = (h: string) => ativo(h) && !secoes.some((o) => o !== sec && (o.filhos ?? []).some((f) => f.href.length > h.length && ativo(f.href)));
            const daPagina = casa(sec.href) || filhos.some((f) => ativo(f.href)) || (DA_SECAO[sec.href] ?? []).some((h) => ativo(h));
            const aberta = escolha[sec.rotulo] ?? daPagina;
            const propria = casa(sec.href) && !filhos.some((f) => ativo(f.href));
            const idSub = `sub-${sec.href.replace(/\W+/g, "-")}`;
            return (
              <div key={sec.rotulo} className={filhos.length ? "secao-menu" : undefined}>
                <Link href={sec.href} className={`item ${propria ? "item-ativo" : daPagina ? "item-aberto" : ""}`} aria-current={propria ? "page" : undefined}>
                  <sec.icone />
                  {sec.rotulo}
                  {sec.contagem != null && sec.contagem > 0 && <span className="contagem num">{sec.contagem}</span>}
                </Link>
                {filhos.length > 0 && (
                  <button type="button" className="seta-secao" aria-expanded={aberta} aria-controls={idSub}
                    aria-label={`${aberta ? "Fechar" : "Abrir"} opções de ${sec.rotulo}`}
                    onClick={(e) => { e.stopPropagation(); setEscolha((x) => ({ ...x, [sec.rotulo]: !aberta })); }}>
                    <ChevronDown data-aberta={aberta} />
                  </button>
                )}
                {aberta && filhos.length > 0 && (
                  <div className="subitens" id={idSub}>
                    {filhos.map((f) => {
                      const esta = ativo(f.href) && !filhos.some((g) => g !== f && g.href.length > f.href.length && ativo(g.href));
                      return (
                        <Link key={f.href} href={f.href} className={`subitem ${esta ? "subitem-ativo" : ""}`} aria-current={esta ? "page" : undefined}>
                          {f.rotulo}
                          {f.contagem != null && f.contagem > 0 && <span className="contagem num">{f.contagem}</span>}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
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
          {p.children}
        </main>
      <Suspense fallback={null}><ManterRolagem /></Suspense>
      </div>
    </div>
  );
}
