import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventShareError, summarizeGuestsForVendor } from './bookingEventSharePolicy.ts';

test('le partage demande une réservation confirmée liée à un événement', () => {
  assert.equal(eventShareError({ status: 'CONFIRMED', eventId: 'e1' }), null);
  assert.equal(eventShareError({ status: 'COMPLETED', eventId: 'e1' }), null);
  assert.match(eventShareError({ status: 'ACCEPTED', eventId: 'e1' }) ?? '', /confirmée/);
  assert.match(eventShareError({ status: 'CONFIRMED', eventId: null }) ?? '', /événement/);
});

test('le résumé compte les réponses et les repas, sans noms ni contacts', () => {
  const summary = summarizeGuestsForVendor([
    { rsvp: 'ACCEPTED', checkedInAt: new Date(), preferences: { specialMeal: 'Végétarien', allergies: 'Arachides' } },
    { rsvp: 'ACCEPTED', checkedInAt: null, preferences: { specialMeal: 'végétarien' } },
    { rsvp: 'ACCEPTED', checkedInAt: null, preferences: { specialMeal: 'Standard', allergies: 'Aucune' } },
    { rsvp: 'DECLINED', checkedInAt: null, preferences: { specialMeal: 'Halal' } },
    { rsvp: 'PENDING', checkedInAt: null, preferences: null },
  ]);
  assert.deepEqual(summary.guests, { total: 5, accepted: 3, declined: 1, pending: 1, checkedIn: 1 });
  assert.deepEqual(summary.meals, [{ label: 'Végétarien', count: 2 }]);
  assert.deepEqual(summary.allergies, [{ label: 'Arachides', count: 1 }]);
  assert.equal(JSON.stringify(summary).includes('PENDING'), false);
});
