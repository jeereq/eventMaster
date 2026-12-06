import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canActOnTenant, commercialTenantScope } from './commercialScopePolicy.ts';

const admin = { id: 'a1', role: 'SUPER_ADMIN' };
const commercial = { id: 'c1', role: 'COMMERCIAL' };

test('le Super Admin voit toutes les organisations', () => {
  assert.equal(commercialTenantScope(admin), null);
  assert.equal(canActOnTenant(admin, { referredByCommercialId: null }), true);
});

test('un commercial ne voit que ses organisations parrainées', () => {
  assert.deepEqual(commercialTenantScope(commercial), { referredByCommercialId: 'c1' });
  assert.equal(canActOnTenant(commercial, { referredByCommercialId: 'c1' }), true);
  assert.equal(canActOnTenant(commercial, { referredByCommercialId: 'c2' }), false);
  assert.equal(canActOnTenant(commercial, { referredByCommercialId: null }), false);
  assert.equal(canActOnTenant(commercial, null), false);
});

test('les autres rôles n’ont aucun accès', () => {
  assert.equal(canActOnTenant({ id: 'u1', role: 'USER' }, { referredByCommercialId: 'u1' }), false);
});
