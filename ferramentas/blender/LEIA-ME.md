# Modelos 3D do modo construção (Blender)

Scripts que geram as peças de `public/biblioteca-3d/modelos/`. Rodam dentro do Blender (4.x ou 5.x).

1. Copie esta pasta para `~/Documents/CiviObras 3D/scripts/` (os scripts procuram a biblioteca nesse caminho).
2. Opcional: texturas escaneadas em `~/Documents/CiviObras 3D/materiais/` (sem elas, os materiais de textura ficam em cor lisa).
3. No Blender, rode um script de peças, por exemplo `exec(open(r"<pasta>/loucas_v2.py", encoding="utf-8").read())`.
4. Os GLB saem em `~/Documents/CiviObras 3D/saida/`.

- `esquadrias_v2.py`: portas e janelas de madeira.
- `esquadrias_v3.py`: portas, janelas e portões de alumínio e de ferro.
- `loucas_v2.py`: bacia com caixa acoplada, lavatório com coluna, lavatório inox e quadro de distribuição.
