/**
 * Teinter une matière déjà colorée pour obtenir la couleur demandée.
 *
 * Multiplier la texture par la couleur choisie ne marche que sur une texture blanche : une
 * moquette bleu nuit sur la photo d'une moquette bleue, un lambris chêne clair sur un bois
 * ambré ou une allée rouge sur une fibre grise ressortaient presque noirs. On divise donc la
 * couleur voulue par la teinte moyenne de la texture : la surface prend la couleur demandée
 * et garde son dessin (veines, joints, fibres).
 *
 * Une couleur très claire posée sur une matière foncée garde sa matière d'origine (« bois
 * naturel » : le blanc cassé des modèles ne doit pas blanchir un parquet).
 *
 * Module pur, testé avec `node --test`.
 */

import { SURFACE_MEANS } from './roomSurfaceMeans.ts';

export type LinearRgb = [number, number, number];

/** Au-delà, on amplifierait surtout les défauts de compression de la photo. */
const MAX_GAIN = 8;
const MIN_MEAN = 0.01;

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSrgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** `#rgb` ou `#rrggbb` → composantes sRGB (0–1), ou null. */
function parseHex(hex: string | undefined): LinearRgb | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex?.trim() ?? '');
  if (!m) return null;
  const s = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16) / 255) as LinearRgb;
}

/** Teinte moyenne d'une texture maison (couleur ou version 2048 px), ou undefined si elle est inconnue. */
export function surfaceMean(url: string | undefined): string | undefined {
  const m = /\/floors\/gen\/(.+?)(?:-2k)?\.(?:jpg|webp)$/.exec(url ?? '');
  return m ? SURFACE_MEANS[m[1]] : undefined;
}

/** Aucune teinte choisie : blanc pur ou couleur absente. */
export function isNoTint(color: string | undefined): boolean {
  const rgb = parseHex(color);
  return !rgb || rgb.every((v) => v > 0.998);
}

/**
 * Part de matière d'origine à garder (0 à 1) : une couleur nettement plus claire que la texture
 * veut dire « laisser la matière », pas « la peindre en clair ». Le seuil suit la texture :
 * un gris clair laisse une moquette bleu nuit bleue, mais teinte un parquet de chêne.
 */
export function keptMaterial(color: string | undefined, mean: string | undefined): number {
  const target = parseHex(color);
  const base = parseHex(mean);
  if (!target || !base) return 1;
  // Texture claire et neutre (enduit, moquette écrue, marbre blanc) : la couleur s'applique toujours.
  if (Math.min(...base) > 0.68 && Math.max(...base) - Math.min(...base) < 0.12) return 0;
  const lum = 0.2126 * toLinear(base[0]) + 0.7152 * toLinear(base[1]) + 0.0722 * toLinear(base[2]);
  const from = lum < 0.12 ? 0.5 : 0.76;
  const t = Math.max(0, Math.min(1, (Math.min(...target) - from) / 0.12));
  return t * t * (3 - 2 * t);
}

/**
 * Couleur de bois plausible (teinte brune, pas trop vive) : elle se lit comme une essence ou
 * une lasure. Un violet ou un orange franc sur une table en bois reste une teinte posée dessus.
 */
export function isWoodStain(color: string | undefined): boolean {
  const rgb = parseHex(color);
  if (!rgb || isNoTint(color)) return false;
  const max = Math.max(...rgb);
  const min = Math.min(...rgb);
  const light = (max + min) / 2;
  const sat = max === min ? 0 : (max - min) / (1 - Math.abs(2 * light - 1));
  const hue = max === min || max !== rgb[0] ? -1 : 60 * ((rgb[1] - rgb[2]) / (max - min));
  return hue >= 12 && hue <= 48 && sat <= 0.78;
}

/**
 * Facteur (lumière linéaire) à appliquer à la texture pour que sa teinte moyenne devienne
 * `color`. Peut dépasser 1 quand la couleur est plus claire que la texture.
 */
export function surfaceTint(color: string | undefined, mean: string | undefined): LinearRgb {
  const target = parseHex(color);
  if (!target || isNoTint(color)) return [1, 1, 1];
  const lin = target.map(toLinear) as LinearRgb;
  const base = parseHex(mean);
  if (!base) return lin;
  const natural = keptMaterial(color, mean);
  const exact = lin.map((v, i) => v / Math.max(MIN_MEAN, toLinear(base[i])));
  // Trop d'écart : on éclaircit moins, mais des trois composantes à la fois pour garder la nuance.
  const limit = Math.min(1, MAX_GAIN / Math.max(...exact));
  return exact.map((v, i) => v * limit * (1 - natural) + lin[i] * natural) as LinearRgb;
}

const hex = (rgb: number[]) => `#${rgb.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('')}`;

/**
 * Même teinte pour le plan 2D, en deux aplats CSS posés sur l'image : `multiply` assombrit,
 * `color-dodge` éclaircit (les fusions CSS travaillent en sRGB, d'où le calcul séparé).
 */
export function surfaceTintCss(color: string | undefined, mean: string | undefined): { multiply: string; dodge: string } | null {
  if (isNoTint(color)) return null;
  const base = parseHex(mean);
  if (!base) return { multiply: color as string, dodge: '#000000' };
  const gain = surfaceTint(color, mean).map((f, i) => {
    const from = Math.max(toSrgb(MIN_MEAN), base[i]);
    return toSrgb(Math.min(1, f * toLinear(from))) / from;
  });
  return { multiply: hex(gain.map((g) => Math.min(1, g))), dodge: hex(gain.map((g) => (g > 1 ? 1 - 1 / g : 0))) };
}
