import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moldedDiscGeometry } from '../components/room/furnitureGeometry.ts';

test('plateau rond : la matière est posée à plat, pas enroulée en cercles', () => {
  const r = 0.9;
  const { position, uv } = moldedDiscGeometry(r, 0.06).attributes;
  for (let i = 0; i < uv.count; i += 1) {
    assert.ok(Math.abs(uv.getX(i) - (position.getX(i) / (2 * r) + 0.5)) < 1e-5);
    assert.ok(Math.abs(uv.getY(i) - (0.5 - position.getZ(i) / (2 * r))) < 1e-5);
  }
});
