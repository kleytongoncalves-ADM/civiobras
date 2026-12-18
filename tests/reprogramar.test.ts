import { expect, it } from "vitest";
import { reprogramar, type Tarefa } from "../src/servicos/reprogramar";
import { gruposDeRuas, montarReferencia, juntarTrechos, nomesDaRede, redeViaria, ruasVisiveis, type P } from "../src/servicos/planta/rua-mapa";

const via = (id: string, eixo: P[]) => ({id, nome:"Via sem nome", eixo, selecionada:true, largura:8, faixas:2, sentidoUnico:false, origemLargura:"estimada" as const});
it("não duplica pistas invertidas nem liga vias paralelas", () => {
  const ruas = [via("1", [[0,0],[40,0]]),via("2",[[40,0],[20,0],[0,0]]),via("3",[[0,9],[40,9]]),{...via("4",[[0,14],[40,14]]),selecionada:false}];
  expect(ruasVisiveis(ruas).map(r=>r.id)).toEqual(["1","3"]);
  expect(ruas).toHaveLength(4);
  expect(juntarTrechos([[[0,0],[10,0]],[[10,0],[0,0]],[[10,0],[20,0]]])).toEqual([[[0,0],[10,0],[20,0]]]);
});
it("mantém três ramos de uma bifurcação e remove pintura no cruzamento sem nomes", () => {
  expect(juntarTrechos([[[0,0],[10,0]],[[10,0],[20,0]],[[10,0],[10,10]]])).toHaveLength(3);
  const rede = redeViaria([via("1",[[-30,0],[30,0]]),via("2",[[0,-30],[0,30]])]);
  expect(rede[0].marcas).toHaveLength(6);
  for (const {linha} of rede[0].marcas) expect(linha.every(([x])=>x<=-3.99)||linha.every(([x])=>x>=3.99)).toBe(true);
  expect(nomesDaRede(rede,1)).toHaveLength(0);
});
it("um só nome por rua e marcações interrompidas apenas na boca do T",()=>{
  const rede=redeViaria([via("1",[[-50,0],[50,0]]),via("2",[[0,0],[0,50]])].map(r=>({...r,nome:"Rua A"})));
  expect(nomesDaRede(rede,1)).toHaveLength(1);
  expect(rede[0].marcas.filter(m=>m.continua)).toHaveLength(3);
});
const tarefas:Tarefa[]=["M1","A","B","C"].map((id,i,ids)=>({id,codigo:id,nome:id,duracao:i?3:0,avancoAtual:0,atrasada:false,predecessoras:i?[{codigo:ids[i-1],tipo:"TI",defasagem:0}]:[]}));
it("arraste move sucessoras livres, respeita cadeado e não altera a base",()=>{
  expect(reprogramar(tarefas,[{id:"A",dias:2,limite:null}]).plano.prazo).toBe(11);
  const fixo=reprogramar(tarefas,[{id:"A",dias:2,limite:"B"}]);
  expect(fixo.plano.atividades.get("A")?.es).toBe(2);
  expect(fixo.plano.atividades.get("B")?.es).toBe(3);
  expect(fixo.plano.prazo).toBe(9);
  expect(tarefas[2].predecessoras[0].defasagem).toBe(0);
  expect(()=>reprogramar(tarefas,[{id:"C",dias:1,limite:"B"}])).toThrow();
  expect(()=>reprogramar(tarefas,[{id:"A",dias:-1,limite:null}])).toThrow();
});
it("não apaga a conexão no meio de uma reta nem inventa uma conversão em outro nível",()=>{
  const {ruas}=montarReferencia({modo:"area",contorno:[[0,0],[0,.01],[.01,.01],[.01,0]]},[
    {id:1,nome:"A",highway:"residential",geometria:[[.005,.001],[.005,.005],[.005,.009]]},
    {id:2,nome:"B",highway:"residential",geometria:[[.005,.005],[.009,.005]]},
    {id:3,nome:"C",highway:"residential",geometria:[[.002,.007],[.009,.007]]},
  ],{agora:"",dataOrigem:""});
  expect(gruposDeRuas(ruas).map(g=>g.length)).toEqual([2,1]);
});
