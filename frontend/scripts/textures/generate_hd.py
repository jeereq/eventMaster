#!/usr/bin/env python3
"""Versions 2048 px des grandes surfaces vues de près (public/floors/gen/x-2k.webp + x-2k-normal.webp).

Mêmes générateurs, mêmes graines et même dessin que les fichiers 1024 px : seules les
fréquences que 1024 px ne pouvait pas porter sont nouvelles (voir `filtered_noise`).
Le contrôle final réduit chaque image à 1024 px et la compare au fichier d'origine.

Format retenu après mesure (même image d’essai, chêne en lames 2048 px) : WebP 100 Ko, KTX2 ETC1S 630 Ko,
KTX2 UASTC 1,8 Mo, sans compter 250 Ko de décodeur KTX2.

Ne sont produits que les motifs calculés posés à 1,6 m ou plus par répétition : les autres ont
déjà plus de 700 px par mètre, et les matières issues de photos de 400 à 700 px n'ont pas de
détail à gagner. Écartés après essai : gazons et prairie (2 Mo chacun), époxy menthe (0,8 Mo) et
pavés en éventail (les teintes des pavés ne tombent pas aux mêmes places). Garder la liste HD égale à HD_TEXTURES dans src/lib/roomTextureDetail.ts.

Usage (depuis frontend/) :
  python3 scripts/textures/generate_hd.py               # tout
  python3 scripts/textures/generate_hd.py wall- oak     # seulement les noms contenant ces mots
Dépendances : numpy, pillow, scipy.
"""

from __future__ import annotations

import os
import sys
from multiprocessing import Pool

os.environ['TEXTURE_SCALE'] = '2'

import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402

import generate_surfaces  # noqa: E402
import generate_textures  # noqa: E402

HD = [
    # Bois
    'parquet-oak-herringbone', 'oak-planks', 'wood-rustic', 'wood-blonde', 'wood-charcoal',
    'herringbone-honey', 'herringbone-grey', 'herringbone-greige',
    # Pierres, marbres, coulés
    'marble-veined', 'marble-calacatta', 'marble-gold-shard', 'marble-checker', 'epoxy-grey',
    'terrazzo-classic', 'terrazzo-venetian', 'concrete', 'concrete-polished',
    'travertine', 'limestone-slabs', 'stone-tile', 'flagstone', 'brick-pavers',
    # Textiles
    'carpet-navy', 'carpet-red', 'carpet-neutral',
    # Extérieur
    'sand', 'dirt',
    # Murs
    'wall-plaster', 'wall-limewash', 'wall-tadelakt', 'wall-concrete', 'wall-stone', 'wall-slate',
]

JOBS = {**generate_textures.JOBS, **generate_surfaces.JOBS}


def run(name: str) -> str:
    (albedo, height), strength = JOBS[name]()
    generate_textures.save(name, albedo, height, strength)
    out = generate_textures.OUT
    hd = os.path.join(out, f'{name}-2k.webp')
    small = np.asarray(Image.open(hd).convert('RGB').resize((1024, 1024), Image.BOX), dtype=np.float64)
    ref = np.asarray(Image.open(os.path.join(out, f'{name}.jpg')).convert('RGB'), dtype=np.float64)
    blur = lambda a: a.reshape(128, 8, 128, 8, 3).mean(axis=(1, 3))  # noqa: E731
    a, b = blur(small), blur(ref)
    corr = np.corrcoef(a.ravel(), b.ravel())[0, 1]
    kb = [os.path.getsize(p) // 1024 for p in (hd, os.path.join(out, f'{name}-2k-normal.webp'))]
    return f'{name:26s} couleur {kb[0]:4d} Ko  relief {kb[1]:4d} Ko  teinte {np.abs(a.mean((0, 1)) - b.mean((0, 1))).max():4.1f}/255  dessin {corr:.3f}'


def main(filters: list[str]) -> None:
    names = [n for n in HD if not filters or any(f in n for f in filters)]
    with Pool(4) as pool:
        for line in pool.imap_unordered(run, names):
            print(line, flush=True)


if __name__ == '__main__':
    main(sys.argv[1:])
