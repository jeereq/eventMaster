import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clampTicketsTotalToPass, parseBigEventCapacity, passTierFor } from './bigEventPass.ts';

test('le pass couvre 5 000 à 20 000 places, sur devis au-delà', () => {
  assert.equal(passTierFor(4000)?.capacity, 5000);
  assert.equal(passTierFor(20000)?.capacity, 20000);
  assert.equal(passTierFor(25000), null);
});

test('la capacité saisie par l’admin est contrôlée', () => {
  assert.deepEqual(parseBigEventCapacity('15 000'), { ok: true, capacity: 15000 });
  assert.deepEqual(parseBigEventCapacity(null), { ok: true, capacity: null });
  assert.equal(parseBigEventCapacity(50).ok, false);
  assert.equal(parseBigEventCapacity('abc').ok, false);
});

test('le stock de billets ne dépasse jamais la capacité du pass', () => {
  assert.equal(clampTicketsTotalToPass(null, 20000), 20000);
  assert.equal(clampTicketsTotalToPass(25000, 20000), 20000);
  assert.equal(clampTicketsTotalToPass(12000, 20000), 12000);
  assert.equal(clampTicketsTotalToPass(500, null), 500);
});
