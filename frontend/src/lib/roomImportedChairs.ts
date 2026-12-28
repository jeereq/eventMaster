/**
 * Chaises vues sur une photo ou une vidéo : leur modèle, leur couleur, et leur place autour des tables.
 *
 * Une table dont l’IA n’avait pas décrit les chaises recevait la chaise de réception blanche et dorée, et les
 * chaises isolées perdaient leur couleur. Deux chaises se mettaient à angle droit au lieu de se faire face.
 */
import { tableSeatCanvasPose, tablePlateFor, type ChairStyle, type ChairType, type RoomLayoutBlueprint, type SeatMaterial } from './roomLayoutUtils.ts';
import type { RoomPlanVisionItem } from './roomPlanAi.ts';

type Canvas = RoomLayoutBlueprint['canvas'];
type Furniture = RoomLayoutBlueprint['furniture'][number];
type Table = Extract<Furniture, { kind: 'table' }>;
type Fixture = RoomLayoutBlueprint['fixtures'][number];

export type SeenChair = { chairStyle?: ChairStyle; seatMaterial?: SeatMaterial; color?: string };
export type SeatLook = {
  chairStyle?: ChairStyle;
  seatMaterial?: SeatMaterial;
  chairSeatColor?: string;
  chairFrameColor?: string;
};

/** Modèles d’une seule matière : la structure a la couleur de l’assise. */
const ONE_COLOR = new Set<ChairStyle>(['slatted', 'panton', 'tolix', 'shell', 'acapulco', 'egg', 'barrel']);
/** Modèles dont la dorure ou le bois fait partie du dessin. */
const OWN_FRAME = new Set<ChairStyle>([
  'chiavari', 'tiffany', 'phoenix', 'louis', 'ovalBack', 'napoleon', 'throne', 'peacock', 'windsor', 'bistro', 'scandi',
  'wishbone', 'crossback', 'ladderBack', 'tulip', 'ghost', 'parsons', 'woven',
]);

/** Chaise décrite, traduite pour l’éditeur : jamais de dorure qui n’a pas été vue. */
export function importedSeatLook(chair: SeenChair): SeatLook {
  const { chairStyle, seatMaterial, color } = chair;
  if (!chairStyle && !seatMaterial && !color) return {};
  const frame = chairStyle && OWN_FRAME.has(chairStyle) ? undefined
    : (chairStyle && ONE_COLOR.has(chairStyle)) || seatMaterial === 'plastic' ? color
      : seatMaterial === 'wood' ? '#7a5536' : '#3a3b3f';
  return {
    ...(chairStyle ? { chairStyle } : {}),
    ...(seatMaterial ? { seatMaterial } : {}),
    ...(color ? { chairSeatColor: color } : {}),
    ...(frame ? { chairFrameColor: frame } : {}),
  };
}

/** Chaise simple, quand aucune chaise du lieu n’a pu être décrite. */
export const PLAIN_CHAIR: SeatLook = { chairStyle: 'parsons', chairSeatColor: '#6b6259', chairFrameColor: '#3a3b3f' };

/** Tabouret haut, sinon chaise ordinaire du lieu. */
export function importedChairType(item: Pick<RoomPlanVisionItem, 'label' | 'chairStyle'>, usual: ChairType): ChairType {
  if (item.chairStyle === 'barStool' || /tabouret (?:de bar|haut)|chaise haute|bar ?stool/i.test(item.label ?? '')) return 'BARSTOOL';
  return /tabouret|\bstool/i.test(item.label ?? '') ? 'STOOL' : usual;
}

/** Chaise la plus vue du lieu : elle sert aux tables dont les chaises n’ont pas pu être décrites. */
export function usualSeenChair(seen: Array<SeenChair & { count: number }>): SeenChair | undefined {
  const tally = new Map<string, { chair: SeenChair; count: number }>();
  for (const { count, ...chair } of seen) {
    if (!chair.chairStyle && !chair.color) continue;
    const key = `${chair.chairStyle ?? ''}|${chair.color ?? ''}`;
    const entry = tally.get(key) ?? { chair, count: 0 };
    entry.count += count;
    tally.set(key, entry);
  }
  return [...tally.values()].sort((a, b) => b.count - a.count)[0]?.chair;
}

type Rect = { x0: number; y0: number; x1: number; y1: number };

/** Demi-côté (m) d’une chaise tirée à table. */
const CHAIR_HALF_M = 0.24;
/** Ce qui ne gêne pas une chaise : au sol, au plafond ou au mur. */
const NOT_IN_THE_WAY = new Set<Fixture['kind']>([
  'carpet', 'aisle', 'corridor', 'perimeter', 'decal', 'chandelier', 'stringLight', 'door', 'entrance', 'balcony', 'parasol', 'gazebo',
]);

function fixtureRect(f: Fixture, canvas: Canvas): Rect {
  const cx = ((f.x + f.w / 2) / 100) * canvas.widthM;
  const cy = ((f.y + f.h / 2) / 100) * canvas.heightM;
  const w = (f.w / 100) * canvas.widthM;
  const h = (f.h / 100) * canvas.heightM;
  const a = ((f.rotation ?? 0) * Math.PI) / 180;
  const halfW = (Math.abs(Math.cos(a)) * w + Math.abs(Math.sin(a)) * h) / 2;
  const halfH = (Math.abs(Math.sin(a)) * w + Math.abs(Math.cos(a)) * h) / 2;
  return { x0: cx - halfW, y0: cy - halfH, x1: cx + halfW, y1: cy + halfH };
}

/** De combien (m) une chaise entre dans un obstacle. */
function bite(x: number, y: number, r: Rect): number {
  const dx = Math.min(x + CHAIR_HALF_M - r.x0, r.x1 - x + CHAIR_HALF_M);
  const dy = Math.min(y + CHAIR_HALF_M - r.y0, r.y1 - y + CHAIR_HALF_M);
  return dx > 0 && dy > 0 ? Math.min(dx, dy) : 0;
}

/**
 * Tourne les petites tables carrées et rondes, dont le plateau ne change pas, pour que leurs chaises ne
 * tombent ni dans la banquette voisine, ni dans un mur, ni dans les chaises de la table d’à côté.
 */
export function clearTableChairs(
  furniture: RoomLayoutBlueprint['furniture'],
  fixtures: RoomLayoutBlueprint['fixtures'],
  canvas: Canvas,
  room: { x: number; y: number; w: number; h: number } = { x: 0, y: 0, w: 100, h: 100 },
): RoomLayoutBlueprint['furniture'] {
  const turnable = (f: Furniture): f is Table => f.kind === 'table' && f.capacity >= 1 && f.capacity <= 6
    && (f.shape === 'square' || f.shape === 'round' || f.shape === 'highTop' || f.shape === 'cocktail');
  if (!furniture.some(turnable)) return furniture;
  const inside: Rect = {
    x0: (room.x / 100) * canvas.widthM, y0: (room.y / 100) * canvas.heightM,
    x1: ((room.x + room.w) / 100) * canvas.widthM, y1: ((room.y + room.h) / 100) * canvas.heightM,
  };
  const solids = fixtures.filter((f) => !NOT_IN_THE_WAY.has(f.kind)).map((f) => fixtureRect(f, canvas));
  const tables = new Map(furniture.flatMap((f) => (f.kind === 'table' ? [[f.id, f] as const] : [])));
  const plates = new Map([...tables.values()].map((t) => {
    const [w, d] = tablePlateFor(t);
    const half = { x: w / 2, y: d / 2 };
    const cx = (t.x / 100) * canvas.widthM;
    const cy = (t.y / 100) * canvas.heightM;
    return [t.id, { x0: cx - half.x, y0: cy - half.y, x1: cx + half.x, y1: cy + half.y }] as const;
  }));
  const loose = furniture.flatMap((f) => (f.kind === 'chair' ? [[(f.x / 100) * canvas.widthM, (f.y / 100) * canvas.heightM] as const] : []));
  const seatsOf = (t: Table) => Array.from({ length: Math.min(t.capacity, 12) }, (_, i) => {
    const pose = tableSeatCanvasPose(t, i, canvas);
    return [(pose.x / 100) * canvas.widthM, (pose.y / 100) * canvas.heightM] as const;
  });
  const cost = (t: Table) => {
    const others = [...tables.values()].filter((o) => o.id !== t.id);
    const chairs = [...loose, ...others.flatMap(seatsOf)];
    const blocks = [...solids, ...others.map((o) => plates.get(o.id)!)];
    return seatsOf(t).reduce((sum, [x, y]) => sum
      + blocks.reduce((n, r) => n + bite(x, y, r), 0)
      + chairs.reduce((n, [cx, cy]) => n + Math.max(0, CHAIR_HALF_M * 2 - Math.hypot(cx - x, cy - y)), 0)
      + Math.max(0, inside.x0 + CHAIR_HALF_M - x, x + CHAIR_HALF_M - inside.x1, inside.y0 + CHAIR_HALF_M - y, y + CHAIR_HALF_M - inside.y1), 0);
  };
  // Deux passages : une table peut se libérer quand sa voisine a tourné.
  for (let pass = 0; pass < 2; pass += 1) {
    for (const table of [...tables.values()].filter(turnable)) {
      const base = table.rotation ?? 0;
      let best = { table, cost: cost(table) };
      if (best.cost < 0.02) continue;
      for (const turn of table.shape === 'square' ? [90, 180, 270] : [30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330]) {
        const next = { ...table, rotation: (base + turn) % 360 };
        const c = cost(next);
        if (c < best.cost - 0.02) best = { table: next, cost: c };
      }
      tables.set(table.id, best.table);
    }
  }
  return furniture.map((f) => (f.kind === 'table' ? tables.get(f.id)! : f));
}
