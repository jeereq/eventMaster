/**
 * Peinture d’un mur : bandes horizontales (soubassement, filets, frise) et partie laissée à la
 * fresque entre les deux.
 *
 * Module pur, testé avec `node --test`.
 */

/** Bande peinte côté salle, sur toute la longueur du mur. */
export interface RoomWallBand {
  /** Bas et haut de la bande (m au-dessus du sol). */
  fromM: number;
  toM: number;
  color: string;
}

const HEX = /^#[0-9a-f]{6}$/i;
const MIN_BAND_M = 0.01;
export const MAX_WALL_BANDS = 8;
/** Deux bandes à moins de 5 cm se touchent. */
const JOIN_M = 0.05;
const cm = (v: number) => Math.round(v * 100) / 100;

/** Bandes valides, dans la hauteur du mur, de bas en haut et sans chevauchement. */
export function cleanWallBands(bands: unknown, wallHeightM: number): RoomWallBand[] {
  if (!Array.isArray(bands)) return [];
  const rows = bands
    .map((band) => {
      const row = (band ?? {}) as Partial<RoomWallBand>;
      const from = Number(row.fromM);
      const to = Number(row.toM);
      if (!Number.isFinite(from) || !Number.isFinite(to) || typeof row.color !== 'string' || !HEX.test(row.color)) return null;
      return { fromM: cm(Math.max(0, Math.min(from, to))), toM: cm(Math.min(wallHeightM, Math.max(from, to))), color: row.color };
    })
    .filter((band): band is RoomWallBand => band !== null)
    .sort((a, b) => a.fromM - b.fromM);
  const kept: RoomWallBand[] = [];
  for (const band of rows) {
    const fromM = Math.max(band.fromM, kept[kept.length - 1]?.toM ?? 0);
    if (band.toM - fromM >= MIN_BAND_M && kept.length < MAX_WALL_BANDS) kept.push({ ...band, fromM });
  }
  return kept;
}

/** Hauteurs entre lesquelles le mur garde sa couleur : au-dessus du soubassement, sous la frise. */
export function wallFieldM(bands: RoomWallBand[] | undefined, wallHeightM: number): { fromM: number; toM: number } {
  const list = cleanWallBands(bands, wallHeightM);
  let fromM = 0;
  for (const band of list) if (band.fromM <= fromM + JOIN_M) fromM = band.toM;
  let toM = wallHeightM;
  for (const band of [...list].reverse()) if (band.fromM >= fromM && band.toM >= toM - JOIN_M) toM = band.fromM;
  return toM - fromM > 0.3 ? { fromM, toM } : { fromM: 0, toM: wallHeightM };
}

const PLINTH_M = 0.9;
const FRIEZE_M = 0.4;

/** Bande proposée par « Ajouter » : le soubassement d’abord, puis la frise du haut ; null si le mur est plein. */
export function nextWallBand(bands: RoomWallBand[], wallHeightM: number): RoomWallBand | null {
  const list = cleanWallBands(bands, wallHeightM);
  const lowest = list[0]?.fromM ?? wallHeightM;
  if (lowest >= 0.2) return { fromM: 0, toM: cm(Math.min(PLINTH_M, lowest)), color: '#7d3b36' };
  const highest = list[list.length - 1]?.toM ?? 0;
  if (wallHeightM - highest >= 0.2) return { fromM: cm(Math.max(highest, wallHeightM - FRIEZE_M)), toM: cm(wallHeightM), color: '#1c93c4' };
  const gap = list.findIndex((band, i) => i > 0 && band.fromM - list[i - 1].toM >= 0.2);
  if (gap < 0) return null;
  const from = list[gap - 1].toM;
  return { fromM: from, toM: cm(Math.min(from + 0.1, list[gap].fromM)), color: '#1c1c1e' };
}

type Rect = { x0: number; x1: number; y0: number; y1: number };

/** Partie d’un rectangle posé sur le mur qui tombe sur de la maçonnerie (portes et fenêtres exclues). */
export function clipToWallPieces(rect: Rect, pieces: Rect[]): Rect[] {
  return pieces
    .map((piece) => ({
      x0: Math.max(rect.x0, piece.x0),
      x1: Math.min(rect.x1, piece.x1),
      y0: Math.max(rect.y0, piece.y0),
      y1: Math.min(rect.y1, piece.y1),
    }))
    .filter((part) => part.x1 - part.x0 > 0.002 && part.y1 - part.y0 > 0.002);
}
