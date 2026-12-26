import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CLIPS_BY_SITUATION } from './avatarPoses.ts';
import { castGuest, clipMoment } from './avatarCasting.ts';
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
