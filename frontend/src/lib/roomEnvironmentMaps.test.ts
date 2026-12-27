import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { environmentMapUrl } from './roomEnvironmentMaps.ts';
import { lightingPresetGroups, resolveLightingPreset } from './roomRenderQuality.ts';

test('chaque éclairage a son panorama, servi par le site', () => {
  for (const preset of lightingPresetGroups.flatMap((g) => g.presets)) {
    const url = environmentMapUrl(resolveLightingPreset(preset, 'BANQUET').environmentPreset);
    const file = new URL(`../../public${url}`, import.meta.url);
    assert.ok(existsSync(file), `${preset} : ${url} manque`);
    assert.match(readFileSync(file).subarray(0, 60).toString('latin1'), /^#\?RADIANCE\n/);
  }
});
