import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exceedsQuota, isUnlimitedQuota } from './quotaLimits.ts';

test('9999 et 99999 valent illimité, pour tous les quotas', () => {
  assert.equal(isUnlimitedQuota(9999), true);
  assert.equal(isUnlimitedQuota(99999), true);
  assert.equal(isUnlimitedQuota(2280), false);
});

test('dépassement de quota', () => {
  assert.equal(exceedsQuota(84, 1, 84), true);
  assert.equal(exceedsQuota(83, 1, 84), false);
  assert.equal(exceedsQuota(0, 1, 0), true);
  assert.equal(exceedsQuota(50_000, 10, 9999), false);
});
