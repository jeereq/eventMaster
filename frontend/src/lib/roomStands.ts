/**
 * Tribunes et gradins : une structure en marches, droite ou courbe, posée au sol ou suspendue
 * (balcon, anneau supérieur d’un stade). Elle sert de deux façons :
 * - support de rangées réservables (théâtre, amphithéâtre) : `seats` vaut 0, les fauteuils
 *   sont des rangées ordinaires posées dessus ;
 * - tribune de stade ou d’aréna : `seats` places dessinées par la tribune elle-même, car on n’y
 *   vend pas des dizaines de milliers de fauteuils un par un.
 *
 * Repère local (mètres) : origine au centre de l’emprise, le public regarde vers -z.
 * Module pur, testé avec `node --test`.
 */

export type StandFinish = 'concrete' | 'wood' | 'carpet' | 'stone' | 'grass';
export const STAND_FINISHES: readonly StandFinish[] = ['concrete', 'wood', 'carpet', 'stone', 'grass'];

/** Assise : fauteuils séparés, places derrière un pupitre continu (amphi, hémicycle), ou bancs continus. */
export type StandSeating = 'seat' | 'desk' | 'bench';
export const STAND_SEATING_LABELS: Record<StandSeating, string> = { seat: 'Sièges', desk: 'Sièges et pupitres', bench: 'Bancs' };
/** Dos de l’ensemble : mur plein, colline enherbée (théâtre antique) ou façade à arcades (amphithéâtre romain). */
export type StandOutside = 'wall' | 'hill' | 'arcade';

export interface StandSpec {
  shape: 'straight' | 'arc';
  /** Tribune droite : longueur de façade (m). */
  lengthM?: number;
  /** Tribune courbe : rayon du nez du premier rang (m) et angle balayé (°). */
  radiusM?: number;
  sweepDeg?: number;
  rows: number;
  /** Profondeur d’un rang et hauteur d’une marche (m). */
  rowDepthM: number;
  riseM: number;
  /** Hauteur du plancher du premier rang au-dessus du sol (m). */
  baseM: number;
  /** Balcon ou anneau supérieur : on passe dessous. */
  suspended?: boolean;
  /** Blocs de sièges séparés par des escaliers. */
  sections: number;
  aisleM: number;
  /** Places dessinées par la tribune ; 0 quand les fauteuils sont des rangées posées dessus. */
  seats: number;
  seatColor?: string;
  finish?: StandFinish;
  seating?: StandSeating;
  outside?: StandOutside;
  /** Auvent au-dessus de la tribune. */
  roof?: boolean;
}

export const STAND_ROWS_MAX = 90;
export const STAND_SECTIONS_MAX = 40;
/** Largeur d’une place de tribune (m), et d’un fauteuil de salle posé en rangée. */
export const STAND_SEAT_PITCH_M = 0.5;
/** Place sur un banc continu : on s’y serre davantage que sur un siège. */
export const BENCH_PITCH_M = 0.45;
const pitchOf = (s: Pick<StandSpec, 'seating'>) => (s.seating === 'bench' ? BENCH_PITCH_M : STAND_SEAT_PITCH_M);
export const STAND_RADIUS_MAX_M = 400;

const RAD = Math.PI / 180;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const round2 = (v: number) => Math.round(v * 100) / 100;

/** Tribune complète et bornée : un plan enregistré incomplet reste dessinable. */
export function normalizeStand(raw: Partial<StandSpec> | null | undefined): StandSpec {
  const s = raw ?? {};
  const arc = s.shape === 'arc';
  return {
    shape: arc ? 'arc' : 'straight',
    ...(arc
      ? { radiusM: round2(clamp(num(s.radiusM, 12), 0.5, STAND_RADIUS_MAX_M)), sweepDeg: round2(clamp(num(s.sweepDeg, 90), 5, 360)) }
      : { lengthM: round2(clamp(num(s.lengthM, 12), 1, 400)) }),
    rows: Math.round(clamp(num(s.rows, 8), 1, STAND_ROWS_MAX)),
    rowDepthM: round2(clamp(num(s.rowDepthM, 0.8), 0.6, 1.6)),
    riseM: round2(clamp(num(s.riseM, 0.35), 0, 0.7)),
    baseM: round2(clamp(num(s.baseM, 0), 0, 60)),
    ...(s.suspended ? { suspended: true } : {}),
    sections: Math.round(clamp(num(s.sections, 1), 1, STAND_SECTIONS_MAX)),
    aisleM: round2(clamp(num(s.aisleM, 1.2), 0.6, 3)),
    seats: Math.round(clamp(num(s.seats, 0), 0, 200_000)),
    ...(s.seatColor ? { seatColor: s.seatColor } : {}),
    finish: s.finish && STAND_FINISHES.includes(s.finish) ? s.finish : 'concrete',
    ...(s.seating === 'desk' || s.seating === 'bench' ? { seating: s.seating } : {}),
    ...(s.outside === 'hill' || s.outside === 'arcade' ? { outside: s.outside } : {}),
    ...(s.roof ? { roof: true } : {}),
  };
}

/** Pupitre continu : du nez de la marche au bord du plateau (m), et hauteur d’écriture. */
export const DESK_M = { from: 0.05, to: 0.38, topM: 0.74 };
/** Banc continu : profondeur d’assise. La hauteur suit la marche des gradins de pierre. */
export const BENCH_DEPTH_M = 0.42;
export const benchHeightM = (s: Pick<StandSpec, 'riseM' | 'finish'>) =>
  (s.finish === 'stone' && s.riseM >= 0.28 ? round2(clamp(s.riseM + 0.04, 0.34, 0.46)) : 0.44);
/** Bord avant et arrière du banc, depuis le nez de la marche. */
export const benchSpanM = (s: Pick<StandSpec, 'rowDepthM'>): [number, number] => {
  const back = Math.min(s.rowDepthM - 0.02, 0.62 * s.rowDepthM + BENCH_DEPTH_M / 2);
  return [Math.max(0.12, back - BENCH_DEPTH_M), back];
};
/** Colline adossée au dernier rang : un mètre de large pour chaque 0,55 m de haut. */
export const hillSpreadM = (s: StandSpec) => (s.outside === 'hill' ? standTopM(s) / 0.55 + 2 : 0);

export const standDepthM = (s: Pick<StandSpec, 'rows' | 'rowDepthM'>) => s.rows * s.rowDepthM;
/** Hauteur du plancher d’un rang (0 = premier). */
export const standRowY = (s: Pick<StandSpec, 'baseM' | 'riseM'>, row: number) => s.baseM + row * s.riseM;
/** Hauteur du plancher du dernier rang. */
export const standTopM = (s: Pick<StandSpec, 'baseM' | 'riseM' | 'rows'>) => standRowY(s, s.rows - 1);

export interface StandFrame {
  /** Emprise non tournée (m). */
  widthM: number;
  depthM: number;
  /** Tribune courbe : z du centre de courbure ; droite : z du nez du premier rang. */
  originZ: number;
}

/** Emprise de la tribune et position de son centre de courbure dans le repère local. */
export function standFrame(s: StandSpec): StandFrame {
  const depth = standDepthM(s);
  if (s.shape === 'straight') return { widthM: s.lengthM ?? 12, depthM: depth, originZ: -depth / 2 };
  const inner = s.radiusM ?? 12;
  const outer = inner + depth;
  const half = clamp((s.sweepDeg ?? 90) / 2, 0, 180) * RAD;
  const widthM = 2 * outer * (half >= Math.PI / 2 ? 1 : Math.sin(half));
  const near = half < Math.PI / 2 ? inner * Math.cos(half) : outer * Math.cos(half);
  return { widthM, depthM: outer - near, originZ: -(outer + near) / 2 };
}

/** Longueur développée d’un rang (m), à mi-profondeur de siège. */
export function standRowLengthM(s: StandSpec, row: number): number {
  if (s.shape === 'straight') return s.lengthM ?? 12;
  return ((s.radiusM ?? 12) + (row + 0.6) * s.rowDepthM) * (s.sweepDeg ?? 90) * RAD;
}

/** Un anneau complet a autant d’escaliers que de blocs ; une tribune ouverte, un de moins. */
export const standAisles = (s: StandSpec) => (s.shape === 'arc' && (s.sweepDeg ?? 90) >= 359 ? s.sections : s.sections - 1);

/** Places d’un bloc sur un rang donné. */
export function standSectionSeats(s: StandSpec, row: number, pitchM = pitchOf(s)): number {
  const free = standRowLengthM(s, row) - standAisles(s) * s.aisleM;
  return Math.max(0, Math.floor(free / s.sections / pitchM));
}

/** Places que la tribune peut offrir, rang par rang et escaliers déduits. */
export function standCapacity(s: StandSpec, pitchM = pitchOf(s)): number {
  let total = 0;
  for (let row = 0; row < s.rows; row += 1) total += standSectionSeats(s, row, pitchM) * s.sections;
  return total;
}

/**
 * Point du plan : `u` va de 0 à 1 le long du rang, `r` est la distance au nez du premier rang.
 * Vu de la scène, u = 0 est à gauche du public (x négatif).
 */
export function standPoint(s: StandSpec, u: number, r: number, frame: StandFrame = standFrame(s)): [number, number] {
  if (s.shape === 'straight') return [(u - 0.5) * (s.lengthM ?? 12), frame.originZ + r];
  const a = (u - 0.5) * (s.sweepDeg ?? 90) * RAD;
  const radius = (s.radiusM ?? 12) + r;
  return [radius * Math.sin(a), frame.originZ + radius * Math.cos(a)];
}

/** Portion [u0, u1] occupée par les sièges d’un bloc, au rang de développé `lengthM`. */
export function standSectionSpan(s: StandSpec, section: number, lengthM: number): [number, number] {
  const ring = standAisles(s) === s.sections;
  const half = Math.min(0.45 / s.sections, s.aisleM / 2 / Math.max(lengthM, 0.1));
  const from = section / s.sections;
  const to = (section + 1) / s.sections;
  return [from + (section > 0 || ring ? half : 0), to - (section < s.sections - 1 || ring ? half : 0)];
}

/** Contour vu de dessus (repère local, m) : nez du premier rang puis dos du dernier. */
export function standOutline(s: StandSpec): Array<[number, number]> {
  const frame = standFrame(s);
  const n = s.shape === 'straight' ? 1 : Math.max(6, Math.ceil((s.sweepDeg ?? 90) / 6));
  const depth = standDepthM(s);
  const front = Array.from({ length: n + 1 }, (_, i) => standPoint(s, i / n, 0, frame));
  const back = Array.from({ length: n + 1 }, (_, i) => standPoint(s, 1 - i / n, depth, frame));
  return [...front, ...back];
}

/** Lignes du plan : nez de marche (un sur `every`) et escaliers. */
export function standPlanLines(s: StandSpec, every = 1): { rows: Array<Array<[number, number]>>; aisles: Array<Array<[number, number]>> } {
  const frame = standFrame(s);
  const n = s.shape === 'straight' ? 1 : Math.max(6, Math.ceil((s.sweepDeg ?? 90) / 6));
  const rows: Array<Array<[number, number]>> = [];
  for (let row = every; row < s.rows; row += every) {
    rows.push(Array.from({ length: n + 1 }, (_, i) => standPoint(s, i / n, row * s.rowDepthM, frame)));
  }
  const ring = standAisles(s) === s.sections;
  const aisles: Array<Array<[number, number]>> = [];
  for (let i = ring ? 0 : 1; i < s.sections; i += 1) {
    aisles.push([standPoint(s, i / s.sections, 0, frame), standPoint(s, i / s.sections, standDepthM(s), frame)]);
  }
  return { rows, aisles };
}

type Canvas = { widthM: number; heightM: number };

/**
 * Pose une tribune sur le plan : `front` est le milieu du nez du premier rang (m, coin haut-gauche
 * de la salle), `angle` la direction dans laquelle elle s’éloigne de la scène (0 = vers le bas du
 * plan, 90° = vers la droite). Renvoie l’emprise en % et la rotation de la zone.
 */
export function placeStand(s: StandSpec, front: { x: number; y: number }, angleDeg: number, canvas: Canvas) {
  const frame = standFrame(s);
  const [, frontZ] = standPoint(s, 0.5, 0, frame);
  const a = angleDeg * RAD;
  const cx = front.x - Math.sin(a) * frontZ;
  const cy = front.y - Math.cos(a) * frontZ;
  const w = (frame.widthM / canvas.widthM) * 100;
  const h = (frame.depthM / canvas.heightM) * 100;
  const pct = (v: number) => Math.round(v * 100) / 100;
  return { x: pct((cx / canvas.widthM) * 100 - w / 2), y: pct((cy / canvas.heightM) * 100 - h / 2), w: pct(w), h: pct(h), rotation: round2(angleDeg) };
}

/** Point de la tribune (u, r) en % du plan, pour y poser une rangée ou une caméra. */
export function standPlanPoint(
  s: StandSpec,
  zone: { x: number; y: number; w: number; h: number; rotation?: number },
  u: number,
  r: number,
  canvas: Canvas,
): { x: number; y: number; angleDeg: number } {
  const [lx, lz] = standPoint(s, u, r);
  const rot = (zone.rotation ?? 0) * RAD;
  const cx = ((zone.x + zone.w / 2) / 100) * canvas.widthM;
  const cy = ((zone.y + zone.h / 2) / 100) * canvas.heightM;
  // Même sens que la rotation autour de Y en 3D.
  const x = cx + lx * Math.cos(rot) + lz * Math.sin(rot);
  const y = cy - lx * Math.sin(rot) + lz * Math.cos(rot);
  const local = s.shape === 'arc' ? (u - 0.5) * (s.sweepDeg ?? 90) : 0;
  return { x: (x / canvas.widthM) * 100, y: (y / canvas.heightM) * 100, angleDeg: (zone.rotation ?? 0) + local };
}

/** Emprise réelle sur le plan (m), rotation comprise. */
export function standExtentM(
  s: StandSpec,
  zone: { x: number; y: number; w: number; h: number; rotation?: number },
  canvas: Canvas,
): { x0: number; y0: number; x1: number; y1: number } {
  const n = s.shape === 'straight' ? 1 : 24;
  const pts = [0, standDepthM(s)].flatMap((r) => Array.from({ length: n + 1 }, (_, i) => standPlanPoint(s, zone, i / n, r, canvas)));
  const xs = pts.map((p) => (p.x / 100) * canvas.widthM);
  const ys = pts.map((p) => (p.y / 100) * canvas.heightM);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** Places offertes par les tribunes d’un plan (les gradins à rangées comptent déjà leurs fauteuils). */
export function standSeats(item: { kind: string; stand?: Partial<StandSpec> | null }): number {
  return item.kind === 'zone' && item.stand ? Math.max(0, Math.round(num(item.stand.seats, 0))) : 0;
}
