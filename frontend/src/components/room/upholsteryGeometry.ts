/**
 * Formes rembourrées : canapés, fauteuils et literie.
 *
 * Contrairement aux pavés arrondis, les faces sont assez subdivisées pour se bomber, se creuser et
 * se plisser. Les UV sont en mètres : le grain du tissu garde la même taille sur toutes les pièces.
 * Tout le tissu d'un meuble est fusionné. Géométries en cache : l'appelant ne les libère jamais.
 */

import * as THREE from 'three';
import { mergeParts } from './chairGeometry.ts';
import { cachedGeometry } from './furnitureGeometry.ts';

type Vec3 = [number, number, number];
type Part = { g: THREE.BufferGeometry; pos?: Vec3; rot?: Vec3 };

const mm = (n: number) => Math.round(n * 1000);
const bump = (t: number) => 1 - Math.min(1, Math.abs(t)) ** 2.4;

type PuffOptions = {
  /** Rayon des arêtes. */
  radius?: number;
  /** Bombé du dessus au centre (m). */
  crown?: number;
  /** Gonflement des flancs (m). */
  belly?: number;
  /** Amplitude des plis du tissu qui partent des coins (m). */
  crease?: number;
  seed?: number;
};

/** Pavé rembourré centré sur l'origine : arêtes rondes, dessus bombé, flancs pleins, plis aux coins. */
export function puffBox(w: number, h: number, d: number, o: PuffOptions = {}): THREE.BufferGeometry {
  const r = Math.min(o.radius ?? 0.05, w / 2, h / 2, d / 2) * 0.999;
  const crown = o.crown ?? 0;
  const belly = o.belly ?? 0;
  const crease = o.crease ?? 0;
  const seed = o.seed ?? 0;
  const seg = (len: number) => Math.max(6, Math.min(12, Math.round(len / 0.08)));
  const g = new THREE.BoxGeometry(w, h, d, seg(w), Math.max(6, seg(h)), seg(d));
  const pos = g.attributes.position as THREE.BufferAttribute;
  const nor = g.attributes.normal as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  const inner = new THREE.Vector3();
  const half = [w / 2, h / 2, d / 2];
  // Les colonnes de la grille se resserrent vers les bords : l'arrondi garde assez de facettes.
  const tighten = (v: number, hv: number) => {
    const t = v / hv;
    return hv * (t * 0.45 + Math.sign(t) * (1 - Math.max(0, 1 - Math.abs(t)) ** 1.9) * 0.55);
  };
  for (let i = 0; i < pos.count; i += 1) {
    p.set(tighten(pos.getX(i), half[0]), tighten(pos.getY(i), half[1]), tighten(pos.getZ(i), half[2]));
    // UV en mètres, projetées selon la face d'origine.
    const nx = Math.abs(nor.getX(i));
    const ny = Math.abs(nor.getY(i));
    uv.setXY(i, nx > 0.5 ? p.z : p.x, ny > 0.5 ? p.z : p.y);
    inner.set(
      THREE.MathUtils.clamp(p.x, -half[0] + r, half[0] - r),
      THREE.MathUtils.clamp(p.y, -half[1] + r, half[1] - r),
      THREE.MathUtils.clamp(p.z, -half[2] + r, half[2] - r),
    );
    p.sub(inner);
    if (p.lengthSq() > 1e-12) p.normalize().multiplyScalar(r);
    p.add(inner);
    const tx = p.x / half[0];
    const ty = p.y / half[1];
    const tz = p.z / half[2];
    const top = Math.max(0, ty);
    // Plis : ondulations rayonnant depuis les coins, nulles au centre.
    const corner = Math.min(1, Math.abs(tx) * Math.abs(tz)) ** 1.5;
    const ripple = crease * corner * Math.sin(Math.atan2(tz * half[2], tx * half[0]) * 9 + seed * 2.1 + ty * 3);
    pos.setXYZ(
      i,
      p.x + Math.sign(tx) * belly * bump(ty) * bump(tz) * Math.abs(tx) ** 3,
      p.y + top * (crown * bump(tx) * bump(tz) + ripple),
      p.z + Math.sign(tz) * belly * bump(ty) * bump(tx) * Math.abs(tz) ** 3 + ripple * 0.6 * Math.sign(tz),
    );
  }
  smoothNormals(g);
  return g;
}

/** Normales lissées à travers les faces : BoxGeometry double les sommets d'arête, ce qui laisserait une couture. */
function smoothNormals(g: THREE.BufferGeometry): void {
  g.computeVertexNormals();
  const pos = g.attributes.position;
  const nor = g.attributes.normal as THREE.BufferAttribute;
  const sums = new Map<string, THREE.Vector3>();
  const key = (i: number) => `${Math.round(pos.getX(i) * 2e4)}|${Math.round(pos.getY(i) * 2e4)}|${Math.round(pos.getZ(i) * 2e4)}`;
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 1) {
    n.fromBufferAttribute(nor, i);
    const k = key(i);
    const sum = sums.get(k);
    if (sum) sum.add(n);
    else sums.set(k, n.clone());
  }
  for (let i = 0; i < pos.count; i += 1) {
    n.copy(sums.get(key(i))!).normalize();
    nor.setXYZ(i, n.x, n.y, n.z);
  }
}

/** Passepoil : cordon qui suit le contour arrondi d'un coussin (plan XZ), à la hauteur `y`. */
function piping(w: number, d: number, r: number, y: number, thick = 0.005): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const corners: Array<[number, number, number]> = [
    [w / 2 - r, d / 2 - r, 0],
    [-w / 2 + r, d / 2 - r, Math.PI / 2],
    [-w / 2 + r, -d / 2 + r, Math.PI],
    [w / 2 - r, -d / 2 + r, Math.PI * 1.5],
  ];
  corners.forEach(([cx, cz, a0]) => {
    for (let i = 0; i <= 3; i += 1) {
      const a = a0 + (i / 3) * (Math.PI / 2);
      pts.push(new THREE.Vector3(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r));
    }
  });
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'centripetal'), 44, thick, 4, true);
}

function mergeAndDispose(parts: Part[]): THREE.BufferGeometry {
  const merged = mergeParts(parts);
  parts.forEach((p) => p.g.dispose());
  return merged;
}

export type SofaShape = {
  w: number;
  depth: number;
  /** Largeur d'un accoudoir. */
  arm: number;
  seats: number;
  /** Dessous de la caisse (hauteur des pieds ou du socle). */
  baseY: number;
  /** Arrondi général : 1 = canapé droit, > 1 = fauteuil enveloppant. */
  round?: number;
};

/** Canapé ou fauteuil complet : caisse, dossier, accoudoirs et coussins en une pièce, passepoil à part. */
export function sofaGeometries(s: SofaShape): { fabric: THREE.BufferGeometry; piping: THREE.BufferGeometry } {
  const { w, depth, arm, seats, baseY } = s;
  const round = s.round ?? 1;
  const key = `sofa:${mm(w)}:${mm(depth)}:${mm(arm)}:${seats}:${mm(baseY)}:${mm(round)}`;
  const seatW = (w - arm * 2) / seats;
  const seatD = depth - 0.2;
  const seatY = baseY + 0.27;
  const x = (i: number) => -w / 2 + arm + (i + 0.5) * seatW;
  const fabric = cachedGeometry(key, () => {
    const parts: Part[] = [
      { g: puffBox(w - 0.02, 0.22, depth - 0.02, { radius: 0.035 * round }), pos: [0, baseY + 0.11, 0] },
      { g: puffBox(w - arm * 0.6, 0.62, 0.17, { radius: 0.06 * round, crown: 0.012 }), pos: [0, baseY + 0.4, -depth / 2 + 0.095], rot: [-0.05, 0, 0] },
      ...([-1, 1] as const).map((side) => ({
        g: puffBox(arm, 0.5, depth, { radius: Math.min(arm * 0.48, 0.075 * round), crown: 0.016, belly: 0.008 }),
        pos: [side * (w / 2 - arm / 2), baseY + 0.26, 0] as Vec3,
      })),
    ];
    for (let i = 0; i < seats; i += 1) {
      parts.push(
        { g: puffBox(seatW - 0.008, 0.15, seatD, { radius: 0.05, crown: 0.035, belly: 0.008, crease: 0.004, seed: i }), pos: [x(i), seatY, 0.105] },
        // Coussin de dossier posé debout : le bombé regarde l'assise.
        { g: puffBox(seatW - 0.02, 0.17, 0.42, { radius: 0.07, crown: 0.05, belly: 0.012, crease: 0.007, seed: i + 5 }), pos: [x(i), seatY + 0.26, -depth / 2 + 0.255], rot: [Math.PI / 2 - 0.2, 0, 0] },
      );
    }
    return mergeAndDispose(parts);
  });
  const cord = cachedGeometry(`${key}:cord`, () =>
    mergeAndDispose(
      Array.from({ length: seats }, (_, i): Part => ({ g: piping(seatW - 0.016, seatD - 0.008, 0.05, 0.052), pos: [x(i), seatY, 0.105] })),
    ),
  );
  return { fabric, piping: cord };
}

/** Coussin ou oreiller : ventre plein, bords fins, quatre coins pincés. Posé à plat, épaisseur selon Y. */
export function pillowGeometry(w: number, thick: number, d: number, seed = 0): THREE.BufferGeometry {
  return cachedGeometry(`pillow:${mm(w)}:${mm(thick)}:${mm(d)}:${seed}`, () => {
    const g = new THREE.BoxGeometry(w, thick, d, 14, 2, 14);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 1) {
      const tx = (pos.getX(i) / w) * 2;
      const tz = (pos.getZ(i) / d) * 2;
      const ty = (pos.getY(i) / thick) * 2;
      const full = Math.max(0, (1 - tx ** 4) * (1 - tz ** 4)) ** 0.55;
      // Bords rentrés entre deux coins : la taie tire vers la garniture.
      const pinch = 0.07;
      const x = (w / 2) * tx * (1 - pinch * (1 - tz * tz) * Math.abs(tx) ** 3);
      const z = (d / 2) * tz * (1 - pinch * (1 - tx * tx) * Math.abs(tz) ** 3);
      const fold = 0.05 * Math.sin(tx * 5 + seed * 1.7) * Math.sin(tz * 4 + seed) + 0.06 * Math.abs(tx * tz) * Math.sin(Math.atan2(tz, tx) * 12 + seed);
      pos.setXYZ(i, x, (thick / 2) * ty * (0.03 + 0.97 * full * (1 + fold)), z);
      uv.setXY(i, x, z);
    }
    smoothNormals(g);
    return g;
  });
}

/**
 * Drap, couette ou plaid posé sur un matelas : dessus légèrement froissé, retombée arrondie sur les
 * deux côtés et (option) au pied. Origine au centre du dessus du matelas, pied vers +Z.
 */
export function beddingGeometry(o: { w: number; len: number; drop: number; loft: number; foot: boolean; seed?: number }): THREE.BufferGeometry {
  const { w, len, drop, loft, foot, seed = 0 } = o;
  return cachedGeometry(`bedding:${mm(w)}:${mm(len)}:${mm(drop)}:${mm(loft)}:${foot}:${seed}`, () => {
    const total = w + drop * 2;
    const totalZ = len + (foot ? drop : 0);
    const g = new THREE.PlaneGeometry(total, totalZ, 48, Math.max(8, Math.round(totalZ / 0.06)));
    const pos = g.attributes.position as THREE.BufferAttribute;
    const uv = g.attributes.uv as THREE.BufferAttribute;
    const r = Math.min(0.07, drop * 0.6);
    /** Déroule une abscisse au-delà du bord en un quart de rond puis une chute verticale. */
    const fall = (over: number): [number, number] => {
      if (over <= 0) return [0, 0];
      const arc = (r * Math.PI) / 2;
      if (over < arc) return [Math.sin(over / r) * r, (1 - Math.cos(over / r)) * r];
      return [r, r + over - arc];
    };
    for (let i = 0; i < pos.count; i += 1) {
      const sx = pos.getX(i);
      const sz = totalZ / 2 - pos.getY(i); // 0 côté tête, totalZ au pied
      const edgeX = w / 2 - r;
      const edgeZ = len - r;
      const [ox, dx] = fall(Math.abs(sx) - edgeX);
      const [oz, dz] = foot ? fall(sz - edgeZ) : [0, 0];
      const down = Math.max(dx, dz);
      const hang = Math.min(1, down / Math.max(0.05, drop));
      // Froissé doux sur le dessus, plis verticaux dans la retombée.
      const rumple = loft * 0.22 * (Math.sin(sx * 5.3 + sz * 3.1 + seed) * Math.sin(sz * 4.4 - sx * 2.2 + seed * 2) + 0.4 * Math.sin(sx * 13 + sz * 9 + seed));
      const wave = 0.016 * hang * Math.sin((dx > dz ? sz : sx) * 17 + seed + Math.sin(sz * 5) * 0.8);
      const x = Math.sign(sx) * (Math.min(Math.abs(sx), edgeX) + ox + (dx > 0 ? loft * 0.5 + wave : 0));
      const z = Math.min(sz, foot ? edgeZ : sz) + oz + (dz > 0 ? loft * 0.5 + wave : 0);
      pos.setXYZ(i, x, loft + rumple * (1 - hang) - down, z - len / 2);
      uv.setXY(i, sx, sz);
    }
    g.computeVertexNormals();
    return g;
  });
}

/** Tête de lit cannelée : bourrelets verticaux, arrondis en haut. Dans le plan XY, bas à y = 0, bombé vers +Z. */
export function channelPanelGeometry(w: number, h: number, thick: number): THREE.BufferGeometry {
  return cachedGeometry(`channel:${mm(w)}:${mm(h)}:${mm(thick)}`, () => {
    const n = Math.max(4, Math.round(w / 0.17));
    const cw = w / n;
    const parts: Part[] = Array.from({ length: n }, (_, i) => ({
      g: puffBox(cw - 0.001, h, thick, { radius: Math.min(cw * 0.42, thick * 0.49), belly: 0.006 }),
      pos: [-w / 2 + (i + 0.5) * cw, h / 2, 0] as Vec3,
    }));
    return mergeAndDispose(parts);
  });
}

/** Pavé de menuiserie aux arêtes cassées, UV en mètres (veinage non étiré, fil dans la longueur). */
export function joineryBox(w: number, h: number, d: number, radius = 0.012): THREE.BufferGeometry {
  return cachedGeometry(`joinery:${mm(w)}:${mm(h)}:${mm(d)}:${mm(radius)}`, () => puffBox(w, h, d, { radius }));
}
