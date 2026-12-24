import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ceilingFinishFromRoomType, resolveLightingPreset } from './roomRenderQuality.ts';

test('éclairage auto : salle simple et amphithéâtre ont leur propre profil', () => {
  const banquet = resolveLightingPreset('auto', 'BANQUET');
  const simple = resolveLightingPreset('auto', 'SIMPLE');
  const conference = resolveLightingPreset(undefined, 'CONFERENCE');
  const amphi = resolveLightingPreset(null, 'AMPHITHEATER');
  assert.notEqual(simple.keyColor, banquet.keyColor);
  assert.ok(amphi.keyIntensity < conference.keyIntensity, 'gradins plus sombres que la conférence');
  assert.ok((amphi.stageLight ?? 0) > 0, 'scène éclairée');
  assert.equal(conference.stageLight, undefined);
});

test('une ambiance choisie à la main ne dépend pas du type de salle', () => {
  assert.deepEqual(resolveLightingPreset('conference', 'AMPHITHEATER'), resolveLightingPreset('conference', 'BANQUET'));
  assert.deepEqual(resolveLightingPreset('neutral', 'SIMPLE'), resolveLightingPreset('neutral', 'TENT'));
});

test('plafond selon le type de salle', () => {
  assert.equal(ceilingFinishFromRoomType('CONFERENCE'), 'tiles');
  assert.equal(ceilingFinishFromRoomType('AMPHITHEATER'), 'dark');
  assert.equal(ceilingFinishFromRoomType('BANQUET'), 'paint');
  assert.equal(ceilingFinishFromRoomType('SIMPLE'), 'paint');
});
