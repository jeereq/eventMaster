import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canSendGuestSpaceCode, maskGuestPhone, orderGuestSpaceItems, phoneLookupVariants } from './guestSpacePolicy.ts';

test('variantes d’un numéro congolais', () => {
  assert.deepEqual(new Set(phoneLookupVariants('+243812345678')), new Set(['+243812345678', '243812345678', '812345678', '0812345678']));
});

test('numéro trop court ignoré', () => {
  assert.deepEqual(phoneLookupVariants('+1234'), []);
});

test('masquage', () => {
  assert.equal(maskGuestPhone('+243812345678'), '+243 ••• ••• 678');
});

test('ordre : à venir puis passées', () => {
  const d = (s: string) => new Date(s);
  const items = [
    { id: 'a', eventDate: d('2026-01-01'), eventPassed: true },
    { id: 'b', eventDate: d('2027-03-01'), eventPassed: false },
    { id: 'c', eventDate: d('2026-06-01'), eventPassed: true },
    { id: 'd', eventDate: d('2027-01-01'), eventPassed: false },
  ];
  assert.deepEqual(orderGuestSpaceItems(items).map((i) => i.id), ['d', 'b', 'c', 'a']);
});

test('délai entre deux codes', () => {
  const now = new Date('2026-12-07T10:00:00Z');
  assert.equal(canSendGuestSpaceCode(null, now), true);
  assert.equal(canSendGuestSpaceCode(new Date('2026-12-07T09:59:30Z'), now), false);
  assert.equal(canSendGuestSpaceCode(new Date('2026-12-07T09:58:59Z'), now), true);
});
