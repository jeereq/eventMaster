import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getAnthropicJsonModel, imagePixelSize, requestAnthropicJson } from './anthropicJsonClient.ts';

const originalFetch = globalThis.fetch;
const saved = { key: process.env.ANTHROPIC_API_KEY, model: process.env.ANTHROPIC_MODEL };
afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const [name, value] of [['ANTHROPIC_API_KEY', saved.key], ['ANTHROPIC_MODEL', saved.model]] as const) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

function mock(text: string, stop = 'end_turn', status = 200) {
  process.env.ANTHROPIC_API_KEY = 'cle-de-test';
  const calls: Array<{ url: string; headers: Headers; body: Record<string, any> }> = [];
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) });
    if (status !== 200) {
      return new Response(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'détail technique' } }), { status, headers: { 'content-type': 'application/json' } });
    }
    const events = [
      { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } },
      { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } },
      { type: 'content_block_stop', index: 0 },
      { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text } },
      { type: 'content_block_stop', index: 1 },
      { type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 20 } },
      { type: 'message_stop' },
    ];
    return new Response(events.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join(''), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  }) as typeof fetch;
  return calls;
}

describe('requestAnthropicJson', () => {
  const image = { mediaType: 'image/jpeg' as const, data: 'AAAA', size: null };

  it('envoie la question au modèle choisi, sans réglage que Claude refuse', async () => {
    const calls = mock('{"ok":true}');
    assert.deepEqual(await requestAnthropicJson({ system: 'consigne', userText: 'question', images: [image], model: 'claude-sonnet-5-6', effort: 'high' }), { ok: true });
    const [{ url, headers, body }] = calls;
    assert.match(url, /^https:\/\/api\.anthropic\.com\/v1\/messages/);
    assert.equal(headers.get('authorization'), 'Bearer cle-de-test');
    assert.match(headers.get('anthropic-beta') ?? '', /server-side-fallback-2026-07-01/);
    assert.equal(body.model, 'claude-sonnet-5-6');
    assert.deepEqual(body.output_config, { effort: 'high' });
    assert.equal(body.fallbacks, 'default');
    assert.equal(body.stream, true);
    assert.match(body.system, /^consigne/);
    assert.deepEqual(body.messages[0].content.map((block: { type: string }) => block.type), ['image', 'text']);
    for (const refused of ['temperature', 'top_p', 'thinking', 'tool_choice']) assert.ok(!(refused in body), refused);
  });

  it('lit le JSON même entouré de texte', async () => {
    mock('Voici le plan :\n```json\n{"walls":[{"t":0.5}]}\n```');
    assert.deepEqual(await requestAnthropicJson({ system: 's', userText: 'u' }), { walls: [{ t: 0.5 }] });
  });

  it('un refus, une réponse coupée ou un texte sans JSON sont des erreurs claires', async () => {
    const ask = () => requestAnthropicJson({ system: 's', userText: 'u', failMessage: 'Lecture impossible.' });
    mock('', 'refusal');
    await assert.rejects(ask(), /a refusé/);
    mock('{"walls":[', 'max_tokens');
    await assert.rejects(ask(), /coupée/);
    mock('Je ne vois pas de salle.');
    await assert.rejects(ask(), /Lecture impossible/);
    mock('', 'end_turn', 400);
    // Le détail technique va dans le journal, pas à l’écran.
    await assert.rejects(ask(), { message: 'Lecture impossible.', status: 502 });
    const calls = mock('', 'end_turn', 401);
    await assert.rejects(ask(), { status: 503, message: /ANTHROPIC_API_KEY/ });
    assert.equal(calls.length, 1);
  });

  it('sans clé, dit laquelle ajouter', async () => {
    delete process.env.ANTHROPIC_API_KEY;
    await assert.rejects(requestAnthropicJson({ system: 's', userText: 'u' }), { status: 503, message: /ANTHROPIC_API_KEY/ });
  });

  it('garde le modèle choisi s’il est de Claude, sinon son modèle par défaut', () => {
    delete process.env.ANTHROPIC_MODEL;
    assert.equal(getAnthropicJsonModel('claude-haiku-5-5'), 'claude-haiku-5-5');
    assert.equal(getAnthropicJsonModel('gpt-6-astra'), 'claude-opus-5-6');
    process.env.ANTHROPIC_MODEL = 'claude-sonnet-5-6';
    assert.equal(getAnthropicJsonModel(undefined), 'claude-sonnet-5-6');
  });
});

describe('imagePixelSize', () => {
  it('lit la taille d’une image JPEG, PNG ou WebP', () => {
    const app = Buffer.from([0xff, 0xe0, 0, 4, 0, 0]);
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), app, Buffer.from([0xff, 0xc2, 0, 17, 8, 0x03, 0x2a, 0x05, 0xa0, 3]), Buffer.alloc(20)]);
    assert.deepEqual(imagePixelSize(jpeg), { width: 1440, height: 810 });
    const png = Buffer.alloc(40);
    png.writeUInt32BE(0x89504e47, 0);
    png.writeUInt32BE(640, 16);
    png.writeUInt32BE(480, 20);
    assert.deepEqual(imagePixelSize(png), { width: 640, height: 480 });
    const webp = Buffer.alloc(40);
    webp.write('RIFF', 0, 'latin1');
    webp.write('WEBPVP8X', 8, 'latin1');
    webp.writeUIntLE(1439, 24, 3);
    webp.writeUIntLE(809, 27, 3);
    assert.deepEqual(imagePixelSize(webp), { width: 1440, height: 810 });
    assert.equal(imagePixelSize(Buffer.alloc(2048)), null);
  });
});
