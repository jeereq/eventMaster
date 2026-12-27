/**
 * Terrains de sport : dimensions officielles et tracés, en mètres.
 * Les mêmes lignes servent au plan 2D (SVG) et à la vue 3D (bandes peintes).
 *
 * Repère local : origine au centre, longueur du terrain le long de z.
 * Module pur, testé avec `node --test`.
 */

export type SportFieldKind = 'football' | 'footballTrack' | 'basketball' | 'handball' | 'volleyball';

export const SPORT_FIELD_LABELS: Record<SportFieldKind, string> = {
  football: 'Terrain de football',
  footballTrack: 'Terrain de football et piste d’athlétisme',
  basketball: 'Terrain de basket',
  handball: 'Terrain de handball',
  volleyball: 'Terrain de volley',
};

export type FieldPoint = [number, number];
export interface FieldLine {
  points: FieldPoint[];
  closed?: boolean;
  widthM: number;
  color: string;
}
export type FieldSurface = 'grass' | 'track' | 'parquet' | 'court';
/** Surface pleine : rectangle arrondi (le rayon des angles vaut la demi-largeur pour une piste). */
export interface FieldArea {
  surface: FieldSurface;
  widthM: number;
  lengthM: number;
  radiusM: number;
}
export interface SportField {
  /** Emprise totale, dégagements compris. */
  widthM: number;
  lengthM: number;
  /** Rayon des angles de l’emprise : les tribunes suivent ce contour. */
  cornerM: number;
  areas: FieldArea[];
  lines: FieldLine[];
}

const WHITE = '#f5f6f2';

function arc(cx: number, cz: number, r: number, from: number, to: number, steps = 24): FieldPoint[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / steps) * Math.PI) / 180;
    return [cx + r * Math.cos(a), cz + r * Math.sin(a)];
  });
}
const rect = (w: number, l: number, cx = 0, cz = 0): FieldPoint[] => [
  [cx - w / 2, cz - l / 2], [cx + w / 2, cz - l / 2], [cx + w / 2, cz + l / 2], [cx - w / 2, cz + l / 2],
];

/** Rectangle à angles arrondis (piste d’athlétisme quand le rayon vaut la demi-largeur). */
export function roundedRect(w: number, l: number, r: number, steps = 24): FieldPoint[] {
  const radius = Math.min(r, w / 2, l / 2);
  if (radius < 0.05) return rect(w, l);
  const x = w / 2 - radius;
  const z = l / 2 - radius;
  return [
    ...arc(x, z, radius, 0, 90, steps),
    ...arc(-x, z, radius, 90, 180, steps),
    ...arc(-x, -z, radius, 180, 270, steps),
    ...arc(x, -z, radius, 270, 360, steps),
  ];
}

const mirror = (points: FieldPoint[]): FieldPoint[] => points.map(([x, z]) => [-x, -z]);

function footballLines(): FieldLine[] {
  const w = 0.12;
  const line = (points: FieldPoint[], closed = false): FieldLine => ({ points, closed, widthM: w, color: WHITE });
  // Arc de la surface de réparation : 9,15 m du point de penalty, hors de la surface.
  const half = (Math.acos((16.5 - 11) / 9.15) * 180) / Math.PI;
  const end = (z: 1 | -1) => {
    const flip = (points: FieldPoint[]) => (z > 0 ? points : mirror(points));
    return [
      line(flip([[-20.16, 52.5], [-20.16, 36], [20.16, 36], [20.16, 52.5]])),
      line(flip([[-9.16, 52.5], [-9.16, 47], [9.16, 47], [9.16, 52.5]])),
      line(flip(arc(0, 41.5, 9.15, 270 - half, 270 + half, 14))),
      line(flip(arc(0, 41.5, 0.1, 0, 360, 8)), true),
      line(flip(arc(34, 52.5, 1, 180, 270, 6))),
      line(flip(arc(-34, 52.5, 1, 270, 360, 6))),
    ];
  };
  return [
    line(rect(68, 105), true),
    line([[-34, 0], [34, 0]]),
    line(arc(0, 0, 9.15, 0, 360, 48), true),
    line(arc(0, 0, 0.12, 0, 360, 8), true),
    ...end(1),
    ...end(-1),
  ];
}

const TRACK_LANES = 8;
const TRACK_LANE_M = 1.22;
const TRACK_RADIUS_M = 36.5;
const TRACK_STRAIGHT_M = 84.39;

function trackLines(): FieldLine[] {
  return Array.from({ length: TRACK_LANES + 1 }, (_, lane) => {
    const r = TRACK_RADIUS_M + lane * TRACK_LANE_M;
    return { points: roundedRect(2 * r, TRACK_STRAIGHT_M + 2 * r, r, 32), closed: true, widthM: 0.08, color: WHITE };
  });
}

function basketLines(): FieldLine[] {
  const line = (points: FieldPoint[], closed = false): FieldLine => ({ points, closed, widthM: 0.05, color: WHITE });
  const end = (z: 1 | -1) => {
    const flip = (points: FieldPoint[]) => (z > 0 ? points : mirror(points));
    const hoop = 14 - 1.575;
    const spread = (Math.asin(6.6 / 6.75) * 180) / Math.PI;
    return [
      line(flip([[-2.45, 14], [-2.45, 8.2], [2.45, 8.2], [2.45, 14]])),
      line(flip(arc(0, 8.2, 1.8, 0, 360, 24)), true),
      line(flip([[-6.6, 14], ...arc(0, hoop, 6.75, 270 - spread, 270 + spread, 28), [6.6, 14]])),
      line(flip(arc(0, hoop, 1.25, 180, 360, 12))),
    ];
  };
  return [line(rect(15, 28), true), line([[-7.5, 0], [7.5, 0]]), line(arc(0, 0, 1.8, 0, 360, 28), true), ...end(1), ...end(-1)];
}

function handballLines(): FieldLine[] {
  const line = (points: FieldPoint[], closed = false): FieldLine => ({ points, closed, widthM: 0.05, color: WHITE });
  const end = (z: 1 | -1) => {
    const flip = (points: FieldPoint[]) => (z > 0 ? points : mirror(points));
    const area = (r: number): FieldPoint[] => [...arc(1.5, 20, r, 360, 270, 14), ...arc(-1.5, 20, r, 270, 180, 14)];
    return [line(flip(area(6))), line(flip(area(9))), line(flip([[-0.5, 13], [0.5, 13]]))];
  };
  return [line(rect(20, 40), true), line([[-10, 0], [10, 0]]), ...end(1), ...end(-1)];
}

function volleyLines(): FieldLine[] {
  const line = (points: FieldPoint[], closed = false): FieldLine => ({ points, closed, widthM: 0.05, color: WHITE });
  return [line(rect(9, 18), true), line([[-4.5, 0], [4.5, 0]]), line([[-4.5, 3], [4.5, 3]]), line([[-4.5, -3], [4.5, -3]])];
}

const TRACK_OUTER_R = TRACK_RADIUS_M + TRACK_LANES * TRACK_LANE_M;

export const SPORT_FIELDS: Record<SportFieldKind, SportField> = {
  football: {
    widthM: 76,
    lengthM: 113,
    cornerM: 0,
    areas: [{ surface: 'grass', widthM: 76, lengthM: 113, radiusM: 0 }],
    lines: footballLines(),
  },
  footballTrack: {
    widthM: 2 * TRACK_OUTER_R,
    lengthM: TRACK_STRAIGHT_M + 2 * TRACK_OUTER_R,
    cornerM: TRACK_OUTER_R,
    areas: [
      { surface: 'track', widthM: 2 * TRACK_OUTER_R, lengthM: TRACK_STRAIGHT_M + 2 * TRACK_OUTER_R, radiusM: TRACK_OUTER_R },
      { surface: 'grass', widthM: 72, lengthM: 109, radiusM: 9 },
    ],
    lines: [...trackLines(), ...footballLines()],
  },
  basketball: {
    widthM: 19,
    lengthM: 32,
    cornerM: 0,
    areas: [{ surface: 'court', widthM: 19, lengthM: 32, radiusM: 0 }, { surface: 'parquet', widthM: 15, lengthM: 28, radiusM: 0 }],
    lines: basketLines(),
  },
  handball: {
    widthM: 24,
    lengthM: 44,
    cornerM: 0,
    areas: [{ surface: 'court', widthM: 24, lengthM: 44, radiusM: 0 }, { surface: 'parquet', widthM: 20, lengthM: 40, radiusM: 0 }],
    lines: handballLines(),
  },
  volleyball: {
    widthM: 15,
    lengthM: 24,
    cornerM: 0,
    areas: [{ surface: 'court', widthM: 15, lengthM: 24, radiusM: 0 }, { surface: 'parquet', widthM: 9, lengthM: 18, radiusM: 0 }],
    lines: volleyLines(),
  },
};

export function isSportFieldKind(value: unknown): value is SportFieldKind {
  return typeof value === 'string' && value in SPORT_FIELDS;
}

/** Couleurs de base, pour le plan 2D et en secours en 3D. */
export const FIELD_SURFACE_COLORS: Record<FieldSurface, string> = {
  grass: '#4f8a3c',
  track: '#a9472f',
  parquet: '#c99a62',
  court: '#2f5d8a',
};
