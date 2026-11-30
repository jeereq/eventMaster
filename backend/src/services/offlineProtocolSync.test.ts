import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseOfflineCheckIns, seatLabelsByGuest } from './offlineProtocolSync.ts';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const now = new Date('2026-12-05T20:00:00Z');

describe('offlineProtocolSync', () => {
  it('garde les identifiants valides, sans doublon', () => {
    const r = parseOfflineCheckIns(
      { checkIns: [{ guestId: A, at: '2026-12-05T19:30:00Z' }, { guestId: A }, { guestId: 'x' }, { guestId: B }] },
      now,
    );
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.deepEqual(r.items.map((i) => i.guestId), [A, B]);
    assert.equal(r.items[0].at.toISOString(), '2026-12-05T19:30:00.000Z');
    assert.equal(r.items[1].at.getTime(), now.getTime());
  });
  it("ramène à maintenant une heure future ou trop ancienne", () => {
    const r = parseOfflineCheckIns(
      { checkIns: [{ guestId: A, at: '2026-12-06T00:00:00Z' }, { guestId: B, at: '2026-11-01T00:00:00Z' }] },
      now,
    );
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.ok(r.items.every((i) => i.at.getTime() === now.getTime()));
  });
  it('refuse un lot absent ou trop gros', () => {
    assert.equal(parseOfflineCheckIns({}, now).ok, false);
    assert.equal(parseOfflineCheckIns({ checkIns: new Array(501).fill({ guestId: A }) }, now).ok, false);
  });
  it('indexe les places du plan', () => {
    const map = seatLabelsByGuest({ tables: [{ id: 't1', name: 'VIP 1', seats: { '0': A, '1': null } }] });
    assert.equal(map.get(A), 'VIP 1 · siège 1');
    assert.equal(map.size, 1);
  });
});
