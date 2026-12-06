import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MANAGER_ONLY_OWNER_ERROR, teamActionError } from './teamHierarchyPolicy.ts';

const owner = { isOwner: true, canManageTeam: true };
const manager = { isOwner: false, canManageTeam: true };
const protocol = { isOwner: false, canManageTeam: false };

test('le propriétaire gère managers et protocole', () => {
  assert.equal(teamActionError(owner, null, 'MANAGER'), null);
  assert.equal(teamActionError(owner, 'MANAGER', 'PROTOCOL'), null);
  assert.equal(teamActionError(owner, 'MANAGER', null), null);
});

test('un manager ne gère que le protocole', () => {
  assert.equal(teamActionError(manager, null, 'PROTOCOL'), null);
  assert.equal(teamActionError(manager, 'PROTOCOL', null), null);
  assert.equal(teamActionError(manager, null, 'MANAGER'), MANAGER_ONLY_OWNER_ERROR);
  assert.equal(teamActionError(manager, 'PROTOCOL', 'MANAGER'), MANAGER_ONLY_OWNER_ERROR);
  assert.equal(teamActionError(manager, 'MANAGER', 'PROTOCOL'), MANAGER_ONLY_OWNER_ERROR);
  assert.equal(teamActionError(manager, 'MANAGER', null), MANAGER_ONLY_OWNER_ERROR);
});

test('la session support agit comme le propriétaire', () => {
  assert.equal(teamActionError({ ...manager, isSupportSession: true }, 'MANAGER', null), null);
});

test('le protocole ne gère personne', () => {
  assert.notEqual(teamActionError(protocol, null, 'PROTOCOL'), null);
});
