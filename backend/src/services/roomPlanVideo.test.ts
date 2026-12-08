import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  ROOM_PLAN_VIDEO_FRAMES_MAX,
  normalizeRoomPlanFrameUrls,
  ROOM_PLAN_VIDEO_FRAMES_MIN,
  clampRoomPlanVideoSeconds,
  normalizeRoomPlanVideoUrl,
  roomPlanCompactVideoUrl,
  roomPlanVideoFrameUrl,
  roomPlanVideoKeyframeTimes,
  roomPlanVideoPosterUrl,
} from './roomPlanVideo.ts';
import {
  adaptRoomPlanVideoWarnings,
  analyzeRoomPlanVideo,
  parseRoomPlanCustomObjects,
  parseRoomPlanVisionDraft,
  type RoomPlanVisionDraft,
} from './roomPlanAiService.ts';

const VIDEO = 'https://res.cloudinary.com/demo/video/upload/v1712345678/eventmaster/venues/salle-abc.mp4';

describe('normalizeRoomPlanVideoUrl', () => {
  it('accepte une vidéo Cloudinary du bon compte et retire la query', () => {
    assert.equal(normalizeRoomPlanVideoUrl(`${VIDEO}?x=1#t`, 'demo'), VIDEO);
  });

  it('refuse un autre compte, une image, du http ou un autre domaine', () => {
    assert.throws(() => normalizeRoomPlanVideoUrl(VIDEO, 'other'), /Studio IA/);
    assert.throws(() => normalizeRoomPlanVideoUrl(VIDEO.replace('/video/', '/image/'), 'demo'), /Studio IA/);
    assert.throws(() => normalizeRoomPlanVideoUrl(VIDEO.replace('https:', 'http:'), 'demo'), /Studio IA/);
    assert.throws(() => normalizeRoomPlanVideoUrl('https://evil.test/video/upload/a.mp4', ''), /Studio IA/);
    assert.throws(() => normalizeRoomPlanVideoUrl('', 'demo'), /Ajoutez une vidéo/);
  });
});

describe('normalizeRoomPlanFrameUrls', () => {
  it('garde seulement les images du Cloudinary de la plateforme, 12 au plus', () => {
    const ok = 'https://res.cloudinary.com/demo/image/upload/v1/f.jpg';
    const out = normalizeRoomPlanFrameUrls(
      [ok, 'https://res.cloudinary.com/other/image/upload/f.jpg', 'https://evil.test/a.jpg', 'data:image/png;base64,AA', 42, ...Array(20).fill(ok)],
      'demo',
    );
    assert.equal(out.length, 12);
    assert.ok(out.every((u) => u === ok));
    assert.deepEqual(normalizeRoomPlanFrameUrls('nope', 'demo'), []);
  });
});

describe('URL Cloudinary dérivées', () => {
  it('construit la version allégée en MP4 coupée à 90 s', () => {
    assert.equal(
      roomPlanCompactVideoUrl(VIDEO.replace('.mp4', '.mov')),
      'https://res.cloudinary.com/demo/video/upload/c_limit,w_720,h_720,q_auto:low,vc_h264,du_90/v1712345678/eventmaster/venues/salle-abc.mp4',
    );
  });

  it('extrait une image JPEG à la seconde demandée', () => {
    assert.equal(
      roomPlanVideoFrameUrl(VIDEO, 12.34),
      'https://res.cloudinary.com/demo/video/upload/so_12.3,c_limit,w_1280,h_1280,q_auto/v1712345678/eventmaster/venues/salle-abc.jpg',
    );
    assert.match(roomPlanVideoPosterUrl(VIDEO, 30), /so_2,c_limit,w_640/);
  });
});

describe('roomPlanVideoKeyframeTimes', () => {
  it('borne la durée et le nombre d’images', () => {
    assert.equal(clampRoomPlanVideoSeconds(400), 90);
    assert.equal(clampRoomPlanVideoSeconds(undefined), 60);
    assert.equal(roomPlanVideoKeyframeTimes(10).length, ROOM_PLAN_VIDEO_FRAMES_MIN);
    assert.equal(roomPlanVideoKeyframeTimes(600).length, ROOM_PLAN_VIDEO_FRAMES_MAX);
  });

  it('répartit les images dans l’ordre, sans dépasser la fin', () => {
    const times = roomPlanVideoKeyframeTimes(45);
    for (let i = 1; i < times.length; i += 1) assert.ok(times[i] > times[i - 1]);
    assert.ok(times[0] >= 0);
    assert.ok(times[times.length - 1] <= 45);
  });
});

describe('adaptRoomPlanVideoWarnings', () => {
  it('remplace la consigne « photo en perspective » par une consigne vidéo', () => {
    const draft = {
      warnings: ['Photo en perspective : les positions sont une estimation.', 'Le fond de salle n’a pas été filmé.'],
    } as RoomPlanVisionDraft;
    const out = adaptRoomPlanVideoWarnings(draft);
    assert.ok(!out.warnings.some((w) => w.startsWith('Photo en perspective')));
    assert.ok(out.warnings.includes('Le fond de salle n’a pas été filmé.'));
    assert.ok(out.warnings.some((w) => w.includes('depuis une vidéo')));
  });
});

describe('analyzeRoomPlanVideo', () => {
  const originalFetch = globalThis.fetch;
  const savedEnv = {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GOOGLE_API_KEY: process.env.GOOGLE_API_KEY,
    GOOGLE_AI_API_KEY: process.env.GOOGLE_AI_API_KEY,
    NANO_BANANA_API_KEY: process.env.NANO_BANANA_API_KEY,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  };
  afterEach(() => {
    globalThis.fetch = originalFetch;
    for (const [name, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  const modelAnswer = {
    view: 'perspective',
    canvas: { widthM: 24, heightM: 14 },
    outline: { shape: 'rectangle', x: 0, y: 0, w: 100, h: 100 },
    appearance: { imageRole: 'photo', floorType: 'carrelage' },
    items: [
      { kind: 'stage', x: 35, y: 2, w: 30, h: 15 },
      { kind: 'table', shape: 'round', seats: 8, x: 20, y: 50, w: 8, h: 12 },
    ],
    walls: [],
    confidence: 0.6,
    warnings: [],
  };

  it('sans clé Gemini, passe par OpenAI : images clés + narration transcrite', async () => {
    for (const name of ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_AI_API_KEY', 'NANO_BANANA_API_KEY']) delete process.env[name];
    process.env.OPENAI_API_KEY = 'sk-test';
    const urls: string[] = [];
    let chatBody: { messages: Array<{ role: string; content: unknown }> } | undefined;
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
      const href = String(url);
      urls.push(href);
      if (href.endsWith('.mp3')) return new Response(new Uint8Array(4096), { status: 200 });
      if (href.endsWith('.jpg')) {
        return new Response(new Uint8Array(2048), { status: 200, headers: { 'content-type': 'image/jpeg' } });
      }
      if (href.includes('/audio/transcriptions')) {
        return new Response(JSON.stringify({ text: 'La salle fait 30 mètres sur 18.' }), { status: 200 });
      }
      chatBody = JSON.parse(String(init?.body));
      return new Response(
        JSON.stringify({ choices: [{ message: { content: JSON.stringify(modelAnswer) } }] }),
        { status: 200 },
      );
    }) as typeof fetch;

    const draft = await analyzeRoomPlanVideo({
      videoUrl: VIDEO,
      durationS: 48,
      widthM: 20,
      heightM: 12,
      model: 'gemini-3.1-pro-preview',
    });

    assert.ok(urls.some((u) => u.includes('/video/upload/du_90/') && u.endsWith('.mp3')));
    assert.ok(urls.some((u) => u.includes('api.openai.com/v1/chat/completions')));
    assert.ok(!urls.some((u) => u.includes('generativelanguage')));
    const user = chatBody!.messages.find((m) => m.role === 'user')!.content as Array<Record<string, unknown>>;
    const text = String(user.find((part) => part.type === 'text')?.text);
    assert.match(text, /30 mètres sur 18/);
    const images = user.filter((part) => part.type === 'image_url');
    assert.equal(images.length, 8);
    // Les images sont téléchargées par le serveur : OpenAI reçoit des data URLs, pas des liens.
    assert.ok(images.every((part) => String((part.image_url as { url: string }).url).startsWith('data:image/jpeg;base64,')));
    assert.ok(draft.items.some((item) => item.kind === 'stage'));
  });

  it('utilise les images extraites dans le navigateur, sans vidéo', async () => {
    for (const name of ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_AI_API_KEY', 'NANO_BANANA_API_KEY']) delete process.env[name];
    process.env.OPENAI_API_KEY = 'sk-test';
    const urls: string[] = [];
    let chatBody: { messages: Array<{ role: string; content: unknown }> } | undefined;
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
      const href = String(url);
      urls.push(href);
      if (href.endsWith('/f1.jpg')) return new Response('', { status: 404 });
      if (href.includes('/image/upload/')) {
        return new Response(new Uint8Array(2048), { status: 200, headers: { 'content-type': 'image/jpeg' } });
      }
      chatBody = JSON.parse(String(init?.body));
      const answer = {
        ...modelAnswer,
        customObjects: [{ name: 'Billard', frame: 2, box: { x: 0.1, y: 0.4, w: 0.6, h: 0.3 }, x: 40, y: 50, widthM: 2.5, depthM: 1.4, heightM: 0.8, shape: 'box' }],
      };
      return new Response(
        JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer) } }] }),
        { status: 200 },
      );
    }) as typeof fetch;

    const frames = Array.from({ length: 5 }, (_, i) => `https://res.cloudinary.com/demo/image/upload/v1/frames/f${i}.jpg`);
    const result = await analyzeRoomPlanVideo({ frameUrls: frames, durationS: 14, widthM: 20, heightM: 12 });
    // « frame: 2 » désigne la 3e image envoyée ; f1 n’a pas pu être lue, c’est donc f3.
    assert.equal(result.customObjects?.[0].frameUrl, frames[3]);
    assert.equal(result.customObjects?.[0].name, 'Billard');

    assert.ok(!urls.some((u) => u.includes('/video/upload/')), 'aucune transformation vidéo Cloudinary');
    assert.ok(!urls.some((u) => u.includes('/audio/transcriptions')), 'pas de transcription sans vidéo');
    const user = chatBody!.messages.find((m) => m.role === 'user')!.content as Array<Record<string, unknown>>;
    assert.equal(user.filter((part) => part.type === 'image_url').length, 4);
    assert.match(String(user.find((part) => part.type === 'text')?.text), /No usable audio narration/);
  });

  it('dit clairement quand les images de la vidéo sont illisibles', async () => {
    for (const name of ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_AI_API_KEY', 'NANO_BANANA_API_KEY']) delete process.env[name];
    process.env.OPENAI_API_KEY = 'sk-test';
    globalThis.fetch = (async () => new Response('', { status: 404 })) as typeof fetch;
    await assert.rejects(
      analyzeRoomPlanVideo({ frameUrls: ['https://res.cloudinary.com/demo/image/upload/a.jpg'], widthM: 20, heightM: 12 }),
      /Impossible de lire les images de la vidéo/,
    );
  });

  it('envoie la vidéo allégée à Gemini en ligne et renvoie un brouillon de plan', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    delete process.env.OPENAI_API_KEY;
    const calls: Array<{ url: string; body?: unknown }> = [];
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
      const href = String(url);
      calls.push({ url: href, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (href.includes('res.cloudinary.com')) {
        return new Response(new Uint8Array(4096), { status: 200, headers: { 'content-type': 'video/mp4' } });
      }
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(modelAnswer) }] } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;

    const draft = await analyzeRoomPlanVideo({ videoUrl: VIDEO, durationS: 40, widthM: 20, heightM: 12 });

    assert.ok(calls[0].url.includes('/video/upload/c_limit,w_720'));
    const gemini = calls.find((c) => c.url.includes('generateContent'));
    assert.ok(gemini);
    const parts = (gemini!.body as { contents: Array<{ parts: Array<Record<string, unknown>> }> }).contents[0].parts;
    assert.equal((parts[0].inline_data as { mime_type: string }).mime_type, 'video/mp4');
    assert.match(String(parts[parts.length - 1].text), /walkthrough video/);
    assert.ok(draft.items.some((item) => item.kind === 'stage'));
    assert.ok(draft.warnings.some((w) => w.includes('depuis une vidéo')));
  });

  it('retombe sur les images clés si la vidéo ne peut pas être préparée', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    delete process.env.OPENAI_API_KEY;
    const geminiBodies: unknown[] = [];
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
      const href = String(url);
      if (href.includes('/video/upload/c_limit')) return new Response('', { status: 423 });
      if (href.endsWith('.jpg')) {
        return new Response(new Uint8Array(2048), { status: 200, headers: { 'content-type': 'image/jpeg' } });
      }
      geminiBodies.push(JSON.parse(String(init?.body)));
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(modelAnswer) }] } }] }),
        { status: 200 },
      );
    }) as typeof fetch;

    const draft = await analyzeRoomPlanVideo({ videoUrl: VIDEO, durationS: 36, widthM: 20, heightM: 12 });
    const parts = (geminiBodies[0] as { contents: Array<{ parts: Array<Record<string, unknown>> }> }).contents[0].parts;
    const images = parts.filter((p) => p.inline_data);
    assert.equal(images.length, 6);
    assert.match(String(parts[parts.length - 1].text), /6 key frames/);
    assert.ok(draft.items.length >= 2);
  });
});

describe('objets hors catalogue', () => {
  const frames = ['https://res.cloudinary.com/demo/image/upload/a.jpg', 'https://res.cloudinary.com/demo/image/upload/b.jpg'];
  const byFrame = ({ frame }: { frame?: number }) => (frame != null ? frames[frame] : undefined);

  it('lit nom, image, cadre et taille, et borne les valeurs', () => {
    const out = parseRoomPlanCustomObjects([
      { name: 'Billard', frame: 1, box: { x: 0.2, y: 0.3, w: 0.5, h: 0.4 }, x: 40, y: 60, w: 12, h: 8, widthM: 2.5, depthM: 1.4, heightM: 0.8, shape: 'box' },
      { name: 'Statue', frame: 0, box: { x: 10, y: 10, w: 30, h: 80 }, widthM: 99, heightM: 2, shape: 'weird' },
      { name: 'Hors image', frame: 7, box: { x: 0, y: 0, w: 1, h: 1 } },
      { name: '', frame: 0, box: { x: 0, y: 0, w: 1, h: 1 } },
      { name: 'Minuscule', frame: 0, box: { x: 0, y: 0, w: 0.01, h: 0.5 } },
    ], byFrame);
    assert.equal(out.length, 2);
    assert.equal(out[0].frameUrl, frames[1]);
    assert.deepEqual(out[0].box, { x: 0.2, y: 0.3, w: 0.5, h: 0.4 });
    assert.equal(out[0].shape, 'box');
    // Cadre donné en % : ramené en fractions ; forme inconnue → bloc ; largeur bornée.
    assert.deepEqual(out[1].box, { x: 0.1, y: 0.1, w: 0.3, h: 0.8 });
    assert.equal(out[1].shape, 'box');
    assert.equal(out[1].widthM, 20);
  });

  it('un cylindre a la profondeur de sa largeur', () => {
    const [obj] = parseRoomPlanCustomObjects([{ name: 'Fût', frame: 0, box: { x: 0, y: 0, w: 0.5, h: 0.5 }, widthM: 0.8, depthM: 3, shape: 'cylinder' }], byFrame);
    assert.equal(obj.depthM, 0.8);
  });

  it('signale les objets dont le type est inconnu au lieu de les perdre en silence', () => {
    const draft = parseRoomPlanVisionDraft({
      canvas: { widthM: 20, heightM: 12 },
      items: [{ kind: 'table', x: 10, y: 10, w: 5, h: 5 }, { kind: 'aquarium', x: 50, y: 50 }],
    }, { widthM: 20, heightM: 12 });
    assert.ok(draft.warnings.some((w) => w.includes('aquarium')));
  });
});
