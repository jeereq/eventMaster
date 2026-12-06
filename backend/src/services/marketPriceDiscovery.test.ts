import assert from 'node:assert/strict';
import test from 'node:test';
import { discoveryCities, discoveryMaxCalls, isDiscoveryWindow, planDiscovery } from './marketPriceDiscovery.ts';

test('villes : Kinshasa et Lubumbashi par défaut, seules les villes ouvertes sont gardées', () => {
  assert.deepEqual(discoveryCities(undefined), ['Kinshasa', 'Lubumbashi']);
  assert.deepEqual(discoveryCities(' kinshasa , Goma'), ['Kinshasa']);
  assert.deepEqual(discoveryCities('Goma'), []);
});

test('plafond d’appels : 40 par défaut, 0 désactive, valeur invalide ignorée', () => {
  assert.equal(discoveryMaxCalls(undefined), 40);
  assert.equal(discoveryMaxCalls('0'), 0);
  assert.equal(discoveryMaxCalls('12'), 12);
  assert.equal(discoveryMaxCalls('abc'), 40);
});

test('créneau : nuit du samedi au dimanche, 1 h à 7 h heure de Kinshasa (UTC+1)', () => {
  assert.equal(isDiscoveryWindow(new Date('2026-12-06T00:00:00Z')), true); // dimanche 1 h
  assert.equal(isDiscoveryWindow(new Date('2026-12-06T05:59:00Z')), true); // dimanche 6 h 59
  assert.equal(isDiscoveryWindow(new Date('2026-12-06T06:00:00Z')), false); // dimanche 7 h
  assert.equal(isDiscoveryWindow(new Date('2026-12-05T23:30:00Z')), false); // dimanche 0 h 30
  assert.equal(isDiscoveryWindow(new Date('2026-12-07T02:00:00Z')), false); // lundi
});

test('seules les lignes sans prix sont cherchées, web d’abord, dans la limite des appels', () => {
  const slots = ['venue', 'CATERING', 'DJ', 'DECORATION', 'PHOTO'];
  const groups = planDiscovery({
    existing: [
      { city: 'Kinshasa', channel: 'web', slot: 'venue' },
      { city: 'Kinshasa', channel: 'web', slot: 'DJ' },
    ],
    cities: ['Kinshasa', 'Lubumbashi'],
    slots,
    channels: ['web', 'facebook'],
    maxCalls: 4,
    slotsPerBatch: 3,
    maxSlotsPerRun: 12,
  });
  assert.deepEqual(groups, [
    { city: 'Kinshasa', channel: 'web', slots: ['CATERING', 'DECORATION', 'PHOTO'] },
    { city: 'Lubumbashi', channel: 'web', slots: ['venue', 'CATERING', 'DJ', 'DECORATION', 'PHOTO'] },
    { city: 'Kinshasa', channel: 'facebook', slots: ['venue', 'CATERING', 'DJ'] },
  ]);
});

test('un groupe ne dépasse pas la limite de lignes d’une recherche', () => {
  const slots = Array.from({ length: 30 }, (_, i) => `S${i}`);
  const groups = planDiscovery({
    existing: [], cities: ['Kinshasa'], slots, channels: ['web'], maxCalls: 100, slotsPerBatch: 3, maxSlotsPerRun: 12,
  });
  assert.deepEqual(groups.map((g) => g.slots.length), [12, 12, 6]);
  assert.equal(planDiscovery({ existing: [], cities: ['Kinshasa'], slots, channels: ['web'], maxCalls: 0, slotsPerBatch: 3, maxSlotsPerRun: 12 }).length, 0);
});
