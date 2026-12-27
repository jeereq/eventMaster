#!/usr/bin/env python3
"""Teinte moyenne des textures maison → src/lib/roomSurfaceMeans.ts.

Une couleur choisie sur une matière déjà colorée ne peut pas simplement la multiplier :
bleu nuit × chêne donne du noir. Le code divise donc la couleur voulue par la teinte
moyenne de la texture (voir roomSurfaceTint.ts). Moyenne prise en lumière linéaire,
comme le fait la carte graphique.

À relancer après toute régénération : python3 scripts/textures/generate_means.py
Dépendances : numpy, pillow.
"""

from __future__ import annotations

import os

import numpy as np
from PIL import Image

HERE = os.path.dirname(__file__)
GEN = os.path.join(HERE, '..', '..', 'public', 'floors', 'gen')
OUT = os.path.join(HERE, '..', '..', 'src', 'lib', 'roomSurfaceMeans.ts')


def mean_hex(path: str) -> str:
    a = np.asarray(Image.open(path).convert('RGB').resize((256, 256), Image.BOX), dtype=np.float64) / 255
    lin = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4).reshape(-1, 3).mean(axis=0)
    srgb = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - 0.055)
    return '#%02x%02x%02x' % tuple((srgb * 255).round().astype(int))


def main() -> None:
    names = sorted(f[:-4] for f in os.listdir(GEN) if f.endswith('.jpg') and not f.endswith(('-normal.jpg', '-rough.jpg')))
    with open(OUT, 'w', encoding='utf8') as out:
        out.write('/** Teinte moyenne des textures de public/floors/gen. Fichier produit par scripts/textures/generate_means.py. */\n')
        out.write('export const SURFACE_MEANS: Readonly<Record<string, string>> = {\n')
        for name in names:
            out.write(f"  '{name}': '{mean_hex(os.path.join(GEN, name + '.jpg'))}',\n")
        out.write('};\n')
    print(f'✓ {len(names)} teintes')


if __name__ == '__main__':
    main()
