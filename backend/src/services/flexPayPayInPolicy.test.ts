import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PREVIOUS_FLEXPAY_ORDER_NUMBERS,
  decidePayIn,
  isFlexPayAmountShort,
  knownFlexPayOrderNumbers,
  pickFlexPayOrderNumberToVerify,
  withPreviousFlexPayOrderNumber,
} from './flexPayPayInPolicy.ts';

test('une relance garde le numéro remplacé, sans doublon et en nombre limité', () => {
  assert.deepEqual(withPreviousFlexPayOrderNumber([], 'A'), ['A']);
  assert.deepEqual(withPreviousFlexPayOrderNumber(['A'], 'A'), ['A']);
  assert.deepEqual(withPreviousFlexPayOrderNumber(['A'], null), ['A']);
  assert.deepEqual(withPreviousFlexPayOrderNumber(null, ''), []);
  const many = Array.from({ length: MAX_PREVIOUS_FLEXPAY_ORDER_NUMBERS }, (_, i) => `N${i}`);
  const next = withPreviousFlexPayOrderNumber(many, 'LAST');
  assert.equal(next.length, MAX_PREVIOUS_FLEXPAY_ORDER_NUMBERS);
  assert.equal(next.at(-1), 'LAST');
  assert.equal(next[0], 'N1');
});

test('numéros connus : le courant puis les anciens, du plus récent au plus ancien', () => {
  assert.deepEqual(knownFlexPayOrderNumbers('C', ['A', 'B']), ['C', 'B', 'A']);
  assert.deepEqual(knownFlexPayOrderNumbers(null, ['A']), ['A']);
  assert.deepEqual(knownFlexPayOrderNumbers('A', ['A']), ['A']);
});

test('le numéro d’un callback n’est vérifié que s’il appartient à la commande', () => {
  assert.equal(pickFlexPayOrderNumberToVerify('B', 'C', ['A', 'B']), 'B');
  assert.equal(pickFlexPayOrderNumberToVerify('INTRUS', 'C', ['A']), 'C');
  assert.equal(pickFlexPayOrderNumberToVerify(null, 'C', []), 'C');
  assert.equal(pickFlexPayOrderNumberToVerify(null, null, ['A']), 'A');
  assert.equal(pickFlexPayOrderNumberToVerify(null, null, []), null);
});

test('confirmation tardive d’une ancienne tentative : la commande est payée', () => {
  assert.equal(
    decidePayIn({ orderPaid: false, paidOrderNumber: null, verifiedOrderNumber: 'A', currentOrderNumber: 'B', status: 'success' }),
    'pay',
  );
});

test('échec d’une ancienne tentative : la tentative en cours n’est pas annulée', () => {
  assert.equal(
    decidePayIn({ orderPaid: false, paidOrderNumber: null, verifiedOrderNumber: 'A', currentOrderNumber: 'B', status: 'failed' }),
    'ignore',
  );
  assert.equal(
    decidePayIn({ orderPaid: false, paidOrderNumber: null, verifiedOrderNumber: 'B', currentOrderNumber: 'B', status: 'failed' }),
    'fail',
  );
});

test('deux tentatives confirmées : la seconde est un paiement en double', () => {
  assert.equal(
    decidePayIn({ orderPaid: true, paidOrderNumber: 'B', verifiedOrderNumber: 'A', currentOrderNumber: 'B', status: 'success' }),
    'duplicate',
  );
  assert.equal(
    decidePayIn({ orderPaid: true, paidOrderNumber: 'B', verifiedOrderNumber: 'B', currentOrderNumber: 'B', status: 'success' }),
    'already_paid',
  );
  // Numéro payant inconnu (commande ancienne) : pas de fausse alerte.
  assert.equal(
    decidePayIn({ orderPaid: true, paidOrderNumber: null, verifiedOrderNumber: 'A', currentOrderNumber: 'B', status: 'success' }),
    'already_paid',
  );
  assert.equal(
    decidePayIn({ orderPaid: true, paidOrderNumber: 'B', verifiedOrderNumber: 'A', currentOrderNumber: 'B', status: 'failed' }),
    'already_paid',
  );
});

test('en attente tant que FlexPay ne donne pas de réponse définitive', () => {
  for (const status of ['pending', 'unknown'] as const) {
    assert.equal(
      decidePayIn({ orderPaid: false, paidOrderNumber: null, verifiedOrderNumber: 'B', currentOrderNumber: 'B', status }),
      'pending',
    );
  }
});

test('montant encaissé : seul un débit en francs trop faible est refusé', () => {
  assert.equal(isFlexPayAmountShort({ expectedFc: 10000, checkedAmount: 10000, checkedCurrency: 'CDF' }), false);
  assert.equal(isFlexPayAmountShort({ expectedFc: 10000.4, checkedAmount: 10000, checkedCurrency: 'CDF' }), false);
  assert.equal(isFlexPayAmountShort({ expectedFc: 10000, checkedAmount: 5000, checkedCurrency: 'CDF' }), true);
  assert.equal(isFlexPayAmountShort({ expectedFc: 10000, checkedAmount: 3.5, checkedCurrency: 'USD' }), false);
  assert.equal(isFlexPayAmountShort({ expectedFc: 10000, checkedAmount: null, checkedCurrency: 'CDF' }), false);
});
