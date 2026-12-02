import type { Metadata } from "next";
import { preconnect } from "react-dom";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { mapaObras, semaforoDoMapa } from "@/servicos/mapa";
import { MapaObras } from "./MapaObras";

export const metadata: Metadata = { title: "Mapa das obras" };

export default async function PaginaMapa() {
  // Abre a conexão com o servidor das imagens antes de o mapa pedir a primeira.
  preconnect("https://server.arcgisonline.com");
  const a = comoAtor(await exigirUsuario());
  const m = await mapaObras(a);
  // O semáforo depende do painel gerencial (mais pesado): a página não espera por ele, chega depois.
  const semaforo = m.comSemaforo ? semaforoDoMapa(a).catch(() => null) : null;
  const localizadas = m.obras.filter((o) => o.latitude != null && o.longitude != null).length;
  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">Visão geral</div>
          <h1 className="titulo">Mapa das obras</h1>
          <p className="subtitulo">{localizadas} de {m.obras.length} {m.obras.length === 1 ? "obra localizada" : "obras localizadas"}.</p>
        </div>
      </div>
      <MapaObras obras={m.obras} semaforo={semaforo} comSemaforo={m.comSemaforo} podeEditar={m.podeEditar} camadas={process.env.MAPA_CAMADAS ?? null} />
    </>
  );
}
