/**
 * Grandes salles importées (théâtre, amphithéâtre, aréna, stade).
 *
 * L’IA ne dessine pas chaque rang : elle compte. Elle rend des blocs de gradins (« 26 rangs de
 * 46 fauteuils en 3 blocs, courbés vers la scène ») et ce module les construit aux vraies cotes :
 * structure en marches, escaliers, balcons suspendus, et rangées réservables ou tribunes.
 *
 * Module pur, testé avec `node --test`.
 */
import type { RoomLayoutBlueprint, ChairStyle, SeatMaterial } from './roomLayoutUtils.ts';
import { ROW_SEAT_MAX, concentricRowCurvePercent } from './roomAmphitheaterGeom.ts';
import { SPORT_FIELDS, isRoundField, isSportFieldKind, ovalOf, type SportFieldKind } from './roomSportField.ts';
import {
  STAND_ROWS_MAX,
  STAND_SECTIONS_MAX,
  STAND_SEAT_PITCH_M,
  benchHeightM,
  benchSpanM,
  normalizeStand,
  placeStand,
  standAisles,
  standCapacity,
  standDepthM,
  standExtentM,
  standFrame,
  standPlanPoint,
  standRowLengthM,
  standRowY,
  standSectionSpan,
  type StandFinish,
  type StandSeating,
  type StandSpec,
} from './roomStands.ts';

export type RoomPlanVenueType = 'room' | 'hall' | 'theatre' | 'amphitheatre' | 'arena' | 'stadium';
export type RoomPlanSeatingSide = 'top' | 'right' | 'bottom' | 'left' | 'all';

/** Gradins comptés par l’IA sur les images. */
export interface RoomPlanSeatingBlock {
  name: string;
  /** Côté du plan où ces places se trouvent, vu de la scène ou du terrain ; « all » : tout autour. */
  side: RoomPlanSeatingSide;
  /** Courbure de l’ensemble : 0 = rangs droits, 180 = demi-cercle. */
  arcDeg: number;
  rows: number;
  /** Fauteuils d’un rang moyen, tous blocs réunis. */
  seatsPerRow: number;
  sections: number;
  /** Distance au sol entre la scène (ou le terrain) et le premier rang (m). */
  firstRowM: number;
  /** Hauteur du premier rang au-dessus du sol (m). */
  baseM: number;
  rowDepthM: number;
  riseM: number;
  /** Balcon ou anneau supérieur : on passe dessous. */
  balcony?: boolean;
  seats?: number;
  color?: string;
  chairStyle?: string;
  seatMaterial?: string;
  /** Fauteuils, places à pupitre (amphi, hémicycle) ou bancs continus. */
  seatType?: StandSeating;
  /** Matière des marches. */
  finish?: StandFinish;
  certainty?: number;
  doubt?: string;
  frames?: number[];
}

/** Le lieu lui-même. */
export interface RoomPlanVenue {
  type: RoomPlanVenueType;
  name?: string;
  capacity?: number;
  /** Dite par la personne, connue du public pour ce lieu, ou comptée sur les images. */
  capacitySource?: 'said' | 'known' | 'counted';
  openAir?: boolean;
  /** Aucune image de l’intérieur : gradins reconstitués, à vérifier. */
  exteriorOnly?: boolean;
  field?: string;
  fieldColor?: string;
}

type Canvas = { widthM: number; heightM: number };
type Zone = Extract<RoomLayoutBlueprint['furniture'][number], { kind: 'zone' }>;
type Row = Extract<RoomLayoutBlueprint['furniture'][number], { kind: 'row' }>;
type Box = { x: number; y: number; w: number; h: number };

/** Au-delà, les places sont dessinées par tribune : on ne vend pas un stade fauteuil par fauteuil. */
export const ROW_VENUE_SEATS_MAX = 3600;
/** Largeur d’un fauteuil de salle (m), celle des rangées de l’éditeur. */
const THEATRE_SEAT_M = 0.55;
/** Passage libre entre les gradins et les murs. */
const WALL_GAP_M = 1.2;
export const VENUE_SIDE_MAX_M = 320;
const SECTION_SEATS_MAX = 30;

const SIDE_ANGLE: Record<Exclude<RoomPlanSeatingSide, 'all'>, number> = { bottom: 0, right: 90, top: 180, left: -90 };
const RAD = Math.PI / 180;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const round1 = (v: number) => Math.round(v * 10) / 10;

export const blockSeats = (b: Pick<RoomPlanSeatingBlock, 'rows' | 'seatsPerRow' | 'seats'>) =>
  Math.max(0, Math.round(b.seats ?? b.rows * b.seatsPerRow));
export const seatingTotal = (blocks: readonly RoomPlanSeatingBlock[] | undefined) =>
  (blocks ?? []).reduce((n, b) => n + blockSeats(b), 0);

/** Matière des marches : relevée, sinon celle qui va avec les places. */
function finishOf(block: RoomPlanSeatingBlock, venue: RoomPlanVenue | undefined, outdoor: boolean): StandFinish {
  if (block.finish) return block.finish;
  if (block.seatType === 'bench') return venue?.openAir ? 'stone' : 'wood';
  return outdoor || block.seatType === 'desk' ? 'concrete' : 'carpet';
}

/** Un morceau de gradin prêt à poser. */
export interface SeatingPiece {
  block: RoomPlanSeatingBlock;
  name: string;
  spec: StandSpec;
  /** Nez du premier rang au milieu (m depuis le coin haut-gauche) et direction d’éloignement. */
  front: { x: number; y: number };
  angleDeg: number;
}

export interface SeatingPlan {
  canvas: Canvas;
  /** La salle a dû être agrandie pour contenir les rangs comptés. */
  enlarged: boolean;
  /** Décalage (m) du contenu quand la salle grandit. */
  shift: { x: number; y: number };
  pieces: SeatingPiece[];
  field: { kind: SportFieldKind; box: Box; rotation: number; color?: string } | null;
  /** Places réservables une à une (rangées), ou tribunes à placement par bloc. */
  bookable: boolean;
  seats: number;
}

function sectionsFor(seatsPerRow: number, wanted: number): number {
  return clamp(Math.max(Math.round(wanted) || 1, Math.ceil(seatsPerRow / SECTION_SEATS_MAX)), 1, STAND_SECTIONS_MAX);
}

/** Gradin face à une scène : droit, en éventail ou en demi-cercle, aux cotes des fauteuils. */
export function stageBlockSpec(block: RoomPlanSeatingBlock, seatM = THEATRE_SEAT_M, finish: StandFinish = finishOf(block, undefined, false)): StandSpec {
  const aisleM = 1.2;
  const sections = sectionsFor(block.seatsPerRow, block.sections);
  const lengthM = block.seatsPerRow * seatM + (sections - 1) * aisleM + 0.3;
  const base = {
    rows: block.rows,
    rowDepthM: block.rowDepthM,
    riseM: block.riseM,
    baseM: block.baseM,
    suspended: block.balcony,
    sections,
    aisleM,
    seats: 0,
    seatColor: block.color,
    seating: block.seatType,
    finish,
  };
  if (block.arcDeg < 12) return normalizeStand({ ...base, shape: 'straight', lengthM });
  const depth = block.rows * block.rowDepthM;
  // Même développé au rang moyen : le rayon découle de l’angle ; trop serré, l’angle diminue.
  const mean = Math.max(lengthM / (block.arcDeg * RAD), depth / 2 + 2.5);
  return normalizeStand({ ...base, shape: 'arc', radiusM: mean - depth / 2, sweepDeg: (lengthM / mean) / RAD });
}

const SIDE_NAMES: Record<string, string> = { '0': 'Sud', '90': 'Est', '180': 'Nord', '-90': 'Ouest', '45': 'Sud-Est', '135': 'Nord-Est', '-135': 'Nord-Ouest', '-45': 'Sud-Ouest' };

type RingField = { widthM: number; lengthM: number; cornerM: number; oval?: boolean; /** Piste ronde : pas de virages comme dans un stade. */ round?: boolean };

/** Anneau de gradins autour d’un terrain, d’une arène ou d’une scène centrale, qui suit son contour. */
function ringPieces(
  block: RoomPlanSeatingBlock,
  field: RingField,
  center: { x: number; y: number },
  turned: boolean,
  finish: StandFinish,
  seatM = STAND_SEAT_PITCH_M,
): SeatingPiece[] {
  const gap = Math.max(block.firstRowM, 1.5);
  const halfX = (turned ? field.lengthM : field.widthM) / 2;
  const halfY = (turned ? field.widthM : field.lengthM) / 2;
  // Sans piste, les virages gardent un rayon serré, comme dans un stade de football.
  const corner = Math.min(field.cornerM || Math.min(halfX, halfY) * 0.28, halfX, halfY);
  const straightX = 2 * (halfX - corner);
  const straightY = 2 * (halfY - corner);
  const radius = corner + gap;
  const base = {
    rows: block.rows, rowDepthM: block.rowDepthM, riseM: block.riseM, baseM: block.baseM,
    suspended: block.balcony, aisleM: 1.2, seatColor: block.color, seating: block.seatType, finish, seats: 0,
  };
  const make = (spec: Partial<StandSpec>, front: { x: number; y: number }, angleDeg: number, curve?: string): SeatingPiece => {
    const first = normalizeStand({ ...base, ...spec });
    // Un escalier tous les 24 sièges environ, au rang moyen.
    const sections = clamp(Math.round(standRowLengthM(first, first.rows / 2) / (24 * seatM + 1.2)), 1, STAND_SECTIONS_MAX);
    const bend = spec.shape === 'arc';
    const word = curve ?? (!bend ? 'Tribune' : field.round ? 'Gradin' : field.cornerM ? 'Virage' : 'Angle');
    const suffix = block.name === 'Gradins' ? '' : ` · ${block.name}`;
    return { block, name: `${word} ${SIDE_NAMES[String(angleDeg)] ?? ''}${suffix}`, spec: { ...first, sections }, front, angleDeg };
  };
  const out: SeatingPiece[] = [];
  if (field.oval) {
    // Quatre arcs de mêmes centres que l’arène : ils se raccordent sans angle, comme à El Jem.
    const o = ovalOf(field.widthM, field.lengthM);
    const add = (angle: number, radiusM: number, halfDeg: number, offsetM: number) => {
      const a = angle * RAD;
      out.push(make(
        { shape: 'arc', radiusM: radiusM + gap, sweepDeg: 2 * halfDeg },
        { x: center.x + Math.sin(a) * (offsetM + radiusM + gap), y: center.y + Math.cos(a) * (offsetM + radiusM + gap) },
        angle,
        'Gradin',
      ));
    };
    const [ends, flanks] = turned ? [[90, -90], [0, 180]] : [[0, 180], [90, -90]];
    ends.forEach((angle) => add(angle, o.endRadiusM, o.endHalfDeg, o.endOffsetM));
    flanks.forEach((angle) => add(angle, o.sideRadiusM, o.sideHalfDeg, -o.sideOffsetM));
    return out;
  }
  const cx = halfX - corner;
  const cy = halfY - corner;
  if (straightX > 1) {
    for (const [angle, s] of [[0, 1], [180, -1]] as const) out.push(make({ shape: 'straight', lengthM: straightX }, { x: center.x, y: center.y + s * (halfY + gap) }, angle));
  }
  if (straightY > 1) {
    for (const [angle, s] of [[90, 1], [-90, -1]] as const) out.push(make({ shape: 'straight', lengthM: straightY }, { x: center.x + s * (halfX + gap), y: center.y }, angle));
  }
  const bend = (angle: number, sweepDeg: number, x: number, y: number) => out.push(make(
    { shape: 'arc', radiusM: radius, sweepDeg },
    { x: center.x + x + radius * Math.sin(angle * RAD), y: center.y + y + radius * Math.cos(angle * RAD) },
    angle,
  ));
  if (straightX <= 1 && straightY <= 1) {
    bend(0, 180, 0, 0);
    bend(180, 180, 0, 0);
  } else if (straightX <= 1) {
    bend(0, 180, 0, cy);
    bend(180, 180, 0, -cy);
  } else if (straightY <= 1) {
    bend(90, 180, cx, 0);
    bend(-90, 180, -cx, 0);
  } else {
    bend(45, 90, cx, cy);
    bend(135, 90, cx, -cy);
    bend(-135, 90, -cx, -cy);
    bend(-45, 90, -cx, cy);
  }
  return out;
}

/** Théâtre antique : un éventail de même centre que l’orchestre, plus ouvert qu’un demi-cercle. */
function theatreFanPiece(block: RoomPlanSeatingBlock, radiusM: number, center: { x: number; y: number }, finish: StandFinish): SeatingPiece {
  const angleDeg = block.side === 'all' ? 0 : SIDE_ANGLE[block.side];
  const radius = radiusM + Math.max(block.firstRowM, 0.8);
  const spec = normalizeStand({
    shape: 'arc', radiusM: radius, sweepDeg: clamp(block.arcDeg || 180, 60, 250),
    rows: block.rows, rowDepthM: block.rowDepthM, riseM: block.riseM, baseM: block.baseM, suspended: block.balcony,
    sections: clamp(block.sections, 1, STAND_SECTIONS_MAX), aisleM: 1, seats: 0, seatColor: block.color, seating: block.seatType, finish,
  });
  return { block, name: block.name, spec, front: { x: center.x + Math.sin(angleDeg * RAD) * radius, y: center.y + Math.cos(angleDeg * RAD) * radius }, angleDeg };
}

/** Bornes de bon sens : l’IA peut se tromper d’un zéro, pas l’éditeur. */
export function sanitizeSeatingBlock(raw: RoomPlanSeatingBlock): RoomPlanSeatingBlock {
  const n = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const sides = ['top', 'right', 'bottom', 'left', 'all'];
  return {
    ...raw,
    name: (raw.name || 'Gradins').slice(0, 60),
    side: sides.includes(raw.side) ? raw.side : 'bottom',
    arcDeg: clamp(n(raw.arcDeg, 0), 0, 240),
    rows: Math.round(clamp(n(raw.rows, 1), 1, STAND_ROWS_MAX)),
    seatsPerRow: Math.round(clamp(n(raw.seatsPerRow, 20), 2, 4000)),
    sections: Math.round(clamp(n(raw.sections, 1), 1, STAND_SECTIONS_MAX)),
    firstRowM: clamp(n(raw.firstRowM, 3), 0, 120),
    baseM: clamp(n(raw.baseM, 0), 0, 50),
    rowDepthM: clamp(n(raw.rowDepthM, 0.9), 0.7, 1.5),
    riseM: clamp(n(raw.riseM, 0), 0, 0.65),
  };
}

/** Amphithéâtre de plein air entouré de gradins, sans terrain relevé : c’est une arène. */
function venueField(venue: RoomPlanVenue | undefined, blocks: readonly RoomPlanSeatingBlock[], hasStage: boolean): SportFieldKind | null {
  if (isSportFieldKind(venue?.field)) return venue.field;
  if (venue?.type !== 'amphitheatre' || !venue.openAir || hasStage) return null;
  if (blocks.some((b) => b.side === 'all')) return 'sandArena';
  return blocks.some((b) => b.seatType === 'bench' && b.arcDeg >= 150) ? 'orchestra' : null;
}

/** Passage gardé entre les bouts d’un gradin courbe et la scène. */
const STAGE_GAP_M = 1;

/**
 * Un hémicycle se referme sur la scène : ses bouts passeraient dessous. On recule alors les blocs de
 * ce côté, ensemble, jusqu’à laisser un passage ; l’estrade se retrouve sur le diamètre.
 */
function clearStage(pieces: SeatingPiece[], stage: { x: number; y: number; w: number; h: number }, canvas: Canvas): SeatingPiece[] {
  const back = new Map<number, number>();
  for (const p of pieces) {
    if (p.block.side === 'all' || p.spec.shape !== 'arc' || p.spec.suspended) continue;
    const zone = placeStand(p.spec, p.front, p.angleDeg, canvas);
    const depth = standDepthM(p.spec);
    const edge = [...Array.from({ length: 21 }, (_, i) => [i / 20, 0]), ...Array.from({ length: 12 }, (_, i) => (i + 1) / 12).flatMap((r) => [[0, r * depth], [1, r * depth]])]
      .map(([u, r]) => { const q = standPlanPoint(p.spec, zone, u, r, canvas); return { x: (q.x / 100) * canvas.widthM, y: (q.y / 100) * canvas.heightM }; });
    const [ux, uy] = [Math.sin(p.angleDeg * RAD), Math.cos(p.angleDeg * RAD)];
    const near = (step: number) => Math.min(...edge.map((e) => {
      const [x, y] = [e.x + ux * step, e.y + uy * step];
      return Math.hypot(Math.max(stage.x - x, 0, x - stage.x - stage.w), Math.max(stage.y - y, 0, y - stage.y - stage.h));
    }));
    const wanted = Math.min(STAGE_GAP_M, p.block.firstRowM) - 0.01;
    let step = 0;
    while (step < 40 && near(step) < wanted) step += 0.1;
    if (step > 0) back.set(p.angleDeg, Math.max(back.get(p.angleDeg) ?? 0, step));
  }
  if (!back.size) return pieces;
  return pieces.map((p) => {
    const step = p.block.side === 'all' ? 0 : back.get(p.angleDeg) ?? 0;
    return step ? { ...p, front: { x: p.front.x + Math.sin(p.angleDeg * RAD) * step, y: p.front.y + Math.cos(p.angleDeg * RAD) * step } } : p;
  });
}

/**
 * Calcule où vont les gradins, en mètres, et la taille de salle qu’il leur faut.
 * `stage` est l’emprise de la scène en % ; sans scène ni terrain, les rangs regardent le haut du plan.
 */
export function planSeating(input: {
  canvas: Canvas;
  seating: readonly RoomPlanSeatingBlock[];
  venue?: RoomPlanVenue;
  stage?: Box | null;
  /** Taille donnée par la personne : les gradins s’y adaptent au lieu d’agrandir la salle. */
  fixedSize?: boolean;
  /** Terrain déjà posé : sa longueur suit-elle la largeur du plan ? Sinon, le plus grand côté décide. */
  turned?: boolean;
}): SeatingPlan {
  const { venue, stage } = input;
  let canvas = { ...input.canvas };
  let blocks = input.seating.map(sanitizeSeatingBlock);
  const fieldKind = venueField(venue, blocks, Boolean(stage));
  const field = fieldKind ? SPORT_FIELDS[fieldKind] : null;
  const round = Boolean(fieldKind && isRoundField(fieldKind));
  const turned = field ? input.turned ?? canvas.widthM > canvas.heightM : false;

  const center = { x: canvas.widthM / 2, y: canvas.heightM / 2 };
  const stageM = stage
    ? { x: (stage.x / 100) * canvas.widthM, y: (stage.y / 100) * canvas.heightM, w: (stage.w / 100) * canvas.widthM, h: (stage.h / 100) * canvas.heightM }
    : { x: canvas.widthM * 0.3, y: 0, w: canvas.widthM * 0.4, h: Math.min(2, canvas.heightM * 0.1) };

  const capacity = venue?.capacity && venue.capacity > 0 ? venue.capacity : null;
  const pose = (list: RoomPlanSeatingBlock[]): SeatingPiece[] => list.flatMap((block): SeatingPiece[] => {
    const finish = finishOf(block, venue, Boolean(field));
    if (field && block.side === 'all') return ringPieces(block, { ...field, round, oval: fieldKind === 'sandArena' }, center, turned, finish);
    if (field && round && fieldKind !== 'sandArena' && block.arcDeg >= 60) return [theatreFanPiece(block, field.widthM / 2, center, finish)];
    const around = field
      ? {
          x: center.x - (turned ? field.lengthM : field.widthM) / 2,
          y: center.y - (turned ? field.widthM : field.lengthM) / 2,
          w: turned ? field.lengthM : field.widthM,
          h: turned ? field.widthM : field.lengthM,
        }
      : stageM;
    const mid = { x: around.x + around.w / 2, y: around.y + around.h / 2 };
    // Scène centrale entourée de public (ring, défilé, concert) : un anneau qui en suit le contour.
    if (block.side === 'all') return ringPieces(block, { widthM: around.w, lengthM: around.h, cornerM: 0 }, mid, false, finish, THEATRE_SEAT_M);
    const angleDeg = SIDE_ANGLE[block.side];
    const spec = stageBlockSpec(block, field ? STAND_SEAT_PITCH_M : THEATRE_SEAT_M, finish);
    const reach = (block.side === 'bottom' || block.side === 'top' ? around.h : around.w) / 2 + block.firstRowM;
    return [{
      block,
      name: block.name,
      spec,
      front: { x: mid.x + Math.sin(angleDeg * RAD) * reach, y: mid.y + Math.cos(angleDeg * RAD) * reach },
      angleDeg,
    }];
  });
  const build = (list: RoomPlanSeatingBlock[]) => (field ? pose(list) : clearStage(pose(list), stageM, canvas));

  // Capacité connue (« 80 000 places ») : elle vaut mieux qu’un nombre de rangs lu de loin.
  const ring = blocks.some((b) => b.side === 'all') || round;
  if (ring && capacity) {
    // Places vendues une à une : largeur d’un fauteuil. Sinon, celle du siège de tribune ou du banc.
    const pitch = (!field || round) && capacity <= ROW_VENUE_SEATS_MAX ? THEATRE_SEAT_M : undefined;
    for (let pass = 0; pass < 4; pass += 1) {
      const now = build(blocks).reduce((n, p) => n + standCapacity(p.spec, pitch), 0);
      const ratio = capacity / Math.max(1, now);
      if (ratio > 0.97 && ratio < 1.03) break;
      const next = blocks.map((b) => ({ ...b, rows: clamp(Math.round(b.rows * ratio), 3, STAND_ROWS_MAX) }));
      // Plus de rangs en bas : l’anneau supérieur recule d’autant pour ne pas les recouvrir entièrement.
      next.forEach((b, i) => {
        if (round && i > 0 && !b.balcony) {
          // Gradins continus : le palier entre deux étages garde sa largeur et sa hauteur.
          const [was, low, own] = [blocks[i - 1], next[i - 1], blocks[i]];
          b.firstRowM = round1(low.firstRowM + low.rows * low.rowDepthM + (own.firstRowM - was.firstRowM - was.rows * was.rowDepthM));
          b.baseM = round1(Math.max(0, low.baseM + low.rows * low.riseM + (own.baseM - was.baseM - was.rows * was.riseM)));
        } else if (i > 0 && b.balcony) b.firstRowM = round1(blocks[i].firstRowM * Math.min(1.6, Math.max(0.6, ratio)));
      });
      blocks = next;
    }
  } else if (!field && capacity) {
    // On compare à ce que les gradins dessinés offrent vraiment, escaliers déduits.
    for (let pass = 0; pass < 6; pass += 1) {
      const now = build(blocks).reduce((n, p) => n + standCapacity(p.spec, THEATRE_SEAT_M), 0);
      const ratio = capacity / Math.max(1, now);
      if (Math.abs(ratio - 1) < 0.012) break;
      // Grand écart : on répartit entre la largeur et la profondeur ; petit écart : la largeur seule.
      const wide = Math.abs(ratio - 1) > 0.15 ? clamp(Math.sqrt(ratio), 0.7, 1.4) : ratio;
      blocks = blocks.map((b) => {
        const seatsPerRow = Math.max(4, Math.round(b.seatsPerRow * wide));
        const rows = Math.round((b.rows * b.seatsPerRow * ratio) / seatsPerRow);
        return { ...b, seats: undefined, seatsPerRow, rows: clamp(rows, 1, STAND_ROWS_MAX) };
      });
    }
  }

  let pieces = build(blocks);
  const extent = (list: SeatingPiece[]) => {
    const boxes = list.map((p) => standExtentM(p.spec, placeStand(p.spec, p.front, p.angleDeg, canvas), canvas));
    if (field) {
      const w = (turned ? field.lengthM : field.widthM) / 2;
      const h = (turned ? field.widthM : field.lengthM) / 2;
      boxes.push({ x0: center.x - w, y0: center.y - h, x1: center.x + w, y1: center.y + h });
    }
    return {
      x0: Math.min(...boxes.map((b) => b.x0)), y0: Math.min(...boxes.map((b) => b.y0)),
      x1: Math.max(...boxes.map((b) => b.x1)), y1: Math.max(...boxes.map((b) => b.y1)),
    };
  };

  let shift = { x: 0, y: 0 };
  let enlarged = false;
  if (pieces.length) {
    if (input.fixedSize && !field) {
      // Taille imposée : on retire des rangs ou des fauteuils jusqu’à tenir entre les murs.
      for (let pass = 0; pass < 40; pass += 1) {
        const e = extent(pieces);
        const over = Math.max(-e.x0, e.x1 - canvas.widthM);
        const deep = Math.max(-e.y0, e.y1 - canvas.heightM);
        if (over <= 0.05 && deep <= 0.05) break;
        blocks = blocks.map((b) => ({
          ...b,
          seats: undefined,
          seatsPerRow: over > 0.05 ? Math.max(4, Math.floor(b.seatsPerRow * 0.95)) : b.seatsPerRow,
          rows: deep > 0.05 || (over > 0.05 && b.side === 'all') ? Math.max(1, b.rows - 1) : b.rows,
        }));
        pieces = build(blocks);
      }
    } else {
      const e = extent(pieces);
      const margin = field ? 3 : WALL_GAP_M;
      // La scène reste au milieu : on s’élargit d’autant des deux côtés.
      const side = Math.max(0, margin - e.x0, e.x1 + margin - canvas.widthM);
      const front = Math.max(0, (field ? margin : 0) - e.y0);
      const back = Math.max(0, e.y1 + margin - canvas.heightM);
      const next = {
        widthM: clamp(Math.ceil((canvas.widthM + 2 * side) * 2) / 2, canvas.widthM, VENUE_SIDE_MAX_M),
        heightM: clamp(Math.ceil((canvas.heightM + front + back) * 2) / 2, canvas.heightM, VENUE_SIDE_MAX_M),
      };
      enlarged = next.widthM > canvas.widthM + 0.05 || next.heightM > canvas.heightM + 0.05;
      if (enlarged) {
        shift = { x: (next.widthM - canvas.widthM) / 2, y: front };
        pieces = pieces.map((p) => ({ ...p, front: { x: p.front.x + shift.x, y: p.front.y + shift.y } }));
        canvas = next;
      }
    }
  }

  pieces = liftBalconies(pieces, canvas);
  if (round && venue?.openAir) {
    // Dos du dernier étage : un théâtre grec s’adosse à la colline, une arène romaine montre ses arcades.
    const last = pieces.reduce((m, p) => Math.max(m, p.block.firstRowM), 0);
    const outside = fieldKind === 'orchestra' ? 'hill' as const : fieldKind === 'sandArena' ? 'arcade' as const : null;
    if (outside) pieces = pieces.map((p) => (p.block.firstRowM >= last && !p.spec.suspended ? { ...p, spec: { ...p.spec, outside } } : p));
  }
  const theatreSeats = pieces.reduce((n, p) => n + standCapacity(p.spec, THEATRE_SEAT_M), 0);
  // Un petit théâtre de verdure ou un cirque se vend place par place ; un terrain de sport, par tribune.
  const bookable = (!field || round) && theatreSeats <= ROW_VENUE_SEATS_MAX;
  if (!bookable) {
    const raw = pieces.map((p) => standCapacity(p.spec));
    const sum = raw.reduce((a, b) => a + b, 0);
    // À quelques places près, on affiche la capacité connue plutôt que celle du dessin.
    const scale = capacity && sum > 0 && Math.abs(capacity / sum - 1) < 0.12 ? capacity / sum : 1;
    let left = Math.round(sum * scale);
    pieces = pieces.map((p, i) => {
      const seats = i === pieces.length - 1 ? left : Math.round(raw[i] * scale);
      left -= seats;
      return { ...p, spec: { ...p.spec, seats: Math.max(0, seats) } };
    });
  }
  const seats = bookable ? theatreSeats : pieces.reduce((n, p) => n + p.spec.seats, 0);
  const middle = { x: center.x + shift.x, y: center.y + shift.y };
  return {
    canvas,
    enlarged,
    shift,
    pieces,
    field: field && fieldKind
      ? {
          kind: fieldKind,
          rotation: turned ? 90 : 0,
          color: venue?.fieldColor,
          box: {
            x: ((middle.x - field.widthM / 2) / canvas.widthM) * 100,
            y: ((middle.y - field.lengthM / 2) / canvas.heightM) * 100,
            w: (field.widthM / canvas.widthM) * 100,
            h: (field.lengthM / canvas.heightM) * 100,
          },
        }
      : null,
    bookable,
    seats,
  };
}

/** Rectangle du plan en mètres. */
export type BoxM = { x0: number; y0: number; x1: number; y1: number };

/** Suites de places libres : [première place, nombre]. */
function freeRuns(free: readonly boolean[]): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  free.forEach((ok, i) => {
    const last = out[out.length - 1];
    if (!ok) return;
    if (last && last[0] + last[1] === i) last[1] += 1;
    else out.push([i, 1]);
  });
  return out;
}

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const rowCode = (i: number) => (i < LETTERS.length ? LETTERS[i] : `${LETTERS[Math.floor(i / LETTERS.length) - 1] ?? 'Z'}${LETTERS[i % LETTERS.length]}`);

/**
 * Rangées de fauteuils posées sur un gradin : un rang par marche et par bloc, tourné vers le
 * centre de courbure, avec les vraies hauteurs. Les sièges restent réservables un à un.
 */
export function standSeatRows(
  spec: StandSpec,
  zone: Pick<Zone, 'x' | 'y' | 'w' | 'h' | 'rotation' | 'label' | 'groupId' | 'storyId'>,
  canvas: Canvas,
  opts: {
    id: () => string;
    focus: { x: number; y: number };
    chairStyle?: ChairStyle;
    seatMaterial?: SeatMaterial;
    seatColor?: string;
    firstRow?: number;
    /** Poteaux, régie… au milieu du public : les fauteuils s’arrêtent de part et d’autre. */
    obstacles?: readonly BoxM[];
  },
): Row[] {
  const rows: Row[] = [];
  const first = opts.firstRow ?? 0;
  const bench = spec.seating === 'bench' ? benchSpanM(spec) : null;
  for (let k = 0; k < spec.rows; k += 1) {
    const lengthM = standRowLengthM(spec, k);
    const code = rowCode(first + k);
    for (let s = 0; s < spec.sections; s += 1) {
      const [from, to] = standSectionSpan(spec, s, lengthM);
      const total = Math.min(ROW_SEAT_MAX, Math.floor(((to - from) * lengthM) / THEATRE_SEAT_M + 1e-6));
      // Dossier au fond de la marche : le siège se place à 0,6 de la profondeur, le passage devant.
      const seatR = bench ? k * spec.rowDepthM + (bench[0] + bench[1]) / 2 : (k + 0.62) * spec.rowDepthM;
      const seatU = THEATRE_SEAT_M / lengthM;
      const start = (from + to) / 2 - (total * seatU) / 2;
      const free = Array.from({ length: Math.max(0, total) }, (_, i) => {
        if (!opts.obstacles?.length) return true;
        const p = standPlanPoint(spec, zone, start + (i + 0.5) * seatU, seatR, canvas);
        const x = (p.x / 100) * canvas.widthM;
        const y = (p.y / 100) * canvas.heightM;
        return !opts.obstacles.some((o) => x > o.x0 - 0.35 && x < o.x1 + 0.35 && y > o.y0 - 0.55 && y < o.y1 + 0.55);
      });
      freeRuns(free).forEach(([i0, seatCount], part) => {
        if (seatCount < 2) return;
        const at = standPlanPoint(spec, zone, start + (i0 + seatCount / 2) * seatU, seatR, canvas);
        const radius = (spec.radiusM ?? 0) + seatR;
        const suffix = part > 0 ? String.fromCharCode(97 + part) : '';
        const name = `${spec.sections > 1 ? `${code} bloc ${s + 1}` : code}${suffix ? ` ${suffix}` : ''}`;
        rows.push({
          id: opts.id(),
          kind: 'row',
          label: `${zone.label} · Rang ${name}`,
          rowName: `Rang ${code}${spec.sections > 1 ? s + 1 : ''}${suffix}`,
          seatCount,
          chairType: 'THEATER',
          chairStyle: opts.chairStyle ?? 'cinema',
          seatMaterial: opts.seatMaterial ?? 'velvet',
          ...(opts.seatColor ? { chairSeatColor: opts.seatColor } : {}),
          tier: k,
          x: Math.round(at.x * 100) / 100,
          y: Math.round(at.y * 100) / 100,
          rotation: Math.round(at.angleDeg * 100) / 100,
          // Sous 2 %, l’éditeur lirait la valeur comme un ancien coefficient.
          curve: spec.shape === 'arc' ? Math.max(2, concentricRowCurvePercent(radius, THEATRE_SEAT_M)) : 0,
          aisleSplit: false,
          elevationM: Math.round(standRowY(spec, k) * 100) / 100,
          focusX: opts.focus.x,
          focusY: opts.focus.y,
          showSeatNumbers: true,
          onStand: true,
          ...(bench ? { benchM: benchHeightM(spec) } : {}),
          groupId: zone.groupId,
          storyId: zone.storyId,
        });
      });
    }
  }
  return rows;
}

/** Position d’un point du plan sur un gradin : rang et place le long du rang ; null s’il est à côté. */
export function standSpotAt(
  spec: StandSpec,
  zone: Pick<Zone, 'x' | 'y' | 'w' | 'h' | 'rotation'>,
  point: { x: number; y: number },
  canvas: Canvas,
): { row: number; floorM: number } | null {
  const cx = ((zone.x + zone.w / 2) / 100) * canvas.widthM;
  const cy = ((zone.y + zone.h / 2) / 100) * canvas.heightM;
  const dx = (point.x / 100) * canvas.widthM - cx;
  const dy = (point.y / 100) * canvas.heightM - cy;
  const rot = (zone.rotation ?? 0) * RAD;
  const lx = dx * Math.cos(rot) - dy * Math.sin(rot);
  const lz = dx * Math.sin(rot) + dy * Math.cos(rot);
  const { originZ } = standFrame(spec);
  let r: number;
  if (spec.shape === 'straight') {
    if (Math.abs(lx) > (spec.lengthM ?? 12) / 2) return null;
    r = lz - originZ;
  } else {
    if (Math.abs(Math.atan2(lx, lz - originZ)) > ((spec.sweepDeg ?? 90) / 2) * RAD) return null;
    r = Math.hypot(lx, lz - originZ) - (spec.radiusM ?? 12);
  }
  if (r < 0 || r > standDepthM(spec)) return null;
  const row = Math.min(spec.rows - 1, Math.floor(r / spec.rowDepthM));
  return { row, floorM: standRowY(spec, row) };
}

/** Épaisseur du plancher d’un balcon, la même que dans la vue 3D. */
export const balconySlabM = (s: Pick<StandSpec, 'riseM'>) => Math.max(0.3, s.riseM + 0.12);

type PlacedStand = { spec: StandSpec; zone: Pick<Zone, 'x' | 'y' | 'w' | 'h' | 'rotation'> };

/** Hauteur libre la plus faible entre le dessous d’un balcon et le gradin du bas ; ∞ s’ils ne se croisent pas. */
export function balconyHeadroomM(upper: PlacedStand, lower: PlacedStand, canvas: Canvas): number {
  let best = Infinity;
  for (let row = 0; row < upper.spec.rows; row += 1) {
    const under = standRowY(upper.spec, row) - balconySlabM(upper.spec);
    for (let i = 0; i <= 12; i += 1) {
      for (const k of [0, 0.99]) {
        const spot = standSpotAt(lower.spec, lower.zone, standPlanPoint(upper.spec, upper.zone, i / 12, (row + k) * upper.spec.rowDepthM, canvas), canvas);
        if (spot) best = Math.min(best, under - spot.floorM);
      }
    }
  }
  return best;
}

/** Hauteur minimale sous un balcon : on doit pouvoir passer debout entre les rangs. */
const HEADROOM_M = 2.4;

/** Relève les balcons qui toucheraient la tête du public assis dessous. */
function liftBalconies(pieces: SeatingPiece[], canvas: Canvas): SeatingPiece[] {
  const zone = (p: SeatingPiece) => placeStand(p.spec, p.front, p.angleDeg, canvas);
  const floor = pieces.filter((p) => !p.spec.suspended).map((p) => ({ spec: p.spec, zone: zone(p) }));
  if (!floor.length) return pieces;
  // Un anneau se relève d’un seul tenant : même hauteur pour tous les morceaux du même bloc.
  const lift = new Map<RoomPlanSeatingBlock, number>();
  for (const p of pieces) {
    if (!p.spec.suspended) continue;
    const head = Math.min(...floor.map((f) => balconyHeadroomM({ spec: p.spec, zone: zone(p) }, f, canvas)));
    if (head < HEADROOM_M) lift.set(p.block, Math.max(lift.get(p.block) ?? 0, HEADROOM_M - head));
  }
  if (!lift.size) return pieces;
  return pieces.map((p) => {
    const up = lift.get(p.block);
    return up ? { ...p, spec: normalizeStand({ ...p.spec, baseM: Math.ceil((p.spec.baseM + up) * 10) / 10 }) } : p;
  });
}

type DraftPoint = { x: number; y: number };
type DraftItem = DraftPoint & { w?: number; h?: number; kind: string; label?: string };

/** Meubles que l’IA a parfois redessinés alors que les gradins sont comptés à part. */
/** « Tribune du bureau », « estrade du président » : c’est là qu’on parle, pas là qu’on s’assied. */
const SPEAKER_WORDS = /bureau|pr[ée]siden|orateur|conf[ée]renc|prof/i;
const TIER_WORDS = /gradin|tribune|balcon|mezzanine|galerie|estrade du public|rang[ée]e?s?|si[eè]ges|fauteuils du public|parterre|orchestre \(public\)|loge/i;
const FLAT_KINDS = new Set(['carpet', 'decal', 'aisle', 'corridor', 'chandelier', 'curtain', 'arch', 'tent', 'stage', 'podium', 'zone', 'stringLight', 'light', 'balcony', 'wallArt']);

/**
 * Reporte le relevé sur la salle agrandie : les objets gardent leurs mètres, ceux qui touchaient
 * un mur y restent collés, et les murs suivent la nouvelle taille.
 */
export function fitDraftToVenue<
  I extends DraftItem,
  W extends { start: DraftPoint; end: DraftPoint },
  D extends { items: I[]; walls: W[] },
>(draft: D, from: Canvas, plan: Pick<SeatingPlan, 'canvas' | 'shift' | 'enlarged'>): D {
  if (!plan.enlarged) return draft;
  const to = plan.canvas;
  const NEAR_WALL_M = 1.2;
  const place = (startPct: number, sizePct: number, fromM: number, toM: number, shift: number) => {
    const size = (sizePct / 100) * fromM;
    const start = (startPct / 100) * fromM;
    const left = start < NEAR_WALL_M;
    const right = fromM - start - size < NEAR_WALL_M;
    // Objet qui va d’un mur à l’autre (rideau, tapis) : il s’allonge avec la salle.
    if (left && right) return { at: (start / toM) * 100, size: ((toM - start - (fromM - start - size)) / toM) * 100 };
    const at = left ? start : right ? toM - (fromM - start) : start + shift;
    return { at: (at / toM) * 100, size: (size / toM) * 100 };
  };
  const items = draft.items.map((item) => {
    const x = place(item.x, item.w ?? 0, from.widthM, to.widthM, plan.shift.x);
    const y = place(item.y, item.h ?? 0, from.heightM, to.heightM, plan.shift.y);
    return {
      ...item,
      x: x.at,
      y: y.at,
      ...(item.w != null ? { w: x.size } : {}),
      ...(item.h != null ? { h: y.size } : {}),
    };
  });
  return { ...draft, items };
}

/** Rangées, sièges et balcons déjà comptés dans les gradins : on ne les pose pas une seconde fois. */
export function dropCountedSeating<I extends DraftItem>(
  items: readonly I[],
  zones: ReadonlyArray<{ spec: StandSpec; zone: Pick<Zone, 'x' | 'y' | 'w' | 'h' | 'rotation'> }>,
  canvas: Canvas,
): I[] {
  return items.filter((item) => {
    const seat = item.kind === 'row' || item.kind === 'chair';
    if (item.kind === 'balcony') return false;
    const surface = item.kind === 'zone' || item.kind === 'podium' || item.kind === 'stairs';
    const c = { x: item.x + (item.w ?? 0) / 2, y: item.y + (item.h ?? 0) / 2 };
    const onStand = () => zones.some((z) => standSpotAt(z.spec, z.zone, c, canvas));
    const label = item.label ?? '';
    if (surface && TIER_WORDS.test(label)) return item.kind === 'podium' && SPEAKER_WORDS.test(label) && !onStand();
    if (!seat && item.kind !== 'stairs') return true;
    return !onStand();
  });
}

/** Objets debout au milieu du public : les fauteuils leur laissent la place. */
export function seatingObstacles(items: readonly DraftItem[], canvas: Canvas): BoxM[] {
  return items
    .filter((i) => !FLAT_KINDS.has(i.kind) && i.kind !== 'row' && i.kind !== 'chair' && i.kind !== 'door' && i.kind !== 'entrance')
    .map((i) => ({
      x0: (i.x / 100) * canvas.widthM,
      y0: (i.y / 100) * canvas.heightM,
      x1: ((i.x + (i.w ?? 1)) / 100) * canvas.widthM,
      y1: ((i.y + (i.h ?? 1)) / 100) * canvas.heightM,
    }))
    // Une emprise de la taille de la salle n’est pas un obstacle.
    .filter((b) => (b.x1 - b.x0) * (b.y1 - b.y0) < canvas.widthM * canvas.heightM * 0.12);
}

/** Un gradin plat, sans marche ni balcon, n’a pas besoin de structure : les rangées suffisent. */
export const standNeedsStructure = (s: StandSpec) => Boolean(s.suspended) || s.baseM > 0.05 || s.riseM * (s.rows - 1) > 0.1;

export { standAisles, standDepthM };
