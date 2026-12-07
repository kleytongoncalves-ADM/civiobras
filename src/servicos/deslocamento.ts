import { comContexto, ErroDeRegra } from "../lib/db";
import { ctxCampo, obraNoAcesso, uuid } from "./campo";
import { localValido } from "./mapa";
import type { Ator } from "./obras";
import { normalizarAnp } from "./precos-anp";
import { SemPermissao } from "./permissoes";

export type Local = { latitude: number; longitude: number };
export type Rota = { km: number; minutos: number; voltaKm: number | null; voltaMinutos: number | null; corredor?: Local[] };
export const podeDefinirSede = (a: Ator) => a.perfil === "direcao" || !!a.administrador;

/** Sede marcada no órgão; sem ela, o imóvel do tipo sede que já tem local (`nome` diz qual). */
export async function sedeDoOrgao(a: Ator): Promise<(Local & { nome?: string }) | null> {
  const sede = await comContexto(ctxCampo(a), async (c) => {
    const { rows: [s] } = await c.query(
      "select sede_latitude::float8 as latitude, sede_longitude::float8 as longitude from orgao where id = $1", [a.orgaoId],
    );
    return s?.latitude != null && s.longitude != null ? s as Local : null;
  });
  if (sede) return sede;
  const { sedeEntreImoveis } = await import("./imoveis");
  return sedeEntreImoveis(a.orgaoId, a.id);
}

export async function definirSede(a: Ator, local: Local) {
  if (!podeDefinirSede(a)) throw new SemPermissao();
  if (!localValido(local.latitude, local.longitude)) throw new ErroDeRegra("Informe as coordenadas da sede no Brasil.");
  await comContexto(ctxCampo(a), (c) => c.query(
    "update orgao set sede_latitude = $2, sede_longitude = $3 where id = $1", [a.orgaoId, local.latitude, local.longitude],
  ));
}

export type EnderecoDaSede = { nome: string; latitude: number; longitude: number };

/** Endereços que combinam com o texto, para marcar a sede sem digitar coordenadas. Só pontos no Brasil. */
export async function enderecosParaSede(a: Ator, termo: string): Promise<EnderecoDaSede[]> {
  if (!podeDefinirSede(a)) throw new SemPermissao();
  const { buscarEndereco } = await import("./mapa-ruas");
  return (await buscarEndereco(String(termo ?? "")))
    .filter((x) => localValido(x.lat, x.lon))
    .map((x) => ({ nome: x.nome, latitude: Math.round(x.lat * 1e6) / 1e6, longitude: Math.round(x.lon * 1e6) / 1e6 }));
}

export async function rotaDaObra(a: Ator, obraId: string): Promise<Rota> {
  if (!uuid(obraId)) throw new ErroDeRegra("Obra não encontrada.");
  const [sede, obra] = await Promise.all([
    sedeDoOrgao(a),
    comContexto(ctxCampo(a), async (c) => {
      await obraNoAcesso(c, a, obraId);
      const { rows: [local] } = await c.query("select latitude::float8 as latitude, longitude::float8 as longitude from obra where id = $1", [obraId]);
      return local as Local | undefined;
    }),
  ]);
  if (!sede) throw new ErroDeRegra("Cadastre a sede antes de calcular o trajeto.");
  if (obra?.latitude == null || obra.longitude == null) throw new ErroDeRegra("Marque o local da obra antes de calcular o trajeto.");
  const base = process.env.ROTAS_OSRM_URL;
  if (!base) throw new ErroDeRegra("O cálculo automático de rotas ainda não está configurado.");
  const coordenada = (p: Local) => `${p.longitude},${p.latitude}`;
  const buscar = async (de: Local, para: Local) => {
    try {
      const url = `${base.replace(/\/$/, "")}/route/v1/driving/${coordenada(de)};${coordenada(para)}?overview=simplified&geometries=geojson`;
      const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(6500) });
      if (!res.ok) return null;
      const json = await res.json();
      const r = json.code === "Ok" ? json.routes?.[0] : null;
      return r && Number.isFinite(r.distance) && r.distance >= 0 && Number.isFinite(r.duration) && r.duration >= 0
        ? {
            km: r.distance / 1000, minutos: r.duration / 60,
            corredor: Array.isArray(r.geometry?.coordinates)
              ? r.geometry.coordinates.slice(0, 5000).flatMap((coord: unknown) => {
                  if (!Array.isArray(coord) || !localValido(coord[1], coord[0])) return [];
                  return [{ latitude: coord[1] as number, longitude: coord[0] as number }];
                }) as Local[]
              : undefined,
          } : null;
    } catch { return null; }
  };
  const [ida, volta] = await Promise.all([buscar(sede, obra), buscar(obra, sede)]);
  if (!ida) throw new ErroDeRegra("Não foi possível obter uma rota rodoviária. Tente novamente.");
  return { km: ida.km, minutos: ida.minutos, ...(ida.corredor ? { corredor: ida.corredor } : {}), voltaKm: volta?.km ?? null, voltaMinutos: volta?.minutos ?? null };
}

export type PostoAnp = { cnpj: string; posto: string; municipio: string; endereco: string; coleta: string; preco: number; fonte: string; distanciaKm?: number };

export function distanciaDoCorredor(posto: Local, percurso: Local[]): number {
  let menor = Infinity;
  const longitudeKm = 111.32 * Math.cos(posto.latitude * Math.PI / 180);
  const relativo = (p: Local) => [(p.longitude - posto.longitude) * longitudeKm, (p.latitude - posto.latitude) * 110.57];
  for (let i = 1; i < percurso.length; i++) {
    const [ax, ay] = relativo(percurso[i - 1]);
    const [bx, by] = relativo(percurso[i]);
    const dx = bx - ax, dy = by - ay;
    const comprimento2 = dx * dx + dy * dy;
    const t = comprimento2 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / comprimento2)) : 0;
    menor = Math.min(menor, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return menor;
}

export async function postosDaObra(a: Ator, obraId: string, corredor: Local[] = []): Promise<PostoAnp[]> {
  if (!uuid(obraId)) throw new ErroDeRegra("Obra não encontrada.");
  return comContexto(ctxCampo(a), async (c) => {
    await obraNoAcesso(c, a, obraId);
    const { rows: [l] } = await c.query(
      `select o.municipio as destino, o.uf as "ufDestino", g.municipio as origem, g.uf as "ufOrigem"
         from obra o join orgao g on g.id = o.orgao_id where o.id = $1`, [obraId]);
    if (!l) return [];
    const temRota = corredor.length > 1;
    const lats = corredor.map((p) => p.latitude);
    const lons = corredor.map((p) => p.longitude);
    const caixa = temRota ? [Math.min(...lats) - 0.03, Math.max(...lats) + 0.03, Math.min(...lons) - 0.04, Math.max(...lons) + 0.04] : [null, null, null, null];
    const { rows } = await c.query<PostoAnp & { latitude: number | null; longitude: number | null; naObra: boolean }>(
      `select * from (
        select distinct on (cnpj) cnpj, posto, municipio, endereco, coleta::text, preco::float8 as preco, fonte, latitude, longitude,
               (uf = $1 and municipio_busca = $2) as "naObra"
          from anp_gasolina
         where coleta >= current_date - 90
           and ((uf = $1 and municipio_busca = $2) or (uf = $3 and municipio_busca = $4)
             or (latitude between $5 and $6 and longitude between $7 and $8))
         order by cnpj, coleta desc
      ) postos order by coleta desc, municipio, posto limit 6000`,
      [l.ufDestino, normalizarAnp(l.destino ?? ""), l.ufOrigem, normalizarAnp(l.origem ?? ""), ...caixa]);
    // Ordem: mais perto da rota; sem rota, primeiro o município da obra, depois a coleta mais recente e o menor preço.
    return rows.flatMap<PostoAnp & { naObra: boolean }>(({ latitude, longitude, ...p }) => {
      if (!temRota || latitude == null || longitude == null) return [{ ...p, distanciaKm: undefined }];
      const distanciaKm = distanciaDoCorredor({ latitude, longitude }, corredor);
      return distanciaKm <= 3 ? [{ ...p, distanciaKm }] : [];
    }).sort((x, y) => (x.distanciaKm ?? Infinity) - (y.distanciaKm ?? Infinity)
      || Number(y.naObra) - Number(x.naObra)
      || y.coleta.localeCompare(x.coleta)
      || x.preco - y.preco)
      .slice(0, 20).map(({ naObra: _, ...p }) => p);
  });
}
