import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { openAiLocksSampling, openAiReasons, openAiSupportsCustomTemperature, requestOpenAiJson } from './openaiJsonClient.ts';

describe('openAiSupportsCustomTemperature', () => {
  it('autorise gpt-4o / gpt-4-turbo / gpt-3.5', () => {
    assert.equal(openAiSupportsCustomTemperature('gpt-4o'), true);
    assert.equal(openAiSupportsCustomTemperature('gpt-4o-mini'), true);
    assert.equal(openAiSupportsCustomTemperature('gpt-4-turbo'), true);
    assert.equal(openAiSupportsCustomTemperature('gpt-3.5-turbo'), true);
    assert.equal(openAiSupportsCustomTemperature('gpt-4'), true);
    assert.equal(openAiSupportsCustomTemperature('gpt-4-0613'), true);
  });

  it('bloque gpt-5, gpt-4.1, luna, astra et o-series', () => {
    assert.equal(openAiSupportsCustomTemperature('gpt-5.6-luna'), false);
    assert.equal(openAiSupportsCustomTemperature('gpt-6-astra'), false);
    assert.equal(openAiSupportsCustomTemperature('gpt-5'), false);
    assert.equal(openAiSupportsCustomTemperature('gpt-4.1'), false);
    assert.equal(openAiSupportsCustomTemperature('gpt-4.1-mini'), false);
    assert.equal(openAiSupportsCustomTemperature('o3-mini'), false);
  });

  it('openAiLocksSampling reste l’inverse', () => {
    assert.equal(openAiLocksSampling('gpt-5.6-luna'), true);
    assert.equal(openAiLocksSampling('gpt-4o'), false);
  });
});

describe('niveau de réflexion demandé à OpenAI', () => {
  const originalFetch = globalThis.fetch;
  const savedKey = process.env.OPENAI_API_KEY;
  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (savedKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = savedKey;
  });

  /** Répond avec ces statuts, dans l’ordre ; le dernier sert pour la suite. */
  function mock(replies: Array<{ status: number; message?: string }>) {
    process.env.OPENAI_API_KEY = 'sk-test';
    const bodies: Array<Record<string, unknown>> = [];
    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      const reply = replies[Math.min(bodies.length, replies.length - 1)];
      bodies.push(JSON.parse(String(init?.body)));
      const payload = reply.status === 200 ? { choices: [{ message: { content: '{"ok":true}' } }] } : { error: { message: reply.message } };
      return new Response(JSON.stringify(payload), { status: reply.status });
    }) as typeof fetch;
    return bodies;
  }
  const ask = (model: string) => requestOpenAiJson({ system: 's', userText: 'u', model, effort: 'high' });

  it('reconnaît les modèles qui raisonnent', () => {
    for (const id of ['gpt-5.6-luna', 'gpt-6.1-terra', 'gpt-6-astra', 'o3-mini']) assert.equal(openAiReasons(id), true, id);
    for (const id of ['gpt-4o', 'gpt-4.1', 'gpt-5-chat-latest', '', undefined]) assert.equal(openAiReasons(id), false, String(id));
  });

  it('l’envoie aux modèles qui raisonnent, jamais aux autres', async () => {
    const bodies = mock([{ status: 200 }]);
    await ask('gpt-6.1-terra');
    await ask('gpt-4o');
    assert.equal(bodies[0].reasoning_effort, 'high');
    assert.ok(!('temperature' in bodies[0]));
    assert.ok(!('reasoning_effort' in bodies[1]));
    assert.equal(bodies[1].temperature, 0.3);
  });

  it('refusé par le modèle, le réglage est retiré et la demande repart', async () => {
    const bodies = mock([{ status: 400, message: "Unsupported parameter: 'reasoning_effort'" }, { status: 200 }]);
    assert.deepEqual(await ask('gpt-6-astra'), { ok: true });
    assert.equal(bodies.length, 2);
    assert.ok(!('reasoning_effort' in bodies[1]));
  });

  it('une erreur qui ne vient pas des réglages est rendue telle quelle', async () => {
    const bodies = mock([{ status: 401, message: 'Incorrect API key' }]);
    await assert.rejects(ask('gpt-6-astra'), /Incorrect API key/);
    assert.equal(bodies.length, 1);
  });
});
