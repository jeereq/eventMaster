import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RoomLayoutBlueprint, RoomWallSegment } from './roomLayoutUtils.ts';
import {
  WALKER_RADIUS_M,
  buildWalkPlan,
  canStandAt,
  findWalkPath,
  keysToStick,
  nearestFreeSpot,
  planWalkTour,
  stickToWorld,
  walkClearance,
  walkPathLength,
  walkStep,
} from './roomAvatarWalk.ts';

/** Salle de 10 × 10 m : une table ronde au centre, une cloison à x = 2 percée d'une porte à z = 3. */
function room(extra: Partial<RoomLayoutBlueprint> = {}) {
  return {
    canvas: { widthM: 10, heightM: 10 },
    fixtures: [],
    furniture: [{ id: 't', kind: 'table', name: 'Table', shape: 'round', capacity: 8, customRadiusM: 1, chairType: 'CHAIR', x: 50, y: 50 }],
    metadata: {},
    ...extra,
  } as unknown as RoomLayoutBlueprint;
}
const partition = {
  id: 'w', start: { x: 70, y: 0 }, end: { x: 70, y: 100 }, heightM: 3, thicknessM: 0.1, texture: 'plaster',
  openings: [{ id: 'd', kind: 'door', t: 0.8, widthM: 1, heightM: 2.1, style: 'single' }, { id: 'f', kind: 'window', t: 0.2, widthM: 1, heightM: 1, style: 'rectangular' }],
} as unknown as RoomWallSegment;

test('une table arrête le marcheur et il en fait le tour en glissant', () => {
  const plan = buildWalkPlan({ blueprint: room(), walls: [], seats: [] });
  assert.equal(canStandAt(plan, 0, 0), false);
  let p = { x: 0.4, z: -3 };
  for (let i = 0; i < 160; i += 1) {
    p = walkStep(plan, p, 0, 0.05);
    assert.ok(walkClearance(plan, p.x, p.z) >= WALKER_RADIUS_M - 0.02);
  }
  assert.ok(p.z > 1.2, `passé derrière la table : ${p.z}`);
});

test('on ne traverse ni mur ni fenêtre, même en allant très vite, mais on passe la porte', () => {
  const plan = buildWalkPlan({ blueprint: room({ furniture: [] }), walls: [partition], seats: [] });
  assert.ok(walkStep(plan, { x: 1, z: 0 }, 5, 0).x < 2);
  assert.ok(walkStep(plan, { x: 1, z: -3 }, 5, 0).x < 2, 'fenêtre fermée');
  assert.ok(walkStep(plan, { x: 1, z: 3 }, 3, 0).x > 3, 'porte ouverte');
});

test('le marcheur reste dans la salle', () => {
  const plan = buildWalkPlan({ blueprint: room({ furniture: [] }), walls: [], seats: [] });
  const p = walkStep(plan, { x: 0, z: 0 }, 30, -30);
  assert.ok(Math.abs(p.x) <= 5 && Math.abs(p.z) <= 5);
});

test('se lever de sa chaise place à l’endroit libre le plus proche', () => {
  const seat = { x: 0, z: 1.3 };
  const plan = buildWalkPlan({ blueprint: room(), walls: [], seats: [seat] });
  const spot = nearestFreeSpot(plan, seat);
  assert.ok(spot && canStandAt(plan, spot.x, spot.z));
  assert.ok(Math.hypot(spot.x - seat.x, spot.z - seat.z) < 0.7);
});

test('le chemin contourne la table et passe par la porte', () => {
  const plan = buildWalkPlan({ blueprint: room(), walls: [partition], seats: [] });
  const path = findWalkPath(plan, { x: -3, z: 0 }, { x: 4, z: -3 });
  assert.ok(path.length >= 2);
  const end = path[path.length - 1];
  assert.ok(Math.hypot(end.x - 4, end.z + 3) < 0.05);
  // Suivi pas à pas, il ne touche rien.
  let at = { x: -3, z: 0 };
  for (const p of path) {
    const n = Math.ceil(Math.hypot(p.x - at.x, p.z - at.z) / 0.1);
    for (let i = 1; i <= n; i += 1) assert.ok(canStandAt(plan, at.x + ((p.x - at.x) * i) / n, at.z + ((p.z - at.z) * i) / n));
    at = p;
  }
});

test('un endroit inaccessible : on s’en approche au plus près', () => {
  const closed = { ...partition, openings: [] } as RoomWallSegment;
  const plan = buildWalkPlan({ blueprint: room({ furniture: [] }), walls: [closed], seats: [] });
  const path = findWalkPath(plan, { x: 0, z: 0 }, { x: 4, z: 0 });
  const end = path[path.length - 1];
  assert.ok(end.x > 1.4 && end.x < 2);
});

test('le tour de la salle longe les murs et revient au départ', () => {
  const plan = buildWalkPlan({ blueprint: room(), walls: [], seats: [] });
  const from = { x: -2, z: 0.5 };
  const tour = planWalkTour(plan, from);
  const end = tour[tour.length - 1];
  assert.ok(Math.hypot(end.x - from.x, end.z - from.z) < 0.1);
  assert.ok(walkPathLength(from, tour) > 18);
  for (const side of [(p: { x: number }) => p.x > 2, (p: { x: number }) => p.x < -2]) assert.ok(tour.some(side));
});

test('tapis et scène se traversent, colonne et bar non', () => {
  const fixture = (kind: string, x: number) => ({ id: kind, kind, x, y: 48, w: 4, h: 4 });
  const plan = buildWalkPlan({
    blueprint: room({ furniture: [], fixtures: [fixture('carpet', 10), fixture('stage', 30), fixture('column', 60), fixture('bar', 80)] } as unknown as Partial<RoomLayoutBlueprint>),
    walls: [], seats: [],
  });
  assert.equal(canStandAt(plan, -3.8, 0), true);
  assert.equal(canStandAt(plan, -1.8, 0), true);
  assert.equal(canStandAt(plan, 1.2, 0), false);
  assert.equal(canStandAt(plan, 3.2, 0), false);
});

test('clavier et manette : avancer suit le regard, la droite est bien à droite', () => {
  assert.deepEqual(keysToStick(new Set(['KeyW', 'KeyD'])), { x: 1, y: 1, turn: 0 });
  assert.deepEqual(keysToStick(new Set(['ArrowDown', 'ArrowLeft'])), { x: 0, y: -1, turn: 1 });
  // Regard vers le nord du plan (−Z) : la droite est à +X.
  const right = stickToWorld({ x: 1, y: 0 }, Math.PI);
  assert.ok(right.x > 0.99);
  assert.ok(stickToWorld({ x: 0, y: 1 }, Math.PI).z < -0.99);
  const diagonal = stickToWorld({ x: 1, y: 1 }, 0);
  assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.z) - 1) < 1e-9);
});
