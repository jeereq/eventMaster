/**
 * Vue « Entrée » dégagée : une porte peut s'ouvrir juste derrière un comptoir, une vitrine ou un
 * bar. La caméra se retrouvait alors dans le meuble, le nez sur une bouteille.
 * Fonctions pures (sans Three.js) pour être testées.
 */

type Vec3 = [number, number, number];
export type EntrancePose = { pos: Vec3; target: Vec3 };

type FixtureLike = { kind: string; x: number; y: number; w: number; h: number; rotation?: number; storyId?: string };

/** Éléments qui bouchent la vue à hauteur d'yeux. Le reste (sol, plafond, arches…) se traverse. */
const BLOCKING: ReadonlySet<string> = new Set([
  'bar', 'orderCounter', 'pickupCounter', 'pizzaOven', 'kitchenLine', 'displayCase', 'stylingStation', 'washBasin',
  'condimentStation', 'buffet', 'djBooth', 'column', 'pillar', 'partition', 'speaker', 'screen', 'instrument',
  'pedestal', 'fountain', 'car', 'landscape', 'stairs', 'customElement',
]);

type Box = { cx: number; cz: number; hw: number; hd: number; cos: number; sin: number };

function gap(b: Box, x: number, z: number): number {
  const dx = x - b.cx;
  const dz = z - b.cz;
  const lx = Math.abs(dx * b.cos - dz * b.sin) - b.hw;
  const lz = Math.abs(dx * b.sin + dz * b.cos) - b.hd;
  return Math.hypot(Math.max(0, lx), Math.max(0, lz)) + Math.min(0, Math.max(lx, lz));
}

/** Rapproche ou décale la caméra jusqu'à la première place libre ; inchangée si elle l'est déjà. */
export function clearEntrancePose(
  bp: { canvas: { widthM: number; heightM: number }; fixtures?: readonly FixtureLike[] },
  pose: EntrancePose,
): EntrancePose {
  const { widthM, heightM } = bp.canvas;
  const boxes = (bp.fixtures ?? [])
    .filter((f) => BLOCKING.has(f.kind))
    .map((f): Box => {
      const a = ((f.rotation ?? 0) * Math.PI) / 180;
      return {
        cx: ((f.x + f.w / 2) / 100 - 0.5) * widthM,
        cz: ((f.y + f.h / 2) / 100 - 0.5) * heightM,
        hw: ((f.w / 100) * widthM) / 2,
        hd: ((f.h / 100) * heightM) / 2,
        cos: Math.cos(a),
        sin: Math.sin(a),
      };
    });
  const [px, py, pz] = pose.pos;
  const [tx, , tz] = pose.target;
  const len = Math.hypot(tx - px, tz - pz);
  if (!boxes.length || len < 0.5) return pose;
  const ux = (tx - px) / len;
  const uz = (tz - pz) / len;
  // Place libre : 60 cm autour de la tête, et 3,5 m dégagés vers la cible.
  const free = (x: number, z: number) => {
    const l = Math.hypot(tx - x, tz - z) || 1;
    return [0, 0.6, 1.2, 1.8, 2.4, 3, 3.5].every((s) => boxes.every((b) => gap(b, x + ((tx - x) / l) * s, z + ((tz - z) / l) * s) > (s === 0 ? 0.6 : 0.15)));
  };
  if (free(px, pz)) return pose;
  const maxX = widthM / 2 - 0.6;
  const maxZ = heightM / 2 - 0.6;
  // Le plus petit déplacement d'abord : vers l'intérieur, sur le côté, ou les deux.
  const moves: Array<[number, number]> = [];
  for (let ahead = 0; ahead <= Math.min(6, len * 0.6); ahead += 0.4) {
    for (let side = 0; side <= 7; side += 0.4) moves.push([ahead, side], [ahead, -side]);
  }
  moves.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  for (const [ahead, side] of moves) {
    const x = px + ux * ahead - uz * side;
    const z = pz + uz * ahead + ux * side;
    if (Math.abs(x) <= maxX && Math.abs(z) <= maxZ && free(x, z)) return { pos: [x, py, z], target: pose.target };
  }
  return pose;
}
