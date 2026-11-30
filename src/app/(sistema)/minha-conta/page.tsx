import type { Metadata } from "next";
import QRCode from "qrcode";
import { dataCurta } from "@/lib/formato";
import { exigirUsuario } from "@/lib/sessao";
import { ROTULO_PERFIL } from "@/servicos/rotulos";
import { prepararSegundoFator, situacaoSegundoFator } from "@/servicos/segundo-fator";
import { FormAtivarSegundaEtapa, FormDesativarSegundaEtapa, FormMinhaSenha } from "./Formularios";

export const metadata: Metadata = { title: "Minha conta" };

export default async function MinhaConta({ searchParams }: { searchParams: Promise<{ ligar?: string }> }) {
  const u = await exigirUsuario();
  const { ligar } = await searchParams;
  const situacao = await situacaoSegundoFator(u.id);
  const preparo = !situacao.ativo && ligar === "1" ? await prepararSegundoFator(u.id, u.email) : null;
  const qr = preparo ? await QRCode.toDataURL(preparo.endereco, { margin: 1, width: 336, errorCorrectionLevel: "M" }) : null;
  const chave = preparo?.chave.replace(/(.{4})/g, "$1 ").trim();
  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">Minha conta</div>
          <h1 className="titulo">{u.nome}</h1>
          <p className="subtitulo">{u.email} · {ROTULO_PERFIL[u.perfil]} · {u.orgaoNome}</p>
        </div>
      </div>
      <div className="conta-grade">
        <section className="cartao" aria-labelledby="t-senha">
          <h2 id="t-senha">Senha</h2>
          <p>Troque a senha quando quiser. Depois da troca, os outros aparelhos conectados com a sua conta são desconectados.</p>
          <FormMinhaSenha />
        </section>
        <section className="cartao" aria-labelledby="t-etapas">
          <h2 id="t-etapas">Verificação em duas etapas</h2>
          {situacao.ativo ? (
            <>
              <p><span className="etiqueta et-verde">Ligada</span> desde {situacao.desde ? dataCurta(situacao.desde.toISOString().slice(0, 10)) : ""}. Ao entrar, o sistema pede a senha e o código do aplicativo autenticador.</p>
              <p>Trocou de celular? Desligue aqui e ligue de novo no aparelho novo. Sem o aparelho antigo, peça à administração do sistema para redefinir sua senha.</p>
              <FormDesativarSegundaEtapa />
            </>
          ) : preparo && qr ? (
            <>
              <ol className="conta-passos">
                <li>Abra um aplicativo autenticador no celular (Google Authenticator, Microsoft Authenticator ou outro).</li>
                <li>Leia o código abaixo com o aplicativo, ou digite a chave.</li>
                <li>Digite o código de 6 dígitos que o aplicativo mostrar.</li>
              </ol>
              <div className="conta-qr">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qr} alt="Código para ler com o aplicativo autenticador" width={168} height={168} />
                <div>
                  <div style={{ fontSize: 12.5, color: "var(--texto-suave)", marginBottom: 6 }}>Chave para digitar</div>
                  <span className="conta-chave">{chave}</span>
                </div>
              </div>
              <FormAtivarSegundaEtapa />
            </>
          ) : (
            <>
              <p>Além da senha, o sistema pede um código gerado no seu celular. Mesmo que alguém descubra a senha, não entra sem o aparelho. É opcional e recomendado para quem aprova, assina ou administra.</p>
              <div><a className="botao botao-primario" href="/minha-conta?ligar=1">Ligar verificação em duas etapas</a></div>
            </>
          )}
        </section>
      </div>
    </>
  );
}
