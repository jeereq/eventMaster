import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  extractEventPayoutAccount,
  isPayoutAccountChangeOnHold,
  maskPayoutPhone,
  payoutChangeRequiresOwner,
  normalizePayoutPhone,
  preserveServerOwnedEventPrep,
  resolvePayoutAccountUpdate,
} from './eventPayoutAccount.ts';

const NOW = new Date('2026-11-06T10:00:00Z');

describe('numéro de reversement des événements', () => {
  it('normalise les formats RDC', () => {
    assert.equal(normalizePayoutPhone('0812345678'), '243812345678');
    assert.equal(normalizePayoutPhone('+243 81 234 5678'), '243812345678');
    assert.equal(normalizePayoutPhone('00243812345678'), '243812345678');
    assert.equal(normalizePayoutPhone('12345'), null);
    assert.equal(normalizePayoutPhone(''), null);
  });

  it('exige un numéro quand la billetterie ou les dons sont actifs', () => {
    const r = resolvePayoutAccountUpdate({ body: {}, existingEventPrep: null, willCollect: true, userId: 'u1', now: NOW });
    assert.equal(r.kind, 'missing');
    const empty = resolvePayoutAccountUpdate({
      body: { payoutPhone: ' ' },
      existingEventPrep: { payoutAccount: { phone: '243812345678' } },
      willCollect: true,
      userId: 'u1',
      now: NOW,
    });
    assert.equal(empty.kind, 'missing');
  });

  it('refuse un numéro invalide', () => {
    const r = resolvePayoutAccountUpdate({ body: { payoutPhone: '123' }, existingEventPrep: null, willCollect: true, userId: 'u1' });
    assert.equal(r.kind, 'invalid');
  });

  it('enregistre le numéro et signale l’ancien en cas de changement', () => {
    const r = resolvePayoutAccountUpdate({
      body: { payoutPhone: '0991112222', payoutHolderName: 'Asso X' },
      existingEventPrep: { payoutAccount: { phone: '243812345678' } },
      willCollect: true,
      userId: 'u1',
      now: NOW,
    });
    assert.equal(r.kind, 'set');
    if (r.kind !== 'set') return;
    assert.equal(r.account.phone, '243991112222');
    assert.equal(r.account.holderName, 'Asso X');
    assert.equal(r.previousPhone, '243812345678');
  });

  it('garde le numéro existant si le champ est absent', () => {
    const r = resolvePayoutAccountUpdate({
      body: {},
      existingEventPrep: { payoutAccount: { phone: '243812345678' } },
      willCollect: true,
      userId: 'u1',
    });
    assert.equal(r.kind, 'unchanged');
  });

  it('pas de collecte : numéro facultatif', () => {
    const r = resolvePayoutAccountUpdate({ body: {}, existingEventPrep: null, willCollect: false, userId: 'u1' });
    assert.equal(r.kind, 'unchanged');
  });

  it('le formulaire ne peut ni écraser ni effacer le reversement', () => {
    const prev = { payout: { status: 'PAID', settledAmountFc: 5000 }, payoutAccount: { phone: '243812345678' } };
    const out = preserveServerOwnedEventPrep({ payout: { status: 'DUE' }, other: 1 }, prev);
    assert.deepEqual(out.payout, prev.payout);
    assert.deepEqual(out.payoutAccount, prev.payoutAccount);
    assert.equal(out.other, 1);
    const fresh = preserveServerOwnedEventPrep({ payout: { status: 'PAID' } }, null);
    assert.equal('payout' in fresh, false);
  });

  it('lit et masque le numéro', () => {
    assert.equal(extractEventPayoutAccount({ payoutAccount: { phone: 'abc' } }), null);
    assert.equal(maskPayoutPhone('243812345678'), '243••••••678');
  });

  it('retient la date d’un changement de numéro, pas d’une première saisie', () => {
    const first = resolvePayoutAccountUpdate({
      body: { payoutPhone: '0812345678' },
      existingEventPrep: null,
      willCollect: true,
      userId: 'u1',
      now: NOW,
    });
    assert.equal(first.kind, 'set');
    if (first.kind !== 'set') return;
    assert.equal(first.account.phoneChangedAt, null);
    assert.equal(payoutChangeRequiresOwner(first), false);

    const changed = resolvePayoutAccountUpdate({
      body: { payoutPhone: '0899999999' },
      existingEventPrep: { payoutAccount: first.account },
      willCollect: true,
      userId: 'u2',
      now: NOW,
    });
    assert.equal(changed.kind, 'set');
    if (changed.kind !== 'set') return;
    assert.equal(changed.account.previousPhone, '243812345678');
    assert.equal(changed.account.phoneChangedAt, NOW.toISOString());
    assert.equal(payoutChangeRequiresOwner(changed), true);

    // Changer seulement le titulaire ne relance pas le délai et ne demande pas le propriétaire.
    const holderOnly = resolvePayoutAccountUpdate({
      body: { payoutPhone: '0899999999', payoutHolderName: 'Nouvel intitulé' },
      existingEventPrep: { payoutAccount: changed.account },
      willCollect: true,
      userId: 'u2',
      now: new Date(NOW.getTime() + 3_600_000),
    });
    assert.equal(holderOnly.kind, 'set');
    if (holderOnly.kind !== 'set') return;
    assert.equal(holderOnly.account.phoneChangedAt, NOW.toISOString());
    assert.equal(payoutChangeRequiresOwner(holderOnly), false);
  });

  it('bloque le reversement automatique 48 h après un changement de numéro', () => {
    const account = { phoneChangedAt: NOW.toISOString() };
    assert.equal(isPayoutAccountChangeOnHold(account, new Date(NOW.getTime() + 47 * 3_600_000)), true);
    assert.equal(isPayoutAccountChangeOnHold(account, new Date(NOW.getTime() + 49 * 3_600_000)), false);
    assert.equal(isPayoutAccountChangeOnHold({ phoneChangedAt: null }, NOW), false);
    assert.equal(isPayoutAccountChangeOnHold(null, NOW), false);
  });
});
