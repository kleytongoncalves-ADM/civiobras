import type { Elemento, Geometria } from "./quantitativos";
import type { Ponto } from "./geometria";
import { FUNDO_DA_LOUCA } from "./loucas";

export const NOME_CASA_EXEMPLO = "Casa de teste com piscina e garagem";

const NOMES_PAREDES: Record<string, string> = {"fundos": "Parede dos fundos", "lateral-direita": "Parede lateral direita", "suite-oeste": "Parede do quarto dos fundos (oeste)", "suite-sul": "Parede do quarto dos fundos (sul)", "suite-leste": "Parede entre quarto e hall", "banho-fundos": "Parede do banheiro dos fundos", "banho-fundos-sul": "Parede do banheiro dos fundos (sul)", "ala-oeste": "Parede dos quartos para o pátio", "ala-norte": "Parede do corredor (norte)", "quarto1-sul": "Parede entre quarto e banheiro", "banho-sul": "Parede entre banheiro e quarto da frente", "corredor": "Parede do corredor", "ala-sul": "Parede do quarto da frente (sul)", "sala-norte": "Parede da sala para o pátio", "sala-oeste": "Parede lateral da sala", "sala-frente": "Parede da frente"};

export function casaExemplo(): Geometria {
  const elementos: Elemento[] = [];
  const adicionar = (id: string, item: string, nome: string, dados: Partial<Elemento>) =>
    elementos.push({ id, item, nome, situacao: "executar", origemMedida: "estimativa", props: {}, ...dados });
  const area = (id: string, item: string, nome: string, x: number, y: number, l: number, p: number, props: Elemento["props"] = {}) =>
    adicionar(id, item, nome, { fechado: true, pontos: [[x,y],[x+l,y],[x+l,y+p],[x,y+p]], props });
  const parede = (id: string, a: Ponto, b: Ponto) =>
    adicionar(id, "parede", NOMES_PAREDES[id] ?? "Parede", { pontos: [a,b], props: { altura: 2.8, espessura: 0.15 } });
  const vao = (id: string, item: string, hospedeiro: string, posicao: number, largura: number) =>
    adicionar(id, item, item === "porta" ? "Porta" : "Janela", { hospedeiro, posicao, props: { largura } });

  // Rua na borda y=30. O pátio fica entre a ala dos quartos e o jardim lateral.
  // Pisos externos encostam na face das paredes (eixo ± 0,075 m), sem folga de terra aparecendo.
  parede("fundos",[4,1],[14,1]); parede("lateral-direita",[14,1],[14,23]);
  parede("suite-oeste",[4,1],[4,5]); parede("suite-sul",[4,5],[10,5]);
  parede("suite-leste",[10,1],[10,5]); parede("banho-fundos",[12,1],[12,3.3]); parede("banho-fundos-sul",[12,3.3],[14,3.3]);
  parede("ala-oeste",[8,5],[8,17]); parede("ala-norte",[10,5],[14,5]);
  parede("quarto1-sul",[8,9],[12,9]); parede("banho-sul",[8,12],[12,12]);
  parede("corredor",[12,5],[12,17]); parede("ala-sul",[8,17],[12,17]);
  parede("sala-norte",[2,17],[8,17]); parede("sala-oeste",[2,17],[2,23]);
  parede("sala-frente",[2,23],[14,23]);
  area("suite","piso","Quarto dos fundos",4.075,1.075,5.85,3.85,{uso:"quarto"});
  area("hall","piso","Hall da suíte",10.075,1.075,1.85,3.85);
  area("banho-suite","piso","Banheiro dos fundos",12.075,1.075,1.85,2.15,{uso:"banheiro"});
  area("hall-ligacao","piso","Acesso ao corredor",12.075,3.375,1.85,1.55);
  area("quarto1","piso","Quarto junto à piscina",8.075,5.075,3.85,3.85,{uso:"quarto"});
  area("banho","piso","Banheiro social",8.075,9.075,3.85,2.85,{uso:"banheiro"});
  area("quarto2","piso","Quarto da frente",8.075,12.075,3.85,4.85,{uso:"quarto"});
  area("circulacao","piso","Circulação",12.075,5.075,1.85,11.85,{uso:"circulacao"});
  area("sala","piso","Estar, jantar e cozinha integrados",2.075,17.075,11.85,5.85,{acabamento:"porcelanato",uso:"sala"});
  area("garagem","calcada","Garagem aberta para dois veículos",8,23.075,6,6.925);
  area("entrada","calcada","Acesso à casa",3,23.075,1.5,6.925);
  area("piscina","piscina","Piscina do pátio",3.5,7,3,8,{profundidade:1.4,sistema:"concreto"});
  area("deck-lateral","deck","Deck lateral",1,6,2.5,9);
  area("deck-frente","deck","Terraço entre sala e piscina",1,15,6.925,1.925);
  area("jardim","canteiro","Jardim junto aos quartos",6.5,7,1.425,8);
  area("jardim-frente","canteiro","Jardim da entrada",4.7,23.075,3,5.725);
  vao("entrada-social","porta","sala-frente",1.8,0.9); vao("porta-patio","porta","sala-norte",3.5,0.9);
  vao("porta-q1","porta","corredor",2.7,0.8); vao("porta-q2","porta","corredor",9,0.8);
  vao("porta-banho","porta","corredor",5.3,0.8); vao("porta-banho-fundos","porta","banho-fundos",1.3,0.8);
  vao("porta-suite","porta","suite-leste",2,0.8); vao("porta-hall","porta","banho-fundos-sul",1,0.8);
  vao("porta-fundos","porta","ala-norte",3,0.8);
  vao("janela-suite","janela","suite-sul",2,1.6); vao("janela-q1","janela","ala-oeste",2,1.5);
  vao("janela-q2","janela","ala-oeste",9.5,1.5); vao("janela-sala","janela","sala-frente",7,2);
  adicionar("tinta-sala","pintura","Pintura interna da sala", { hospedeiro:"sala-frente", face:"B", props:{cor:"#ddd3bd"} });
  // Louças com o fundo na face da parede do fundo (eixo + 0,075 m) e a frente para o banheiro.
  for (const [id,xb,xl,face] of [["social",9.0,10.4,9.075],["fundos",12.55,13.45,1.075]] as const) {
    adicionar("bacia-"+id,"bacia","Bacia sanitária",{pontos:[[xb,face+FUNDO_DA_LOUCA.bacia]],rotacao:0});
    adicionar("lavatorio-"+id,"lavatorio","Lavatório",{pontos:[[xl,face+FUNDO_DA_LOUCA.lavatorio]],rotacao:0});
  }
  return { versao:1, terreno:{nome:NOME_CASA_EXEMPLO,largura:16,profundidade:30}, elementos };
}
