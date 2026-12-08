import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bookingChatClosedReason,
  bookingEventMessage,
  countUnread,
  latestReadAt,
  messagePreview,
  readMessageBody,
  resolveAuthorSide,
} from './marketplaceConversationPolicy.ts';

const at = (iso: string) => new Date(iso);

test('countUnread : seuls les messages de l’autre partie après la lecture comptent', () => {
  const messages = [
    { authorRole: 'CLIENT', createdAt: at('2026-12-01T10:00:00Z') },
    { authorRole: 'VENDOR', createdAt: at('2026-12-01T11:00:00Z') },
    { authorRole: 'CLIENT', createdAt: at('2026-12-01T12:00:00Z') },
    { authorRole: 'SYSTEM', createdAt: at('2026-12-01T13:00:00Z') },
  ];
  assert.equal(countUnread(messages, 'VENDOR', null), 2);
  assert.equal(countUnread(messages, 'VENDOR', at('2026-12-01T11:30:00Z')), 1);
  assert.equal(countUnread(messages, 'CLIENT', at('2026-12-01T09:00:00Z')), 1);
  assert.equal(countUnread(messages, 'CLIENT', at('2026-12-02T00:00:00Z')), 0);
});

test('latestReadAt : garde la lecture la plus récente du devis ou de la réservation', () => {
  assert.equal(latestReadAt(null, undefined), null);
  const a = at('2026-12-01T10:00:00Z');
  const b = at('2026-12-02T10:00:00Z');
  assert.equal(latestReadAt(a, b), b);
  assert.equal(latestReadAt(b, null, a), b);
});

test('resolveAuthorSide : un seul côté possible, ou le côté demandé par l’écran', () => {
  assert.equal(resolveAuthorSide({ isClient: true, isVendor: false, requested: 'VENDOR' }), 'CLIENT');
  assert.equal(resolveAuthorSide({ isClient: false, isVendor: true, requested: 'CLIENT' }), 'VENDOR');
  assert.equal(resolveAuthorSide({ isClient: true, isVendor: true, requested: 'client' }), 'CLIENT');
  assert.equal(resolveAuthorSide({ isClient: true, isVendor: true }), 'VENDOR');
  assert.equal(resolveAuthorSide({ isClient: false, isVendor: false }), null);
});

test('bookingChatClosedReason : lecture seule une fois annulée ou refusée', () => {
  for (const status of ['REQUESTED', 'ACCEPTED', 'CONFIRMED', 'COMPLETED']) {
    assert.equal(bookingChatClosedReason(status), null);
  }
  assert.match(bookingChatClosedReason('CANCELLED') || '', /annulée/);
  assert.match(bookingChatClosedReason('DECLINED') || '', /refusée/);
});

test('readMessageBody : refuse le vide et le trop long, nettoie les retours chariot', () => {
  assert.deepEqual(readMessageBody('  '), { error: 'Écrivez un message pour répondre.' });
  assert.ok('error' in readMessageBody('x'.repeat(2001)));
  assert.deepEqual(readMessageBody(' Bonjour\r\nMerci '), { body: 'Bonjour\nMerci' });
});

test('messagePreview : aperçu sur une ligne, coupé proprement', () => {
  assert.equal(messagePreview('a\n\nb'), 'a b');
  const long = messagePreview('x'.repeat(200), 20);
  assert.equal(long.length, 20);
  assert.ok(long.endsWith('…'));
});

test('bookingEventMessage : étapes lisibles avec montants', () => {
  assert.match(bookingEventMessage({ type: 'accepted', amountFc: 150000, depositFc: 45000 }), /150\s000 FC.*45\s000 FC/);
  assert.match(bookingEventMessage({ type: 'deposit-marked', by: 'CLIENT', depositFc: 45000 }), /signalé comme versé par le client/);
  assert.match(bookingEventMessage({ type: 'deposit-marked', by: 'VENDOR', depositFc: 45000 }), /reçu par le professionnel/);
  assert.match(bookingEventMessage({ type: 'cancelled', by: 'VENDOR', reason: 'Panne', refundDueFc: 10000 }), /par le professionnel\. Motif : Panne Acompte à rembourser : 10\s000 FC/);
  assert.equal(bookingEventMessage({ type: 'confirmed' }), 'Réservation confirmée. La date est bloquée.');
});
