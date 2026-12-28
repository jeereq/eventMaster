import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canTurnImported, chairRotation, clearChairsOfWalls, clearFixturesOfWalls, importedSide, orientImportedBox, trustedSide,
  turnedByHand, turnImportedItem, type PlanSide,
} from './roomImportOrientation.ts';
import { orientHomeFurniture } from './roomHomeFurniture.ts';
import type { RoomPlanVisionItem, RoomPlanVisionItemKind } from './roomPlanAi.ts';
import type { RoomLayoutBlueprint, RoomWallSegment } from './roomLayoutUtils.ts';

const canvas = { widthM: 20, heightM: 20 };
/** Emprise (m) d’un objet long de `a`, profond de `d`, contre un mur de la salle de 20 m. */
function against(side: PlanSide, a: number, d: number) {
  const m = side === 'top' ? [10 - a / 2, 0, a, d] : side === 'bottom' ? [10 - a / 2, 20 - d, a, d]
    : side === 'left' ? [0, 10 - a / 2, d, a] : [20 - d, 10 - a / 2, d, a];
  const [x, y, w, h] = m.map((v) => v * 5);
  return { x, y, w, h, cx: x + w / 2, cy: y + h / 2 };
}
const turn = (kind: RoomPlanVisionItemKind, side: PlanSide, a: number, d: number, faces?: PlanSide) => (
  orientImportedBox(kind, against(side, a, d), undefined, canvas, undefined, faces)
);
const SIDES: PlanSide[] = ['top', 'left', 'bottom', 'right'];

test('contre chaque mur, un meuble tourne le dos au mur', () => {
  for (const kind of ['bar', 'stage', 'screen', 'arch', 'partition', 'washBasin', 'instrument'] as const) {
    assert.deepEqual(SIDES.map((side) => turn(kind, side, 2, 0.8).rotation ?? 0), [0, 90, 180, 270], kind);
  }
});

test('un objet tourné garde son emprise au sol : sa taille locale est échangée', () => {
  const box = turn('arch', 'left', 2, 0.6);
  assert.deepEqual([box.w, box.h], [10, 3]);
  assert.deepEqual([box.x + box.w / 2, box.y + box.h / 2], [1.5, 50]);
});

test('une voiture est longue dans le sens de la marche, un escalier monte vers le mur', () => {
  const car = turn('car', 'top', 4.2, 1.8);
  assert.equal(car.rotation, 90);
  assert.ok(car.h > car.w);
  assert.equal(turn('car', 'left', 4.2, 1.8).rotation ?? 0, 0);
  // Volée de 3 m de long sur 1,2 m, au bout de laquelle se trouve le mur du haut.
  const stairs = { x: 47, y: 0, w: 6, h: 15, cx: 50, cy: 7.5 };
  assert.equal(orientImportedBox('stairs', stairs, undefined, canvas).rotation, 180);
  assert.equal(orientImportedBox('stairs', stairs, undefined, canvas, undefined, 'bottom').rotation ?? 0, 0);
});

test('le côté vu par l’IA l’emporte, sauf droit dans le mur', () => {
  const island = { x: 40, y: 20, w: 12, h: 4, cx: 46, cy: 22 };
  assert.equal(orientImportedBox('bar', island, undefined, canvas).rotation ?? 0, 0);
  assert.equal(orientImportedBox('bar', island, undefined, canvas, undefined, 'top').rotation, 180);
  assert.equal(turn('bar', 'top', 2.4, 0.8, 'top').rotation ?? 0, 0);
  assert.equal(trustedSide('left', against('left', 2, 0.8), canvas), undefined);
  assert.equal(orientHomeFurniture('bed', { x: 40, y: 20, w: 8, h: 10 }, canvas, undefined, 'top').rotation, 180);
  assert.equal(orientHomeFurniture('closet', { x: 40, y: 0, w: 8, h: 3 }, canvas, undefined, 'top').rotation, 0);
});

test('un angle de biais est gardé tel quel', () => {
  assert.equal(orientImportedBox('bar', against('top', 2, 0.8), 35, canvas, undefined, 'left').rotation, 35);
});

test('une chaise seule regarde sa table, sinon tourne le dos au mur', () => {
  const chair = { x: 20, y: 40, w: 2.5, h: 2.5 };
  const table = { x: 24, y: 39, w: 6, h: 4.5 };
  assert.equal(chairRotation(chair, {}, [table], canvas), 90);
  assert.equal(chairRotation(chair, { faces: 'left' }, [table], canvas), 270);
  assert.equal(chairRotation({ x: 97.5, y: 40, w: 2.5, h: 2.5 }, {}, [], canvas), 270);
  assert.equal(chairRotation({ x: 50, y: 50, w: 2.5, h: 2.5 }, {}, [], canvas), undefined);
});

test('une télé posée sur la ligne du mur ressort côté salle, et n’est pas déplacée deux fois', () => {
  const p = (x: number, y: number) => ({ x, y });
  const walls = [[p(0, 0), p(100, 0)], [p(100, 0), p(100, 100)], [p(100, 100), p(0, 100)], [p(0, 100), p(0, 0)]]
    .map(([start, end], i) => ({ id: `w${i}`, start, end, heightM: 3, thicknessM: 0.2 })) as RoomWallSegment[];
  const tv = { id: 'tv', kind: 'screen', x: 95, y: 49.75, w: 9, h: 0.5, rotation: 270 } as RoomLayoutBlueprint['fixtures'][number];
  const door = { ...tv, id: 'd', kind: 'door' } as RoomLayoutBlueprint['fixtures'][number];
  const [moved, kept] = clearFixturesOfWalls([tv, door], walls, canvas);
  // Mur de 20 cm centré à 20 m, télé de 10 cm : son milieu est à 19,85 m.
  assert.ok(Math.abs(((moved.x + moved.w / 2) / 100) * 20 - 19.85) < 1e-6);
  assert.equal(kept, door);
  assert.equal(clearFixturesOfWalls([moved], walls, canvas)[0], moved);

  const chairs = [{ id: 'c', kind: 'chair', x: 50, y: 99 }] as RoomLayoutBlueprint['furniture'];
  assert.ok(Math.abs((clearChairsOfWalls(chairs, walls, canvas)[0].y / 100) * 20 - 19.625) < 1e-6);
});

test('« Tourner » : un quart de tour horaire, autour du milieu, et quatre quarts ne changent rien', () => {
  const bed: RoomPlanVisionItem = { kind: 'homeFurniture', homeStyle: 'bed', anchor: 'box', x: 40, y: 0, w: 8, h: 10 };
  assert.equal(importedSide(bed, canvas), 'bottom');
  const once = turnImportedItem(bed, 1, canvas);
  assert.equal(importedSide(once, canvas), 'left');
  assert.deepEqual([once.w, once.h, once.x + once.w! / 2, once.y + once.h! / 2], [10, 8, 44, 5]);
  assert.equal(importedSide(turnImportedItem(bed, 2, canvas), canvas), 'top');
  assert.equal(importedSide(turnImportedItem(bed, 3, canvas), canvas), 'right');
  assert.equal(turnImportedItem(bed, 4, canvas), bed);
});

test('un objet tourné à la main garde le sens choisi, même dos à la salle', () => {
  const sofa: RoomPlanVisionItem = { kind: 'loungeSofa', anchor: 'box', x: 40, y: 0, w: 10, h: 4 };
  const flipped = turnImportedItem(sofa, 2, canvas);
  assert.equal(importedSide(flipped, canvas), 'top');
  assert.equal(turnedByHand(flipped, { x: 40, y: 0, w: 10, h: 4 }, canvas)?.rotation, 180);
});

test('un canapé long tourné contre un mur ne sort pas du plan', () => {
  const turnedSofa = turnImportedItem({ kind: 'loungeSofa', anchor: 'box', x: 40, y: 0, w: 20, h: 4 }, 1, canvas);
  assert.deepEqual([turnedSofa.w, turnedSofa.h, turnedSofa.y], [4, 20, 0]);
});

test('une table longue tourne, une table ronde et une porte non', () => {
  assert.equal(canTurnImported({ kind: 'table', shape: 'rect', w: 10, h: 4 }), true);
  assert.equal(canTurnImported({ kind: 'table', shape: 'round', w: 9, h: 9 }), false);
  assert.equal(canTurnImported({ kind: 'door', w: 5, h: 1 }), false);
  const table = turnImportedItem({ kind: 'table', shape: 'rect', anchor: 'box', x: 40, y: 40, w: 10, h: 4 }, 1, canvas);
  assert.deepEqual([table.w, table.h, table.faces], [4, 10, undefined]);
});
