import type { Metadata } from "next";
import { History, UserCog, Users } from "lucide-react";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { pode } from "@/servicos/permissoes";
import { Atalhos } from "@/componentes/Atalhos";

export const metadata: Metadata = { title: "Configurações" };

export default async function Configuracoes() {
  const ator = comoAtor(await exigirUsuario());
  const itens = [
    { href: "/administracao/usuarios", icone: Users, titulo: "Usuários", texto: "Quem acessa o sistema, com qual perfil e em quais obras.", pode: pode(ator, "usuario.gerenciar") },
    { href: "/administracao/auditoria", icone: History, titulo: "Auditoria", texto: "Registro de acessos e alterações feitas no sistema.", pode: pode(ator, "auditoria.ver") },
    { href: "/minha-conta", icone: UserCog, titulo: "Minha conta", texto: "Troca de senha e verificação em duas etapas.", pode: true },
  ].filter((e) => e.pode);
  return (
    <>
      <div className="cabecalho">
        <div>
          <h1 className="titulo">Configurações</h1>
          <p className="subtitulo">Acessos, auditoria e a sua conta.</p>
        </div>
      </div>
      <Atalhos itens={itens} vazio="" />
    </>
  );
}
