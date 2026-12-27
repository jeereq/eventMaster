"""Prépare les lumières d'ambiance de la vue 3D : panoramas de Poly Haven (CC0) réduits à la largeur voulue.

    python3 lumieres.py <dossier des .hdr 1k> <dossier de sortie> [largeur]

Chaque point de sortie est la moyenne exacte de ceux qu'il remplace : l'éclairage de la salle ne change pas.
"""
import sys
from pathlib import Path

import numpy as np

NOMS = ['potsdamer_platz', 'venice_sunset', 'dikhololo_night', 'st_fagans_interior', 'empty_warehouse_01', 'kiara_1_dawn', 'lebombo']


def lire(chemin):
    brut = chemin.read_bytes()
    fin = brut.index(b'\n\n') + 2
    ligne = brut.index(b'\n', fin)
    _, h, _, w = brut[fin:ligne].split()
    h, w, at = int(h), int(w), ligne + 1
    rgbe = np.zeros((h, w, 4), np.uint8)
    for y in range(h):
        assert brut[at] == 2 and brut[at + 1] == 2, 'ligne non compressée'
        at += 4
        for c in range(4):
            x = 0
            while x < w:
                n = brut[at]
                if n > 128:
                    rgbe[y, x:x + n - 128, c] = brut[at + 1]
                    x += n - 128
                    at += 2
                else:
                    rgbe[y, x:x + n, c] = np.frombuffer(brut, np.uint8, n, at + 1)
                    x += n
                    at += 1 + n
    e = rgbe[..., 3].astype(np.float64)
    return np.where(e[..., None] > 0, (rgbe[..., :3] + 0.5) * np.exp2(e - 136)[..., None], 0)


def ecrire(chemin, image):
    h, w, _ = image.shape
    fort = image.max(-1)
    e = np.where(fort > 1e-32, np.floor(np.log2(np.maximum(fort, 1e-32))) + 1, -128)
    rgbe = np.zeros((h, w, 4), np.uint8)
    rgbe[..., :3] = np.clip(image * np.exp2(8 - e)[..., None], 0, 255)
    rgbe[..., 3] = np.where(fort > 1e-32, e + 128, 0)
    sortie = bytearray(f'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y {h} +X {w}\n'.encode())
    for y in range(h):
        sortie += bytes([2, 2, w >> 8, w & 255])
        for c in range(4):
            rang, x = rgbe[y, :, c], 0
            seul = bytearray()

            def vider():
                for i in range(0, len(seul), 128):
                    sortie.append(len(seul[i:i + 128]))
                    sortie.extend(seul[i:i + 128])
                seul.clear()

            while x < w:
                n = 1
                while x + n < w and n < 127 and rang[x + n] == rang[x]:
                    n += 1
                if n >= 4:
                    vider()
                    sortie += bytes([128 + n, int(rang[x])])
                else:
                    seul += rang[x:x + n].tobytes()
                x += n
            vider()
    chemin.write_bytes(sortie)


if __name__ == '__main__':
    entree, sortie = Path(sys.argv[1]), Path(sys.argv[2])
    largeur = int(sys.argv[3]) if len(sys.argv) > 3 else 512
    sortie.mkdir(parents=True, exist_ok=True)
    for nom in NOMS:
        image = lire(entree / f'{nom}.hdr')
        f = image.shape[1] // largeur
        petit = image.reshape(image.shape[0] // f, f, largeur, f, 3).mean((1, 3))
        ecrire(sortie / f'{nom}.hdr', petit)
        relu = lire(sortie / f'{nom}.hdr')
        print(nom, relu.shape, (sortie / f'{nom}.hdr').stat().st_size, 'lumière', round(relu.mean() / image.mean(), 4))
