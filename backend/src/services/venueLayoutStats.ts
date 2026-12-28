/** Contour de salle, en pourcentage du canvas (même convention que l'éditeur). */
type OutlineLike = { shape?: string; w?: number; h?: number; points?: Array<{ x?: number; y?: number }> };

type FurnitureLike =
  | { kind: 'table'; capacity: number; hiddenSeatIndices?: number[] }
  | { kind: 'row'; seatCount: number }
  | { kind: 'chair' }
  /** `space` : une salle d’un bâtiment filmé espace par espace. */
  | { kind: 'zone'; w?: number; h?: number; space?: object }
  | { kind: string };

/** Meuble posé dans la salle, avec son emprise en pour cent. */
type FixtureLike = {
  kind?: string;
  label?: string;
  w?: number;
  h?: number;
  homeStyle?: string;
  sofaStyle?: string;
  customElement?: { name?: string };
};

export type BlueprintLike = {
  canvas?: { widthM?: number; heightM?: number };
  fixtures?: FixtureLike[];
  roomOutline?: OutlineLike;
  furniture?: FurnitureLike[];
};

export interface LayoutStats {
  capacityMax: number;
  areaM2: number | null;
}

/**
 * Part de la boîte englobante réellement occupée par chaque forme de contour.
 * Valeurs calculées par la formule du lacet sur les sommets utilisés par l'éditeur
 * (`outlinePolygonPoints`), arrondies au centième.
 */
export const OUTLINE_FILL_FACTOR: Record<string, number> = {
  rectangle: 1,
  square: 0.5,
  circle: 0.59,
  ellipse: 0.45,
  lShape: 0.88,
  rShape: 0.88,
  tShape: 0.6,
  uShape: 0.78,
  hexagon: 0.75,
  octagon: 0.82,
  pentagon: 0.7,
  triangle: 0.5,
  diamond: 0.5,
  trapezoid: 0.82,
  stadium: 0.9,
  cross: 0.51,
};

const PERCENT = 100;
const AREA_DECIMALS = 10;

function isPositiveFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/** Places d’une tribune de stade ou d’aréna : elles sont comptées par tribune, pas en rangées. */
export function standSeatCount(item: { kind: string; stand?: { seats?: unknown } | null }): number {
  const seats = item.kind === 'zone' ? item.stand?.seats : undefined;
  return typeof seats === 'number' && Number.isFinite(seats) && seats > 0 ? Math.round(seats) : 0;
}

/** Au-delà, un siège de salon est un canapé. */
const ARMCHAIR_MAX_M = 1.1;
const ARMCHAIR_NAME = /^\s*fauteuils?\b(?!\s+roulant)/i;
/** « Canapé 3 places » : le nom dit combien de personnes s’y assoient. */
const SAID_SEATS = /\b([2-9])\s*places?\b/i;

function fixtureSeatCount(fixture: FixtureLike | null | undefined, canvas: BlueprintLike['canvas']): number {
  const label = fixture?.label ?? '';
  if (fixture?.kind === 'homeFurniture') return fixture.homeStyle === 'armchair' ? 1 : 0;
  if (fixture?.kind === 'customElement') return ARMCHAIR_NAME.test(label || fixture.customElement?.name || '') ? 1 : 0;
  if (fixture?.kind !== 'loungeSofa') return 0;
  if (ARMCHAIR_NAME.test(label)) return 1;
  const said = SAID_SEATS.exec(label);
  if (said) return Number(said[1]);
  const lengthM = Math.max(((fixture.w ?? 0) / PERCENT) * (canvas?.widthM ?? 0), ((fixture.h ?? 0) / PERCENT) * (canvas?.heightM ?? 0));
  if (!(lengthM > 0)) return 0;
  if (lengthM <= ARMCHAIR_MAX_M) return 1;
  if (fixture.sofaStyle === 'metalFrame') return Math.max(1, Math.min(6, Math.round((lengthM - 0.09) / 0.85)));
  return Math.max(1, Math.min(8, Math.round((lengthM - Math.min(0.2, lengthM * 0.1) * 2) / 0.72)));
}

/** Places des fauteuils et canapés posés ou importés : même règle que l’éditeur (`roomLoungeSeats.ts`). */
export function loungeSeatCount({ canvas, fixtures }: Pick<BlueprintLike, 'canvas' | 'fixtures'>): number {
  return Array.isArray(fixtures) ? fixtures.reduce((sum, fixture) => sum + fixtureSeatCount(fixture, canvas), 0) : 0;
}

export function computeLayoutCapacity(blueprint: BlueprintLike): number {
  return (blueprint.furniture ?? []).reduce((sum, item) => {
    if (item.kind === 'table') {
      const table = item as Extract<FurnitureLike, { kind: 'table' }>;
      const hidden = table.hiddenSeatIndices?.length ?? 0;
      return sum + Math.max(0, (table.capacity ?? 0) - hidden);
    }
    if (item.kind === 'row') return sum + ((item as Extract<FurnitureLike, { kind: 'row' }>).seatCount ?? 0);
    if (item.kind === 'chair') return sum + 1;
    return sum + standSeatCount(item);
  }, loungeSeatCount(blueprint));
}

/** Part de sa boîte occupée par un contour tracé point par point ; 0 s’il est illisible. */
function polygonShare(points: OutlineLike['points']): number {
  if (!Array.isArray(points) || points.length < 3) return 0;
  const twice = points.reduce((sum, p, i) => {
    const q = points[(i + 1) % points.length];
    return sum + (p.x ?? 0) * (q.y ?? 0) - (q.x ?? 0) * (p.y ?? 0);
  }, 0);
  return Math.min(1, Math.abs(twice) / 2 / PERCENT ** 2);
}

/** Surface au sol estimée en m² ; `null` si les dimensions du canvas sont absentes. */
export function computeLayoutArea(blueprint: BlueprintLike): number | null {
  const widthM = blueprint.canvas?.widthM;
  const heightM = blueprint.canvas?.heightM;
  if (!isPositiveFinite(widthM) || !isPositiveFinite(heightM)) return null;

  const rooms = (blueprint.furniture ?? []).filter((item): item is Extract<FurnitureLike, { kind: 'zone' }> => (
    item.kind === 'zone' && Boolean((item as { space?: object }).space)
  ));
  if (rooms.length) {
    const shares = rooms.reduce((sum, room) => sum + (isPositiveFinite(room.w) && isPositiveFinite(room.h) ? (room.w * room.h) / PERCENT ** 2 : 0), 0);
    return Math.round(widthM * heightM * shares * AREA_DECIMALS) / AREA_DECIMALS;
  }

  const outline = blueprint.roomOutline;
  const widthShare = isPositiveFinite(outline?.w) ? Math.min(outline.w, PERCENT) / PERCENT : 1;
  const heightShare = isPositiveFinite(outline?.h) ? Math.min(outline.h, PERCENT) / PERCENT : 1;
  const fill = (outline?.shape && OUTLINE_FILL_FACTOR[outline.shape]) || (outline?.shape === 'custom' && polygonShare(outline.points)) || 1;

  const area = widthM * heightM * widthShare * heightShare * fill;
  return Math.round(area * AREA_DECIMALS) / AREA_DECIMALS;
}

export function computeLayoutStats(blueprint: unknown): LayoutStats {
  if (!blueprint || typeof blueprint !== 'object') return { capacityMax: 0, areaM2: null };
  const typed = blueprint as BlueprintLike;
  return { capacityMax: computeLayoutCapacity(typed), areaM2: computeLayoutArea(typed) };
}
