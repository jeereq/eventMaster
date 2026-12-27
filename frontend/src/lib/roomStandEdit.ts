/**
 * Emplacements et espaces d’un grand lieu : régler un bloc de places (rangs, blocs, escaliers,
 * distance à la scène, hauteur du balcon) et mesurer les passages autour.
 *
 * Un bloc est une zone « stand » ; ses fauteuils réservables sont les rangées du même groupe,
 * recalculées à chaque réglage pour rester exactement sur les marches.
 *
 * Module pur, testé avec `node --test`.
 */
import type { RoomLayoutBlueprint } from './roomLayoutUtils.ts';
import { seatingObstacles, standSeatRows, standSpotAt, balconyHeadroomM } from './roomImportedSeating.ts';
import { SPORT_FIELDS } from './roomSportField.ts';
import {
  normalizeStand,
  placeStand,
  standCapacity,
  standExtentM,
  standPlanPoint,
  standSectionSeats,
  standTopM,
  type StandSpec,
} from './roomStands.ts';

type Furniture = RoomLayoutBlueprint['furniture'][number];
type Zone = Extract<Furniture, { kind: 'zone' }>;
export type StandZone = Zone & { stand: StandSpec };
type Row = Extract<Furniture, { kind: 'row' }>;

const RAD = Math.PI / 180;
const round1 = (v: number) => Math.round(v * 10) / 10;

export const isStandZone = (f: Furniture): f is StandZone => f.kind === 'zone' && Boolean(f.stand);

export const standZones = (bp: Pick<RoomLayoutBlueprint, 'furniture'>): StandZone[] => bp.furniture.filter(isStandZone);

/** Rangées posées sur une tribune : même groupe, posées par l’import ou par l’éditeur. */
export function standRowsOf(bp: Pick<RoomLayoutBlueprint, 'furniture'>, zone: StandZone): Row[] {
  if (!zone.groupId) return [];
  return bp.furniture.filter((f): f is Row => f.kind === 'row' && f.onStand === true && f.groupId === zone.groupId);
}

/** Places d’un bloc : fauteuils réservables, ou places dessinées par la tribune. */
export function standBlockSeats(bp: Pick<RoomLayoutBlueprint, 'furniture'>, zone: StandZone): number {
  const rows = standRowsOf(bp, zone);
  return rows.length ? rows.reduce((n, r) => n + r.seatCount, 0) : zone.stand.seats;
}

type RectM = { x0: number; y0: number; x1: number; y1: number };

/** Ce que regarde le public : la scène, sinon le terrain. */
export function venueFocusRect(bp: Pick<RoomLayoutBlueprint, 'furniture' | 'fixtures' | 'canvas'>): (RectM & { kind: 'stage' | 'field' }) | null {
  const { widthM: W, heightM: H } = bp.canvas;
  const stage = bp.fixtures.find((f) => f.kind === 'stage') ?? bp.fixtures.find((f) => f.kind === 'podium');
  const field = bp.furniture.find((f): f is Zone => f.kind === 'zone' && Boolean(f.sportField));
  if (field?.sportField) {
    const turned = Math.abs(Math.sin((field.rotation ?? 0) * RAD)) > 0.5;
    const size = SPORT_FIELDS[field.sportField];
    const cx = ((field.x + field.w / 2) / 100) * W;
    const cy = ((field.y + field.h / 2) / 100) * H;
    const w = turned ? size.lengthM : size.widthM;
    const h = turned ? size.widthM : size.lengthM;
    return { kind: 'field', x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 };
  }
  if (!stage) return null;
  return { kind: 'stage', x0: (stage.x / 100) * W, y0: (stage.y / 100) * H, x1: ((stage.x + stage.w) / 100) * W, y1: ((stage.y + stage.h) / 100) * H };
}

const toRect = (x: number, y: number, r: RectM) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.y0 - y, 0, y - r.y1));

/** Du nez du premier rang (au plus près) au bord de la scène ou du terrain, en mètres. */
export function standFrontDistanceM(bp: Pick<RoomLayoutBlueprint, 'furniture' | 'fixtures' | 'canvas'>, zone: StandZone): number | null {
  const focus = venueFocusRect(bp);
  if (!focus) return null;
  const spec = normalizeStand(zone.stand);
  const n = spec.shape === 'arc' ? 16 : 8;
  let best = Infinity;
  for (let i = 0; i <= n; i += 1) {
    const p = standPlanPoint(spec, zone, i / n, 0, bp.canvas);
    best = Math.min(best, toRect((p.x / 100) * bp.canvas.widthM, (p.y / 100) * bp.canvas.heightM, focus));
  }
  return round1(best);
}

export type StandPatch = Partial<Omit<StandSpec, 'suspended' | 'roof'>> & {
  suspended?: boolean;
  roof?: boolean;
  label?: string;
  /** Avance ou recule le bloc jusqu’à cette distance de la scène. */
  distanceM?: number;
  /** Tourne le bloc autour du milieu de son premier rang. */
  rotation?: number;
  /** Fauteuils réservables un à un, ou places comptées par la tribune. */
  bookable?: boolean;
};

/** Au-delà, un bloc se vend par tribune et non fauteuil par fauteuil. */
export const STAND_BOOKABLE_MAX = 3600;

/** Rangées posées à l’unité : celles d’un gradin se comptent par bloc, pas dans la limite de rangées. */
export const looseRowCount = (furniture: readonly Furniture[]) => furniture.filter((f) => f.kind === 'row' && !f.onStand).length;
/** Fauteuils réservables déjà posés sur des gradins. */
export const bookableStandSeats = (furniture: readonly Furniture[]) => furniture.reduce((n, f) => n + (f.kind === 'row' && f.onStand ? f.seatCount : 0), 0);

/**
 * Règle un bloc et recalcule ses fauteuils. Le milieu du premier rang ne bouge pas quand on ajoute
 * des rangs ou qu’on change la courbure : le bloc grandit vers l’arrière.
 */
export function editStand(bp: RoomLayoutBlueprint, zoneId: string, patch: StandPatch, newId: () => string): RoomLayoutBlueprint {
  const zone = bp.furniture.find((f): f is StandZone => f.id === zoneId && isStandZone(f));
  if (!zone) return bp;
  const before = normalizeStand(zone.stand);
  const { label, distanceM, rotation, bookable: wanted, ...specPatch } = patch;
  const oldRows = standRowsOf(bp, zone);
  const bookable = wanted ?? oldRows.length > 0;
  let spec = normalizeStand({ ...before, ...specPatch });
  // Tribune à placement par bloc : sans nombre imposé, les places suivent les dimensions.
  if (!bookable && specPatch.seats == null && before.seats > 0) {
    const ratio = before.seats / Math.max(1, standCapacity(before));
    spec = normalizeStand({ ...spec, seats: Math.round(standCapacity(spec) * Math.min(1, ratio)) });
  }
  if (wanted === true) spec = { ...spec, seats: 0 };
  if (wanted === false && oldRows.length) spec = { ...spec, seats: standCapacity(spec) };
  const { widthM: W, heightM: H } = bp.canvas;
  const nose = standPlanPoint(before, zone, 0.5, 0, bp.canvas);
  const front = { x: (nose.x / 100) * W, y: (nose.y / 100) * H };
  const angle = rotation ?? zone.rotation ?? 0;
  if (distanceM != null) {
    const now = standFrontDistanceM(bp, zone);
    if (now != null) {
      const step = Math.max(0, distanceM) - now;
      front.x += Math.sin(angle * RAD) * step;
      front.y += Math.cos(angle * RAD) * step;
    }
  }
  const next: StandZone = {
    ...zone,
    ...(label != null ? { label } : {}),
    ...(specPatch.seatColor ? { color: specPatch.seatColor } : {}),
    ...placeStand(spec, front, angle, bp.canvas),
    stand: spec,
    groupId: zone.groupId ?? `stand-${zone.id}`,
  };
  const sample: Partial<Row> = oldRows[0] ?? {};
  const focus = venueFocusRect(bp);
  const rows = bookable
    ? standSeatRows(spec, next, bp.canvas, {
        id: newId,
        focus: sample.focusX != null && sample.focusY != null
          ? { x: sample.focusX, y: sample.focusY }
          : focus ? { x: ((focus.x0 + focus.x1) / 2 / W) * 100, y: ((focus.y0 + focus.y1) / 2 / H) * 100 } : { x: 50, y: 2 },
        chairStyle: sample.chairStyle,
        seatMaterial: sample.seatMaterial,
        seatColor: specPatch.seatColor ?? sample.chairSeatColor ?? spec.seatColor,
        obstacles: spec.suspended ? [] : seatingObstacles(bp.fixtures, bp.canvas),
      })
    : [];
  const drop = new Set(oldRows.map((r) => r.id));
  const at = bp.furniture.findIndex((f) => f.id === zoneId);
  const kept = bp.furniture.filter((f) => !drop.has(f.id)).map((f) => (f.id === zoneId ? next : f));
  const index = kept.findIndex((f) => f.id === zoneId);
  if (at < 0) return bp;
  return { ...bp, furniture: [...kept.slice(0, index + 1), ...rows, ...kept.slice(index + 1)] };
}

/**
 * Place utile pour la copie d’un bloc : un balcon monte d’un étage, un bloc de côté passe en face,
 * un bloc central se pose derrière lui-même en laissant un passage.
 */
export function placeStandCopy(bp: RoomLayoutBlueprint, zone: StandZone): Pick<StandZone, 'x' | 'y' | 'w' | 'h' | 'rotation' | 'stand'> {
  const spec = normalizeStand(zone.stand);
  const { widthM: W, heightM: H } = bp.canvas;
  const nose = standPlanPoint(spec, zone, 0.5, 0, bp.canvas);
  const front = { x: (nose.x / 100) * W, y: (nose.y / 100) * H };
  const angle = zone.rotation ?? 0;
  const put = (next: StandSpec, at: { x: number; y: number }, deg: number) => ({ ...placeStand(next, at, deg, bp.canvas), stand: next });
  if (spec.suspended) {
    const head = balconyHeadroomM({ spec, zone }, { spec, zone }, bp.canvas);
    return put(normalizeStand({ ...spec, baseM: Math.ceil((spec.baseM + 2.4 - head) * 10) / 10 }), front, angle);
  }
  const focus = venueFocusRect(bp);
  const axis = focus ? (focus.x0 + focus.x1) / 2 : W / 2;
  if (Math.abs(front.x - axis) > 2) {
    const twin = put(spec, { x: 2 * axis - front.x, y: front.y }, -angle);
    const placed = { zone: { ...zone, ...twin }, spec };
    if (!standZones(bp).some((z) => !z.stand.suspended && standsOverlap(placed, { zone: z, spec: normalizeStand(z.stand) }, bp.canvas))) return twin;
  }
  const step = spec.rows * spec.rowDepthM + 2;
  return put(
    normalizeStand({ ...spec, baseM: spec.baseM + spec.rows * spec.riseM, ...(spec.shape === 'arc' ? { radiusM: (spec.radiusM ?? 0) + step } : {}) }),
    { x: front.x + Math.sin(angle * RAD) * step, y: front.y + Math.cos(angle * RAD) * step },
    angle,
  );
}

export type StandKindChoice = 'straight' | 'arc' | 'balcony' | 'bleacher';

export const STAND_CHOICE_LABELS: Record<StandKindChoice, string> = {
  straight: 'Gradins droits',
  arc: 'Gradins courbes',
  balcony: 'Balcon',
  bleacher: 'Tribune',
};

/** Tout le bloc tient dans la salle, avec de quoi passer le long des murs. */
function standFits(bp: RoomLayoutBlueprint, zone: Pick<Zone, 'x' | 'y' | 'w' | 'h' | 'rotation'>, spec: StandSpec): boolean {
  const e = standExtentM(spec, zone, bp.canvas);
  return e.x0 > 0.95 && e.y0 > 0.95 && e.x1 < bp.canvas.widthM - 0.95 && e.y1 < bp.canvas.heightM - 0.95;
}

/**
 * Nouveau bloc de places à la taille de la salle, face à la scène. Si l’endroit est déjà pris, il va
 * sur un côté de la scène (ou du terrain), puis derrière le dernier rang : jamais sur un autre bloc
 * tant qu’il reste de la place.
 */
export function createStandZone(bp: RoomLayoutBlueprint, choice: StandKindChoice, base: Omit<Zone, 'x' | 'y' | 'w' | 'h'>): StandZone {
  const { widthM: W, heightM: H } = bp.canvas;
  const focus = venueFocusRect(bp);
  const lowest = standZones(bp).filter((z) => !z.stand.suspended);
  const rowDepthM = choice === 'bleacher' ? 0.8 : 0.95;
  const arc = choice === 'arc' || choice === 'balcony';

  const make = (start: { x: number; y: number }, angle: number, baseM: number, room: number, curved = arc): StandZone => {
    const [ux, uy] = [Math.round(Math.sin(angle * RAD)), Math.round(Math.cos(angle * RAD))];
    const front = { ...start };
    const lengthM = Math.max(4, Math.min(choice === 'bleacher' ? 40 : 30, room));
    const build = () => {
      const behind = ux > 0 ? W - front.x : ux < 0 ? front.x : uy > 0 ? H - front.y : front.y;
      const rows = Math.max(2, Math.min(choice === 'balcony' ? 6 : 14, Math.floor((behind - 1.2) / rowDepthM)));
      const sweepDeg = 60;
      const radiusM = Math.max(3, (lengthM * 0.92) / (sweepDeg * RAD) - (rows * rowDepthM) / 2);
      return normalizeStand({
        shape: curved ? 'arc' : 'straight',
        ...(curved ? { radiusM, sweepDeg } : { lengthM }),
        rows,
        rowDepthM,
        riseM: choice === 'balcony' ? 0.4 : choice === 'bleacher' ? 0.38 : 0.2,
        baseM,
        suspended: choice === 'balcony',
        sections: Math.max(1, Math.round(lengthM / 10)),
        seats: 0,
        finish: choice === 'bleacher' ? 'concrete' : 'carpet',
      });
    };
    let spec = build();
    if (choice !== 'balcony' && focus) {
      // Les bouts d’un gradin courbe avancent vers la scène : on recule jusqu’à ce qu’eux aussi en soient à 3 m.
      const near = standFrontDistanceM(bp, { ...base, ...placeStand(spec, front, angle, bp.canvas), stand: spec }) ?? 3;
      if (near < 3) {
        const behind = ux > 0 ? W - front.x : ux < 0 ? front.x : uy > 0 ? H - front.y : front.y;
        const step = Math.min(3 - near, Math.max(0, behind - 1.2 - 2 * rowDepthM));
        front.x += ux * step;
        front.y += uy * step;
        spec = build();
      }
    }
    const seats = choice === 'bleacher' ? standCapacity(spec) : 0;
    return { ...base, ...placeStand(spec, front, angle, bp.canvas), stand: { ...spec, seats } };
  };

  if (choice === 'balcony') {
    // Au-dessus du dernier tiers du parterre, avec de quoi passer debout dessous.
    const below = lowest[0];
    if (!below) return make({ x: focus ? (focus.x0 + focus.x1) / 2 : W / 2, y: H * 0.62 }, 0, 3.4, W * 0.72);
    const s = normalizeStand(below.stand);
    const p = standPlanPoint(s, below, 0.5, s.rows * s.rowDepthM * 0.66, bp.canvas);
    return make({ x: (p.x / 100) * W, y: (p.y / 100) * H }, 0, s.baseM + s.rows * s.riseM + 3, W * 0.72);
  }

  const baseM = choice === 'bleacher' ? 0.8 : 0;
  const cx = focus ? (focus.x0 + focus.x1) / 2 : W / 2;
  const facing = make({ x: cx, y: (focus ? focus.y1 : H * 0.15) + 3 }, 0, baseM, W * 0.72);
  if (!lowest.length) return facing;
  const free = (z: StandZone) => {
    const spec = normalizeStand(z.stand);
    return standFits(bp, z, spec) && !lowest.some((o) => standsOverlap({ zone: z, spec }, { zone: o, spec: normalizeStand(o.stand) }, bp.canvas));
  };
  const others: StandZone[] = [];
  if (focus) {
    // La scène touche souvent le mur du fond : on garde de quoi passer au bout du bloc.
    const extra = focus.kind === 'field' ? 3 : 0;
    const y0 = Math.max(1.2, focus.y0 - extra);
    const y1 = Math.min(H - 1.2, focus.y1 + extra);
    const cy = (y0 + y1) / 2;
    const side = Math.min(H * 0.72, y1 - y0);
    // Un gradin courbe s’évase vers l’arrière : le long d’un mur, sa version droite passe souvent mieux.
    for (const curved of arc ? [true, false] : [false]) {
      for (const [x, angle, wall] of [[focus.x1 + 3, 90, W - focus.x1], [focus.x0 - 3, -90, focus.x0]]) {
        const depth = Math.min(14 * rowDepthM, Math.max(0, wall - 4.2));
        others.push(make({ x, y: cy }, angle, baseM, curved ? (side - depth / 2) / 0.88 : side, curved));
      }
    }
    if (focus.kind === 'field') others.push(make({ x: cx, y: focus.y0 - 3 }, 180, baseM, W * 0.72));
  }
  // Derrière le dernier rang, à sa hauteur, avec un passage de 1,5 m.
  const back = lowest.map((z) => {
    const s = normalizeStand(z.stand);
    const ys = [0, 0.5, 1].flatMap((u) => [0, s.rows * s.rowDepthM].map((v) => (standPlanPoint(s, z, u, v, bp.canvas).y / 100) * H));
    return { y: Math.max(...ys), top: standTopM(s) };
  }).reduce((m, z) => (z.y > m.y ? z : m));
  if (H - back.y > 1.5 + 2 * rowDepthM + 1.2) others.push(make({ x: cx, y: back.y + 1.5 }, 0, back.top, W * 0.72));
  return [facing, ...others].find(free) ?? facing;
}

/**
 * Change la taille de la salle sans étirer les gradins ni le terrain : ils gardent leurs mètres et
 * restent centrés, puisque leurs marches, leurs rangées et leurs lignes sont à l’échelle.
 */
export function resizeVenueCanvas(bp: RoomLayoutBlueprint, next: { widthM: number; heightM: number }): RoomLayoutBlueprint {
  const { widthM: W, heightM: H } = bp.canvas;
  const canvas = { ...bp.canvas, ...next };
  const placed = (f: Furniture) => (f.kind === 'zone' && Boolean(f.stand || f.sportField)) || (f.kind === 'row' && f.onStand === true);
  if (!bp.furniture.some(placed) || W <= 0 || H <= 0) return { ...bp, canvas };
  const dx = (canvas.widthM - W) / 2;
  const x = (v: number) => (((v / 100) * W + dx) / canvas.widthM) * 100;
  const y = (v: number) => (((v / 100) * H) / canvas.heightM) * 100;
  const r = (v: number) => Math.round(v * 100) / 100;
  return {
    ...bp,
    canvas,
    furniture: bp.furniture.map((f) => {
      if (!placed(f)) return f;
      if (f.kind === 'row') {
        return { ...f, x: r(x(f.x)), y: r(y(f.y)), ...(f.focusX != null && f.focusY != null ? { focusX: r(x(f.focusX)), focusY: r(y(f.focusY)) } : {}) };
      }
      if (f.kind !== 'zone') return f;
      return { ...f, x: r(x(f.x)), y: r(y(f.y)), w: r((f.w * W) / canvas.widthM), h: r((f.h * H) / canvas.heightM) };
    }),
  };
}

export interface SpacingCheck {
  id: 'front' | 'aisle' | 'run' | 'pitch' | 'walls' | 'balcony' | 'ceiling' | 'overlap';
  label: string;
  /** Mesure constatée, prête à lire. */
  value: string;
  /** Repère conseillé. */
  advice: string;
  ok: boolean;
}

const fmt = (m: number) => `${(Math.round(m * 100) / 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} m`;

/** Passages et distances du lieu, mesurés sur le plan. Repères de confort, pas une réglementation. */
export function venueSpacing(bp: RoomLayoutBlueprint): SpacingCheck[] {
  const zones = standZones(bp);
  if (!zones.length) return [];
  const { widthM: W, heightM: H } = bp.canvas;
  const specs = zones.map((z) => ({ zone: z, spec: normalizeStand(z.stand) }));
  const floor = specs.filter((s) => !s.spec.suspended);
  const checks: SpacingCheck[] = [];
  const add = (c: SpacingCheck) => checks.push(c);

  const focus = venueFocusRect(bp);
  if (focus && floor.length) {
    const d = Math.min(...floor.map((s) => standFrontDistanceM(bp, s.zone) ?? Infinity));
    add({ id: 'front', label: focus.kind === 'field' ? 'Du terrain au premier rang' : 'De la scène au premier rang', value: fmt(d), advice: '2 m ou plus', ok: d >= 1.95 });
  }
  const withAisles = specs.filter((s) => s.spec.sections > 1);
  if (withAisles.length) {
    const a = Math.min(...withAisles.map((s) => s.spec.aisleM));
    add({ id: 'aisle', label: 'Largeur des escaliers', value: fmt(a), advice: '1,2 m ou plus', ok: a >= 1.195 });
  }
  const run = Math.max(...specs.map((s) => standSectionSeats(s.spec, s.spec.rows - 1, s.spec.seats > 0 ? undefined : 0.55)));
  add({ id: 'run', label: 'Sièges entre deux escaliers', value: String(run), advice: '32 au plus', ok: run <= 32 });
  const pitch = Math.min(...specs.map((s) => s.spec.rowDepthM));
  add({ id: 'pitch', label: 'Profondeur d’un rang', value: fmt(pitch), advice: '0,8 m ou plus', ok: pitch >= 0.795 });

  if (bp.metadata.showWalls !== false) {
    const o = bp.roomOutline ?? { x: 0, y: 0, w: 100, h: 100 };
    const room = { x0: (o.x / 100) * W, y0: (o.y / 100) * H, x1: ((o.x + o.w) / 100) * W, y1: ((o.y + o.h) / 100) * H };
    const gap = Math.min(...specs.map((s) => {
      const e = standExtentM(s.spec, s.zone, bp.canvas);
      return Math.min(e.x0 - room.x0, room.x1 - e.x1, room.y1 - e.y1, e.y0 - room.y0);
    }));
    add({ id: 'walls', label: 'Passage le long des murs', value: gap < 0 ? `dépasse de ${fmt(-gap)}` : fmt(gap), advice: '1 m ou plus', ok: gap >= 0.95 });
  }
  const ceilingM = bp.metadata.showWalls !== false && bp.walls?.length ? Math.max(...bp.walls.map((w) => w.heightM ?? 0)) : 0;
  if (ceilingM > 0) {
    const over = ceilingM - Math.max(...specs.map((s) => standTopM(s.spec)));
    add({ id: 'ceiling', label: 'Hauteur sous plafond, dernier rang', value: over < 0 ? 'au-dessus du plafond' : fmt(over), advice: '2,3 m ou plus', ok: over >= 2.25 });
  }
  const balconies = specs.filter((s) => s.spec.suspended);
  if (balconies.length && floor.length) {
    const head = Math.min(...balconies.flatMap((b) => floor.map((f) => balconyHeadroomM(b, f, bp.canvas))));
    if (Number.isFinite(head)) {
      add({ id: 'balcony', label: 'Hauteur libre sous le balcon', value: fmt(Math.max(0, head)), advice: '2,2 m ou plus', ok: head >= 2.15 });
    }
  }
  const clash = floor.flatMap((a, i) => floor.slice(i + 1).filter((b) => standsOverlap(a, b, bp.canvas)).map((b) => `${a.zone.label} et ${b.zone.label}`));
  if (floor.length > 1) {
    add({ id: 'overlap', label: 'Blocs séparés', value: clash.length ? clash[0] : 'oui', advice: 'aucun bloc sur un autre', ok: clash.length === 0 });
  }
  return checks;
}

type Placed = { zone: StandZone; spec: StandSpec };

/** Deux gradins posés au sol se recouvrent (en ignorant les bords qui se touchent). */
function standsOverlap(a: Placed, b: Placed, canvas: RoomLayoutBlueprint['canvas']): boolean {
  const inside = (p: Placed, q: Placed) => {
    for (let i = 1; i < 12; i += 1) {
      for (let k = 1; k < 6; k += 1) {
        const point = standPlanPoint(p.spec, p.zone, i / 12, (k / 6) * p.spec.rows * p.spec.rowDepthM, canvas);
        if (standSpotAt(q.spec, q.zone, point, canvas)) return true;
      }
    }
    return false;
  };
  return inside(a, b) || inside(b, a);
}
