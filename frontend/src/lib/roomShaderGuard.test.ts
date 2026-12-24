import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderChunk } from 'three';
import { guardFragmentOutput, installShaderGuard } from './roomShaderGuard.ts';

test('la protection s’ajoute après la couleur finale, une seule fois', () => {
  installShaderGuard();
  const once = ShaderChunk.opaque_fragment;
  assert.ok(once.indexOf('gl_FragColor = vec4( outgoingLight') < once.indexOf('isnan'));
  installShaderGuard();
  assert.equal(ShaderChunk.opaque_fragment, once);
  assert.equal(guardFragmentOutput(once), once);
});
