/**
 * Import d’une salle filmée : murs relevés (vitrés, garde-corps), plafond, lumière,
 * et corrections faites par la personne sur ce que l’IA a vu.
 */
import {
  createWallOpening,
  createWallSegment,
  wallLengthMeters,
  type RoomWallOpening,
  type RoomWallSegment,
  type WallTextureStyle,
} from './roomLayoutUtils.ts';
import { cleanWallBands } from './roomWallPaint.ts';
import type { RoomPlanSeatingBlock } from './roomImportedSeating.ts';
import type { LightingPreset } from './roomRenderQuality.ts';
import { turnImportedItem } from './roomImportOrientation.ts';
import type { RoomPlanVisionDraft, RoomPlanVisionItem, RoomPlanVisionRoom } from './roomPlanAi.ts';

type ImportedWall = RoomPlanVisionDraft['walls'][number];
type PlanSize = { widthM: number; heightM: number };

export const ROOM_CEILING_MIN_M = 2.1;
/** Cage de scène ou voûte d’aréna comprises : la lecture garde 12 m pour une salle ordinaire. */
export const ROOM_CEILING_MAX_M = 60;
/** Une chambre ou une loge fait 3 à 4 m de côté. */
export const ROOM_SIZE_MIN_M = 2;
export const ROOM_SIZE_MAX_M = 320;

/** Hauteur de plafond relevée dans la vidéo, dans les limites d’une vraie salle. */
export function importedCeilingM(draft: Pick<RoomPlanVisionDraft, 'room' | 'venue'>): number | undefined {
  const ceiling = draft.room?.ceilingM;
  const venue = draft.venue && draft.venue.type !== 'room';
  return typeof ceiling === 'number' && Number.isFinite(ceiling)
    ? Math.min(venue ? ROOM_CEILING_MAX_M : 12, Math.max(ROOM_CEILING_MIN_M, ceiling))
    : undefined;
}

/** Lumière de la salle filmée → ambiance de la vue 3D. */
export const IMPORTED_LIGHT: Record<NonNullable<RoomPlanVisionRoom['light']>, LightingPreset> = {
  day: 'day',
  evening: 'banquet',
  night: 'night',
};

export const GLASS_FRAME = '#26282b';
/** Largeur d’un vitrage courant entre deux montants. */
const GLASS_BAY_M = 1.5;

/** Vitrages côte à côte sur les tronçons libres d’une paroi, sans mordre sur ses portes. */
function glazing(lengthM: number, doors: RoomWallOpening[], size: { heightM: number; sillM: number }): RoomWallOpening[] {
  const margin = 0.06;
  const gaps = doors
    .map((door) => [door.t * lengthM - door.widthM / 2 - margin, door.t * lengthM + door.widthM / 2 + margin] as const)
    .sort((a, b) => a[0] - b[0]);
  const runs: Array<[number, number]> = [];
  let from = margin;
  for (const [start, end] of gaps) {
    if (start - from >= 0.5) runs.push([from, start]);
    from = Math.max(from, end);
  }
  if (lengthM - margin - from >= 0.5) runs.push([from, lengthM - margin]);
  return runs.flatMap(([start, end]) => {
    const count = Math.max(1, Math.round((end - start) / GLASS_BAY_M));
    const bay = (end - start) / count;
    return Array.from({ length: count }, (_, i) => createWallOpening('window', {
      t: Math.round(((start + bay * (i + 0.5)) / lengthM) * 1000) / 1000,
      widthM: Math.round((bay - 0.05) * 100) / 100,
      heightM: size.heightM,
      sillM: size.sillM,
      style: 'rectangular',
      material: 'glass',
      frameColor: GLASS_FRAME,
    }));
  });
}

/**
 * Mur relevé dans une vidéo : plein, vitré du sol au plafond, ou garde-corps bas en verre.
 * Une rambarde dessinée comme un mur plein de 3 m enfermait la terrasse.
 */
export function importedWallSegment(
  wall: Omit<ImportedWall, 'texture'> & { texture?: WallTextureStyle },
  openings: RoomWallOpening[],
  canvas: PlanSize,
  look: { heightM: number; texture: WallTextureStyle; color?: string },
): RoomWallSegment {
  const glass = wall.type === 'glass';
  const railing = wall.type === 'railing';
  const segment = createWallSegment({
    start: wall.start,
    end: wall.end,
    heightM: railing
      ? Math.min(1.4, Math.max(0.8, wall.heightM ?? 1.1))
      : Math.min(ROOM_CEILING_MAX_M, Math.max(0.8, wall.heightM ?? look.heightM)),
    texture: glass || railing ? 'plaster' : wall.texture ?? look.texture,
    color: glass || railing ? GLASS_FRAME : wall.color ?? look.color,
    openings,
    ...(glass ? { thicknessM: 0.12 } : railing ? { thicknessM: 0.06 } : {}),
  });
  if (!glass && !railing) {
    const bands = cleanWallBands(wall.bands, segment.heightM);
    // Soubassement et frise peints : pas de plinthe ni de corniche blanches par-dessus.
    return bands.length ? { ...segment, bands, trim: 'none' } : segment;
  }
  const lengthM = wallLengthMeters(segment, canvas);
  const doors = glass
    ? openings
      .filter((opening) => opening.kind === 'door')
      .map((door) => ({ ...door, style: 'glass' as const, material: 'glass' as const, frameColor: GLASS_FRAME }))
    : [];
  const size = railing
    ? { heightM: Math.round((segment.heightM - 0.18) * 100) / 100, sillM: 0.08 }
    : { heightM: Math.round((segment.heightM - 0.3) * 100) / 100, sillM: 0.12 };
  return { ...segment, trim: 'none', openings: [...doors, ...glazing(lengthM, doors, size)] };
}

/** Éléments du bâtiment : seuls gardés quand on ne veut que la salle vide. */
const STRUCTURE_KINDS = new Set<RoomPlanVisionItem['kind']>([
  'door', 'entrance', 'column', 'stairs', 'balcony', 'partition', 'chandelier',
]);
/** Surfaces et passages : ils ne relient pas entre eux les meubles posés dessus. */
const FLAT_KINDS = new Set<RoomPlanVisionItem['kind']>(['zone', 'carpet', 'aisle', 'corridor', 'perimeter', 'decal']);

/** Un sol différent (gazon, carrelage, béton) fait partie du lieu, même vide. */
export function isRoomStructure(item: Pick<RoomPlanVisionItem, 'kind' | 'material'>): boolean {
  return STRUCTURE_KINDS.has(item.kind) || (item.kind === 'zone' && Boolean(item.material));
}

type PlanBox = { x: number; y: number; w: number; h: number };
const CLUSTER_GAP_M = 0.8;
const CLUSTER_MAX_SHARE = 0.6;
const pct = (value: number) => Math.round(Math.min(100, Math.max(0, value)) * 10) / 10;

/**
 * Passe des objets d’une salle à une autre taille sans rien déformer (même règle que le serveur) :
 * chacun garde ses mètres, ce qui touche un mur le touche encore, et les objets d’un même coin
 * gardent leurs écarts ; ce sont les passages entre les coins qui changent.
 */
export function refitPlanBoxes(boxes: PlanBox[], from: PlanSize, to: PlanSize, solid: (index: number) => boolean = () => true): PlanBox[] {
  const meters = boxes.map((box) => ({
    x: (box.x / 100) * from.widthM, y: (box.y / 100) * from.heightM, w: (box.w / 100) * from.widthM, h: (box.h / 100) * from.heightM,
  }));
  const parent = boxes.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : root(parent[i]));
  for (let a = 0; a < meters.length; a += 1) {
    for (let b = a + 1; b < meters.length; b += 1) {
      if (!solid(a) || !solid(b)) continue;
      const p = meters[a];
      const q = meters[b];
      const gap = Math.hypot(Math.max(0, q.x - p.x - p.w, p.x - q.x - q.w), Math.max(0, q.y - p.y - p.h, p.y - q.y - q.h));
      if (gap <= CLUSTER_GAP_M) parent[root(b)] = root(a);
    }
  }
  const clusters = new Map<number, number[]>();
  boxes.forEach((_, i) => clusters.set(root(i), [...(clusters.get(root(i)) ?? []), i]));
  const place = (start: number, size: number, room: number, nextRoom: number) => {
    const free = room - size;
    return (free > 0.01 ? Math.min(1, Math.max(0, start / free)) : 0.5) * Math.max(0, nextRoom - size);
  };
  const next = boxes.map((box) => ({ ...box }));
  for (const [axis, side, room, nextRoom] of [['x', 'w', from.widthM, to.widthM], ['y', 'h', from.heightM, to.heightM]] as const) {
    for (const members of clusters.values()) {
      const start = Math.min(...members.map((i) => meters[i][axis]));
      const extent = Math.max(...members.map((i) => meters[i][axis] + meters[i][side])) - start;
      const rigid = members.length > 1 && extent <= CLUSTER_MAX_SHARE * Math.min(room, nextRoom);
      const shift = rigid ? place(start, extent, room, nextRoom) - start : 0;
      for (const i of members) {
        const size = Math.min(meters[i][side], nextRoom);
        const at = rigid ? meters[i][axis] + shift : place(meters[i][axis], size, room, nextRoom);
        next[i][axis] = pct((at / nextRoom) * 100);
        next[i][side] = pct((size / nextRoom) * 100);
      }
    }
  }
  return next;
}

/** Corrections faites par la personne après l’import. */
export interface RoomVideoEdits {
  widthM?: number;
  lengthM?: number;
  ceilingM?: number;
  /** Numéros des objets retirés, dans l’ordre du plan lu par l’IA. */
  removedItems?: number[];
  removedCustom?: number[];
  /** Quarts de tour (sens horaire) donnés à un objet, par numéro. */
  turns?: Record<number, number>;
  customTurns?: Record<number, number>;
  /** Garder seulement la salle : murs, ouvertures, colonnes et luminaires. */
  emptyRoom?: boolean;
  /** Gradins recomptés à la main, et places de tout le lieu. */
  seating?: RoomPlanSeatingBlock[];
  capacity?: number;
}

/** Taille saisie dans un champ (« 12,5 »), bornée ; `undefined` si elle est vide ou illisible. */
export function parseMeters(raw: string, min: number, max: number): number | undefined {
  const value = Number(raw.trim().replace(',', '.'));
  if (!raw.trim() || !Number.isFinite(value) || value <= 0) return undefined;
  return Math.round(Math.min(max, Math.max(min, value)) * 100) / 100;
}

/** Applique les corrections au plan lu par l’IA : rien n’est relu, donc rien n’est débité. */
export function applyRoomVideoEdits(draft: RoomPlanVisionDraft, edits: RoomVideoEdits): RoomPlanVisionDraft {
  const from = draft.canvas;
  const to = { widthM: edits.widthM ?? from.widthM, heightM: edits.lengthM ?? from.heightM };
  const resized = Math.abs(to.widthM - from.widthM) >= 0.01 || Math.abs(to.heightM - from.heightM) >= 0.01;
  let items = draft.items;
  let customObjects = draft.customObjects ?? [];
  if (resized) {
    const sized = items.map((item, index) => ({ item, index })).filter(({ item }) => item.w != null && item.h != null);
    const boxes: PlanBox[] = [
      ...sized.map(({ item }) => (item.anchor === 'center'
        ? { x: item.x - item.w! / 2, y: item.y - item.h! / 2, w: item.w!, h: item.h! }
        : { x: item.x, y: item.y, w: item.w!, h: item.h! })),
      ...customObjects.map((obj) => ({
        x: obj.x, y: obj.y, w: obj.w ?? (obj.widthM / from.widthM) * 100, h: obj.h ?? (obj.depthM / from.heightM) * 100,
      })),
    ];
    const next = refitPlanBoxes(boxes, from, to, (i) => i >= sized.length || !FLAT_KINDS.has(sized[i].item.kind));
    const moved = [...items];
    // Le sol du lieu (gazon, carrelage) suit la salle : à sa taille en mètres, il ne la couvrirait plus.
    sized.forEach(({ item, index }, i) => {
      moved[index] = { ...item, ...(item.kind === 'zone' && isRoomStructure(item) ? boxes[i] : next[i]), anchor: 'box' };
    });
    items = moved;
    customObjects = customObjects.map((obj, i) => ({ ...obj, ...next[sized.length + i] }));
  }
  if (edits.turns) {
    const all = items;
    items = all.map((item, index) => (edits.turns![index] ? turnImportedItem(item, edits.turns![index], to, all, draft.outline) : item));
  }
  if (edits.customTurns) {
    // L’éditeur compte dans l’autre sens : un quart de tour horaire retire 90°.
    customObjects = customObjects.map((obj, index) => {
      const turns = edits.customTurns![index];
      return turns ? { ...obj, rotation: ((((obj.rotation ?? 0) - turns * 90) % 360) + 360) % 360 } : obj;
    });
  }
  const removedItems = new Set(edits.removedItems ?? []);
  const removedCustom = new Set(edits.removedCustom ?? []);
  items = items.filter((item, index) => !removedItems.has(index) && (!edits.emptyRoom || isRoomStructure(item)));
  customObjects = edits.emptyRoom ? [] : customObjects.filter((_, index) => !removedCustom.has(index));
  const ceilingM = edits.ceilingM ?? draft.room?.ceilingM;
  const touched = resized || (edits.ceilingM != null && edits.ceilingM !== draft.room?.ceilingM);
  return {
    ...draft,
    canvas: to,
    items,
    customObjects: customObjects.length ? customObjects : undefined,
    scope: edits.emptyRoom ? 'architecture' : draft.scope,
    // Une photo n’a pas de relevé de salle : on n’en crée un que si la taille a été corrigée.
    ...(draft.room || touched ? { room: {
      ...(draft.room ?? { sizeSource: 'estimated' as const, sizeConfidence: 0.3, rulers: [] }),
      widthM: to.widthM,
      lengthM: to.heightM,
      ...(ceilingM != null ? { ceilingM } : {}),
      ...(touched ? { sizeSource: 'user' as const, sizeConfidence: 1 } : {}),
    } } : {}),
    ...(edits.seating ? { seating: edits.seating } : {}),
    ...(edits.capacity != null && draft.venue ? { venue: { ...draft.venue, capacity: edits.capacity, capacitySource: 'said' as const } } : {}),
  };
}

/** Un groupe d’objets identiques dans la liste de vérification (« Canapé × 4 »). */
export interface RoomVideoFinding {
  key: string;
  name: string;
  /** Numéros des objets dans le plan (ou dans les objets hors catalogue). */
  members: number[];
  custom: boolean;
  structure: boolean;
  /** Première image où l’objet est visible. */
  frameUrl?: string;
  /** L’IA hésite sur la catégorie. */
  doubt?: string;
}

/** Nom sans son numéro ni son « ? » : « Canapé 2 » et « Canapé 3 » forment un seul groupe. */
export function findingName(label: string): string {
  return label.replace(/\s*\?$/, '').replace(/\s+\d+$/, '').trim() || label;
}

/** Ce que l’IA a vu, regroupé par type d’objet, le bâtiment d’abord. */
export function roomVideoFindings(draft: RoomPlanVisionDraft, nameOf: (item: RoomPlanVisionItem) => string): RoomVideoFinding[] {
  const groups = new Map<string, RoomVideoFinding>();
  const frame = (frames?: number[]) => frames?.map((n) => draft.frameUrls?.[n]).find(Boolean);
  draft.items.forEach((item, index) => {
    const name = findingName(item.label || nameOf(item));
    const structure = isRoomStructure(item);
    const key = `${item.kind}:${name.toLocaleLowerCase('fr')}`;
    const group = groups.get(key) ?? { key, name, members: [], custom: false, structure };
    group.members.push(index);
    group.frameUrl ??= frame(item.frames);
    if (item.certainty != null && item.certainty < 0.6) group.doubt ??= item.doubt || 'catégorie incertaine';
    groups.set(key, group);
  });
  (draft.customObjects ?? []).forEach((obj, index) => {
    const name = findingName(obj.name);
    const key = `custom:${name.toLocaleLowerCase('fr')}`;
    const group = groups.get(key) ?? { key, name, members: [], custom: true, structure: false };
    group.members.push(index);
    group.frameUrl ??= obj.frameUrl;
    groups.set(key, group);
  });
  return [...groups.values()].sort((a, b) => Number(b.structure) - Number(a.structure));
}

const metres = (value: number) => (Math.round(value * 10) / 10).toLocaleString('fr-FR');

/** D’où vient la taille de la salle, en une phrase. */
export function roomVideoSizeSource(room: RoomPlanVisionRoom | undefined): string {
  if (!room) return 'Taille estimée par l’IA : vérifiez-la.';
  if (room.sizeSource === 'user') return 'Taille que vous avez donnée.';
  if (room.sizeSource === 'said') return 'Taille dite dans la vidéo.';
  const rulers = room.rulers.filter((ruler) => ruler.axis !== 'height').slice(0, 3).map((ruler) => `${ruler.what} (${metres(ruler.meters)} m)`);
  if (room.sizeSource === 'measured' && rulers.length) return `Mesurée sur ${rulers.join(', ')}.`;
  return rulers.length ? `Estimée d’après ${rulers.join(', ')} : vérifiez-la.` : 'Taille estimée par l’IA : vérifiez-la.';
}
