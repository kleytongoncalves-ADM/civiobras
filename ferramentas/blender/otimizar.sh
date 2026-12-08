#!/bin/sh
# Otimiza GLBs exportados do Blender para o site: Draco, texturas WebP 512 px (LOD1: malha a 40% e texturas 256 px).
# Mantém nomes e hierarquia dos nós (o 3D do estudo procura partes pelo nome, como _fundo, _tampa, _guia).
# Uso: ferramentas/blender/otimizar.sh <pasta de saída do Blender> <pasta de destino> CODIGO...
ORIG="$1"; DEST="$2"; shift 2
COMUM="--compress draco --texture-compress webp --join false --flatten false --palette false --instance false"
for c in "$@"; do
  npx -y @gltf-transform/cli optimize "$ORIG/$c.glb" "$DEST/$c.glb" $COMUM --texture-size 512 --simplify false >/dev/null
  npx -y @gltf-transform/cli optimize "$ORIG/$c.glb" "$DEST/${c}_lod1.glb" $COMUM --texture-size 256 --simplify-ratio 0.4 --simplify-error 0.004 >/dev/null
  echo "$c $(wc -c < "$DEST/$c.glb") $(wc -c < "$DEST/${c}_lod1.glb")"
done
