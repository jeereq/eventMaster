import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ResponseCache, publicResponseCache } from './publicResponseCache.ts';

type FakeRes = {
  statusCode: number;
  headers: Record<string, string>;
  sent: unknown[];
  setHeader: (k: string, v: string) => void;
  json: (b: unknown) => FakeRes;
  on: (ev: string, cb: () => void) => void;
};

function fakeRes(): FakeRes {
  const res: FakeRes = {
    statusCode: 200,
    headers: {},
    sent: [],
    setHeader(k, v) {
      res.headers[k] = v;
    },
    json(b) {
      res.sent.push(b);
      return res;
    },
    on() {},
  };
  return res;
}

const req = (url: string, auth?: string) => ({ method: 'GET', originalUrl: url, headers: auth ? { authorization: auth } : {} });

describe('publicResponseCache', () => {
  it('sert la copie après la première réponse 200', async () => {
    const cache = new ResponseCache();
    const mw = publicResponseCache(10000, cache);
    let calls = 0;
    const r1 = fakeRes();
    await mw(req('/e/a') as never, r1 as never, () => {
      calls++;
      r1.json({ ok: 1 });
    });
    const r2 = fakeRes();
    await mw(req('/e/a') as never, r2 as never, () => calls++);
    assert.equal(calls, 1);
    assert.deepEqual(r2.sent, [{ ok: 1 }]);
    assert.equal(r2.headers['X-Public-Cache'], 'HIT');
  });

  it('ne garde pas une erreur et laisse passer les autres méthodes', async () => {
    const cache = new ResponseCache();
    const mw = publicResponseCache(10000, cache);
    let calls = 0;
    const r1 = fakeRes();
    r1.statusCode = 404;
    await mw(req('/e/b') as never, r1 as never, () => {
      calls++;
      r1.json({ error: 'x' });
    });
    await mw(req('/e/b') as never, fakeRes() as never, () => calls++);
    await mw({ ...req('/e/c'), method: 'POST' } as never, fakeRes() as never, () => calls++);
    assert.equal(calls, 3);
  });

  it('fait attendre les requêtes simultanées sur la première', async () => {
    const cache = new ResponseCache();
    const mw = publicResponseCache(10000, cache);
    let calls = 0;
    const r1 = fakeRes();
    let finish!: () => void;
    await mw(req('/e/d') as never, r1 as never, () => {
      calls++;
      finish = () => r1.json({ ok: 2 });
    });
    const r2 = fakeRes();
    const waiting = mw(req('/e/d') as never, r2 as never, () => calls++);
    finish();
    await waiting;
    assert.equal(calls, 1);
    assert.deepEqual(r2.sent, [{ ok: 2 }]);
  });

  it('expire les entrées', () => {
    const cache = new ResponseCache();
    cache.set('k', 1, 100, 0);
    assert.equal(cache.get('k', 50), 1);
    assert.equal(cache.get('k', 150), undefined);
  });
});
