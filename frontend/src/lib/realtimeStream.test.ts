import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createSseParser,
  isEventChange,
  isNotificationOf,
  isPaymentChange,
  notificationRef,
  readRealtimeStream,
  reconnectDelayMs,
  RealtimeHttpError,
  runRealtimeLoop,
  type RealtimeServerMessage,
  type RealtimeStatus,
} from './realtimeStream.ts';

function collect() {
  const messages: RealtimeServerMessage[] = [];
  const retries: number[] = [];
  const parser = createSseParser((m) => messages.push(m), (ms) => retries.push(ms));
  return { messages, retries, parser };
}

describe('createSseParser', () => {
  it('lit des messages coupés n’importe où entre deux morceaux', () => {
    const { messages, parser } = collect();
    const text = 'retry: 3000\n\nevent: ready\ndata: {"at":"x"}\n\n: ping 1\n\nid: 1\nevent: event.changed\ndata: {"eventId":"e1","kind":"protocol"}\n\n';
    for (const ch of text) parser.push(ch);
    assert.deepEqual(messages, [
      { type: 'ready', data: { at: 'x' } },
      { type: 'event.changed', data: { eventId: 'e1', kind: 'protocol' }, id: '1' },
    ]);
  });

  it('accepte les fins de ligne CRLF, y compris coupées entre \\r et \\n', () => {
    const { messages, parser } = collect();
    parser.push('event: a\r');
    parser.push('\ndata: {"n":1}\r\n\r');
    parser.push('\n');
    assert.deepEqual(messages, [{ type: 'a', data: { n: 1 } }]);
  });

  it('remonte le délai de reconnexion conseillé', () => {
    const { retries, parser } = collect();
    parser.push('retry: 2500\n\n');
    assert.deepEqual(retries, [2500]);
  });

  it('ignore une donnée qui n’est pas du JSON objet', () => {
    const { messages, parser } = collect();
    parser.push('event: x\ndata: pas-du-json\n\nevent: y\ndata: [1]\n\n');
    assert.deepEqual(messages, [{ type: 'y', data: {} }]);
  });
});

describe('reconnectDelayMs', () => {
  it('croît puis plafonne', () => {
    const mid = () => 0.5;
    assert.equal(reconnectDelayMs(0, 2000, 60000, mid), 2000);
    assert.equal(reconnectDelayMs(2, 2000, 60000, mid), 8000);
    assert.equal(reconnectDelayMs(20, 2000, 60000, mid), 60000);
  });
});

describe('filtres', () => {
  const change: RealtimeServerMessage = { type: 'event.changed', data: { eventId: 'e1', kind: 'protocol' } };
  it('isEventChange vérifie événement et famille', () => {
    assert.ok(isEventChange(change, 'e1'));
    assert.ok(isEventChange(change, 'e1', ['guests', 'protocol']));
    assert.equal(isEventChange(change, 'e1', ['feed']), false);
    assert.equal(isEventChange(change, 'e2'), false);
    assert.equal(isEventChange(change, null), false);
  });

  it('isNotificationOf et notificationRef lisent type et identifiants', () => {
    const notif: RealtimeServerMessage = {
      type: 'notification.created',
      data: { id: 'n1', type: 'MARKETPLACE_INQUIRY', metadata: { inquiryId: 'q1' } },
    };
    assert.ok(isNotificationOf(notif, ['MARKETPLACE_INQUIRY']));
    assert.equal(isNotificationOf(notif, ['TICKET_SALE']), false);
    assert.equal(notificationRef(notif, 'inquiryId'), 'q1');
    assert.equal(notificationRef(notif, 'bookingId'), null);
  });
});

function streamResponse(chunks: string[], status = 200): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Response(status === 200 ? body : null, { status });
}

describe('isPaymentChange', () => {
  const paid: RealtimeServerMessage = { type: 'payment.changed', data: { kind: 'deposit', id: 'p1', status: 'PAID' } };
  it('filtre par type de paiement et identifiant', () => {
    assert.ok(isPaymentChange(paid));
    assert.ok(isPaymentChange(paid, 'deposit', 'p1'));
    assert.ok(isPaymentChange(paid, ['deposit', 'commission']));
    assert.equal(isPaymentChange(paid, 'ticket'), false);
    assert.equal(isPaymentChange(paid, 'deposit', 'p2'), false);
    assert.equal(isPaymentChange(paid, 'deposit', null), false);
    assert.equal(isPaymentChange({ type: 'event.changed', data: {} }), false);
  });
});

describe('readRealtimeStream / runRealtimeLoop', () => {
  it('envoie les en-têtes et lit le flux', async () => {
    const original = globalThis.fetch;
    let seenAuth = '';
    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      seenAuth = new Headers(init?.headers).get('Authorization') || '';
      return streamResponse(['event: ready\nda', 'ta: {}\n\n']);
    }) as typeof fetch;
    try {
      const messages: RealtimeServerMessage[] = [];
      await readRealtimeStream({
        url: 'http://api/realtime/stream',
        headers: { Authorization: 'Bearer t' },
        signal: new AbortController().signal,
        onMessage: (m) => messages.push(m),
      });
      assert.equal(seenAuth, 'Bearer t');
      assert.deepEqual(messages, [{ type: 'ready', data: {} }]);
    } finally {
      globalThis.fetch = original;
    }
  });

  it('s’arrête sur 401 sans boucler', async () => {
    const original = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      return streamResponse([], 401);
    }) as typeof fetch;
    try {
      const statuses: RealtimeStatus[] = [];
      await runRealtimeLoop({
        url: 'http://api/realtime/stream',
        signal: new AbortController().signal,
        onMessage: () => undefined,
        onStatus: (s) => statuses.push(s),
      });
      assert.equal(calls, 1);
      assert.deepEqual(statuses, ['connecting', 'denied']);
    } finally {
      globalThis.fetch = original;
    }
  });

  it('se reconnecte après une coupure et demande une relecture', async () => {
    const original = globalThis.fetch;
    let calls = 0;
    const controller = new AbortController();
    globalThis.fetch = (async () => {
      calls += 1;
      if (calls === 2) setTimeout(() => controller.abort(), 0);
      return streamResponse(['retry: 1\n\n']);
    }) as typeof fetch;
    try {
      const messages: string[] = [];
      await runRealtimeLoop({
        url: 'http://api/realtime/stream',
        signal: controller.signal,
        onMessage: (m) => messages.push(m.type),
      });
      assert.equal(calls, 2);
      assert.deepEqual(messages, ['resync']);
    } finally {
      globalThis.fetch = original;
    }
  });

  it('RealtimeHttpError porte le statut', () => {
    assert.equal(new RealtimeHttpError(429).status, 429);
  });
});
