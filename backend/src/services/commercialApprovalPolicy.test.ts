import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  commercialDiscountError,
  commercialMaxDiscountPercent,
  extraDiscountPercent,
  manualApprovalCountsAsPaid,
} from './commercialApprovalPolicy.ts';

test('extraDiscountPercent mesure la remise au-delà du tarif par défaut', () => {
  assert.equal(extraDiscountPercent(100_000, 100_000), 0);
  assert.equal(extraDiscountPercent(100_000, 120_000), 0);
  assert.equal(extraDiscountPercent(100_000, 85_000), 15);
  assert.equal(extraDiscountPercent(100_000, 0), 100);
  assert.equal(extraDiscountPercent(0, 0), 0);
});

test('un commercial est plafonné, pas le Super Admin', () => {
  assert.equal(
    commercialDiscountError({ role: 'COMMERCIAL', defaultFinalAmount: 36_000, proposedFinalAmount: 0, maxPercent: 15 })
      ?.includes('au plus 15 %'),
    true,
  );
  assert.equal(
    commercialDiscountError({ role: 'COMMERCIAL', defaultFinalAmount: 36_000, proposedFinalAmount: 30_600, maxPercent: 15 }),
    null,
  );
  assert.equal(
    commercialDiscountError({ role: 'SUPER_ADMIN', defaultFinalAmount: 36_000, proposedFinalAmount: 0, maxPercent: 15 }),
    null,
  );
});

test('le plafond se règle par variable d’environnement', () => {
  assert.equal(commercialMaxDiscountPercent({}), 15);
  assert.equal(commercialMaxDiscountPercent({ COMMERCIAL_MAX_DISCOUNT_PERCENT: '25' }), 25);
  assert.equal(commercialMaxDiscountPercent({ COMMERCIAL_MAX_DISCOUNT_PERCENT: '250' }), 100);
  assert.equal(commercialMaxDiscountPercent({ COMMERCIAL_MAX_DISCOUNT_PERCENT: 'abc' }), 15);
});

test('seule l’approbation d’un Super Admin vaut paiement', () => {
  assert.equal(manualApprovalCountsAsPaid('SUPER_ADMIN'), true);
  assert.equal(manualApprovalCountsAsPaid('COMMERCIAL'), false);
  assert.equal(manualApprovalCountsAsPaid(undefined), false);
});
