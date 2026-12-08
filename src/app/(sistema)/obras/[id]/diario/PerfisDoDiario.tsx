import { Users } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { dataHora } from "@/lib/formato";
import type { ConfiguracaoDoDiario } from "@/servicos/campo";
import { nomesDosPerfis, PERFIL_FIXO, PERFIS_DO_DIARIO } from "@/servicos/perfis-do-diario";
import { ROTULO_PERFIL } from "@/servicos/rotulos";
import { acaoPerfisDoDiario } from "../../../diario/acoes";

/**
 * Quem preenche o diário desta obra e quem dá o visto. Fica recolhido: a obra nasce no padrão do sistema
 * e só a direção ou um administrador muda. A assinatura do diário não entra aqui.
 */
export function PerfisDoDiario({ obraId, cfg }: { obraId: string; cfg: ConfiguracaoDoDiario }) {
  return (
    <details className="diario-perfis" id="quem-preenche" data-padrao={cfg.padrao ? "sim" : "nao"}>
      <summary>
        <Users aria-hidden />
        <span className="diario-perfis-titulo">
          <b>Quem preenche e quem dá o visto</b>
          <small>Preenchem: {nomesDosPerfis(cfg.preenchem)}. Visto: {nomesDosPerfis(cfg.visto)}.</small>
        </span>
        <span className={`etiqueta ${cfg.padrao ? "et-neutra" : "et-azul"}`}>{cfg.padrao ? "Padrão do sistema" : "Definido para esta obra"}</span>
      </summary>
      <div className="diario-perfis-corpo">
        {cfg.podeConfigurar ? (
          <FormAcao acao={acaoPerfisDoDiario.bind(null, obraId)}>
            <div className="diario-perfis-rolagem">
              <table className="tabela tabela-compacta diario-perfis-tabela">
                <thead><tr><th>Perfil</th><th className="diario-perfis-marca">Preenche o diário</th><th className="diario-perfis-marca">Dá o visto</th></tr></thead>
                <tbody>
                  {PERFIS_DO_DIARIO.map((p) => {
                    const fixo = p === PERFIL_FIXO;
                    return (
                      <tr key={p}>
                        <td>{ROTULO_PERFIL[p]}{fixo && <small className="fraco"> · sempre</small>}</td>
                        <td className="diario-perfis-marca">
                          <input type="checkbox" name="preenchem" value={p} defaultChecked={cfg.preenchem.includes(p)} disabled={fixo} aria-label={`${ROTULO_PERFIL[p]} preenche o diário`} />
                        </td>
                        <td className="diario-perfis-marca">
                          <input type="checkbox" name="visto" value={p} defaultChecked={cfg.visto.includes(p)} disabled={fixo} aria-label={`${ROTULO_PERFIL[p]} dá o visto`} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="ajuda">Vale para os próximos lançamentos. Diário já assinado ou com visto fica como está. Só participa quem tem vínculo com a obra. A assinatura continua com a direção, o engenheiro responsável e a contratada.</p>
            <div className="diario-perfis-botoes">
              <BotaoEnviar className="botao botao-primario botao-pequeno" enviando="Salvando…">Salvar</BotaoEnviar>
              {!cfg.padrao && <BotaoEnviar name="padrao" value="1" className="botao botao-texto botao-pequeno" enviando="Voltando…">Voltar ao padrão do sistema</BotaoEnviar>}
            </div>
          </FormAcao>
        ) : (
          <>
            <dl className="diario-perfis-lista">
              <div><dt>Preenchem o diário</dt><dd>{nomesDosPerfis(cfg.preenchem)}</dd></div>
              <div><dt>Dão o visto</dt><dd>{nomesDosPerfis(cfg.visto)}</dd></div>
            </dl>
            <p className="ajuda">Só a direção ou um administrador altera. A assinatura continua com a direção, o engenheiro responsável e a contratada.</p>
          </>
        )}
        {cfg.alteradoEm && <p className="fraco diario-perfis-rodape">Última alteração: {dataHora(cfg.alteradoEm)}{cfg.alteradoPor ? `, por ${cfg.alteradoPor}` : ""}. As mudanças ficam na linha do tempo da obra.</p>}
      </div>
    </details>
  );
}
