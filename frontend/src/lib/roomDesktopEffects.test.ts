import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSlownessWatch, REFLECTION_MAX_SEATS, resolveLightingEffects } from './roomDesktopEffects.ts';

const desktop = { quality: 'standard', desktop: true, seats: 64, reduceMotion: false, tooSlow: false } as const;

test('ordinateur en standard : reflets, halo et lustres éclairants', () => {
  const fx = resolveLightingEffects(desktop);
  assert.equal(fx.floorReflections, true);
  assert.equal(fx.glow, true);
  assert.ok(fx.chandelierLamps && fx.chandelierLamps.intensity > 1);
  assert.ok(fx.reflectionEvery.still > fx.reflectionEvery.moving);
});

test('téléphone, brouillon et ordinateur lent gardent le rendu simple', () => {
  for (const o of [{ desktop: false }, { quality: 'draft' as const }, { tooSlow: true }]) {
    const fx = resolveLightingEffects({ ...desktop, ...o });
    assert.equal(fx.floorReflections, false);
    assert.equal(fx.glow, false);
    // Le nombre de lampes ne change pas en route : tous les matériaux seraient refaits.
    assert.equal(Boolean(fx.chandelierLamps), 'tooSlow' in o);
  }
});

test('grande salle : pas de reflets, mais halo et lustres', () => {
  const fx = resolveLightingEffects({ ...desktop, seats: REFLECTION_MAX_SEATS + 1 });
  assert.equal(fx.floorReflections, false);
  assert.equal(fx.glow, true);
});

test('vitrine inchangée : reflets à chaque image, halo de sa propre chaîne', () => {
  const fx = resolveLightingEffects({ ...desktop, quality: 'showcase', desktop: false });
  assert.deepEqual(fx, { floorReflections: true, reflectionEvery: { moving: 1, still: 1 }, glow: false });
});

function run(watch: ReturnType<typeof createSlownessWatch>, fps: number, seconds: number) {
  let fired = 0;
  for (let i = 0; i < fps * seconds; i += 1) fired += watch.sample(1 / fps);
  return fired;
}

test('la lenteur se signale une seule fois, si elle dure', () => {
  assert.equal(run(createSlownessWatch(), 60, 30), 0);
  assert.equal(run(createSlownessWatch(), 30, 30), 0);
  assert.equal(run(createSlownessWatch(), 15, 30), 1);
  // Très lent : deux crans d'un coup.
  assert.equal(run(createSlownessWatch(), 8, 30), 2);
});

test('après un cran, la mesure reprend plus vite', () => {
  assert.equal(run(createSlownessWatch(true), 20, 3), 0);
  assert.equal(run(createSlownessWatch(false), 20, 3), 1);
});

test('le démarrage, un ralentissement bref et un onglet masqué ne comptent pas', () => {
  const watch = createSlownessWatch();
  assert.equal(run(watch, 10, 2.4), 0);
  assert.equal(run(watch, 60, 5), 0);
  assert.equal(run(watch, 15, 1.4), 0);
  assert.equal(run(watch, 60, 5), 0);
  for (let i = 0; i < 10; i += 1) assert.equal(watch.sample(3), 0);
  assert.equal(run(watch, 60, 5), 0);
});

test('moins de deux images par seconde : signalé aussi', () => {
  assert.equal(run(createSlownessWatch(), 1.25, 20), 2);
});
