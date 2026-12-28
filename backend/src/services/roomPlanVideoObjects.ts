/**
 * Mise au propre de ce qui a été vu dans une vidéo : canapés tournés du bon côté, tailles réelles
 * des objets courants, écrans plaqués au mur, images où découper les fresques.
 */
import type {
  RoomPlanVisionCustomObject,
  RoomPlanVisionDraft,
  RoomPlanVisionItem,
  RoomPlanVisionItemKind,
  RoomPlanVisionWall,
} from './roomPlanAiService.ts';
import type { RoomPlanVideoCamera } from './roomPlanVideoSurvey.ts';
import { HOME_RULES } from './roomPlanHomeFurniture.ts';

type PlanSize = { widthM: number; heightM: number };
type MeterRect = { x: number; y: number; w: number; h: number };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const tenth = (value: number) => Math.round(value * 10) / 10;
const cm = (value: number) => Math.round(value * 100) / 100;

function meterRect(item: Pick<RoomPlanVisionItem, 'x' | 'y' | 'w' | 'h' | 'anchor'>, canvas: PlanSize): MeterRect | null {
  if (item.w == null || item.h == null) return null;
  const left = item.anchor === 'center' ? item.x - item.w / 2 : item.x;
  const top = item.anchor === 'center' ? item.y - item.h / 2 : item.y;
  return {
    x: (left / 100) * canvas.widthM,
    y: (top / 100) * canvas.heightM,
    w: (item.w / 100) * canvas.widthM,
    h: (item.h / 100) * canvas.heightM,
  };
}

function withRect<T extends { x: number; y: number; w?: number; h?: number }>(item: T, rect: MeterRect, canvas: PlanSize): T {
  return {
    ...item,
    x: tenth((rect.x / canvas.widthM) * 100),
    y: tenth((rect.y / canvas.heightM) * 100),
    w: tenth((rect.w / canvas.widthM) * 100),
    h: tenth((rect.h / canvas.heightM) * 100),
  };
}

/** Quart de tour (0, 90, 180, 270) d’une rotation presque droite ; null si elle est oblique ou absente. */
export function quarterTurn(rotation: number | undefined): 0 | 90 | 180 | 270 | null {
  if (rotation == null || !Number.isFinite(rotation)) return null;
  const snapped = Math.round(rotation / 90) * 90;
  if (Math.abs(rotation - snapped) > 5) return null;
  return ((((snapped % 360) + 360) % 360) as 0 | 90 | 180 | 270);
}

/**
 * Un canapé qui regarde à gauche ou à droite est haut sur le plan. L’IA donne parfois sa boîte à plat
 * avec une rotation de 90° : les calculs d’écart lisaient alors la mauvaise emprise, et deux canapés
 * voisins finissaient l’un dans l’autre une fois tournés dans l’éditeur.
 */
export function uprightVideoSofas(items: RoomPlanVisionItem[], canvas: PlanSize): RoomPlanVisionItem[] {
  return items.map((item) => {
    if (item.kind !== 'loungeSofa') return item;
    const turn = quarterTurn(item.rotation);
    const rect = meterRect(item, canvas);
    if (!rect || (turn !== 90 && turn !== 270) || rect.w <= rect.h * 1.2) return item;
    return {
      ...withRect(item, { x: rect.x + (rect.w - rect.h) / 2, y: rect.y + (rect.h - rect.w) / 2, w: rect.h, h: rect.w }, canvas),
      anchor: 'box',
    };
  });
}

type Range = readonly [number, number];

const TV_SIZE = { long: [0.7, 1.9] as Range, deep: [0.05, 0.15] as Range };

/** Tailles du commerce : grand côté et petit côté au sol, en mètres. */
const ITEM_SIZES: Array<{ kind: RoomPlanVisionItemKind; label?: RegExp; long: Range; deep: Range }> = [
  { kind: 'loungeSofa', label: /fauteuil|armchair/i, long: [0.6, 1.1], deep: [0.55, 1.05] },
  { kind: 'loungeSofa', label: /\b(?:2|deux)\s*places|causeuse/i, long: [1.2, 1.9], deep: [0.6, 1.05] },
  { kind: 'loungeSofa', label: /\b(?:3|trois)\s*places/i, long: [1.7, 2.5], deep: [0.6, 1.1] },
  { kind: 'coffeeTable', long: [0.4, 1.6], deep: [0.35, 1.1] },
  { kind: 'chair', long: [0.4, 0.75], deep: [0.4, 0.7] },
  { kind: 'column', label: /poteau|treillis|m[ée]tal|post/i, long: [0.08, 0.4], deep: [0.08, 0.4] },
  { kind: 'landscape', label: /no[ëe]l|christmas/i, long: [0.7, 1.8], deep: [0.7, 1.8] },
  { kind: 'landscape', label: /\bpots?\b|plante(?!r)/i, long: [0.3, 1.5], deep: [0.3, 1.5] },
  { kind: 'screen', label: /\btv\b|t[ée]l[ée]/i, ...TV_SIZE },
];

/** Objets hors catalogue dont tout le monde connaît la taille. */
const OBJECT_SIZES: Array<{ name: RegExp; width: Range; height: Range }> = [
  { name: /f[ûu]t|bidon|baril|tonneau|barrique|barrel/i, width: [0.45, 0.65], height: [0.75, 1] },
  { name: /narguil|chicha|shisha|hookah/i, width: [0.2, 0.45], height: [0.5, 1.1] },
  { name: /bassine|cuvette|seau/i, width: [0.25, 0.7], height: [0.12, 0.45] },
  { name: /poubelle/i, width: [0.25, 0.7], height: [0.35, 1.1] },
  { name: /glaci[èe]re/i, width: [0.4, 1], height: [0.3, 0.7] },
  { name: /r[ée]frig|frigo|vitrine r/i, width: [0.5, 1.4], height: [0.8, 2.1] },
  { name: /extincteur/i, width: [0.12, 0.25], height: [0.35, 0.75] },
  { name: /ventilateur/i, width: [0.3, 0.8], height: [0.35, 1.6] },
  { name: /lampadaire/i, width: [0.2, 0.7], height: [1.1, 2.2] },
  { name: /carton|caisse(?! enregistreuse)/i, width: [0.3, 1.2], height: [0.25, 1.4] },
  { name: /miroir/i, width: [0.3, 1.5], height: [0.4, 2.1] },
  { name: /machine [àa] laver|lave-linge/i, width: [0.55, 0.65], height: [0.8, 0.95] },
];

/** Un objet hors catalogue ne prend pas plus de cette part du petit côté de la salle. */
const OBJECT_ROOM_SHARE = 0.6;

/** Objet inconnu plus grand que la salle ne le permet : réduit d’un bloc, sans changer ses proportions. */
function cappedObject(obj: RoomPlanVisionCustomObject, canvas: PlanSize): RoomPlanVisionCustomObject {
  if (obj.shape === 'panel' || obj.elevationM) return obj;
  const k = (OBJECT_ROOM_SHARE * Math.min(canvas.widthM, canvas.heightM)) / Math.max(obj.widthM, obj.depthM);
  return k >= 1 ? obj : { ...obj, widthM: cm(obj.widthM * k), depthM: cm(obj.depthM * k), heightM: cm(obj.heightM * k) };
}

function itemSizeRule(item: RoomPlanVisionItem): { long: Range; deep: Range } | undefined {
  if (item.kind === 'homeFurniture') return item.homeStyle ? HOME_RULES[item.homeStyle] : undefined;
  // Posé par terre ou sur un meuble, un écran est toujours un téléviseur.
  if (item.kind === 'screen' && (item.mount === 'floor' || item.mount === 'stand')) return TV_SIZE;
  return ITEM_SIZES.find((entry) => entry.kind === item.kind && (!entry.label || entry.label.test(item.label ?? '')));
}

/** À moins de cet écart du bord de la salle, l’objet touche le mur : il y reste en changeant de taille. */
const WALL_TOUCH_M = 0.15;

function resizeRect(rect: MeterRect, w: number, h: number, canvas: PlanSize): MeterRect {
  const place = (start: number, size: number, next: number, room: number) => {
    if (start <= WALL_TOUCH_M) return start;
    if (room - start - size <= WALL_TOUCH_M) return start + size - next;
    return start + (size - next) / 2;
  };
  return { x: place(rect.x, rect.w, w, canvas.widthM), y: place(rect.y, rect.h, h, canvas.heightM), w, h };
}

/** Au-delà de cet excès, la mesure ne dit plus rien : la taille moyenne vaut mieux que la plus grande. */
const ABSURD_SIZE_RATIO = 1.25;
/** Un lit ou une armoire a des tailles plus régulières qu’un canapé. */
const ABSURD_HOME_RATIO = 1.15;

function commonSize(value: number, [min, max]: Range, absurd: number): number {
  return value > max * absurd && max / min < 3 ? Math.max(min, (min + max) / 2) : clamp(value, min, max);
}

/**
 * Ramène à leur vraie taille les objets que l’IA a lus trop grands ou trop petits : un « canapé
 * 2 places » de 3,2 m ou un fût de 1,2 m de large prennent la place de deux et se chevauchent.
 */
export function realVideoSizes(
  items: RoomPlanVisionItem[],
  customObjects: RoomPlanVisionCustomObject[],
  canvas: PlanSize,
): { items: RoomPlanVisionItem[]; customObjects: RoomPlanVisionCustomObject[]; resized: number } {
  let resized = 0;
  const nextItems = items.map((item) => {
    const rule = itemSizeRule(item);
    const rect = rule && meterRect(item, canvas);
    if (!rule || !rect) return item;
    const flat = rect.w >= rect.h;
    const absurd = item.kind === 'homeFurniture' ? ABSURD_HOME_RATIO : ABSURD_SIZE_RATIO;
    const long = commonSize(Math.max(rect.w, rect.h), rule.long, absurd);
    const deep = Math.min(long, commonSize(Math.min(rect.w, rect.h), rule.deep, absurd));
    const w = flat ? long : deep;
    const h = flat ? deep : long;
    if (Math.abs(w - rect.w) < 0.05 && Math.abs(h - rect.h) < 0.05) return item;
    resized += 1;
    return { ...withRect(item, resizeRect(rect, w, h, canvas), canvas), anchor: 'box' as const };
  });
  const nextObjects = customObjects.map((obj) => {
    const rule = OBJECT_SIZES.find((entry) => entry.name.test(obj.name));
    const capped = rule ? obj : cappedObject(obj, canvas);
    const widthM = rule ? cm(clamp(obj.widthM, rule.width[0], rule.width[1])) : capped.widthM;
    const heightM = rule ? cm(clamp(obj.heightM, rule.height[0], rule.height[1])) : capped.heightM;
    const depthM = !rule ? capped.depthM : obj.shape === 'cylinder' ? widthM : cm(Math.min(obj.depthM, rule.width[1]));
    if (widthM === obj.widthM && heightM === obj.heightM && depthM === obj.depthM) return obj;
    resized += 1;
    const rect = {
      x: (obj.x / 100) * canvas.widthM,
      y: (obj.y / 100) * canvas.heightM,
      w: obj.w != null ? (obj.w / 100) * canvas.widthM : obj.widthM,
      h: obj.h != null ? (obj.h / 100) * canvas.heightM : obj.depthM,
    };
    return { ...withRect(obj, resizeRect(rect, widthM, depthM, canvas), canvas), widthM, heightM, depthM };
  });
  return { items: nextItems, customObjects: nextObjects, resized };
}

/** Un écran à moins de cet écart d’un mur y est accroché. */
const SCREEN_WALL_M = 1;
const SCREEN_DEPTH_M = 0.12;
const PROJECTION_LABEL = /projec|toile|cin[ée]ma|led|mur d.?images|sc[èe]ne/i;

/**
 * Télévision filmée au mur : plaquée contre lui, à l’intérieur de la salle. Lue au jugé, elle
 * finissait au-delà du bord et flottait dans le vide.
 */
export function placeVideoScreens(
  draft: Pick<RoomPlanVisionDraft, 'canvas' | 'items'>,
  room: { x0: number; y0: number; x1: number; y1: number },
): { items: RoomPlanVisionItem[]; placed: number } {
  let placed = 0;
  const items = draft.items.map((item) => {
    const rect = item.kind === 'screen' ? meterRect(item, draft.canvas) : null;
    if (!rect || PROJECTION_LABEL.test(item.label ?? '')) return item;
    const span = Math.min(Math.max(rect.w, rect.h), room.x1 - room.x0, room.y1 - room.y0);
    const flat = rect.w >= rect.h;
    const sides = [
      { side: 'top', gap: rect.y - room.y0, along: flat },
      { side: 'bottom', gap: room.y1 - rect.y - rect.h, along: flat },
      { side: 'left', gap: rect.x - room.x0, along: !flat },
      { side: 'right', gap: room.x1 - rect.x - rect.w, along: !flat },
    ].filter((entry) => entry.along && entry.gap <= SCREEN_WALL_M).sort((a, b) => a.gap - b.gap);
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    const wall = sides[0]?.side;
    const next: MeterRect = wall === 'top' || wall === 'bottom'
      ? { x: clamp(cx - span / 2, room.x0, room.x1 - span), y: wall === 'top' ? room.y0 : room.y1 - SCREEN_DEPTH_M, w: span, h: SCREEN_DEPTH_M }
      : wall
        ? { x: wall === 'left' ? room.x0 : room.x1 - SCREEN_DEPTH_M, y: clamp(cy - span / 2, room.y0, room.y1 - span), w: SCREEN_DEPTH_M, h: span }
        : { ...rect, x: clamp(rect.x, room.x0, Math.max(room.x0, room.x1 - rect.w)), y: clamp(rect.y, room.y0, Math.max(room.y0, room.y1 - rect.h)) };
    const same = (['x', 'y', 'w', 'h'] as const).every((key) => Math.abs(next[key] - rect[key]) < 0.02);
    if (same) return item;
    placed += 1;
    const moved: RoomPlanVisionItem = { ...withRect(item, next, draft.canvas), anchor: 'box' };
    // Plaqué à un mur, l’écran regarde la salle : l’éditeur le déduit de sa place.
    if (wall) {
      delete moved.rotation;
      delete moved.faces;
    }
    return moved;
  });
  return { items, placed };
}

/** Point d’une image (0 → 1) après la rotation de cette image dans le sens horaire. */
export function turnFramePoint([x, y]: [number, number], turn: RoomPlanVideoCamera['turn']): [number, number] {
  if (turn === 90) return [cm3(1 - y), x];
  if (turn === 180) return [cm3(1 - x), cm3(1 - y)];
  if (turn === 270) return [y, cm3(1 - x)];
  return [x, y];
}
const cm3 = (value: number) => Math.round(value * 1000) / 1000;

/**
 * Donne à chaque fresque l’adresse de l’image où elle a été vue, avec ses coins dans cette image.
 * `frameUrls` sont les images déjà redressées ; `cameras` disent de combien.
 */
export function resolveMuralFrames(
  walls: RoomPlanVisionWall[],
  frameUrls: string[],
  originalUrls: string[],
  cameras: RoomPlanVideoCamera[],
): RoomPlanVisionWall[] {
  return walls.map((wall) => {
    if (!wall.art?.some((art) => art.frame != null || art.corners)) return wall;
    return {
      ...wall,
      art: wall.art.map((art) => {
        const { frame, corners, ...rest } = art;
        const frameUrl = frame != null ? frameUrls[frame] : undefined;
        if (frame == null || !corners || !frameUrl) return rest;
        const turned = frameUrl !== originalUrls[frame] ? cameras.find((camera) => camera.frame === frame)?.turn ?? 0 : 0;
        return { ...rest, frameUrl, corners: corners.map((point) => turnFramePoint(point, turned)) as typeof corners };
      }),
    };
  });
}
