import { test } from 'node:test';
import assert from 'node:assert/strict';
import { excessCount, parseOverageKind, unarchiveError } from './planOveragePolicy.ts';

test('nombre d’éléments à archiver', () => {
  assert.equal(excessCount(5, 2), 3);
  assert.equal(excessCount(2, 2), 0);
  assert.equal(excessCount(50, 9999), 0);
});

test('réactivation limitée au quota', () => {
  assert.equal(unarchiveError(1, 2, 'salles'), null);
  assert.match(unarchiveError(2, 2, 'salles') || '', /inclut 2 salles et vous en utilisez déjà 2/);
  assert.equal(unarchiveError(100, 9999, 'salles'), null);
});

test('types reconnus', () => {
  assert.equal(parseOverageKind('rooms'), 'rooms');
  assert.equal(parseOverageKind('managers'), null);
});
