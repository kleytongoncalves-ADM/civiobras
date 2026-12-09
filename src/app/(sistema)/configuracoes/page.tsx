import { redirect } from "next/navigation";

/** Configurações abre direto na primeira página do módulo; as outras ficam no menu de cima. */
export default function Configuracoes() {
  redirect("/configuracoes/empresa");
}
