/**
 * Mobilier de maison vu dans une vidéo ou une photo (chambre, studio, loge) : modèles du catalogue,
 * tailles du commerce, et taille de la pièce déduite d’un lit quand rien d’autre ne la mesure.
 */
import type {
  RoomPlanVideoInventoryEntry,
  RoomPlanVisionCustomObject,
  RoomPlanVisionDraft,
  RoomPlanVisionItem,
} from './roomPlanAiService.ts';
import { resizeVideoRoom, ROOM_MIN_M } from './roomPlanVideoSurvey.ts';

type Range = readonly [number, number];
type PlanSize = { widthM: number; heightM: number };

export type RoomPlanHomeStyle =
  | 'bed' | 'lowBed' | 'nightstand' | 'wardrobe' | 'closet' | 'clothesRack' | 'dresser' | 'luggage'
  | 'desk' | 'tvUnit' | 'kitchenRun' | 'kitchenIsland'
  | 'bathtub' | 'bathtubBuiltIn' | 'shower' | 'toilet' | 'vanity' | 'handWash';

interface HomeRule {
  label: string;
  /** Nom français ou anglais qui désigne ce meuble sans ambiguïté. */
  name?: RegExp;
  /** Grand côté et petit côté au sol, en mètres. */
  long: Range;
  deep: Range;
}

/** L’ordre compte : « matelas sur palettes » avant « lit », « portant » avant « armoire ». */
export const HOME_RULES: Record<RoomPlanHomeStyle, HomeRule> = {
  lowBed: { label: 'Lit bas', name: /matelas|mattress|futon|lits? (?:bas|au sol|(?:sur|en) palettes?)|pallet bed/i, long: [1.85, 2.15], deep: [0.8, 1.9] },
  bed: { label: 'Lit', name: /(?<!canap[ée][ -])(?<!\p{L})lits?(?!\p{L})|(?<!sofa[ -]?)\bbeds?\b|sommier/iu, long: [1.9, 2.25], deep: [0.8, 2.05] },
  clothesRack: { label: 'Portant à vêtements', name: /(?<!mur |poteau |pilier |colonne )(?<!\p{L})portants?(?!\p{L})|porte-?v[êe]tements|penderie|clothes ?(?:rack|rail)|garment rack/iu, long: [0.8, 2], deep: [0.4, 0.6] },
  wardrobe: { label: 'Dressing', name: /dressing(?! ?table)/i, long: [1.2, 3.6], deep: [0.45, 0.7] },
  closet: { label: 'Armoire', name: /armoire(?! (?:[ée]lectr|frigo|r[ée]frig))|wardrobe|closet|placard/i, long: [0.7, 3], deep: [0.4, 0.7] },
  dresser: { label: 'Commode', name: /commode|chiffonnier|dresser|chest of drawers/i, long: [0.6, 1.7], deep: [0.35, 0.6] },
  luggage: { label: 'Valises', name: /valise|bagage|sacs? de voyage|suitcase|luggage/i, long: [0.4, 1.6], deep: [0.3, 0.9] },
  nightstand: { label: 'Chevet', name: /chevet|table de nuit|night ?stand/i, long: [0.35, 0.65], deep: [0.3, 0.5] },
  tvUnit: { label: 'Meuble TV', name: /meuble (?:tv|t[ée]l[ée])|tv (?:unit|stand)/i, long: [1.2, 2.8], deep: [0.3, 0.55] },
  desk: { label: 'Bureau', long: [0.9, 1.8], deep: [0.5, 0.9] },
  kitchenRun: { label: 'Cuisine', long: [1.2, 5], deep: [0.55, 0.75] },
  kitchenIsland: { label: 'Îlot de cuisine', long: [1.2, 3.2], deep: [0.7, 1.3] },
  bathtub: { label: 'Baignoire', name: /baignoire|bath ?tub/i, long: [1.4, 1.9], deep: [0.65, 0.95] },
  bathtubBuiltIn: { label: 'Baignoire', long: [1.4, 1.9], deep: [0.65, 0.95] },
  shower: { label: 'Douche', long: [0.7, 1.6], deep: [0.7, 1] },
  toilet: { label: 'WC', long: [0.6, 0.75], deep: [0.35, 0.45] },
  vanity: { label: 'Lavabo', long: [0.5, 1.8], deep: [0.4, 0.6] },
  handWash: { label: 'Lave-mains', name: /lave[ -]?mains?|hand[ -]?wash/i, long: [0.45, 0.7], deep: [0.4, 0.6] },
};

const STYLES = Object.keys(HOME_RULES) as RoomPlanHomeStyle[];
const BEDS = new Set<string>(['bed', 'lowBed']);

export function isHomeBed(item: Pick<RoomPlanVisionItem, 'kind' | 'homeStyle'>): boolean {
  return item.kind === 'homeFurniture' && BEDS.has(item.homeStyle ?? '');
}

/** Modèle de meuble désigné par un nom libre (« Lit double », « Portant à vêtements ») ; sinon rien. */
export function homeStyleFromName(name: unknown): RoomPlanHomeStyle | undefined {
  if (typeof name !== 'string' || !name.trim()) return undefined;
  return STYLES.find((style) => HOME_RULES[style].name?.test(name));
}

/** Modèle demandé par l’IA, sinon celui que dit son nom. Un matelas posé sur palettes reste un lit bas. */
export function readHomeStyle(style: unknown, ...names: unknown[]): RoomPlanHomeStyle | undefined {
  const named = names.map(homeStyleFromName).find(Boolean);
  const given = STYLES.find((entry) => entry === style);
  return given === 'bed' && named === 'lowBed' ? named : given ?? named;
}

const cm = (value: number) => Math.round(value * 100) / 100;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

type Rect = { x: number; y: number; w: number; h: number };
const itemRect = (item: RoomPlanVisionItem): Rect | null => (item.w == null || item.h == null ? null : {
  x: item.anchor === 'center' ? item.x - item.w / 2 : item.x,
  y: item.anchor === 'center' ? item.y - item.h / 2 : item.y,
  w: item.w,
  h: item.h,
});

/** Même meuble lu deux fois : l’un des centres tombe dans l’emprise de l’autre. */
function sameSpot(a: Rect, b: Rect): boolean {
  const inside = (p: Rect, q: Rect) => {
    const x = p.x + p.w / 2;
    const y = p.y + p.h / 2;
    return x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h;
  };
  return inside(a, b) || inside(b, a);
}

/**
 * Un lit, une armoire ou des valises rangés « hors catalogue » deviennent les meubles du catalogue :
 * recréés à partir d’une image, ils n’étaient qu’un bloc couvert d’une photo étirée.
 */
export function homeObjectsAsItems(
  items: RoomPlanVisionItem[],
  customObjects: RoomPlanVisionCustomObject[],
  canvas: PlanSize,
  frameIndex: (url: string) => number = () => -1,
): { items: RoomPlanVisionItem[]; customObjects: RoomPlanVisionCustomObject[] } {
  const next = [...items];
  const kept = customObjects.filter((obj) => {
    const style = homeStyleFromName(obj.name);
    if (!style) return true;
    const rect = {
      x: obj.x,
      y: obj.y,
      w: obj.w ?? cm((obj.widthM / canvas.widthM) * 100),
      h: obj.h ?? cm((obj.depthM / canvas.heightM) * 100),
    };
    const twin = next.some((item) => {
      const box = item.kind === 'homeFurniture' && item.homeStyle === style ? itemRect(item) : null;
      return Boolean(box && sameSpot(rect, box));
    });
    if (twin) return false;
    const frame = frameIndex(obj.frameUrl);
    next.push({
      kind: 'homeFurniture',
      homeStyle: style,
      ...rect,
      anchor: 'box',
      label: obj.name,
      ...(obj.rotation != null ? { rotation: obj.rotation } : {}),
      ...(frame >= 0 ? { frames: [frame] } : {}),
    });
    return false;
  });
  return kept.length === customObjects.length ? { items, customObjects } : { items: next, customObjects: kept };
}

/** L’inventaire range parfois un lit parmi les objets « custom » : il compte comme meuble. */
export function homeInventoryKind(name: string): RoomPlanVideoInventoryEntry['kind'] {
  return homeStyleFromName(name) ? 'homeFurniture' : undefined;
}

/** Une chambre de plus de 7 m de côté n’existe guère : la mesure s’est trompée d’échelle. */
const BEDROOM_SIDE_MAX_M = 7;
/** Longueur et largeur moyennes d’un lit deux places. */
const BED_LONG_M = 2;
const BED_DEEP_M = 1.5;

/**
 * Taille de la pièce d’après le lit. L’IA dessine bien les proportions (« le lit prend la moitié de la
 * largeur ») mais peut les poser sur une toile de 10 m : un lit de 4,65 m veut dire une pièce de 4,60 m.
 */
export function bedroomScale(draft: Pick<RoomPlanVisionDraft, 'items' | 'canvas' | 'room'>): number {
  const { room, canvas } = draft;
  if (!room || room.sizeSource === 'user' || room.sizeSource === 'said') return 1;
  if (room.sizeSource === 'measured' && Math.max(canvas.widthM, canvas.heightM) <= BEDROOM_SIDE_MAX_M) return 1;
  const factors = draft.items.filter(isHomeBed).flatMap((item) => {
    if (item.w == null || item.h == null) return [];
    const sides = [(item.w / 100) * canvas.widthM, (item.h / 100) * canvas.heightM].sort((a, b) => b - a);
    const { long, deep } = HOME_RULES.bed;
    const long_ = sides[0] > long[1] ? BED_LONG_M / sides[0] : 1;
    const deep_ = sides[1] > deep[1] ? BED_DEEP_M / sides[1] : 1;
    // La longueur d’un lit ne varie presque pas ; sa largeur, du simple au double.
    return [long_ ** (2 / 3) * deep_ ** (1 / 3)];
  }).sort((a, b) => a - b);
  const factor = factors.length ? factors[Math.floor(factors.length / 2)] : 1;
  return factor < 0.85 ? factor : 1;
}

/** Tête de lit à plus de cette distance d’un mur : le lit flotte au milieu de la pièce. */
const HEAD_GAP_M = 0.8;
/** Un lit une place se range volontiers le long d’un mur ; un lit double, non. */
const DOUBLE_BED_MIN_M = 1.2;

/**
 * Lit double lu le long d’un mur, tête en l’air au milieu de la pièce : il est tourné d’un quart de tour,
 * la tête contre ce mur. Ses mètres et son milieu le long du mur ne changent pas.
 */
export function headBedsToWall(
  items: RoomPlanVisionItem[],
  canvas: PlanSize,
  room: { x0: number; y0: number; x1: number; y1: number },
): RoomPlanVisionItem[] {
  return items.map((item) => {
    const box = isHomeBed(item) ? itemRect(item) : null;
    if (!box) return item;
    const x = (box.x / 100) * canvas.widthM;
    const y = (box.y / 100) * canvas.heightM;
    const w = (box.w / 100) * canvas.widthM;
    const h = (box.h / 100) * canvas.heightM;
    const flat = w > h;
    if (Math.min(w, h) < DOUBLE_BED_MIN_M || Math.max(w, h) < Math.min(w, h) * 1.1) return item;
    const ends = flat ? [x - room.x0, room.x1 - x - w] : [y - room.y0, room.y1 - y - h];
    const sides = flat ? [y - room.y0, room.y1 - y - h] : [x - room.x0, room.x1 - x - w];
    const wall = sides[0] <= sides[1] ? 0 : 1;
    if (Math.min(...ends) <= HEAD_GAP_M || sides[wall] > HEAD_GAP_M) return item;
    const depth = flat ? room.y1 - room.y0 : room.x1 - room.x0;
    if (Math.max(w, h) > depth) return item;
    const next = flat
      ? { x: x + (w - h) / 2, y: wall === 0 ? room.y0 : room.y1 - w, w: h, h: w }
      : { x: wall === 0 ? room.x0 : room.x1 - h, y: y + (h - w) / 2, w: h, h: w };
    const pct = (value: number, side: number) => Math.round((value / side) * 1000) / 10;
    const turned: RoomPlanVisionItem = {
      ...item, anchor: 'box',
      x: pct(next.x, canvas.widthM), y: pct(next.y, canvas.heightM), w: pct(next.w, canvas.widthM), h: pct(next.h, canvas.heightM),
    };
    delete turned.rotation;
    delete turned.faces;
    return turned;
  });
}

/** Ramène la pièce à la taille que donne son lit ; les meubles gardent leurs mètres. */
export function fitRoomToBed(
  draft: RoomPlanVisionDraft,
  customObjects: RoomPlanVisionCustomObject[],
  factor: number,
): { draft: RoomPlanVisionDraft; customObjects: RoomPlanVisionCustomObject[] } {
  if (!draft.room || factor >= 1) return { draft, customObjects };
  const side = (value: number) => Math.round(clamp(value * factor, ROOM_MIN_M, value) * 10) / 10;
  const canvas = { widthM: side(draft.canvas.widthM), heightM: side(draft.canvas.heightM) };
  const refit = resizeVideoRoom(draft.items, customObjects, draft.canvas, canvas);
  return {
    customObjects: refit.customObjects,
    draft: {
      ...draft,
      canvas,
      items: refit.items,
      room: {
        ...draft.room,
        widthM: canvas.widthM,
        lengthM: canvas.heightM,
        sizeSource: 'estimated',
        sizeConfidence: Math.min(draft.room.sizeConfidence, 0.4),
        rulers: [{ what: 'longueur du lit', meters: BED_LONG_M, axis: 'width', frames: [] }],
      },
    },
  };
}
