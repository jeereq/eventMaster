import { test } from 'node:test';
import assert from 'node:assert/strict';
import { opensOutdoors, resolveWindowView } from './roomWindowView.ts';
import { clearEntrancePose } from './roomEntranceClearance.ts';
import { resolveLightingPreset } from './roomRenderQuality.ts';

test('fenêtres : un paysage en salle fermée, rien quand le ciel réel est affiché', () => {
  assert.equal(resolveWindowView(resolveLightingPreset('auto', 'BANQUET'), false), 'golden');
  assert.equal(resolveWindowView(resolveLightingPreset('auto', 'CONFERENCE'), false), 'day');
  assert.equal(resolveWindowView(resolveLightingPreset('auto', 'AMPHITHEATER'), false), 'dim');
  assert.equal(resolveWindowView(resolveLightingPreset('day', 'BANQUET'), true), null);
  assert.equal(resolveWindowView(resolveLightingPreset('day', 'BANQUET'), false), 'day');
  assert.equal(resolveWindowView(resolveLightingPreset('night', 'BANQUET'), false), null);
});

test('fenêtres : un mur extérieur donne dehors, une cloison donne sur la pièce voisine', () => {
  const walls = [
    { x0: -5, z0: -4, x1: 5, z1: -4 }, { x0: 5, z0: -4, x1: 5, z1: 4 },
    { x0: 5, z0: 4, x1: -5, z1: 4 }, { x0: -5, z0: 4, x1: -5, z1: -4 },
    { x0: 1, z0: -4, x1: 1, z1: 4 },
  ];
  assert.equal(opensOutdoors(0, -4, 0, -1, walls), true);
  assert.equal(opensOutdoors(5, 0, 1, 0, walls), true);
  assert.equal(opensOutdoors(1, 0, 1, 0, walls), false);
});

const canvas = { widthM: 20, heightM: 20 };
const pose = { pos: [0, 1.6, 8] as [number, number, number], target: [0, 1.1, 0] as [number, number, number] };

test('vue Entrée : inchangée si la voie est libre, même avec un tapis ou un lustre', () => {
  assert.equal(clearEntrancePose({ canvas, fixtures: [] }, pose), pose);
  assert.equal(clearEntrancePose({ canvas, fixtures: [{ kind: 'aisle', x: 45, y: 0, w: 10, h: 100 }, { kind: 'chandelier', x: 45, y: 80, w: 10, h: 10 }] }, pose), pose);
});

test('vue Entrée : sort du comptoir et reste dans la salle', () => {
  const next = clearEntrancePose({ canvas, fixtures: [{ kind: 'bar', x: 35, y: 86, w: 30, h: 8 }] }, pose);
  const [x, y, z] = next.pos;
  assert.equal(y, 1.6);
  assert.ok(Math.abs(x) > 3.5 || z < 6.7, `caméra encore au bar : ${x}, ${z}`);
  assert.ok(Math.abs(x) < 10 && Math.abs(z) < 10);
});
