import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isPasswordSetupPurpose,
  ownershipTransferTargetError,
  pendingTransferError,
  rolesAfterTransfer,
} from './teamAccountPolicy.ts';

const NOW = new Date('2026-12-06T21:00:00Z');
const manager = { id: 'm1', orgRole: 'MANAGER', isEmailVerified: true, invitedAt: null };

test('le lien de mot de passe sert à la réinitialisation et à l’invitation', () => {
  assert.equal(isPasswordSetupPurpose('password-reset'), true);
  assert.equal(isPasswordSetupPurpose('team-invite'), true);
  assert.equal(isPasswordSetupPurpose('guest-access'), false);
  assert.equal(isPasswordSetupPurpose(undefined), false);
});

test('la propriété ne passe qu’à un manager actif', () => {
  assert.equal(ownershipTransferTargetError(manager, 'owner'), null);
  assert.match(ownershipTransferTargetError(null, 'owner') ?? '', /introuvable/);
  assert.match(ownershipTransferTargetError({ ...manager, id: 'owner' }, 'owner') ?? '', /déjà propriétaire/);
  assert.match(ownershipTransferTargetError({ ...manager, orgRole: 'PROTOCOL' }, 'owner') ?? '', /manager/);
  assert.match(ownershipTransferTargetError({ ...manager, isEmailVerified: false }, 'owner') ?? '', /activé/);
  assert.match(ownershipTransferTargetError({ ...manager, invitedAt: NOW }, 'owner') ?? '', /activé/);
});

test('le code de transfert expire et se bloque après trop d’essais', () => {
  const pending = { toId: 'm1', codeHash: 'h', expiresAt: new Date(NOW.getTime() + 60_000), attempts: 0 };
  assert.equal(pendingTransferError(pending, 5, NOW), null);
  assert.match(pendingTransferError({ ...pending, toId: null }, 5, NOW) ?? '', /Aucun transfert/);
  assert.match(pendingTransferError({ ...pending, expiresAt: new Date(NOW.getTime() - 1) }, 5, NOW) ?? '', /expiré/);
  assert.match(pendingTransferError({ ...pending, attempts: 5 }, 5, NOW) ?? '', /Trop de codes/);
});

test('après transfert, l’ancien propriétaire devient manager', () => {
  assert.deepEqual(rolesAfterTransfer(), { newOwnerOrgRole: null, previousOwnerOrgRole: 'MANAGER' });
});
