import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BoxGeometry } from 'three';
import { wallPieceGeometry } from './roomWallGeometry.ts';

const L = 10;
const H = 4;

/** Coordonnées de texture des sommets d’une face, avec leur position sur le mur. */
function face(geo: BoxGeometry, cx: number, cy: number, sign: 1 | -1) {
  const [p, n, uv] = ['position', 'normal', 'uv'].map((k) => geo.getAttribute(k));
  return Array.from({ length: uv.count }, (_, i) => i)
    .filter((i) => n.getZ(i) === sign)
    .map((i) => ({ x: p.getX(i) + cx, y: p.getY(i) + cy, u: uv.getX(i), v: uv.getY(i) }));
}

test('le motif garde sa taille réelle dans chaque morceau de mur', () => {
  // Bandeau étroit au-dessus d’une fenêtre : 1 m sur 10 m de mur, 0,5 m sur 4 m de haut.
  const pts = face(wallPieceGeometry({ x0: 2, x1: 3, y0: 3.5, y1: 4 }, L, H, 0.2), 2.5, 3.75, 1);
  const us = pts.map((p) => p.u);
  const vs = pts.map((p) => p.v);
  assert.ok(Math.abs(Math.max(...us) - Math.min(...us) - 1 / L) < 1e-6);
  assert.ok(Math.abs(Math.max(...vs) - Math.min(...vs) - 0.5 / H) < 1e-6);
});

test('le motif se poursuit d’un morceau au suivant, sur les deux faces', () => {
  for (const side of [1, -1] as const) {
    const left = face(wallPieceGeometry({ x0: -5, x1: 2, y0: 0, y1: 4 }, L, H, 0.2), -1.5, 2, side);
    const right = face(wallPieceGeometry({ x0: 2, x1: 5, y0: 0, y1: 4 }, L, H, 0.2), 3.5, 2, side);
    const at = (pts: typeof left) => pts.filter((p) => Math.abs(p.x - 2) < 1e-6).map((p) => p.u);
    assert.equal(at(left).length, 2);
    for (const u of [...at(left), ...at(right)]) assert.ok(Math.abs(u - at(left)[0]) < 1e-6);
  }
});

test('un mur plein garde les mêmes coordonnées qu’avant', () => {
  const pts = face(wallPieceGeometry({ x0: -5, x1: 5, y0: 0, y1: 4 }, L, H, 0.2), 0, 2, 1);
  for (const p of pts) {
    assert.ok(Math.abs(p.u - (p.x + 5) / L) < 1e-6);
    assert.ok(Math.abs(p.v - p.y / H) < 1e-6);
  }
});
