/**
 * Sens des meubles importés d’une photo ou d’une vidéo.
 *
 * L’IA donne l’emprise telle qu’elle est dessinée sur le plan, et depuis peu le côté vers lequel l’objet
 * regarde (`faces`). Un angle en degrés ne suffisait pas : 90° dans le sens horaire ou l’inverse, l’objet
 * se retrouvait dos à la salle une fois sur deux.
 *
 * Convention de l’éditeur : à 0°, l’avant regarde le bas du plan ; à 90°, la droite.
 */
import { orientHomeFurniture } from './roomHomeFurniture.ts';
import type { RoomPlanVisionItem, RoomPlanVisionItemKind } from './roomPlanAi.ts';
import type { RoomLayoutBlueprint, RoomWallSegment } from './roomLayoutUtils.ts';

export type PlanSide = 'top' | 'right' | 'bottom' | 'left';
type Canvas = RoomLayoutBlueprint['canvas'];
type PctBox = { x: number; y: number; w: number; h: number };
type Oriented = PctBox & { rotation: number | undefined };

const SIDE_DEG: Record<PlanSide, number> = { bottom: 0, right: 90, top: 180, left: 270 };
const FULL_PLAN: PctBox = { x: 0, y: 0, w: 100, h: 100 };

export function asPlanSide(value: unknown): PlanSide | undefined {
  return typeof value === 'string' && value in SIDE_DEG ? value as PlanSide : undefined;
}

export function quarterTurn(rotation: number | undefined): number | null {
  if (rotation == null || !Number.isFinite(rotation)) return null;
  const snapped = Math.round(rotation / 90) * 90;
  if (Math.abs(rotation - snapped) > 5) return null;
  return ((snapped % 360) + 360) % 360;
}

/** Éléments larges : le long côté est la façade (comptoir, scène, écran, arche…). */
const WIDE_KINDS = new Set<RoomPlanVisionItemKind>([
  'door', 'entrance', 'bar', 'buffet', 'stage', 'podium', 'screen', 'djBooth', 'loungeSofa',
  'orderCounter', 'pickupCounter', 'kitchenLine', 'displayCase', 'condimentStation', 'stylingStation', 'pizzaOven',
  'arch', 'partition',
]);
/** Éléments longs : on les prend par leur petit côté (voiture, volée d’escalier). */
const DEEP_KINDS = new Set<RoomPlanVisionItemKind>(['car', 'stairs']);
/** Éléments dont seules les places autour disent le sens : dos au mur s’il y en a un. */
const FREE_KINDS = new Set<RoomPlanVisionItemKind>(['instrument', 'washBasin']);
/** Au-delà, l’objet n’est adossé à rien. */
const BACKED_M = 0.8;
/** Un avant plus près que ça d’un mur ne regarde personne : le sens lu est faux. */
const BLOCKED_M = 0.3;

/** Distance (m) entre chaque côté de l’emprise et le bord de la salle. */
function sideGaps(box: PctBox, canvas: Canvas, room: PctBox): Record<PlanSide, number> {
  return {
    top: ((box.y - room.y) / 100) * canvas.heightM,
    bottom: ((room.y + room.h - box.y - box.h) / 100) * canvas.heightM,
    left: ((box.x - room.x) / 100) * canvas.widthM,
    right: ((room.x + room.w - box.x - box.w) / 100) * canvas.widthM,
  };
}

const OPPOSITE: Record<PlanSide, PlanSide> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };

/** Le côté lu est gardé, sauf s’il fait regarder l’objet droit dans le mur qui le touche. */
export function trustedSide(faces: PlanSide | undefined, box: PctBox, canvas: Canvas, room: PctBox = FULL_PLAN): PlanSide | undefined {
  if (!faces) return undefined;
  const gaps = sideGaps(box, canvas, room);
  return gaps[faces] < BLOCKED_M && gaps[OPPOSITE[faces]] > gaps[faces] + BLOCKED_M ? undefined : faces;
}

/** Taille locale de l’emprise dessinée, une fois l’objet tourné. */
function turned(box: PctBox, rotation: number, canvas: Canvas): Oriented {
  if (rotation % 180 === 0) return { ...box, rotation: rotation || undefined };
  const w = Math.min(100, ((box.h / 100) * canvas.heightM / canvas.widthM) * 100);
  const h = Math.min(100, ((box.w / 100) * canvas.widthM / canvas.heightM) * 100);
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h, rotation };
}

/**
 * Meuble importé, tourné vers l’intérieur de la salle : l’emprise est droite sur le plan, il reste à trouver
 * son avant. Les rotations obliques de l’IA sont conservées telles quelles.
 */
export function orientImportedBox(
  kind: RoomPlanVisionItemKind,
  box: PctBox & { cx: number; cy: number },
  rotation: number | undefined,
  canvas: Canvas,
  center: { x: number; y: number } = { x: 50, y: 50 },
  faces?: PlanSide,
  room: PctBox = FULL_PLAN,
): Oriented {
  const plain: PctBox = { x: box.x, y: box.y, w: box.w, h: box.h };
  const turn = quarterTurn(rotation);
  const wide = WIDE_KINDS.has(kind);
  const deep = DEEP_KINDS.has(kind);
  const free = FREE_KINDS.has(kind);
  if ((!wide && !deep && !free) || (turn == null && rotation != null)) return { ...plain, rotation };

  const wM = (box.w / 100) * canvas.widthM;
  const hM = (box.h / 100) * canvas.heightM;
  // Une rotation de 90/270 avec une boîte déjà dans le sens local = dimensions locales : on respecte l’IA.
  const local = (turn === 90 || turn === 270) && (wide ? hM <= wM * 1.2 : deep && wM <= hM * 1.2);
  // On monte un escalier vers le mur ; tout le reste lui tourne le dos.
  const seen = kind === 'stairs' ? faces : trustedSide(faces, plain, canvas, room);
  if (local && !seen) return { ...plain, rotation: turn };

  // Côtés possibles : la façade d’un comptoir est son long côté, l’avant d’une voiture son petit côté.
  const upright = wide ? hM <= wM * 1.2 : hM > wM * 1.2;
  const sideways = wide ? !upright : wM > hM * 1.2;
  const sides: PlanSide[] = free || (deep && !upright && !sideways)
    ? ['bottom', 'top', 'right', 'left']
    : upright ? ['bottom', 'top'] : ['right', 'left'];
  const pick = (side: PlanSide) => turned(plain, SIDE_DEG[side], canvas);
  if (seen && sides.includes(seen)) return pick(seen);

  // Canapé ou fauteuil d’un coin salon : l’orientation donnée (face à la table basse) fait foi.
  const given = turn == null ? undefined : sides.find((side) => SIDE_DEG[side] === turn);
  if (kind === 'loungeSofa' && given) return pick(given);
  if (wide) {
    if (upright) return pick(box.cy > center.y + 5 ? 'top' : 'bottom');
    return pick(box.cx < center.x ? 'right' : 'left');
  }
  const gaps = sideGaps(plain, canvas, room);
  if (kind === 'stairs') {
    // Un escalier monte vers le mur du fond, pas vers le milieu de la salle.
    return pick([...sides].sort((a, b) => gaps[a] - gaps[b])[0]);
  }
  if (free) {
    const back = (Object.keys(gaps) as PlanSide[]).sort((a, b) => gaps[a] - gaps[b])[0];
    if (gaps[back] <= BACKED_M) return pick(OPPOSITE[back]);
  }
  return pick(given ?? sides[0]);
}

/** Objet que la personne a tourné elle-même : son choix est appliqué tel quel, même face au mur. */
export function turnedByHand(item: Pick<RoomPlanVisionItem, 'faces' | 'turned'>, box: PctBox, canvas: Canvas): Oriented | null {
  if (!item.turned || !item.faces) return null;
  return turned({ x: box.x, y: box.y, w: box.w, h: box.h }, SIDE_DEG[item.faces], canvas);
}

/** Écart (m) entre deux emprises centrées. */
function centredGap(a: PctBox, b: PctBox, canvas: Canvas): number {
  const dx = (Math.max(0, Math.abs(a.x + a.w / 2 - b.x - b.w / 2) - (a.w + b.w) / 2) / 100) * canvas.widthM;
  const dy = (Math.max(0, Math.abs(a.y + a.h / 2 - b.y - b.h / 2) - (a.h + b.h) / 2) / 100) * canvas.heightM;
  return Math.hypot(dx, dy);
}

/** Chaise isolée : tournée comme elle a été vue, sinon vers sa table, sinon dos au mur qu’elle touche. */
export function chairRotation(
  box: PctBox,
  item: Pick<RoomPlanVisionItem, 'rotation' | 'faces' | 'turned'>,
  tables: PctBox[],
  canvas: Canvas,
  room: PctBox = FULL_PLAN,
): number | undefined {
  const seen = item.turned ? item.faces : trustedSide(item.faces, box, canvas, room);
  if (seen) return SIDE_DEG[seen];
  if (item.rotation != null) return item.rotation;
  const table = tables
    .map((t) => ({ t, gap: centredGap(box, t, canvas) }))
    .filter(({ gap }) => gap <= 1)
    .sort((a, b) => a.gap - b.gap)[0]?.t;
  if (table) {
    const dx = ((table.x + table.w / 2 - box.x - box.w / 2) / 100) * canvas.widthM;
    const dy = ((table.y + table.h / 2 - box.y - box.h / 2) / 100) * canvas.heightM;
    if (Math.hypot(dx, dy) > 0.05) return (Math.round((Math.atan2(dx, dy) * 180) / Math.PI) + 360) % 360;
  }
  const gaps = sideGaps(box, canvas, room);
  const back = (Object.keys(gaps) as PlanSide[]).sort((a, b) => gaps[a] - gaps[b])[0];
  return gaps[back] <= BACKED_M ? SIDE_DEG[OPPOSITE[back]] : undefined;
}

const PLAIN_TURN_KINDS = new Set<RoomPlanVisionItemKind>(['table', 'row', 'coffeeTable']);
const CLOCKWISE: PlanSide[] = ['top', 'right', 'bottom', 'left'];

/** Un quart de tour change-t-il quelque chose à cet objet ? */
export function canTurnImported(item: Pick<RoomPlanVisionItem, 'kind' | 'shape' | 'w' | 'h'>): boolean {
  if (item.w == null || item.h == null || item.kind === 'door' || item.kind === 'entrance') return false;
  if (PLAIN_TURN_KINDS.has(item.kind)) return item.shape !== 'round' && item.shape !== 'cocktail' && item.shape !== 'highTop';
  return item.kind === 'homeFurniture' || item.kind === 'chair'
    || WIDE_KINDS.has(item.kind) || DEEP_KINDS.has(item.kind) || FREE_KINDS.has(item.kind);
}

/** Côté regardé par un objet du plan lu, tel que l’éditeur va le poser. */
export function importedSide(
  item: RoomPlanVisionItem,
  canvas: Canvas,
  others: RoomPlanVisionItem[] = [],
  room: PctBox = FULL_PLAN,
): PlanSide | undefined {
  if (item.turned && item.faces) return item.faces;
  const box = plainBox(item);
  if (!box || PLAIN_TURN_KINDS.has(item.kind)) return undefined;
  const rotation = item.kind === 'chair'
    ? chairRotation(box, item, others.filter((o) => o.kind === 'table' || o.kind === 'coffeeTable').flatMap((o) => plainBox(o) ?? []), canvas, room)
    : item.kind === 'homeFurniture' && item.homeStyle
      ? orientHomeFurniture(item.homeStyle as Parameters<typeof orientHomeFurniture>[0], box, canvas, item.rotation, item.faces).rotation
      : orientImportedBox(
        item.kind, { ...box, cx: box.x + box.w / 2, cy: box.y + box.h / 2 }, item.rotation, canvas,
        { x: room.x + room.w / 2, y: room.y + room.h / 2 }, item.faces, room,
      ).rotation;
  const turn = quarterTurn(rotation ?? 0);
  return CLOCKWISE.find((side) => SIDE_DEG[side] === turn);
}

function plainBox(item: Pick<RoomPlanVisionItem, 'x' | 'y' | 'w' | 'h' | 'anchor'>): PctBox | null {
  if (item.w == null || item.h == null) return null;
  return item.anchor === 'center'
    ? { x: item.x - item.w / 2, y: item.y - item.h / 2, w: item.w, h: item.h }
    : { x: item.x, y: item.y, w: item.w, h: item.h };
}

/** Tourne un objet du plan lu, dans le sens horaire tel qu’on voit le plan, autour de son milieu. */
export function turnImportedItem(
  item: RoomPlanVisionItem,
  quarters: number,
  canvas: Canvas,
  others: RoomPlanVisionItem[] = [],
  room: PctBox = FULL_PLAN,
): RoomPlanVisionItem {
  const steps = ((Math.round(quarters) % 4) + 4) % 4;
  const box = plainBox(item);
  if (!steps || !box || !canTurnImported(item)) return item;
  const side = importedSide(item, canvas, others, room);
  const next: RoomPlanVisionItem = { ...item, anchor: 'box', ...box };
  if (steps % 2 === 1) {
    const w = Math.min(100, ((box.h * canvas.heightM) / canvas.widthM));
    const h = Math.min(100, ((box.w * canvas.widthM) / canvas.heightM));
    next.w = w;
    next.h = h;
    // Un meuble long tourné contre un mur dépasserait de la salle : il y reste.
    next.x = Math.min(100 - w, Math.max(0, box.x + (box.w - w) / 2));
    next.y = Math.min(100 - h, Math.max(0, box.y + (box.h - h) / 2));
  }
  delete next.rotation;
  if (side) {
    next.faces = CLOCKWISE[(CLOCKWISE.indexOf(side) + steps) % 4];
    next.turned = true;
  }
  return next;
}

/** Posés dans l’épaisseur du mur, au ras du sol ou au plafond : rien à dégager. */
const IN_WALL_KINDS = new Set<RoomLayoutBlueprint['fixtures'][number]['kind']>([
  'door', 'entrance', 'column', 'carpet', 'aisle', 'corridor', 'perimeter', 'decal', 'balcony', 'chandelier',
  'stringLight', 'partition', 'landscape', 'parasol', 'gazebo', 'customElement',
]);
/** Au-delà, l’objet n’est pas « un peu dans le mur » : son emplacement est une autre question. */
const MAX_PUSH_M = 0.45;

/** Côté (m) d’une chaise, dossier compris. */
const CHAIR_M = 0.55;

/** Centre (m) ramené sur la face intérieure des murs que l’emprise mordait. */
function insideWallFaces(
  from: { x: number; y: number },
  half: { x: number; y: number },
  walls: RoomWallSegment[],
  canvas: Canvas,
): { x: number; y: number } {
  const mean = (axis: 'x' | 'y', size: number) => (
    (walls.reduce((sum, w) => sum + w.start[axis] + w.end[axis], 0) / Math.max(1, walls.length * 2) / 100) * size
  );
  const mid = { x: mean('x', canvas.widthM), y: mean('y', canvas.heightM) };
  const at = { ...from };
  for (const wall of walls) {
    const a = { x: (wall.start.x / 100) * canvas.widthM, y: (wall.start.y / 100) * canvas.heightM };
    const b = { x: (wall.end.x / 100) * canvas.widthM, y: (wall.end.y / 100) * canvas.heightM };
    const across = Math.abs(a.x - b.x) < 0.05 ? 'x' : Math.abs(a.y - b.y) < 0.05 ? 'y' : null;
    if (!across) continue;
    const along = across === 'x' ? 'y' : 'x';
    if (at[along] < Math.min(a[along], b[along]) || at[along] > Math.max(a[along], b[along])) continue;
    const thick = (wall.thicknessM > 0 ? wall.thicknessM : 0.2) / 2;
    const line = (a[across] + b[across]) / 2;
    const off = at[across] - line;
    // Centre dans l’épaisseur du mur : c’est la salle qui dit de quel côté sortir.
    const side = Math.abs(off) > thick ? Math.sign(off) : Math.sign(mid[across] - line) || 1;
    const push = thick + half[across] - off * side;
    if (push > 0.005 && push <= Math.max(MAX_PUSH_M, thick * 2)) at[across] += push * side;
  }
  return at;
}

/**
 * Un mur a une épaisseur : posé sur sa ligne, un téléviseur, un miroir ou un sèche-serviettes disparaissait
 * dedans. On ramène l’objet sur la face intérieure.
 */
export function clearFixturesOfWalls(
  fixtures: RoomLayoutBlueprint['fixtures'],
  walls: RoomWallSegment[],
  canvas: Canvas,
): RoomLayoutBlueprint['fixtures'] {
  return fixtures.map((fixture) => {
    const turn = quarterTurn(fixture.rotation ?? 0);
    if (IN_WALL_KINDS.has(fixture.kind) || turn == null) return fixture;
    const w = (fixture.w / 100) * canvas.widthM;
    const h = (fixture.h / 100) * canvas.heightM;
    const from = {
      x: ((fixture.x + fixture.w / 2) / 100) * canvas.widthM,
      y: ((fixture.y + fixture.h / 2) / 100) * canvas.heightM,
    };
    const at = insideWallFaces(from, turn % 180 === 0 ? { x: w / 2, y: h / 2 } : { x: h / 2, y: w / 2 }, walls, canvas);
    if (at.x === from.x && at.y === from.y) return fixture;
    return {
      ...fixture,
      x: fixture.x + ((at.x - from.x) / canvas.widthM) * 100,
      y: fixture.y + ((at.y - from.y) / canvas.heightM) * 100,
    };
  });
}

/** Même chose pour les chaises isolées, dont `x` et `y` donnent le centre. */
export function clearChairsOfWalls(
  furniture: RoomLayoutBlueprint['furniture'],
  walls: RoomWallSegment[],
  canvas: Canvas,
): RoomLayoutBlueprint['furniture'] {
  return furniture.map((item) => {
    if (item.kind !== 'chair') return item;
    const from = { x: (item.x / 100) * canvas.widthM, y: (item.y / 100) * canvas.heightM };
    const at = insideWallFaces(from, { x: CHAIR_M / 2, y: CHAIR_M / 2 }, walls, canvas);
    if (at.x === from.x && at.y === from.y) return item;
    return { ...item, x: (at.x / canvas.widthM) * 100, y: (at.y / canvas.heightM) * 100 };
  });
}
