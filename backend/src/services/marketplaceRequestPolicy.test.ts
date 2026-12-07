import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bookingBaseAmount,
  inquiryLockedByBooking,
  isPastDateKey,
  kinshasaTodayKey,
  parseInquiryDate,
  preConfirmationCancelError,
} from './marketplaceRequestPolicy.ts';

test('jour courant calculé à l’heure de Kinshasa', () => {
  assert.equal(kinshasaTodayKey(new Date('2026-12-07T22:59:00Z')), '2026-12-07');
  assert.equal(kinshasaTodayKey(new Date('2026-12-07T23:10:00Z')), '2026-12-08');
});

test('date passée refusée, aujourd’hui accepté', () => {
  const now = new Date('2026-12-07T10:00:00Z');
  assert.equal(isPastDateKey('2026-12-06', now), true);
  assert.equal(isPastDateKey('2026-12-07', now), false);
  assert.equal(isPastDateKey('2027-01-01', now), false);
  assert.equal(isPastDateKey(null, now), false);
});

test('lecture de la date d’une demande', () => {
  assert.equal(parseInquiryDate(''), null);
  assert.equal(parseInquiryDate(undefined), null);
  assert.equal(parseInquiryDate('pas une date'), 'invalid');
  const parsed = parseInquiryDate('2026-12-20');
  assert.ok(parsed instanceof Date);
  assert.equal((parsed as Date).toISOString(), '2026-12-20T12:00:00.000Z');
});

test('tarif par personne multiplié par les invités', () => {
  assert.deepEqual(bookingBaseAmount({ priceFc: 15000, priceUnit: 'PERSON', dayCount: 1, guestCount: 200 }), { amountFc: 3_000_000 });
  assert.ok('error' in bookingBaseAmount({ priceFc: 15000, priceUnit: 'PERSON', dayCount: 1, guestCount: null }));
  assert.deepEqual(bookingBaseAmount({ priceFc: 100, priceUnit: 'DAY', dayCount: 3, guestCount: 50 }), { amountFc: 300 });
  assert.deepEqual(bookingBaseAmount({ priceFc: 100, priceUnit: 'EVENT', dayCount: 3, guestCount: 50 }), { amountFc: 100 });
});

test('refus et annulation avant confirmation', () => {
  assert.equal(preConfirmationCancelError('decline', 'VENDOR', 'REQUESTED'), null);
  assert.match(preConfirmationCancelError('decline', 'ORGANIZER', 'REQUESTED') || '', /Seul le professionnel/);
  assert.match(preConfirmationCancelError('decline', 'VENDOR', 'ACCEPTED') || '', /Annuler/);
  assert.equal(preConfirmationCancelError('cancel', 'ORGANIZER', 'ACCEPTED'), null);
  assert.equal(preConfirmationCancelError('cancel', 'VENDOR', 'REQUESTED'), null);
  assert.match(preConfirmationCancelError('cancel', 'ORGANIZER', 'CANCELLED') || '', /déjà annulée/);
  assert.match(preConfirmationCancelError('cancel', 'VENDOR', 'COMPLETED') || '', /confirmée/);
});

test('devis verrouillé tant qu’une réservation active existe', () => {
  assert.equal(inquiryLockedByBooking(null), false);
  assert.equal(inquiryLockedByBooking('CANCELLED'), false);
  assert.equal(inquiryLockedByBooking('REQUESTED'), true);
  assert.equal(inquiryLockedByBooking('CONFIRMED'), true);
});
