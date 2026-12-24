/**
 * Formes végétales partagées : fleurs à vrais pétales, feuilles galbées, palmes.
 *
 * Chaque fleur tient dans une géométrie à l'échelle 1 (rayon ≈ 1, posée sur y = 0, tournée vers +Y),
 * répétée ensuite par instances : un bouquet entier coûte deux ou trois appels de rendu.
 * La couleur par sommet ne porte que l'ombrage (cœur plus sombre, bord clair) ; la teinte vient
 * de l'instance. Géométries en cache : l'appelant ne les libère jamais.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cachedGeometry } from './furnitureGeometry.ts';

type SurfacePoint = [x: number, y: number, z: number, shade: number];

/** Angle d'or : répartit pétales, fleurs et feuilles sans alignement visible. */
export const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** Pseudo-aléatoire stable (même bouquet à chaque rendu). */
export function plantRand(i: number, k: number): number {
  const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** Surface u ∈ [-1, 1], v ∈ [0, 1] échantillonnée en grille, `shade` = luminosité par sommet. */
function surface(nu: number, nv: number, f: (u: number, v: number) => SurfacePoint): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= nv; j += 1) {
    for (let i = 0; i <= nu; i += 1) {
      const [x, y, z, s] = f((i / nu) * 2 - 1, j / nv);
      pos.push(x, y, z);
      // Ombre chaude : la lumière qui traverse les pétales dore plus qu'elle ne grise.
      col.push(s ** 0.6, s ** 0.9, s);
    }
  }
  const stride = nu + 1;
  for (let j = 0; j < nv; j += 1) {
    for (let i = 0; i < nu; i += 1) {
      const a = j * stride + i;
      idx.push(a, a + 1, a + stride, a + 1, a + stride + 1, a + stride);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  if (!merged) throw new Error('Pièces végétales incompatibles');
  return merged;
}

/**
 * Normales de pétales : un peu de la courbure réelle, surtout la direction qui sort du cœur.
 * À utiliser avec `evenLit` : une fleur est translucide, elle s'éclaire comme un volume et non
 * comme une feuille de papier dont l'envers serait gris.
 */
function softPetals(g: THREE.BufferGeometry, low: number, keep = 0.45): THREE.BufferGeometry {
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  const n = new THREE.Vector3();
  const out = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 1) {
    out.set(pos.getX(i), pos.getY(i) - low, pos.getZ(i)).normalize();
    n.fromBufferAttribute(nor, i);
    if (n.dot(out) < 0) n.negate();
    n.multiplyScalar(keep).addScaledVector(out, 1 - keep).normalize();
    nor.setXYZ(i, n.x, n.y, n.z);
  }
  return g;
}

/** Rose épanouie : pétales en spirale, serrés au cœur, ouverts et ourlés vers l'extérieur. */
export function roseGeometry(light = false): THREE.BufferGeometry {
  return cachedGeometry(`rose:${light}`, () => {
    const n = light ? 10 : 16;
    const nu = 4;
    const nv = light ? 2 : 3;
    // Bouton fermé au cœur : sans lui on verrait le feuillage à travers la fleur.
    const heart = surface(light ? 6 : 8, 3, (u, v) => {
      const r = 0.2 * Math.sin(Math.PI * (0.3 + 0.7 * v));
      return [Math.cos(u * Math.PI) * r, 0.2 + 0.56 * v, -Math.sin(u * Math.PI) * r, 0.8 + 0.12 * v];
    });
    return softPetals(merge([
      heart,
      ...Array.from({ length: n }, (_, k) => {
        const t = k / (n - 1);
        const phi0 = k * GOLDEN_ANGLE;
        const reach = 0.12 + 0.62 * t;
        const tall = 0.95 - 0.36 * t * t;
        const half = 1.25 - 0.35 * t;
        const open = t * t * 0.28;
        return surface(nu, nv, (u, v) => {
          // Bord arrondi : les coins du pétale redescendent et se resserrent.
          const edge = 1 - 0.34 * Math.abs(u) ** 2.6 * v;
          const phi = phi0 + u * half * (0.72 + 0.28 * Math.sin(Math.PI * Math.min(1, v * 0.86 + 0.06)));
          const r = reach * (0.3 + 0.7 * Math.sqrt(v)) + open * v ** 3;
          return [Math.cos(phi) * r, tall * v * edge - open * 0.45 * v ** 4, Math.sin(phi) * r, 0.8 + 0.06 * t + 0.14 * v];
        });
      }),
    ]), 0.05);
  });
}

/** Tulipe : six pétales en coupe, pointe légèrement rentrée. */
export function tulipGeometry(): THREE.BufferGeometry {
  return cachedGeometry('tulip', () =>
    merge(
      Array.from({ length: 6 }, (_, k) => {
        const outer = k % 2;
        const phi0 = (k / 6) * Math.PI * 2;
        return surface(4, 5, (u, v) => {
          const width = 0.72 * Math.sin(Math.PI * Math.min(1, 0.18 + v * 0.78)) ** 0.7;
          const r = (0.62 + outer * 0.07) * Math.sin(Math.PI * (0.08 + 0.6 * v)) ** 0.8;
          const phi = phi0 + u * width;
          return [Math.cos(phi) * r, v * 1.75 - 0.1 * u * u * v, Math.sin(phi) * r, 0.62 + 0.38 * v - 0.08 * Math.abs(u)];
        });
      }),
    ),
  );
}

/** Couronne de pétales étroits (tournesol, marguerite) ; le cœur est dessiné à part. */
export function rayFlowerGeometry(): THREE.BufferGeometry {
  return cachedGeometry('ray', () => {
    const n = 26;
    return merge(
      Array.from({ length: n }, (_, k) => {
        const inner = k % 2;
        const phi = (k / n) * Math.PI * 2;
        const len = 1 - inner * 0.14 - 0.08 * plantRand(k, 1);
        return surface(2, 4, (u, v) => {
          const r = 0.3 + (len - 0.3) * v;
          const half = 0.115 * Math.sin(Math.PI * (0.16 + 0.82 * v)) ** 0.8;
          const y = 0.04 + inner * 0.05 + 0.16 * v - 0.2 * v * v + 0.03 * u * u;
          return [Math.cos(phi) * r - Math.sin(phi) * u * half, y, Math.sin(phi) * r + Math.cos(phi) * u * half, 0.68 + 0.32 * v];
        });
      }),
    );
  });
}

/** Petite fleur des champs, très légère : semée par centaines dans l'herbe. */
export function daisyGeometry(): THREE.BufferGeometry {
  return cachedGeometry('daisy', () =>
    merge(
      Array.from({ length: 7 }, (_, k) => {
        const phi = (k / 7) * Math.PI * 2;
        return surface(1, 2, (u, v) => {
          const r = 0.08 + 0.92 * v;
          const half = 0.34 * Math.sin(Math.PI * (0.14 + 0.7 * v));
          return [Math.cos(phi) * r - Math.sin(phi) * u * half, 0.3 * v * v, Math.sin(phi) * r + Math.cos(phi) * u * half, 0.55 + 0.45 * v];
        });
      }),
    ),
  );
}

/** Orchidée papillon : trois sépales, deux larges pétales latéraux, labelle au centre. */
export function orchidGeometry(): THREE.BufferGeometry {
  return cachedGeometry('orchid', () => {
    const petal = (angle: number, len: number, width: number, lift: number) =>
      surface(4, 4, (u, v) => {
        const half = width * Math.sin(Math.PI * (0.1 + 0.86 * v)) ** 0.75;
        const y = lift + 0.12 * Math.sin(Math.PI * v) - 0.1 * u * u * v;
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        return [c * v * len - s * u * half, y, s * v * len + c * u * half, 0.72 + 0.28 * v];
      });
    return merge([
      petal(-Math.PI / 2, 0.92, 0.32, 0),
      petal(Math.PI * 0.2, 0.86, 0.3, 0),
      petal(Math.PI * 0.8, 0.86, 0.3, 0),
      petal(-0.12, 1, 0.56, 0.06),
      petal(Math.PI + 0.12, 1, 0.56, 0.06),
      surface(3, 3, (u, v) => [u * 0.17 * Math.sin(Math.PI * (0.2 + 0.7 * v)), 0.12 + 0.3 * Math.sin(Math.PI * v * 0.8), 0.06 + v * 0.34, 0.45]),
    ]);
  });
}

/** Épi de lavande : verticilles de petits boutons, hauteur 1, rayon ≈ 0,1. */
export function lavenderGeometry(): THREE.BufferGeometry {
  return cachedGeometry('lavender', () => {
    const buds: THREE.BufferGeometry[] = [];
    const rows = 9;
    for (let j = 0; j < rows; j += 1) {
      const t = j / (rows - 1);
      const r = 0.075 * (1 - 0.65 * t);
      const count = j === rows - 1 ? 1 : 5;
      for (let i = 0; i < count; i += 1) {
        const a = (i / count) * Math.PI * 2 + j * 0.6;
        const bud = new THREE.OctahedronGeometry(1, 0).scale(0.042, 0.075, 0.042);
        bud.translate(Math.cos(a) * r, 0.06 + t * 0.9, Math.sin(a) * r);
        bud.deleteAttribute('uv');
        const c = bud.attributes.position.count;
        bud.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: c * 3 }, () => 0.72 + 0.28 * plantRand(i, j)), 3));
        buds.push(bud);
      }
    }
    return merge(buds);
  });
}

/**
 * Feuille galbée, pliée sur sa nervure, qui part de l'origine vers +Y et retombe vers +Z.
 * Longueur 1 ; `width` = demi-largeur, `droop` = retombée de la pointe.
 */
export function leafGeometry(width = 0.24, droop = 0.35): THREE.BufferGeometry {
  return cachedGeometry(`leaf:${width}:${droop}`, () =>
    surface(4, 6, (u, v) => {
      const half = width * Math.sin(Math.PI * Math.min(1, 0.06 + v * 0.94)) ** 0.85;
      const rib = Math.abs(u);
      return [u * half, v - droop * 0.35 * v * v, droop * v * v + rib * half * 0.32, 0.72 + 0.28 * rib];
    }),
  );
}

/** Palme de kentia : rachis arqué et folioles pendantes, longueur 1, départ à l'origine vers +Y / +Z. */
export function palmFrondGeometry(): THREE.BufferGeometry {
  return cachedGeometry('frond', () => {
    const spine = (t: number): [number, number] => [t - 0.42 * t * t, 0.12 * t + 0.5 * t * t];
    const parts: THREE.BufferGeometry[] = [
      surface(1, 8, (u, v) => {
        const [y, z] = spine(v);
        return [u * 0.011 * (1.2 - v), y, z, 0.7];
      }),
    ];
    const pairs = 12;
    for (let i = 0; i < pairs; i += 1) {
      const t = 0.3 + (0.7 * i) / (pairs - 1);
      const [y0, z0] = spine(t);
      const len = 0.36 * Math.sin(Math.PI * (0.22 + 0.68 * ((t - 0.3) / 0.7)));
      for (const side of [-1, 1]) {
        parts.push(
          surface(2, 3, (u, v) => {
            const half = 0.017 * Math.sin(Math.PI * (0.12 + 0.86 * v));
            return [
              side * v * len * 0.86,
              y0 + v * len * 0.28 - 0.42 * len * v * v + u * half,
              z0 + v * len * 0.5 + Math.abs(u) * 0.006,
              0.7 + 0.3 * v,
            ];
          }),
        );
      }
    }
    return merge(parts);
  });
}

export type SprigKind = 'broad' | 'olive' | 'conifer' | 'boxwood';

const SPRIG_SPECS: Record<SprigKind, { leaves: number; len: number; width: number; open: [number, number]; stem: number }> = {
  broad: { leaves: 7, len: 0.72, width: 0.27, open: [0.5, 1.35], stem: 0.35 },
  olive: { leaves: 9, len: 0.6, width: 0.1, open: [0.35, 1.1], stem: 0.6 },
  conifer: { leaves: 8, len: 0.8, width: 0.075, open: [0.15, 0.75], stem: 0.3 },
  boxwood: { leaves: 8, len: 0.55, width: 0.24, open: [0.35, 1.3], stem: 0.3 },
};

/**
 * Touffe de feuilles (échelle 1) semée par centaines sur une couronne d'arbre ou une haie.
 *
 * Les normales pointent presque toutes vers +Y, donc vers l'extérieur de la couronne : l'ensemble
 * s'éclaire comme un volume plein au lieu de scintiller feuille à feuille (rendu avec `evenLit`).
 */
export function leafSprigGeometry(kind: SprigKind): THREE.BufferGeometry {
  return cachedGeometry(`sprig:${kind}`, () => {
    const spec = SPRIG_SPECS[kind];
    const pos: number[] = [];
    const nor: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const v = new THREE.Vector3();
    const n = new THREE.Vector3();
    for (let i = 0; i < spec.leaves; i += 1) {
      const a = i * GOLDEN_ANGLE;
      const open = spec.open[0] + (spec.open[1] - spec.open[0]) * plantRand(i, 31);
      const axis = new THREE.Vector3(Math.cos(a) * Math.sin(open), Math.cos(open), Math.sin(a) * Math.sin(open));
      const side = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)).applyAxisAngle(axis, (plantRand(i, 32) - 0.5) * 1.6);
      const len = spec.len * (0.8 + 0.4 * plantRand(i, 33));
      const y0 = spec.stem * (i / spec.leaves) - 0.15;
      const base = pos.length / 3;
      // Losange plié : pétiole, bord gauche, pointe, bord droit.
      for (const [t, w, tone] of [[0, 0, 0.62], [0.45, -1, 0.9], [1, 0, 1], [0.45, 1, 0.82]] as const) {
        v.copy(axis).multiplyScalar(len * t).addScaledVector(side, w * spec.width);
        v.y += y0 - 0.12 * t * t;
        pos.push(v.x, v.y, v.z);
        n.set(axis.x * 0.45, 1, axis.z * 0.45).normalize();
        nor.push(n.x, n.y, n.z);
        col.push(tone, tone, tone);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    return g;
  });
}

/** Grande palme de cocotier : nombreuses folioles fines qui pendent du rachis. Longueur 1. */
export function coconutFrondGeometry(): THREE.BufferGeometry {
  return cachedGeometry('coconut-frond', () => {
    const spine = (t: number): [number, number] => [0.3 * t - 0.62 * t * t, t - 0.16 * t * t];
    const parts: THREE.BufferGeometry[] = [
      surface(1, 8, (u, v) => {
        const [y, z] = spine(v);
        return [u * 0.014 * (1.15 - v), y, z, 0.8];
      }),
    ];
    const pairs = 20;
    for (let i = 0; i < pairs; i += 1) {
      const t = 0.14 + (0.86 * i) / (pairs - 1);
      const [y0, z0] = spine(t);
      const len = 0.27 * Math.sin(Math.PI * (0.2 + 0.7 * t));
      for (const side of [-1, 1]) {
        const droop = 0.55 + 0.35 * plantRand(i, side + 40);
        parts.push(
          surface(1, 3, (u, v) => [
            side * v * len * (1 - 0.3 * v),
            y0 + 0.1 * len * v - droop * len * v * v,
            z0 + v * len * 0.42 + u * 0.016 * (1 - v * 0.85),
            0.72 + 0.28 * v,
          ]),
        );
      }
    }
    return merge(parts);
  });
}
