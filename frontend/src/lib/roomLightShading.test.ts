import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderChunk } from 'three';
import { lightenShading } from './roomLightShading.ts';

const chunks = { ...ShaderChunk } as unknown as Record<string, string>;

test('lampes hors de portée ignorées, reflet approché pour les lampes secondaires', () => {
  const out = lightenShading(chunks, false);
  assert.ok(!out.lights_physical_pars_fragment.includes('irradiance * BRDF_GGX_Multiscatter('));
  assert.ok(out.lights_physical_pars_fragment.includes('#define RE_Direct_Secondary RE_Direct_Quick'));
  assert.equal(out.lights_fragment_begin.match(/if \( directLight\.visible \) \{ RE_Direct/g)?.length, 5);
  assert.equal(out.common, chunks.common);
});

test('écran tactile : sans second calcul de velours ni de vernis', () => {
  const out = lightenShading(chunks, true);
  assert.ok(out.common.startsWith('#undef USE_SHEEN'));
  // Rejoué, le changement ne s'ajoute pas une seconde fois.
  assert.equal(lightenShading(out, true), out);
});
