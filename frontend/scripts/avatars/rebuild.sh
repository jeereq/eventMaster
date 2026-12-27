#!/bin/bash
# Refait les avatars : rebuild.sh <dossier des sources> <dossier de travail>   (depuis frontend/)
set -e
SRC=$(realpath "$1"); OUT=$2; HERE=$(dirname "$(realpath "$0")"); FRONT=$(realpath "$HERE/../..")
mkdir -p "$OUT/tex" "$OUT/pub"; OUT=$(realpath "$OUT")
PARTS=(m-costume,m-smoking,m-boubou f-robe,f-evasee,f-tunique,f-tailleur f-boubou,peau,p:m-ancien p:f-jeune,p:f-fete,p:f-mure,p:m-mur p:m-jeune,p:m-barbe,f-naturel,f-afro,f-carre f-long,f-chignon,f-tresses f-foulard,m-ras,m-barbe,m-toque m-boucles,m-mur,m-ancien)
for p in "${PARTS[@]}"; do python3 "$HERE/bake.py" "$SRC" "$OUT" "$p" & done; wait
node "$HERE/simplify.mjs" "$FRONT/node_modules/three/examples/jsm/libs/meshopt_simplifier.module.js" "$OUT" "$OUT/pub"
rm -f "$OUT"/pub/*.webp; cp "$OUT"/tex/*.webp "$OUT/pub/"
rm -f "$FRONT"/public/avatars/*.webp; cp "$OUT"/pub/* "$FRONT/public/avatars/"
python3 "$HERE/skeleton_ts.py" "$OUT/squelette.json" "$FRONT/src/lib/avatarSkeleton.ts" "$FRONT/public/avatars"
