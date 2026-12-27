import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { CLIPS_BY_SITUATION } from './avatarPoses.ts';
import { castGuest, clipMoment } from './avatarCasting.ts';
import { AVATAR_FILES_VERSION } from './avatarSkeleton.ts';
import { buildGuestSimulation } from './roomGuestSimulation.ts';
import type { RoomLayoutBlueprint } from './roomLayoutUtils.ts';

const table = { id: 't', kind: 'table', name: 'Table', shape: 'round', capacity: 40, chairType: 'CHAIR', x: 30, y: 30 };
const dance = { id: 'z', kind: 'zone', zoneKind: 'dance', label: 'Piste', x: 50, y: 50, w: 40, h: 40 };
const room = { canvas: { widthM: 20, heightM: 16 }, fixtures: [], furniture: [table, dance], metadata: {} } as unknown as RoomLayoutBlueprint;
const guests = buildGuestSimulation(room, { fill: 1, dancing: true }).guests;

test('le corps et la tête suivent le sexe de l’invité', () => {
  for (const sex of ['female', 'male'] as const) {
    for (const g of guests) {
      const cast = castGuest({ ...g, sex, style: sex === 'male' && g.style === 'dress' ? 'suit' : g.style, headwrap: sex === 'male' ? null : g.headwrap });
      const letter = sex === 'female' ? 'f-' : 'm-';
      assert.ok(cast.body.startsWith(letter) && cast.head.startsWith(letter), `${sex} : ${cast.body}, ${cast.head}`);
    }
  }
});

test('un invité garde le même visage, et la salle est variée', () => {
  for (const g of guests) assert.deepEqual(castGuest(g), castGuest({ ...g }));
  assert.ok(new Set(guests.map((g) => castGuest(g).head)).size >= 6);
});

test('la posture va avec la situation', () => {
  for (const g of guests) {
    const { clip, phase } = castGuest(g);
    const allowed = g.pose === 'dancing' ? CLIPS_BY_SITUATION.dancing : g.pose === 'standing' ? CLIPS_BY_SITUATION.standing : CLIPS_BY_SITUATION[g.atTable ? 'seatedAtTable' : 'seated'];
    assert.ok(allowed.includes(clip));
    assert.ok(phase >= 0 && phase < 1);
    const u = clipMoment({ clip, phase }, 12.3);
    assert.ok(Number.isFinite(u));
  }
});

test('le sexe donné par l’invitation l’emporte, et un homme ne porte ni robe ni foulard', () => {
  const seatOccupants = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`t:${i}`, { name: `Invité ${i}`, sex: i % 2 ? 'male' as const : 'female' as const }]));
  const seated = buildGuestSimulation(room, { dancing: false, seatOccupants }).guests;
  assert.equal(seated.length, 40);
  for (const g of seated) {
    assert.equal(g.sex, Number(g.id.split(':')[1]) % 2 ? 'male' : 'female');
    if (g.sex === 'male') {
      assert.notEqual(g.style, 'dress');
      assert.equal(g.headwrap, null);
    }
  }
});

test('chacun a son gabarit, et une photo garde les proportions et les lèvres de la personne', () => {
  const casts = guests.map((g) => castGuest(g));
  for (const c of casts) assert.ok(c.build.every((v) => v >= 0 && v <= 1));
  assert.ok(new Set(casts.map((c) => c.build[0].toFixed(2))).size > guests.length / 2);
  for (const c of casts) if (c.talking) assert.ok(['talk', 'talk2', 'chat'].includes(c.clip), c.clip);
  assert.ok(casts.some((c) => c.talking) && casts.some((c) => !c.talking));
  for (const g of guests) {
    const { build, talking } = castGuest({ ...g, photoUrl: 'https://exemple.test/p.jpg' });
    assert.deepEqual(build.slice(0, 2), [0.5, 0.5]);
    assert.equal(talking, false);
  }
});

test('chaque tenue et chaque tête distribuée existe dans les modèles publiés', () => {
  const models = JSON.parse(readFileSync(new URL('../../public/avatars/avatars.json', import.meta.url), 'utf8')) as Record<string, unknown>;
  const maps = JSON.stringify(models).match(/"(?:tenue|tete|coiffure|plis|peau)-[a-z-]+"/g) ?? [];
  for (const g of guests) {
    const { body, head } = castGuest(g);
    assert.ok(models[body] && models[head], `${body}, ${head}`);
  }
  assert.ok(maps.length > 0);
  for (const m of new Set(maps)) assert.ok(existsSync(new URL(`../../public/avatars/${m.slice(1, -1)}.webp`, import.meta.url)), m);
});

test('l’adresse des modèles change avec leur contenu', () => {
  const dir = new URL('../../public/avatars/', import.meta.url);
  const hash = createHash('sha256');
  for (const name of readdirSync(dir).sort()) {
    if (name === 'avatars.bin' || name === 'avatars.json' || name.endsWith('.webp')) hash.update(readFileSync(new URL(name, dir)));
  }
  assert.equal(AVATAR_FILES_VERSION, hash.digest('hex').slice(0, 10));
});
