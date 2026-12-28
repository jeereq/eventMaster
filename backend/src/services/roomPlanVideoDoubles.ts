/**
 * Choses lues deux fois, ou rangées au mauvais endroit, dans une vidéo ou une photo de salle.
 *
 * Le relevé de la salle dessine déjà les sols : le même gazon listé avec le mobilier, comme un tapis, le
 * recouvrait. Les étagères d’un bar comptées à part se dressaient en double derrière lui, un lave-mains de
 * restaurant devenait un bac à shampoing, et un sapin de Noël une photo découpée posée debout.
 */
import type { RoomPlanVisionCustomObject, RoomPlanVisionItem } from './roomPlanAiService.ts';

type PlanSize = { widthM: number; heightM: number };
type Box = { x0: number; y0: number; x1: number; y1: number };

const plain = (text: string | undefined) => (text ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function meterBox(item: Pick<RoomPlanVisionItem, 'x' | 'y' | 'w' | 'h' | 'anchor'>, canvas: PlanSize): Box | null {
  if (item.w == null || item.h == null) return null;
  const half = item.anchor === 'center' ? 0.5 : 0;
  const x0 = ((item.x - item.w * half) / 100) * canvas.widthM;
  const y0 = ((item.y - item.h * half) / 100) * canvas.heightM;
  return { x0, y0, x1: x0 + (item.w / 100) * canvas.widthM, y1: y0 + (item.h / 100) * canvas.heightM };
}

const area = (b: Box) => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);
const shared = (a: Box, b: Box) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
const gap = (a: Box, b: Box) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.y0 - b.y1, b.y0 - a.y1));

/** Revêtement dit par le nom d’un sol. L’ordre compte : « dalles de gazon » est du gazon. */
const FLOOR_NAMES: Array<[RegExp, string]> = [
  [/gazon|pelouse|herbe|\bturf\b|\bgrass\b/, 'grass'],
  [/moquette|\btapis\b|\brug\b|\bcarpet\b/, 'carpet'],
  [/\bpaves?\b|\bbriques?\b/, 'brick'],
  [/parquet/, 'parquet'],
  [/plancher|\bdeck\b|terrasse (?:en )?bois/, 'wood'],
  [/carrel|\bdalles?\b/, 'tile'],
  [/gravier/, 'gravel'],
  [/beton|ciment/, 'concrete'],
];

function floorInName(label: string | undefined): string | undefined {
  const name = plain(label);
  return FLOOR_NAMES.find(([pattern]) => pattern.test(name))?.[1];
}

/** Piste de danse, emplacement ou gradin : une zone à part, pas un revêtement. */
const USED_ZONES = new Set(['dance', 'plot', 'vip', 'buffet', 'stand', 'sport']);
const isFloor = (item: RoomPlanVisionItem) => item.kind === 'carpet' || (item.kind === 'zone' && !USED_ZONES.has(item.zoneKind ?? ''));

/** « Gazon synthétique » donné comme tapis ou en plastique : c’est un sol, en gazon. */
function namedFloor(item: RoomPlanVisionItem): RoomPlanVisionItem {
  const named = isFloor(item) ? floorInName(item.label) : undefined;
  if (!named || named === 'carpet') return item;
  const vague = !item.material || item.material === 'carpet' || item.material === 'plastic' || item.material === 'vinyl';
  const material = vague || named === 'grass' ? named : item.material;
  if (item.kind === 'zone' && item.material === material) return item;
  return { ...item, kind: 'zone', zoneKind: 'custom', material };
}

/** Deux sols de même matière qui partagent cette part de leurs surfaces sont le même sol. */
const SAME_FLOOR_SHARE = 0.6;
/** Au-delà, c’est le même endroit, même si les deux lectures ne disent pas la même matière. */
const SAME_PLACE_SHARE = 0.85;

/** Un sol lu deux fois n’est dessiné qu’une fois : la première lecture, celle du relevé, fait foi. */
function dropRepeatedFloors(items: RoomPlanVisionItem[], canvas: PlanSize): RoomPlanVisionItem[] {
  const kept: Array<{ box: Box; material?: string }> = [];
  return items.filter((item) => {
    const box = isFloor(item) ? meterBox(item, canvas) : null;
    if (!box || !area(box)) return true;
    const material = item.material ?? (item.kind === 'carpet' ? 'carpet' : undefined);
    const twin = kept.some((other) => {
      const common = shared(box, other.box);
      const share = common / (area(box) + area(other.box) - common);
      return share >= SAME_PLACE_SHARE || (share >= SAME_FLOOR_SHARE && (!material || !other.material || material === other.material));
    });
    if (!twin) kept.push({ box, material });
    return !twin;
  });
}

const BOTTLE_SHELF = /etagere.*(?:bouteille|\bbar\b|alcool|boisson|liqueur)|(?:meuble|presentoir|rayon).*(?:bouteille|alcool|liqueur)|arriere-?\s?bar|back ?bar|bottle shel/;
/** Du comptoir à ses étagères : l’allée du barman, avec la marge d’erreur de la lecture. */
const SHELF_REACH_M = 2;

const isShelf = (name: string | undefined) => BOTTLE_SHELF.test(plain(name));

/** Un sapin ou une plante en pot existe au catalogue : inutile de le découper dans l’image. */
function plantName(name: string): string | undefined {
  const text = plain(name);
  if (/\bsapins?\b|arbre de noel|christmas tree/.test(text)) return 'Sapin de Noël';
  if (/^(?:(?:grande?|petite?)s? )?(?:plantes?|palmiers?|ficus|yucca)\b/.test(text)) return 'Plante en pot';
  return undefined;
}

const SALON = /shamp|coiff|\bbacs?\b/;

export function tidyVideoReading(
  items: RoomPlanVisionItem[],
  customObjects: RoomPlanVisionCustomObject[],
  canvas: PlanSize,
): { items: RoomPlanVisionItem[]; customObjects: RoomPlanVisionCustomObject[] } {
  const bars = items.flatMap((item, index) => {
    const box = item.kind === 'bar' && !isShelf(item.label) ? meterBox(item, canvas) : null;
    return box ? [{ index, box }] : [];
  });
  const shelved = new Set<number>();
  /** Étagères à portée d’un bar : elles en font partie. */
  const belongsToBar = (name: string | undefined, box: Box | null) => {
    if (!box || !isShelf(name)) return false;
    const near = bars.map((bar) => ({ ...bar, away: gap(bar.box, box) })).sort((a, b) => a.away - b.away)[0];
    if (!near || near.away > SHELF_REACH_M) return false;
    shelved.add(near.index);
    return true;
  };

  const salon = items.some((item) => item.kind === 'stylingStation');
  const plants: RoomPlanVisionItem[] = [];
  const keptObjects = customObjects.filter((obj) => {
    const rect = { x: obj.x, y: obj.y, w: obj.w ?? (obj.widthM / canvas.widthM) * 100, h: obj.h ?? (obj.depthM / canvas.heightM) * 100 };
    const box = meterBox(rect, canvas);
    if (belongsToBar(obj.name, box)) return false;
    const label = plantName(obj.name);
    if (!label || !box) return true;
    const twin = items.some((item) => {
      const other = item.kind === 'landscape' || item.kind === 'flower' ? meterBox(item, canvas) : null;
      return Boolean(other && gap(other, box) < 0.3);
    });
    if (!twin) plants.push({ kind: 'landscape', ...rect, anchor: 'box', label, heightM: Math.min(6, Math.max(0.3, obj.heightM)) });
    return false;
  });

  const outOfBar = items.map((item, index) => bars.some((bar) => bar.index === index) || !belongsToBar(item.label, meterBox(item, canvas)));
  const next = items.flatMap((item, index) => {
    if (!outOfBar[index]) return [];
    if (shelved.has(index)) return [{ ...item, barBack: true }];
    // Un lave-mains hors d’un salon de coiffure : un point d’eau, sans fauteuil ni douchette.
    if (item.kind === 'washBasin' && item.label && !salon && !SALON.test(plain(item.label))) {
      return [{ ...item, kind: 'homeFurniture' as const, homeStyle: 'handWash' as const }];
    }
    return [namedFloor(item)];
  });
  return { items: dropRepeatedFloors([...next, ...plants], canvas), customObjects: keptObjects };
}
