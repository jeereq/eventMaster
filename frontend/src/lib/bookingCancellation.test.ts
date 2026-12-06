import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { canReportDispute, cancellationPreview } from './bookingCancellation.ts';

const now = new Date('2026-12-07T10:00:00Z');
const inDays = (d: number) => new Date(now.getTime() + d * 86400000).toISOString();

describe('cancellationPreview', () => {
  it('suit le barème organisateur', () => {
    assert.equal(cancellationPreview({ party: 'ORGANIZER', eventDate: inDays(30), now, paidDepositFc: 1000 })?.refundFc, 1000);
    assert.equal(cancellationPreview({ party: 'ORGANIZER', eventDate: inDays(10), now, paidDepositFc: 1000 })?.refundFc, 500);
    const late = cancellationPreview({ party: 'ORGANIZER', eventDate: inDays(3), now, paidDepositFc: 1000 });
    assert.equal(late?.refundFc, 0);
    assert.match(late?.message || '', /reste acquis/);
  });
  it('le prestataire rend tout', () => {
    assert.equal(cancellationPreview({ party: 'VENDOR', eventDate: inDays(0), now, paidDepositFc: 800 })?.refundRate, 1);
  });
  it('acompte hors plateforme et date passée', () => {
    assert.match(cancellationPreview({ party: 'ORGANIZER', eventDate: inDays(40), now, paidDepositFc: 0 })?.message || '', /directement/);
    assert.equal(cancellationPreview({ party: 'ORGANIZER', eventDate: inDays(-1), now, paidDepositFc: 10 }), null);
  });
});

describe('canReportDispute', () => {
  const base = { status: 'CONFIRMED', eventDate: inDays(-2), depositPayment: { status: 'PAID' } };
  it('accepte une réservation confirmée récente', () => assert.equal(canReportDispute(base, now), true));
  it('refuse un litige déjà ouvert', () => assert.equal(canReportDispute({ ...base, dispute: { status: 'OPEN' } }, now), false));
  it('refuse une annulation sans acompte en ligne', () =>
    assert.equal(canReportDispute({ ...base, status: 'CANCELLED', depositPayment: null }, now), false));
  it('refuse après le délai', () => assert.equal(canReportDispute({ ...base, eventDate: inDays(-31) }, now), false));
});
