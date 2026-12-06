import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cancellationTerms, daysBeforeEvent, disputeError, refundRateFor } from './bookingCancellationPolicy.ts';

const now = new Date('2026-12-07T10:00:00Z');
const inDays = (d: number) => new Date(now.getTime() + d * 86400000);

test('jours avant l’événement comptés en jours calendaires', () => {
  assert.equal(daysBeforeEvent(new Date('2026-12-07T23:00:00Z'), now), 0);
  assert.equal(daysBeforeEvent(new Date('2026-12-08T00:30:00Z'), now), 1);
});

test('barème organisateur', () => {
  assert.equal(refundRateFor('ORGANIZER', 30), 1);
  assert.equal(refundRateFor('ORGANIZER', 29), 0.5);
  assert.equal(refundRateFor('ORGANIZER', 7), 0.5);
  assert.equal(refundRateFor('ORGANIZER', 6), 0);
  assert.equal(refundRateFor('ORGANIZER', 0), 0);
});

test('le prestataire qui annule rend tout', () => {
  assert.equal(refundRateFor('VENDOR', 0), 1);
  const t = cancellationTerms({ party: 'VENDOR', eventDate: inDays(1), now, paidDepositFc: 50000 });
  assert.deepEqual(t, { daysBefore: 1, refundRate: 1, refundFc: 50000 });
});

test('montant arrondi et acompte hors plateforme', () => {
  const t = cancellationTerms({ party: 'ORGANIZER', eventDate: inDays(10), now, paidDepositFc: 10001 });
  assert.deepEqual(t, { daysBefore: 10, refundRate: 0.5, refundFc: 5000 });
  const off = cancellationTerms({ party: 'ORGANIZER', eventDate: inDays(40), now, paidDepositFc: 0 });
  assert.equal('refundFc' in off && off.refundFc, 0);
});

test('pas d’annulation après la date', () => {
  const t = cancellationTerms({ party: 'ORGANIZER', eventDate: inDays(-1), now, paidDepositFc: 1000 });
  assert.ok('error' in t);
});

test('litiges', () => {
  const base = { status: 'CONFIRMED', eventDate: inDays(-3), eventEndDate: null, disputeStatus: null, hasPaidDeposit: true };
  assert.equal(disputeError(base, now), null);
  assert.match(disputeError({ ...base, disputeStatus: 'OPEN' }, now) || '', /déjà ouvert/);
  assert.match(disputeError({ ...base, status: 'ACCEPTED' }, now) || '', /confirmée/);
  assert.match(disputeError({ ...base, status: 'CANCELLED', hasPaidDeposit: false }, now) || '', /rien à arbitrer/);
  assert.equal(disputeError({ ...base, disputeStatus: 'RESOLVED' }, now), null);
  assert.match(disputeError({ ...base, eventDate: inDays(-31) }, now) || '', /délai/);
  assert.equal(disputeError({ ...base, eventDate: inDays(-40), eventEndDate: inDays(-20) }, now), null);
});

test('reversement retenu pendant un litige ou un remboursement dû', async () => {
  const { depositPayoutHeld } = await import('./bookingCancellationPolicy.ts');
  const b = { status: 'CONFIRMED', disputeStatus: null, refundDueFc: null, refundedAt: null };
  assert.equal(depositPayoutHeld(b), false);
  assert.equal(depositPayoutHeld({ ...b, disputeStatus: 'OPEN' }), true);
  assert.equal(depositPayoutHeld({ ...b, disputeStatus: 'RESOLVED' }), false);
  assert.equal(depositPayoutHeld({ ...b, status: 'CANCELLED', refundDueFc: 1000 }), true);
  assert.equal(depositPayoutHeld({ ...b, status: 'CANCELLED', refundDueFc: 1000, refundedAt: new Date() }), false);
  assert.equal(depositPayoutHeld({ ...b, status: 'CANCELLED', refundDueFc: 0 }), false);
  assert.equal(depositPayoutHeld({ ...b, disputeStatus: 'RESOLVED', refundDueFc: 500 }), true);
});
