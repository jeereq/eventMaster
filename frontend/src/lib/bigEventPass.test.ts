import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatPassCapacity, parsePassCapacityInput, passTierFor } from './bigEventPass.ts';

const tiers = [
  { capacity: 5000, priceFc: 600000 },
  { capacity: 10000, priceFc: 900000 },
  { capacity: 15000, priceFc: 1200000 },
  { capacity: 20000, priceFc: 1500000 },
];

describe('bigEventPass', () => {
  it('choisit le plus petit pass qui couvre la capacité', () => {
    assert.equal(passTierFor(tiers, 4000)?.capacity, 5000);
    assert.equal(passTierFor(tiers, 12000)?.capacity, 15000);
    assert.equal(passTierFor(tiers, 20000)?.capacity, 20000);
  });
  it('renvoie null au-delà de 20 000 (sur devis)', () => {
    assert.equal(passTierFor(tiers, 20001), null);
  });
  it('lit une saisie avec espaces', () => {
    assert.equal(parsePassCapacityInput('12 000'), 12000);
    assert.equal(parsePassCapacityInput('abc'), null);
  });
  it('formate avec des espaces simples', () => {
    assert.equal(formatPassCapacity(15000), '15 000');
  });
});
