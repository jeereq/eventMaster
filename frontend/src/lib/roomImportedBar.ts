/**
 * Bar vu sur une photo ou une vidéo.
 *
 * Le bar du catalogue arrive avec son meuble à bouteilles, ses verres et ses tabourets : posé tel quel, un
 * petit comptoir carrelé devenait un bar de palace, et ses tabourets s’ajoutaient aux chaises filmées devant.
 * On ne garde que ce qui a été vu.
 */
import { quarterTurn } from './roomImportOrientation.ts';
import type { BarFront, BarTop } from './roomBarDesign.ts';
import type { RoomPlanVisionItem } from './roomPlanAi.ts';
import type { RoomLayoutBlueprint } from './roomLayoutUtils.ts';

type Fixture = RoomLayoutBlueprint['fixtures'][number];
type SeenBar = Pick<RoomPlanVisionItem, 'label' | 'color' | 'barStyle' | 'barFront' | 'barTop' | 'barBack' | 'heightM'>;
type PctBox = { x: number; y: number; w: number; h: number; rotation?: number };

/** Façade vue → façade de l’éditeur. */
const FRONTS: Record<string, BarFront> = {
  tiles: 'metro', wood: 'planks', bamboo: 'bamboo', paint: 'plain', concrete: 'plain', stone: 'plain', metal: 'plain', backlit: 'backlit',
};
const TOPS: Record<string, BarTop> = {
  wood: 'oak', marble: 'marble', tiles: 'quartz', darkStone: 'blackMarble', metal: 'zinc', concrete: 'concrete',
};
const FRONT_COLORS: Record<string, string> = { tiles: '#e7e5e4', concrete: '#b8b4ac', stone: '#b8b0a2', metal: '#9ca3af' };

/** Sans matière donnée, le nom du comptoir la dit parfois : « Comptoir carrelé ». */
function frontInName(label: string | undefined): string | undefined {
  const name = (label ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/carrel|faience|mosaique/.test(name)) return 'tiles';
  if (/bambou/.test(name)) return 'bamboo';
  if (/\bbois\b|planche|palette/.test(name)) return 'wood';
  if (/beton|ciment/.test(name)) return 'concrete';
  return undefined;
}

const HAS_SHELVES = /[ée]tag[èe]re|bouteille|\bbar\b/i;

/** Étagères derrière le comptoir : dites par l’IA, sinon par le nom. Un « bar » en a, un simple comptoir non. */
export function barHasShelves(item: SeenBar): boolean {
  return item.barBack ?? HAS_SHELVES.test(item.label ?? '');
}

export function importedBarLook(item: SeenBar): Partial<Fixture> {
  const seen = item.barFront && FRONTS[item.barFront] ? item.barFront : frontInName(item.label);
  // Une couleur seule dit un comptoir peint ; sans rien, la façade du type de bar convient.
  const front = seen ? FRONTS[seen] : item.color && !item.barStyle ? 'plain' : undefined;
  const color = item.color ?? (seen ? FRONT_COLORS[seen] : undefined);
  return {
    // Les sièges filmés devant le comptoir sont des chaises à part.
    barStool: 'none',
    // Un repose-pieds en laiton ne s’invente pas.
    barMetal: 'black',
    ...(barHasShelves(item) || item.barStyle === 'island' ? {} : { barBack: 'none' as const }),
    ...(front ? { barFront: front } : {}),
    ...(item.barTop && TOPS[item.barTop] ? { barTop: TOPS[item.barTop] } : {}),
    ...(color ? { color } : {}),
    ...(item.heightM ? { heightM: Math.min(1.4, Math.max(0.7, item.heightM)) } : {}),
  };
}

/** Comptoir, allée du barman et étagères : en dessous, les étagères entraient dans le comptoir. */
const SHELVED_DEPTH_M = 1.7;
/** Profondeur d’un comptoir seul. */
const COUNTER_DEPTH_M = [0.4, 1] as const;

const DIRECTION: Record<number, [number, number]> = { 0: [0, 1], 90: [1, 0], 180: [0, -1], 270: [-1, 0] };

/**
 * Emprise du bar. L’IA mesure le comptoir ; quand des étagères se dressent derrière, l’emprise recule
 * jusqu’à elles, sans jamais sortir de la salle.
 */
export function importedBarBox<T extends PctBox>(
  box: T,
  shelves: boolean,
  canvas: { widthM: number; heightM: number },
  room: { x: number; y: number; w: number; h: number } = { x: 0, y: 0, w: 100, h: 100 },
): T {
  const turn = quarterTurn(box.rotation ?? 0);
  if (turn == null) return box;
  const [fx, fy] = DIRECTION[turn];
  const depth = (box.h / 100) * canvas.heightM;
  const next = shelves ? Math.max(depth, SHELVED_DEPTH_M) : Math.min(COUNTER_DEPTH_M[1], Math.max(COUNTER_DEPTH_M[0], depth));
  if (Math.abs(next - depth) < 0.02) return box;
  let cx = ((box.x + box.w / 2) / 100) * canvas.widthM;
  let cy = ((box.y + box.h / 2) / 100) * canvas.heightM;
  // La façade reste où elle a été vue ; adossé au mur, le bar avance au lieu de le traverser.
  const back = fx > 0 ? cx - depth / 2 - (room.x / 100) * canvas.widthM
    : fx < 0 ? ((room.x + room.w) / 100) * canvas.widthM - cx - depth / 2
      : fy > 0 ? cy - depth / 2 - (room.y / 100) * canvas.heightM
        : ((room.y + room.h) / 100) * canvas.heightM - cy - depth / 2;
  const grow = next - depth;
  const forward = grow > 0 ? Math.max(0, grow - Math.max(0, back)) : back <= 0.2 ? grow : 0;
  const shift = forward - grow / 2;
  cx += fx * shift;
  cy += fy * shift;
  const h = (next / canvas.heightM) * 100;
  return { ...box, h, x: (cx / canvas.widthM) * 100 - box.w / 2, y: (cy / canvas.heightM) * 100 - h / 2 };
}

/** Du bord du comptoir au centre du tabouret : les genoux passent dessous. */
const STOOL_GAP_M = 0.32;

/**
 * Tabourets devant le comptoir, tournés vers lui. Un bar agrandi jusqu’à ses étagères avalait ceux que
 * l’IA avait placés devant le seul comptoir.
 */
export function standStoolsAtBars(
  furniture: RoomLayoutBlueprint['furniture'],
  fixtures: RoomLayoutBlueprint['fixtures'],
  canvas: { widthM: number; heightM: number },
): RoomLayoutBlueprint['furniture'] {
  const bars = fixtures.flatMap((bar) => {
    const turn = bar.kind === 'bar' && bar.barStyle !== 'island' && bar.barStyle !== 'cart' ? quarterTurn(bar.rotation ?? 0) : null;
    if (turn == null) return [];
    return [{
      turn,
      front: DIRECTION[turn],
      cx: ((bar.x + bar.w / 2) / 100) * canvas.widthM,
      cy: ((bar.y + bar.h / 2) / 100) * canvas.heightM,
      halfW: ((bar.w / 100) * canvas.widthM) / 2,
      halfD: ((bar.h / 100) * canvas.heightM) / 2,
    }];
  });
  if (!bars.length) return furniture;
  return furniture.map((item) => {
    if (item.kind !== 'chair') return item;
    const x = (item.x / 100) * canvas.widthM;
    const y = (item.y / 100) * canvas.heightM;
    for (const { turn, front: [fx, fy], cx, cy, halfW, halfD } of bars) {
      const ahead = (x - cx) * fx + (y - cy) * fy - halfD;
      const along = Math.abs((x - cx) * fy + (y - cy) * fx);
      if (along > halfW + 0.1 || ahead < -halfD * 2 || ahead >= STOOL_GAP_M) continue;
      const push = STOOL_GAP_M - ahead;
      return {
        ...item,
        x: ((x + fx * push) / canvas.widthM) * 100,
        y: ((y + fy * push) / canvas.heightM) * 100,
        ...(item.chairType === 'BARSTOOL' ? { rotation: (turn + 180) % 360 } : {}),
      };
    }
    return item;
  });
}
