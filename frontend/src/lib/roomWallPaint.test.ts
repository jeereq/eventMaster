import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanWallBands, clipToWallPieces, MAX_WALL_BANDS, nextWallBand, wallFieldM } from './roomWallPaint.ts';

const red = '#7d3b36';
const blue = '#1c93c4';

test('les bandes sont remises dans l’ordre, dans le mur et sans chevauchement', () => {
  const bands = cleanWallBands([
    { fromM: 2.4, toM: 3.6, color: blue },
    { fromM: 0.9, toM: 0, color: red },
    { fromM: 0.8, toM: 1, color: '#1c1c1e' },
    { fromM: 1, toM: 2, color: 'rouge' },
    { fromM: 'x', toM: 2, color: red },
  ], 3);
  assert.deepEqual(bands, [
    { fromM: 0, toM: 0.9, color: red },
    { fromM: 0.9, toM: 1, color: '#1c1c1e' },
    { fromM: 2.4, toM: 3, color: blue },
  ]);
  assert.deepEqual(cleanWallBands(undefined, 3), []);
  assert.equal(cleanWallBands(Array.from({ length: 20 }, (_, i) => ({ fromM: i * 0.1, toM: i * 0.1 + 0.05, color: red })), 3).length, MAX_WALL_BANDS);
});

test('la fresque prend la place laissée entre le soubassement et la frise', () => {
  const bands = [{ fromM: 0, toM: 0.85, color: red }, { fromM: 0.85, toM: 0.98, color: '#1c1c1e' }, { fromM: 2.5, toM: 3, color: blue }];
  assert.deepEqual(wallFieldM(bands, 3), { fromM: 0.98, toM: 2.5 });
  assert.deepEqual(wallFieldM(undefined, 3), { fromM: 0, toM: 3 });
  // Un mur peint de haut en bas ne laisse rien : la fresque reprend tout le mur.
  assert.deepEqual(wallFieldM([{ fromM: 0, toM: 2.9, color: red }], 3), { fromM: 0, toM: 3 });
});

test('« Ajouter » propose le soubassement, puis la frise, puis un filet, puis plus rien', () => {
  const first = nextWallBand([], 3)!;
  assert.deepEqual([first.fromM, first.toM], [0, 0.9]);
  const second = nextWallBand([first], 3)!;
  assert.deepEqual([second.fromM, second.toM], [2.6, 3]);
  const third = nextWallBand([first, second], 3)!;
  assert.equal(third.fromM, 0.9);
  assert.equal(cleanWallBands([first, second, third], 3).length, 3);
  assert.equal(nextWallBand([{ fromM: 0, toM: 3, color: red }], 3), null);
});

test('une image peinte s’arrête au bord de la porte', () => {
  const pieces = [{ x0: -5, x1: -1, y0: 0, y1: 3 }, { x0: -1, x1: 1, y0: 2.2, y1: 3 }, { x0: 1, x1: 5, y0: 0, y1: 3 }];
  const parts = clipToWallPieces({ x0: -2, x1: 2, y0: 1, y1: 2 }, pieces);
  assert.deepEqual(parts, [{ x0: -2, x1: -1, y0: 1, y1: 2 }, { x0: 1, x1: 2, y0: 1, y1: 2 }]);
});
