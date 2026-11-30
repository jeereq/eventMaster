import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chooseRefundMethod, freeSeatsInPlan, parseCancelRequest, refundStatusLabel } from './ticketRefundPolicy.ts';

describe('ticketRefundPolicy', () => {
  it('rembourse en Mobile Money seulement quand l’argent est encore chez EventMaster', () => {
    const base = { paymentProvider: 'flexpay_mobile', phone: '243810000000', payoutConfigured: true, alreadyPaidOutFc: 0 };
    assert.equal(chooseRefundMethod(base).method, 'MOBILE_MONEY');
    assert.equal(chooseRefundMethod({ ...base, paymentProvider: 'flexpay_card' }).method, 'MANUAL');
    assert.equal(chooseRefundMethod({ ...base, phone: null }).method, 'MANUAL');
    assert.equal(chooseRefundMethod({ ...base, payoutConfigured: false }).method, 'MANUAL');
    const paidOut = chooseRefundMethod({ ...base, alreadyPaidOutFc: 50000 });
    assert.equal(paidOut.method, 'MANUAL');
    assert.match(paidOut.why || '', /déjà été reversée/);
  });

  it('libère les sièges des billets remboursés', () => {
    const plan = { tables: [{ id: 'A', seats: { '0': 'g1', '1': 'g2', '2': null } }, { id: 'B' }], other: 1 };
    const { plan: next, freed } = freeSeatsInPlan(plan, ['g1']);
    assert.equal(freed, 1);
    assert.deepEqual(next.tables[0].seats, { '0': null, '1': 'g2', '2': null });
    assert.equal(next.other, 1);
    assert.equal(freeSeatsInPlan(plan, ['zz']).freed, 0);
  });

  it('valide la demande d’annulation', () => {
    assert.deepEqual(parseCancelRequest({ refund: 'all', reason: ' Panne de projecteur ' }), { ok: true, refund: 'all', reason: 'Panne de projecteur' });
    assert.equal(parseCancelRequest({ refund: 'all', reason: '' }).ok, false);
    assert.equal(parseCancelRequest({ reason: 'x' }).ok, false);
    assert.equal(refundStatusLabel('MANUAL'), 'À rembourser par EventMaster');
  });
});
