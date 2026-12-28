import { test } from 'node:test';
import assert from 'node:assert/strict';
import { barHasShelves, importedBarBox, importedBarLook, standStoolsAtBars } from './roomImportedBar.ts';
import { PLAIN_CHAIR, clearTableChairs, importedChairType, importedSeatLook, usualSeenChair } from './roomImportedChairs.ts';
import { importedPlantHeightM, inferLandscapeStyle, isPottedPlant } from './roomImportedPlant.ts';
import { importedColumnLook, standFreeScreens } from './roomVideoLooks.ts';
import { tableSeatCanvasPose, type RoomLayoutBlueprint } from './roomLayoutUtils.ts';

type Fixture = RoomLayoutBlueprint['fixtures'][number];
type Furniture = RoomLayoutBlueprint['furniture'][number];
const canvas = { widthM: 10, heightM: 10 };
const near = (a: number, b: number, tol = 0.02) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);

test('un comptoir filmé sans étagères reste un comptoir seul, un bar garde ses bouteilles', () => {
  assert.equal(barHasShelves({ label: 'Comptoir carrelé à chichas' }), false);
  assert.equal(barHasShelves({ label: 'Comptoir de bar' }), true);
  assert.equal(barHasShelves({ label: 'Comptoir de bar', barBack: false }), false);
  const tiled = importedBarLook({ label: 'Comptoir carrelé à chichas' });
  assert.deepEqual([tiled.barFront, tiled.barBack, tiled.barStool], ['metro', 'none', 'none']);
  const bar = importedBarLook({ label: 'Bar', color: '#e9d9c4', barFront: 'paint', barTop: 'darkStone', barBack: true });
  assert.deepEqual([bar.barFront, bar.barTop, bar.barBack, bar.color], ['plain', 'blackMarble', undefined, '#e9d9c4']);
  assert.equal(bar.barMetal, 'black');
});

test('un bar à étagères prend la place de son allée, sans traverser le mur ni avaler ses tabourets', () => {
  // Adossé au mur du haut : il ne peut qu’avancer.
  const box = importedBarBox({ x: 30, y: 1, w: 36, h: 6, rotation: 0 }, true, canvas, { x: 1, y: 1, w: 98, h: 98 });
  near(box.y, 1);
  near(box.h, 17);
  // Loin du mur : la façade ne bouge pas.
  const free = importedBarBox({ x: 30, y: 30, w: 36, h: 6, rotation: 0 }, true, canvas);
  near(free.y + free.h, 36);
  // Sans étagères, un comptoir trop épais redevient un comptoir.
  near(importedBarBox({ x: 30, y: 1, w: 36, h: 20, rotation: 0 }, false, canvas, { x: 1, y: 1, w: 98, h: 98 }).h, 10);

  const bar = { id: 'b', kind: 'bar', rotation: 0, ...box } as Fixture;
  const stool = (x: number, y: number) => ({ id: `s${x}`, kind: 'chair', chairType: 'BARSTOOL', x, y, rotation: 0 }) as Furniture;
  const [inside, away] = standStoolsAtBars([stool(40, 11), stool(40, 60)], [bar], canvas);
  near(inside.y, 21.2);
  assert.equal(inside.kind === 'chair' && inside.rotation, 180);
  assert.equal(away.y, 60);
});

test('une chaise garde la couleur et le modèle vus, sans dorure inventée', () => {
  assert.deepEqual(importedSeatLook({}), {});
  assert.deepEqual(importedSeatLook({ chairStyle: 'slatted', color: '#8d9088' }), { chairStyle: 'slatted', chairSeatColor: '#8d9088', chairFrameColor: '#8d9088' });
  assert.equal(importedSeatLook({ chairStyle: 'woven', seatMaterial: 'plastic', color: '#6b2f35' }).chairFrameColor, undefined);
  assert.equal(importedSeatLook({ color: '#224488' }).chairFrameColor, '#3a3b3f');
  assert.notEqual(PLAIN_CHAIR.chairFrameColor, '#c9a227');
  assert.equal(importedChairType({ label: 'Chaise', chairStyle: 'barStool' }, 'BANQUET'), 'BARSTOOL');
  assert.equal(importedChairType({ label: 'Tabouret de bar' }, 'BANQUET'), 'BARSTOOL');
  assert.equal(importedChairType({ label: 'Chaise' }, 'BANQUET'), 'BANQUET');
});

test('une table aux chaises non décrites prend la chaise la plus vue du lieu', () => {
  assert.equal(usualSeenChair([{ count: 4 }]), undefined);
  assert.equal(usualSeenChair([
    { chairStyle: 'slatted', color: '#888888', count: 4 },
    { chairStyle: 'woven', color: '#6b2f35', count: 2 },
    { chairStyle: 'woven', color: '#6b2f35', count: 3 },
  ])?.chairStyle, 'woven');
});

const table = (over: object) => ({
  id: 't', kind: 'table', name: 'T', shape: 'square', capacity: 2, chairType: 'BANQUET', x: 50, y: 50, rotation: 0, customWidthM: 0.8, customDepthM: 0.8, ...over,
}) as Extract<Furniture, { kind: 'table' }>;

test('à une table carrée de deux, on s’assoit face à face', () => {
  const [a, b] = [0, 1].map((i) => tableSeatCanvasPose(table({}), i, canvas));
  near((a.x + b.x) / 2, 50, 0.1);
  near((a.y + b.y) / 2, 50, 0.1);
});

test('une petite table tourne pour que ses chaises ne soient pas dans la banquette', () => {
  const sofa = { id: 's', kind: 'loungeSofa', x: 40, y: 34, w: 20, h: 9, rotation: 0 } as Fixture;
  const [turned] = clearTableChairs([table({})], [sofa], canvas);
  const seats = [0, 1].map((i) => tableSeatCanvasPose(turned as ReturnType<typeof table>, i, canvas));
  for (const seat of seats) near(seat.y, 50, 0.1);
  // Rien ne gêne : la table reste comme elle a été vue.
  assert.equal(clearTableChairs([table({ rotation: 90 })], [], canvas)[0].rotation, 90);
});

test('une table de quatre trop près du mur fait un pas de côté, pas plus', () => {
  const room = { x: 0, y: 0, w: 100, h: 100 };
  const tight = table({ capacity: 4, y: 100 - (0.95 / canvas.heightM) * 100 });
  const [moved] = clearTableChairs([tight], [], canvas, room) as Array<typeof tight>;
  const seats = [0, 1, 2, 3].map((i) => tableSeatCanvasPose(moved, i, canvas));
  for (const seat of seats) assert.ok(seat.y < 98, String(seat.y));
  assert.ok(((tight.y - moved.y) / 100) * canvas.heightM <= 0.41);
  near(moved.x, 50, 0.1);
  // Bien placée, elle ne bouge pas.
  const free = table({ capacity: 4 });
  assert.deepEqual(clearTableChairs([free], [], canvas, room), [free]);
});

test('une chaise en plastique sans couleur lue est grise, pas bleu ardoise', () => {
  const look = importedSeatLook({ chairStyle: 'slatted', seatMaterial: 'plastic' });
  assert.equal(look.chairSeatColor, '#8a8985');
  assert.equal(look.chairFrameColor, '#8a8985');
  assert.equal(importedSeatLook({ seatMaterial: 'plastic', color: '#6b2f35' }).chairSeatColor, '#6b2f35');
});

test('le sapin de Noël et la plante en pot ne sont ni un cyprès, ni un chêne', () => {
  assert.equal(inferLandscapeStyle('Sapin de Noël'), 'christmasTree');
  assert.equal(inferLandscapeStyle('Plante en pot'), 'pottedPlant');
  assert.equal(inferLandscapeStyle('Palmier en pot'), 'pottedPlant');
  assert.equal(inferLandscapeStyle('Jardinière'), 'planter');
  assert.equal(inferLandscapeStyle('Palmier'), 'palm');
  assert.equal(inferLandscapeStyle('Arbre feuillu'), 'oak');
  assert.ok(isPottedPlant('Plante verte') && !isPottedPlant('Bouquet de roses'));
  near(importedPlantHeightM('christmasTree', undefined, 1.1), 1.98);
  assert.equal(importedPlantHeightM('christmasTree', 2.3, 1.1), 2.3);
  assert.equal(importedPlantHeightM('pottedPlant', undefined, 0.8), 1.5);
  assert.equal(importedPlantHeightM('hedge', undefined, 5), 1.3);
});

test('un poteau garde sa couleur, et porte le téléviseur accroché à côté de lui', () => {
  assert.equal(importedColumnLook({ label: 'Poteau décoré', color: '#d98a2b' }).columnMaterial, 'painted');
  const tv = { id: 'tv', kind: 'screen', screenKind: 'wallTv', rotation: 0, x: 42, y: 47, w: 15, h: 1.2 } as Fixture;
  const post = { id: 'p', kind: 'column', x: 48.5, y: 50, w: 3, h: 3 } as Fixture;
  const fixtures = [tv, post];
  standFreeScreens(fixtures, [], canvas);
  assert.equal(fixtures[0].screenKind, 'wallTv');
  // Devant le poteau, du côté où l’écran regarde (le bas du plan).
  near(fixtures[0].y, 53);
  near(fixtures[0].x + 7.5, 50);
  assert.ok((fixtures[0].screenElevationM ?? 0) > 1.8);
});
