import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { guestSpaceStatusLabel } from './guestSpace.ts';

const base = { kind: 'invitation' as const, rsvp: 'PENDING' as const, checkedIn: false, eventPassed: false, ticketQuantity: null };

describe('guestSpaceStatusLabel', () => {
  it('invitation', () => {
    assert.equal(guestSpaceStatusLabel(base), 'À répondre');
    assert.equal(guestSpaceStatusLabel({ ...base, eventPassed: true }), 'Sans réponse');
    assert.equal(guestSpaceStatusLabel({ ...base, rsvp: 'ACCEPTED' }), 'Confirmé');
    assert.equal(guestSpaceStatusLabel({ ...base, rsvp: 'DECLINED' }), 'Décliné');
  });
  it('billet et présence', () => {
    assert.equal(guestSpaceStatusLabel({ ...base, kind: 'ticket', ticketQuantity: 3 }), 'Billet ×3');
    assert.equal(guestSpaceStatusLabel({ ...base, kind: 'ticket', ticketQuantity: 1 }), 'Billet');
    assert.equal(guestSpaceStatusLabel({ ...base, checkedIn: true }), 'Présent');
  });
});
