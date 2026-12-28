/**
 * Ce que la vidéo montre d’un poteau, d’une porte, d’un piètement ou d’un téléviseur, traduit dans
 * les réglages de l’éditeur.
 */
import { matchesColumnMaterial, matchesColumnShape, type ColumnMaterial, type ColumnShape } from './roomColumnStyles.ts';
import {
  screenKindDefaults,
  type RoomLayoutBlueprint,
  type RoomWallOpening,
  type RoomWallSegment,
  type TableBaseStyle,
} from './roomLayoutUtils.ts';
import type { RoomPlanVisionItem, RoomPlanVisionOpening } from './roomPlanAi.ts';
import { GLASS_FRAME } from './roomVideoImport.ts';

/**
 * Poteau vu : forme et matière données par l’IA, sinon lues dans son nom. Un poteau d’acier n’a ni
 * base ni chapiteau. Une couleur vue sans matière est une peinture : sans elle, un poteau orangé
 * redevenait une colonne de pierre beige. Sans rien de vu, la colonne garde la pierre d’origine.
 */
export function importedColumnLook(
  item: Pick<RoomPlanVisionItem, 'columnShape' | 'columnMaterial' | 'label' | 'color'>,
): Partial<RoomLayoutBlueprint['fixtures'][number]> {
  const label = (item.label ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const shape: ColumnShape | undefined = matchesColumnShape(item.columnShape)
    ? item.columnShape
    : /treillis|truss|pylone/.test(label) ? 'truss' : /carre/.test(label) ? 'square' : undefined;
  const material: ColumnMaterial | undefined = matchesColumnMaterial(item.columnMaterial)
    ? item.columnMaterial
    : shape === 'truss' || /metal|acier|\bfer\b/.test(label) ? 'metal' : /bois/.test(label) ? 'wood' : /beton/.test(label) ? 'concrete' : item.color ? 'painted' : undefined;
  if (!shape && !material) return {};
  const plain = shape === 'truss' || material === 'metal' || material === 'concrete' || material === 'painted';
  return {
    ...(shape ? { columnShape: shape } : {}),
    ...(material ? { columnMaterial: material } : {}),
    ...(plain ? { columnCapital: 'none' as const, columnBase: 'none' as const } : {}),
    ...(material && !item.color ? { color: material === 'metal' ? '#1c1c1e' : '#e7e5e4' } : {}),
    columnToCeiling: true,
  };
}

/** Piètement vu → modèle de l’éditeur. */
export const IMPORTED_TABLE_LEGS: Record<string, TableBaseStyle> = {
  steel: 'steelLegs', wood: 'fourLegs', pedestal: 'pedestal', hairpin: 'hairpin', trestle: 'trestle',
};

/** Hauteur du meuble bas sous un téléviseur posé dessus. */
const TV_STAND_M = 0.5;
/** Centre d’un téléviseur posé par terre ou sur un meuble bas : au-dessus, il est accroché. */
const LOW_TV_CENTER_M = 1.1;

/** Téléviseur vu par terre, appuyé contre un mur, ou posé sur un meuble : pas de support mural. */
export function lowTvLook(
  mount: RoomPlanVisionItem['mount'],
  widthM: number,
): { screenElevationM: number; screenTiltDeg: number } | undefined {
  if (mount !== 'floor' && mount !== 'stand') return undefined;
  const heightM = (Math.min(1.9, Math.max(0.8, widthM)) * 9) / 16;
  const base = mount === 'stand' ? TV_STAND_M : 0.01;
  return {
    screenElevationM: Math.min(LOW_TV_CENTER_M, Math.round((base + heightM / 2) * 100) / 100),
    screenTiltDeg: mount === 'floor' ? -6 : 0,
  };
}

export function isLowTv(fixture: Pick<RoomLayoutBlueprint['fixtures'][number], 'screenKind' | 'screenElevationM'>): boolean {
  return fixture.screenKind === 'wallTv' && (fixture.screenElevationM ?? screenKindDefaults.wallTv.elevationM) <= LOW_TV_CENTER_M;
}

/** En dessous, une pièce de maison : de grands rideaux sur deux murs y seraient inventés. */
const DRAPED_ROOM_MIN_M = 6;

/**
 * Rideaux filmés : à la fenêtre où ils pendent. Une seule couleur pour toute la salle en posait deux
 * grands, sur deux murs, même quand la vidéo n’en montrait qu’un.
 */
export function hangVideoCurtains(
  walls: RoomWallSegment[],
  color: string | undefined,
  canvas: RoomLayoutBlueprint['canvas'],
): { walls: RoomWallSegment[]; showCurtains: boolean } {
  const windows = walls.flatMap((wall) => (wall.openings ?? []).filter((opening) => opening.kind === 'window' && opening.frameColor !== GLASS_FRAME));
  if (!color || windows.some((opening) => opening.hasCurtains)) return { walls, showCurtains: false };
  if (!windows.length) return { walls, showCurtains: Math.min(canvas.widthM, canvas.heightM) >= DRAPED_ROOM_MIN_M };
  return {
    showCurtains: false,
    walls: walls.map((wall) => ({
      ...wall,
      openings: wall.openings?.map((opening) => (windows.includes(opening) ? { ...opening, hasCurtains: true, curtainColor: color } : opening)),
    })),
  };
}

/** Un téléviseur plus loin que ça de tout mur plein n’y est pas accroché. */
const SCREEN_ON_WALL_M = 0.6;

/** Un poteau plus proche que ça du téléviseur le porte. */
const SCREEN_ON_POST_M = 0.9;
/** Centre d’un téléviseur accroché à un poteau : au-dessus des têtes. */
const POST_TV_CENTER_M = 2.1;

/** Téléviseur accroché à la face du poteau qui regarde le public, quand un poteau est juste à côté. */
function hangOnPost(
  screen: RoomLayoutBlueprint['fixtures'][number],
  fixtures: RoomLayoutBlueprint['fixtures'],
  canvas: RoomLayoutBlueprint['canvas'],
): RoomLayoutBlueprint['fixtures'][number] | undefined {
  const center = (f: RoomLayoutBlueprint['fixtures'][number]) => [((f.x + f.w / 2) / 100) * canvas.widthM, ((f.y + f.h / 2) / 100) * canvas.heightM] as const;
  const [cx, cy] = center(screen);
  const post = fixtures
    .filter((f) => f.kind === 'column' || f.kind === 'pillar')
    .map((f) => ({ f, at: center(f), away: Math.hypot(center(f)[0] - cx, center(f)[1] - cy) }))
    .sort((a, b) => a.away - b.away)[0];
  if (!post || post.away > SCREEN_ON_POST_M) return undefined;
  const angle = ((screen.rotation ?? 0) * Math.PI) / 180;
  // Rotation 0 : l’écran regarde vers le bas du plan.
  const front = [Math.sin(angle), Math.cos(angle)] as const;
  const half = Math.min((post.f.w / 100) * canvas.widthM, (post.f.h / 100) * canvas.heightM) / 2;
  const reach = half + ((screen.h / 100) * canvas.heightM) / 2;
  return {
    ...screen,
    x: ((post.at[0] + front[0] * reach) / canvas.widthM) * 100 - screen.w / 2,
    y: ((post.at[1] + front[1] * reach) / canvas.heightM) * 100 - screen.h / 2,
    screenElevationM: POST_TV_CENTER_M,
  };
}

/** Téléviseurs sans mur derrière eux : accrochés au poteau voisin, sinon posés sur un pied, au lieu de flotter. */
export function standFreeScreens(
  fixtures: RoomLayoutBlueprint['fixtures'],
  walls: RoomWallSegment[],
  canvas: RoomLayoutBlueprint['canvas'],
): void {
  const toWall = (cx: number, cy: number) => Math.min(...walls.map((wall) => {
    const ax = (wall.start.x / 100) * canvas.widthM;
    const ay = (wall.start.y / 100) * canvas.heightM;
    const dx = (wall.end.x / 100) * canvas.widthM - ax;
    const dy = (wall.end.y / 100) * canvas.heightM - ay;
    const t = Math.min(1, Math.max(0, ((cx - ax) * dx + (cy - ay) * dy) / Math.max(1e-6, dx * dx + dy * dy)));
    return Math.hypot(ax + dx * t - cx, ay + dy * t - cy);
  }), Infinity);
  fixtures.forEach((fixture, i) => {
    if (fixture.kind !== 'screen' || fixture.screenKind !== 'wallTv' || isLowTv(fixture)) return;
    const cx = ((fixture.x + fixture.w / 2) / 100) * canvas.widthM;
    const cy = ((fixture.y + fixture.h / 2) / 100) * canvas.heightM;
    if (toWall(cx, cy) <= SCREEN_ON_WALL_M) return;
    fixtures[i] = hangOnPost(fixture, fixtures, canvas) ?? { ...fixture, screenKind: 'tvCart', screenElevationM: screenKindDefaults.tvCart.elevationM, screenTiltDeg: 0 };
  });
}

/** À partir de 3 m, une « porte » est un portail : tôle, sauf si l’IA a vu autre chose. */
const GATE_WIDTH_M = 3;

/** Vantail tel qu’il est vu, sans paillasson : personne n'en a filmé. */
export function importedDoorLeaf(door: RoomPlanVisionOpening): Partial<RoomWallOpening> {
  const gate = (door.widthM ?? 0) >= GATE_WIDTH_M;
  const material = door.material ?? (gate ? 'metal' : undefined);
  const color = door.color ?? (gate ? '#2b2c30' : undefined);
  return {
    ...(material ? { material } : {}),
    ...(color ? { color, frameColor: color } : {}),
    ...(gate || material ? { hasMat: false } : {}),
  };
}

/** Sols dessinés jusqu’à l’axe des murs : au ras de la face extérieure, ils dépassaient sous le mur. */
export function clipFloorsToRoom(
  furniture: RoomLayoutBlueprint['furniture'],
  outline: Pick<NonNullable<RoomLayoutBlueprint['roomOutline']>, 'x' | 'y' | 'w' | 'h'>,
): RoomLayoutBlueprint['furniture'] {
  return furniture.map((item) => {
    if (item.kind !== 'zone' || !item.material || item.rotation) return item;
    const x = Math.max(item.x, outline.x);
    const y = Math.max(item.y, outline.y);
    const w = Math.min(item.x + item.w, outline.x + outline.w) - x;
    const h = Math.min(item.y + item.h, outline.y + outline.h) - y;
    return w > 1 && h > 1 ? { ...item, x, y, w, h } : item;
  });
}
