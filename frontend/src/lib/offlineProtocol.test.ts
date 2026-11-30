import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applySyncResult,
  extractGuestIdFromPayload,
  offlineCheckIn,
  type OfflineState,
} from './offlineProtocol.ts';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';

const base = (): OfflineState => ({
  snapshot: {
    eventId: 'e1',
    generatedAt: '2026-12-05T17:00:00Z',
    guests: [
      [A, 'Ada', 'Mbala', 'ACCEPTED', null, 'VIP', 'VIP 1 · siège 2'],
      [B, 'Ben', 'Kasa', 'PENDING', null, null, null],
      [C, 'Cléo', 'Ngoy', 'ACCEPTED', '2026-12-05T18:00:00Z', null, null],
    ],
  },
  queue: [],
});

describe('offlineProtocol', () => {
  it('lit un lien de badge', () => {
    assert.equal(extractGuestIdFromPayload(`https://eventmaster.cd/rsvp/${A}`), A);
    assert.equal(extractGuestIdFromPayload(A), A);
    assert.equal(extractGuestIdFromPayload('n’importe quoi'), null);
  });
  it('valide une fois, puis signale le doublon', () => {
    const now = new Date('2026-12-05T19:00:00Z');
    const first = offlineCheckIn(base(), A, now);
    assert.equal(first.status, 'ok');
    if (first.status !== 'ok') return;
    assert.equal(first.state.queue.length, 1);
    const second = offlineCheckIn(first.state, `https://x.cd/rsvp/${A}`, now);
    assert.equal(second.status, 'already');
  });
  it('refuse un invité sans confirmation, déjà entré ou inconnu', () => {
    assert.equal(offlineCheckIn(base(), B).status, 'not_accepted');
    assert.equal(offlineCheckIn(base(), C).status, 'already');
    assert.equal(offlineCheckIn(base(), '44444444-4444-4444-8444-444444444444').status, 'unknown');
  });
  it('vide la file après synchronisation et garde l’heure du serveur pour un doublon', () => {
    const r = offlineCheckIn(base(), A, new Date('2026-12-05T19:00:00Z'));
    if (r.status !== 'ok') throw new Error('attendu ok');
    const sent = r.state.queue;
    const next = applySyncResult(r.state, sent, {
      accepted: [],
      duplicates: [{ guestId: A, name: 'Ada Mbala', checkedInAt: '2026-12-05T18:55:00Z', checkedInByName: 'Porte B' }],
      rejected: [],
    });
    assert.equal(next.queue.length, 0);
    assert.equal(next.snapshot.guests[0][4], '2026-12-05T18:55:00Z');
  });
});
