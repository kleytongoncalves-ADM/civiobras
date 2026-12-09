# Modelos 3D do modo construção (Blender)

Scripts que geram as peças de `public/biblioteca-3d/modelos/`. Rodam dentro do Blender (4.x ou 5.x).

1. Copie esta pasta para `~/Documents/CiviObras 3D/scripts/` (os scripts procuram a biblioteca nesse caminho).
2. Opcional: texturas escaneadas em `~/Documents/CiviObras 3D/materiais/` (sem elas, os materiais de textura ficam em cor lisa).
3. No Blender, rode um script de peças, por exemplo `exec(open(r"<pasta>/loucas_v2.py", encoding="utf-8").read())`.
4. Os GLB saem em `~/Documents/CiviObras 3D/saida/`.

- `esquadrias_v2.py`: portas e janelas de madeira.
- `esquadrias_v3.py`: portas, janelas e portões de alumínio e de ferro.
- `loucas_v2.py`: bacia com caixa acoplada, lavatório com coluna, lavatório inox e quadro de distribuição.
- `moveis_v1.py`: móveis de referência do 3D do estudo (MOB-REF-001 a 019: camas, criado-mudo, guarda-roupas de 1,20/1,60/2,00 m, sofá, mesa de centro, rack com TV, mesa com 4 cadeiras, bancadas com cuba de 1,20/1,50/1,80 m, fogão, geladeira, tanque, máquina de lavar, box 0,90 × 0,90 e carro). Mesmas medidas de `moveis3d.ts`; origem no centro da base, frente para -Y.
- `esgoto_v1.py`: poços de visita de esgoto (HID-DRN-030 pré-moldado Ø 1,00 m, SINAPI 98410; HID-DRN-031 tijolo Ø 0,80 m, 97980; HID-DRN-032 tijolo Ø 1,20 m, 97988).
- `tachas_v1.py`: tachas refletivas bidirecional (PAV-SIN-005, SICRO 5219605) e monodirecional (PAV-SIN-006, 5219612).
- `otimizar.sh`: depois de exportar, gera o GLB do site e o `_lod1` (Draco, WebP 512/256 px) sem juntar nem renomear os nós.

Também roda sem o Blender aberto: `pip install bpy==5.3.1` (Python 3.13) e execute o script com `python`, lendo os materiais da mesma pasta.
- `detector_apoio.py`: confere cada peça de um GLB: ligada ao chão (ou à parede, nas louças e no box) por contato, peça mole (travesseiro, colchão, edredom, assento do sofá) com a face de baixo apoiada, e nenhuma peça entrando em outra além dos encaixes de fabricação listados. Uso: `python3.13 detector_apoio.py saida.json saida/MOB-REF-001.glb ...`. Rodar antes de exportar móveis e louças novos; o esperado é 0 problemas.
