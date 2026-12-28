/**
 * Chaises vues sur une photo ou une vidéo : leur modèle, leur couleur, et leur place autour des tables.
 *
 * Une table dont l’IA n’avait pas décrit les chaises recevait la chaise de réception blanche et dorée, et les
 * chaises isolées perdaient leur couleur. Deux chaises se mettaient à angle droit au lieu de se faire face.
 */
import { tablePlateFor, type ChairStyle, type ChairType, type RoomLayoutBlueprint, type SeatMaterial } from './roomLayoutUtils.ts';
import type { RoomPlanVisionItem } from './roomPlanAi.ts';
import { getTableSeatPlacement3D } from './tablePlanUtils.ts';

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

const UNSEEN_PLASTIC = '#8a8985';

/** Chaise décrite, traduite pour l’éditeur : jamais de dorure qui n’a pas été vue. */
export function importedSeatLook(chair: SeenChair): SeatLook {
  const { chairStyle, seatMaterial } = chair;
  // Le plastique du catalogue est bleu ardoise : sans couleur lue, un gris neutre n’invente rien.
  const color = chair.color ?? (seatMaterial === 'plastic' ? UNSEEN_PLASTIC : undefined);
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

/** Demi-côté (m) d’une chaise tirée à table, et d’un fauteuil qui enveloppe. */
const CHAIR_HALF_M = 0.24;
const ARMCHAIR_HALF_M = 0.31;
const ARMCHAIRS = new Set<ChairStyle>(['woven', 'barrel', 'lounge', 'club', 'bergere', 'egg', 'acapulco', 'peacock', 'throne', 'shell']);
const chairHalf = (style: ChairStyle | undefined) => (style && ARMCHAIRS.has(style) ? ARMCHAIR_HALF_M : CHAIR_HALF_M);
/** Du trait du plan à la face intérieure du mur. */
const WALL_FACE_M = 0.08;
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

type Seat = { x: number; y: number; half: number };

/** De combien (m) une chaise entre dans un obstacle. */
function bite({ x, y, half }: Seat, r: Rect): number {
  const dx = Math.min(x + half - r.x0, r.x1 - x + half);
  const dy = Math.min(y + half - r.y0, r.y1 - y + half);
  return dx > 0 && dy > 0 ? Math.min(dx, dy) : 0;
}

/** Reste de chevauchement (m) au-delà duquel tourner la table n’a pas suffi. */
const STILL_JAMMED_M = 0.08;
/** Pas de côté permis : moins que l’erreur de lecture d’une position dans une vidéo. */
const SIDE_STEPS_M = [0.1, 0.2, 0.3, 0.4];
/** Au-delà, une salle de banquet : décaler une table casserait ses rangées. */
const SIDE_STEP_TABLES = 30;
/** Plus loin, une table ne gêne plus. */
const NEAR_TABLE_M = 5;

/**
 * Tourne les petites tables carrées et rondes, dont le plateau ne change pas, pour que leurs chaises ne
 * tombent ni dans la banquette voisine, ni dans un mur, ni dans les chaises de la table d’à côté. Quand
 * cela ne suffit pas, la table fait un petit pas de côté.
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
    x0: (room.x / 100) * canvas.widthM + WALL_FACE_M, y0: (room.y / 100) * canvas.heightM + WALL_FACE_M,
    x1: ((room.x + room.w) / 100) * canvas.widthM - WALL_FACE_M, y1: ((room.y + room.h) / 100) * canvas.heightM - WALL_FACE_M,
  };
  const solids = fixtures.filter((f) => !NOT_IN_THE_WAY.has(f.kind)).map((f) => fixtureRect(f, canvas));
  const tables = new Map(furniture.flatMap((f) => (f.kind === 'table' ? [[f.id, f] as const] : [])));
  const seen = new Map(tables);
  const loose = furniture.flatMap((f): Seat[] => (f.kind === 'chair' ? [{ x: (f.x / 100) * canvas.widthM, y: (f.y / 100) * canvas.heightM, half: chairHalf(f.chairStyle) }] : []));
  const plateOf = (t: Table): Rect => {
    const [w, d] = tablePlateFor(t);
    const cx = (t.x / 100) * canvas.widthM;
    const cy = (t.y / 100) * canvas.heightM;
    return { x0: cx - w / 2, y0: cy - d / 2, x1: cx + w / 2, y1: cy + d / 2 };
  };
  // Là où la 3D dessine les chaises : la pose « détachée » les ramène dans le plan et cacherait un mur traversé.
  const seatsOf = (t: Table): Seat[] => Array.from({ length: Math.min(t.capacity, 12) }, (_, i) => {
    const seat = getTableSeatPlacement3D(t.shape, t.capacity, i, tablePlateFor(t), t.seatingSide);
    const a = ((t.rotation ?? 0) * Math.PI) / 180;
    return {
      x: (t.x / 100) * canvas.widthM + seat.x * Math.cos(a) + seat.z * Math.sin(a),
      y: (t.y / 100) * canvas.heightM - seat.x * Math.sin(a) + seat.z * Math.cos(a),
      half: chairHalf(t.chairStyle),
    };
  });
  /** Gêne d’une table, à la place et dans le sens essayés, face à tout ce qui l’entoure. */
  const jamAround = (id: string) => {
    const at = seen.get(id)!;
    const others = [...tables.values()].filter((o) => o.id !== id
      && Math.hypot(((o.x - at.x) / 100) * canvas.widthM, ((o.y - at.y) / 100) * canvas.heightM) < NEAR_TABLE_M);
    const chairs = [...loose, ...others.flatMap(seatsOf)];
    const blocks = [...solids, ...others.map(plateOf)];
    // Une table qui se décale n’entre ni dans les meubles, ni dans les chaises d’à côté, plus que là où elle a été vue.
    const squeeze = (top: Rect) => chairs.reduce((n, chair) => n + bite(chair, top), 0)
      + blocks.reduce((n, r) => n + Math.max(0, Math.min(top.x1 - r.x0, r.x1 - top.x0, top.y1 - r.y0, r.y1 - top.y0)), 0);
    const before = squeeze(plateOf(at));
    return (t: Table) => Math.max(0, squeeze(plateOf(t)) - before) + seatsOf(t).reduce((sum, seat) => sum
      + blocks.reduce((n, r) => n + bite(seat, r), 0)
      + chairs.reduce((n, chair) => n + Math.max(0, seat.half + chair.half - Math.hypot(chair.x - seat.x, chair.y - seat.y)), 0)
      + Math.max(0, inside.x0 + seat.half - seat.x, seat.x + seat.half - inside.x1, inside.y0 + seat.half - seat.y, seat.y + seat.half - inside.y1), 0);
  };
  const stepped = (t: Table, step: number, deg: number): Table => {
    const from = seen.get(t.id)!;
    const a = (deg * Math.PI) / 180;
    return { ...t, x: from.x + ((Math.cos(a) * step) / canvas.widthM) * 100, y: from.y + ((Math.sin(a) * step) / canvas.heightM) * 100 };
  };
  // Trois passages : une table peut se libérer quand sa voisine a tourné ou bougé.
  for (let pass = 0; pass < 3; pass += 1) {
    for (const table of [...tables.values()].filter(turnable)) {
      const jam = jamAround(table.id);
      let best = { table, jam: jam(table) };
      if (best.jam < 0.02) continue;
      const turns = (table.shape === 'square' ? [90, 180, 270] : [30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330])
        .map((turn) => ({ ...table, rotation: ((table.rotation ?? 0) + turn) % 360 }));
      for (const next of turns) {
        const now = jam(next);
        if (now < best.jam - 0.02) best = { table: next, jam: now };
      }
      if (best.jam > STILL_JAMMED_M && tables.size <= SIDE_STEP_TABLES) {
        for (const from of [table, ...turns]) {
          for (const step of SIDE_STEPS_M) {
            for (let deg = 0; deg < 360; deg += 45) {
              const next = stepped(from, step, deg);
              // Le plus petit pas qui libère les chaises.
              const now = jam(next) + step * 0.1;
              if (now < best.jam - 0.02) best = { table: next, jam: now };
            }
          }
        }
      }
      tables.set(table.id, best.table);
    }
  }
  return furniture.map((f) => (f.kind === 'table' ? tables.get(f.id)! : f));
}
