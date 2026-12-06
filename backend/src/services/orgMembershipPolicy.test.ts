import { test } from 'node:test';
import assert from 'node:assert/strict';
import { membershipAddError } from './orgMembershipPolicy.ts';

test('un compte existant d’une autre organisation peut rejoindre', () => {
  assert.equal(membershipAddError({ role: 'USER', homeTenantId: 'a', alreadyMember: false, targetTenantId: 'b' }), null);
  assert.equal(membershipAddError({ role: 'USER', homeTenantId: null, alreadyMember: false, targetTenantId: 'b' }), null);
});

test('refus : déjà membre ou compte plateforme', () => {
  assert.match(membershipAddError({ role: 'USER', homeTenantId: 'b', alreadyMember: false, targetTenantId: 'b' }) || '', /déjà/);
  assert.match(membershipAddError({ role: 'USER', homeTenantId: 'a', alreadyMember: true, targetTenantId: 'b' }) || '', /déjà/);
  assert.match(membershipAddError({ role: 'COMMERCIAL', homeTenantId: null, alreadyMember: false, targetTenantId: 'b' }) || '', /plateforme|administration/);
});
