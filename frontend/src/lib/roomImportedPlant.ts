/** Plantes, arbres et eau vus sur une photo ou une vidéo : quel modèle, et à quelle hauteur. */
import { LANDSCAPE_STYLE_META, type LandscapeStyle } from './roomOutdoorUtils.ts';

const plain = (text: string | undefined) => (text ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Le premier qui convient l’emporte : « Palmier en pot » est une plante d’intérieur, pas un cocotier. */
const RULES: Array<[RegExp, LandscapeStyle]> = [
  [/noel|christmas|xmas/, 'christmasTree'],
  [/jardini|planter|\bbacs?\b/, 'planter'],
  [/\bpots?\b|plante|ficus|monstera|yucca|dracaena|sansevi|caoutchouc|potted/, 'pottedPlant'],
  [/palm/, 'palm'],
  [/olivi|olive/, 'olive'],
  [/cypr|conif|sapin|\bpine|\bfir\b/, 'cypress'],
  [/haie|hedge|buis/, 'hedge'],
  [/massif|buisson|shrub|bush/, 'shrub'],
  [/piscine|pool/, 'pool'],
  [/bassin|\bmare\b|etang|pond|\blac\b/, 'pond'],
  [/brasero|fire|\bfeu\b|foyer/, 'firePit'],
  [/torch/, 'torch'],
  [/clotur|barri|fence|palissade/, 'fence'],
  [/roch|rock|pierre|boulder/, 'boulder'],
];

export function inferLandscapeStyle(text: string | undefined): LandscapeStyle {
  const name = plain(text);
  return RULES.find(([re]) => re.test(name))?.[1] ?? 'oak';
}

/** Une « plante en pot » rangée dans les compositions florales n’est pas un bouquet de roses. */
export function isPottedPlant(label: string | undefined): boolean {
  return /plante|ficus|monstera|yucca|dracaena|sansevi|caoutchouc|palm|arbuste/.test(plain(label));
}

/** Hauteurs crédibles (m) de ce qui pousse ; l’eau, le feu et les clôtures gardent celle du catalogue. */
const HEIGHTS: Partial<Record<LandscapeStyle, readonly [number, number]>> = {
  christmasTree: [0.6, 5], pottedPlant: [0.4, 3], oak: [1.5, 14], palm: [1.8, 14], olive: [1.2, 7], cypress: [1, 14], hedge: [0.4, 3.5], shrub: [0.3, 2.5],
};
/** Hauteur d’un arbre pour un mètre d’emprise, quand elle n’a pas été lue. */
const SLENDER: Partial<Record<LandscapeStyle, number>> = { christmasTree: 1.8, pottedPlant: 2, oak: 1.5, palm: 2, olive: 1.3, cypress: 3.5 };

/**
 * Hauteur lue, sinon déduite de l’emprise : un cyprès de catalogue (7 m) dominait un bar de 3 m de haut.
 */
export function importedPlantHeightM(style: LandscapeStyle, seenM: number | undefined, spanM: number): number {
  const usual = LANDSCAPE_STYLE_META[style].heightM;
  const range = HEIGHTS[style];
  if (!range) return usual;
  const slender = SLENDER[style];
  const height = seenM ?? (slender ? Math.min(usual, spanM * slender) : usual);
  return Math.round(Math.min(range[1], Math.max(range[0], height)) * 100) / 100;
}
