import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { joinState, queuePosition, signQueueTicket, verifyQueueTicket, type SalesQueueConfig } from './salesQueue.ts';

const config: SalesQueueConfig = { burst: 2, ratePerMinute: 60, idleResetMs: 1000 * 60 * 30, ticketTtlMs: 1000 * 60 * 60 };
const SECRET = 'x'.repeat(40);

describe('salesQueue', () => {
  it('fait passer les premiers puis avance d’un numéro par seconde', () => {
    let state;
    const seqs: number[] = [];
    for (let i = 0; i < 5; i++) {
      const r = joinState(state, 0, config);
      state = r.state;
      seqs.push(r.seq);
    }
    assert.deepEqual(seqs, [0, 1, 2, 3, 4]);
    assert.equal(queuePosition(state, 1, 0, config).admitted, true);
    assert.deepEqual(queuePosition(state, 4, 0, config), { admitted: false, position: 3, etaSeconds: 3 });
    assert.equal(queuePosition(state, 4, 3000, config).admitted, true);
  });
  it('repart de zéro après une longue période calme', () => {
    const first = joinState(undefined, 0, config);
    const later = joinState(first.state, 1000 * 60 * 31, config);
    assert.equal(later.seq, 0);
  });
  it('accepte un numéro signé et refuse un numéro modifié', () => {
    const t = signQueueTicket(SECRET, 'e1', 7, 1000);
    assert.deepEqual(verifyQueueTicket(SECRET, t, 'e1', 2000, config), { seq: 7, issuedAt: 1000 });
    assert.equal(verifyQueueTicket(SECRET, t.replace(/^7/, '1'), 'e1', 2000, config), null);
    assert.equal(verifyQueueTicket(SECRET, t, 'e2', 2000, config), null);
    assert.equal(verifyQueueTicket(SECRET, t, 'e1', 1000 + 1000 * 60 * 61, config), null);
  });
});
