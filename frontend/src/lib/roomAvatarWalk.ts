/**
 * Promenade à hauteur d'yeux : où l'on peut marcher dans la salle, comment on
 * glisse le long des murs et des tables, et quel chemin prendre pour rejoindre un point.
 * Fonctions pures (sans Three.js) pour être testées. Unités : mètres, repère de la 3D
 * (origine au centre de la salle, +X à droite, +Z vers le bas du plan).
 */
import type { RoomLayoutBlueprint, RoomWallSegment } from './roomLayoutUtils.ts';
import { tablePlateSizeMeters } from './tablePlanUtils.ts';

/** Demi-largeur d'épaules : assez fine pour se glisser entre deux tables dressées. */
export const WALKER_RADIUS_M = 0.2;
/** Pas normal et pas pressé (m/s). */
export const WALK_SPEED_MS = 1.9;
export const WALK_FAST_MS = 3.4;

/** Encombrement d'une chaise occupée ou non, et d'un invité debout. */
const SEAT_RADIUS_M = 0.24;
const PERSON_RADIUS_M = 0.2;
/** Côté d'une case de rangement des obstacles (m). */
const BUCKET_M = 1;
/** Taille visée et nombre maximal de cases de la grille de chemin. */
const CELL_M = 0.2;
const MAX_CELLS = 60000;

export interface WalkPoint {
  x: number;
  z: number;
}

type Obstacle =
  | { kind: 'disc'; x: number; z: number; r: number }
  /** Rectangle orienté : demi-côtés et axe X local (cos, sin) dans le repère monde. */
  | { kind: 'box'; x: number; z: number; hw: number; hd: number; c: number; s: number };

export interface WalkPlan {
  /** Demi-dimensions du sol. */
  halfW: number;
  halfD: number;
  obstacles: Obstacle[];
  buckets: Map<number, Obstacle[]>;
}

export interface WalkPlanInput {
  blueprint: RoomLayoutBlueprint;
  /** Murs dessinés (vide = plein air ou murs masqués). */
  walls: RoomWallSegment[];
  /** Chaises, qu'elles soient occupées ou non, et invités debout. */
  seats: Array<WalkPoint & { standing?: boolean }>;
  /** Étage où l'on marche (sinon tous). */
  storyVisible?: (storyId: string | undefined) => boolean;
}

/** Éléments que l'on traverse ou sur lesquels on marche : sols, estrades, suspensions, passages. */
const WALKABLE_FIXTURES = new Set<string>([
  'stage', 'podium', 'aisle', 'corridor', 'entrance', 'door', 'chandelier', 'perimeter',
  'carpet', 'stairs', 'balcony', 'arch', 'decal', 'stringLight', 'gazebo',
]);

const bucketKey = (ix: number, iz: number) => (ix + 512) * 1024 + (iz + 512);

function insertObstacle(plan: WalkPlan, o: Obstacle) {
  plan.obstacles.push(o);
  const ex = o.kind === 'disc' ? o.r : Math.abs(o.c) * o.hw + Math.abs(o.s) * o.hd;
  const ez = o.kind === 'disc' ? o.r : Math.abs(o.s) * o.hw + Math.abs(o.c) * o.hd;
  const margin = 0.5;
  for (let ix = Math.floor((o.x - ex - margin) / BUCKET_M); ix <= Math.floor((o.x + ex + margin) / BUCKET_M); ix += 1) {
    for (let iz = Math.floor((o.z - ez - margin) / BUCKET_M); iz <= Math.floor((o.z + ez + margin) / BUCKET_M); iz += 1) {
      const key = bucketKey(ix, iz);
      const list = plan.buckets.get(key);
      if (list) list.push(o);
      else plan.buckets.set(key, [o]);
    }
  }
}

/** Axe X local d'un groupe tourné de `deg` autour de Y (même sens que Three.js). */
function boxAt(x: number, z: number, w: number, d: number, deg: number): Obstacle {
  const rot = (deg * Math.PI) / 180;
  return { kind: 'box', x, z, hw: Math.max(0.02, w / 2), hd: Math.max(0.02, d / 2), c: Math.cos(rot), s: -Math.sin(rot) };
}

/** Pans de mur pleins : les portes s'ouvrent, les fenêtres non. */
function solidWallSpans(wall: RoomWallSegment, lengthM: number): Array<[number, number]> {
  const doors = (wall.openings ?? [])
    .filter((o) => o.kind === 'door' && lengthM > 0)
    .map((o) => [o.t * lengthM - o.widthM / 2, o.t * lengthM + o.widthM / 2] as [number, number])
    .sort((a, b) => a[0] - b[0]);
  const spans: Array<[number, number]> = [];
  let from = 0;
  for (const [a, b] of doors) {
    if (a > from) spans.push([from, a]);
    from = Math.max(from, b);
  }
  if (from < lengthM) spans.push([from, lengthM]);
  return spans;
}

/** Relève tout ce qui arrête un marcheur dans la salle. */
export function buildWalkPlan({ blueprint, walls, seats, storyVisible = () => true }: WalkPlanInput): WalkPlan {
  const widthM = blueprint.canvas?.widthM > 0 ? blueprint.canvas.widthM : 20;
  const depthM = blueprint.canvas?.heightM > 0 ? blueprint.canvas.heightM : 16;
  const plan: WalkPlan = { halfW: widthM / 2, halfD: depthM / 2, obstacles: [], buckets: new Map() };
  const toX = (pct: number) => (pct / 100 - 0.5) * widthM;
  const toZ = (pct: number) => (pct / 100 - 0.5) * depthM;

  for (const wall of walls) {
    if (!storyVisible(wall.storyId)) continue;
    const ax = toX(wall.start.x);
    const az = toZ(wall.start.y);
    const dx = toX(wall.end.x) - ax;
    const dz = toZ(wall.end.y) - az;
    const length = Math.hypot(dx, dz);
    if (length < 0.05) continue;
    const c = dx / length;
    const s = dz / length;
    for (const [from, to] of solidWallSpans(wall, length)) {
      const mid = (from + to) / 2;
      insertObstacle(plan, { kind: 'box', x: ax + c * mid, z: az + s * mid, hw: (to - from) / 2, hd: Math.max(0.05, (wall.thicknessM || 0.15) / 2), c, s });
    }
  }

  for (const f of blueprint.fixtures ?? []) {
    if (WALKABLE_FIXTURES.has(f.kind) || !storyVisible(f.storyId)) continue;
    // Tapis et pelouses : on marche dessus.
    if (f.homeStyle === 'rug' || f.landscapeStyle === 'garden') continue;
    const w = (f.w / 100) * widthM;
    const d = (f.h / 100) * depthM;
    const x = toX(f.x + f.w / 2);
    const z = toZ(f.y + f.h / 2);
    // Écran accroché en hauteur : on passe dessous.
    if (f.kind === 'screen' && (f.screenElevationM ?? 0) > 1.9) continue;
    if (f.kind === 'parasol') insertObstacle(plan, { kind: 'disc', x, z, r: 0.12 });
    else if (f.kind === 'landscape' && f.landscapeStyle && ['oak', 'palm', 'olive', 'cypress'].includes(f.landscapeStyle)) {
      insertObstacle(plan, { kind: 'disc', x, z, r: Math.min(0.45, Math.max(0.15, Math.min(w, d) * 0.12)) });
    } else if (f.kind === 'column' || f.kind === 'pillar' || f.kind === 'fountain') {
      insertObstacle(plan, { kind: 'disc', x, z, r: Math.min(w, d) / 2 });
    } else insertObstacle(plan, boxAt(x, z, w, d, f.rotation ?? 0));
  }

  for (const item of blueprint.furniture ?? []) {
    if (item.kind !== 'table' || !storyVisible(item.storyId)) continue;
    const [w, d] = tablePlateSizeMeters(item.shape, item.capacity, {
      customWidthM: item.customWidthM,
      customDepthM: item.customDepthM,
      customRadiusM: item.customRadiusM,
    }, item.seatingSide);
    const x = toX(item.x);
    const z = toZ(item.y);
    const round = item.shape === 'round' || item.shape === 'cocktail' || item.shape === 'highTop';
    if (round) insertObstacle(plan, { kind: 'disc', x, z, r: Math.max(w, d) / 2 });
    else insertObstacle(plan, boxAt(x, z, w, d, item.rotation ?? 0));
  }

  for (const seat of seats) {
    insertObstacle(plan, { kind: 'disc', x: seat.x, z: seat.z, r: seat.standing ? PERSON_RADIUS_M : SEAT_RADIUS_M });
  }
  return plan;
}

/** Distance signée au bord d'un obstacle (négative dedans) et direction pour s'en écarter. */
function pushFrom(o: Obstacle, x: number, z: number): { dist: number; nx: number; nz: number } {
  const dx = x - o.x;
  const dz = z - o.z;
  if (o.kind === 'disc') {
    const d = Math.hypot(dx, dz);
    return d > 1e-6 ? { dist: d - o.r, nx: dx / d, nz: dz / d } : { dist: -o.r, nx: 1, nz: 0 };
  }
  const lx = dx * o.c + dz * o.s;
  const lz = -dx * o.s + dz * o.c;
  const qx = Math.abs(lx) - o.hw;
  const qz = Math.abs(lz) - o.hd;
  let nlx: number;
  let nlz: number;
  let dist: number;
  if (qx > 0 && qz > 0) {
    dist = Math.hypot(qx, qz);
    nlx = (qx / dist) * Math.sign(lx || 1);
    nlz = (qz / dist) * Math.sign(lz || 1);
  } else if (qx > qz) {
    dist = qx;
    nlx = Math.sign(lx || 1);
    nlz = 0;
  } else {
    dist = qz;
    nlx = 0;
    nlz = Math.sign(lz || 1);
  }
  return { dist, nx: nlx * o.c - nlz * o.s, nz: nlx * o.s + nlz * o.c };
}

function near(plan: WalkPlan, x: number, z: number): Obstacle[] {
  return plan.buckets.get(bucketKey(Math.floor(x / BUCKET_M), Math.floor(z / BUCKET_M))) ?? [];
}

/** Place libre autour d'un point (m), plafonnée à 0,5 m : négative dans un obstacle ou hors de la salle. */
export function walkClearance(plan: WalkPlan, x: number, z: number): number {
  let best = Math.min(0.5, plan.halfW - Math.abs(x), plan.halfD - Math.abs(z));
  for (const o of near(plan, x, z)) best = Math.min(best, pushFrom(o, x, z).dist);
  return best;
}

export function canStandAt(plan: WalkPlan, x: number, z: number): boolean {
  return walkClearance(plan, x, z) >= WALKER_RADIUS_M - 1e-3;
}

/** Écarte le marcheur de tout ce qu'il touche. */
function settle(plan: WalkPlan, p: WalkPoint) {
  for (let i = 0; i < 4; i += 1) {
    let moved = false;
    for (const o of near(plan, p.x, p.z)) {
      const { dist, nx, nz } = pushFrom(o, p.x, p.z);
      const over = WALKER_RADIUS_M - dist;
      if (over > 1e-4) {
        p.x += nx * over;
        p.z += nz * over;
        moved = true;
      }
    }
    const limX = plan.halfW - WALKER_RADIUS_M;
    const limZ = plan.halfD - WALKER_RADIUS_M;
    p.x = Math.max(-limX, Math.min(limX, p.x));
    p.z = Math.max(-limZ, Math.min(limZ, p.z));
    if (!moved) return;
  }
}

/** Avance de (dx, dz) en glissant le long des obstacles ; ne traverse jamais un mur. */
export function walkStep(plan: WalkPlan, from: WalkPoint, dx: number, dz: number): WalkPoint {
  const dist = Math.hypot(dx, dz);
  if (dist < 1e-6) return { x: from.x, z: from.z };
  const steps = Math.max(1, Math.ceil(dist / 0.08));
  let cur = { x: from.x, z: from.z };
  for (let i = 0; i < steps; i += 1) {
    const next = { x: cur.x + dx / steps, z: cur.z + dz / steps };
    settle(plan, next);
    const free = walkClearance(plan, next.x, next.z);
    // Coincé entre deux obstacles : on ne force pas le passage, mais on laisse toujours en sortir.
    if (free < WALKER_RADIUS_M - 0.02 && free <= walkClearance(plan, cur.x, cur.z)) return cur;
    cur = next;
  }
  return cur;
}

/** Endroit libre le plus proche d'un point (pour se lever de sa chaise ou viser le sol sous une table). */
export function nearestFreeSpot(plan: WalkPlan, p: WalkPoint, maxM = 6): WalkPoint | null {
  const limX = plan.halfW - WALKER_RADIUS_M;
  const limZ = plan.halfD - WALKER_RADIUS_M;
  const x0 = Math.max(-limX, Math.min(limX, p.x));
  const z0 = Math.max(-limZ, Math.min(limZ, p.z));
  if (canStandAt(plan, x0, z0)) return { x: x0, z: z0 };
  for (let r = 0.1; r <= maxM; r += 0.1) {
    const n = Math.max(8, Math.ceil((Math.PI * 2 * r) / 0.12));
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2;
      const x = x0 + Math.sin(a) * r;
      const z = z0 + Math.cos(a) * r;
      if (canStandAt(plan, x, z)) return { x, z };
    }
  }
  return null;
}

/** Ligne droite dégagée entre deux points ? */
function clearLine(plan: WalkPlan, a: WalkPoint, b: WalkPoint): boolean {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const n = Math.ceil(d / 0.1);
  for (let i = 1; i <= n; i += 1) {
    if (!canStandAt(plan, a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n)) return false;
  }
  return true;
}

/** File de priorité minimale (A*). */
class MinHeap {
  private ids: number[] = [];
  private costs: number[] = [];
  get size() { return this.ids.length; }
  push(id: number, cost: number) {
    let i = this.ids.length;
    this.ids.push(id);
    this.costs.push(cost);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (this.costs[up] <= cost) break;
      this.ids[i] = this.ids[up];
      this.costs[i] = this.costs[up];
      i = up;
    }
    this.ids[i] = id;
    this.costs[i] = cost;
  }
  pop(): number {
    const top = this.ids[0];
    const id = this.ids.pop() as number;
    const cost = this.costs.pop() as number;
    const n = this.ids.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let k = i * 2 + 1;
        if (k >= n) break;
        if (k + 1 < n && this.costs[k + 1] < this.costs[k]) k += 1;
        if (this.costs[k] >= cost) break;
        this.ids[i] = this.ids[k];
        this.costs[i] = this.costs[k];
        i = k;
      }
      this.ids[i] = id;
      this.costs[i] = cost;
    }
    return top;
  }
}

/**
 * Chemin à pied jusqu'à un point, en contournant tables et murs. Si le point est
 * inaccessible, on s'en approche au plus près. Liste vide = déjà arrivé ou coincé.
 */
export function findWalkPath(plan: WalkPlan, from: WalkPoint, to: WalkPoint): WalkPoint[] {
  const start = nearestFreeSpot(plan, from, 2);
  const goal = nearestFreeSpot(plan, to, 3);
  if (!start || !goal) return [];
  if (clearLine(plan, start, goal)) return Math.hypot(goal.x - from.x, goal.z - from.z) > 0.05 ? [goal] : [];

  const width = plan.halfW * 2;
  const depth = plan.halfD * 2;
  const cell = Math.max(CELL_M, Math.sqrt((width * depth) / MAX_CELLS));
  const cols = Math.max(1, Math.ceil(width / cell));
  const rows = Math.max(1, Math.ceil(depth / cell));
  const px = (i: number) => -plan.halfW + ((i % cols) + 0.5) * cell;
  const pz = (i: number) => -plan.halfD + (Math.floor(i / cols) + 0.5) * cell;
  /** 0 = pas encore vu, 1 = libre, 2 = occupé. */
  const state = new Uint8Array(cols * rows);
  const free = (i: number) => {
    if (!state[i]) state[i] = canStandAt(plan, px(i), pz(i)) ? 1 : 2;
    return state[i] === 1;
  };
  const cellOf = (p: WalkPoint) => {
    const c0 = Math.max(0, Math.min(cols - 1, Math.floor((p.x + plan.halfW) / cell)));
    const r0 = Math.max(0, Math.min(rows - 1, Math.floor((p.z + plan.halfD) / cell)));
    // Case libre la plus proche, reliée en ligne droite au point.
    let best = -1;
    let bestD = Infinity;
    for (let r = r0 - 2; r <= r0 + 2; r += 1) {
      for (let c = c0 - 2; c <= c0 + 2; c += 1) {
        if (r < 0 || c < 0 || r >= rows || c >= cols) continue;
        const i = r * cols + c;
        const d = Math.hypot(px(i) - p.x, pz(i) - p.z);
        if (d < bestD && free(i) && clearLine(plan, p, { x: px(i), z: pz(i) })) {
          best = i;
          bestD = d;
        }
      }
    }
    return best;
  };
  const s = cellOf(start);
  const g = cellOf(goal);
  if (s < 0) return [];

  const cost = new Float32Array(cols * rows).fill(Infinity);
  const parent = new Int32Array(cols * rows).fill(-1);
  const heap = new MinHeap();
  const h = (i: number) => Math.hypot(px(i) - goal.x, pz(i) - goal.z);
  cost[s] = 0;
  heap.push(s, h(s));
  let nearest = s;
  let nearestH = h(s);
  const done = new Uint8Array(cols * rows);
  while (heap.size > 0) {
    const i = heap.pop();
    if (done[i]) continue;
    done[i] = 1;
    if (i === g) { nearest = g; break; }
    const hi = h(i);
    if (hi < nearestH) { nearest = i; nearestH = hi; }
    const c0 = i % cols;
    const r0 = Math.floor(i / cols);
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        if (!dr && !dc) continue;
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || c < 0 || r >= rows || c >= cols) continue;
        const j = r * cols + c;
        if (done[j] || !free(j)) continue;
        // Pas de coin coupé entre deux obstacles.
        if (dr && dc && (!free(r0 * cols + c) || !free(r * cols + c0))) continue;
        const next = cost[i] + (dr && dc ? Math.SQRT2 : 1) * cell;
        if (next < cost[j] - 1e-6) {
          cost[j] = next;
          parent[j] = i;
          heap.push(j, next + h(j));
        }
      }
    }
  }

  const raw: WalkPoint[] = [];
  for (let i = nearest; i >= 0; i = parent[i]) raw.push({ x: px(i), z: pz(i) });
  raw.reverse();
  if (nearest === g) raw.push(goal);
  // Ligne la plus tendue possible : on saute les étapes visibles directement.
  const path: WalkPoint[] = [];
  let at: WalkPoint = start;
  let k = 0;
  while (k < raw.length) {
    let far = k;
    for (let j = Math.min(raw.length - 1, k + 120); j > k; j -= 1) {
      if (clearLine(plan, at, raw[j])) { far = j; break; }
    }
    path.push(raw[far]);
    at = raw[far];
    k = far + 1;
  }
  return path;
}

/**
 * Tour de la salle : une boucle le long des murs, en contournant tables et scène,
 * qui part de l'endroit où l'on se trouve et y revient.
 */
export function planWalkTour(plan: WalkPlan, from: WalkPoint): WalkPoint[] {
  const inX = Math.max(0.6, Math.min(2.2, plan.halfW * 0.22));
  const inZ = Math.max(0.6, Math.min(2.2, plan.halfD * 0.22));
  const w = plan.halfW - inX;
  const d = plan.halfD - inZ;
  const loop: WalkPoint[] = [
    { x: -w, z: -d }, { x: 0, z: -d }, { x: w, z: -d }, { x: w, z: 0 },
    { x: w, z: d }, { x: 0, z: d }, { x: -w, z: d }, { x: -w, z: 0 },
  ];
  let first = 0;
  loop.forEach((p, i) => {
    if (Math.hypot(p.x - from.x, p.z - from.z) < Math.hypot(loop[first].x - from.x, loop[first].z - from.z)) first = i;
  });
  const stops = [...loop.slice(first), ...loop.slice(0, first), loop[first], from];
  const out: WalkPoint[] = [];
  let at = from;
  for (const stop of stops) {
    const leg = findWalkPath(plan, at, stop);
    if (leg.length === 0) continue;
    out.push(...leg);
    at = leg[leg.length - 1];
  }
  return out;
}

export function walkPathLength(from: WalkPoint, path: WalkPoint[]): number {
  let total = 0;
  let at = from;
  for (const p of path) {
    total += Math.hypot(p.x - at.x, p.z - at.z);
    at = p;
  }
  return total;
}

/** Sens de marche demandé au clavier (positions physiques : ZQSD en AZERTY, WASD en QWERTY). */
export function keysToStick(codes: ReadonlySet<string>): { x: number; y: number; turn: number } {
  const on = (...names: string[]) => (names.some((n) => codes.has(n)) ? 1 : 0);
  return {
    x: on('KeyD') - on('KeyA'),
    y: on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'),
    turn: on('ArrowLeft') - on('ArrowRight'),
  };
}

/** Déplacement monde pour un manche (x à droite, y en avant) et un cap (0 = vers +Z). */
export function stickToWorld(stick: { x: number; y: number }, yaw: number): WalkPoint {
  const len = Math.hypot(stick.x, stick.y);
  const k = len > 1 ? 1 / len : 1;
  const f = stick.y * k;
  const r = stick.x * k;
  // À droite quand on regarde vers +Z, c'est −X.
  return { x: Math.sin(yaw) * f - Math.cos(yaw) * r, z: Math.cos(yaw) * f + Math.sin(yaw) * r };
}
