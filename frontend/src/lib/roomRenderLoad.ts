/**
 * Charge de rendu des vues 3D : combien de pixels calculer, quelles lampes éclairent vraiment et
 * quels objets peuvent être dessinés ensemble. Mesuré le 26/12/2026 sur Mac M3 et iPad : sans ces
 * limites, une salle de 60 places tombait entre 1 et 12 images par seconde.
 */
import type { RenderQuality } from './roomRenderQuality.ts';

/** Millions de pixels calculés par image, au plus. La netteté passe après la fluidité. */
const PIXEL_BUDGET: Record<RenderQuality, { desktop: number; touch: number }> = {
  draft: { desktop: 1.8, touch: 0.9 },
  standard: { desktop: 2.6, touch: 1.3 },
  showcase: { desktop: 5, touch: 1.8 },
};

/** Part de la définition gardée à chaque cran d'allègement. */
const SLOW_SCALE = [1, 0.85, 0.65, 0.5] as const;
export const MAX_SLOW_LEVEL = SLOW_SCALE.length - 1;

export function resolvePixelRatio(options: {
  width: number;
  height: number;
  devicePixelRatio: number;
  quality: RenderQuality;
  touch: boolean;
  /** Plafond de la qualité choisie. */
  max: number;
  /** Cran d'allègement (0 : aucun). */
  slowLevel?: number;
}): number {
  const { width, height, devicePixelRatio, quality, touch, max, slowLevel = 0 } = options;
  const wanted = Math.min(max, Math.max(1, devicePixelRatio || 1));
  const scale = SLOW_SCALE[Math.max(0, Math.min(MAX_SLOW_LEVEL, slowLevel))];
  const area = width * height;
  const budget = PIXEL_BUDGET[quality][touch ? 'touch' : 'desktop'] * 1e6;
  const fit = area > 0 ? Math.min(wanted, Math.sqrt(budget / area)) : wanted;
  return Math.round(Math.max(0.6, fit * scale) * 100) / 100;
}

/**
 * Lampes ponctuelles gardées. Chacune est recalculée pour chaque pixel de chaque matériau et
 * rallonge la préparation des matériaux : un banquet en allumait 18, dont 12 bougies.
 * Les flammes et ampoules restent lumineuses, seule leur lueur sur les objets voisins disparaît.
 */
export function maxPointLights(quality: RenderQuality, touch: boolean): number {
  if (touch) return quality === 'draft' ? 2 : 3;
  return quality === 'showcase' ? 8 : quality === 'draft' ? 3 : 7;
}

/**
 * Sources réservées aux luminaires de la salle (lustres, guirlandes, spots). Nombre fixe : le changer
 * refait tous les matériaux et figeait la page (près de 10 s sur un Mac M3).
 */
export function roomLampSlots(quality: RenderQuality, touch: boolean): number {
  if (touch || quality === 'draft') return 2;
  return quality === 'showcase' ? 5 : 4;
}

/** Indices des lampes les plus utiles : fortes et de longue portée d'abord. */
export function pickPointLights(lights: ReadonlyArray<{ intensity: number; distance: number }>, max: number): Set<number> {
  const score = (l: { intensity: number; distance: number }) => l.intensity * Math.min(l.distance > 0 ? l.distance : 12, 12);
  return new Set(
    lights
      .map((l, i) => ({ i, s: score(l) }))
      .sort((a, b) => b.s - a.s || a.i - b.i)
      .slice(0, max)
      .map((x) => x.i),
  );
}

const IGNORED = new Set(['uuid', 'id', 'name', 'version', 'userData', '_listeners', '__r3f']);

/**
 * Empreinte d'un matériau : deux matériaux de même empreinte donnent la même image, leurs objets
 * peuvent être dessinés d'un seul coup. `null` : matériau particulier (shader maison, verre
 * réfractant), à laisser seul.
 */
export function materialSignature(material: object): { key: string; textured: boolean } | null {
  const m = material as Record<string, unknown>;
  if (m.isShaderMaterial || Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile')) return null;
  if (typeof m._transmission === 'number' && m._transmission > 0) return null;
  const parts: string[] = [String(m.type)];
  let textured = false;
  for (const name of Object.keys(m).sort()) {
    if (IGNORED.has(name)) continue;
    const value = m[name];
    if (value === null || value === undefined) continue;
    if (typeof value === 'function') return null;
    if (typeof value !== 'object') {
      parts.push(`${name}=${value}`);
      continue;
    }
    const o = value as Record<string, unknown> & { toArray?: () => unknown[]; uuid?: string };
    if (o.isTexture) {
      textured = true;
      parts.push(`${name}=${o.uuid}`);
    } else if (typeof o.toArray === 'function') parts.push(`${name}=${o.toArray().join(',')}`);
    else parts.push(`${name}=${JSON.stringify(o)}`);
  }
  return { key: parts.join('|'), textured };
}
