/**
 * Maillage d’une tribune ou d’un gradin (repère local de `roomStands.ts`, en mètres) :
 * marches, contremarches, escaliers à demi-marches, dessous de balcon, garde-corps,
 * et coques de sièges tirées en bandes — un stade de 80 000 places reste léger.
 */
import * as THREE from 'three';
import { balconySlabM } from '@/lib/roomImportedSeating';
import {
  DESK_M,
  STAND_SEAT_PITCH_M,
  benchHeightM,
  benchSpanM,
  hillSpreadM,
  standAisles,
  standDepthM,
  standFrame,
  standPoint,
  standRowLengthM,
  standRowY,
  standSectionSeats,
  standSectionSpan,
  standTopM,
  type StandSpec,
} from '@/lib/roomStands';

/** Ajoute des quadrilatères à un maillage unique (positions, normales, UV en mètres). */
class QuadMesh {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private idx: number[] = [];

  /** Sommets dans l’ordre du contour, vus de face ; normales données ou déduites. */
  quad(p: number[][], uvs: number[][], normals?: number[][]) {
    const base = this.pos.length / 3;
    let flat = normals;
    if (!flat) {
      const [a, b, , d] = p;
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const l = Math.hypot(n[0], n[1], n[2]) || 1;
      flat = [n, n, n, n].map((x) => x.map((c) => c / l));
    }
    for (let i = 0; i < 4; i += 1) {
      this.pos.push(p[i][0], p[i][1], p[i][2]);
      this.nor.push(flat[i][0], flat[i][1], flat[i][2]);
      this.uv.push(uvs[i][0], uvs[i][1]);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  get empty() {
    return this.idx.length === 0;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

export interface StandGeometries {
  /** Structure : marches, contremarches, murs latéraux et arrière. */
  body: THREE.BufferGeometry;
  /** Escaliers entre les blocs. */
  stairs: THREE.BufferGeometry | null;
  /** Bande antidérapante au nez des marches d’escalier. */
  nosing: THREE.BufferGeometry | null;
  /** Dessous et façade d’un balcon. */
  soffit: THREE.BufferGeometry | null;
  /** Coques de sièges (tribunes à placement par bloc). */
  seats: THREE.BufferGeometry | null;
  /** Pupitres continus : plateau et panneau avant. */
  desks: THREE.BufferGeometry | null;
  /** Bancs continus de bois ou de pierre. */
  benches: THREE.BufferGeometry | null;
  /** Colline enherbée au dos d’un théâtre antique. */
  hill: THREE.BufferGeometry | null;
  /** Façade à arcades : une baie par unité d’UV en largeur, un étage par unité en hauteur. */
  arcade: THREE.BufferGeometry | null;
  /** Garde-corps : lisses et poteaux. */
  rails: THREE.BufferGeometry | null;
  /** Bandeau plein à l’avant d’un balcon ou d’un anneau supérieur. */
  front: THREE.BufferGeometry | null;
  /** Ossature sous un anneau suspendu, et auvent au-dessus d’une tribune couverte. */
  frame: THREE.BufferGeometry | null;
}

/** Profil d’un siège de stade (distance au nez de la marche, hauteur) : assise, creux, dossier. */
const SEAT_PROFILE: Array<[number, number]> = [
  [0.3, 0.38], [0.33, 0.435], [0.5, 0.405], [0.66, 0.42], [0.735, 0.56], [0.77, 0.82], [0.79, 0.825], [0.765, 0.6], [0.74, 0.36],
];

/** Rail et potelets : boîtes fines alignées sur le contour. */
function addBar(mesh: QuadMesh, a: THREE.Vector3, b: THREE.Vector3, half: number) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  if (len < 1e-4) return;
  dir.divideScalar(len);
  const up = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3().crossVectors(dir, up).normalize().multiplyScalar(half);
  const top = new THREE.Vector3().crossVectors(side, dir).normalize().multiplyScalar(half);
  const at = (p: THREE.Vector3, s: number, t: number) => [p.x + side.x * s + top.x * t, p.y + side.y * s + top.y * t, p.z + side.z * s + top.z * t];
  const faces: Array<[number, number, number, number]> = [[1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1], [-1, -1, 1, -1]];
  for (const [s0, t0, s1, t1] of faces) {
    mesh.quad([at(a, s0, t0), at(a, s1, t1), at(b, s1, t1), at(b, s0, t0)], [[0, 0], [1, 0], [1, len], [0, len]]);
  }
}

/** Herbe de colline : plages plus sèches et plus grasses, pour casser la répétition de l’image. */
function grassTones(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const at = g.attributes.position;
  const tones = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i += 1) {
    const [x, z] = [at.getX(i), at.getZ(i)];
    const n = 0.5 + 0.25 * Math.sin(x * 0.13 + 1.7 * Math.sin(z * 0.07)) + 0.25 * Math.sin(z * 0.19 + 2.1 * Math.sin(x * 0.05 + 1));
    tones.set([0.72 + 0.3 * n, 0.74 + 0.18 * n, 0.62 + 0.12 * n], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(tones, 3));
  return g;
}

export function buildStandGeometries(spec: StandSpec, opts: { lowDetail?: boolean } = {}): StandGeometries {
  const frame = standFrame(spec);
  const depth = standDepthM(spec);
  const ring = standAisles(spec) === spec.sections;
  const arc = spec.shape === 'arc';
  const at = (u: number, r: number, y: number): number[] => {
    const [x, z] = standPoint(spec, u, r, frame);
    return [x, y, z];
  };
  const outward = (u: number): number[] => {
    if (!arc) return [0, 0, 1];
    const a = ((u - 0.5) * (spec.sweepDeg ?? 90) * Math.PI) / 180;
    return [Math.sin(a), 0, Math.cos(a)];
  };
  // Assez de facettes pour que l’arc paraisse lisse : une corde de 1,5 m environ, 6° au plus.
  const chord = opts.lowDetail ? 3 : 1.5;
  const segs = arc ? Math.max(4, Math.min(opts.lowDetail ? 72 : 160, Math.ceil(Math.max((spec.sweepDeg ?? 90) / 6, standRowLengthM(spec, spec.rows) / chord)))) : 1;
  const us = Array.from({ length: segs + 1 }, (_, i) => i / segs);

  const body = new QuadMesh();
  const slab = balconySlabM(spec);
  const lowAt = (row: number) => (spec.suspended ? standRowY(spec, row) - slab : 0);
  for (let row = 0; row < spec.rows; row += 1) {
    const y = standRowY(spec, row);
    const below = row === 0 ? lowAt(0) : standRowY(spec, row - 1);
    const r0 = row * spec.rowDepthM;
    const r1 = r0 + spec.rowDepthM;
    const length = standRowLengthM(spec, row);
    for (let i = 0; i < segs; i += 1) {
      const a = us[i];
      const b = us[i + 1];
      const ua = a * length;
      const ub = b * length;
      const na = outward(a).map((c) => -c);
      const nb = outward(b).map((c) => -c);
      const up = [0, 1, 0];
      if (y > 0.001) {
        body.quad([at(a, r0, y), at(a, r1, y), at(b, r1, y), at(b, r0, y)], [[ua, r0], [ua, r1], [ub, r1], [ub, r0]], [up, up, up, up]);
      }
      if (y - below > 0.001) {
        body.quad([at(a, r0, below), at(a, r0, y), at(b, r0, y), at(b, r0, below)], [[ua, below], [ua, y], [ub, y], [ub, below]], [na, na, nb, nb]);
      }
    }
  }
  // Mur arrière avec acrotère d’un mètre, et flancs de la tribune.
  const top = standTopM(spec);
  const hillside = spec.outside === 'hill' && !spec.suspended;
  const parapet = top > 1.2 && !hillside ? 1 : 0;
  const backLow = lowAt(spec.rows - 1);
  const thick = 0.18;
  for (let i = 0; i < segs; i += 1) {
    const a = us[i];
    const b = us[i + 1];
    const L = standRowLengthM(spec, spec.rows - 1);
    const na = outward(a);
    const nb = outward(b);
    const high = top + parapet;
    if (hillside) continue;
    if (spec.outside !== 'arcade' || spec.suspended) body.quad([at(b, depth, backLow), at(b, depth, high), at(a, depth, high), at(a, depth, backLow)], [[b * L, backLow], [b * L, high], [a * L, high], [a * L, backLow]], [nb, nb, na, na]);
    if (parapet) {
      const ma = na.map((c) => -c);
      const mb = nb.map((c) => -c);
      body.quad([at(a, depth - thick, top), at(a, depth - thick, high), at(b, depth - thick, high), at(b, depth - thick, top)], [[a * L, top], [a * L, high], [b * L, high], [b * L, top]], [ma, ma, mb, mb]);
      const up = [0, 1, 0];
      body.quad([at(a, depth - thick, high), at(a, depth, high), at(b, depth, high), at(b, depth - thick, high)], [[a * L, 0], [a * L, thick], [b * L, thick], [b * L, 0]], [up, up, up, up]);
    }
  }
  if (!ring) {
    for (const u of [0, 1]) {
      for (let row = 0; row < spec.rows; row += 1) {
        const r0 = row * spec.rowDepthM;
        const r1 = r0 + spec.rowDepthM;
        const y = standRowY(spec, row);
        const low = lowAt(row);
        if (y - low < 0.01) continue;
        const p = u === 0
          ? [at(0, r1, low), at(0, r1, y), at(0, r0, y), at(0, r0, low)]
          : [at(1, r0, low), at(1, r0, y), at(1, r1, y), at(1, r1, low)];
        const t = u === 0 ? [[r1, low], [r1, y], [r0, y], [r0, low]] : [[r0, low], [r0, y], [r1, y], [r1, low]];
        body.quad(p, t);
      }
    }
  }

  // Dos du monument : talus d’herbe, ou étages d’arcades.
  let hill: QuadMesh | null = null;
  let arcade: QuadMesh | null = null;
  if (hillside && top > 0.3) {
    hill = new QuadMesh();
    const spread = hillSpreadM(spec);
    // Profil doux : palier derrière le dernier rang, pente, puis raccord au terrain.
    const slope: Array<[number, number]> = [[0, 1], [Math.min(2, spread * 0.2), 0.995], [spread * 0.35, 0.8], [spread * 0.65, 0.36], [spread * 0.88, 0.08], [spread, 0]];
    // Pente resserrée : la teinte de l’herbe varie d’un pas à l’autre.
    const fine = slope.flatMap(([r, h], j) => {
      const next = slope[j + 1];
      return next ? [0, 1, 2].map((k): [number, number] => [r + ((next[0] - r) * k) / 3, h + ((next[1] - h) * k) / 3]) : [[r, h] as [number, number]];
    });
    const L = standRowLengthM(spec, spec.rows - 1);
    // Aux deux bouts, la colline redescend en éventail le long des murs de soutènement.
    for (let i = 0; i < segs; i += 1) {
      const [a, b] = [us[i], us[i + 1]];
      for (let j = 0; j < fine.length - 1; j += 1) {
        const [r0, h0] = fine[j];
        const [r1, h1] = fine[j + 1];
        const tilt = Math.atan2((h0 - h1) * top, r1 - r0);
        const n = (u: number) => { const o = outward(u); return [o[0] * Math.sin(tilt), Math.cos(tilt), o[2] * Math.sin(tilt)]; };
        hill.quad([at(a, depth + r0, h0 * top), at(a, depth + r1, h1 * top), at(b, depth + r1, h1 * top), at(b, depth + r0, h0 * top)], [[a * L, r0], [a * L, r1], [b * L, r1], [b * L, r0]], [n(a), n(a), n(b), n(b)]);
      }
    }
    if (!ring) {
      for (const u of [0, 1]) {
        for (let j = 0; j < slope.length - 1; j += 1) {
          const [r0, h0] = slope[j];
          const [r1, h1] = slope[j + 1];
          const p = [at(u, depth + r0, 0), at(u, depth + r0, h0 * top), at(u, depth + r1, h1 * top), at(u, depth + r1, 0)];
          const t = [[r0, 0], [r0, h0 * top], [r1, h1 * top], [r1, 0]];
          body.quad(u ? p : p.reverse(), u ? t : t.reverse());
        }
      }
    }
  }
  if (spec.outside === 'arcade' && !spec.suspended) {
    arcade = new QuadMesh();
    const L = standRowLengthM(spec, spec.rows - 1);
    const high = top + parapet;
    const levels = Math.max(1, Math.round(high / 9));
    const bays = Math.max(1, Math.round(L / 4.6));
    for (let i = 0; i < segs; i += 1) {
      const [a, b] = [us[i], us[i + 1]];
      const [na, nb] = [outward(a), outward(b)];
      arcade.quad([at(b, depth, 0), at(b, depth, high), at(a, depth, high), at(a, depth, 0)], [[b * bays, 0], [b * bays, levels], [a * bays, levels], [a * bays, 0]], [nb, nb, na, na]);
    }
  }

  // Dessous du balcon : plafond incliné qui suit la pente, et bandeau de façade.
  let soffit: QuadMesh | null = null;
  if (spec.suspended) {
    soffit = new QuadMesh();
    const L = standRowLengthM(spec, spec.rows / 2);
    for (let i = 0; i < segs; i += 1) {
      const a = us[i];
      const b = us[i + 1];
      const y0 = lowAt(0);
      soffit.quad([at(a, 0, y0), at(b, 0, y0), at(b, depth, backLow), at(a, depth, backLow)], [[a * L, 0], [b * L, 0], [b * L, depth], [a * L, depth]]);
    }
  }

  // Escaliers : une demi-marche devant chaque contremarche, sur la largeur de l’allée.
  const stairs = new QuadMesh();
  const nosing = new QuadMesh();
  const aisles = ring ? spec.sections : spec.sections - 1;
  if (spec.riseM > 0.05) {
    for (let k = 0; k < aisles; k += 1) {
      const u = (ring ? k : k + 1) / spec.sections;
      for (let row = 0; row < spec.rows; row += 1) {
        const length = standRowLengthM(spec, row);
        const half = spec.aisleM / 2 / length;
        const y = standRowY(spec, row);
        const rFront = row * spec.rowDepthM;
        const steps = row > 0 && spec.riseM > 0.22 ? 1 : 0;
        const ua = u - half;
        const ub = u + half;
        const step = (r0: number, r1: number, yLow: number, yTop: number) => {
          stairs.quad([at(ua, r0, yTop), at(ua, r1, yTop), at(ub, r1, yTop), at(ub, r0, yTop)], [[0, r0], [0, r1], [spec.aisleM, r1], [spec.aisleM, r0]]);
          stairs.quad([at(ua, r0, yLow), at(ua, r0, yTop), at(ub, r0, yTop), at(ub, r0, yLow)], [[0, yLow], [0, yTop], [spec.aisleM, yTop], [spec.aisleM, yLow]]);
          stairs.quad([at(ua, r1, yLow), at(ua, r1, yTop), at(ua, r0, yTop), at(ua, r0, yLow)], [[r1, yLow], [r1, yTop], [r0, yTop], [r0, yLow]]);
          stairs.quad([at(ub, r0, yLow), at(ub, r0, yTop), at(ub, r1, yTop), at(ub, r1, yLow)], [[r0, yLow], [r0, yTop], [r1, yTop], [r1, yLow]]);
          nosing.quad([at(ua, r0 + 0.005, yTop + 0.006), at(ua, r0 + 0.06, yTop + 0.006), at(ub, r0 + 0.06, yTop + 0.006), at(ub, r0 + 0.005, yTop + 0.006)], [[0, 0], [0, 1], [1, 1], [1, 0]]);
        };
        if (steps) step(rFront - 0.34, rFront + 0.004, y - spec.riseM, y - spec.riseM / 2);
        nosing.quad([at(ua, rFront + 0.005, y + 0.006), at(ua, rFront + 0.06, y + 0.006), at(ub, rFront + 0.06, y + 0.006), at(ub, rFront + 0.005, y + 0.006)], [[0, 0], [0, 1], [1, 1], [1, 0]]);
      }
    }
  }

  // Pupitres et bancs : un profil continu tiré le long du rang, d’un escalier à l’autre.
  const extrude = (mesh: QuadMesh, row: number, section: number, profile: ReadonlyArray<readonly [number, number]>) => {
    const length = standRowLengthM(spec, row);
    const [s0, s1] = standSectionSpan(spec, section, length);
    const parts = arc ? Math.max(1, Math.ceil((segs / spec.sections) * (opts.lowDetail ? 0.6 : 1))) : 1;
    const y = standRowY(spec, row);
    const r0 = row * spec.rowDepthM;
    let along = 0;
    profile.forEach(([r, h], j) => {
      const [r2, h2] = profile[(j + 1) % profile.length];
      const l = Math.hypot(r2 - r, h2 - h);
      if (l < 1e-4) return;
      const out = [-(h2 - h) / l, (r2 - r) / l];
      const n = (u: number) => { const o = outward(u); return [o[0] * out[0], out[1], o[2] * out[0]]; };
      for (let i = 0; i < parts; i += 1) {
        const a = s0 + ((s1 - s0) * i) / parts;
        const b = s0 + ((s1 - s0) * (i + 1)) / parts;
        // Fil du bois et assises de pierre dans la longueur du rang.
        mesh.quad([at(a, r0 + r, y + h), at(a, r0 + r2, y + h2), at(b, r0 + r2, y + h2), at(b, r0 + r, y + h)], [[a * length, along], [a * length, along + l], [b * length, along + l], [b * length, along]], [n(a), n(a), n(b), n(b)]);
      }
      along += l;
    });
    // Bouts, côté escalier.
    const [xs, ys] = [profile.map((p) => p[0]), profile.map((p) => p[1])];
    const box: Array<[number, number]> = [[Math.min(...xs), Math.min(...ys)], [Math.min(...xs), Math.max(...ys)], [Math.max(...xs), Math.max(...ys)], [Math.max(...xs), Math.min(...ys)]];
    mesh.quad([...box].reverse().map(([r, h]) => at(s0, r0 + r, y + h)), [...box].reverse().map(([r, h]) => [r, h]));
    mesh.quad(box.map(([r, h]) => at(s1, r0 + r, y + h)), box.map(([r, h]) => [r, h]));
  };
  const slabProfile = (r0: number, r1: number, y0: number, y1: number): Array<[number, number]> => [[r0, y0], [r0, y1], [r1, y1], [r1, y0]];
  let desks: QuadMesh | null = null;
  let benches: QuadMesh | null = null;
  if (spec.seating === 'desk') {
    desks = new QuadMesh();
    for (let row = 0; row < spec.rows; row += 1) {
      for (let s = 0; s < spec.sections; s += 1) {
        if (standSectionSeats(spec, row) < 1) continue;
        extrude(desks, row, s, slabProfile(DESK_M.from, DESK_M.to, DESK_M.topM - 0.035, DESK_M.topM));
        extrude(desks, row, s, slabProfile(DESK_M.from + 0.03, DESK_M.from + 0.055, 0.02, DESK_M.topM - 0.035));
        if (!opts.lowDetail) extrude(desks, row, s, slabProfile(DESK_M.from + 0.06, DESK_M.to - 0.06, DESK_M.topM - 0.17, DESK_M.topM - 0.15));
      }
    }
  } else if (spec.seating === 'bench') {
    benches = new QuadMesh();
    const [b0, b1] = benchSpanM(spec);
    const high = benchHeightM(spec);
    for (let row = 0; row < spec.rows; row += 1) {
      for (let s = 0; s < spec.sections; s += 1) {
        if (standSectionSeats(spec, row) < 1) continue;
        if (spec.finish === 'stone' || spec.finish === 'concrete') {
          // Bloc taillé, évidé sous l’assise pour ramener les pieds.
          extrude(benches, row, s, [[b0 + 0.07, 0], [b0 + 0.05, high - 0.1], [b0, high - 0.08], [b0, high], [b1, high], [b1, 0]]);
        } else {
          extrude(benches, row, s, slabProfile(b0, b1, high - 0.05, high));
          extrude(benches, row, s, slabProfile(b0 + 0.13, b1 - 0.1, 0, high - 0.05));
        }
      }
    }
  }

  // Coques de sièges : une bande par rang et par bloc, découpée en places par la texture.
  let seats: QuadMesh | null = null;
  if (spec.seats > 0 && spec.seating !== 'bench') {
    seats = new QuadMesh();
    const profile = SEAT_PROFILE.map(([r, y]) => [r * Math.min(1.1, spec.rowDepthM / 0.8) + (spec.seating === 'desk' ? 0.06 : 0), y] as const);
    // Longueur développée du profil : la coordonnée v suit l’assise puis le dossier.
    const along = profile.map((_, i) => profile.slice(0, i).reduce((n, p, j) => n + Math.hypot(profile[j + 1][0] - p[0], profile[j + 1][1] - p[1]), 0));
    const total = along[along.length - 1];
    const slope = profile.map((_, i) => {
      const p = profile[Math.max(0, i - 1)];
      const q = profile[Math.min(profile.length - 1, i + 1)];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      return [-(q[1] - p[1]) / l, (q[0] - p[0]) / l] as const;
    });
    for (let row = 0; row < spec.rows; row += 1) {
      const length = standRowLengthM(spec, row);
      const y = standRowY(spec, row);
      const r0 = row * spec.rowDepthM;
      for (let s = 0; s < spec.sections; s += 1) {
        const count = standSectionSeats(spec, row);
        if (count < 1) continue;
        const [s0, s1] = standSectionSpan(spec, s, length);
        const mid = (s0 + s1) / 2;
        const half = Math.min((s1 - s0) / 2, (count * STAND_SEAT_PITCH_M) / 2 / length);
        const parts = arc ? Math.max(1, Math.ceil((segs / spec.sections) * (opts.lowDetail ? 0.6 : 1))) : 1;
        for (let i = 0; i < parts; i += 1) {
          const a = mid - half + (2 * half * i) / parts;
          const b = mid - half + (2 * half * (i + 1)) / parts;
          const ta = (count * i) / parts;
          const tb = (count * (i + 1)) / parts;
          const oa = outward(a);
          const ob = outward(b);
          for (let j = 0; j < profile.length - 1; j += 1) {
            const n = (o: number[], k: number) => [o[0] * slope[k][0], slope[k][1], o[2] * slope[k][0]];
            seats.quad(
              [at(a, r0 + profile[j][0], y + profile[j][1]), at(a, r0 + profile[j + 1][0], y + profile[j + 1][1]), at(b, r0 + profile[j + 1][0], y + profile[j + 1][1]), at(b, r0 + profile[j][0], y + profile[j][1])],
              [[ta, along[j] / total], [ta, along[j + 1] / total], [tb, along[j + 1] / total], [tb, along[j] / total]],
              [n(oa, j), n(oa, j + 1), n(ob, j + 1), n(ob, j)],
            );
          }
        }
      }
    }
  }

  // Avant d’un balcon : bandeau plein surmonté d’une lisse. Une tribune basse n’a qu’une rambarde.
  const rails = new QuadMesh();
  const front = new QuadMesh();
  // Monument de pierre : le mur nu, sans rambarde moderne.
  if (spec.baseM > 0.5 && (spec.suspended || (spec.finish !== 'stone' && spec.finish !== 'grass'))) {
    const y = spec.baseM;
    const n = arc ? segs : Math.max(1, Math.round((spec.lengthM ?? 12) / 2.5));
    const L = standRowLengthM(spec, 0);
    const solid = spec.suspended ? 0.72 : 0;
    const low = spec.suspended ? lowAt(0) - 0.12 : 0;
    const h = 1;
    const every = Math.max(1, Math.round(1.8 / (L / n)));
    for (let i = 0; i < n; i += 1) {
      const a = i / n;
      const b = (i + 1) / n;
      const v = (u: number, r: number, h1: number) => new THREE.Vector3(...(at(u, r, h1) as [number, number, number]));
      addBar(rails, v(a, 0.05, y + h), v(b, 0.05, y + h), 0.025);
      if (i % every === 0) addBar(rails, v(a, 0.05, y + solid), v(a, 0.05, y + h), 0.016);
      if (!solid) continue;
      const na = outward(a).map((c) => -c);
      const nb = outward(b).map((c) => -c);
      const up = [0, 1, 0];
      const lip = y + solid;
      front.quad([at(a, -0.08, low), at(a, -0.08, lip), at(b, -0.08, lip), at(b, -0.08, low)], [[a * L, 0], [a * L, lip - low], [b * L, lip - low], [b * L, 0]], [na, na, nb, nb]);
      front.quad([at(a, -0.08, lip), at(a, 0.1, lip), at(b, 0.1, lip), at(b, -0.08, lip)], [[a * L, 0], [a * L, 0.18], [b * L, 0.18], [b * L, 0]], [up, up, up, up]);
      front.quad([at(b, 0.1, y), at(b, 0.1, lip), at(a, 0.1, lip), at(a, 0.1, y)], [[b * L, 0], [b * L, solid], [a * L, solid], [a * L, 0]], [nb, nb, na, na].map((x) => x.map((c) => -c)));
      front.quad([at(a, 0, low), at(a, -0.08, low), at(b, -0.08, low), at(b, 0, low)], [[a * L, 0], [a * L, 0.08], [b * L, 0.08], [b * L, 0]]);
    }
  }

  // Anneau suspendu en béton : portiques inclinés du sol jusqu’au dernier rang, comme sous un stade.
  const structure = new QuadMesh();
  const point = (u: number, r: number, y: number) => new THREE.Vector3(...(at(u, r, y) as [number, number, number]));
  if (spec.suspended && spec.finish === 'concrete') {
    const L = standRowLengthM(spec, spec.rows - 1);
    const n = Math.max(2, Math.round(L / 7));
    const foot = depth * 0.62;
    const knee = Math.max(1, Math.min(spec.rows - 1, Math.round((foot / depth) * spec.rows)));
    for (let i = ring ? 1 : 0; i <= n; i += 1) {
      const u = Math.min(0.998, Math.max(0.002, i / n));
      addBar(structure, point(u, foot, 0), point(u, foot + 0.3, lowAt(knee) + 0.1), 0.42);
      addBar(structure, point(u, foot + 0.3, lowAt(knee) * 0.55), point(u, depth + 0.35, backLow + 0.2), 0.34);
      addBar(structure, point(u, depth + 0.35, backLow), point(u, depth + 0.35, top + parapet), 0.3);
    }
  }
  if (spec.roof) {
    // Auvent : une nappe qui part du dernier rang et couvre les deux tiers de la tribune.
    const reach = depth * 0.34;
    const back = top + 4.2;
    const edge = back + (depth - reach) * 0.16;
    for (let i = 0; i < segs; i += 1) {
      const a = us[i];
      const b = us[i + 1];
      const L = standRowLengthM(spec, spec.rows - 1);
      const sheet = (dy: number, flip: boolean) => {
        const p = [at(a, reach, edge + dy), at(a, depth + 1, back + dy), at(b, depth + 1, back + dy), at(b, reach, edge + dy)];
        const t = [[a * L, 0], [a * L, depth], [b * L, depth], [b * L, 0]];
        structure.quad(flip ? p.reverse() : p, flip ? t.reverse() : t);
      };
      sheet(0.25, false);
      sheet(0, true);
      structure.quad([at(a, reach, edge), at(a, reach, edge + 0.25), at(b, reach, edge + 0.25), at(b, reach, edge)], [[a * L, 0], [a * L, 0.25], [b * L, 0.25], [b * L, 0]]);
    }
    const posts = Math.max(1, Math.round(standRowLengthM(spec, spec.rows - 1) / 9));
    for (let i = 0; i <= posts; i += 1) addBar(structure, point(i / posts, depth + 0.6, backLow), point(i / posts, depth + 0.6, back), 0.2);
  }

  return {
    body: body.build(),
    stairs: stairs.empty ? null : stairs.build(),
    nosing: nosing.empty ? null : nosing.build(),
    soffit: soffit && !soffit.empty ? soffit.build() : null,
    seats: seats && !seats.empty ? seats.build() : null,
    desks: desks && !desks.empty ? desks.build() : null,
    benches: benches && !benches.empty ? benches.build() : null,
    hill: hill && !hill.empty ? grassTones(hill.build()) : null,
    arcade: arcade && !arcade.empty ? arcade.build() : null,
    rails: rails.empty ? null : rails.build(),
    front: front.empty ? null : front.build(),
    frame: structure.empty ? null : structure.build(),
  };
}
