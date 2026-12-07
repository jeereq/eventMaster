import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  classifyEventMutation,
  createConnectionCounter,
  decodeEnvelope,
  encodeEnvelope,
  formatSseFrame,
  parseEventIdsParam,
  REALTIME_MAX_PAYLOAD_BYTES,
} from './realtimePolicy.ts';

describe('classifyEventMutation', () => {
  it('ignore les lectures', () => {
    assert.equal(classifyEventMutation('GET', '/guests'), null);
    assert.equal(classifyEventMutation('HEAD', '/'), null);
  });

  it('range les scans et validations à l’accueil dans « protocol »', () => {
    assert.equal(classifyEventMutation('POST', '/protocol/scan'), 'protocol');
    assert.equal(classifyEventMutation('POST', '/protocol/offline-sync'), 'protocol');
    assert.equal(classifyEventMutation('POST', '/guests/g1/check-in'), 'protocol');
    assert.equal(classifyEventMutation('POST', '/guests/g1/verify-seat'), 'protocol');
    assert.equal(classifyEventMutation('POST', '/guests/g1/protocol-notes'), 'protocol');
  });

  it('distingue invités, fil, tâches, invitations et équipe', () => {
    assert.equal(classifyEventMutation('POST', '/guests'), 'guests');
    assert.equal(classifyEventMutation('PUT', '/guests/g1'), 'guests');
    assert.equal(classifyEventMutation('POST', '/guests/import'), 'guests');
    assert.equal(classifyEventMutation('POST', '/feed/p1/like'), 'feed');
    assert.equal(classifyEventMutation('DELETE', '/shares/s1'), 'feed');
    assert.equal(classifyEventMutation('PATCH', '/tasks/t1'), 'tasks');
    assert.equal(classifyEventMutation('POST', '/invitations/i1/send'), 'invitations');
    assert.equal(classifyEventMutation('DELETE', '/staff/u1'), 'staff');
  });

  it('traite la fiche elle-même comme « event »', () => {
    assert.equal(classifyEventMutation('PUT', '/'), 'event');
    assert.equal(classifyEventMutation('DELETE', ''), 'event');
    assert.equal(classifyEventMutation('POST', '/import-room-layout'), 'event');
  });
});

describe('parseEventIdsParam', () => {
  it('garde les identifiants valides, sans doublon, bornés', () => {
    assert.deepEqual(parseEventIdsParam('a1, b2,a1,,bad id,c3', 2), ['a1', 'b2']);
    assert.deepEqual(parseEventIdsParam(['x', 'y,z']), ['x', 'y', 'z']);
    assert.deepEqual(parseEventIdsParam(undefined), []);
    assert.deepEqual(parseEventIdsParam('../../etc'), []);
  });
});

describe('formatSseFrame', () => {
  it('produit une trame SSE sur une seule ligne de données', () => {
    const frame = formatSseFrame({ type: 'event.changed', data: { eventId: 'e1', note: 'a\nb' } }, '3');
    assert.equal(frame, 'id: 3\nevent: event.changed\ndata: {"eventId":"e1","note":"a\\nb"}\n\n');
  });

  it('neutralise un type contenant un saut de ligne', () => {
    assert.match(formatSseFrame({ type: 'x\ndata: pirate' }), /^event: xdata: pirate\n/);
  });
});

describe('enveloppe NOTIFY', () => {
  it('fait l’aller-retour', () => {
    const envelope = { o: 'inst', topics: ['user:u1'], message: { type: 'notification.created', data: { id: 'n1' } } };
    assert.deepEqual(decodeEnvelope(encodeEnvelope(envelope)), envelope);
  });

  it('allège une charge trop grosse au lieu de la perdre', () => {
    const big = 'x'.repeat(REALTIME_MAX_PAYLOAD_BYTES);
    const encoded = encodeEnvelope({ o: 'i', topics: ['event:e1'], message: { type: 'event.changed', data: { big } } });
    assert.deepEqual(decodeEnvelope(encoded)?.message, { type: 'event.changed' });
  });

  it('rejette une charge invalide', () => {
    assert.equal(decodeEnvelope('pas du json'), null);
    assert.equal(decodeEnvelope(JSON.stringify({ o: 'i', topics: [], message: { type: 'x' } })), null);
    assert.equal(decodeEnvelope(JSON.stringify({ o: 'i', topics: ['a'], message: {} })), null);
  });
});

describe('createConnectionCounter', () => {
  it('borne les connexions par clé et les libère', () => {
    const counter = createConnectionCounter(2);
    assert.ok(counter.tryAcquire('u'));
    assert.ok(counter.tryAcquire('u'));
    assert.equal(counter.tryAcquire('u'), false);
    assert.ok(counter.tryAcquire('v'));
    counter.release('u');
    assert.ok(counter.tryAcquire('u'));
    counter.release('u');
    counter.release('u');
    assert.equal(counter.count('u'), 0);
  });
});

describe('paiements', () => {
  it('n’ouvre au public que billets, dons et jetons IA', async () => {
    const { isPublicPaymentKind, paymentTopic } = await import('./realtimePolicy.ts');
    assert.ok(isPublicPaymentKind('ticket'));
    assert.ok(isPublicPaymentKind('ai_tokens'));
    assert.equal(isPublicPaymentKind('deposit'), false);
    assert.equal(isPublicPaymentKind('subscription'), false);
    assert.equal(isPublicPaymentKind('../x'), false);
    assert.equal(paymentTopic('ticket', 'o1'), 'payment:ticket:o1');
  });

  it('décode l’enveloppe émise par le déclencheur PostgreSQL', () => {
    const raw = JSON.stringify({
      o: 'db',
      topics: ['payment:ticket:o1', 'staff:payments', 'event:e1', 'tenant:t1'],
      message: { type: 'payment.changed', data: { kind: 'ticket', id: 'o1', status: 'PAID', eventId: 'e1' } },
    });
    const envelope = decodeEnvelope(raw);
    assert.equal(envelope?.message.type, 'payment.changed');
    assert.deepEqual(envelope?.topics.slice(0, 2), ['payment:ticket:o1', 'staff:payments']);
  });
});
