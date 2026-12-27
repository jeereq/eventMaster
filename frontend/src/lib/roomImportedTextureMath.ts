/**
 * Calculs sur les pixels d’une image importée (sol, plateau, assise, tapis…)
 * pour qu’elle se comporte comme une vraie matière en 3D :
 *
 * - `evenLighting` retire l'ombre et le dégradé de la prise de vue ;
 * - `makeSeamless` fond les bords pour que la photo boucle sans quadrillage ;
 * - `reliefFromRgba` isole le relief de détail (grain, joints, fibres) en
 *   retirant l’éclairage d’ensemble de la photo ;
 * - `normalMapFromHeight` en tire une carte de normales (Sobel, bords bouclés) ;
 * - `roughnessFromRelief` donne une rugosité qui varie : creux plus mats,
 *   reliefs plus brillants, comme un parquet ou un carrelage réel.
 *
 * Module pur (tableaux de pixels), testé avec `node --test`.
 */

const smooth = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

/** Colonnes et lignes de la grille de mesure de l'éclairage. */
const LIGHT_CELLS = 24;

/** Résout un petit système linéaire symétrique (Gauss avec pivot) ; null s'il est dégénéré. */
function solve(a: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c += 1) {
    let p = c;
    for (let r = c + 1; r < n; r += 1) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    if (Math.abs(m[p][c]) < 1e-9) return null;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < n; r += 1) {
      if (r === c) continue;
      const f = m[r][c] / m[c][c];
      for (let k = c; k <= n; k += 1) m[r][k] -= f * m[c][k];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

/**
 * Retire l'éclairage de la prise de vue : une fenêtre d'un côté, un coin sombre ou un voile
 * de flash deviendraient, une fois la photo répétée, un damier de taches claires et sombres.
 *
 * On ajuste une surface très douce (plan + courbure) sur la luminosité de la photo, puis on
 * divise par elle. Une surface aussi lisse ne peut pas suivre un motif : lames, carreaux et
 * veines restent intacts. Les cellules qui s'en écartent (tache, reflet, ombre portée nette)
 * comptent de moins en moins dans l'ajustement. `strength` : 0 (rien) à 1 (tout l'écart).
 */
export function evenLighting(rgba: Uint8ClampedArray, width: number, height: number, strength = 0.9): Uint8ClampedArray {
  const n = LIGHT_CELLS;
  const sum = new Float64Array(n * n);
  const count = new Float64Array(n * n);
  // Un pixel sur quatre dans chaque sens suffit pour une moyenne.
  for (let y = 0; y < height; y += 4) {
    const cy = Math.min(n - 1, Math.floor((y / height) * n));
    for (let x = 0; x < width; x += 4) {
      const cell = cy * n + Math.min(n - 1, Math.floor((x / width) * n));
      const i = (y * width + x) * 4;
      sum[cell] += 0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2];
      count[cell] += 1;
    }
  }
  const basis = (u: number, v: number) => [1, u, v, u * u, u * v, v * v];
  const cells: Array<{ b: number[]; l: number }> = [];
  for (let c = 0; c < n * n; c += 1) {
    if (!count[c]) continue;
    const u = ((c % n) + 0.5) / n * 2 - 1;
    const v = (Math.floor(c / n) + 0.5) / n * 2 - 1;
    cells.push({ b: basis(u, v), l: Math.log(Math.max(4, sum[c] / count[c])) });
  }
  if (cells.length < 24) return rgba;
  let weights = cells.map(() => 1);
  let fit: number[] | null = null;
  for (let pass = 0; pass < 4; pass += 1) {
    const a = Array.from({ length: 6 }, () => new Array<number>(6).fill(0));
    const y = new Array<number>(6).fill(0);
    cells.forEach(({ b, l }, k) => {
      for (let i = 0; i < 6; i += 1) {
        y[i] += weights[k] * b[i] * l;
        for (let j = 0; j < 6; j += 1) a[i][j] += weights[k] * b[i] * b[j];
      }
    });
    const next = solve(a, y);
    if (!next) break;
    fit = next;
    const gaps = cells.map(({ b, l }) => Math.abs(l - b.reduce((s, v, i) => s + v * next[i], 0)));
    const scale = Math.max(0.02, [...gaps].sort((p, q) => p - q)[Math.floor(gaps.length / 2)] * 2.5);
    weights = gaps.map((g) => 1 / (1 + (g / scale) ** 2));
  }
  if (!fit) return rgba;
  const coeff = fit;
  const mean = cells.reduce((s, { b }) => s + b.reduce((t, v, i) => t + v * coeff[i], 0), 0) / cells.length;
  const k = Math.max(0, Math.min(1, strength));
  const out = new Uint8ClampedArray(rgba.length);
  for (let y = 0; y < height; y += 1) {
    const v = ((y + 0.5) / height) * 2 - 1;
    const row = coeff[0] + coeff[2] * v + coeff[5] * v * v;
    const slope = coeff[1] + coeff[4] * v;
    for (let x = 0; x < width; x += 1) {
      const u = ((x + 0.5) / width) * 2 - 1;
      // Gain borné : un coin presque noir ne contient plus de matière, l'éclaircir ferait du bruit.
      const gain = Math.exp(Math.max(-0.7, Math.min(0.7, (mean - (row + slope * u + coeff[3] * u * u)) * k)));
      const i = (y * width + x) * 4;
      out[i] = rgba[i] * gain;
      out[i + 1] = rgba[i + 1] * gain;
      out[i + 2] = rgba[i + 2] * gain;
      out[i + 3] = rgba[i + 3];
    }
  }
  return out;
}

/**
 * Rend une image bouclable : on la superpose à sa copie décalée d’une
 * demi-tuile (dont les bords se raccordent par construction) et on passe
 * de l’une à l’autre près des bords. `band` = largeur du fondu, en fraction
 * de la tuile (0,05 à 0,45).
 */
export function makeSeamless(rgba: Uint8ClampedArray, width: number, height: number, band = 0.18): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba.length);
  const b = Math.max(0.05, Math.min(0.45, band));
  const halfW = Math.floor(width / 2);
  const halfH = Math.floor(height / 2);
  for (let y = 0; y < height; y += 1) {
    const ey = Math.min(y + 0.5, height - y - 0.5) / height;
    const wy = smooth(ey / b);
    const sy = (y + halfH) % height;
    for (let x = 0; x < width; x += 1) {
      const ex = Math.min(x + 0.5, width - x - 0.5) / width;
      // Poids de l’image d’origine : 1 au centre, 0 sur les bords.
      const w = Math.min(smooth(ex / b), wy);
      const sx = (x + halfW) % width;
      const i = (y * width + x) * 4;
      const j = (sy * width + sx) * 4;
      for (let c = 0; c < 4; c += 1) out[i + c] = rgba[i + c] * w + rgba[j + c] * (1 - w);
    }
  }
  return out;
}

/** Luminance (0–1) de chaque pixel. */
export function luminance(rgba: Uint8ClampedArray, width: number, height: number): Float32Array {
  const out = new Float32Array(width * height);
  for (let p = 0, i = 0; p < out.length; p += 1, i += 4) {
    out[p] = (0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2]) / 255;
  }
  return out;
}

/** Flou boîte séparable, bords bouclés (la texture se répète). */
export function boxBlurWrap(src: Float32Array, width: number, height: number, radius: number): Float32Array {
  const r = Math.max(0, Math.floor(radius));
  if (r === 0) return Float32Array.from(src);
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  const norm = 1 / (2 * r + 1);
  const wrap = (v: number, n: number) => ((v % n) + n) % n;
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    let acc = 0;
    for (let k = -r; k <= r; k += 1) acc += src[row + wrap(k, width)];
    for (let x = 0; x < width; x += 1) {
      tmp[row + x] = acc * norm;
      acc += src[row + wrap(x + r + 1, width)] - src[row + wrap(x - r, width)];
    }
  }
  for (let x = 0; x < width; x += 1) {
    let acc = 0;
    for (let k = -r; k <= r; k += 1) acc += tmp[wrap(k, height) * width + x];
    for (let y = 0; y < height; y += 1) {
      out[y * width + x] = acc * norm;
      acc += tmp[wrap(y + r + 1, height) * width + x] - tmp[wrap(y - r, height) * width + x];
    }
  }
  return out;
}

/**
 * Relief de détail (−1…1 environ) : luminance moins sa version floue. Une
 * photo prise avec une ombre ou un dégradé ne devient pas une « bosse » géante ;
 * seuls le grain, les joints et les fibres creusent.
 */
export function reliefFromRgba(rgba: Uint8ClampedArray, width: number, height: number): Float32Array {
  const lum = luminance(rgba, width, height);
  const radius = Math.max(2, Math.round(Math.min(width, height) / 48));
  const low = boxBlurWrap(lum, width, height, radius);
  const fine = boxBlurWrap(lum, width, height, 1);
  const out = new Float32Array(lum.length);
  let maxAbs = 1e-6;
  for (let p = 0; p < out.length; p += 1) {
    out[p] = fine[p] - low[p];
    maxAbs = Math.max(maxAbs, Math.abs(out[p]));
  }
  // Normalisation douce : un relief faible reste faible, un relief marqué ne sature pas.
  const k = 1 / Math.max(0.08, maxAbs);
  for (let p = 0; p < out.length; p += 1) out[p] = Math.max(-1, Math.min(1, out[p] * k));
  return out;
}

/**
 * Bouche les zones transparentes d'un objet détouré avec sa couleur moyenne : sinon le contour
 * de la silhouette deviendrait la plus forte « bosse » de la carte de relief.
 * `edgesOpaque` : la photo remplit son cadre sur les deux bords verticaux et en haut.
 */
export function fillTransparent(rgba: Uint8ClampedArray, width: number, height: number): { rgba: Uint8ClampedArray; edgesOpaque: boolean } {
  const sum = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 200) continue;
    sum[0] += rgba[i];
    sum[1] += rgba[i + 1];
    sum[2] += rgba[i + 2];
    n += 1;
  }
  const mean = sum.map((v) => (n ? v / n : 128));
  const out = new Uint8ClampedArray(rgba);
  for (let i = 0; i < out.length; i += 4) {
    if (out[i + 3] >= 200) continue;
    out[i] = mean[0];
    out[i + 1] = mean[1];
    out[i + 2] = mean[2];
    out[i + 3] = 255;
  }
  let clear = 0;
  let seen = 0;
  const probe = (x: number, y: number) => {
    seen += 1;
    if (rgba[(y * width + x) * 4 + 3] < 200) clear += 1;
  };
  for (let y = 0; y < height; y += 1) {
    probe(0, y);
    probe(width - 1, y);
  }
  for (let x = 0; x < width; x += 1) probe(x, 0);
  return { rgba: out, edgesOpaque: clear / seen < 0.04 };
}

/** Carte de normales RGBA (espace tangent, bords bouclés) depuis une hauteur. */
export function normalMapFromHeight(height: Float32Array, width: number, h: number, strength = 2.5): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * h * 4);
  const at = (x: number, y: number) => height[(((y % h) + h) % h) * width + (((x % width) + width) % width)];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const dx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1));
      const dy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1));
      // Convention OpenGL (Y vers le haut de l’image, comme les cartes maison).
      let nx = -dx * strength * 0.125;
      let ny = dy * strength * 0.125;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      nz /= len;
      const i = (y * width + x) * 4;
      out[i] = Math.round((nx * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[i + 3] = 255;
    }
  }
  return out;
}

/**
 * Carte de rugosité (canal vert lu par three.js, multiplié par `roughness`) :
 * 1 dans les creux (joints, fibres), `1 - spread` sur les reliefs.
 */
export function roughnessFromRelief(relief: Float32Array, width: number, height: number, spread = 0.35): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  const s = Math.max(0, Math.min(0.9, spread));
  for (let p = 0, i = 0; p < relief.length; p += 1, i += 4) {
    const v = 1 - s * (relief[p] * 0.5 + 0.5);
    const byte = Math.round(Math.max(0, Math.min(1, v)) * 255);
    out[i] = byte;
    out[i + 1] = byte;
    out[i + 2] = byte;
    out[i + 3] = 255;
  }
  return out;
}

/** Répétitions d’une texture de `tileM` mètres sur une surface de `lengthM` mètres. */
export function tileRepeat(lengthM: number, tileM: number): number {
  if (!(lengthM > 0) || !(tileM > 0)) return 1;
  return Math.max(0.25, lengthM / tileM);
}
