# Lumières d'ambiance

Fabrique `public/lumieres/*.hdr`, les panoramas qui éclairent la vue 3D et se reflètent dans les
métaux, les verres et les vernis. Sources : [Poly Haven](https://polyhaven.com/hdris), en **CC0**.

```bash
# depuis frontend/ ; chaque source se télécharge en 1k sous le nom <nom>.hdr
#   https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/<nom>_1k.hdr
python3 scripts/lumieres/lumieres.py <dossier des sources> public/lumieres 512
```

Le moment de la journée ou la scène choisit son panorama dans `src/lib/roomEnvironmentMaps.ts`.
