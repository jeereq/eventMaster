import { pointInPolygon, type RoofPoint } from './roomRoofGeometry.ts';

/**
 * Murs vus de l’extérieur de la salle : ceux qui se trouvent entre la caméra et la pièce la cachent.
 * Dans l’éditeur, une salle sans toit se regarde par-dessus : ces murs s’effacent, et reviennent
 * dès que la vue passe de l’autre côté.
 */

export interface WallScreen {
  id: string;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** Haut du mur (mètres, repère de la scène). */
  topM: number;
  /** Direction du dehors ; absente pour une cloison, qui a la salle des deux côtés. */
  out?: { x: number; z: number };
}

type Point3 = { x: number; y: number; z: number };

const STEP_OUT_M = 0.4;
/** Recul derrière le mur avant de l’effacer : la caméra posée sur le mur ne le fait pas clignoter. */
const MIN_BEHIND_M = 0.5;
/** Vue assez plongeante pour regarder par-dessus le mur (hauteur au-dessus du mur / recul). */
const OVERLOOK_SLOPE = 1.2;

export function wallScreen(wall: Omit<WallScreen, 'out'>, outline: RoofPoint[]): WallScreen {
  const len = Math.hypot(wall.x1 - wall.x0, wall.z1 - wall.z0);
  if (len < 0.01 || outline.length < 3) return wall;
  const nx = (wall.z1 - wall.z0) / len;
  const nz = -(wall.x1 - wall.x0) / len;
  const mx = (wall.x0 + wall.x1) / 2;
  const mz = (wall.z0 + wall.z1) / 2;
  const front = pointInPolygon(mx + nx * STEP_OUT_M, mz + nz * STEP_OUT_M, outline);
  const back = pointInPolygon(mx - nx * STEP_OUT_M, mz - nz * STEP_OUT_M, outline);
  if (front === back) return wall;
  return { ...wall, out: front ? { x: -nx, z: -nz } : { x: nx, z: nz } };
}

/** Ce mur est-il entre la caméra et la salle ? */
export function wallHidesRoom(wall: WallScreen, eye: Point3): boolean {
  if (!wall.out) return false;
  const behind = (eye.x - wall.x0) * wall.out.x + (eye.z - wall.z0) * wall.out.z;
  return behind > MIN_BEHIND_M && eye.y - wall.topM < behind * OVERLOOK_SLOPE;
}

/** Le mur coupe-t-il la ligne de vue vers ce point ? */
export function wallBlocksSight(wall: WallScreen, eye: Point3, point: Point3): boolean {
  const dx = point.x - eye.x;
  const dz = point.z - eye.z;
  const wx = wall.x1 - wall.x0;
  const wz = wall.z1 - wall.z0;
  const cross = dx * wz - dz * wx;
  if (Math.abs(cross) < 1e-9) return false;
  const t = ((wall.x0 - eye.x) * wz - (wall.z0 - eye.z) * wx) / cross;
  const along = ((wall.x0 - eye.x) * dz - (wall.z0 - eye.z) * dx) / cross;
  if (t <= 0 || t >= 0.98 || along < 0 || along > 1) return false;
  return eye.y + (point.y - eye.y) * t < wall.topM;
}

/** Jeu entre un objet accroché et son mur (mètres). */
const HUNG_GAP_M = 0.35;

/** Mur de façade auquel un objet suspendu est accroché : il s’efface et revient avec lui. */
export function hungOnWall(walls: WallScreen[], item: { x: number; z: number; depthM: number }): WallScreen | undefined {
  let best: { wall: WallScreen; gap: number } | undefined;
  for (const wall of walls) {
    const dx = wall.x1 - wall.x0;
    const dz = wall.z1 - wall.z0;
    const len = Math.hypot(dx, dz);
    if (!wall.out || len < 0.01) continue;
    const along = ((item.x - wall.x0) * dx + (item.z - wall.z0) * dz) / len;
    const gap = Math.abs((item.x - wall.x0) * wall.out.x + (item.z - wall.z0) * wall.out.z);
    if (along < 0 || along > len || gap > item.depthM / 2 + HUNG_GAP_M) continue;
    if (!best || gap < best.gap) best = { wall, gap };
  }
  return best?.wall;
}
