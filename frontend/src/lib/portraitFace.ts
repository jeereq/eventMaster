/**
 * Où se trouve le visage dans la photo d'un invité, et quelle est sa teinte de peau.
 * Tout se passe sur l'appareil : la photo n'est envoyée à aucun service d'analyse.
 *
 * Repérage par cascade d'arbres de décision (méthode « pico », Nenad Markuš, licence MIT :
 * voir public/avatars/LICENCES.txt). Module pur, testé sans navigateur.
 */
export interface PortraitFace {
  /** Milieu entre les deux yeux, en part de l'image (0 à 1). */
  x: number;
  y: number;
  /** Écart entre les yeux, en part de la largeur de l'image. */
  eyes: number;
  /** Teinte moyenne de la peau (0 à 255), si le visage a été trouvé. */
  skin: [number, number, number] | null;
}

/** Portrait ordinaire, visage bien centré : ce qu'on suppose quand aucun visage n'est trouvé. */
export const DEFAULT_PORTRAIT_FACE: PortraitFace = { x: 0.5, y: 0.42, eyes: 0.18, skin: null };

export interface FaceCascade {
  depth: number;
  trees: number;
  /** Comparaisons de pixels : 4 décalages par nœud, un nœud vide en tête de chaque arbre. */
  codes: Int8Array;
  leaves: Float32Array;
  limits: Float32Array;
}

/** Lit la cascade (fichier binaire du projet pico). */
export function readFaceCascade(buffer: ArrayBuffer): FaceCascade {
  const view = new DataView(buffer);
  const depth = view.getInt32(8, true);
  const trees = view.getInt32(12, true);
  const nodes = 1 << depth;
  const codes = new Int8Array(trees * nodes * 4);
  const leaves = new Float32Array(trees * nodes);
  const limits = new Float32Array(trees);
  let p = 16;
  for (let t = 0; t < trees; t += 1) {
    codes.set(new Int8Array(buffer, p, (nodes - 1) * 4), t * nodes * 4 + 4);
    p += (nodes - 1) * 4;
    for (let i = 0; i < nodes; i += 1, p += 4) leaves[t * nodes + i] = view.getFloat32(p, true);
    limits[t] = view.getFloat32(p, true);
    p += 4;
  }
  return { depth, trees, codes, leaves, limits };
}

/** Note d'une fenêtre centrée en (row, col) de côté `size` : négative si ce n'est pas un visage. */
function scoreWindow(k: FaceCascade, gray: Uint8Array, stride: number, row: number, col: number, size: number): number {
  const nodes = 1 << k.depth;
  const r = row * 256;
  const c = col * 256;
  let sum = 0;
  for (let t = 0; t < k.trees; t += 1) {
    const root = t * nodes * 4;
    let i = 1;
    for (let d = 0; d < k.depth; d += 1) {
      const n = root + i * 4;
      const a = gray[((r + k.codes[n] * size) >> 8) * stride + ((c + k.codes[n + 1] * size) >> 8)];
      const b = gray[((r + k.codes[n + 2] * size) >> 8) * stride + ((c + k.codes[n + 3] * size) >> 8)];
      i = 2 * i + (a <= b ? 1 : 0);
    }
    sum += k.leaves[t * nodes + i - nodes];
    if (sum <= k.limits[t]) return -1;
  }
  return sum - k.limits[k.trees - 1];
}

/** Note cumulée à partir de laquelle on croit avoir trouvé un visage. */
const MIN_SCORE = 12;

/** Repère le visage principal d'une image carrée RVBA (environ 200 pixels de côté). */
export function locatePortraitFace(k: FaceCascade, px: Uint8ClampedArray | Uint8Array, w: number, h: number): PortraitFace {
  const gray = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i += 1) gray[i] = (px[i * 4] * 2 + px[i * 4 + 1] * 7 + px[i * 4 + 2]) / 10;
  const hits: Array<{ r: number; c: number; s: number; q: number }> = [];
  for (let s = Math.min(w, h) * 0.18; s <= Math.min(w, h) * 0.98; s *= 1.1) {
    const step = Math.max(1, Math.floor(s * 0.08));
    const edge = Math.floor(s / 2) + 1;
    for (let r = edge; r <= h - edge; r += step) {
      for (let c = edge; c <= w - edge; c += step) {
        const q = scoreWindow(k, gray, w, r, c, s);
        if (q > 0) hits.push({ r, c, s, q });
      }
    }
  }
  // Les fenêtres qui se recouvrent parlent du même visage : on les moyenne et on additionne leurs notes.
  hits.sort((a, b) => b.q - a.q);
  const used = new Uint8Array(hits.length);
  let best: { r: number; c: number; s: number; rank: number; q: number } | null = null;
  hits.forEach((a, i) => {
    if (used[i]) return;
    let r = 0;
    let c = 0;
    let s = 0;
    let q = 0;
    for (let j = i; j < hits.length; j += 1) {
      const b = hits[j];
      const oy = Math.max(0, Math.min(a.r + a.s / 2, b.r + b.s / 2) - Math.max(a.r - a.s / 2, b.r - b.s / 2));
      const ox = Math.max(0, Math.min(a.c + a.s / 2, b.c + b.s / 2) - Math.max(a.c - a.s / 2, b.c - b.s / 2));
      if ((oy * ox) / (a.s * a.s + b.s * b.s - oy * ox) <= 0.2) continue;
      used[j] = 1;
      r += b.r * b.q;
      c += b.c * b.q;
      s += b.s * b.q;
      q += b.q;
    }
    // Plusieurs personnes sur la photo : la plus grande et la plus centrée l'emporte.
    const rank = Math.min(q, 60) * (s / q / w) * Math.exp(-((c / q / w - 0.5) ** 2) / 0.12);
    if (q >= MIN_SCORE && (!best || rank > best.rank)) best = { r: r / q, c: c / q, s: s / q, rank, q };
  });
  const face = best as { r: number; c: number; s: number } | null;
  if (!face) return DEFAULT_PORTRAIT_FACE;

  // Teinte de peau : joues et nez, sans les ombres ni les reflets.
  const samples: Array<[number, number, number, number]> = [];
  for (let y = Math.round(face.r - face.s * 0.02); y < face.r + face.s * 0.18; y += 1) {
    for (let x = Math.round(face.c - face.s * 0.24); x < face.c + face.s * 0.24; x += 1) {
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const i = (y * w + x) * 4;
      samples.push([px[i], px[i + 1], px[i + 2], px[i] + px[i + 1] + px[i + 2]]);
    }
  }
  samples.sort((a, b) => a[3] - b[3]);
  const mid = samples.slice(Math.floor(samples.length * 0.35), Math.ceil(samples.length * 0.7));
  const tone = [0, 1, 2].map((n) => Math.round(mid.reduce((sum, c) => sum + c[n], 0) / Math.max(1, mid.length))) as [number, number, number];
  return { x: face.c / w, y: (face.r - face.s * 0.075) / h, eyes: (face.s * 0.35) / w, skin: tone };
}
