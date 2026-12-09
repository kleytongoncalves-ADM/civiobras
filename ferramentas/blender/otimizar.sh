#!/bin/sh
# Otimiza GLBs exportados do Blender para o site: Draco, texturas WebP 512 px (LOD1: malha a 40% e texturas 256 px).
# Mantém nomes e hierarquia dos nós (o 3D do estudo procura partes pelo nome, como _fundo, _tampa, _guia).
# Uso: ferramentas/blender/otimizar.sh <pasta de saída do Blender> <pasta de destino> CODIGO...
# SIMPLIFICAR=nao mantém a malha inteira no _lod1 (peças que se apoiam umas nas outras: a simplificação
# tira o fundo plano do travesseiro, do colchão e das almofadas e elas passam a flutuar alguns milímetros).
ORIG="$1"; DEST="$2"; shift 2
COMUM="--compress draco --texture-compress webp --join false --flatten false --palette false --instance false"
if [ "${SIMPLIFICAR:-sim}" = "nao" ]; then LOD1="--simplify false"; else LOD1="--simplify-ratio 0.4 --simplify-error 0.004"; fi
for c in "$@"; do
  npx -y @gltf-transform/cli optimize "$ORIG/$c.glb" "$DEST/$c.glb" $COMUM --texture-size 512 --simplify false >/dev/null
  npx -y @gltf-transform/cli optimize "$ORIG/$c.glb" "$DEST/${c}_lod1.glb" $COMUM --texture-size 256 $LOD1 >/dev/null
  echo "$c $(wc -c < "$DEST/$c.glb") $(wc -c < "$DEST/${c}_lod1.glb")"
done
