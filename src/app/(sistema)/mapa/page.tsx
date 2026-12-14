import type { Metadata } from "next";
import { preconnect } from "react-dom";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { mapaObras, semaforoDoMapa } from "@/servicos/mapa";
import { sedeDoOrgao, podeDefinirSede } from "@/servicos/deslocamento";
import { imoveisNoMapa } from "@/servicos/imoveis";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { acaoSede } from "./acoes";
import { MapaObras } from "./MapaObrasNoNavegador";
import "./mapa.css";

export const metadata: Metadata = { title: "Mapa das obras" };

export default async function PaginaMapa() {
  // Abre a conexão com o servidor das imagens antes de o mapa pedir a primeira.
  preconnect("https://server.arcgisonline.com");
  const a = comoAtor(await exigirUsuario());
  const [m, sede, imoveis] = await Promise.all([mapaObras(a), sedeDoOrgao(a), imoveisNoMapa(a)]);
  // O semáforo depende do painel gerencial (mais pesado): a página não espera por ele, chega depois.
  const semaforo = m.comSemaforo ? semaforoDoMapa(a).catch(() => null) : null;
  const localizadas = m.obras.filter((o) => o.latitude != null && o.longitude != null).length;
  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">Visão geral</div>
          <h1 className="titulo">Mapa das obras</h1>
          <p className="subtitulo">{localizadas} de {m.obras.length} {m.obras.length === 1 ? "obra localizada" : "obras localizadas"}{imoveis.length ? ` · ${imoveis.filter((i) => i.latitude != null).length} de ${imoveis.length} ${imoveis.length === 1 ? "imóvel" : "imóveis"}` : ""}.</p>
        </div>
      </div>
      {!sede && <div className="aviso aviso-info">A sede ainda não foi marcada. {podeDefinirSede(a) ? "Use Marcar a sede no mapa: clique no local ou busque pelo endereço. Com a sede marcada, o sistema calcula o deslocamento até cada obra." : "Solicite o cadastro à administração."}</div>}
      {podeDefinirSede(a) && <details className="cartao nao-imprimir" style={{ marginBlock: 12 }}>
        <summary>{sede ? "Alterar a sede pelas coordenadas" : "Informar a sede pelas coordenadas"}</summary>
        <FormAcao acao={acaoSede} className="form-linha" style={{ marginTop: 12 }}>
          <label>Latitude <input name="latitude" className="entrada-texto" inputMode="decimal" placeholder="-22,9" defaultValue={sede?.latitude} required /></label>
          <label>Longitude <input name="longitude" className="entrada-texto" inputMode="decimal" placeholder="-43,2" defaultValue={sede?.longitude} required /></label>
          <BotaoEnviar enviando="Salvando…">Salvar sede</BotaoEnviar>
        </FormAcao>
      </details>}
      <MapaObras sede={sede} imoveis={imoveis} obras={m.obras} semaforo={semaforo} comSemaforo={m.comSemaforo} podeEditar={m.podeEditar} camadas={process.env.MAPA_CAMADAS ?? null} podeSede={podeDefinirSede(a)} />
    </>
  );
}
