# Avatars des invités

Fabrique `public/avatars/avatars.bin`, `avatars.json` et les cartes `.webp` à partir de la
bibliothèque **MakeHuman**, publiée en **CC0** (usage commercial libre, sans mention obligatoire).

## Sources à télécharger

Sur l'hébergement officiel `https://files.makehumancommunity.org`, à décompresser dans un même dossier :

| Dossier | Archive |
| --- | --- |
| `sys` | `/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip` |
| `dress01`, `suits01`, `hair01`, `hats01`, `shoes01` | `/asset_packs/<nom>/<nom>_cc0.zip` |
| `mpfb` | `/plugins/mpfb2-latest.zip` (on n'en lit que les données CC0 : corps de base, morphologies, poids du squelette) |

La paire de chaussures de `shoes01` qui n'est pas en CC0 n'est pas utilisée. Vérifier la licence
indiquée en tête de chaque fichier avant d'ajouter une pièce.

## Refaire les avatars

```bash
# depuis frontend/, avec Python 3 (numpy, Pillow) et Node
scripts/avatars/rebuild.sh <dossier des sources> <dossier de travail>
```

Moins d’une minute sur quatre cœurs. Étapes :

1. `bake.py` (avec `mhlib.py`) : morphologies, tenues ajustées au corps, peau cachée retirée, têtes, coiffures,
   foulards et toques, cartes de peau et de tissu. Les cheveux crépus, le chignon et les barbes sont des couches
   superposées autour du crâne, percées par un bruit calculé à l'affichage ; les cartes `plis-*` portent le relief des tissus.
   Les nattes sont posées une à une sur le crâne, puis tombent le long du cou, des épaules et du dos ; dans les tresses
   collées, la peau reste visible entre les rangs. Les ombres douces du visage (orbites, narines, cou sous les cheveux)
   sont calculées sur le modelé et inscrites dans les cartes `tete-*`.
   Aux emmanchures, aux coudes et au bas des vestes, l'influence des os est adoucie d'une maille à l'autre (`supple`) :
   reprise telle quelle du corps, elle sautait sous l'aisselle et la manche s'y déchirait, bras levé.
2. `simplify.mjs` : trois niveaux de détail qui partagent les mêmes sommets. Les nattes ont les leurs, écrits par
   `bake.py` : moins de points par natte, puis moins de nattes.
3. `skeleton_ts.py` : squelette au repos et empreinte des fichiers, écrits dans `src/lib/avatarSkeleton.ts`.
   L'empreinte fait partie de l'adresse des fichiers : un visiteur déjà venu ne garde pas les anciens modèles.

Les peaux d'origine couvrent le corps entier : seules les têtes et la peau visible (bras, mains, jambes)
sont exportées. Ne jamais publier les textures brutes.

Les poses sont décrites dans `src/lib/avatarPoses.ts`, la distribution des tenues dans `src/lib/avatarCasting.ts`.
