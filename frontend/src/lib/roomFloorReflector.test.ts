import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../../', import.meta.url);

test('la ligne de drei remplacée par le reflet de Fresnel existe toujours', () => {
  const ours = readFileSync(new URL('src/components/room/FloorReflectorMaterial.tsx', root), 'utf8');
  const line = /const DREI_MIX = '([^']+)'/.exec(ours)?.[1];
  assert.ok(line);
  const drei = readFileSync(new URL('node_modules/@react-three/drei/materials/MeshReflectorMaterial.js', root), 'utf8');
  assert.ok(drei.includes(line), 'drei a changé son matériau : revoir FresnelReflectorMaterial');
});
