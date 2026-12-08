"use client";

import { useState } from "react";
import { Check, Copy, Mail, MessageCircle } from "lucide-react";
import { acaoRegistrarAvisoDaReuniao } from "./acoes";

/** Mensagem pronta da reunião: copiar, ou abrir o e-mail e o WhatsApp já preenchidos. Quem envia é a equipe. */
export function AvisoDaReuniao({ reuniaoId, assunto, texto, email, telefone, empresa }: {
  reuniaoId: string; assunto: string; texto: string; email: string | null; telefone: string | null; empresa: string;
}) {
  const [copiada, setCopiada] = useState(false);
  const fone = (telefone ?? "").replace(/\D/g, "");
  const zap = fone.length >= 10 ? (fone.length <= 11 ? `55${fone}` : fone) : "";
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiada(true);
      setTimeout(() => setCopiada(false), 1800);
    } catch { /* área de transferência bloqueada: o texto continua selecionável */ }
  };
  const abrirEmail = () => {
    void acaoRegistrarAvisoDaReuniao(reuniaoId, "email");
    window.location.href = `mailto:${email ?? ""}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(texto)}`;
  };
  const abrirWhatsapp = () => {
    void acaoRegistrarAvisoDaReuniao(reuniaoId, "whatsapp");
    window.open(`https://wa.me/${zap}?text=${encodeURIComponent(texto)}`, "_blank", "noopener");
  };
  return (
    <div className="reuniao-aviso">
      <details>
        <summary>Mensagem pronta</summary>
        <p className="reuniao-mensagem" aria-label={`Mensagem para ${empresa}`}>{texto}</p>
      </details>
      <div className="reuniao-botoes">
        <button type="button" className="botao botao-neutro botao-pequeno" onClick={copiar}>{copiada ? <><Check /> Copiada</> : <><Copy /> Copiar mensagem</>}</button>
        <button type="button" className="botao botao-neutro botao-pequeno" onClick={abrirEmail} title={email ? `Abrir o seu e-mail para ${email}` : "Abrir o seu e-mail"}><Mail /> E-mail</button>
        <button type="button" className="botao botao-neutro botao-pequeno" onClick={abrirWhatsapp} title={zap ? `Abrir conversa com ${telefone}` : "Abrir o WhatsApp"}><MessageCircle /> WhatsApp</button>
      </div>
    </div>
  );
}
