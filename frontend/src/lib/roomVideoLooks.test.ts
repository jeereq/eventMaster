import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clipFloorsToRoom, hangVideoCurtains, importedColumnLook, importedDoorLeaf, isLowTv, lowTvLook, standFreeScreens } from './roomVideoLooks.ts';
import { orientHomeFurniture } from './roomHomeFurniture.ts';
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

test('une télé vue par terre reste par terre, une télé accrochée garde son support', () => {
  const floor = lowTvLook('floor', 1.2)!;
  assert.ok(floor.screenElevationM < 0.4 && floor.screenTiltDeg < 0);
  assert.ok(lowTvLook('stand', 1.2)!.screenElevationM > 0.7);
  assert.equal(lowTvLook('wall', 1.2), undefined);
  assert.equal(isLowTv({ screenKind: 'wallTv', ...floor }), true);
  assert.equal(isLowTv({ screenKind: 'wallTv' }), false);

  const tv = { id: 'tv', kind: 'screen', x: 45, y: 45, w: 12, h: 1.2, screenKind: 'wallTv', ...floor } as RoomLayoutBlueprint['fixtures'][number];
  const fixtures = [tv];
  standFreeScreens(fixtures, [], { widthM: 10, heightM: 10 });
  assert.equal(fixtures[0].screenKind, 'wallTv');
});

test('un rideau filmé pend à sa fenêtre, jamais sur un mur de chambre', () => {
  const wall = (openings: unknown[]) => [{ id: 'g', start: { x: 0, y: 0 }, end: { x: 0, y: 100 }, heightM: 3, openings }] as unknown as RoomWallSegment[];
  const bare = { id: 'f', kind: 'window', t: 0.5, widthM: 1.2 };
  const bedroom = { widthM: 4.2, heightM: 4.4 };

  const hung = hangVideoCurtains(wall([bare]), '#5c6a1f', bedroom);
  assert.equal(hung.showCurtains, false);
  assert.deepEqual([hung.walls[0].openings![0].hasCurtains, hung.walls[0].openings![0].curtainColor], [true, '#5c6a1f']);

  const seen = wall([{ ...bare, hasCurtains: true, curtainColor: '#123456' }, { ...bare, id: 'f2' }]);
  assert.equal(hangVideoCurtains(seen, '#5c6a1f', bedroom).walls, seen);

  assert.equal(hangVideoCurtains(wall([]), '#5c6a1f', bedroom).showCurtains, false);
  assert.equal(hangVideoCurtains(wall([]), '#5c6a1f', { widthM: 20, heightM: 14 }).showCurtains, true);
});

test('un meuble de maison s’adosse au mur le plus proche', () => {
  const room = { widthM: 4, heightM: 4 };
  // Lit de 1,6 × 2 m, tête au mur du haut.
  assert.equal(orientHomeFurniture('lowBed', { x: 30, y: 0, w: 40, h: 50 }, room).rotation, 0);
  assert.equal(orientHomeFurniture('lowBed', { x: 30, y: 50, w: 40, h: 50 }, room).rotation, 180);
  // Couché sur le plan, tête au mur de gauche : même emprise, taille locale retournée.
  const left = orientHomeFurniture('bed', { x: 0, y: 30, w: 50, h: 40 }, room);
  assert.equal(left.rotation, 90);
  assert.deepEqual([left.w, left.h, left.x + left.w / 2, left.y + left.h / 2], [40, 50, 25, 50]);
  // Portant le long du mur de droite : il s’adosse par son long côté.
  assert.equal(orientHomeFurniture('clothesRack', { x: 88, y: 20, w: 12, h: 35 }, room).rotation, 270);
  // Loin de tout mur, l’angle donné décide ; de biais, il fait foi.
  assert.equal(orientHomeFurniture('bed', { x: 30, y: 24, w: 40, h: 50 }, room, 180).rotation, 180);
  assert.equal(orientHomeFurniture('bed', { x: 30, y: 24, w: 40, h: 50 }, room, 30).rotation, 30);
});
