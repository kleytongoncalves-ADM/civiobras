import type { conteudoDoImovel } from "@/servicos/imoveis";

export type ConteudoImovel = Awaited<ReturnType<typeof conteudoDoImovel>>;
