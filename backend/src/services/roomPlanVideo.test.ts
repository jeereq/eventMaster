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
  applyRoomPlanVideoReview,
  arrangeVideoLounge,
  cleanVideoObjectName,
  nameVideoObjects,
  normalizeRoomPlanVisionKind,
  parseCustomObjectOutline,
  parseRoomPlanCustomObjects,
  parseRoomPlanVideoInventory,
  parseRoomPlanVisionDraft,
  reconcileRoomPlanItemsWithInventory,
  roomPlanVideoReviewText,
  type RoomPlanVisionDraft,
  type RoomPlanVisionItem,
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
      chatBody ??= JSON.parse(String(init?.body));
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
    // Chaque image est précédée de son numéro, pour que l’IA cite la bonne.
    assert.equal(user[1].text, 'Image 0');
    assert.equal(user[2].type, 'image_url');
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
      chatBody ??= JSON.parse(String(init?.body));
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
    // Images dans l’ordre chronologique, chacune précédée de son numéro, puis la consigne.
    assert.equal(parts[0].text, 'Image 0');
    assert.equal(parts[2].text, 'Image 1');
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

describe('fidélité de la lecture vidéo', () => {
  const item = (kind: RoomPlanVisionItem['kind'], extra: Partial<RoomPlanVisionItem> = {}): RoomPlanVisionItem => ({
    kind, x: 10, y: 10, w: 10, h: 5, anchor: 'box', ...extra,
  });

  it('lit l’inventaire, y compris les objets hors catalogue', () => {
    const inventory = parseRoomPlanVideoInventory([
      { name: 'Canapé bleu', kind: 'loungeSofa', count: 2, frames: [0, 3] },
      { name: 'Chicha', kind: 'custom', count: 1 },
      { kind: 'table', count: '1' },
      'n’importe quoi',
    ]);
    assert.equal(inventory.length, 3);
    assert.deepEqual(inventory[0], { name: 'Canapé bleu', kind: 'loungeSofa', count: 2, frames: [0, 3] });
    assert.equal(inventory[1].kind, undefined);
    assert.equal(inventory[2].kind, 'table');
  });

  it('ne garde pas plus de meubles que l’inventaire, et retire ceux qui n’y sont pas', () => {
    const inventory = parseRoomPlanVideoInventory([
      { name: 'Canapé', kind: 'loungeSofa', count: 2 },
      { name: 'Table basse', kind: 'table', count: 1 },
    ]);
    const out = reconcileRoomPlanItemsWithInventory([
      item('loungeSofa'),
      item('row', { label: 'Banquette' }),
      item('loungeSofa'),
      item('table'),
      item('table'),
      item('stage', { label: 'Scène' }),
      item('zone', { label: 'Lounge' }),
    ], inventory);
    // Une banquette « row » compte parmi les canapés ; le 3e siège et la 2e table sont des doublons.
    assert.deepEqual(out.items.map((i) => i.kind), ['loungeSofa', 'row', 'table', 'zone']);
    assert.equal(out.duplicates, 2);
    assert.deepEqual(out.unseen, ['Scène']);
  });

  it('sans inventaire, ne touche à rien', () => {
    const items = [item('table'), item('stage')];
    assert.equal(reconcileRoomPlanItemsWithInventory(items, []).items, items);
  });

  it('montre le brouillon à vérifier en mètres et avec les numéros d’image', () => {
    const draft = parseRoomPlanVisionDraft({
      canvas: { widthM: 10, heightM: 8 },
      items: [{ kind: 'loungeSofa', label: 'Canapé', x: 10, y: 20, w: 22, h: 11 }],
    }, { widthM: 10, heightM: 8 });
    const frames = ['https://res.cloudinary.com/demo/image/upload/a.jpg', 'https://res.cloudinary.com/demo/image/upload/b.jpg'];
    const text = roomPlanVideoReviewText({
      draft,
      customObjects: parseRoomPlanCustomObjects([{ name: 'Chicha', frame: 1, box: { x: 0.1, y: 0.2, w: 0.3, h: 0.6 }, widthM: 0.4, heightM: 0.9, shape: 'cylinder' }], ({ frame }) => frames[frame ?? 0]),
      frameUrls: frames,
      inventory: [{ name: 'Canapé', kind: 'loungeSofa', count: 1, frames: [0] }],
      frames: 2,
    });
    assert.match(text, /i0 loungeSofa "Canapé" x=10 y=20 w=22 h=11 \(≈ 2\.2 × 0\.9 m\)/);
    assert.match(text, /c0 "Chicha" Image 1 box/);
    assert.match(text, /1 × Canapé \(loungeSofa\) — images 0/);
  });

  it('applique la vérification : retire, corrige, ajoute et recadre', () => {
    const frames = ['https://res.cloudinary.com/demo/image/upload/a.jpg', 'https://res.cloudinary.com/demo/image/upload/b.jpg'];
    const draft = parseRoomPlanVisionDraft({
      canvas: { widthM: 10, heightM: 8 },
      items: [
        { kind: 'loungeSofa', x: 50, y: 50, w: 20, h: 10, anchor: 'center' },
        { kind: 'chandelier', x: 40, y: 40, w: 5, h: 5 },
      ],
    }, { widthM: 10, heightM: 8 });
    const objects = parseRoomPlanCustomObjects([
      { name: 'Chicha', frame: 0, box: { x: 0, y: 0, w: 0.8, h: 0.8 }, widthM: 0.4, heightM: 0.9, shape: 'cylinder' },
      { name: 'Personne', frame: 0, box: { x: 0, y: 0, w: 0.5, h: 0.9 } },
    ], ({ frame }) => frames[frame ?? 0]);

    const result = applyRoomPlanVideoReview(draft, objects, {
      checks: [
        { id: 'i0', verdict: 'fix', fix: { w: 22, rotation: 90, color: '#2b3a55' } },
        { id: 'i1', verdict: 'remove', reason: 'aucun lustre visible' },
      ],
      missing: [{ kind: 'table', x: 45, y: 30, w: 8, h: 8, label: 'Table basse' }],
      customObjects: [
        { id: 'c0', verdict: 'keep', frame: 1, box: { x: 0.4, y: 0.3, w: 0.2, h: 0.6 }, heightM: 1.1 },
        { id: 'c1', verdict: 'remove' },
      ],
    }, frames);

    assert.equal(result.removed, 2);
    assert.equal(result.fixed, 1);
    assert.equal(result.added, 1);
    const [sofa, table] = result.draft.items;
    // Le centre devient un coin haut-gauche, la largeur corrigée est appliquée.
    assert.deepEqual({ x: sofa.x, y: sofa.y, w: sofa.w, h: sofa.h, anchor: sofa.anchor }, { x: 40, y: 45, w: 22, h: 10, anchor: 'box' });
    assert.equal(sofa.rotation, 90);
    assert.equal(sofa.color, '#2b3a55');
    assert.equal(table.kind, 'table');
    assert.equal(table.label, 'Table basse');
    assert.equal(result.customObjects.length, 1);
    assert.equal(result.customObjects[0].frameUrl, frames[1]);
    assert.deepEqual(result.customObjects[0].box, { x: 0.4, y: 0.3, w: 0.2, h: 0.6 });
    assert.equal(result.customObjects[0].heightM, 1.1);
  });

  it('vérifie le brouillon avec une seconde lecture des mêmes images', async () => {
    const saved = { openai: process.env.OPENAI_API_KEY, gemini: process.env.GEMINI_API_KEY };
    const originalFetch = globalThis.fetch;
    for (const name of ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_AI_API_KEY', 'NANO_BANANA_API_KEY']) delete process.env[name];
    process.env.OPENAI_API_KEY = 'sk-test';
    const bodies: Array<{ messages: Array<{ role: string; content: unknown }> }> = [];
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
      if (String(url).includes('/image/upload/')) {
        return new Response(new Uint8Array(2048), { status: 200, headers: { 'content-type': 'image/jpeg' } });
      }
      bodies.push(JSON.parse(String(init?.body)));
      const answer = bodies.length === 1
        ? {
          view: 'perspective',
          canvas: { widthM: 10, heightM: 8 },
          inventory: [{ name: 'Canapé bleu', kind: 'loungeSofa', count: 2, frames: [0, 1] }, { name: 'Table basse', kind: 'table', count: 1 }],
          items: [
            { kind: 'loungeSofa', x: 10, y: 10, w: 22, h: 11 },
            { kind: 'loungeSofa', x: 10, y: 40, w: 22, h: 11 },
            { kind: 'loungeSofa', x: 60, y: 40, w: 22, h: 11 },
            { kind: 'table', x: 12, y: 24, w: 10, h: 10 },
            { kind: 'stage', x: 40, y: 2, w: 30, h: 15 },
          ],
          walls: [],
        }
        : { checks: [{ id: 'i1', verdict: 'remove', reason: 'même canapé que i0' }], missing: [] };
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer) } }] }), { status: 200 });
    }) as typeof fetch;
    try {
      const frames = Array.from({ length: 3 }, (_, i) => `https://res.cloudinary.com/demo/image/upload/v1/frames/f${i}.jpg`);
      const draft = await analyzeRoomPlanVideo({ frameUrls: frames, durationS: 10, widthM: 10, heightM: 8 });
      assert.equal(bodies.length, 2);
      const review = bodies[1];
      assert.match(String(review.messages[0].content), /strict quality checker/);
      const reviewUser = review.messages[1].content as Array<Record<string, unknown>>;
      assert.equal(reviewUser.filter((p) => p.type === 'image_url').length, 3);
      // La scène absente de l’inventaire et le 3e canapé ne sont même pas soumis à la vérification.
      assert.doesNotMatch(String(reviewUser[0].text), /stage/);
      assert.doesNotMatch(String(reviewUser[0].text), /i3 /);
      // Après vérification : 1 canapé (l’autre était le même vu d’ailleurs) + 1 table,
      // qui devient une table basse puisqu’elle est entre les canapés, sans chaises.
      assert.deepEqual(draft.items.map((i) => i.kind), ['loungeSofa', 'coffeeTable']);
      assert.ok(draft.warnings.some((w) => w.startsWith('Coin salon')));
      assert.ok(draft.warnings.some((w) => w.includes('en double')));
      assert.ok(draft.warnings.some((w) => w.includes('Vérifié image par image : 1 objet retiré')));
    } finally {
      globalThis.fetch = originalFetch;
      if (saved.openai === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = saved.openai;
      if (saved.gemini !== undefined) process.env.GEMINI_API_KEY = saved.gemini;
    }
  });

  it('garde le brouillon si la vérification échoue, en le disant', async () => {
    const saved = process.env.OPENAI_API_KEY;
    const originalFetch = globalThis.fetch;
    for (const name of ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_AI_API_KEY', 'NANO_BANANA_API_KEY']) delete process.env[name];
    process.env.OPENAI_API_KEY = 'sk-test';
    let chats = 0;
    globalThis.fetch = (async (url: string | URL) => {
      if (String(url).includes('/image/upload/')) {
        return new Response(new Uint8Array(2048), { status: 200, headers: { 'content-type': 'image/jpeg' } });
      }
      chats += 1;
      if (chats > 1) return new Response(JSON.stringify({ error: { message: 'overloaded' } }), { status: 500 });
      const answer = { view: 'perspective', items: [{ kind: 'table', x: 10, y: 10, w: 10, h: 10 }], walls: [] };
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer) } }] }), { status: 200 });
    }) as typeof fetch;
    try {
      const frames = Array.from({ length: 2 }, (_, i) => `https://res.cloudinary.com/demo/image/upload/v1/frames/g${i}.jpg`);
      const draft = await analyzeRoomPlanVideo({ frameUrls: frames, durationS: 10, widthM: 10, heightM: 8 });
      assert.equal(draft.items.length, 1);
      assert.ok(draft.warnings.some((w) => w.includes('n’a pas abouti')));
    } finally {
      globalThis.fetch = originalFetch;
      if (saved === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = saved;
    }
  });
});

describe('coin salon filmé', () => {
  const canvas = { widthM: 10, heightM: 10 };
  // 1 % = 10 cm sur cette toile de 10 × 10 m.
  const sofa = (x: number, y: number, w = 22, h = 9, label?: string): RoomPlanVisionItem => ({ kind: 'loungeSofa', x, y, w, h, anchor: 'box', ...(label ? { label } : {}) });
  const table = (extra: Partial<RoomPlanVisionItem> = {}): RoomPlanVisionItem => ({ kind: 'table', x: 40, y: 40, w: 10, h: 10, anchor: 'box', seats: 4, ...extra });

  it('reconnaît la table basse sous ses noms courants', () => {
    assert.equal(normalizeRoomPlanVisionKind('coffeeTable'), 'coffeeTable');
    assert.equal(normalizeRoomPlanVisionKind('Table basse'), 'coffeeTable');
    assert.equal(normalizeRoomPlanVisionKind('coffee table'), 'coffeeTable');
  });

  it('une table entourée de canapés, sans chaises, devient une table basse', () => {
    const out = arrangeVideoLounge([sofa(34, 20), table()], canvas);
    assert.equal(out.converted, 1);
    assert.equal(out.items[1].kind, 'coffeeTable');
    assert.equal(out.items[1].seats, undefined);
  });

  it('garde une vraie table de repas (chaises autour)', () => {
    const chair: RoomPlanVisionItem = { kind: 'chair', x: 52, y: 42, w: 5, h: 5, anchor: 'box' };
    const out = arrangeVideoLounge([sofa(34, 20), table(), chair], canvas);
    assert.equal(out.converted, 0);
    assert.equal(out.items[1].kind, 'table');
  });

  it('rapproche les canapés posés loin de la table basse, sans toucher aux autres', () => {
    // Canapé au-dessus (écart 2,1 m), canapé à droite (écart 2,5 m), canapé en diagonale.
    const items = [sofa(34, 20), sofa(75, 36, 9, 22), sofa(70, 70), table({ label: 'Table basse' })];
    const out = arrangeVideoLounge(items, canvas);
    assert.equal(out.moved, 2);
    // Au-dessus : le bas du canapé est à 0,45 m du haut de la table (y = 4 m).
    assert.equal(out.items[0].y + out.items[0].h!, 35.5);
    assert.equal(out.items[0].x, 34);
    // À droite : le côté gauche du canapé est à 0,45 m du bord droit de la table (x = 5 m).
    assert.equal(out.items[1].x, 54.5);
    assert.deepEqual(out.items[2], items[2]);
  });

  it('ne rapproche pas un canapé s’il heurterait un autre objet', () => {
    const blocker: RoomPlanVisionItem = { kind: 'column', x: 40, y: 30, w: 10, h: 5, anchor: 'box' };
    const out = arrangeVideoLounge([sofa(34, 15), table({ label: 'Table basse' }), blocker], canvas);
    assert.equal(out.moved, 0);
  });

  it('table et table basse comptent ensemble dans l’inventaire', () => {
    const out = reconcileRoomPlanItemsWithInventory(
      [{ kind: 'coffeeTable', x: 1, y: 1, w: 5, h: 5, anchor: 'box' }],
      parseRoomPlanVideoInventory([{ name: 'Table', kind: 'table', count: 1 }]),
    );
    assert.equal(out.items.length, 1);
  });

  it('lit la silhouette d’un objet fin, en fractions ou en %', () => {
    assert.deepEqual(parseCustomObjectOutline([[0.2, 0.1], [0.3, 0.1], [0.32, 0.9], [0.18, 0.9]]), [[0.2, 0.1], [0.3, 0.1], [0.32, 0.9], [0.18, 0.9]]);
    assert.deepEqual(parseCustomObjectOutline([{ x: 20, y: 10 }, { x: 30, y: 10 }, { x: 25, y: 90 }]), [[0.2, 0.1], [0.3, 0.1], [0.25, 0.9]]);
    assert.equal(parseCustomObjectOutline([[0.2, 0.1], [0.3, 0.1]]), undefined);
    assert.equal(parseCustomObjectOutline([[0.2, 0.1], [0.2, 0.5], [0.2, 0.9]]), undefined);
  });

  it('la vérification garde le contour sur la même image et l’abandonne si l’image change', () => {
    const frames = ['https://res.cloudinary.com/demo/image/upload/a.jpg', 'https://res.cloudinary.com/demo/image/upload/b.jpg'];
    const draft = parseRoomPlanVisionDraft({ canvas, items: [] }, canvas);
    const objects = parseRoomPlanCustomObjects([
      { name: 'Narguilé', frame: 0, box: { x: 0.2, y: 0.1, w: 0.4, h: 0.8 }, outline: [[0.3, 0.1], [0.5, 0.1], [0.45, 0.9], [0.35, 0.9]], shape: 'cylinder' },
      { name: 'Lampe', frame: 0, box: { x: 0.6, y: 0.1, w: 0.2, h: 0.8 }, outline: [[0.65, 0.1], [0.75, 0.1], [0.7, 0.9]], shape: 'cutout' },
    ], ({ frame }) => frames[frame ?? 0]);
    assert.equal(objects[0].outline?.length, 4);
    const result = applyRoomPlanVideoReview(draft, objects, {
      customObjects: [
        { id: 'c0', verdict: 'keep', shape: 'cutout' },
        { id: 'c1', verdict: 'keep', frame: 1, box: { x: 0.1, y: 0.1, w: 0.3, h: 0.8 } },
      ],
    }, frames);
    assert.equal(result.customObjects[0].shape, 'cutout');
    assert.equal(result.customObjects[0].outline?.length, 4);
    assert.equal(result.customObjects[1].frameUrl, frames[1]);
    assert.equal(result.customObjects[1].outline, undefined);
  });
});

describe('noms et catégories des objets de la vidéo', () => {
  it('garde un nom court, sans couleur ni matière', () => {
    assert.equal(cleanVideoObjectName('Canapé gris à base bois', 'loungeSofa'), 'Canapé');
    assert.equal(cleanVideoObjectName('table basse en bois', 'coffeeTable'), 'Table basse');
    assert.equal(cleanVideoObjectName('Canapé 3 places bleu'), 'Canapé 3 places');
    assert.equal(cleanVideoObjectName('Narguilé doré'), 'Narguilé');
    // « clair » au milieu d’un mot n’est pas une couleur.
    assert.equal(cleanVideoObjectName('Éclairage'), 'Éclairage');
    assert.equal(cleanVideoObjectName('Gris', 'loungeSofa'), 'Canapé');
    assert.equal(cleanVideoObjectName(undefined, 'coffeeTable'), 'Table basse');
  });

  it('numérote les objets identiques de haut en bas, puis de gauche à droite', () => {
    const out = nameVideoObjects([
      { kind: 'loungeSofa', label: 'Canapé gris', x: 60, y: 20, anchor: 'box' },
      { kind: 'loungeSofa', label: 'Canapé bleu', x: 10, y: 20, anchor: 'box' },
      { kind: 'loungeSofa', x: 30, y: 60, anchor: 'box' },
      { kind: 'coffeeTable', label: 'Table basse', x: 30, y: 40, anchor: 'box' },
    ]);
    assert.deepEqual(out.items.map((i) => i.label), ['Canapé 2', 'Canapé 1', 'Canapé 3', 'Table basse']);
  });

  it('liste les objets dont la catégorie est douteuse, avec l’autre possibilité', () => {
    const draft = parseRoomPlanVisionDraft({
      canvas: { widthM: 10, heightM: 10 },
      items: [
        { kind: 'loungeSofa', label: 'Canapé', x: 10, y: 10, w: 22, h: 9, certainty: 0.4, alternativeKind: 'armchair', doubt: 'une seule place visible' },
        { kind: 'coffeeTable', label: 'Table basse', x: 40, y: 40, w: 10, h: 10, certainty: 95, alternativeKind: 'coffeeTable' },
      ],
    }, { widthM: 10, heightM: 10 });
    assert.equal(draft.items[0].certainty, 0.4);
    assert.equal(draft.items[0].alternativeKind, 'chair');
    assert.equal(draft.items[0].doubt, 'une seule place visible');
    // 95 → 0,95 ; une « autre catégorie » identique n’est pas gardée.
    assert.equal(draft.items[1].certainty, 0.95);
    assert.equal(draft.items[1].alternativeKind, undefined);
    const out = nameVideoObjects(draft.items);
    assert.deepEqual(out.doubtful, ['Canapé (ou fauteuil ?)']);
  });

  it('la vérification peut corriger la catégorie et la certitude', () => {
    const draft = parseRoomPlanVisionDraft({
      canvas: { widthM: 10, heightM: 10 },
      items: [{ kind: 'table', label: 'Table', x: 40, y: 40, w: 10, h: 10, certainty: 0.5, alternativeKind: 'coffeeTable' }],
    }, { widthM: 10, heightM: 10 });
    const result = applyRoomPlanVideoReview(draft, [], {
      checks: [{ id: 'i0', verdict: 'fix', fix: { kind: 'coffeeTable', label: 'Table basse', certainty: 0.9 } }],
    }, []);
    const [item] = result.draft.items;
    assert.equal(item.kind, 'coffeeTable');
    assert.equal(item.certainty, 0.9);
    assert.equal(item.alternativeKind, undefined);
    assert.equal(item.label, 'Table basse');
  });
});

describe('fauteuils du coin salon', () => {
  const canvas = { widthM: 10, heightM: 10 };
  const seat = (x: number, y: number, w: number, h: number, label?: string): RoomPlanVisionItem => ({ kind: 'loungeSofa', x, y, w, h, anchor: 'box', ...(label ? { label } : {}) });
  const lowTable: RoomPlanVisionItem = { kind: 'coffeeTable', label: 'Table basse', x: 35, y: 40, w: 20, h: 9, anchor: 'box' };

  it('deux fauteuils côte à côte restent deux objets, rapprochés et tournés vers la table', () => {
    // Canapé 3 places sous la table, deux fauteuils de 0,9 m au-dessus, posés trop loin.
    const items = [seat(33, 58, 24, 9, 'Canapé'), seat(35, 20, 9, 9), seat(46, 20, 9, 9), lowTable];
    const lounge = arrangeVideoLounge(items, canvas);
    assert.equal(lounge.items.filter((i) => i.kind === 'loungeSofa').length, 3);
    // Fauteuils à 45 cm du bord haut de la table, collés l’un à l’autre (ils étaient à 20 cm).
    assert.equal(lounge.items[1].y + lounge.items[1].h!, 35.5);
    assert.equal(lounge.items[2].y + lounge.items[2].h!, 35.5);
    assert.equal(lounge.items[1].x, 36);
    assert.equal(lounge.items[1].x + lounge.items[1].w!, lounge.items[2].x);
    assert.equal(lounge.joined, 2);
    // Au-dessus de la table : face vers le bas (0°) ; le canapé en dessous regarde vers le haut (180°).
    assert.equal(lounge.items[1].rotation ?? 0, 0);
    assert.equal(lounge.items[0].rotation, 180);
    const named = nameVideoObjects(lounge.items, [], canvas);
    assert.deepEqual(named.items.map((i) => i.label), ['Canapé', 'Fauteuil 1', 'Fauteuil 2', 'Table basse']);
  });

  it('un canapé à gauche de la table regarde vers la droite', () => {
    const out = arrangeVideoLounge([seat(15, 36, 9, 22), lowTable], canvas);
    assert.equal(out.items[0].rotation, 90);
    assert.equal(out.items[0].x + out.items[0].w!, 30.5);
  });
});

describe('fauteuils attachés', () => {
  const canvas = { widthM: 10, heightM: 10 };
  const seat = (x: number, y: number, w: number, h: number, rotation?: number): RoomPlanVisionItem => ({ kind: 'loungeSofa', x, y, w, h, anchor: 'box', ...(rotation != null ? { rotation } : {}) });

  it('colle et aligne deux fauteuils voisins mal posés, avec la même orientation', () => {
    // Comme sur la capture : décalés en hauteur, 40 cm entre eux, tournés différemment.
    const out = arrangeVideoLounge([seat(30, 20, 9, 9, 0), seat(43, 23, 9, 9, 270)], canvas);
    const [a, b] = out.items;
    assert.equal(out.joined, 2);
    assert.equal(a.x + a.w!, b.x);
    assert.equal(a.y, b.y);
    assert.equal(a.rotation, b.rotation);
  });

  it('déplace la rangée entière vers la table et la tourne vers elle', () => {
    const table: RoomPlanVisionItem = { kind: 'coffeeTable', x: 30, y: 50, w: 20, h: 9, anchor: 'box' };
    // Le 2e fauteuil dépasse la table à droite : la rangée, elle, est bien au-dessus.
    const out = arrangeVideoLounge([seat(36, 20, 9, 9, 90), seat(47, 21, 9, 9, 270), table], canvas);
    const [a, b] = out.items;
    assert.equal(a.y + a.h!, 45.5);
    assert.equal(b.y + b.h!, 45.5);
    assert.equal(a.rotation, 0);
    assert.equal(b.rotation, 0);
  });

  it('ne colle pas deux fauteuils éloignés', () => {
    const out = arrangeVideoLounge([seat(10, 20, 9, 9), seat(60, 20, 9, 9)], canvas);
    assert.equal(out.joined, 0);
  });
});
