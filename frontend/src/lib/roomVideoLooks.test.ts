import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clipFloorsToRoom, importedColumnLook, importedDoorLeaf, standFreeScreens } from './roomVideoLooks.ts';
import type { RoomLayoutBlueprint, RoomWallSegment } from './roomLayoutUtils.ts';

test('un poteau d’acier n’a ni pierre, ni base, ni chapiteau', () => {
  const look = importedColumnLook({ label: 'Poteau', columnShape: 'round', columnMaterial: 'metal', color: '#1b1b1d' });
  assert.deepEqual([look.columnShape, look.columnMaterial, look.columnCapital, look.columnBase], ['round', 'metal', 'none', 'none']);
  assert.equal(look.color, undefined);
});

test('sans forme donnée, le nom du poteau la dit ; sinon la colonne garde son aspect', () => {
  assert.equal(importedColumnLook({ label: 'Pylône treillis' }).columnShape, 'truss');
  assert.equal(importedColumnLook({ label: 'Poteau en béton' }).columnMaterial, 'concrete');
  assert.deepEqual(importedColumnLook({ label: 'Colonne' }), {});
  assert.deepEqual(importedColumnLook({ label: 'Colonne', columnShape: 'spirale' }), {});
});

test('un portail de 4 m est en tôle, une porte garde ce qui a été vu', () => {
  assert.deepEqual(importedDoorLeaf({ kind: 'door', t: 0.5, widthM: 4.2 }), { material: 'metal', color: '#2b2c30', frameColor: '#2b2c30', hasMat: false });
  assert.equal(importedDoorLeaf({ kind: 'door', t: 0.5, widthM: 0.9, material: 'wood', color: '#7a5536' }).color, '#7a5536');
  assert.deepEqual(importedDoorLeaf({ kind: 'door', t: 0.5, widthM: 0.9 }), {});
});

test('un téléviseur loin des murs est posé sur un pied au lieu de flotter', () => {
  const tv = (x: number) => ({ id: `tv${x}`, kind: 'screen', screenKind: 'wallTv', x, y: 45, w: 1.2, h: 12 }) as RoomLayoutBlueprint['fixtures'][number];
  const wall = { id: 'g', start: { x: 0, y: 0 }, end: { x: 0, y: 100 }, heightM: 3 } as RoomWallSegment;
  const fixtures = [tv(1), tv(40)];
  standFreeScreens(fixtures, [wall], { widthM: 10, heightM: 10 });
  assert.deepEqual(fixtures.map((f) => f.screenKind), ['wallTv', 'tvCart']);
  const open = [tv(1)];
  standFreeScreens(open, [], { widthM: 10, heightM: 10 });
  assert.equal(open[0].screenKind, 'tvCart');
});

test('un gazon s’arrête à l’axe du mur, une zone sans matière ne bouge pas', () => {
  const zone = (over: object) => ({ id: 'z', kind: 'zone', x: 0, y: 27, w: 53, h: 73, ...over }) as RoomLayoutBlueprint['furniture'][number];
  const [grass, vip] = clipFloorsToRoom([zone({ material: 'grass' }), zone({})], { x: 1, y: 1, w: 98, h: 98 });
  assert.deepEqual([grass.x, grass.y, (grass as { w: number }).w, (grass as { h: number }).h], [1, 27, 52, 72]);
  assert.equal(vip.x, 0);
});
