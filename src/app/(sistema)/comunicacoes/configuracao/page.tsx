import type { Metadata } from "next";
import { CircleCheck, CircleDashed, Mail, MessageCircle } from "lucide-react";
import { faltando, itensDoEmail, itensDoWhatsapp, motivoSemTesteEmail, motivoSemTesteWhatsapp, resumoDoCanal, type ItemDoCanal } from "@/lib/canais-envio";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { obterConfig } from "@/servicos/comunicacao";
import { pode } from "@/servicos/permissoes";
import { FormCodigo, FormEmailCorporativo, FormLigarEmail, FormTesteEmail, FormTesteWhatsapp, FormWhatsapp } from "./Formularios";

export const metadata: Metadata = { title: "Envio automático · Comunicações" };
export const dynamic = "force-dynamic";

const Estado = ({ ligado, texto }: { ligado: boolean; texto: string }) => (
  <span className={`config-estado ${ligado ? "ligado" : ""}`}>{ligado ? <CircleCheck /> : <CircleDashed />}{texto}</span>
);

const QUEM = { plataforma: "Administração do CiviObras", orgao: "Administrador do órgão" } as const;

/** Lista do que falta para ligar o canal: cada linha diz o que é, o estado e quem resolve. */
function OQueFalta({ itens, children }: { itens: ItemDoCanal[]; children?: (chave: string) => React.ReactNode }) {
  const n = faltando(itens).length;
  return (
    <div className="config-falta">
      <p className={`config-falta-resumo ${n === 0 ? "pronto" : ""}`}><b>O que falta para ligar</b><span>{resumoDoCanal(itens)}</span></p>
      <ol className="config-passos">
        {itens.map((i) => (
          <li key={i.chave} className={i.feito ? "feito" : "falta"}>
            <span className="config-item-cabeca">
              {i.feito ? <CircleCheck aria-hidden /> : <CircleDashed aria-hidden />}
              <b>{i.titulo}</b>
              <span className={`config-item-estado ${i.feito ? "feito" : ""}`}>{i.feito ? "Feito" : "Falta"}</span>
            </span>
            <span className={i.feito ? "" : "fraco"}>{i.detalhe}{!i.feito && <> <i className="config-item-quem">Quem resolve: {QUEM[i.quem]}.</i></>}</span>
            {children?.(i.chave)}
          </li>
        ))}
      </ol>
    </div>
  );
}

export default async function Configuracao() {
  const u = await exigirUsuario();
  const a = comoAtor(u);
  const c = await obterConfig(a);
  const admin = pode(a, "usuario.gerenciar");
  const email = { chaveResend: c.servicoChave, remetente: c.servicoRemetente, emailCorporativo: c.emailCorporativo, emailValidado: c.emailValidado, codigoPendente: c.codigoPendente, emailAutomatico: c.emailAutomatico };
  const whatsapp = { numeroId: c.whatsappNumeroId, comChave: c.whatsappComChave, modelo: c.whatsappModelo, ligado: c.whatsappAutomatico };
  return (
    <div className="grade">
      <div className="aviso aviso-info">
        <span>Por padrão, nada é enviado sozinho: a equipe abre o próprio e-mail ou WhatsApp com a mensagem pronta e decide se envia. O envio automático é opcional e vale para todo o órgão.</span>
      </div>

      <div className="forn-colunas">
        <section className="cartao">
          <div className="config-cabeca"><span className="convidar-icone"><Mail /></span><div><h2 className="cartao-titulo">E-mail automático</h2><Estado ligado={c.emailAutomatico} texto={c.emailAutomatico ? "Ligado" : "Desligado"} /></div></div>
          <p className="cartao-sub">Convites e lembretes de prazo saem pelo CiviObras em nome do órgão. A resposta do fornecedor vai para o e-mail corporativo validado.</p>
          <OQueFalta itens={itensDoEmail(email)}>
            {(chave) => !admin ? null
              : chave === "corporativo" && c.servicoEmail ? <FormEmailCorporativo email={c.emailCorporativo} nome={c.emailNome} />
              : chave === "validacao" && c.codigoPendente ? <FormCodigo />
              : chave === "automatico" && c.emailValidado ? <FormLigarEmail ligado={c.emailAutomatico} />
              : null}
          </OQueFalta>
          {admin && <FormTesteEmail sugerido={c.emailCorporativo ?? u.email} bloqueio={motivoSemTesteEmail(email)} />}
        </section>

        <section className="cartao">
          <div className="config-cabeca"><span className="convidar-icone"><MessageCircle /></span><div><h2 className="cartao-titulo">WhatsApp automático</h2><Estado ligado={c.whatsappAutomatico} texto={c.whatsappAutomatico ? "Ligado" : "Desligado"} /></div></div>
          <p className="cartao-sub">Pela API oficial da Meta (WhatsApp Business Platform), com o número corporativo do órgão. Só recebem os fornecedores que autorizaram avisos por WhatsApp na área deles.</p>
          <OQueFalta itens={itensDoWhatsapp(whatsapp)} />
          {admin ? (
            <>
              <FormWhatsapp numeroId={c.whatsappNumeroId} modelo={c.whatsappModelo} comChave={c.whatsappComChave} ligado={c.whatsappAutomatico} />
              <FormTesteWhatsapp bloqueio={motivoSemTesteWhatsapp(whatsapp)} />
            </>
          ) : null}
          <details className="cot-historico" style={{ marginTop: 14 }}>
            <summary>O que é preciso na Meta</summary>
            <ol>
              <li>Conta no Meta Business Suite com a empresa verificada.</li>
              <li>Um número de celular dedicado, que não esteja em uso no WhatsApp comum.</li>
              <li>Em developers.facebook.com, um app do tipo Empresa com o produto WhatsApp. Ali aparecem o identificador do número e a chave de acesso permanente (usuário do sistema).</li>
              <li>Um modelo de mensagem aprovado, em português, com 4 campos: órgão, título da cotação, prazo e link.</li>
            </ol>
            <p className="fraco">A Meta cobra por conversa iniciada pela empresa.</p>
          </details>
        </section>
      </div>
      {!admin && <p className="fraco" style={{ fontSize: 13 }}>Só o administrador do órgão altera estas configurações.</p>}
    </div>
  );
}
