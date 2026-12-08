/**
 * O que falta para ligar cada canal de envio automático (e-mail e WhatsApp).
 * Conta pura: a tela mostra a lista e o serviço usa a mesma regra para liberar o envio de teste.
 */

export type QuemResolve = "plataforma" | "orgao";
export type ItemDoCanal = { chave: string; titulo: string; feito: boolean; detalhe: string; quem: QuemResolve };

export type SituacaoEmail = {
  chaveResend: boolean; remetente: boolean;
  emailCorporativo: string | null; emailValidado: boolean; codigoPendente: boolean; emailAutomatico: boolean;
};

export function itensDoEmail(s: SituacaoEmail): ItemDoCanal[] {
  return [
    {
      chave: "chave", quem: "plataforma", feito: s.chaveResend, titulo: "Chave do Resend na hospedagem",
      detalhe: s.chaveResend ? "Cadastrada." : "Cadastrar a variável RESEND_API_KEY na hospedagem e publicar de novo.",
    },
    {
      chave: "remetente", quem: "plataforma", feito: s.remetente, titulo: "Remetente na hospedagem",
      detalhe: s.remetente ? "Cadastrado." : "Cadastrar a variável EMAIL_REMETENTE com um endereço do domínio verificado no Resend.",
    },
    {
      chave: "corporativo", quem: "orgao", feito: !!s.emailCorporativo, titulo: "E-mail corporativo do órgão",
      detalhe: s.emailCorporativo ?? "Informar o e-mail que recebe as respostas dos fornecedores.",
    },
    {
      chave: "validacao", quem: "orgao", feito: s.emailValidado, titulo: "Validação do e-mail",
      detalhe: s.emailValidado ? "E-mail validado." : s.codigoPendente ? "Código enviado. Digitar os 6 dígitos." : "Confirmar o e-mail com o código de 6 dígitos.",
    },
    {
      chave: "automatico", quem: "orgao", feito: s.emailAutomatico, titulo: "Envio automático",
      detalhe: s.emailAutomatico ? "Ligado: os convites saem assim que a solicitação é enviada." : "Ligar o envio automático.",
    },
  ];
}

export type SituacaoWhatsapp = { numeroId: string | null; comChave: boolean; modelo: string | null; ligado: boolean };

export function itensDoWhatsapp(s: SituacaoWhatsapp): ItemDoCanal[] {
  return [
    {
      chave: "numero", quem: "orgao", feito: !!s.numeroId, titulo: "Identificador do número",
      detalhe: s.numeroId ? `Informado (${s.numeroId}).` : "Informar o identificador do número corporativo, que aparece no app da Meta.",
    },
    {
      chave: "chave", quem: "orgao", feito: s.comChave, titulo: "Chave de acesso permanente",
      detalhe: s.comChave ? "Guardada." : "Colar a chave de acesso permanente gerada na Meta.",
    },
    {
      chave: "modelo", quem: "orgao", feito: !!s.modelo, titulo: "Modelo de mensagem aprovado",
      detalhe: s.modelo ? `Informado (${s.modelo}).` : "Informar o nome do modelo aprovado pela Meta, com 4 campos.",
    },
    {
      chave: "automatico", quem: "orgao", feito: s.ligado, titulo: "Envio automático",
      detalhe: s.ligado ? "Ligado: os avisos de novas cotações saem pelo WhatsApp." : "Marcar o envio de avisos pelo WhatsApp e salvar.",
    },
  ];
}

export const faltando = (itens: ItemDoCanal[]) => itens.filter((i) => !i.feito);

/** Frase curta do estado do canal, para o topo da lista. */
export function resumoDoCanal(itens: ItemDoCanal[]): string {
  const n = faltando(itens).length;
  if (n === 0) return "Canal ligado. Nada falta.";
  return n === 1 ? "Falta 1 item para ligar." : `Faltam ${n} itens para ligar.`;
}

/** O teste de e-mail só depende do serviço da plataforma; o do WhatsApp, dos três dados da Meta. */
export const podeTestarEmail = (s: Pick<SituacaoEmail, "chaveResend" | "remetente">) => s.chaveResend && s.remetente;
export const podeTestarWhatsapp = (s: SituacaoWhatsapp) => !!s.numeroId && s.comChave && !!s.modelo;

export function motivoSemTesteEmail(s: Pick<SituacaoEmail, "chaveResend" | "remetente">): string | null {
  if (podeTestarEmail(s)) return null;
  const f = [!s.chaveResend && "a chave do Resend", !s.remetente && "o remetente"].filter(Boolean).join(" e ");
  return `O teste fica disponível quando ${f} ${!s.chaveResend && !s.remetente ? "estiverem cadastrados" : !s.chaveResend ? "estiver cadastrada" : "estiver cadastrado"} na hospedagem.`;
}

export function motivoSemTesteWhatsapp(s: SituacaoWhatsapp): string | null {
  if (podeTestarWhatsapp(s)) return null;
  const f = [!s.numeroId && "o identificador do número", !s.comChave && "a chave de acesso", !s.modelo && "o modelo"].filter(Boolean) as string[];
  const lista = f.length > 1 ? `${f.slice(0, -1).join(", ")} e ${f[f.length - 1]}` : f[0];
  return `O teste fica disponível depois de salvar ${lista}.`;
}
