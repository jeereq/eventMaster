/**
 * Fresques murales tirées d’une image filmée de biais : redressement de la perspective, raccord au
 * mur, et prolongement d’un motif sur toute sa longueur.
 *
 * Module pur (pixels RGBA), testé avec `node --test`.
 */

export type Point = [number, number];
/** Coins de la partie peinte, dans le sens horaire depuis le haut gauche tel qu’on la lit. */
export type Quad = [Point, Point, Point, Point];
export interface Pixels { data: Uint8ClampedArray; width: number; height: number }

/** Plus petit côté utilisable (pixels) : en dessous, la fresque ne serait qu’une tache floue. */
const MIN_EDGE_PX = 24;

const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Quadrilatère net et convexe, assez grand pour en tirer une image. */
export function usableQuad(quad: Quad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i += 1) {
    const [a, b, c] = [quad[i], quad[(i + 1) % 4], quad[(i + 2) % 4]];
    if (dist(a, b) < MIN_EDGE_PX) return false;
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cross) < 1 || (sign && Math.sign(cross) !== sign)) return false;
    sign = Math.sign(cross);
  }
  return true;
}

/** Transformation du carré unité (u vers la droite, v vers le bas) vers le quadrilatère. */
export function unitToQuad([p0, p1, p2, p3]: Quad): (u: number, v: number) => Point {
  const dx1 = p1[0] - p2[0];
  const dx2 = p3[0] - p2[0];
  const dx3 = p0[0] - p1[0] + p2[0] - p3[0];
  const dy1 = p1[1] - p2[1];
  const dy2 = p3[1] - p2[1];
  const dy3 = p0[1] - p1[1] + p2[1] - p3[1];
  const det = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / det;
  const h = (dx1 * dy3 - dx3 * dy1) / det;
  const ax = p1[0] - p0[0] + g * p1[0];
  const bx = p3[0] - p0[0] + h * p3[0];
  const ay = p1[1] - p0[1] + g * p1[1];
  const by = p3[1] - p0[1] + h * p3[1];
  return (u, v) => {
    const w = g * u + h * v + 1;
    return [(ax * u + bx * v + p0[0]) / w, (ay * u + by * v + p0[1]) / w];
  };
}

/** Largeur (pixels) de l’image redressée : celle qu’elle occupe dans la vidéo, sans l’agrandir. */
export function rectifiedWidth(quad: Quad, aspect: number, max = 1024): number {
  const across = Math.max(dist(quad[0], quad[1]), dist(quad[3], quad[2]));
  const down = Math.max(dist(quad[0], quad[3]), dist(quad[1], quad[2]));
  return Math.max(64, Math.min(max, Math.round(Math.max(across, down * aspect))));
}

function sampleInto(src: Pixels, x: number, y: number, out: Uint8ClampedArray, at: number) {
  const cx = Math.min(src.width - 1, Math.max(0, x));
  const cy = Math.min(src.height - 1, Math.max(0, y));
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = Math.min(src.width - 1, x0 + 1);
  const y1 = Math.min(src.height - 1, y0 + 1);
  const fx = cx - x0;
  const fy = cy - y0;
  for (let c = 0; c < 3; c += 1) {
    const top = src.data[(y0 * src.width + x0) * 4 + c] * (1 - fx) + src.data[(y0 * src.width + x1) * 4 + c] * fx;
    const low = src.data[(y1 * src.width + x0) * 4 + c] * (1 - fx) + src.data[(y1 * src.width + x1) * 4 + c] * fx;
    out[at + c] = Math.round(top * (1 - fy) + low * fy);
  }
  out[at + 3] = 255;
}

/** Remet à plat la partie peinte : l’image rendue se regarde de face. */
export function rectify(src: Pixels, quad: Quad, width: number, height: number): Pixels {
  const at = unitToQuad(quad);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [sx, sy] = at((x + 0.5) / width, (y + 0.5) / height);
      sampleInto(src, sx - 0.5, sy - 0.5, data, (y * width + x) * 4);
    }
  }
  return { data, width, height };
}

/** Quadrilatère resserré vers son centre : les bords donnés à l’œil mordent souvent sur ce qui entoure la peinture. */
export function insetQuad(quad: Quad, margin: number): Quad {
  const at = unitToQuad(quad);
  return [at(margin, margin), at(1 - margin, margin), at(1 - margin, 1 - margin), at(margin, 1 - margin)];
}

export function resizePixels(src: Pixels, width: number, height: number): Pixels {
  return rectify(src, [[0, 0], [src.width, 0], [src.width, src.height], [0, src.height]], width, height);
}

function flipped(src: Pixels, flipX: boolean, flipY: boolean): Pixels {
  const data = new Uint8ClampedArray(src.data.length);
  for (let y = 0; y < src.height; y += 1) {
    const sy = flipY ? src.height - 1 - y : y;
    for (let x = 0; x < src.width; x += 1) {
      const from = (sy * src.width + (flipX ? src.width - 1 - x : x)) * 4;
      data.set(src.data.subarray(from, from + 4), (y * src.width + x) * 4);
    }
  }
  return { data, width: src.width, height: src.height };
}

/** Tirage pseudo-aléatoire fixe : le même mur donne toujours la même image. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Chemin de moindre différence de haut en bas d’une bande `w` × `h` (colonne coupée à chaque ligne). */
function seam(cost: Float32Array, w: number, h: number): Int32Array {
  const sum = Float32Array.from(cost);
  for (let y = 1; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const up = (y - 1) * w + x;
      sum[y * w + x] += Math.min(sum[up], x > 0 ? sum[up - 1] : Infinity, x < w - 1 ? sum[up + 1] : Infinity);
    }
  }
  const cut = new Int32Array(h);
  let at = 0;
  for (let x = 1; x < w; x += 1) if (sum[(h - 1) * w + x] < sum[(h - 1) * w + at]) at = x;
  for (let y = h - 1; y >= 0; y -= 1) {
    cut[y] = at;
    if (y === 0) break;
    let next = at;
    for (const x of [at - 1, at + 1]) if (x >= 0 && x < w && sum[(y - 1) * w + x] < sum[(y - 1) * w + next]) next = x;
    at = next;
  }
  return cut;
}

const CANDIDATES = 90;
/** Largeur du fondu de part et d’autre d’une couture (pixels). */
const SEAM_BLEND = 2;
/** Écart de couleur (0 → 255) à partir duquel une couture se voit. */
const SEEN_SEAM = 40;
/** Part de coutures visibles au-delà de laquelle le motif est trop grand pour être cousu. */
const MAX_SEEN_SEAMS = 0.02;

/**
 * Prolonge une peinture sur une plus grande surface, à la même échelle. Un petit motif (briques,
 * rayures, pois) est cousu morceau par morceau ; une fresque aux grandes formes, que les coutures
 * couperaient en deux, est prolongée en miroir.
 */
export function growPattern(src: Pixels, width: number, height: number): Pixels {
  const sewn = quilt(src, width, height);
  return sewn.seenSeams <= MAX_SEEN_SEAMS ? sewn.pixels : growMirrored(src, width, height);
}

/** Bord de la partie filmée laissé de côté : l’ombre ou le liseré du mur s’y voient souvent. */
const MIRROR_TRIM = 0.09;
const MIRROR_TILT = 0.35;
/** Ampleur de l’ondulation, en part du petit côté du motif. */
const MIRROR_SWAY = 0.15;

/**
 * Le motif et son reflet se suivent sans couture, et chaque forme garde son contour entier. Une lente
 * ondulation les déforme un peu partout différemment : la symétrie et la répétition se remarquent moins.
 */
function growMirrored(src: Pixels, width: number, height: number): Pixels {
  const trim = Math.round(Math.min(src.width, src.height) * MIRROR_TRIM);
  const w = src.width - trim * 2;
  const h = src.height - trim * 2;
  const side = Math.min(w, h);
  const sway = side * MIRROR_SWAY;
  const k = (2 * Math.PI) / side;
  const cos = Math.cos(MIRROR_TILT);
  const sin = Math.sin(MIRROR_TILT);
  const fold = (v: number, size: number) => {
    const at = ((v % (2 * size)) + 2 * size) % (2 * size);
    return at < size ? at : 2 * size - at;
  };
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const dx = Math.sin(k * (x / 4.7 + y / 6.1) + 0.7) + 0.6 * Math.sin(k * (x / 2.9 - y / 3.7) + 2.1) + 1.5 * Math.sin((k * x) / 11 + 1);
      const dy = Math.sin(k * (x / 3.9 - y / 7.3) + 4.2) + 0.6 * Math.sin(k * (x / 2.3 + y / 4.3) + 5.4) + 1.5 * Math.sin((k * x) / 8.3 + 3);
      const u = fold(cos * x + sin * y + sway * dx + w / 2, w);
      const v = fold(cos * y - sin * x + sway * dy, h);
      sampleInto(src, trim + u, trim + v, data, (y * width + x) * 4);
    }
  }
  return { data, width, height };
}

/**
 * Morceaux du motif posés côte à côte, choisis pour se raccorder, et cousus là où la différence se
 * voit le moins (« image quilting », Efros et Freeman, 2001).
 */
function quilt(src: Pixels, width: number, height: number): { pixels: Pixels; seenSeams: number } {
  let seams = 0;
  let seen = 0;
  const pool = [src, flipped(src, true, false), flipped(src, true, true), flipped(src, false, true)];
  const block = Math.max(8, Math.round(Math.min(src.width, src.height) * 0.62));
  const lap = Math.max(3, Math.round(block * 0.34));
  const step = block - lap;
  const random = seeded(width * 31 + height);
  const data = new Uint8ClampedArray(width * height * 4);
  const maxX = src.width - block;
  const maxY = src.height - block;

  for (let by = 0; by < height; by += step) {
    for (let bx = 0; bx < width; bx += step) {
      const w = Math.min(block, width - bx);
      const h = Math.min(block, height - by);
      const left = bx > 0;
      const top = by > 0;
      let best = { from: pool[0], x: 0, y: 0, error: Infinity };
      const tries = left || top ? CANDIDATES : 1;
      for (let k = 0; k < tries; k += 1) {
        const from = pool[Math.floor(random() * pool.length)];
        const x0 = Math.floor(random() * (maxX + 1));
        const y0 = Math.floor(random() * (maxY + 1));
        let error = 0;
        for (let y = 0; y < h && error < best.error; y += 3) {
          const end = top && y < lap ? w : left ? Math.min(w, lap) : 0;
          for (let x = 0; x < end; x += 3) {
            const a = ((by + y) * width + bx + x) * 4;
            const b = ((y0 + y) * from.width + x0 + x) * 4;
            for (let c = 0; c < 3; c += 1) error += (data[a + c] - from.data[b + c]) ** 2;
          }
        }
        if (error < best.error) best = { from, x: x0, y: y0, error };
      }

      const diff = (x: number, y: number) => {
        const a = ((by + y) * width + bx + x) * 4;
        const b = ((best.y + y) * best.from.width + best.x + x) * 4;
        return (data[a] - best.from.data[b]) ** 2 + (data[a + 1] - best.from.data[b + 1]) ** 2 + (data[a + 2] - best.from.data[b + 2]) ** 2;
      };
      const lw = Math.min(lap, w);
      const lh = Math.min(lap, h);
      const cutLeft = left ? seam(Float32Array.from({ length: lw * h }, (_, i) => diff(i % lw, Math.floor(i / lw))), lw, h) : null;
      const cutTop = top ? seam(Float32Array.from({ length: lh * w }, (_, i) => diff(Math.floor(i / lh), i % lh)), lh, w) : null;
      const check = (x: number, y: number) => {
        seams += 1;
        if (diff(x, y) > 3 * SEEN_SEAM ** 2) seen += 1;
      };
      cutLeft?.forEach((x, y) => check(x, y));
      cutTop?.forEach((y, x) => check(x, y));
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          // Part du nouveau morceau : 0 avant la couture, 1 après.
          const inX = cutLeft ? (x - cutLeft[y]) / SEAM_BLEND + 0.5 : 1;
          const inY = cutTop ? (y - cutTop[x]) / SEAM_BLEND + 0.5 : 1;
          const mix = Math.max(0, Math.min(1, inX, inY));
          if (mix <= 0) continue;
          const a = ((by + y) * width + bx + x) * 4;
          const b = ((best.y + y) * best.from.width + best.x + x) * 4;
          for (let c = 0; c < 3; c += 1) data[a + c] = data[a + c] * (1 - mix) + best.from.data[b + c] * mix;
          data[a + 3] = 255;
        }
      }
    }
  }
  return { pixels: { data, width, height }, seenSeams: seen / Math.max(1, seams) };
}

const HEX = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;

/**
 * Fond de la fresque ramené à la couleur du mur : filmée dans l’ombre ou au soleil, elle se voyait
 * comme un rectangle collé. Sans fond uni sur son pourtour, elle est laissée telle quelle.
 */
export function matchBackground(src: Pixels, wallColor: string | undefined): Pixels {
  const wanted = HEX.exec(wallColor ?? '')?.slice(1).map((v) => parseInt(v, 16));
  if (!wanted) return src;
  const edge = Math.max(2, Math.round(Math.min(src.width, src.height) * 0.05));
  const ring: number[][] = [[], [], []];
  for (let y = 0; y < src.height; y += 2) {
    for (let x = 0; x < src.width; x += 2) {
      if (x >= edge && x < src.width - edge && y >= edge && y < src.height - edge) continue;
      for (let c = 0; c < 3; c += 1) ring[c].push(src.data[(y * src.width + x) * 4 + c]);
    }
  }
  const middle = ring.map((list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]);
  const same = ring[0].filter((_, i) => middle.every((m, c) => Math.abs(ring[c][i] - m) < 34)).length / Math.max(1, ring[0].length);
  if (same < 0.55) return src;
  const gain = middle.map((m, c) => Math.max(0.6, Math.min(1.5, wanted[c] / Math.max(8, m))));
  const data = new Uint8ClampedArray(src.data);
  for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c += 1) data[i + c] = data[i + c] * gain[c];
  return { data, width: src.width, height: src.height };
}
