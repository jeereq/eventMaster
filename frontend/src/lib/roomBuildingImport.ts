/**
 * Grand bâtiment : chaque espace est filmé à part, puis posé à côté des autres sur le même plan.
 *
 * Tout se calcule en mètres. Deux salles mitoyennes gardent chacune leur peinture : le mur en place reste,
 * celui du nouvel espace devient un parement mince contre lui, percé aux mêmes portes.
 * Module testé avec `node --test`.
 */
import type { VideoMural } from './roomVideoMurals.ts';
import type { RoomPlanVisionCustomObject } from './roomPlanCustomObjects.ts';
import { makeLayoutId, outlinePolygonPoints, refreshBlueprintMetadata, resolveBlueprintWalls } from './roomLayoutUtils.ts';
import type { RoomLayoutBlueprint, RoomWallOpening, RoomWallSegment } from './roomLayoutUtils.ts';

export type SpaceSide = 'left' | 'right' | 'back' | 'front';

export interface SpacePlacement {
  /** « back » = au-dessus sur le plan, « front » = en dessous, « story » = à l’étage. */
  where: SpaceSide | 'story';
  /** Salle à côté de laquelle poser l’espace ; par défaut la dernière ajoutée. */
  besideId?: string;
  name: string;
  /** Nom de la salle déjà en place, demandé une seule fois. */
  firstName?: string;
  /** Quarts de tour horaires de l’espace ; absent = sa porte est tournée vers la salle voisine. */
  turns?: number;
}

export interface BuildingRoom {
  id: string;
  name: string;
  /** Emprise en mètres. */
  rect: Rect;
  storyId?: string;
}

interface Rect { x: number; y: number; w: number; h: number }
type Furniture = RoomLayoutBlueprint['furniture'][number];
type Zone = Extract<Furniture, { kind: 'zone' }>;
type Edge = 'top' | 'right' | 'bottom' | 'left';
type Point = { x: number; y: number };
type Extras = { murals?: VideoMural[]; customObjects?: RoomPlanVisionCustomObject[] };

export const FIRST_ROOM_NAME = 'Salle principale';
const FIRST_STORY = { id: 'story-rdc', label: 'RDC', elevationM: 0 };
/** Épaisseur du parement posé contre un mur mitoyen. */
const LINING_M = 0.06;
/** Demi-largeur à laisser libre autour du milieu d’une porte. */
const DOOR_ROOM_M = 0.55;
/** Dalle entre deux étages. */
const SLAB_M = 0.3;
/** Deux murs à moins de cet écart sont le même mur. */
const SAME_LINE_M = 0.35;
/** En dessous, un bout de mur ou un contact ne compte pas. */
const MIN_PIECE_M = 0.2;

/** On passe dessus, dessous ou au travers : ils ne gênent pas une porte. */
const PASSABLE = new Set<string>(['door', 'entrance', 'carpet', 'aisle', 'corridor', 'perimeter', 'decal', 'chandelier', 'stringLight']);

/** Côté du nouvel espace qui touche la salle voisine. */
const FACING: Record<SpaceSide, Edge> = { right: 'left', left: 'right', front: 'top', back: 'bottom' };
const OPPOSITE: Record<Edge, Edge> = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' };
const EDGES: Edge[] = ['top', 'right', 'bottom', 'left'];

const isUpright = (edge: Edge) => edge === 'left' || edge === 'right';
const isSpaceZone = (item: Furniture): item is Zone & { space: NonNullable<Zone['space']> } => item.kind === 'zone' && Boolean(item.space);
const round = (value: number) => Math.round(value * 1000) / 1000;

function storiesOf(plan: RoomLayoutBlueprint) {
  const list = plan.metadata.stories;
  return list?.length ? list : [FIRST_STORY];
}

function activeStory(plan: RoomLayoutBlueprint): string {
  const stories = storiesOf(plan);
  return stories.find((s) => s.id === plan.metadata.activeStoryId)?.id ?? stories[0].id;
}

/** Sans étage noté, un élément est au rez-de-chaussée. */
const onStory = (plan: RoomLayoutBlueprint, storyId: string | undefined, wanted: string) => (storyId ?? storiesOf(plan)[0].id) === wanted;

// ───────────────────────── murs, en mètres ─────────────────────────

interface Line {
  /** Mur vertical sur le plan (x constant) ou horizontal. */
  upright: boolean;
  at: number;
  from: number;
  to: number;
  thick: number;
}

function wallLine(wall: RoomWallSegment, canvas: RoomLayoutBlueprint['canvas'], shift: Point = { x: 0, y: 0 }): Line | null {
  const a = { x: (wall.start.x / 100) * canvas.widthM + shift.x, y: (wall.start.y / 100) * canvas.heightM + shift.y };
  const b = { x: (wall.end.x / 100) * canvas.widthM + shift.x, y: (wall.end.y / 100) * canvas.heightM + shift.y };
  const thick = wall.thicknessM > 0 ? wall.thicknessM : 0.2;
  if (Math.abs(a.x - b.x) < 0.05 && Math.abs(a.y - b.y) >= MIN_PIECE_M) return { upright: true, at: (a.x + b.x) / 2, from: a.y, to: b.y, thick };
  if (Math.abs(a.y - b.y) < 0.05 && Math.abs(a.x - b.x) >= MIN_PIECE_M) return { upright: false, at: (a.y + b.y) / 2, from: a.x, to: b.x, thick };
  return null;
}

const lowOf = (line: Line) => Math.min(line.from, line.to);
const highOf = (line: Line) => Math.max(line.from, line.to);
const alongLine = (line: Line, t: number) => line.from + (line.to - line.from) * t;
const lineT = (line: Line, pos: number) => (pos - line.from) / (line.to - line.from);

/** Emprise d’un plan : ses murs, sinon son contour. */
function roomRect(plan: RoomLayoutBlueprint, storyId?: string): Rect {
  const { widthM: W, heightM: H } = plan.canvas;
  const walls = (plan.walls ?? []).filter((wall) => !storyId || onStory(plan, wall.storyId, storyId));
  const points = walls.length >= 3
    ? walls.flatMap((wall) => [wall.start, wall.end])
    : plan.roomOutline ? outlinePolygonPoints(plan.roomOutline) : [{ x: 0, y: 0 }, { x: 100, y: 100 }];
  const xs = points.map((p) => (p.x / 100) * W);
  const ys = points.map((p) => (p.y / 100) * H);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

const zoneRect = (zone: Zone, canvas: RoomLayoutBlueprint['canvas']): Rect => ({
  x: (zone.x / 100) * canvas.widthM, y: (zone.y / 100) * canvas.heightM, w: (zone.w / 100) * canvas.widthM, h: (zone.h / 100) * canvas.heightM,
});

/** Salles d’un bâtiment déjà assemblé, étage par étage. */
export function buildingRooms(plan: RoomLayoutBlueprint): BuildingRoom[] {
  return plan.furniture.filter(isSpaceZone).map((zone) => ({ id: zone.id, name: zone.label, rect: zoneRect(zone, plan.canvas), storyId: zone.storyId }));
}

/** Surface des salles d’un bâtiment, étages compris ; `undefined` pour une salle seule. */
export function buildingAreaM2(plan: RoomLayoutBlueprint): number | undefined {
  const rooms = buildingRooms(plan);
  return rooms.length ? rooms.reduce((sum, { rect }) => sum + rect.w * rect.h, 0) : undefined;
}

/** Y a-t-il déjà quelque chose à quoi ajouter un espace ? */
export function canJoinSpace(plan: RoomLayoutBlueprint): boolean {
  return plan.furniture.length + plan.fixtures.length > 0 || (plan.walls ?? []).some((wall) => (wall.openings ?? []).length > 0);
}

/** Usage lu dans la vidéo → nom proposé. */
const USE_NAMES: Record<string, string> = {
  bedroom: 'Chambre', living: 'Salon', kitchen: 'Cuisine', bathroom: 'Salle de bain', office: 'Bureau', restaurant: 'Restaurant', terrace: 'Terrasse',
};

/** Prochain nom libre : « Cuisine », « Chambre 2 », sinon « Salle 3 ». */
export function nextRoomName(plan: RoomLayoutBlueprint, use?: string): string {
  const taken = new Set(buildingRooms(plan).map((room) => room.name));
  const name = use && USE_NAMES[use];
  if (!name) return `Salle ${Math.max(1, taken.size) + 1}`;
  let free = name;
  for (let n = 2; taken.has(free); n += 1) free = `${name} ${n}`;
  return free;
}

/** Nom de l’étage d’une salle, quand le bâtiment en a plusieurs. */
export function storyNameOf(plan: RoomLayoutBlueprint, room: BuildingRoom): string | undefined {
  const stories = storiesOf(plan);
  return stories.length > 1 ? (stories.find((story) => story.id === room.storyId) ?? stories[0]).label : undefined;
}

// ───────────────────────── tourner un espace entier ─────────────────────────

const turnPoint = <P extends Point>(p: P): P => ({ ...p, x: 100 - p.y, y: p.x });

/** Boîte (en % du plan) après un quart de tour horaire ; `keep` : l’objet garde sa taille et tourne, sinon son emprise est échangée. */
function turnBox(box: Rect, canvas: RoomLayoutBlueprint['canvas'], keep: boolean): Rect {
  const centre = turnPoint({ x: box.x + box.w / 2, y: box.y + box.h / 2 });
  const [wM, hM] = [(box.w / 100) * canvas.widthM, (box.h / 100) * canvas.heightM];
  const w = ((keep ? wM : hM) / canvas.heightM) * 100;
  const h = ((keep ? hM : wM) / canvas.widthM) * 100;
  return { x: centre.x - w / 2, y: centre.y - h / 2, w, h };
}

/** L’éditeur compte les angles dans l’autre sens : un quart de tour horaire retire 90°. */
const turnAngle = (rotation: number | undefined) => ((((rotation ?? 0) - 90) % 360) + 360) % 360;

function turnOnce(plan: RoomLayoutBlueprint): RoomLayoutBlueprint {
  const { canvas, roomOutline: outline } = plan;
  return {
    ...plan,
    canvas: { ...canvas, widthM: canvas.heightM, heightM: canvas.widthM },
    fixtures: plan.fixtures.map((f) => ({ ...f, ...turnBox(f, canvas, true), rotation: turnAngle(f.rotation) })),
    furniture: plan.furniture.map((item): Furniture => {
      if (item.kind === 'zone') {
        const flat = !item.stand && !item.sportField && !item.rotation;
        return { ...item, ...turnBox(item, canvas, !flat), ...(flat ? {} : { rotation: turnAngle(item.rotation) }) };
      }
      const turned = { ...turnPoint(item), rotation: turnAngle(item.rotation) };
      if (turned.kind !== 'row' || turned.focusX == null || turned.focusY == null) return turned;
      const focus = turnPoint({ x: turned.focusX, y: turned.focusY });
      return { ...turned, focusX: focus.x, focusY: focus.y };
    }),
    walls: plan.walls?.map((wall) => ({ ...wall, start: turnPoint(wall.start), end: turnPoint(wall.end) })),
    roomOutline: outline && {
      ...outline,
      ...turnBox(outline, canvas, false),
      ...(outline.shape === 'rectangle' ? {} : {
        shape: 'custom' as const,
        points: outlinePolygonPoints({ ...outline, x: 0, y: 0, w: 100, h: 100 }).map(turnPoint),
      }),
    },
  };
}

function turnExtras(extras: Extras, canvas: RoomLayoutBlueprint['canvas']): Extras {
  return {
    ...extras,
    customObjects: extras.customObjects?.map((object) => ({ ...object, ...turnBox(objectBox(object, canvas), canvas, true), rotation: turnAngle(object.rotation) })),
  };
}

const objectBox = (object: RoomPlanVisionCustomObject, canvas: RoomLayoutBlueprint['canvas']): Rect => ({
  x: object.x,
  y: object.y,
  w: object.w ?? (object.widthM / canvas.widthM) * 100,
  h: object.h ?? (object.depthM / canvas.heightM) * 100,
});

// ───────────────────────── portes ─────────────────────────

/** Milieu (m, le long du côté) des portes d’une salle sur un de ses côtés. */
function doorsOn(plan: RoomLayoutBlueprint, rect: Rect, edge: Edge, storyId?: string): number[] {
  const upright = isUpright(edge);
  const at = edge === 'left' ? rect.x : edge === 'right' ? rect.x + rect.w : edge === 'top' ? rect.y : rect.y + rect.h;
  const [lo, hi] = upright ? [rect.y, rect.y + rect.h] : [rect.x, rect.x + rect.w];
  const inWalls = (plan.walls ?? []).filter((wall) => !storyId || onStory(plan, wall.storyId, storyId)).flatMap((wall) => {
    const line = wallLine(wall, plan.canvas);
    if (!line || line.upright !== upright || Math.abs(line.at - at) > SAME_LINE_M) return [];
    return (wall.openings ?? []).filter((op) => op.kind === 'door' && !op.bare).map((op) => alongLine(line, op.t));
  });
  const alone = plan.fixtures.filter((f) => (f.kind === 'door' || f.kind === 'entrance') && (!storyId || onStory(plan, f.storyId, storyId))).flatMap((f) => {
    const centre = { x: ((f.x + f.w / 2) / 100) * plan.canvas.widthM, y: ((f.y + f.h / 2) / 100) * plan.canvas.heightM };
    return Math.abs((upright ? centre.x : centre.y) - at) > 0.6 ? [] : [upright ? centre.y : centre.x];
  });
  return [...inWalls, ...alone].filter((pos) => pos > lo && pos < hi);
}

/** Portions d’un côté où une porte tomberait mal : une fenêtre, ou un meuble posé contre le mur. */
function busyOn(plan: RoomLayoutBlueprint, rect: Rect, edge: Edge, storyId: string): Array<[number, number]> {
  const upright = isUpright(edge);
  const at = edge === 'left' ? rect.x : edge === 'right' ? rect.x + rect.w : edge === 'top' ? rect.y : rect.y + rect.h;
  const windows = (plan.walls ?? []).filter((wall) => onStory(plan, wall.storyId, storyId)).flatMap((wall): Array<[number, number]> => {
    const line = wallLine(wall, plan.canvas);
    if (!line || line.upright !== upright || Math.abs(line.at - at) > SAME_LINE_M) return [];
    return (wall.openings ?? []).filter((op) => op.kind === 'window').map((op) => [alongLine(line, op.t) - op.widthM / 2, alongLine(line, op.t) + op.widthM / 2]);
  });
  const [lo, hi] = upright ? [rect.y, rect.y + rect.h] : [rect.x, rect.x + rect.w];
  const pieces = plan.fixtures.filter((f) => !PASSABLE.has(f.kind) && onStory(plan, f.storyId, storyId)).flatMap((f): Array<[number, number]> => {
    const [w, h] = [(f.w / 100) * plan.canvas.widthM, (f.h / 100) * plan.canvas.heightM];
    const aside = Math.round((f.rotation ?? 0) / 90) % 2 !== 0;
    const [sizeX, sizeY] = aside ? [h, w] : [w, h];
    const [x, y] = [(f.x / 100) * plan.canvas.widthM + w / 2, (f.y / 100) * plan.canvas.heightM + h / 2];
    const [across, along, deep, long] = upright ? [x, y, sizeX, sizeY] : [y, x, sizeY, sizeX];
    return Math.abs(across - at) - deep / 2 < 0.7 && along > lo && along < hi ? [[along - long / 2, along + long / 2]] : [];
  });
  return [...windows, ...pieces];
}

/** Quarts de tour qui amènent une porte filmée face à la salle voisine ; 0 si aucune porte n’a été vue. */
function turnsToFace(space: RoomLayoutBlueprint, facing: Edge): number {
  const rect = roomRect(space);
  for (const turns of [0, 1, 3, 2]) {
    if (doorsOn(space, rect, EDGES[(EDGES.indexOf(facing) - turns + 4) % 4]).length) return turns;
  }
  return 0;
}

// ───────────────────────── contour du bâtiment ─────────────────────────

/** Contour de salles qui se touchent ; `null` si elles sont séparées ou ne font qu’un rectangle. */
export function unionOutline(rects: Rect[]): Point[] | null {
  // Les salles sont mesurées à l’axe des murs : on va jusqu’à leur face extérieure, ce qui soude aussi les mitoyennes.
  const grown = rects.map((r) => ({ x0: r.x - 0.1, y0: r.y - 0.1, x1: r.x + r.w + 0.1, y1: r.y + r.h + 0.1 }));
  const lines = (values: number[]) => values.sort((a, b) => a - b).filter((v, i, all) => i === 0 || v - all[i - 1] > 1e-6);
  const xs = lines(grown.flatMap((r) => [r.x0, r.x1]));
  const ys = lines(grown.flatMap((r) => [r.y0, r.y1]));
  const filled = (i: number, j: number) => {
    if (i < 0 || j < 0 || i >= xs.length - 1 || j >= ys.length - 1) return false;
    const [x, y] = [(xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2];
    return grown.some((r) => x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1);
  };
  // Arêtes du bord, parcourues avec l’intérieur à droite (sens horaire à l’écran).
  const next = new Map<string, Array<[number, number]>>();
  const edge = (a: [number, number], b: [number, number]) => next.set(a.join(), [...(next.get(a.join()) ?? []), b]);
  for (let i = 0; i < xs.length - 1; i += 1) {
    for (let j = 0; j < ys.length - 1; j += 1) {
      if (!filled(i, j)) continue;
      if (!filled(i, j - 1)) edge([i, j], [i + 1, j]);
      if (!filled(i + 1, j)) edge([i + 1, j], [i + 1, j + 1]);
      if (!filled(i, j + 1)) edge([i + 1, j + 1], [i, j + 1]);
      if (!filled(i - 1, j)) edge([i, j + 1], [i, j]);
    }
  }
  const rings: Array<{ points: Point[]; area: number }> = [];
  while (next.size) {
    const start = next.keys().next().value!.split(',').map(Number) as [number, number];
    const ring: Array<[number, number]> = [];
    let at = start;
    for (let guard = 0; guard < 10_000; guard += 1) {
      const exits = next.get(at.join());
      if (!exits?.length) break;
      ring.push(at);
      const to = exits.shift()!;
      if (!exits.length) next.delete(at.join());
      at = to;
      if (at[0] === start[0] && at[1] === start[1]) break;
    }
    const corners = ring.filter((p, k) => {
      const [a, b] = [ring[(k + ring.length - 1) % ring.length], ring[(k + 1) % ring.length]];
      return !((a[0] === p[0] && p[0] === b[0]) || (a[1] === p[1] && p[1] === b[1]));
    }).map(([i, j]) => ({ x: xs[i], y: ys[j] }));
    const area = corners.reduce((sum, p, k) => { const q = corners[(k + 1) % corners.length]; return sum + p.x * q.y - q.x * p.y; }, 0) / 2;
    rings.push({ points: corners, area });
  }
  // Aire négative : une cour fermée au milieu, qui garde son sol.
  const outer = rings.filter((ring) => ring.area > 0);
  return outer.length === 1 && outer[0].points.length > 4 ? outer[0].points : null;
}

type Outline = NonNullable<RoomLayoutBlueprint['roomOutline']>;

/** Contour (en % du plan) des salles d’un même étage. */
function footprintOf(rects: Rect[], canvas: RoomLayoutBlueprint['canvas']): Outline {
  const x0 = Math.min(...rects.map((r) => r.x)) - 0.1;
  const y0 = Math.min(...rects.map((r) => r.y)) - 0.1;
  const x1 = Math.max(...rects.map((r) => r.x + r.w)) + 0.1;
  const y1 = Math.max(...rects.map((r) => r.y + r.h)) + 0.1;
  const union = unionOutline(rects);
  if (!union && x0 < 0.35 && y0 < 0.35 && x1 > canvas.widthM - 0.35 && y1 > canvas.heightM - 0.35) return { shape: 'rectangle', x: 0, y: 0, w: 100, h: 100 };
  const inPlan = (v: number, size: number) => round(Math.min(100, Math.max(0, (v / size) * 100)));
  const corners = union ?? [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  return {
    shape: 'custom', x: 0, y: 0, w: 100, h: 100,
    points: corners.map((p) => ({ x: inPlan(p.x, canvas.widthM), y: inPlan(p.y, canvas.heightM) })),
  };
}

/** Sol de l’étage affiché : celui du plan au rez-de-chaussée, celui des salles posées au-dessus. */
export function activeFootprint(plan: RoomLayoutBlueprint): RoomLayoutBlueprint['roomOutline'] {
  const story = activeStory(plan);
  if (story === storiesOf(plan)[0].id) return plan.roomOutline;
  const rooms = buildingRooms(plan).filter((room) => onStory(plan, room.storyId, story));
  return rooms.length ? footprintOf(rooms.map((room) => room.rect), plan.canvas) : plan.roomOutline;
}

/** Dalles d’un étage bâti salle par salle (m, repère du plan) ; vide si l’étage couvre tout le plan. */
export function storySlabs(plan: RoomLayoutBlueprint, storyId: string): Point[][] {
  const rects = buildingRooms(plan).filter((room) => onStory(plan, room.storyId, storyId)).map((room) => room.rect);
  if (!rects.length) return [];
  const union = unionOutline(rects);
  return union ? [union] : rects.map((r) => [
    { x: r.x - 0.1, y: r.y - 0.1 }, { x: r.x + r.w + 0.1, y: r.y - 0.1 }, { x: r.x + r.w + 0.1, y: r.y + r.h + 0.1 }, { x: r.x - 0.1, y: r.y + r.h + 0.1 },
  ]);
}

// ───────────────────────── assemblage ─────────────────────────

/** Place libre le long de la salle voisine : porte face à porte, sinon à la suite des salles déjà posées, sinon façades alignées. */
function slideAlong(anchor: Rect, size: { w: number; h: number }, upright: boolean, across: number, doors: { anchor: number[]; space: number[]; busy: Array<[number, number]> }, others: Rect[]): number {
  const [a0, a1] = upright ? [anchor.y, anchor.y + anchor.h] : [anchor.x, anchor.x + anchor.w];
  const length = upright ? size.h : size.w;
  const deep = upright ? size.w : size.h;
  const spans = others.map((o) => (upright
    ? { lo: o.y, hi: o.y + o.h, c0: o.x, c1: o.x + o.w }
    : { lo: o.x, hi: o.x + o.w, c0: o.y, c1: o.y + o.h }))
    .filter((o) => o.c0 < across + deep - 0.15 && o.c1 > across + 0.15);
  const free = (p: number) => spans.every((o) => p >= o.hi - 0.15 || p + length <= o.lo + 0.15);
  const touches = (p: number) => Math.min(a1, p + length) - Math.max(a0, p) >= Math.min(0.9, length / 2);
  const facing = doors.anchor.flatMap((a) => doors.space.map((s) => a - s)).find((p) => free(p) && touches(p));
  if (facing != null) return facing;
  // Porte vue d’un seul côté : elle s’ouvre là où le mur de la salle voisine est libre.
  const clear = (p: number) => doors.space.every((s) => p + s < a0 || p + s > a1 || doors.busy.every(([lo, hi]) => p + s + DOOR_ROOM_M <= lo || p + s - DOOR_ROOM_M >= hi));
  const wanted = [
    ...spans.map((o) => o.hi + LINING_M),
    ...spans.map((o) => o.lo - length - LINING_M),
    a0,
    a1 - length,
  ];
  const steps = Array.from({ length: Math.max(0, Math.floor((a1 - a0 - length) / 0.25)) }, (_, i) => a0 + (i + 1) * 0.25);
  return [...wanted, ...steps].find((p) => free(p) && touches(p) && clear(p)) ?? wanted.find((p) => free(p) && touches(p)) ?? wanted.find(free) ?? Math.max(a0, ...spans.map((o) => o.hi + LINING_M));
}

interface Piece { id: string; line: Line; low: number; high: number }

/** Pose les murs du nouvel espace contre ceux du bâtiment. */
function joinWalls(built: RoomWallSegment[], added: RoomWallSegment[], canvas: RoomLayoutBlueprint['canvas'], room: Rect) {
  const W = canvas.widthM;
  const H = canvas.heightM;
  const kept = built.map((wall) => ({ ...wall, openings: [...(wall.openings ?? [])] }));
  const lines = kept.map((wall) => wallLine(wall, canvas));
  const centre = { x: room.x + room.w / 2, y: room.y + room.h / 2 };
  const out: RoomWallSegment[] = [];
  const pieces = new Map<string, Piece[]>();
  let shared = false;
  let passage = false;
  for (const wall of added) {
    const line = wallLine(wall, canvas);
    const touching = line ? kept.map((_, i) => ({ wall: kept[i], line: lines[i] }))
      .filter((c): c is { wall: typeof kept[number]; line: Line } => (
        c.line != null && c.line.upright === line.upright && Math.abs(c.line.at - line.at) <= SAME_LINE_M
        && c.line.thick > LINING_M + 0.01 && c.wall.heightM >= 1.6 && wall.heightM >= 1.6
        && Math.min(highOf(c.line), highOf(line)) - Math.max(lowOf(c.line), lowOf(line)) >= MIN_PIECE_M
      ))
      .sort((a, b) => Math.abs(a.line.at - line.at) - Math.abs(b.line.at - line.at)) : [];
    if (!line || !touching.length) {
      out.push(wall);
      continue;
    }
    const own = (wall.openings ?? []).map((op) => ({ op, pos: alongLine(line, op.t) }));
    const cut = (low: number, high: number, at: number, thick: number, openings: Array<{ op: RoomWallOpening; pos: number }>) => {
      const id = pieces.has(wall.id) ? makeLayoutId('wall') : wall.id;
      const forward = line.to > line.from;
      const next: Line = { upright: line.upright, at, thick, from: forward ? low : high, to: forward ? high : low };
      const point = (pos: number) => (line.upright ? { x: (at / W) * 100, y: (pos / H) * 100 } : { x: (pos / W) * 100, y: (at / H) * 100 });
      pieces.set(wall.id, [...(pieces.get(wall.id) ?? []), { id, line: next, low, high }]);
      const art = (wall.art ?? []).flatMap((a) => {
        const pos = alongLine(line, a.t);
        return pos >= low && pos <= high ? [{ ...a, t: lineT(next, pos) }] : [];
      });
      out.push({
        ...wall,
        id,
        start: point(next.from),
        end: point(next.to),
        thicknessM: thick,
        openings: openings.map(({ op, pos }) => ({ ...op, id: makeLayoutId('opening'), t: lineT(next, pos) })),
        art: art.length ? art : undefined,
      });
    };
    let bare: Array<[number, number]> = [[lowOf(line), highOf(line)]];
    for (const c of touching) {
      bare = bare.flatMap(([lo, hi]) => {
        const [from, to] = [Math.max(lo, lowOf(c.line)), Math.min(hi, highOf(c.line))];
        if (to - from < MIN_PIECE_M) return [[lo, hi] as [number, number]];
        shared = true;
        const inside = (pos: number) => pos > from && pos < to;
        const through = c.wall.openings.map((op) => ({ op, pos: alongLine(c.line, op.t) })).filter(({ op, pos }) => inside(pos) && !op.bare);
        for (const { op, pos } of own.filter((o) => inside(o.pos))) {
          // La même porte filmée des deux côtés n’est posée qu’une fois ; une porte passe avant une fenêtre, sinon la salle serait sans accès.
          const over = through.filter((seen) => Math.abs(seen.pos - pos) < (seen.op.widthM + op.widthM) / 2);
          if (over.length && (op.kind !== 'door' || over.some((seen) => seen.op.kind === 'door'))) continue;
          for (const seen of over) {
            c.wall.openings.splice(c.wall.openings.indexOf(seen.op), 1);
            through.splice(through.indexOf(seen), 1);
          }
          c.wall.openings.push({ ...op, id: makeLayoutId('opening'), t: lineT(c.line, pos) });
          through.push({ op, pos });
        }
        passage ||= through.some(({ op }) => op.kind === 'door');
        const side = Math.sign((line.upright ? centre.x : centre.y) - c.line.at) || 1;
        cut(from, to, c.line.at + side * (c.line.thick + LINING_M) / 2, LINING_M, through.map(({ op, pos }) => ({ op: { ...op, bare: true }, pos })));
        return ([[lo, from], [to, hi]] as Array<[number, number]>).filter(([a, b]) => b - a > 1e-6);
      });
    }
    for (const [lo, hi] of bare) {
      if (hi - lo >= MIN_PIECE_M) cut(lo, hi, line.at, line.thick, own.filter(({ pos }) => pos > lo && pos < hi));
    }
  }
  return { walls: [...kept, ...out], pieces, shared, passage };
}

/** Face côté salle, notée une fois pour toutes : le centre du plan n’est plus celui de la salle. */
function noteInnerSide(wall: RoomWallSegment, canvas: RoomLayoutBlueprint['canvas'], room: Rect): RoomWallSegment {
  if (wall.inner) return wall;
  const a = { x: (wall.start.x / 100) * canvas.widthM, y: (wall.start.y / 100) * canvas.heightM };
  const b = { x: (wall.end.x / 100) * canvas.widthM, y: (wall.end.y / 100) * canvas.heightM };
  const toRoom = { x: room.x + room.w / 2 - (a.x + b.x) / 2, y: room.y + room.h / 2 - (a.y + b.y) / 2 };
  return { ...wall, inner: -(b.y - a.y) * toRoom.x + (b.x - a.x) * toRoom.y >= 0 ? 1 : -1 };
}

/** Passe des éléments d’un plan à un autre plus grand, sans les étirer. */
function carry(plan: RoomLayoutBlueprint, to: RoomLayoutBlueprint['canvas'], shift: Point) {
  const { widthM: W, heightM: H } = plan.canvas;
  const x = (v: number) => (((v / 100) * W + shift.x) / to.widthM) * 100;
  const y = (v: number) => (((v / 100) * H + shift.y) / to.heightM) * 100;
  const w = (v: number) => (v * W) / to.widthM;
  const h = (v: number) => (v * H) / to.heightM;
  const box = <B extends Rect>(b: B): B => ({ ...b, x: x(b.x), y: y(b.y), w: w(b.w), h: h(b.h) });
  return {
    box,
    fixtures: plan.fixtures.map(box),
    furniture: plan.furniture.map((item): Furniture => {
      if (item.kind === 'zone') return box(item);
      if (item.kind === 'row' && item.focusX != null && item.focusY != null) {
        return { ...item, x: x(item.x), y: y(item.y), focusX: x(item.focusX), focusY: y(item.focusY) };
      }
      return { ...item, x: x(item.x), y: y(item.y) };
    }),
    walls: (plan.walls ?? []).map((wall) => ({
      ...wall, start: { x: x(wall.start.x), y: y(wall.start.y) }, end: { x: x(wall.end.x), y: y(wall.end.y) },
    })),
  };
}

const ceilingOf = (walls: RoomWallSegment[]) => (walls.length ? Math.max(...walls.map((wall) => wall.heightM)) : undefined);

function spaceZone(name: string, rect: Rect, canvas: RoomLayoutBlueprint['canvas'], storyId: string, space: NonNullable<Zone['space']>): Zone {
  return {
    id: makeLayoutId('zone'),
    kind: 'zone',
    label: name,
    zoneKind: 'custom',
    space,
    x: (rect.x / canvas.widthM) * 100,
    y: (rect.y / canvas.heightM) * 100,
    w: (rect.w / canvas.widthM) * 100,
    h: (rect.h / canvas.heightM) * 100,
    storyId,
  };
}

/** Un plan sans liste de murs en montre quand même, déduits de son contour : on les pose pour de bon, sinon ils disparaîtraient. */
function withDrawnWalls(plan: RoomLayoutBlueprint): RoomLayoutBlueprint {
  return plan.walls?.length || plan.metadata.showWalls === false ? plan : { ...plan, walls: resolveBlueprintWalls(plan) };
}

/**
 * Ajoute un espace importé (`added`, lu comme une salle seule) au bâtiment `base`.
 * Rend aussi les fresques et les objets hors catalogue à leur nouvelle place.
 */
export function joinImportedSpace(plan: RoomLayoutBlueprint, added: RoomLayoutBlueprint, placement: SpacePlacement, extras: Extras = {}): {
  blueprint: RoomLayoutBlueprint;
  /** Zone au sol du nouvel espace. */
  roomId: string;
  turns: number;
  warnings: string[];
  murals: VideoMural[];
  customObjects: RoomPlanVisionCustomObject[];
} {
  const base = withDrawnWalls(plan);
  const warnings: string[] = [];
  const upstairs = placement.where === 'story';
  const facing = placement.where === 'story' ? null : FACING[placement.where];
  const turns = placement.turns != null ? ((Math.round(placement.turns) % 4) + 4) % 4 : facing ? turnsToFace(added, facing) : 0;
  let space = withDrawnWalls(added);
  let moved = extras;
  for (let i = 0; i < turns; i += 1) {
    moved = turnExtras(moved, space.canvas);
    space = turnOnce(space);
  }
  const room = roomRect(space);
  const stories = storiesOf(base);
  const existing = buildingRooms(base);
  const ground = existing.find((r) => r.id === placement.besideId)?.storyId ?? activeStory(base);
  const first = existing.length === 0;
  const rooms: BuildingRoom[] = first ? [{ id: '', name: placement.firstName?.trim() || FIRST_ROOM_NAME, rect: roomRect(base, ground), storyId: ground }] : existing;
  const nearby = rooms.filter((r) => onStory(base, r.storyId, ground));
  const anchor = rooms.find((r) => r.id === placement.besideId) ?? nearby[nearby.length - 1] ?? rooms[rooms.length - 1];

  // Où poser le coin de la salle, dans le repère (m) du plan de départ.
  let corner: Point;
  /** Étage déjà construit au-dessus de la salle choisie. */
  const above = upstairs ? stories[stories.findIndex((s) => s.id === ground) + 1] : undefined;
  if (facing) {
    const upright = isUpright(facing);
    const thickAt = (plan: RoomLayoutBlueprint, rect: Rect, edge: Edge) => {
      const at = edge === 'left' ? rect.x : edge === 'right' ? rect.x + rect.w : edge === 'top' ? rect.y : rect.y + rect.h;
      return Math.max(0, ...(plan.walls ?? []).map((wall) => {
        const line = wallLine(wall, plan.canvas);
        return line && line.upright === isUpright(edge) && Math.abs(line.at - at) < SAME_LINE_M && line.thick > LINING_M + 0.01 ? line.thick : 0;
      }));
    };
    const [theirs, mine] = [thickAt(base, anchor.rect, OPPOSITE[facing]), thickAt(space, room, facing)];
    // La face intérieure du nouvel espace vient sur son parement : ses meubles restent à leur distance du mur.
    const gap = theirs && mine ? theirs / 2 + LINING_M - mine / 2 : 0;
    const across = facing === 'left' ? anchor.rect.x + anchor.rect.w + gap
      : facing === 'right' ? anchor.rect.x - gap - room.w
        : facing === 'top' ? anchor.rect.y + anchor.rect.h + gap : anchor.rect.y - gap - room.h;
    const along = slideAlong(anchor.rect, room, upright, across, {
      anchor: doorsOn(base, anchor.rect, OPPOSITE[facing], ground),
      space: doorsOn(space, room, facing).map((pos) => pos - (upright ? room.y : room.x)),
      busy: busyOn(base, anchor.rect, OPPOSITE[facing], ground),
    }, rooms.filter((r) => r !== anchor && onStory(base, r.storyId, ground)).map((r) => r.rect));
    corner = upright ? { x: across, y: along } : { x: along, y: across };
  } else {
    // À l’étage : au-dessus de l’escalier s’il a été filmé des deux côtés, sinon à l’aplomb de la salle.
    const stairs = (plan: RoomLayoutBlueprint) => plan.fixtures.filter((f) => f.kind === 'stairs').map((f) => ({
      x: ((f.x + f.w / 2) / 100) * plan.canvas.widthM, y: ((f.y + f.h / 2) / 100) * plan.canvas.heightM,
    }))[0];
    const [from, to] = [stairs(base), stairs(space)];
    corner = from && to && !above ? { x: from.x - to.x + room.x, y: from.y - to.y + room.y } : { x: anchor.rect.x, y: anchor.rect.y };
    if (above) {
      // Une autre salle est déjà là-haut : la nouvelle se range contre elle.
      const there = existing.filter((r) => r.storyId === above.id).map((r) => r.rect);
      const step = LINING_M;
      const spots = [corner, ...there.flatMap((r) => [
        { x: r.x + r.w + step, y: r.y }, { x: r.x - room.w - step, y: r.y }, { x: r.x, y: r.y + r.h + step }, { x: r.x, y: r.y - room.h - step },
      ])];
      corner = spots.find((p) => there.every((r) => (
        p.x >= r.x + r.w - 0.15 || p.x + room.w <= r.x + 0.15 || p.y >= r.y + r.h - 0.15 || p.y + room.h <= r.y + 0.15
      ))) ?? { x: Math.max(...there.map((r) => r.x + r.w)) + step, y: anchor.rect.y };
    }
    if (!base.fixtures.some((f) => f.kind === 'stairs')) warnings.push(`Aucun escalier filmé pour monter à « ${placement.name} » : ajoutez-en un depuis le menu Bâtiment.`);
  }

  // Le plan s’agrandit jusqu’à contenir les deux.
  const min = { x: Math.min(0, corner.x), y: Math.min(0, corner.y) };
  const canvas = {
    ...base.canvas,
    widthM: round(Math.max(base.canvas.widthM, corner.x + room.w) - min.x),
    heightM: round(Math.max(base.canvas.heightM, corner.y + room.h) - min.y),
  };
  const old = carry(base, canvas, { x: -min.x, y: -min.y });
  const shift = { x: corner.x - room.x - min.x, y: corner.y - room.y - min.y };
  const fresh = carry(space, canvas, shift);
  const at = (rect: Rect): Rect => ({ ...rect, x: rect.x - min.x, y: rect.y - min.y });
  const here: Rect = { x: room.x + shift.x, y: room.y + shift.y, w: room.w, h: room.h };

  // Étages.
  let storyId = ground;
  let nextStories = base.metadata.stories;
  if (above) storyId = above.id;
  else if (upstairs) {
    const top = stories[stories.length - 1];
    const topWalls = (base.walls ?? []).filter((wall) => onStory(base, wall.storyId, top.id));
    storyId = makeLayoutId('story');
    nextStories = [...stories, {
      id: storyId,
      label: stories.length === 1 ? '1er étage' : `${stories.length}ᵉ étage`,
      elevationM: Math.round((top.elevationM + (ceilingOf(topWalls) ?? 3) + SLAB_M) * 100) / 100,
    }];
  }

  const oldWalls = old.walls.map((wall) => noteInnerSide(wall, canvas, at(nearestRoom(wall, old.walls, base, rooms).rect)));
  const freshWalls = fresh.walls.map((wall) => ({
    ...noteInnerSide(wall, canvas, here), storyId, color: wall.color ?? space.metadata.wallPaintColor,
  }));
  const level = oldWalls.filter((wall) => onStory(base, wall.storyId, storyId));
  const joined = upstairs && !above
    ? { walls: [...oldWalls, ...freshWalls], pieces: new Map<string, Piece[]>(), shared: false, passage: true }
    : joinWalls(level, freshWalls, canvas, here);
  const walls = upstairs && !above ? joined.walls : [...oldWalls.filter((wall) => !level.includes(wall)), ...joined.walls];
  if (!upstairs && joined.shared && !joined.passage) {
    warnings.push(`Aucune porte filmée entre « ${anchor.name} » et « ${placement.name} » : ajoutez-en une dans le mur mitoyen.`);
  }

  // Chaque salle garde son sol et son plafond.
  const sameFloor = !upstairs && (space.metadata.floorType ?? base.metadata.floorType) === base.metadata.floorType
    && (space.metadata.floorColor ?? '') === (base.metadata.floorColor ?? '');
  const zone = spaceZone(placement.name, here, canvas, storyId, {
    ...(sameFloor ? {} : { floorType: space.metadata.floorType, floorColor: space.metadata.floorColor }),
    ceilingM: ceilingOf(space.walls ?? []),
    ...(space.metadata.openSky ? { openSky: true } : {}),
  });
  const firstZone = first ? [spaceZone(anchor.name, at(anchor.rect), canvas, ground, {
    ceilingM: ceilingOf(base.walls ?? []),
    ...(base.metadata.openSky ? { openSky: true } : {}),
  })] : [];
  const planImage = base.metadata.floorImageUrl && base.metadata.floorImageFit !== 'tile';
  if (planImage) warnings.push('L’image de plan posée au sol a été retirée : elle ne couvre plus tout le bâtiment.');

  // Le contour du plan est celui du rez-de-chaussée ; une salle à l’étage a sa propre dalle.
  const groundRects = [...rooms, { rect: here, storyId, name: '', id: '' }].flatMap((r) => (
    onStory(base, r.storyId, stories[0].id) ? [r.rect === here ? here : at(r.rect)] : []
  ));
  if (upstairs && base.metadata.showRoof) warnings.push('Le toit a été masqué : il ne suit pas encore un bâtiment à étages.');
  const look = { fill: base.roomOutline?.fill, stroke: base.roomOutline?.stroke, strokeWidth: base.roomOutline?.strokeWidth };

  // Le sol de chaque salle passe sous ses tapis et ses zones.
  const blueprint = refreshBlueprintMetadata({
    ...base,
    canvas,
    furniture: [...firstZone, ...old.furniture.filter(isSpaceZone), zone, ...old.furniture.filter((item) => !isSpaceZone(item)), ...fresh.furniture.map((item) => ({ ...item, storyId }))],
    fixtures: [...old.fixtures, ...fresh.fixtures.map((item) => ({ ...item, storyId }))],
    walls,
    roomOutline: groundRects.length ? { ...look, ...footprintOf(groundRects, canvas) } : base.roomOutline,
    metadata: {
      ...base.metadata,
      ...(planImage ? { floorImageUrl: undefined, floorImageFit: undefined } : {}),
      showWalls: walls.length ? true : base.metadata.showWalls,
      openSky: base.metadata.openSky && space.metadata.openSky ? true : undefined,
      // L’étage de la nouvelle salle devient l’étage affiché.
      ...(nextStories?.length ? { stories: nextStories, activeStoryId: storyId } : {}),
      ...(upstairs ? { stackView: true, showRoof: false } : {}),
    },
  });

  const mural = (item: VideoMural): VideoMural => {
    const cuts = joined.pieces.get(item.wallId);
    const source = space.walls?.find((wall) => wall.id === item.wallId);
    const line = source && wallLine(source, space.canvas, shift);
    if (!cuts || !line) return item;
    const pos = alongLine(line, item.art.t);
    const piece = cuts.find((c) => pos >= c.low && pos <= c.high) ?? cuts[0];
    return { ...item, wallId: piece.id, art: { ...item.art, t: Math.min(1, Math.max(0, lineT(piece.line, pos))) } };
  };
  return {
    blueprint,
    roomId: zone.id,
    turns,
    warnings,
    murals: (moved.murals ?? []).map(mural),
    customObjects: (moved.customObjects ?? []).map((object) => ({ ...object, ...fresh.box(objectBox(object, space.canvas)) })),
  };
}

/** Salle à laquelle appartient un mur : celle dont un côté est le plus près de son milieu. */
function nearestRoom(wall: RoomWallSegment, moved: RoomWallSegment[], base: RoomLayoutBlueprint, rooms: BuildingRoom[]): BuildingRoom {
  const source = base.walls![moved.indexOf(wall)];
  const mid = {
    x: ((source.start.x + source.end.x) / 200) * base.canvas.widthM,
    y: ((source.start.y + source.end.y) / 200) * base.canvas.heightM,
  };
  const gap = ({ rect: r }: BuildingRoom) => Math.hypot(
    Math.max(r.x - mid.x, 0, mid.x - r.x - r.w), Math.max(r.y - mid.y, 0, mid.y - r.y - r.h),
  );
  return [...rooms].sort((a, b) => gap(a) - gap(b))[0];
}
