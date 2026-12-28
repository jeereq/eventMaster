#!/usr/bin/env python3
"""Vraies surfaces photographiées → public/floors/gen (couleur, relief, rugosité, versions 2048 px).

Remplace les motifs calculés les plus reconnaissables (bois, briques, pierres, bétons, gazons…)
par des relevés photo CC0 (domaine public, usage commercial autorisé, sans mention obligatoire) :
Poly Haven (polyhaven.com) et ambientCG (ambientcg.com). Sources par matière : `SURFACES`.

Chaque photo garde l’adresse, le fil et la teinte moyenne de la matière qu’elle remplace : les
salles déjà enregistrées et les couleurs choisies ne changent pas, seule la matière devient vraie.
- `teinte` : moyenne visée (celle de l’ancienne texture, sauf mention) ;
- l’occlusion du relevé est fondue dans la couleur (joints et creux plus profonds, sans 4e carte) ;
- les grandes taches de lumière sont adoucies (`aplat`), sinon la répétition se voit de loin ;
- la rugosité réelle est recentrée sur ROUGH_MEAN, comme les cartes calculées.

Usage (depuis frontend/) :
  python3 scripts/textures/photo_surfaces.py [nom…]      # sans nom : toutes
  python3 scripts/textures/generate_means.py             # ensuite : teintes moyennes
Les fichiers d’origine sont gardés dans $TEXTURE_SOURCES (par défaut /tmp/textures-photo).
Dépendances : numpy, pillow, scipy, curl.
"""

from __future__ import annotations

import io
import os
import subprocess
import sys
import zipfile
from multiprocessing import Pool

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'floors', 'gen')
SOURCES = os.environ.get('TEXTURE_SOURCES', '/tmp/textures-photo')
ROUGH_MEAN = 0.8  # = GENERATED_ROUGHNESS_MEAN (src/lib/roomWebGLMaterials.ts)
# Poids maximal des fichiers (Ko) : une salle se charge aussi sur un réseau mobile.
MAX_KB = {'color': 300, 'normal': 190, 'hd': 620, 'hd-normal': 420}


def s(src: str, teinte: str, *, tourne: bool = False, sat: float = 1.0, contraste: float = 1.0, aplat: float = 0.5,
      ao: float = 0.5, relief: float = 1.0, hd: bool = True, apres=None) -> dict:
    return dict(src=src, teinte=teinte, tourne=tourne, sat=sat, contraste=contraste, aplat=aplat, ao=ao, relief=relief, hd=hd, apres=apres)


# ───────────────────────── retouches après étalonnage ─────────────────────────

def joints(n: int, largeur: float = 0.0024, force: float = 0.42):
    """Joints fins d’un dallage `n` × `n` sur une pierre photographiée d’un seul tenant."""
    def run(rgb, nrm, rough):
        size = rgb.shape[0]
        c = (np.arange(size) + 0.5) / size * n
        d = np.abs(c - np.round(c)) / n
        line = np.clip(1.5 - d / largeur, 0, 1)
        m = np.maximum(line[:, None], line[None, :])
        rgb = rgb * (1 - force * m[..., None])
        nrm = nrm.copy()
        side = np.sign(c - np.round(c))
        nrm[..., 0] += -0.35 * (line * side)[None, :]
        nrm[..., 1] += 0.35 * (line * side)[:, None]
        return rgb, nrm, rough + 0.25 * m
    return run


def rayures(bandes: int = 4, ecart: float = 0.13):
    """Pelouse tondue : bandes claires et foncées (le sens de coupe), bords légèrement irréguliers."""
    def run(rgb, nrm, rough):
        size = rgb.shape[0]
        x = (np.arange(size) + 0.5) / size
        rng = np.random.default_rng(5)
        wob = gaussian_filter(rng.normal(size=(size, size)), size / 90, mode='wrap')
        wob = wob / wob.std() * 0.006
        band = np.tanh(np.sin(2 * np.pi * (x[None, :] + wob) * bandes / 2) * 5)
        return rgb * (1 + ecart * band[..., None]), nrm, rough
    return run


def mosaique(n: int):
    """Même photo répétée `n` × `n` dans le fichier (motif posé très large)."""
    def run(rgb, nrm, rough):
        size = rgb.shape[0]
        def rep(a):
            step = size // n
            small = np.stack([np.asarray(Image.fromarray(a[..., i].astype(np.float32)).resize((step, step), Image.LANCZOS)) for i in range(a.shape[-1])], -1) if a.ndim == 3 else np.asarray(Image.fromarray(a.astype(np.float32)).resize((step, step), Image.LANCZOS))
            return np.tile(small, (n, n, 1) if a.ndim == 3 else (n, n))
        return rep(rgb), rep(nrm), rep(rough)
    return run


def nuances(graine: int, force: float = 0.06):
    """Herbe vivante : plages un peu plus claires ou plus jaunes, sans raccord visible."""
    def run(rgb, nrm, rough):
        size = rgb.shape[0]
        rng = np.random.default_rng(graine)
        def tache(rayon):
            n = gaussian_filter(rng.normal(size=(size // 8, size // 8)), size / 8 / rayon, mode='wrap')
            n = np.asarray(Image.fromarray(np.tile(n, (3, 3)).astype(np.float32)).resize((size * 3, size * 3), Image.BICUBIC))[size:2 * size, size:2 * size]
            return (n / n.std())[..., None]
        clair = 1 + force * (0.7 * tache(22) + 0.5 * tache(48))
        jaune = force * 0.6 * tache(30) * np.array([0.8, 0.15, 0.0])
        return np.clip(rgb * np.clip(clair + jaune, 0.55, 1.6), 0, 1), nrm, rough
    return run


def fleurs(graine: int, nombre: int, couleurs: list[tuple[float, float, float]], taille: float = 0.0022):
    """Petites fleurs semées dans l’herbe : pétales clairs, cœur jaune, sans grille visible."""
    def run(rgb, nrm, rough):
        size = rgb.shape[0]
        rgb = rgb.copy()
        rng = np.random.default_rng(graine)
        yy, xx = np.mgrid[-12:13, -12:13]
        for _ in range(nombre):
            cx, cy = rng.integers(0, size, 2)
            r = taille * size * rng.uniform(0.7, 1.35)
            a = np.arctan2(yy, xx) + rng.uniform(0, 6.3)
            d = np.hypot(xx, yy) / r
            petals = np.clip((1.15 + 0.35 * np.cos(5 * a) - d) * r / 1.1, 0, 1)
            heart = np.clip((0.42 - d) * r / 1.0 + 0.5, 0, 1)
            col = np.array(couleurs[rng.integers(len(couleurs))]) * rng.uniform(0.8, 1.0)
            iy, ix = (cy + yy) % size, (cx + xx) % size
            shade = np.clip(1.35 - d * 0.35, 0.6, 1)[..., None]
            patch = rgb[iy, ix] * (1 - petals[..., None]) + col * shade * petals[..., None]
            rgb[iy, ix] = patch * (1 - heart[..., None]) + np.array([0.62, 0.38, 0.03]) * heart[..., None]
        return rgb, nrm, rough
    return run


def suite(*etapes):
    def run(*maps):
        for etape in etapes:
            maps = etape(*maps)
        return maps
    return run


# ph:… = Poly Haven, acg:… = ambientCG. En commentaire : taille réelle du relevé.
SURFACES: dict[str, dict] = {
    # Bois
    'oak-planks': s('ph:wood_floor', '#b18352', tourne=True, contraste=1.35, ao=0.8),  # 2,00 m
    'wood-blonde': s('acg:WoodFloor051', '#c3ab88', sat=0.8),  # 1,90 m
    'wood-rustic': s('ph:wood_floor_worn', '#643e1d'),  # 2,00 m
    'wood-charcoal': s('ph:dark_wooden_planks', '#4a4640'),  # 2,00 m
    'deck-ipe': s('ph:plank_flooring_04', '#6c3c23', tourne=True),  # 2,00 m
    'parquet-oak-herringbone': s('acg:WoodFloor034', '#aa7f4e', contraste=1.15),  # 1,60 m
    'herringbone-honey': s('acg:WoodFloor052', '#b98953'),  # 1,80 m
    'herringbone-grey': s('acg:WoodFloor057', '#928b84', sat=0.35),  # 3,20 m
    'herringbone-greige': s('acg:WoodFloor036', '#b3a997', sat=0.7),  # 1,90 m
    'parquet-chevron-oak': s('acg:WoodFloor057', '#ad8455'),  # 3,20 m
    'parquet-versailles': s('acg:WoodFloor055', '#a57a49'),  # 1,20 m
    'parquet-mosaic': s('acg:WoodFloor059', '#bb8f56'),  # 2,40 m
    'table-wood': s('ph:oak_veneer_01', '#ad7b47', tourne=True, hd=False),  # 1,83 m
    'table-walnut': s('ph:walnut_veneer_02', '#5f3e27', contraste=1.1, hd=False),  # 1,00 m
    'table-darkwood': s('ph:black_oak_veneer', '#36271c', contraste=1.2, hd=False),  # 1,00 m
    'wall-cladding': s('acg:WoodFloor040', '#ac875a'),  # 1,90 m
    # Briques, pierres
    'wall-brick': s('ph:red_brick', '#9b5c48', contraste=1.3, ao=0.8),  # 1,40 m
    'wall-brick-painted': s('ph:painted_brick', '#e5e4df', sat=0.0, contraste=0.55),  # 1,80 m
    'brick-pavers': s('ph:herringbone_brick_03', '#8f503b', contraste=1.25, ao=0.8),  # 1,98 m
    'wall-stone': s('ph:white_sandstone_blocks_02', '#aca08b'),  # 2,00 m
    'limestone-slabs': s('ph:marble_01', '#d4c9b5', sat=0.75, contraste=0.6),  # 1,50 m
    'stone-tile': s('ph:large_floor_tiles_02', '#d0cabe', sat=0.4, contraste=0.45),  # 3 × 3 carreaux de 60 cm
    'travertine': s('acg:Travertine009', '#dbcfbb', apres=joints(2)),  # 1,20 m
    'flagstone': s('ph:stone_pathway', '#75695a'),  # 2,00 m
    'pavers-fan': s('ph:patterned_cobblestone', '#706b63', contraste=1.4, ao=0.9),  # 2,50 m
    'marble-veined': s('acg:Marble012', '#e4e3e0', sat=0.25, contraste=0.8),
    'marble-checker': s('acg:Tiles012', '#afaeab', aplat=0),
    'terrazzo-classic': s('acg:Terrazzo005', '#ded9d1'),
    'terrazzo-venetian': s('acg:Terrazzo013', '#dad3c8', contraste=0.85),
    # Bétons et enduits
    'concrete': s('ph:brushed_concrete', '#9e9d98', contraste=0.9),  # 2,50 m
    'concrete-polished': s('acg:Concrete034', '#908d86', contraste=1.5, aplat=0.8),
    'wall-concrete': s('ph:concrete_wall_008', '#9a9993', sat=0.5),  # 2,71 m
    'wall-board-concrete': s('ph:concrete_layers_02', '#91908b'),  # 2,00 m
    'wall-plaster': s('acg:Plaster002', '#f0ede8', sat=0.5),
    'wall-limewash': s('acg:Plaster006', '#e6e1d9', sat=0.3, contraste=0.6),
    'wall-tadelakt': s('acg:Plaster004', '#e4dcd1', sat=0.3, contraste=0.6),
    'wall-corrugated': s('ph:corrugated_iron_03', '#a2a9af', sat=0.6),  # 2,00 m
    # Extérieur
    'grass-lawn': s('acg:Grass001', '#556635', contraste=1.35, hd=False, apres=suite(mosaique(2), nuances(3, 0.045))),  # 3,20 m
    'grass-fine': s('acg:Grass004', '#506533', contraste=1.3, hd=False, apres=suite(mosaique(2), nuances(8, 0.045))),  # 3,00 m
    'grass-striped': s('acg:Grass001', '#4f6633', contraste=1.3, hd=False, apres=suite(mosaique(4), rayures(ecart=0.2), nuances(4, 0.04))),
    'lawn-flowers': s('acg:Grass001', '#56683a', contraste=1.3, hd=False, apres=suite(mosaique(2), nuances(6), fleurs(11, 640, [(0.92, 0.92, 0.88), (0.95, 0.9, 0.8), (0.9, 0.78, 0.85)]))),
    'meadow': s('acg:Grass002', '#6a773d', contraste=1.3, hd=False, apres=suite(mosaique(2), nuances(9, 0.075), fleurs(23, 420, [(0.86, 0.66, 0.1), (0.9, 0.9, 0.86), (0.55, 0.42, 0.75)], 0.0017))),
    'turf-synthetic': s('acg:Grass008', '#33702f', hd=False),
    'gravel-light': s('ph:gravel_floor_02', '#999386', hd=False),  # 2,00 m
    'gravel-dark': s('ph:gravel_stones', '#3f3e3e', hd=False),  # 2,00 m
    'pebbles': s('ph:ganges_river_pebbles', '#7d776c', hd=False),  # 2,16 m
    'sand': s('ph:dense_sand', '#d0bd98'),  # 1,80 m
    'dirt': s('ph:red_laterite_soil_stones', '#80533c'),  # 2,00 m, latérite rouge
    'forest-floor': s('ph:forrest_ground_01', '#6d6a48', hd=False),  # 2,00 m
    'roof-tiles': s('ph:clay_roof_tiles_03', '#7d4029', hd=False),  # 2,60 m
    'roof-slate': s('ph:roof_slates_02', '#474a50', sat=0.3, hd=False),  # 3,00 m
    # Textiles
    'carpet-navy': s('acg:Carpet012', '#202343'),
    'carpet-red': s('acg:Carpet012', '#690f19', sat=0.0),
    'carpet-neutral': s('acg:Carpet012', '#c3c0b9', sat=0.0, contraste=0.7),
}


# ───────────────────────── sources ─────────────────────────

def fetch(url: str, path: str) -> str:
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        subprocess.run(['curl', '-sfL', '-A', 'Mozilla/5.0', '--retry', '3', '-o', path + '.part', url], check=True)
        os.replace(path + '.part', path)
    return path


def source_files(src: str) -> list[str]:
    """Télécharge le relevé s’il manque : [couleur, normales OpenGL, rugosité, occlusion]."""
    kind, name = src.split(':')
    if kind == 'ph':
        base = f'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/2k/{name}/{name}'
        files = [fetch(f'{base}_{m}_2k.jpg', os.path.join(SOURCES, f'{name}_{m}.jpg')) for m in ('diff', 'nor_gl', 'rough', 'ao')]
    else:
        files = [os.path.join(SOURCES, f'{name}_{m}.jpg') for m in ('Color', 'NormalGL', 'Roughness', 'AmbientOcclusion')]
        if not os.path.exists(files[0]):
            pack = fetch(f'https://ambientcg.com/get?file={name}_2K-JPG.zip', os.path.join(SOURCES, f'{name}.zip'))
            with zipfile.ZipFile(pack) as z:
                for path in files:
                    member = f'{name}_2K-JPG_{os.path.basename(path)[len(name) + 1:]}'
                    if member in z.namelist():
                        with open(path, 'wb') as out:
                            out.write(z.read(member))
            os.remove(pack)
    return files


def load_source(src: str) -> list[np.ndarray]:
    """(couleur, normales, rugosité, occlusion) en 2048 px, valeurs 0–1."""
    files = source_files(src)

    def read(path: str, mode: str) -> np.ndarray:
        if not os.path.exists(path):
            return np.ones((2048, 2048), dtype=np.float32)
        img = Image.open(path)
        if img.mode.startswith('I'):  # 16 bits
            return np.asarray(img.resize((2048, 2048), Image.LANCZOS), dtype=np.float32) / 65535
        return np.asarray(img.convert(mode).resize((2048, 2048), Image.LANCZOS), dtype=np.float32) / 255

    return [read(path, mode) for path, mode in zip(files, ('RGB', 'RGB', 'L', 'L'))]


# ───────────────────────── étalonnage ─────────────────────────

to_linear = lambda a: np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)  # noqa: E731
to_srgb = lambda a: np.where(a <= 0.0031308, a * 12.92, 1.055 * np.clip(a, 0, None) ** (1 / 2.4) - 0.055)  # noqa: E731


def grade(rgb: np.ndarray, ao: np.ndarray, spec: dict) -> np.ndarray:
    """Creux assombris, teinte moyenne voulue, contraste et taches larges, en lumière linéaire."""
    lin = to_linear(rgb) * (1 - spec['ao'] * (1 - ao))[..., None]
    lum = lin @ np.array([0.2126, 0.7152, 0.0722])
    lin = lum[..., None] + (lin - lum[..., None]) * spec['sat']
    if spec['aplat']:
        wide = gaussian_filter(lum, lum.shape[0] / 9, mode='wrap')
        lin = lin * ((lum.mean() / wide) ** spec['aplat'])[..., None]
    want = to_linear(np.array([int(spec['teinte'][i:i + 2], 16) / 255 for i in (1, 3, 5)]))
    out = want * (np.clip(lin, 1e-4, None) / lin.mean((0, 1))) ** spec['contraste']
    for _ in range(4):  # l’écrêtage des blancs assombrit la moyenne : on la rattrape
        out = np.clip(out * (want / np.clip(out, 0, 1).mean((0, 1))), 0, None)
    # Hautes lumières comprimées en douceur au lieu d’être coupées.
    knee = 0.85
    return np.where(out > knee, knee + (1 - knee) * np.tanh((out - knee) / (1 - knee)), out)


def seam(a: np.ndarray) -> float:
    """Écart au raccord, rapporté à l’écart entre lignes voisines (1 = invisible)."""
    g = a.mean(-1) if a.ndim == 3 else a
    v = np.abs(g[0] - g[-1]).mean() / np.abs(np.diff(g, axis=0)).mean()
    h = np.abs(g[:, 0] - g[:, -1]).mean() / np.abs(np.diff(g, axis=1)).mean()
    return max(v, h)


def write(a: np.ndarray, path: str, size: int, limit_kb: int, first: int, last: int) -> int:
    """Enregistre à la meilleure qualité qui tient dans `limit_kb`."""
    img = Image.fromarray((np.clip(a, 0, 1) * 255).round().astype(np.uint8)).resize((size, size), Image.LANCZOS)
    webp = path.endswith('.webp')
    for q in range(first, last - 1, -4):
        buf = io.BytesIO()
        img.save(buf, 'WEBP', quality=q, method=6) if webp else img.save(buf, 'JPEG', quality=q, optimize=True, progressive=True)
        if buf.tell() <= limit_kb * 1024:
            break
    with open(path, 'wb') as out:
        out.write(buf.getvalue())
    return buf.tell() // 1024


def run(name: str) -> str:
    spec = SURFACES[name]
    rgb, nrm, rough, ao = load_source(spec['src'])
    nrm = nrm * 2 - 1
    if spec['tourne']:
        rgb, nrm, rough, ao = (np.rot90(m) for m in (rgb, nrm, rough, ao))
        nrm = np.stack([-nrm[..., 1], nrm[..., 0], nrm[..., 2]], -1)
    raccord = seam(rgb)
    lin = grade(rgb, ao, spec)
    nrm = np.stack([nrm[..., 0] * spec['relief'], nrm[..., 1] * spec['relief'], nrm[..., 2]], -1)
    if spec['apres']:
        lin, nrm, rough = spec['apres'](lin, nrm, rough)
    nrm = nrm / np.linalg.norm(nrm, axis=-1, keepdims=True)
    lo, hi = np.percentile(rough, [3, 97])
    rough = np.clip(ROUGH_MEAN + (rough - rough.mean()) * min(1.0, 0.4 / max(1e-3, hi - lo)), 0.45, 1)

    color, n = to_srgb(lin), nrm * 0.5 + 0.5
    base = os.path.join(OUT, name)
    kb = [
        write(color, f'{base}.jpg', 1024, MAX_KB['color'], 86, 58),
        write(n, f'{base}-normal.jpg', 1024 if spec['hd'] else 512, MAX_KB['normal'], 88, 60),
        write(rough + (ROUGH_MEAN - rough.mean()), f'{base}-rough.jpg', 512, 60, 85, 50),
    ]
    if spec['hd']:
        kb += [write(color, f'{base}-2k.webp', 2048, MAX_KB['hd'], 82, 50), write(n, f'{base}-2k-normal.webp', 2048, MAX_KB['hd-normal'], 80, 40)]
    return f'{name:26s} {spec["src"]:34s} raccord {raccord:4.2f}  ' + ' '.join(f'{k:4d}' for k in kb) + ' Ko'


def main(filters: list[str]) -> None:
    names = [n for n in SURFACES if not filters or any(f in n for f in filters)]
    # Téléchargement d’abord : deux matières tirées du même relevé ne l’écrivent pas en même temps.
    with Pool(6) as pool:
        pool.map(source_files, sorted({SURFACES[n]['src'] for n in names}))
    with Pool(3, maxtasksperchild=1) as pool:
        for line in pool.imap_unordered(run, names):
            print(line, flush=True)


if __name__ == '__main__':
    main(sys.argv[1:])
