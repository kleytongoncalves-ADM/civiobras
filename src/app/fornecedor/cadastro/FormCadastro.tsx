"use client";

import Link from "@/componentes/Ligacao";
import { useActionState, useState } from "react";
import { ArrowRight, BadgeCheck, CircleAlert, Eye, EyeOff, LogIn } from "lucide-react";
import { acaoBuscarCep, acaoCadastrarFornecedor, acaoConferirCnpj, type EstadoCadastro } from "../acoes";
import { cnpjValido, cpfValido, mascaraCep, mascaraDocumento, mascaraTelefone, soDigitos } from "@/lib/documento";

type Inicial = { cnpj?: string; razaoSocial?: string; email?: string };
type Tipo = "juridica" | "fisica";
type Endereco = { cep: string; logradouro: string; numero: string; complemento: string; bairro: string; cidade: string; uf: string };

export function FormCadastro({ voltar, entrar, inicial }: { voltar: string; entrar: string; inicial: Inicial }) {
  const [estado, acao, enviando] = useActionState<EstadoCadastro, FormData>(acaoCadastrarFornecedor, {});
  const v = { documento: inicial.cnpj, razaoSocial: inicial.razaoSocial, email: inicial.email, ...(estado.valores ?? {}) } as Record<string, string | undefined>;
  const [tipo, setTipo] = useState<Tipo>(v.tipo === "fisica" ? "fisica" : "juridica");
  const [documento, setDocumento] = useState(mascaraDocumento(v.documento ?? "", tipo === "fisica" ? "cpf" : "cnpj"));
  const [razao, setRazao] = useState(v.razaoSocial ?? "");
  const [end, setEnd] = useState<Endereco>({
    cep: mascaraCep(v.cep ?? ""), logradouro: v.logradouro ?? "", numero: v.numero ?? "", complemento: v.complemento ?? "",
    bairro: v.bairro ?? "", cidade: v.cidade ?? "", uf: v.uf ?? "",
  });
  const [aviso, setAviso] = useState<{ erro?: string; jaTem?: boolean; receita?: string; inativa?: string }>({});
  const [cpfNoCnpj, setCpfNoCnpj] = useState(false);
  const [verSenha, setVerSenha] = useState(false);
  const jaTem = aviso.jaTem || estado.jaTem !== undefined;
  const erro = (k: string) => estado.erros?.[k] ? <span className="erro">{estado.erros[k]}</span> : null;
  const campo = (k: keyof Endereco) => ({
    value: end[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setEnd({ ...end, [k]: k === "uf" ? e.target.value.toUpperCase().slice(0, 2) : e.target.value }),
  });

  function trocarTipo(t: Tipo) {
    setTipo(t);
    setDocumento(mascaraDocumento(documento, t === "fisica" ? "cpf" : "cnpj"));
    setAviso({});
    setCpfNoCnpj(false);
  }

  async function conferir() {
    if (!documento) return setAviso({});
    const valido = tipo === "fisica" ? cpfValido(documento) : cnpjValido(documento);
    if (!valido) return setAviso({ erro: tipo === "fisica" ? "CPF inválido." : "CNPJ inválido." });
    const r = await acaoConferirCnpj(documento).catch(() => ({ livre: true, receita: undefined }));
    if (!r.livre) return setAviso({ jaTem: true });
    const d = r.receita;
    if (!d) return setAviso({});
    if (!d.existe) return setAviso({ erro: "Este CNPJ não consta na Receita Federal." });
    if (!d.ativa) return setAviso({ inativa: `CNPJ com situação "${d.situacao.toLowerCase()}" na Receita Federal. Só CNPJ ativo pode se cadastrar.` });
    setRazao(d.razaoSocial);
    setCpfNoCnpj(d.cpfNaRazaoSocial);
    setEnd((e) => ({
      cep: e.cep || mascaraCep(d.cep ?? ""), logradouro: e.logradouro || (d.logradouro ?? ""), numero: e.numero || (d.numero ?? ""),
      complemento: e.complemento || (d.complemento ?? ""), bairro: e.bairro || (d.bairro ?? ""), cidade: e.cidade || (d.cidade ?? ""), uf: e.uf || (d.uf ?? ""),
    }));
    setAviso({ receita: d.mei ? "CNPJ ativo na Receita Federal (MEI). Nome e endereço preenchidos." : "CNPJ ativo na Receita Federal. Nome e endereço preenchidos." });
  }

  async function buscarCep() {
    if (soDigitos(end.cep).length !== 8) return;
    const c = await acaoBuscarCep(end.cep).catch(() => null);
    if (!c) return;
    setEnd((e) => ({ ...e, logradouro: c.logradouro ?? e.logradouro, bairro: c.bairro ?? e.bairro, cidade: c.cidade ?? e.cidade, uf: c.uf ?? e.uf }));
  }

  const pj = tipo === "juridica";
  return (
    <form action={acao} className="cadastro-form">
      <input type="hidden" name="voltar" value={voltar} />
      <input type="hidden" name="tipo" value={tipo} />
      {estado.erro && <div className="aviso aviso-erro" role="alert"><CircleAlert />{estado.erro}</div>}
      {jaTem && (
        <div className="aviso aviso-info" role="status">
          <span>{pj ? "Esta empresa" : "Este CPF"} já tem cadastro. Entre com o e-mail de acesso ou use &quot;Esqueci minha senha&quot;.</span>
          <Link href={entrar} className="botao botao-primario botao-pequeno"><LogIn /> Entrar</Link>
        </div>
      )}

      <fieldset>
        <legend><i>1</i> Quem está cadastrando</legend>
        <div className="grade-form">
          <div className="campo c12" role="radiogroup" aria-label="Tipo de cadastro">
            <label>Cadastro como</label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {(["juridica", "fisica"] as Tipo[]).map((t) => (
                <button key={t} type="button" role="radio" aria-checked={tipo === t} onClick={() => trocarTipo(t)}
                  className={`botao botao-pequeno ${tipo === t ? "botao-primario" : "botao-secundario"}`}>
                  {t === "juridica" ? "Empresa (CNPJ)" : "Pessoa física (CPF)"}
                </button>
              ))}
            </div>
          </div>
          <div className="campo c5">
            <label htmlFor="c-doc">{pj ? "CNPJ" : "CPF"}</label>
            <input id="c-doc" name="documento" className="entrada-texto" inputMode="numeric" autoComplete="off" required value={documento}
              onChange={(e) => { setDocumento(mascaraDocumento(e.target.value, pj ? "cnpj" : "cpf")); setAviso({}); }} onBlur={conferir}
              placeholder={pj ? "00.000.000/0000-00" : "000.000.000-00"} />
            {aviso.erro || aviso.inativa ? <span className="erro">{aviso.erro ?? aviso.inativa}</span> : erro("documento")}
            {aviso.receita && <span className="dica"><BadgeCheck size={13} style={{ verticalAlign: -2 }} /> {aviso.receita}</span>}
          </div>
          <div className="campo c7"><label htmlFor="c-nome">Nome completo</label><input id="c-nome" name="nome" className="entrada-texto" required autoComplete="name" maxLength={120} defaultValue={v.nome} />{erro("nome")}</div>
          <div className="campo c7">
            <label htmlFor="c-razao">{pj ? "Nome da empresa" : <>Nome da empresa <small>opcional</small></>}</label>
            <input id="c-razao" name="razaoSocial" className="entrada-texto" required={pj} maxLength={160} value={razao} onChange={(e) => setRazao(e.target.value)} autoComplete="organization" />
            {erro("razaoSocial")}
          </div>
          {pj && !cpfNoCnpj && (
            <div className="campo c5">
              <label htmlFor="c-cpf">CPF do responsável</label>
              <input id="c-cpf" name="cpf" className="entrada-texto" inputMode="numeric" autoComplete="off" required defaultValue={mascaraDocumento(v.cpf ?? "", "cpf")}
                onChange={(e) => { e.target.value = mascaraDocumento(e.target.value, "cpf"); }} placeholder="000.000.000-00" />
              {erro("cpf") ?? <span className="dica">Conferido com o quadro de sócios da Receita.</span>}
            </div>
          )}
          {pj && cpfNoCnpj && <div className="campo c5"><label>CPF do responsável</label><span className="dica">Já consta no CNPJ (MEI).</span></div>}
          <div className="campo c6">
            <label htmlFor="c-tel">Telefone</label>
            <input id="c-tel" name="telefone" type="tel" className="entrada-texto" inputMode="tel" autoComplete="tel" required maxLength={15} placeholder="(21) 99999-9999"
              defaultValue={mascaraTelefone(v.telefone ?? "")} onChange={(e) => { e.target.value = mascaraTelefone(e.target.value); }} />
            {erro("telefone") ?? <span className="dica">Celular com WhatsApp, de preferência.</span>}
          </div>
        </div>
      </fieldset>

      <fieldset>
        <legend><i>2</i> Endereço</legend>
        <div className="grade-form">
          <div className="campo c4">
            <label htmlFor="c-cep">CEP</label>
            <input id="c-cep" name="cep" className="entrada-texto" inputMode="numeric" autoComplete="postal-code" required value={end.cep}
              onChange={(e) => setEnd({ ...end, cep: mascaraCep(e.target.value) })} onBlur={buscarCep} placeholder="00000-000" />
            {erro("cep")}
          </div>
          <div className="campo c8"><label htmlFor="c-log">Endereço</label><input id="c-log" name="logradouro" className="entrada-texto" required maxLength={160} autoComplete="address-line1" {...campo("logradouro")} />{erro("logradouro")}</div>
          <div className="campo c3"><label htmlFor="c-num">Número</label><input id="c-num" name="numero" className="entrada-texto" required maxLength={20} {...campo("numero")} />{erro("numero")}</div>
          <div className="campo c4"><label htmlFor="c-comp">Complemento <small>opcional</small></label><input id="c-comp" name="complemento" className="entrada-texto" maxLength={80} autoComplete="address-line2" {...campo("complemento")} /></div>
          <div className="campo c5"><label htmlFor="c-bairro">Bairro</label><input id="c-bairro" name="bairro" className="entrada-texto" required maxLength={80} {...campo("bairro")} />{erro("bairro")}</div>
          <div className="campo c9"><label htmlFor="c-cidade">Cidade</label><input id="c-cidade" name="cidade" className="entrada-texto" required autoComplete="address-level2" maxLength={80} {...campo("cidade")} />{erro("cidade")}</div>
          <div className="campo c3"><label htmlFor="c-uf">UF</label><input id="c-uf" name="uf" className="entrada-texto" required maxLength={2} autoComplete="address-level1" {...campo("uf")} />{erro("uf")}</div>
        </div>
      </fieldset>

      <fieldset>
        <legend><i>3</i> Acesso</legend>
        <div className="grade-form">
          <div className="campo c12"><label htmlFor="c-email">E-mail de acesso</label><input id="c-email" name="email" type="email" className="entrada-texto" required autoComplete="email" maxLength={160} defaultValue={v.email} />{erro("email")}</div>
          <div className="campo c6">
            <label htmlFor="c-senha">Senha</label>
            <div className="campo-senha">
              <input id="c-senha" name="senha" type={verSenha ? "text" : "password"} className="entrada-texto" required minLength={6} maxLength={10} autoComplete="new-password" />
              <button type="button" onClick={() => setVerSenha(!verSenha)} aria-label={verSenha ? "Esconder senha" : "Mostrar senha"}>{verSenha ? <EyeOff /> : <Eye />}</button>
            </div>
            {erro("senha") ?? <span className="dica">6 a 10 caracteres, com letra, número e caractere especial.</span>}
          </div>
          <div className="campo c6">
            <label htmlFor="c-senha2">Repetir senha</label>
            <input id="c-senha2" name="repetirSenha" type={verSenha ? "text" : "password"} className="entrada-texto" required minLength={6} maxLength={10} autoComplete="new-password" />
            {erro("repetirSenha")}
          </div>
        </div>
      </fieldset>

      <button className="botao botao-primario" disabled={enviando || jaTem || !!aviso.inativa} style={{ height: 48 }}>
        {enviando ? "Cadastrando…" : voltar === "/fornecedor" ? "Cadastrar e entrar" : "Cadastrar e abrir a cotação"}<ArrowRight />
      </button>
    </form>
  );
}
