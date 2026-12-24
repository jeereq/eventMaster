/**
 * Sièges aux formes réelles : bois courbé, coques moulées, fauteuils tapissés, chaise de bureau…
 *
 * Chaque modèle tient en deux ou trois pièces fusionnées par matière (structure, garniture,
 * accessoires). Convention : assise à y = `seatH`, dossier vers -Z, convive tourné vers +Z.
 * Géométries en cache par dimensions : l'appelant ne les libère jamais.
 */

import * as THREE from 'three';
import { mergeParts, outlineTubeGeometry, paddedPanelGeometry, type ChairDims } from './chairGeometry.ts';
import { cachedGeometry, legGeometry } from './furnitureGeometry.ts';
import { puffBox } from './upholsteryGeometry.ts';

type Vec3 = [number, number, number];
type Part = { g: THREE.BufferGeometry; pos?: Vec3; rot?: Vec3; scale?: Vec3 };
/** `accent` : pneus, roulettes… (matière sombre fixe). */
export type SeatingModel = { frame: THREE.BufferGeometry; upholstery: THREE.BufferGeometry; accent?: THREE.BufferGeometry };

export type SeatingKind =
  | 'crossback' | 'folding' | 'wishbone' | 'ghost' | 'office' | 'stool' | 'barstool' | 'pouf' | 'wheelchair'
  | 'panton' | 'scandi' | 'theater' | 'classic' | 'club' | 'lounge' | 'bergere' | 'modern' | 'windsor' | 'bistro' | 'tulip' | 'acapulco';

const FLAT: Vec3 = [-Math.PI / 2, 0, 0];
const SIDES = [-1, 1] as const;

/** Tige ronde qui suit une courbe lissée ; UV en mètres, fil du bois dans la longueur. */
function rod(points: Vec3[], r: number, steps = points.length * 5, sides = 6, closed = false): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed, 'centripetal');
  const g = new THREE.TubeGeometry(curve, steps, r, sides, closed);
  const len = curve.getLength();
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getY(i) * r * 6.28, uv.getX(i) * len);
  return g;
}

const bar = (a: Vec3, b: Vec3, r: number, sides = 6) => rod([a, b], r, 1, sides);

/** Demi-contour (gauche vers centre) complété par symétrie. Le dernier point est au milieu. */
function mirrored(half: Vec3[]): Vec3[] {
  return [...half, ...half.slice(0, -1).reverse().map(([x, y, z]): Vec3 => [-x, y, z])];
}

function reshape(g: THREE.BufferGeometry, move: (x: number, y: number, z: number) => Vec3): THREE.BufferGeometry {
  const out = g.clone();
  const pos = out.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) pos.setXYZ(i, ...move(pos.getX(i), pos.getY(i), pos.getZ(i)));
  out.computeVertexNormals();
  return out;
}

/**
 * Coque moulée d'un seul tenant : une bande suit le profil [y, z] (du haut du dossier vers l'avant),
 * creusée en travers (`cup`) et refermée sur son épaisseur.
 */
function shell(profile: Array<[number, number]>, half: (t: number) => number, cup: (t: number) => number, thick: number, nt = 26, nu = 10): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(profile.map(([y, z]) => new THREE.Vector3(0, y, z)), false, 'centripetal');
  const ring = (nu + 1) * 2;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= nt; j += 1) {
    // Pas resserré aux deux bouts, là où le contour s'arrondit.
    const t = 0.35 * (j / nt) + 0.65 * (0.5 - 0.5 * Math.cos((Math.PI * j) / nt));
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    // Normale côté occupant : vers l'avant sur le dossier, vers le haut sur l'assise.
    const ny = tan.z;
    const nz = -tan.y;
    const w = Math.max(0.001, half(t));
    const c = cup(t);
    for (let k = 0; k < ring; k += 1) {
      const front = k <= nu;
      const u = front ? (k / nu) * 2 - 1 : 1 - ((k - nu - 1) / nu) * 2;
      const off = c * u * u - (front ? 0 : thick);
      pos.push(u * w, p.y + ny * off, p.z + nz * off);
      uv.push(u * w, t * 1.1);
    }
  }
  for (let j = 0; j < nt; j += 1) {
    for (let k = 0; k < ring; k += 1) {
      const a = j * ring + k;
      const b = j * ring + ((k + 1) % ring);
      idx.push(a, a + ring, b, b, a + ring, b + ring);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Paroi rembourrée qui suit un tracé [x, z] : accoudoirs et dossier enveloppants. `span` = [bas, haut] selon t. */
function wall(path: Array<[number, number]>, span: (t: number) => [number, number], thick: number, nt = 32): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(path.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  const ring = 14;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const len = curve.getLength();
  for (let j = 0; j <= nt; j += 1) {
    const t = j / nt;
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    const [lo, hi] = span(t);
    // Extrémités arrondies : la section se referme sur les derniers centimètres.
    const end = Math.min(1, Math.min(t, 1 - t) * len / (thick * 0.5));
    const close = Math.sqrt(Math.max(0.0004, 1 - (1 - end) ** 2));
    for (let k = 0; k < ring; k += 1) {
      const a = (k / ring) * Math.PI * 2;
      const cx = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.75;
      const cy = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.42;
      const off = cx * (thick / 2) * close;
      pos.push(p.x - tan.z * off, (lo + hi) / 2 + cy * ((hi - lo) / 2) * (0.94 + 0.06 * close), p.z + tan.x * off);
      uv.push(t * len, cy * (hi - lo) * 0.5);
    }
  }
  for (let j = 0; j < nt; j += 1) {
    for (let k = 0; k < ring; k += 1) {
      const a = j * ring + k;
      const b = j * ring + ((k + 1) % ring);
      idx.push(a, b, a + ring, b, b + ring, a + ring);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Dossier capitonné : losanges bombés, creusés aux boutons. Plan XY centré, face vers +Z. */
function tufted(w: number, h: number, thick: number, cols: number, rows: number): THREE.BufferGeometry {
  return reshape(puffDense(w, h, thick), (x, y, z) => {
    if (z < thick * 0.2) return [x, y, z];
    const a = (x / w + 0.5) * cols;
    const b = (y / h + 0.5) * rows;
    const edge = Math.max(0, 1 - Math.max(Math.abs(x / w), Math.abs(y / h)) * 2) * 6;
    const pillow = Math.abs(Math.sin((Math.PI * (a + b)) / 2) * Math.sin((Math.PI * (a - b)) / 2)) ** 0.5;
    return [x, y, z + (pillow * 0.026 - 0.016) * Math.min(1, edge)];
  });
}

/** Pavé arrondi à la face avant finement maillée. */
function puffDense(w: number, h: number, thick: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, thick, 26, 26, 3);
  const r = Math.min(0.045, thick * 0.48);
  return reshape(g, (x, y, z) => {
    const v = new THREE.Vector3(x, y, z);
    const inner = new THREE.Vector3(
      THREE.MathUtils.clamp(x, -w / 2 + r, w / 2 - r),
      THREE.MathUtils.clamp(y, -h / 2 + r, h / 2 - r),
      THREE.MathUtils.clamp(z, -thick / 2 + r, thick / 2 - r),
    );
    v.sub(inner);
    if (v.lengthSq() > 1e-12) v.normalize().multiplyScalar(r);
    v.add(inner);
    return [v.x, v.y, v.z];
  });
}

/** Révolution d'un profil [rayon, y]. */
const lathe = (pts: Array<[number, number]>, seg = 24) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(Math.max(0.0001, x), y)), seg);

/** Coussin rond au chant bombé, dessous à y = 0. */
const roundPad = (r: number, h: number, seg = 28) =>
  lathe([[0, 0], [r * 0.93, 0], [r * 0.985, h * 0.22], [r, h * 0.5], [r * 0.985, h * 0.76], [r * 0.93, h * 0.94], [r * 0.6, h * 1.06], [0, h * 1.12]], seg);

/** Quatre pieds inclinés : `top` et `foot` = demi-écarts [x, z] sous l'assise et au sol. */
function splayed(h: number, top: [number, number], foot: [number, number], rTop: number, rFoot: number): Part[] {
  const dx = foot[0] - top[0];
  const dz = foot[1] - top[1];
  const g = legGeometry(Math.hypot(h, dx, dz), rTop, rFoot, 'taper');
  return SIDES.flatMap((sx) => SIDES.map((sz): Part => ({
    g,
    pos: [(sx * (top[0] + foot[0])) / 2, h / 2, (sz * (top[1] + foot[1])) / 2],
    rot: [-sz * Math.atan2(dz, h), 0, sx * Math.atan2(dx, h)],
  })));
}

// ───────────────────────── modèles ─────────────────────────

type Builder = (d: ChairDims, fine: boolean) => { frame: Part[]; upholstery: Part[]; accent?: Part[] };

/** Bistrot à croisillon : arceau de bois courbé d'un seul tenant, X dans le dossier. */
const crossback: Builder = ({ sw, sd, seatH, backH }, fine) => {
  const y = (t: number) => seatH + backH * t;
  const sides = fine ? 8 : 5;
  const arch = mirrored([
    [-0.42 * sw, 0, -0.52 * sd], [-0.4 * sw, seatH * 0.55, -0.44 * sd], [-0.4 * sw, seatH, -0.42 * sd],
    [-0.44 * sw, y(0.34), -0.47 * sd], [-0.43 * sw, y(0.62), -0.54 * sd], [-0.29 * sw, y(0.82), -0.59 * sd], [0, y(0.87), -0.61 * sd],
  ]);
  const cross = (s: number, dz: number): Part => ({
    g: rod([[s * 0.41 * sw, y(0.05), -0.42 * sd], [s * 0.2 * sw, y(0.24), -0.49 * sd + dz], [-s * 0.2 * sw, y(0.56), -0.56 * sd + dz], [-s * 0.36 * sw, y(0.76), -0.575 * sd]], 0.0088, fine ? 14 : 9, sides),
  });
  const front = 0.4 * sw;
  return {
    frame: [
      { g: rod(arch, 0.0145, fine ? 56 : 32, sides) },
      cross(1, 0.007),
      cross(-1, -0.007),
      ...SIDES.map((s): Part => ({ g: bar([s * front, seatH, 0.4 * sd], [s * front * 1.04, 0, 0.45 * sd], 0.0145, sides) })),
      { g: outlineTubeGeometry(sw * 1.0, sd * 1.0, 0.5, 0.0145, fine), pos: [0, seatH - 0.006, 0], rot: FLAT },
      // Entretoises : deux de côté, une devant plus haute.
      ...SIDES.map((s): Part => ({ g: bar([s * 0.41 * sw, seatH * 0.4, -0.45 * sd], [s * 0.41 * sw, seatH * 0.4, 0.42 * sd], 0.0085, 5) })),
      { g: bar([-0.41 * sw, seatH * 0.52, 0.42 * sd], [0.41 * sw, seatH * 0.52, 0.42 * sd], 0.0085, 5) },
    ],
    upholstery: [{ g: paddedPanelGeometry(sw * 0.99, sd * 0.99, 0.034, 0.5, fine), pos: [0, seatH + 0.004, 0], rot: FLAT }],
  };
};

/** Pliante : deux cadres qui se croisent sous l'assise, dossier à lattes cintrées. */
const folding: Builder = ({ sw, sd, seatH, backH }, fine) => {
  const top = seatH + backH * 0.97;
  const zAt = (y: number) => sd * (0.6 - 1.2 * (y / top) ** 1.12);
  const long = (s: number) => rod([[s * 0.48 * sw, 0, zAt(0)], [s * 0.48 * sw, seatH * 0.6, zAt(seatH * 0.6)], [s * 0.48 * sw, seatH + backH * 0.4, zAt(seatH + backH * 0.4)], [s * 0.48 * sw, top, zAt(top)]], 0.0105, fine ? 14 : 8, 6);
  const slat = (h: number, y: number): Part => ({
    g: reshape(puffBox(sw * 0.96, h, 0.014, { radius: 0.006 }), (x, yy, z) => [x, yy, z - 0.03 * (1 - (x / (sw * 0.48)) ** 2)]),
    pos: [0, y, zAt(y)],
    rot: [-0.2, 0, 0],
  });
  return {
    frame: [
      ...SIDES.map((s): Part => ({ g: long(s) })),
      ...SIDES.map((s): Part => ({ g: bar([s * 0.43 * sw, 0, -0.6 * sd], [s * 0.43 * sw, seatH - 0.016, 0.4 * sd], 0.0105) })),
      { g: bar([-0.48 * sw, 0.06, zAt(0.06)], [0.48 * sw, 0.06, zAt(0.06)], 0.008) },
      { g: bar([-0.43 * sw, 0.06, -0.45 * sd], [0.43 * sw, 0.06, -0.45 * sd], 0.008) },
      { g: bar([-0.43 * sw, seatH - 0.02, 0.38 * sd], [0.43 * sw, seatH - 0.02, 0.38 * sd], 0.008) },
      { g: bar([-0.48 * sw, seatH - 0.02, zAt(seatH)], [0.48 * sw, seatH - 0.02, zAt(seatH)], 0.008) },
    ],
    upholstery: [
      { g: puffBox(sw * 0.86, 0.024, sd * 0.98, { radius: 0.011, crown: 0.004 }), pos: [0, seatH + 0.004, 0.06 * sd], rot: [-0.03, 0, 0] },
      slat(backH * 0.36, seatH + backH * 0.75),
      slat(backH * 0.16, seatH + backH * 0.36),
    ],
  };
};

/** Chaise en Y : accoudoir-dossier demi-rond, montant en fourche, assise tressée. */
const wishbone: Builder = ({ sw, sd, seatH, backH }, fine) => {
  const rail = seatH + backH * 0.56;
  const sides = fine ? 8 : 6;
  const arc = Array.from({ length: 9 }, (_, i): Vec3 => {
    const a = (i / 8) * Math.PI;
    return [Math.cos(a) * 0.6 * sw, rail + 0.02 * Math.sin(a), 0.14 * sd - Math.sin(a) * 0.72 * sd];
  });
  return {
    frame: [
      { g: rod(arc, 0.0145, fine ? 32 : 22, sides) },
      ...SIDES.map((s): Part => ({ g: rod([[s * 0.43 * sw, 0, -0.5 * sd], [s * 0.4 * sw, seatH * 0.7, -0.45 * sd], [s * 0.41 * sw, seatH + 0.1, -0.43 * sd], [s * 0.49 * sw, rail, -0.28 * sd]], 0.0145, fine ? 16 : 10, sides) })),
      ...SIDES.map((s): Part => ({ g: bar([s * 0.45 * sw, 0, 0.45 * sd], [s * 0.45 * sw, seatH + 0.004, 0.42 * sd], 0.0145, sides) })),
      { g: rod([[0, seatH, -0.45 * sd], [0, seatH + (rail - seatH) * 0.42, -0.5 * sd]], 0.011, 3, sides), scale: [1.5, 1, 1] },
      ...SIDES.map((s): Part => ({ g: rod([[s * 0.005, seatH + (rail - seatH) * 0.36, -0.495 * sd], [s * 0.05 * sw, seatH + (rail - seatH) * 0.62, -0.53 * sd], [s * 0.17 * sw, rail + 0.01, -0.55 * sd]], 0.0085, 8, sides) })),
      ...SIDES.map((s): Part => ({ g: bar([s * 0.43 * sw, seatH - 0.012, -0.43 * sd], [s * 0.45 * sw, seatH - 0.012, 0.42 * sd], 0.013) })),
      ...SIDES.map((s): Part => ({ g: bar([s * 0.43 * sw, seatH * 0.45, -0.46 * sd], [s * 0.45 * sw, seatH * 0.45, 0.43 * sd], 0.0085, 5) })),
      { g: bar([-0.45 * sw, seatH * 0.6, 0.43 * sd], [0.45 * sw, seatH * 0.6, 0.43 * sd], 0.0085, 5) },
    ],
    upholstery: [{ g: paddedPanelGeometry(sw * 0.94, sd * 0.9, 0.04, 0.22, fine), pos: [0, seatH, 0], rot: FLAT }],
  };
};

/** Polycarbonate : silhouette Louis XVI d'un seul bloc transparent. */
const ghost: Builder = ({ sw, sd, seatH, backH }, fine) => {
  const cy = seatH + 0.1 + backH * 0.42;
  const tilt: Vec3 = [-0.12, 0, 0];
  return {
    frame: [
      ...splayed(seatH, [0.4 * sw, 0.38 * sd], [0.42 * sw, 0.42 * sd], 0.02, 0.012),
      { g: outlineTubeGeometry(sw * 0.9, backH * 0.88, 0.85, 0.012, fine), pos: [0, cy, -0.5 * sd], rot: tilt },
      ...SIDES.map((s): Part => ({ g: bar([s * 0.3 * sw, seatH, -0.42 * sd], [s * 0.36 * sw, cy - backH * 0.26, -0.47 * sd], 0.013) })),
    ],
    upholstery: [
      { g: puffBox(sw * 1.02, 0.035, sd * 1.02, { radius: 0.016, crown: -0.008 }), pos: [0, seatH, 0] },
      { g: paddedPanelGeometry(sw * 0.88, backH * 0.86, 0.014, 0.85, fine), pos: [0, cy, -0.5 * sd], rot: tilt },
    ],
  };
};

/** Bureau : piètement étoile à roulettes, résille tendue dans un cadre galbé, accoudoirs en T. */
const office: Builder = ({ sw, sd, seatH, backH }, fine) => {
  const cy = seatH + 0.09 + backH * 0.5;
  const curve = (x: number, y: number, z: number): Vec3 => [x, y, z + 1.1 * x * x + 0.05 * Math.cos((y / backH) * Math.PI)];
  const w = sw * 0.98;
  const reach = 0.3;
  return {
    frame: [
      ...Array.from({ length: 5 }, (_, i): Part => {
        const a = (i / 5) * Math.PI * 2 + 0.3;
        return { g: bar([Math.cos(a) * 0.03, 0.095, Math.sin(a) * 0.03], [Math.cos(a) * reach, 0.07, Math.sin(a) * reach], 0.017) };
      }),
      { g: lathe([[0, 0.06], [0.045, 0.065], [0.045, 0.1], [0.028, 0.125], [0.028, seatH * 0.58], [0.018, seatH * 0.6], [0.018, seatH - 0.05], [0.07, seatH - 0.045], [0.07, seatH - 0.02], [0, seatH - 0.02]], 18) },
      { g: reshape(outlineTubeGeometry(w, backH, 0.45, 0.014, fine), curve), pos: [0, cy, -0.5 * sd], rot: [-0.1, 0, 0] },
      { g: rod([[0, seatH - 0.035, -0.1], [0, seatH - 0.03, -0.5 * sd], [0, seatH + 0.12, -0.6 * sd], [0, cy, -0.52 * sd + 0.01]], 0.017, 14) },
      ...SIDES.flatMap((s): Part[] => [
        { g: rod([[s * 0.2 * sw, seatH - 0.03, 0], [s * 0.56 * sw, seatH - 0.02, -0.02], [s * 0.58 * sw, seatH + 0.17, -0.02]], 0.012, 12) },
        { g: puffBox(0.065, 0.024, sd * 0.56, { radius: 0.011 }), pos: [s * 0.57 * sw, seatH + 0.18, 0.02] },
      ]),
    ],
    upholstery: [
      { g: puffBox(sw * 1.02, 0.075, sd * 1.04, { radius: 0.036, crown: 0.014, belly: 0.004 }), pos: [0, seatH + 0.02, 0.01] },
      { g: reshape(paddedPanelGeometry(w, backH, 0.012, 0.45, fine), curve), pos: [0, cy, -0.5 * sd], rot: [-0.1, 0, 0] },
    ],
    accent: Array.from({ length: 5 }, (_, i): Part => {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      return { g: new THREE.CylinderGeometry(0.029, 0.029, 0.045, 12), pos: [Math.cos(a) * reach, 0.03, Math.sin(a) * reach], rot: [0, -a, Math.PI / 2] };
    }),
  };
};

const stool: Builder = ({ sw, seatH }) => {
  const r = sw * 0.5;
  return {
    frame: [
      ...splayed(seatH, [r * 0.62, r * 0.62], [r * 0.86, r * 0.86], 0.0165, 0.012),
      { g: lathe([[0, 0], [r * 0.94, 0], [r * 0.97, 0.01], [r * 0.94, 0.022], [0, 0.022]], 28), pos: [0, seatH - 0.022, 0] },
      { g: new THREE.TorusGeometry(r * 1.08, 0.008, 6, 32), pos: [0, seatH * 0.36, 0], rot: FLAT },
    ],
    upholstery: [{ g: roundPad(r, 0.045), pos: [0, seatH, 0] }],
  };
};

const barstool: Builder = ({ sw, seatH, backH }) => {
  const r = sw * 0.5;
  const back = Array.from({ length: 7 }, (_, i): [number, number] => {
    const a = Math.PI * (1.15 + (0.7 * i) / 6);
    return [Math.cos(a) * r * 1.02, Math.sin(a) * r * 1.02];
  });
  return {
    frame: [
      // Embase en trompette, colonne et platine sous l'assise.
      { g: lathe([[0, 0], [0.21, 0], [0.215, 0.006], [0.2, 0.014], [0.12, 0.024], [0.05, 0.045], [0.03, 0.09], [0.028, seatH * 0.6], [0.022, seatH * 0.62], [0.022, seatH - 0.04], [0.09, seatH - 0.02], [0.09, seatH - 0.004], [0, seatH - 0.004]], 32) },
      // Repose-pieds : arceau devant.
      { g: rod([[-0.02, seatH * 0.4, 0], [-0.15, seatH * 0.4, 0.05], [-0.1, seatH * 0.4, 0.16], [0, seatH * 0.4, 0.19], [0.1, seatH * 0.4, 0.16], [0.15, seatH * 0.4, 0.05], [0.02, seatH * 0.4, 0]], 0.0095, 36) },
      ...(backH > 0.1 ? SIDES.map((s): Part => ({ g: rod([[s * 0.3 * sw, seatH - 0.006, -r * 0.4], [s * 0.34 * sw, seatH + 0.01, -r * 0.95], [s * 0.33 * sw, seatH + backH * 0.6, -r * 0.98]], 0.008, 10) })) : []),
    ],
    upholstery: [
      { g: roundPad(r, 0.07), pos: [0, seatH, 0] },
      ...(backH > 0.1 ? [{ g: wall(back, () => [seatH + backH * 0.42, seatH + backH * 0.95], 0.04, 18) }] : []),
    ],
  };
};

/** Pouf : quartiers cousus, bouton au centre. */
const pouf: Builder = ({ sw, sh }) => {
  const r = sw * 0.5;
  const h = sh * 1.12;
  const body = lathe([[0, 0], [r * 0.86, 0], [r * 0.97, h * 0.1], [r * 1.02, h * 0.36], [r * 1.02, h * 0.62], [r * 0.96, h * 0.84], [r * 0.82, h * 0.96], [r * 0.45, h * 1.02], [r * 0.1, h * 0.99], [0, h * 0.97]], 48);
  const gores = reshape(body, (x, y, z) => {
    const rr = Math.hypot(x, z);
    const seam = Math.abs(Math.cos(Math.atan2(z, x) * 4)) ** 14;
    const k = 1 - 0.045 * seam * Math.min(1, rr / (r * 0.4));
    return [x * k, y - (y > h * 0.8 ? 0.008 * seam : 0), z * k];
  });
  return {
    frame: SIDES.flatMap((sx) => SIDES.map((sz): Part => ({ g: new THREE.CylinderGeometry(0.018, 0.018, 0.012, 10), pos: [sx * r * 0.55, 0.006, sz * r * 0.55] }))),
    upholstery: [{ g: gores, pos: [0, 0.012, 0] }, { g: new THREE.SphereGeometry(0.016, 10, 6), pos: [0, h * 0.985 + 0.012, 0], scale: [1, 0.5, 1] }],
  };
};

/** Fauteuil roulant : grandes roues à rayons, main courante, fourches avant et repose-pieds. */
const wheelchair: Builder = ({ sw, sd, seatH, backH }, fine) => {
  const R = 0.3;
  const wx = sw * 0.5 + 0.035;
  const wz = -0.2 * sd;
  const caster = 0.075;
  const upright: Vec3 = [0, Math.PI / 2, 0];
  return {
    frame: [
      ...SIDES.flatMap((s): Part[] => [
        { g: new THREE.TorusGeometry(R - 0.022, 0.007, 6, fine ? 36 : 24), pos: [s * wx, R, wz], rot: upright },
        { g: new THREE.TorusGeometry(R - 0.045, 0.0065, 6, fine ? 36 : 24), pos: [s * (wx + 0.03), R, wz], rot: upright },
        { g: new THREE.CylinderGeometry(0.026, 0.026, 0.05, 12), pos: [s * wx, R, wz], rot: [0, 0, Math.PI / 2] },
        ...Array.from({ length: fine ? 14 : 8 }, (_, i): Part => {
          const a = (i / (fine ? 14 : 8)) * Math.PI * 2;
          return { g: bar([s * (wx + (i % 2 ? 0.014 : -0.014)), R + Math.sin(a) * 0.02, wz + Math.cos(a) * 0.02], [s * wx, R + Math.sin(a) * (R - 0.024), wz + Math.cos(a) * (R - 0.024)], 0.0016, 3) };
        }),
        // Châssis latéral : montant de dossier avec poignée, longeron, potence de repose-pied.
        { g: rod([[s * 0.47 * sw, 0.2, -0.46 * sd], [s * 0.47 * sw, seatH, -0.46 * sd], [s * 0.47 * sw, seatH + backH * 0.88, -0.52 * sd], [s * 0.47 * sw, seatH + backH * 0.98, -0.6 * sd], [s * 0.47 * sw, seatH + backH * 0.98, -0.78 * sd]], 0.0125, 24) },
        { g: rod([[s * 0.47 * sw, seatH - 0.03, -0.46 * sd], [s * 0.47 * sw, seatH - 0.03, 0.42 * sd], [s * 0.45 * sw, seatH - 0.1, 0.54 * sd], [s * 0.36 * sw, 0.13, 0.76 * sd]], 0.0125, 24) },
        { g: rod([[s * 0.47 * sw, 0.2, -0.46 * sd], [s * 0.47 * sw, 0.2, 0.36 * sd], [s * 0.47 * sw, seatH - 0.03, 0.42 * sd]], 0.011, 14) },
        { g: rod([[s * 0.47 * sw, seatH, -0.4 * sd], [s * 0.47 * sw, seatH + 0.2, -0.36 * sd], [s * 0.47 * sw, seatH + 0.2, 0.2 * sd], [s * 0.47 * sw, seatH - 0.02, 0.28 * sd]], 0.0095, 20) },
        { g: bar([s * 0.47 * sw, 0.21, 0.36 * sd], [s * 0.47 * sw, caster, 0.32 * sd], 0.012) },
        { g: puffBox(sw * 0.4, 0.014, 0.15, { radius: 0.006 }), pos: [s * 0.23 * sw, 0.12, 0.84 * sd], rot: [0.25, 0, 0] },
      ]),
      // Croisillon pliant sous l'assise.
      ...SIDES.map((s): Part => ({ g: bar([-s * 0.46 * sw, 0.21, -0.05], [s * 0.46 * sw, seatH - 0.03, -0.05], 0.011) })),
    ],
    upholstery: [
      { g: puffBox(sw * 0.94, 0.065, sd * 0.94, { radius: 0.03, crown: 0.012 }), pos: [0, seatH + 0.015, 0] },
      { g: reshape(puffBox(sw * 0.94, backH * 0.72, 0.03, { radius: 0.013 }), (x, y, z) => [x, y, z - 0.03 * (1 - (x / (sw * 0.47)) ** 2)]), pos: [0, seatH + backH * 0.5, -0.48 * sd], rot: [-0.06, 0, 0] },
      ...SIDES.map((s): Part => ({ g: puffBox(0.055, 0.03, sd * 0.56, { radius: 0.014 }), pos: [s * 0.47 * sw, seatH + 0.215, -0.08 * sd] })),
    ],
    accent: SIDES.flatMap((s): Part[] => [
      { g: new THREE.TorusGeometry(R - 0.012, 0.0135, 8, fine ? 40 : 28), pos: [s * wx, R, wz], rot: upright },
      { g: new THREE.CylinderGeometry(caster, caster, 0.03, 18), pos: [s * 0.47 * sw, caster, 0.32 * sd], rot: [0, 0, Math.PI / 2] },
      { g: bar([s * 0.47 * sw, seatH + backH * 0.98, -0.62 * sd], [s * 0.47 * sw, seatH + backH * 0.98, -0.8 * sd], 0.017, 8) },
    ]),
  };
};

/** Extrémités arrondies d'une coque de demi-largeur `w`. */
const rounded = (w: (t: number) => number, a: number, b: number) => (t: number) => {
  const cut = (e: number, len: number) => (e < len ? Math.max(0, 1 - (1 - e / len) ** 2.6) ** (1 / 2.6) : 1);
  return w(t) * cut(t, a) * cut(1 - t, b);
};

/** Porte-à-faux en S, moulé d'une pièce : dossier, assise, retour vers le sol et base évasée. */
const panton: Builder = ({ sw, sd, seatH, backH }, fine) => ({
  frame: [{
    g: shell(
      [[seatH + backH * 0.82, -0.56 * sd], [seatH + backH * 0.45, -0.47 * sd], [seatH + backH * 0.12, -0.36 * sd], [seatH - 0.005, -0.08 * sd], [seatH + 0.004, 0.3 * sd], [seatH - 0.03, 0.5 * sd], [seatH * 0.72, 0.46 * sd], [seatH * 0.4, 0.16 * sd], [seatH * 0.14, -0.06 * sd], [0.012, -0.44 * sd]],
      rounded((t) => sw * (0.46 + 0.05 * Math.cos(t * 9) + (t > 0.78 ? (t - 0.78) * 0.35 : 0)), 0.11, 0.03),
      (t) => 0.045 * Math.min(1, t * 9) - 0.085 * THREE.MathUtils.smoothstep(t, 0.48, 0.8),
      0.014,
      fine ? 40 : 28,
    ),
  }],
  upholstery: [],
});

/** Coque scandinave sur pieds en bois et entretoise filaire. */
const scandi: Builder = ({ sw, sd, seatH, backH }, fine) => ({
  frame: splayed(seatH - 0.03, [0.24 * sw, 0.24 * sd], [0.5 * sw, 0.48 * sd], 0.0165, 0.011),
  upholstery: [{
    g: shell(
      [[seatH + backH * 0.74, -0.6 * sd], [seatH + backH * 0.42, -0.54 * sd], [seatH + backH * 0.14, -0.43 * sd], [seatH - 0.002, -0.22 * sd], [seatH - 0.004, 0.12 * sd], [seatH + 0.012, 0.36 * sd], [seatH - 0.012, 0.52 * sd]],
      rounded((t) => sw * (0.54 + 0.05 * Math.sin(t * Math.PI)), 0.16, 0.1),
      (t) => 0.09 * Math.sin(Math.min(1, t * 1.15) * Math.PI) ** 1.2,
      0.009,
      fine ? 30 : 20,
      fine ? 12 : 8,
    ),
  }],
  accent: [
    ...SIDES.map((s): Part => ({ g: bar([-0.36 * sw, seatH * 0.5, -s * 0.35 * sd], [0.36 * sw, seatH * 0.5, s * 0.35 * sd], 0.0035, 5) })),
    ...SIDES.map((s): Part => ({ g: bar([s * 0.25 * sw, seatH - 0.035, -0.25 * sd], [s * 0.25 * sw, seatH - 0.035, 0.25 * sd], 0.006, 5) })),
    ...SIDES.map((s): Part => ({ g: bar([-0.25 * sw, seatH - 0.035, s * 0.25 * sd], [0.25 * sw, seatH - 0.035, s * 0.25 * sd], 0.006, 5) })),
  ],
});

/** Fauteuil de salle isolé : assise et dossier galbés entre deux joues. */
const theater: Builder = ({ sw, sd, seatH, backH }) => ({
  frame: [
    ...SIDES.map((s): Part => ({ g: puffBox(0.05, seatH + 0.12, sd * 0.62, { radius: 0.02 }), pos: [s * sw * 0.55, (seatH + 0.12) / 2, -0.06 * sd] })),
    { g: puffBox(sw * 1.02, 0.04, sd * 0.88, { radius: 0.018 }), pos: [0, seatH - 0.045, 0.02], rot: [-0.08, 0, 0] },
    { g: reshape(puffBox(sw * 1.0, backH * 0.98, 0.03, { radius: 0.014 }), (x, y, z) => [x, y, z + 0.5 * x * x]), pos: [0, seatH + backH * 0.5, -0.5 * sd], rot: [-0.12, 0, 0] },
  ],
  upholstery: [
    { g: puffBox(sw * 0.99, 0.12, sd * 0.94, { radius: 0.05, crown: 0.022, belly: 0.004 }), pos: [0, seatH + 0.02, 0.04], rot: [-0.08, 0, 0] },
    { g: reshape(puffBox(sw * 0.97, backH * 0.96, 0.095, { radius: 0.045, crown: 0.01 }), (x, y, z) => [x, y, z + 0.5 * x * x + (z > 0 ? 0.018 * Math.cos((y / backH) * 9 - 0.6) : 0)]), pos: [0, seatH + backH * 0.52, -0.38 * sd], rot: [-0.12, 0, 0] },
    ...SIDES.map((s): Part => ({ g: puffBox(0.075, 0.045, sd * 0.68, { radius: 0.021 }), pos: [s * sw * 0.55, seatH + 0.14, -0.04 * sd] })),
  ],
});

type ArmDims = { W: number; D: number; base: number; frameLegs: Part[]; cushion: Part };

/** Partie commune des fauteuils : pieds, ceinture et coussin d'assise. */
function armBase({ sw, sd, seatH }: ChairDims, o: { foot?: number; r?: number } = {}): ArmDims {
  const W = sw + 0.17;
  const D = sd + 0.14;
  const base = seatH * 0.36;
  return {
    W,
    D,
    base,
    frameLegs: splayed(base + 0.01, [W * 0.4, D * 0.38], [W * (o.foot ?? 0.43), D * 0.42], o.r ?? 0.021, 0.013),
    cushion: { g: puffBox(sw * 0.99, 0.15, sd * 0.94, { radius: 0.05, crown: 0.03, belly: 0.008, crease: 0.004 }), pos: [0, seatH, 0.07] },
  };
}

/** Classique : dossier capitonné, accoudoirs roulés. */
const classic: Builder = (d) => {
  const { sw, seatH, backH } = d;
  const { W, D, base, frameLegs, cushion } = armBase(d);
  const h = backH * 0.66;
  const armY = seatH + 0.2;
  const roll = 0.062;
  return {
    frame: frameLegs,
    upholstery: [
      { g: puffBox(W, seatH - base - 0.05, D, { radius: 0.025 }), pos: [0, (base + seatH - 0.05) / 2, 0] },
      cushion,
      { g: tufted(W * 0.96, h + 0.12, 0.13, 6, 5), pos: [0, seatH + h / 2 - 0.02, -D / 2 + 0.06], rot: [-0.13, 0, 0] },
      ...SIDES.flatMap((s): Part[] => [
        { g: puffBox(0.085, armY - base, D * 0.9, { radius: 0.03 }), pos: [s * (sw / 2 + 0.043), (armY + base) / 2, 0.02] },
        { g: rollGeometry(roll, D * 0.92), pos: [s * (sw / 2 + 0.058), armY, 0.025] },
      ]),
      { g: rollGeometry(0.048, W * 0.94), pos: [0, seatH + h + 0.02, -D / 2 - 0.045], rot: [0, Math.PI / 2, 0] },
    ],
  };
};

/** Boudin rembourré le long de Z, bouts arrondis. */
function rollGeometry(r: number, len: number): THREE.BufferGeometry {
  const e = r * 0.35;
  return lathe([[0, -len / 2], [r * 0.72, -len / 2], [r * 0.94, -len / 2 + e * 0.5], [r, -len / 2 + e], [r, len / 2 - e], [r * 0.94, len / 2 - e * 0.5], [r * 0.72, len / 2], [0, len / 2]], 18).rotateX(Math.PI / 2);
}

/** Club : dossier et accoudoirs d'une seule courbe basse. */
const club: Builder = (d) => {
  const { seatH, backH } = d;
  const { W, D, base, frameLegs, cushion } = armBase(d, { foot: 0.4 });
  const x = W / 2 - 0.06;
  const path: Array<[number, number]> = [[x, D / 2 - 0.02], [x, D * 0.12], [x * 0.93, -D * 0.2], [x * 0.55, -D * 0.41], [0, -D * 0.45], [-x * 0.55, -D * 0.41], [-x * 0.93, -D * 0.2], [-x, D * 0.12], [-x, D / 2 - 0.02]];
  return {
    frame: frameLegs,
    upholstery: [
      { g: puffBox(W * 0.86, seatH - base - 0.05, D * 0.92, { radius: 0.03 }), pos: [0, (base + seatH - 0.05) / 2, 0.02] },
      cushion,
      { g: wall(path, (t) => [base, seatH + 0.2 + backH * 0.2 * Math.sin(Math.PI * t) ** 1.5], 0.125, 40) },
    ],
  };
};

/** Lounge : assise profonde, dossier très incliné, gros coussins. */
const lounge: Builder = (d) => {
  const { sw, seatH, backH } = d;
  const { W, D, base, frameLegs } = armBase(d, { foot: 0.47, r: 0.018 });
  const h = backH * 0.72;
  return {
    frame: [...frameLegs, { g: puffBox(W * 0.98, 0.035, D * 0.98, { radius: 0.012 }), pos: [0, base + 0.01, 0] }],
    upholstery: [
      { g: puffBox(sw * 1.04, 0.2, D * 0.96, { radius: 0.065, crown: 0.035, belly: 0.012, crease: 0.006 }), pos: [0, seatH - 0.055, 0.05], rot: [-0.06, 0, 0] },
      { g: puffBox(sw * 1.04, h, 0.17, { radius: 0.075, belly: 0.03, crease: 0.004 }), pos: [0, seatH + h * 0.42, -D / 2 + 0.03], rot: [-0.3, 0, 0] },
      { g: puffBox(sw * 0.7, 0.17, 0.12, { radius: 0.055, belly: 0.015 }), pos: [0, seatH + h * 0.82, -D / 2 + 0.03], rot: [-0.3, 0, 0] },
      ...SIDES.map((s): Part => ({ g: puffBox(0.09, 0.27, D * 0.86, { radius: 0.042, crown: 0.012, belly: 0.006 }), pos: [s * (sw / 2 + 0.06), seatH + 0.02, 0.01] })),
    ],
  };
};

/** Bergère : cadre de bois mouluré, manchettes garnies, coussin libre. */
const bergere: Builder = (d, fine) => {
  const { sw, sd, seatH, backH } = d;
  const { W, D } = armBase(d);
  const h = backH * 0.78;
  const cy = seatH + 0.03 + h / 2;
  const tilt: Vec3 = [-0.12, 0, 0];
  const x = W / 2 - 0.05;
  const legs = legGeometry(seatH * 0.72, 0.026, 0.015, 'turned');
  return {
    frame: [
      ...SIDES.flatMap((sx) => SIDES.map((sz): Part => ({ g: legs, pos: [sx * W * 0.42, seatH * 0.36, sz * D * 0.4] }))),
      { g: outlineTubeGeometry(W * 0.92, D * 0.92, 0.3, 0.026, fine), pos: [0, seatH * 0.72, 0], rot: FLAT },
      { g: outlineTubeGeometry(W * 0.9, h, 0.5, 0.021, fine), pos: [0, cy, -D * 0.42], rot: tilt },
      // Petite palmette au sommet du dossier.
      { g: new THREE.SphereGeometry(0.03, 10, 8), pos: [0, cy + h / 2 + 0.012, -D * 0.42 - h * 0.06], scale: [2.2, 0.9, 0.7] },
      ...SIDES.map((s): Part => ({ g: rod([[s * W * 0.44, seatH + 0.26, -D * 0.42], [s * x * 1.06, seatH + 0.235, -D * 0.05], [s * x * 1.06, seatH + 0.225, D * 0.2], [s * x, seatH + 0.17, D * 0.27], [s * x * 0.98, seatH * 0.74, D * 0.32]], 0.018, 22, 7) })),
    ],
    upholstery: [
      { g: puffBox(W * 0.88, 0.09, D * 0.88, { radius: 0.03 }), pos: [0, seatH * 0.8, 0] },
      { g: puffBox(sw * 1.02, 0.14, sd * 1.02, { radius: 0.055, crown: 0.035, belly: 0.01, crease: 0.004 }), pos: [0, seatH, 0.05] },
      { g: paddedPanelGeometry(W * 0.87, h * 0.97, 0.1, 0.5, fine), pos: [0, cy, -D * 0.42 + 0.008], rot: tilt },
      ...SIDES.map((s): Part => ({ g: puffBox(0.05, 0.034, D * 0.3, { radius: 0.016 }), pos: [s * x * 1.05, seatH + 0.25, D * 0.02] })),
    ],
  };
};

/** Moderne : volumes nets, accoudoirs fins, pieds fuselés. */
const modern: Builder = (d) => {
  const { sw, seatH, backH } = d;
  const { W, D, base, frameLegs, cushion } = armBase(d, { foot: 0.46, r: 0.017 });
  const h = backH * 0.6;
  return {
    frame: frameLegs,
    upholstery: [
      { g: puffBox(W, seatH - base - 0.05, D, { radius: 0.018 }), pos: [0, (base + seatH - 0.05) / 2, 0] },
      cushion,
      { g: puffBox(W, h + 0.1, 0.09, { radius: 0.028 }), pos: [0, seatH + h / 2, -D / 2 + 0.045], rot: [-0.08, 0, 0] },
      { g: puffBox(sw * 0.96, 0.15, h * 0.8, { radius: 0.055, crown: 0.03, belly: 0.008, crease: 0.004 }), pos: [0, seatH + 0.06 + h * 0.42, -D / 2 + 0.14], rot: [Math.PI / 2 - 0.16, 0, 0] },
      ...SIDES.map((s): Part => ({ g: puffBox(0.065, seatH + 0.17 - base, D, { radius: 0.024 }), pos: [s * (W / 2 - 0.033), (base + seatH + 0.17) / 2, 0] })),
    ],
  };
};

/** Windsor : assise creusée, pieds évasés à entretoise en H, fuseaux tenus par l'arceau. */
const windsor: Builder = ({ sw, sd, seatH, backH }, fine) => {
  const sides = fine ? 8 : 5;
  const bowW = 0.36 * sw;
  const bowH = backH * 0.92;
  const lean = (y: number) => -0.4 * sd - y * 0.2;
  // Arceau en anse de panier, incliné vers l'arrière.
  const bow = (a: number): Vec3 => {
    const y = bowH * Math.sin(a) ** 0.72;
    return [Math.cos(a) * bowW * (1 + 0.5 * Math.sin(a) * Math.abs(Math.cos(a)) ** 0.5), seatH + y, lean(y)];
  };
  const spindles = 7;
  const legTop = seatH - 0.02;
  return {
    frame: [
      ...splayed(legTop, [0.28 * sw, 0.27 * sd], [0.46 * sw, 0.46 * sd], 0.017, 0.0115),
      { g: rod([[bow(0.04)[0], seatH, lean(0)], ...Array.from({ length: 13 }, (_, i) => bow(0.08 + (i / 12) * (Math.PI - 0.16))), [bow(Math.PI - 0.04)[0], seatH, lean(0)]], 0.0125, fine ? 40 : 24, sides) },
      ...Array.from({ length: spindles }, (_, i): Part => {
        const a = Math.PI * (0.16 + (0.68 * i) / (spindles - 1));
        const top = bow(a);
        return { g: bar([top[0] * 0.78, seatH, lean(0)], top, 0.0062, 5) };
      }),
      ...SIDES.map((s): Part => ({ g: bar([s * 0.385 * sw, seatH * 0.42, -0.385 * sd], [s * 0.385 * sw, seatH * 0.42, 0.385 * sd], 0.0095, 5) })),
      { g: bar([-0.385 * sw, seatH * 0.42, 0], [0.385 * sw, seatH * 0.42, 0], 0.0095, 5) },
    ],
    upholstery: [{
      // Selle : plus creuse au centre arrière, chant arrondi.
      g: reshape(paddedPanelGeometry(sw * 1.04, sd * 1.04, 0.042, 0.72, fine), (x, y, z) => [x, y, z - (z > 0 ? 0.012 * Math.max(0, 1 - (x * x + (y + 0.03) ** 2) / 0.022) : 0)]),
      pos: [0, seatH, 0],
      rot: FLAT,
    }],
  };
};

/** Bistrot en hêtre courbé : pieds arrière et dossier d'un seul arceau, seconde boucle intérieure. */
const bistro: Builder = ({ sw, sd, seatH, backH }, fine) => {
  const r = Math.min(sw, sd) * 0.5;
  const sides = fine ? 8 : 5;
  const y = (t: number) => seatH + backH * t;
  const outer = mirrored([[-r * 0.86, 0, -r * 1.12], [-r * 0.8, seatH * 0.6, -r * 0.92], [-r * 0.78, seatH, -r * 0.84], [-r * 0.86, y(0.35), -r * 0.98], [-r * 0.82, y(0.62), -r * 1.12], [-r * 0.5, y(0.82), -r * 1.2], [0, y(0.88), -r * 1.22]]);
  const inner = mirrored([[-r * 0.44, seatH, -r * 0.92], [-r * 0.52, y(0.3), -r * 0.99], [-r * 0.45, y(0.52), -r * 1.09], [-r * 0.22, y(0.64), -r * 1.14], [0, y(0.67), -r * 1.15]]);
  return {
    frame: [
      { g: rod(outer, 0.0125, fine ? 56 : 32, sides) },
      { g: rod(inner, 0.0095, fine ? 36 : 22, sides) },
      ...SIDES.map((s): Part => ({ g: rod([[s * r * 0.66, seatH, r * 0.68], [s * r * 0.74, seatH * 0.55, r * 0.78], [s * r * 0.86, 0, r * 0.94]], 0.0125, 8, sides) })),
      { g: new THREE.TorusGeometry(r * 0.99, 0.016, 8, fine ? 40 : 28), pos: [0, seatH, 0], rot: FLAT },
      { g: new THREE.TorusGeometry(r * 0.96, 0.0075, 6, fine ? 36 : 24), pos: [0, seatH * 0.45, 0], rot: FLAT },
    ],
    upholstery: [{ g: roundPad(r * 0.985, 0.008, fine ? 32 : 20), pos: [0, seatH + 0.002, 0] }],
  };
};

/** Tulipe : coque en corolle sur pied trompette, galette d'assise. */
const tulip: Builder = ({ sw, sd, seatH, backH }, fine) => ({
  frame: [
    { g: lathe([[0, 0], [sw * 0.56, 0], [sw * 0.565, 0.005], [sw * 0.5, 0.012], [sw * 0.3, 0.026], [0.05, 0.06], [0.03, 0.12], [0.027, seatH * 0.55], [0.04, seatH * 0.78], [0.1, seatH - 0.03], [0, seatH - 0.02]], 36) },
    {
      g: shell(
        [[seatH + backH * 1.12, -0.62 * sd], [seatH + backH * 0.7, -0.55 * sd], [seatH + backH * 0.24, -0.43 * sd], [seatH - 0.02, -0.2 * sd], [seatH - 0.026, 0.12 * sd], [seatH - 0.012, 0.4 * sd], [seatH - 0.02, 0.54 * sd]],
        rounded((t) => sw * (0.5 + 0.1 * Math.sin(t * Math.PI)), 0.2, 0.14),
        (t) => 0.11 * Math.sin(Math.min(1, t * 1.1) * Math.PI),
        0.011,
        fine ? 32 : 20,
        fine ? 12 : 8,
      ),
    },
  ],
  upholstery: [{ g: roundPad(sw * 0.4, 0.034, fine ? 32 : 20), pos: [0, seatH - 0.012, 0.03] }],
});

/** Acapulco : anneau d'acier en poire, cordes tendues vers le creux de l'assise. */
const acapulco: Builder = ({ sw, sd, seatH, backH }, fine) => {
  // a = 0 au bord avant, π au sommet du dossier.
  const rim = (a: number): Vec3 => {
    const up = (1 - Math.cos(a)) / 2;
    return [Math.sin(a) * sw * (0.6 - 0.1 * up), seatH - 0.02 + backH * 0.95 * up ** 1.9, sd * (0.5 - 1.12 * up)];
  };
  const hub: Vec3 = [0, seatH - 0.1, -0.12 * sd];
  const cords = fine ? 44 : 28;
  return {
    frame: [
      { g: rod(Array.from({ length: 24 }, (_, i) => rim((i / 24) * Math.PI * 2)), 0.0105, fine ? 64 : 40, 6, true) },
      ...SIDES.map((s): Part => ({ g: rod([rim(s * 0.75), [s * 0.36 * sw, seatH * 0.5, 0.3 * sd], [s * 0.42 * sw, 0, 0.44 * sd]], 0.0105, 10) })),
      ...SIDES.map((s): Part => ({ g: rod([rim(s * 2.1), [s * 0.36 * sw, seatH * 0.55, -0.4 * sd], [s * 0.34 * sw, 0, -0.52 * sd]], 0.0105, 10) })),
      { g: bar([-0.38 * sw, seatH * 0.35, 0.36 * sd], [0.38 * sw, seatH * 0.35, 0.36 * sd], 0.008) },
    ],
    upholstery: [
      ...Array.from({ length: cords }, (_, i): Part => {
        const p = rim(((i + 0.5) / cords) * Math.PI * 2);
        // La corde plonge un peu entre l'anneau et le creux.
        const mid: Vec3 = [(p[0] + hub[0]) * 0.5, (p[1] + hub[1]) * 0.5 - 0.035, (p[2] + hub[2]) * 0.5 - 0.02];
        return { g: rod([p, mid, hub], 0.0042, 5, 4) };
      }),
      { g: roundPad(0.035, 0.012, 12), pos: hub },
    ],
  };
};

const BUILDERS: Record<SeatingKind, Builder> = {
  crossback, folding, wishbone, ghost, office, stool, barstool, pouf, wheelchair, panton, scandi, theater, classic, club, lounge, bergere, modern, windsor, bistro, tulip, acapulco,
};

/** Modèle complet d'un siège, par matière. Une matière absente du modèle rend une géométrie vide. */
export function seatingModel(kind: SeatingKind, d: ChairDims, fine = true): SeatingModel {
  const key = `seat:${kind}:${[d.sw, d.sh, d.sd, d.seatH, d.backH].map((n) => Math.round(n * 1000)).join(':')}:${Number(fine)}`;
  let parts: ReturnType<Builder> | null = null;
  const pick = (name: 'frame' | 'upholstery' | 'accent') =>
    cachedGeometry(`${key}:${name}`, () => {
      parts ??= BUILDERS[kind](d, fine);
      const list = parts[name];
      return list?.length ? mergeParts(list) : new THREE.BufferGeometry();
    });
  const hasAccent = kind === 'office' || kind === 'wheelchair' || kind === 'scandi';
  return { frame: pick('frame'), upholstery: pick('upholstery'), ...(hasAccent ? { accent: pick('accent') } : {}) };
}
