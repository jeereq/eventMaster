import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  clampCommissionRate,
  parseAdminCommissionRate,
  resolveCommissionRate,
  resolveEventCommissionRates,
} from './commissionRates.ts';

const platform = { ticketRate: 0.05, donationRate: 0.04 };

test('le taux le plus précis l’emporte : événement, puis organisation, puis plateforme', () => {
  assert.deepEqual(resolveCommissionRate('ticket', { platform }), { rate: 0.05, source: 'platform' });
  assert.deepEqual(
    resolveCommissionRate('ticket', { platform, tenant: { ticketCommissionRate: 0.07 } }),
    { rate: 0.07, source: 'organization' },
  );
  assert.deepEqual(
    resolveCommissionRate('ticket', {
      platform,
      tenant: { ticketCommissionRate: 0.07 },
      event: { ticketCommissionRate: 0.03 },
    }),
    { rate: 0.03, source: 'event' },
  );
  const both = resolveEventCommissionRates({ platform, tenant: { donationCommissionRate: 0.08 } });
  assert.equal(both.ticket.rate, 0.05);
  assert.equal(both.donation.rate, 0.08);
});

test('tout taux reste entre 3 et 10 %', () => {
  assert.equal(clampCommissionRate(0.01), 0.03);
  assert.equal(clampCommissionRate(0.2), 0.1);
  assert.equal(clampCommissionRate(6), 0.06);
  assert.equal(resolveCommissionRate('ticket', { platform: { ticketRate: 0.01, donationRate: 0.04 } }).rate, 0.03);
});

test('la saisie admin refuse un taux hors fourchette et accepte le retour au niveau supérieur', () => {
  assert.deepEqual(parseAdminCommissionRate('6,5'), { ok: true, rate: 0.065 });
  assert.deepEqual(parseAdminCommissionRate(3), { ok: true, rate: 0.03 });
  assert.deepEqual(parseAdminCommissionRate(10), { ok: true, rate: 0.1 });
  assert.deepEqual(parseAdminCommissionRate(null), { ok: true, rate: null });
  assert.deepEqual(parseAdminCommissionRate(''), { ok: true, rate: null });
  assert.equal(parseAdminCommissionRate(2).ok, false);
  assert.equal(parseAdminCommissionRate(11).ok, false);
  assert.equal(parseAdminCommissionRate('abc').ok, false);
});
