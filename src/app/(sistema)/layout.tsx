import { entradasPermitidas } from "./comecar/entradas";
import { Casca } from "@/componentes/Casca";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { listarObras } from "@/servicos/obras";
import { naoLidasDoOrgao } from "@/servicos/comunicacao";
import { pode } from "@/servicos/permissoes";
import { perfilDaEmpresa } from "@/servicos/empresa";
import { ROTULO_PERFIL } from "@/servicos/rotulos";

export default async function LayoutSistema({ children, painel }: { painel: React.ReactNode; children: React.ReactNode }) {
  const u = await exigirUsuario();
  const ator = comoAtor(u);
  const [obras, conversasNaoLidas, perfil] = await Promise.all([listarObras(ator), naoLidasDoOrgao(ator).catch(() => 0), perfilDaEmpresa(ator)]);
  return (
    <Casca
      nome={u.nome}
      perfil={u.administrador ? `${ROTULO_PERFIL[u.perfil]} · Administrador` : ROTULO_PERFIL[u.perfil]}
      orgao={u.orgaoNome}
      totalObras={obras.length}
      entradas={entradasPermitidas(ator).map(({ href, titulo, icone: Icone }) => ({
        href, titulo, icone: <Icone aria-hidden="true" />,
      }))}
      podeGerenciarUsuarios={pode(ator, "usuario.gerenciar")}
      podeVerOrcamento={pode(ator, "orcamento.ver")}
      podeVerContratos={pode(ator, "contrato.ver")}
      podeVerCronograma={pode(ator, "cronograma.ver")}
      podeVerMedicoes={pode(ator, "medicao.ver")}
      // A página geral de Pagamentos é a fila do financeiro e de quem acompanha vários contratos;
      // os demais chegam aos pagamentos pela ficha do contrato (a rota continua aberta a quem vê medições).
      podeVerPagamentos={pode(ator, "medicao.ver") && ["direcao", "gestor_contrato", "financeiro", "administrativo"].includes(ator.perfil)}
      podeVerDiario={pode(ator, "diario.ver")}
      podeVerQualidade={pode(ator, "qualidade.ver")}
      podeVerSeguranca={pode(ator, "seguranca.ver")}
      podeVerSuprimentos={pode(ator, "suprimentos.ver")}
      podeVerEquipes={pode(ator, "equipes.ver")}
      podeVerVeiculos={pode(ator, "veiculo.ver")}
      podeVerOS={pode(ator, "os.ver")}
      podeVerDocumentos={pode(ator, "documentos.ver")}
      podeVerGerencial={pode(ator, "gerencial.ver")}
      executora={perfil.papel === "executora"}
      podeVerRelatorios={pode(ator, "contrato.ver") || pode(ator, "gerencial.ver")}
      podeRegistrarPagamento={pode(ator, "pagamento.registrar")}
      podeVerImoveis={pode(ator, "imovel.ver")}
      podeVerAuditoria={pode(ator, "auditoria.ver")}
      conversasNaoLidas={conversasNaoLidas}
    >
      {children}
      {painel}
    </Casca>
  );
}
