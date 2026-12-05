import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  eventUsdRate,
  parseEventCurrency,
  resolveEventChargeCurrency,
  resolveEventCurrencyUpdate,
  withEventDonationCurrency,
} from './eventCurrency.ts';
import { resolveDonationAmount } from './donationCurrency.ts';

test('parseEventCurrency : CDF, USD ou libre', () => {
  assert.equal(parseEventCurrency('usd'), 'USD');
  assert.equal(parseEventCurrency('FC'), 'CDF');
  assert.equal(parseEventCurrency('CDF'), 'CDF');
  assert.equal(parseEventCurrency(''), null);
  assert.equal(parseEventCurrency(null), null);
  assert.equal(parseEventCurrency('EUR'), null);
});

test('devise imposée : le payeur ne peut pas en choisir une autre', () => {
  assert.equal(resolveEventChargeCurrency({ currency: 'USD' }, 'CDF', 'mobile'), 'USD');
  assert.equal(resolveEventChargeCurrency({ currency: 'USD' }, 'CDF', 'card'), 'USD');
  assert.equal(resolveEventChargeCurrency({ currency: 'CDF' }, 'USD', 'mobile'), 'CDF');
});

test('sans devise imposée : choix du payeur, carte en FC', () => {
  assert.equal(resolveEventChargeCurrency({ currency: null }, 'USD', 'mobile'), 'USD');
  assert.equal(resolveEventChargeCurrency({ currency: null }, 'USD', 'card'), 'CDF');
});

test('taux figé pour un événement en dollars', () => {
  assert.equal(eventUsdRate({ currency: 'USD', currencyRateCdf: 2500 }, 2900), 2500);
  assert.equal(eventUsdRate({ currency: 'CDF', currencyRateCdf: null }, 2900), 2900);
  assert.equal(eventUsdRate({ currency: 'USD', currencyRateCdf: null }, 2900), 2900);
});

test('don : devise imposée appliquée au montant', () => {
  const body = withEventDonationCurrency({ amount: 10, currency: 'CDF' }, { currency: 'USD' });
  const resolved = resolveDonationAmount({ body, minAmountFc: 1000, minAmountUsd: 1, usdExchangeRateCdf: 2500 });
  assert.ok(resolved.ok);
  assert.equal(resolved.ok && resolved.currency, 'USD');
  assert.equal(resolved.ok && resolved.amountFc, 25000);
  assert.deepEqual(withEventDonationCurrency({ amount: 5 }, { currency: null }), { amount: 5 });
});

test('mise à jour : USD fige le taux du jour', () => {
  const r = resolveEventCurrencyUpdate({ raw: 'USD', existing: { currency: null }, paidOrdersCount: 0, platformRate: 2800 });
  assert.deepEqual(r, { ok: true, data: { currency: 'USD', currencyRateCdf: 2800 } });
});

test('mise à jour : même devise ou champ absent → inchangé', () => {
  assert.deepEqual(
    resolveEventCurrencyUpdate({ raw: 'USD', existing: { currency: 'USD', currencyRateCdf: 2500 }, paidOrdersCount: 3, platformRate: 2900 }),
    { ok: true, data: null },
  );
  assert.deepEqual(
    resolveEventCurrencyUpdate({ raw: undefined, existing: { currency: 'USD' }, paidOrdersCount: 0, platformRate: 2900 }),
    { ok: true, data: null },
  );
});

test('mise à jour : changement refusé après un paiement', () => {
  const r = resolveEventCurrencyUpdate({ raw: 'CDF', existing: { currency: 'USD' }, paidOrdersCount: 1, platformRate: 2800 });
  assert.equal(r.ok, false);
});

test('mise à jour : retour au choix libre', () => {
  assert.deepEqual(
    resolveEventCurrencyUpdate({ raw: null, existing: { currency: 'CDF' }, paidOrdersCount: 0, platformRate: 2800 }),
    { ok: true, data: { currency: null, currencyRateCdf: null } },
  );
});
