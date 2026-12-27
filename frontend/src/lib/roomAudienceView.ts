/**
 * Découverte des salles en gradins (amphithéâtre, cinéma, auditorium) : où poser la caméra
 * pour voir la salle comme le public, depuis le haut des gradins ou depuis le milieu des rangs.
 * Fonctions pures (sans Three.js) pour être testées.
 */
import type { RoomLayoutBlueprint } from './roomLayoutUtils.ts';
import { standSpotAt } from './roomImportedSeating.ts';
import { normalizeStand, standPlanPoint, standRowY, type StandSpec } from './roomStands.ts';

type Vec3 = [number, number, number];

export interface AudienceViewPose {
  pos: Vec3;
  target: Vec3;
}

interface RowLike {
  kind: string;
  x: number;
  y: number;
  elevationM?: number;
  focusX?: number;
  focusY?: number;
  onStand?: boolean;
}

interface FixtureLike {
  kind: string;
  x: number;
  y: number;
  w: number;
  h: number;
  screenKind?: string;
  screenRatio?: string;
  screenElevationM?: number;
  heightM?: number;
}

const RATIO: Record<string, number> = { '16:9': 16 / 9, '21:9': 2.39, '32:9': 32 / 9, '9:16': 1.85, '1.43:1': 1.43 };

/** Grands écrans regardés par toute la salle (même liste que `isAudienceScreenKind`). */
const AUDIENCE_SCREENS = new Set(['stageLedWall', 'cinemaScreen', 'ledCurvedWall', 'videoWall', 'motorizedScreen', 'inflatableScreen']);

function roomSize(bp: RoomLayoutBlueprint): { w: number; d: number } {
  const w = Number.isFinite(bp.canvas?.widthM) && (bp.canvas?.widthM ?? 0) > 0 ? bp.canvas.widthM : 20;
  const d = Number.isFinite(bp.canvas?.heightM) && (bp.canvas?.heightM ?? 0) > 0 ? bp.canvas.heightM : 16;
  return { w, d };
}

type StandZoneLike = { kind: string; x: number; y: number; w: number; h: number; rotation?: number; stand?: StandSpec; sportField?: string };

const zonesOf = (bp: RoomLayoutBlueprint) => ((bp.furniture ?? []) as unknown as StandZoneLike[]).filter((f) => f.kind === 'zone');

function rowsOf(bp: RoomLayoutBlueprint): RowLike[] {
  const rows = ((bp.furniture ?? []) as unknown as RowLike[]).filter((f) => f.kind === 'row');
  if (rows.length) return rows;
  // Tribunes à placement par bloc (stade, aréna) : pas de rangées, mais des rangs quand même.
  return zonesOf(bp).filter((z) => z.stand && z.stand.seats > 0).flatMap((z) => {
    const s = normalizeStand(z.stand);
    return Array.from({ length: s.rows }, (_, k) => {
      const p = standPlanPoint(s, z, 0.5, (k + 0.6) * s.rowDepthM, bp.canvas);
      return { kind: 'row', x: p.x, y: p.y, elevationM: standRowY(s, k) };
    });
  });
}

/** Salle en gradins : un amphithéâtre, ou au moins trois rangées dont le haut est surélevé. */
export function isTieredRoom(bp: RoomLayoutBlueprint): boolean {
  const rows = rowsOf(bp);
  if (rows.length < 3) return false;
  if (bp.roomType === 'AMPHITHEATER') return true;
  return Math.max(...rows.map((r) => r.elevationM ?? 0)) >= 0.45;
}

/** Ce que regarde le public (m, repère monde) : écran, scène, sinon le point vers lequel les rangs sont tournés. */
export function audienceFocus(bp: RoomLayoutBlueprint): { x: number; z: number; y: number } | null {
  const { w, d } = roomSize(bp);
  const toWorld = (xPct: number, yPct: number) => ({ x: (xPct / 100 - 0.5) * w, z: (yPct / 100 - 0.5) * d });
  const fixtures = (bp.fixtures ?? []) as unknown as FixtureLike[];
  const screen = fixtures.find((f) => f.kind === 'screen' && f.screenKind === 'cinemaScreen')
    ?? fixtures.find((f) => f.kind === 'screen' && (!f.screenKind || AUDIENCE_SCREENS.has(f.screenKind)))
    ?? fixtures.find((f) => f.kind === 'screen');
  if (screen) {
    const c = toWorld(screen.x + screen.w / 2, screen.y + screen.h / 2);
    const sw = Math.max(3, (screen.w / 100) * w);
    if (screen.screenKind === 'cinemaScreen') {
      const sh = sw / (RATIO[screen.screenRatio ?? '21:9'] ?? 2.39);
      return { ...c, y: Math.max(0.6, screen.screenElevationM ?? 1.2) + sh / 2 };
    }
    return { ...c, y: Math.max(1.2, (screen.heightM ?? 2.4) * 0.55) };
  }
  const stage = fixtures.find((f) => f.kind === 'stage' || f.kind === 'podium');
  if (stage) return { ...toWorld(stage.x + stage.w / 2, stage.y + stage.h / 2), y: 1.5 };
  const field = zonesOf(bp).find((z) => z.sportField);
  if (field) return { ...toWorld(field.x + field.w / 2, field.y + field.h / 2), y: 0 };
  const rows = rowsOf(bp).filter((r) => Number.isFinite(r.focusX) && Number.isFinite(r.focusY));
  if (rows.length > 0) {
    const fx = rows.reduce((s, r) => s + (r.focusX as number), 0) / rows.length;
    const fy = rows.reduce((s, r) => s + (r.focusY as number), 0) / rows.length;
    return { ...toWorld(fx, fy), y: 1.5 };
  }
  return null;
}

/**
 * Stade ou aréna : vue de la tribune principale (grand côté du terrain), haut de l’anneau supérieur
 * ou milieu de l’anneau bas. Le dernier rang d’un virage, plus lointain, ne montrerait qu’un but.
 */
function sportViewPose(bp: RoomLayoutBlueprint, spot: 'top' | 'middle', focus: { x: number; z: number }): AudienceViewPose | null {
  if (!zonesOf(bp).some((z) => z.sportField)) return null;
  const { w, d } = roomSize(bp);
  const stands = zonesOf(bp).filter((z) => z.stand).map((z) => {
    const s = normalizeStand(z.stand);
    const k = Math.floor((s.rows - 1) * (spot === 'top' ? 0.7 : 0.45));
    const p = standPlanPoint(s, z, 0.5, (k + 0.55) * s.rowDepthM, bp.canvas);
    const x = (p.x / 100 - 0.5) * w;
    const z0 = (p.y / 100 - 0.5) * d;
    return { x, z: z0, y: standRowY(s, k), base: s.baseM, dist: Math.hypot(x - focus.x, z0 - focus.z) };
  });
  if (!stands.length) return null;
  const level = spot === 'top' ? Math.max(...stands.map((s) => s.base)) : Math.min(...stands.map((s) => s.base));
  const side = stands.filter((s) => Math.abs(s.base - level) < 1).sort((a, b) => a.dist - b.dist)[0];
  const eye = spot === 'top' ? 1.75 : 1.3;
  return { pos: [side.x, side.y + eye, side.z], target: [focus.x, 0, focus.z] };
}

/**
 * Théâtre ou amphithéâtre à étages : `top` au dernier rang du balcon le plus haut, `middle` au parterre
 * devant le balcon (assis dessous, on ne verrait que son plafond), toujours dans le bloc du milieu.
 */
function tierRow<R extends { x: number; z: number; dist: number; elev: number; onStand?: boolean }>(
  bp: RoomLayoutBlueprint,
  rows: R[],
  spot: 'top' | 'middle',
  focus: { x: number },
): R | null {
  const placed = rows.filter((r) => r.onStand);
  if (!placed.length) return null;
  const { w, d } = roomSize(bp);
  const upper = zonesOf(bp).filter((z) => z.stand?.suspended).map((z) => ({ zone: z, spec: normalizeStand(z.stand) }));
  const open = placed.filter((r) => upper.every(({ zone, spec }) => {
    const at = standSpotAt(spec, zone, { x: (r.x / w + 0.5) * 100, y: (r.z / d + 0.5) * 100 }, bp.canvas);
    return !at;
  }));
  const highest = Math.max(...placed.map((r) => r.elev));
  const pool = spot === 'top' ? placed.filter((r) => r.elev > highest - 0.05) : open.length ? open : placed;
  const mark = pool[spot === 'top' ? 0 : Math.floor((pool.length - 1) * 0.55)];
  return pool
    .filter((r) => Math.abs(r.elev - mark.elev) < 0.05)
    .reduce((a, b) => (Math.abs(b.x - focus.x) < Math.abs(a.x - focus.x) ? b : a));
}

/**
 * Point de vue du public : `top` debout derrière le dernier rang (on embrasse tous les gradins
 * et l'écran), `middle` assis au milieu des rangs (la vue d'un spectateur).
 */
export function audienceViewPose(
  bp: RoomLayoutBlueprint,
  spot: 'top' | 'middle' = 'top',
  opts: { ceilingM?: number | null } = {},
): AudienceViewPose | null {
  if (!isTieredRoom(bp)) return null;
  const focus = audienceFocus(bp);
  if (!focus) return null;
  const { w, d } = roomSize(bp);
  const sport = sportViewPose(bp, spot, focus);
  if (sport) return sport;
  const rows = rowsOf(bp)
    .map((r) => ({
      x: (r.x / 100 - 0.5) * w,
      z: (r.y / 100 - 0.5) * d,
      elev: r.elevationM ?? 0,
      onStand: r.onStand,
    }))
    .map((r) => ({ ...r, dist: Math.hypot(r.x - focus.x, r.z - focus.z) }))
    .sort((a, b) => a.dist - b.dist);
  if (rows.length === 0) return null;
  const ceiling = opts.ceilingM != null && Number.isFinite(opts.ceilingM) && opts.ceilingM > 0 ? opts.ceilingM : null;
  // Sous un plafond bas, on ne garde que les rangs où une tête passe encore (assis + 35 cm de marge).
  const fitting = ceiling != null ? rows.filter((r) => r.elev + 1.1 + 0.35 <= ceiling) : rows;
  const pool = fitting.length > 0 ? fitting : rows;
  const row = tierRow(bp, pool, spot, focus) ?? (spot === 'top' ? pool[pool.length - 1] : pool[Math.floor((pool.length - 1) * 0.55)]);
  const dirX = row.dist > 1e-3 ? (row.x - focus.x) / row.dist : 0;
  const dirZ = row.dist > 1e-3 ? (row.z - focus.z) / row.dist : 1;
  // Derrière le dernier rang (dans l'allée haute) ou juste au-dessus d'un siège du milieu.
  const back = spot === 'top' ? 0.7 : 0.15;
  // Parterre en pente douce : on se redresse pour que le dossier de devant ne cache pas la scène.
  const eye = spot === 'top' ? 1.75 : row.onStand ? 1.6 : 1.2;
  const margin = 0.5;
  const px = Math.max(-w / 2 + margin, Math.min(w / 2 - margin, row.x + dirX * back));
  const pz = Math.max(-d / 2 + margin, Math.min(d / 2 - margin, row.z + dirZ * back));
  let py = row.elev + eye;
  // Salle couverte : on reste sous le plafond (un auditorium à gradins hauts touche presque le faux plafond).
  if (ceiling != null) py = Math.max(row.elev + 1.1, Math.min(py, ceiling - 0.35));
  const dist = Math.hypot(px - focus.x, pz - focus.z);
  if (spot === 'middle') {
    return { pos: [px, py, pz], target: [focus.x, Math.max(focus.y, row.elev * 0.35 + 1.2), focus.z] };
  }
  // En haut des gradins, on baisse un peu le regard : l'écran (ou la scène) en haut du cadre,
  // les rangs en dessous, comme sur la vue d'un plan de salle de billetterie.
  const base = Math.atan2(py - focus.y, Math.max(1, dist));
  const pitch = Math.min(base + (6 * Math.PI) / 180, (16 * Math.PI) / 180);
  return { pos: [px, py, pz], target: [focus.x, py - Math.tan(pitch) * dist, focus.z] };
}

/**
 * Une porte peut donner sur l'arrière ou le dessous des gradins : à hauteur d'yeux, la caméra n'y
 * voit que du bois. Dans ce cas on la remonte sur le gradin qui bouche la vue, tournée vers la scène.
 */
export function clearOfRisers(
  bp: RoomLayoutBlueprint,
  pose: AudienceViewPose,
  opts: { ceilingM?: number | null } = {},
): AudienceViewPose {
  if (!isTieredRoom(bp)) return pose;
  const { w, d } = roomSize(bp);
  const [px, py, pz] = pose.pos;
  const len = Math.hypot(pose.target[0] - px, pose.target[2] - pz) || 1;
  const ux = (pose.target[0] - px) / len;
  const uz = (pose.target[2] - pz) / len;
  const focus = audienceFocus(bp);
  let blocking = 0;
  for (const row of (bp.furniture ?? []) as unknown as Array<RowLike & { seatCount?: number; rotation?: number }>) {
    if (row.kind !== 'row') continue;
    const elev = row.elevationM ?? 0;
    // Un gradin bas (scène côté porte) se regarde par-dessus : la vue d'origine est la bonne.
    if (elev < py - 0.6) continue;
    const dx = (row.x / 100 - 0.5) * w - px;
    const dz = (row.y / 100 - 0.5) * d - pz;
    const rot = ((row.rotation ?? 0) * Math.PI) / 180;
    const half = ((row.seatCount ?? 10) * 0.55) / 2 + 1;
    // Écart au rang, le long du rang et en profondeur, pour la caméra puis 3 m devant elle.
    // Porte au fond, dans le dos du public : le haut des gradins ferme la vue même de plus loin.
    const fromBehind = focus != null
      && Math.hypot(px - focus.x, pz - focus.z) > Math.hypot(px + dx - focus.x, pz + dz - focus.z) + 0.5;
    const near = (fromBehind ? [0, 1, 2, 3, 4, 5, 6, 7, 8] : [0, 1, 2, 3]).some((step) => {
      const ex = dx - ux * step;
      const ez = dz - uz * step;
      const along = ex * Math.cos(rot) - ez * Math.sin(rot);
      const across = ex * Math.sin(rot) + ez * Math.cos(rot);
      return Math.abs(along) < half && Math.abs(across) < 1.2;
    });
    if (near) blocking = Math.max(blocking, elev);
  }
  if (blocking === 0) return pose;
  const ceiling = opts.ceilingM != null && opts.ceilingM > 0 ? opts.ceilingM - 0.35 : Infinity;
  // Plafond trop bas au-dessus du dernier gradin : la caméra passerait à travers. On se place alors
  // au plus haut rang où l'on tient debout.
  if (blocking + 1.1 > ceiling) return audienceViewPose(bp, 'top', opts) ?? pose;
  const y = Math.max(blocking + 1.1, Math.min(blocking + 1.65, ceiling));
  return { pos: [px, y, pz], target: focus ? [focus.x, focus.y, focus.z] : pose.target };
}
