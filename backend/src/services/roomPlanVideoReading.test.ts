import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRoomPlanVideo, applyRoomPlanVideoReview, applyVideoOrientation, parseRoomPlanVisionDraft, roomPlanProviders } from './roomPlanAiService.ts';
import type { RoomPlanVisionDraft, RoomPlanVisionItem } from './roomPlanAiService.ts';
import { AVAILABLE_ROOM_PLAN_MODELS } from './aiStudioModels.ts';
import { ROOM_PLAN_VIDEO_SURVEY_SYSTEM, roomPlanVideoWallsSystem, sizedFrameUrl, type RoomPlanVideoCamera } from './roomPlanVideoSurvey.ts';
import {
  ROOM_PLAN_VIDEO_FURNITURE_SYSTEM,
  ROOM_PLAN_VIDEO_INVENTORY_SYSTEM,
  askInPixels,
  fractionsFromPixels,
  pixelLabels,
  planFromMetricReading,
  readVideoOrientations,
  roomPlanVideoCheckSystem,
  roomPlanVideoProfile,
  sideSeenInFrame,
  spotOfUnit,
} from './roomPlanVideoReading.ts';

const camera = (frame: number, facing: RoomPlanVideoCamera['facing']): RoomPlanVideoCamera => ({ frame, facing, turn: 0, readable: true });
const CAMERAS = [camera(0, 'top'), camera(1, 'right'), camera(2, 'bottom'), camera(3, 'left')];
const ROOM = { widthM: 4, heightM: 5 };

describe('roomPlanVideoProfile : une façon de lire par modèle', () => {
  it('petits modèles par étapes, grands modèles en trois lectures, les autres inchangés', () => {
    const logic = (id: string) => roomPlanVideoProfile(id).logic;
    assert.deepEqual(['gpt-5.6-luna', 'claude-haiku-5-5'].map(logic), ['steps', 'steps']);
    assert.deepEqual(['gpt-6.1-terra', 'gpt-6-astra', 'claude-sonnet-5-6', 'claude-opus-5-6'].map(logic), ['lean', 'lean', 'lean', 'lean']);
    assert.deepEqual(['gemini-3.1-pro-preview', 'gemini-2.5-flash', 'gpt-4o', ''].map(logic), ['standard', 'standard', 'standard', 'standard']);
  });

  it('les plus chers réfléchissent moins et ne font pas de lecture de plus pour les sens', () => {
    for (const id of ['gpt-6-astra', 'claude-opus-5-6']) {
      assert.equal(roomPlanVideoProfile(id).effort, 'medium');
      assert.ok(!roomPlanVideoProfile(id).orientationApart);
    }
    for (const id of ['gpt-6.1-terra', 'claude-sonnet-5-6', 'gpt-5.6-luna', 'claude-haiku-5-5']) {
      assert.equal(roomPlanVideoProfile(id).effort, 'high');
      assert.ok(roomPlanVideoProfile(id).orientationApart);
    }
  });

  it('aucune lecture ne dépasse 5 min, limite des appels de Node', () => {
    for (const { id } of AVAILABLE_ROOM_PLAN_MODELS) assert.ok((roomPlanVideoProfile(id).timeoutMs ?? 0) < 300_000);
  });
});

describe('sens vus dans les images', () => {
  it('traduit ce que montre l’image en côté du plan', () => {
    const table = CAMERAS.map((view) => ['away', 'right', 'camera', 'left'].map((points) => sideSeenInFrame(view, points)));
    assert.deepEqual(table, [
      ['top', 'right', 'bottom', 'left'],
      ['right', 'bottom', 'left', 'top'],
      ['bottom', 'left', 'top', 'right'],
      ['left', 'top', 'right', 'bottom'],
    ]);
    assert.equal(sideSeenInFrame({ ...CAMERAS[0], readable: false }, 'away'), undefined);
    assert.equal(sideSeenInFrame({ ...CAMERAS[0], facing: 'ceiling' }, 'away'), undefined);
  });

  it('écarte un objet dont les images se contredisent', () => {
    const seen = readVideoOrientations([
      { id: 'i0', views: [{ frame: 0, points: 'camera' }, { frame: 2, points: 'away' }] },
      { id: 'i1', views: [{ frame: 0, points: 'camera' }, { frame: 1, points: 'camera' }] },
      { id: 'c0', views: [{ frame: 0, points: 'camera' }] },
    ], CAMERAS);
    assert.deepEqual(seen, [{ index: 0, side: 'bottom', votes: 2 }]);
  });

  const draftOf = (item: Partial<RoomPlanVisionItem>): RoomPlanVisionDraft => ({
    view: 'perspective',
    canvas: ROOM,
    outline: { shape: 'rectangle', x: 0, y: 0, w: 100, h: 100 },
    appearance: { imageRole: 'photo' },
    items: [{ kind: 'chair', x: 40, y: 40, w: 25, h: 10, anchor: 'box', ...item } as RoomPlanVisionItem],
    walls: [],
    confidence: 0.8,
    warnings: [],
  } as RoomPlanVisionDraft);

  it('une image retourne un meuble, il en faut deux pour un quart de tour', () => {
    const flip = applyVideoOrientation(draftOf({ faces: 'top' }), [{ index: 0, side: 'bottom', votes: 1 }]);
    assert.equal(flip.draft.items[0].faces, 'bottom');
    assert.equal(flip.turned, 1);
    assert.equal(applyVideoOrientation(draftOf({ faces: 'top' }), [{ index: 0, side: 'right', votes: 1 }]).turned, 0);
    const [turned] = applyVideoOrientation(draftOf({ faces: 'top' }), [{ index: 0, side: 'right', votes: 2 }]).draft.items;
    // 1 × 0,5 m devient 0,5 × 1 m, autour du même centre (2,1 ; 2,25).
    assert.equal(turned.faces, 'right');
    assert.deepEqual([turned.x, turned.y, turned.w, turned.h], [46.3, 35, 12.5, 20]);
  });

  it('un meuble adossé au mur garde son sens', () => {
    const result = applyVideoOrientation(draftOf({ faces: 'bottom', y: 1 }), [{ index: 0, side: 'top', votes: 3 }]);
    assert.equal(result.draft.items[0].faces, 'bottom');
    assert.equal(result.turned, 0);
  });
});

describe('des mètres au plan', () => {
  it('place un meuble par son centre et le colle au mur que touche son dos', () => {
    const spot = spotOfUnit({ x: 0.6, y: 2.5, against: 'left', faces: 'top' }, { kind: 'loungeSofa', widthM: 2.2, depthM: 0.9 }, ROOM, CAMERAS)!;
    assert.equal(spot.faces, 'right');
    assert.deepEqual([spot.x, spot.w, spot.h].map((v) => Math.round(v * 100) / 100), [0, 0.9, 2.2]);
    assert.equal(Math.round(spot.y * 100) / 100, 1.4);
  });

  it('l’avant vu dans l’image corrige un demi-tour, pas un quart de tour', () => {
    const at = (unit: Record<string, unknown>) => spotOfUnit({ x: 2, y: 2.5, against: 'none', frame: 0, ...unit }, { kind: 'chair', widthM: 0.5, depthM: 0.5 }, ROOM, CAMERAS)!.faces;
    assert.equal(at({ faces: 'top', points: 'camera' }), 'bottom');
    assert.equal(at({ faces: 'right', points: 'camera' }), 'right');
    assert.equal(at({ points: 'left' }), 'left');
  });

  it('une table rectangulaire suit son grand côté, sans avant', () => {
    const spot = spotOfUnit({ x: 2, y: 2.5, long: 'y', faces: 'top' }, { kind: 'coffeeTable', widthM: 1.2, depthM: 0.6 }, ROOM, CAMERAS)!;
    assert.deepEqual([spot.w, spot.h, spot.faces], [0.6, 1.2, undefined]);
  });

  it('n’invente rien : pas plus d’unités que comptées, et dit ce qui n’est pas placé', () => {
    const listing = { inventory: [{ id: 't0', name: 'Chaise', kind: 'chair', count: 2 }, { id: 't1', name: 'Lampe', kind: 'flower', count: 1 }] };
    const placed = [{ id: 't0', units: [{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 3, y: 1 }] }];
    const plan = planFromMetricReading(listing, { placed }, ROOM, CAMERAS)!;
    assert.equal((plan.items as unknown[]).length, 2);
    assert.match(String((plan.warnings as string[])[0]), /Lampe \(1 sur 1\)/);
    assert.equal(planFromMetricReading(listing, { placed: [] }, ROOM, CAMERAS), null, 'rien de placé : la lecture d’origine reprend');
    assert.equal(planFromMetricReading({}, {}, ROOM, CAMERAS), null);
  });
});

describe('repères en pixels pour Claude', () => {
  it('chaque consigne envoyée à Claude parle de pixels, plus de fractions', () => {
    const prompts = [
      ROOM_PLAN_VIDEO_SURVEY_SYSTEM,
      roomPlanVideoWallsSystem(false),
      ROOM_PLAN_VIDEO_INVENTORY_SYSTEM,
      ROOM_PLAN_VIDEO_FURNITURE_SYSTEM,
      roomPlanVideoCheckSystem({ withOrientation: true, tiered: true }),
    ];
    for (const prompt of prompts) {
      const text = askInPixels(prompt);
      assert.notEqual(text, prompt);
      assert.match(text, /pixels/);
      // « the fraction f of the image height » mesure une distance : elle reste.
      assert.doesNotMatch(text.replace('the fraction f of the image height', ''), /fraction/);
      assert.doesNotMatch(text, /"box": \{ "x": 0-1/);
    }
  });

  it('remet cadres, contours et coins en fractions, selon la taille de chaque image', () => {
    const sizes = [{ width: 1000, height: 500 }, { width: 500, height: 1000 }, null];
    assert.deepEqual(pixelLabels(sizes), ['Image 0 (1000 × 500 px)', 'Image 1 (500 × 1000 px)', 'Image 2']);
    const out = fractionsFromPixels({
      customObjects: [
        { frame: 1, box: { x: 50, y: 100, w: 250, h: 500 }, outline: [[50, 100], [300, 100], [300, 600]] },
        { frame: 0, box: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 } },
        { frame: 2, box: { x: 50, y: 100, w: 250, h: 500 } },
      ],
      walls: [{ art: [{ frame: 0, corners: [[100, 50], [900, 50], [900, 450], [100, 450]] }] }],
      outline: { shape: 'rectangle', x: 0, y: 0, w: 100, h: 100 },
    }, sizes) as Record<string, unknown>;
    assert.deepEqual(out.customObjects, [
      { frame: 1, box: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 }, outline: [[0.1, 0.1], [0.6, 0.1], [0.6, 0.6]] },
      { frame: 0, box: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 } },
      { frame: 2, box: undefined },
    ]);
    assert.deepEqual(out.walls, [{ art: [{ frame: 0, corners: [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]] }] }]);
    assert.deepEqual(out.outline, { shape: 'rectangle', x: 0, y: 0, w: 100, h: 100 });
  });

  it('demande à Cloudinary la taille d’image voulue, et rien aux autres adresses', () => {
    assert.equal(
      sizedFrameUrl('https://res.cloudinary.com/demo/image/upload/v1/f.jpg', 1440),
      'https://res.cloudinary.com/demo/image/upload/c_limit,w_1440,h_1440,q_auto:best/v1/f.jpg',
    );
    assert.equal(sizedFrameUrl('https://exemple.cd/f.jpg', 1440), 'https://exemple.cd/f.jpg');
  });
});

describe('analyzeRoomPlanVideo : la lecture suit le modèle actif', () => {
  const originalFetch = globalThis.fetch;
  const names = ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_AI_API_KEY', 'NANO_BANANA_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'OPENAI_MODEL', 'ANTHROPIC_MODEL'];
  const saved = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  afterEach(() => {
    globalThis.fetch = originalFetch;
    for (const name of names) {
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
    }
  });

  const frames = Array.from({ length: 4 }, (_, i) => `https://res.cloudinary.com/demo/image/upload/v1/frames/f${i}.jpg`);
  /** En-tête JPEG de 1440 × 810 px, suivi de vide. */
  const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 810 >> 8, 810 & 255, 1440 >> 8, 1440 & 255, 3]), Buffer.alloc(300)]);

  const SIZE = {
    cameras: ['top', 'right', 'bottom', 'left'].map((facing, frame) => ({ frame, turn: 0, readable: true, facing, x: 50, y: 50, shows: 'mur blanc' })),
    sides: { top: 'fenêtre', bottom: 'entrée' },
    rulers: [{ what: 'porte de 0,9 m', axis: 'width', meters: 4, frames: [2] }, { what: 'canapé de 2,2 m', axis: 'length', meters: 5, frames: [3] }],
    canvas: ROOM,
    ceilingM: 2.8,
    sizeSource: 'measured',
    sizeConfidence: 0.8,
    use: 'living',
    tiered: false,
  };
  const WALLS = {
    walls: [[0, 0, 100, 0], [100, 0, 100, 100], [100, 100, 0, 100], [0, 100, 0, 0]].map(([a, b, c, d], i) => ({
      start: { x: a, y: b }, end: { x: c, y: d }, type: 'wall', openings: i === 2 ? [{ kind: 'door', t: 0.5, widthM: 0.9, heightM: 2.1 }] : [],
    })),
    items: [],
    appearance: { floorType: 'carrelage', wallColor: '#f5f3ee' },
    confidence: 0.8,
  };
  const LISTING = (px: boolean) => ({
    inventory: [
      { id: 't0', name: 'Canapé 3 places', kind: 'loungeSofa', count: 1, frames: [3], widthM: 2.2, depthM: 0.9, color: '#2f4f8f' },
      { id: 't1', name: 'Fauteuil', kind: 'loungeSofa', count: 1, frames: [1, 2], widthM: 0.9, depthM: 0.85 },
      { id: 't2', name: 'Table basse', kind: 'coffeeTable', count: 1, frames: [3], widthM: 1, depthM: 0.6 },
    ],
    customObjects: [{
      id: 'c0', name: 'Narguilé', frame: 3, shape: 'box', widthM: 0.4, depthM: 0.4, heightM: 0.9,
      box: px ? { x: 288, y: 81, w: 432, h: 405 } : { x: 0.2, y: 0.1, w: 0.3, h: 0.5 },
    }],
  });
  const PLACING = {
    placed: [
      { id: 't0', units: [{ frame: 3, points: 'camera', against: 'left', faces: 'right', x: 0.5, y: 2.5 }] },
      // Placé à l’envers : il regarde le mur de droite au lieu de la table.
      { id: 't1', units: [{ frame: 0, points: 'right', against: 'none', faces: 'right', x: 2.6, y: 2.5 }] },
      { id: 't2', units: [{ frame: 3, against: 'none', long: 'y', x: 1.6, y: 2.5 }] },
      { id: 'c0', units: [{ frame: 3, against: 'none', x: 3.6, y: 0.4 }] },
    ],
  };
  const ORIENTATIONS = [{ id: 'i1', views: [{ frame: 1, points: 'camera' }, { frame: 0, points: 'left' }] }];

  interface Call { api: 'openai' | 'anthropic' | 'google'; step: string; model: string; effort?: string; system: string; user: string; labels: string[]; body: Record<string, unknown> }

  function stepOf(text: string): string {
    if (/two things only/.test(text)) return 'mesures';
    if (/already measured \(see ROOM/.test(text)) return 'murs';
    if (/building surveyor/.test(text)) return 'salle';
    if (/^You list the furniture|\nYou list the furniture/.test(text)) return 'inventaire';
    if (/You place furniture on the top plan/.test(text)) return 'placement';
    if (/You draw the furniture of ONE venue/.test(text)) return 'mobilier';
    if (/which way the furniture/.test(text)) return 'sens';
    if (/You check a furniture plan/.test(text)) return 'relecture';
    if (/venue’s surveyor|venue surveyor/.test(text)) return 'mobilier d’origine';
    return 'autre';
  }

  function mock(keys: string[], options: { down?: Array<Call['api']>; broken?: string[] } = {}) {
    for (const name of names) delete process.env[name];
    for (const key of keys) process.env[key] = 'cle-de-test';
    const calls: Call[] = [];
    const images: string[] = [];
    const answerOf = (step: string, px: boolean): unknown => {
      if (options.broken?.includes(step)) return { note: 'réponse vide' };
      const listing = LISTING(px);
      const check = { checks: [], missing: [], customObjects: [], room: {} };
      if (step === 'mesures') return SIZE;
      if (step === 'murs') return WALLS;
      if (step === 'salle') return { ...WALLS, ...SIZE };
      if (step === 'inventaire') return listing;
      if (step === 'placement') return PLACING;
      if (step === 'mobilier') return { ...listing, ...PLACING };
      if (step === 'sens') return { orientations: ORIENTATIONS };
      if (step === 'relecture') return { ...check, orientations: ORIENTATIONS };
      if (step === 'mobilier d’origine') {
        return { canvas: ROOM, inventory: [{ name: 'Canapé', kind: 'loungeSofa', count: 1, frames: [0] }], items: [{ kind: 'loungeSofa', label: 'Canapé', x: 0, y: 28, w: 22.5, h: 44, faces: 'right' }] };
      }
      return check;
    };
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const href = String(url instanceof Request ? url.url : url);
      if (href.includes('/image/upload/')) {
        images.push(href);
        return new Response(JPEG, { status: 200, headers: { 'content-type': 'image/jpeg' } });
      }
      const body = JSON.parse(String(init?.body)) as Record<string, any>;
      const api = href.includes('anthropic.com') ? 'anthropic' : href.includes('openai.com') ? 'openai' : 'google';
      const parts: Array<Record<string, any>> = api === 'google' ? body.contents[0].parts : api === 'openai' ? body.messages[1].content : body.messages[0].content;
      const texts = parts.filter((part) => typeof part.text === 'string').map((part) => String(part.text));
      const system = api === 'google' ? body.systemInstruction.parts[0].text : api === 'openai' ? body.messages[0].content : body.system;
      const labels = texts.filter((text) => /^Image \d/.test(text));
      const user = texts.filter((text) => !/^Image \d/.test(text)).join('\n');
      const step = stepOf(`${system}\n${user}`);
      calls.push({ api, step, model: body.model ?? href, effort: body.reasoning_effort ?? body.output_config?.effort, system, user, labels, body });
      if (options.down?.includes(api)) return new Response(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'clé refusée' } }), { status: 401, headers: { 'content-type': 'application/json' } });
      const text = JSON.stringify(answerOf(step, api === 'anthropic'));
      if (api === 'openai') return new Response(JSON.stringify({ choices: [{ message: { content: text } }] }), { status: 200 });
      if (api === 'google') return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 });
      const events = [
        { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } },
        { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } },
        { type: 'content_block_stop', index: 0 },
        { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 20 } },
        { type: 'message_stop' },
      ];
      return new Response(events.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join(''), { status: 200, headers: { 'content-type': 'text/event-stream' } });
    }) as typeof fetch;
    return { calls, images };
  }

  const read = (model: string, extra: Partial<Parameters<typeof analyzeRoomPlanVideo>[0]> = {}) => analyzeRoomPlanVideo({ frameUrls: frames, durationS: 12, widthM: 20, heightM: 16, model, ...extra });

  const meters = (draft: RoomPlanVisionDraft, name: RegExp) => {
    const item = draft.items.find((entry) => name.test(entry.label ?? ''))!;
    assert.ok(item, `${name} absent : ${draft.items.map((entry) => entry.label).join(', ')}`);
    const round = (value: number) => Math.round(value * 10) / 10;
    return {
      x: round((item.x / 100) * draft.canvas.widthM), y: round((item.y / 100) * draft.canvas.heightM),
      w: round((item.w! / 100) * draft.canvas.widthM), h: round((item.h! / 100) * draft.canvas.heightM),
      rotation: item.rotation,
    };
  };

  function assertPlan(draft: RoomPlanVisionDraft) {
    assert.deepEqual(draft.canvas, ROOM);
    assert.equal(draft.walls.length, 4);
    assert.equal(draft.walls.reduce((n, wall) => n + (wall.openings?.length ?? 0), 0), 1);
    const sofa = meters(draft, /^Canapé/);
    assert.deepEqual([sofa.w, sofa.h, sofa.rotation], [0.9, 2.2, 90], 'canapé adossé à gauche, tourné vers la droite');
    assert.ok(sofa.x <= 0.2);
    // Deux images montrent le fauteuil tourné vers la gauche : le demi-tour est corrigé.
    assert.equal(meters(draft, /^Fauteuil/).rotation, 270);
    const table = meters(draft, /^Table basse/);
    assert.deepEqual([table.w, table.h], [0.6, 1]);
    assert.deepEqual(draft.customObjects?.[0].box, { x: 0.2, y: 0.1, w: 0.3, h: 0.5 });
    assert.equal(draft.customObjects?.[0].frameUrl, frames[3]);
    assert.ok(draft.warnings.some((w) => /Sens vérifié : 1 meuble tourné/.test(w)), draft.warnings.join(' | '));
  }

  const steps = (calls: Call[]) => calls.map((call) => call.step);

  it('Luna : une tâche par lecture, réflexion élevée, sens vérifiés à part', async () => {
    const { calls, images } = mock(['OPENAI_API_KEY']);
    const draft = await read('gpt-5.6-luna');
    assertPlan(draft);
    assert.ok(!draft.warnings.some((w) => /pris le relais/.test(w)));
    assert.deepEqual(steps(calls).slice(0, 4), ['mesures', 'murs', 'inventaire', 'placement']);
    assert.deepEqual(steps(calls).slice(4).sort(), ['relecture', 'sens']);
    assert.ok(calls.every((call) => call.api === 'openai' && call.model === 'gpt-5.6-luna' && call.effort === 'high'));
    assert.ok(images.every((url) => url.includes('/c_limit,w_1440,h_1440,')));
    const placing = calls[3].user;
    assert.match(placing, /t0 ×1 "Canapé 3 places" \(loungeSofa\), 2.2 m wide × 0.9 m deep, #2f4f8f, images 3/);
    assert.match(placing, /c0 ×1 "Narguilé"/);
    assert.match(placing, /Positions are in meters/);
    // La lecture des sens ne reçoit pas le sens du brouillon : elle dit ce qu’elle voit.
    const senses = calls.find((call) => call.step === 'sens')!.user;
    assert.match(senses, /i1 loungeSofa "Fauteuil/);
    assert.doesNotMatch(senses, /faces (top|right|bottom|left)/);
    assert.doesNotMatch(senses, /coffeeTable/);
  });

  it('Terra : trois lectures et les sens à part ; Astra : trois lectures, sens dans la relecture', async () => {
    const terra = mock(['OPENAI_API_KEY']);
    assertPlan(await read('gpt-6.1-terra'));
    assert.deepEqual(steps(terra.calls).slice(0, 2), ['salle', 'mobilier']);
    assert.deepEqual(steps(terra.calls).slice(2).sort(), ['relecture', 'sens']);
    assert.ok(terra.calls.every((call) => call.model === 'gpt-6.1-terra' && call.effort === 'high'));

    const astra = mock(['OPENAI_API_KEY']);
    assertPlan(await read('gpt-6-astra'));
    assert.deepEqual(steps(astra.calls), ['salle', 'mobilier', 'relecture']);
    assert.ok(astra.calls.every((call) => call.model === 'gpt-6-astra' && call.effort === 'medium'));
    assert.match(astra.calls[2].system, /ORIENTATION/);
    assert.ok(astra.images.every((url) => url.includes('/c_limit,w_1280,h_1280,')));
  });

  it('Claude : images d’abord, repères en pixels, images gardées d’une lecture à l’autre', async () => {
    const opus = mock(['ANTHROPIC_API_KEY']);
    assertPlan(await read('claude-opus-5-6'));
    assert.deepEqual(steps(opus.calls), ['salle', 'mobilier', 'relecture']);
    for (const call of opus.calls) {
      assert.equal(call.model, 'claude-opus-5-6');
      assert.equal(call.effort, 'medium');
      assert.equal(call.body.fallbacks, 'default');
      assert.deepEqual(call.labels, frames.map((_, i) => `Image ${i} (1440 × 810 px)`));
      const content = (call.body.messages as Array<{ content: Array<Record<string, unknown>> }>)[0].content;
      assert.equal(content.at(-1)!.type, 'text');
      assert.deepEqual(content.at(-2)!.cache_control, { type: 'ephemeral' });
      assert.equal(content.filter((block) => block.cache_control).length, 1);
      // Même début d’un appel à l’autre : sans quoi les images seraient payées à chaque lecture.
      assert.equal(JSON.stringify([call.system, content.slice(0, -1)]), JSON.stringify([opus.calls[0].system, (opus.calls[0].body.messages as typeof content[] as any)[0].content.slice(0, -1)]));
      assert.ok(!('temperature' in call.body));
    }
    assert.match(opus.calls[2].user, /Image 3 box x=288 y=81 w=432 h=405 px/);

    const sonnet = mock(['ANTHROPIC_API_KEY']);
    assertPlan(await read('claude-sonnet-5-6'));
    assert.deepEqual(steps(sonnet.calls).slice(0, 2), ['salle', 'mobilier']);
    assert.equal(sonnet.calls.length, 4);

    const haiku = mock(['ANTHROPIC_API_KEY']);
    assertPlan(await read('claude-haiku-5-5'));
    assert.deepEqual(steps(haiku.calls).slice(0, 4), ['mesures', 'murs', 'inventaire', 'placement']);
    assert.ok(haiku.calls.every((call) => call.effort === 'high' && !('fallbacks' in call.body)));
  });

  it('sans clé Anthropic, le modèle OpenAI par défaut lit à la place, avec sa propre logique', async () => {
    const { calls } = mock(['OPENAI_API_KEY']);
    process.env.OPENAI_MODEL = 'gpt-5.6-luna';
    const draft = await read('claude-opus-5-6');
    assertPlan(draft);
    assert.ok(draft.warnings.includes('Claude Opus 5.6 n’a pas répondu : OpenAI a pris le relais.'), draft.warnings.join(' | '));
    assert.ok(calls.every((call) => call.api === 'openai' && call.model === 'gpt-5.6-luna'));
    assert.equal(calls[0].step, 'mesures');
  });

  it('une clé refusée n’est essayée qu’une fois, puis l’IA suivante prend le relais', async () => {
    const { calls } = mock(['ANTHROPIC_API_KEY', 'OPENAI_API_KEY'], { down: ['anthropic'] });
    assertPlan(await read('claude-opus-5-6'));
    assert.equal(calls.filter((call) => call.api === 'anthropic').length, 1);
    assert.equal(calls.filter((call) => call.api === 'openai').length, 3);
  });

  it('une étape illisible ne fait pas échouer l’import', async () => {
    const walls = mock(['OPENAI_API_KEY'], { broken: ['murs'] });
    assertPlan(await read('gpt-5.6-luna'));
    assert.deepEqual(steps(walls.calls).slice(0, 4), ['mesures', 'murs', 'salle', 'inventaire']);

    const furniture = mock(['OPENAI_API_KEY'], { broken: ['mobilier'] });
    const draft = await read('gpt-6-astra');
    assert.deepEqual(steps(furniture.calls), ['salle', 'mobilier', 'mobilier d’origine', 'relecture']);
    assert.equal(meters(draft, /^Canapé/).h, 2.2);
  });

  it('salle vide : le relevé et sa vérification, sans lecture du mobilier', async () => {
    const { calls } = mock(['OPENAI_API_KEY']);
    const draft = await read('gpt-5.6-luna', { scope: 'architecture' });
    assert.deepEqual(steps(calls).slice(0, 2), ['mesures', 'murs']);
    assert.equal(calls.length, 3);
    assert.equal(draft.items.length, 0);
    assert.deepEqual(draft.canvas, ROOM);
  });

  it('Gemini garde son parcours d’origine', async () => {
    const { calls } = mock(['GEMINI_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY']);
    await read('gemini-3.1-pro-preview');
    assert.ok(calls.every((call) => call.api === 'google'));
    assert.deepEqual(steps(calls), ['salle', 'mobilier d’origine', 'autre']);
  });

  it('choisit les IA disponibles, celle du modèle actif d’abord', () => {
    mock(['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY']);
    assert.deepEqual(roomPlanProviders('claude-sonnet-5-6'), ['anthropic', 'openai', 'google']);
    assert.deepEqual(roomPlanProviders('gpt-6.1-terra'), ['openai', 'google']);
    assert.deepEqual(roomPlanProviders('gemini-3-flash'), ['google']);
    mock(['ANTHROPIC_API_KEY']);
    assert.deepEqual(roomPlanProviders('gemini-3-flash'), ['anthropic']);
    mock([]);
    assert.deepEqual(roomPlanProviders('gpt-6-astra'), []);
  });
});

describe('ce qui a été vu des chaises, des comptoirs et des plantes', () => {
  const read = () => parseRoomPlanVisionDraft(planFromMetricReading({
    inventory: [
      { id: 't0', name: 'Table', kind: 'table', count: 1, widthM: 0.8, depthM: 0.8, seats: 2, color: '#d3202b', chairStyle: 'woven', chairColor: '#6b2f35', heightM: 0.75 },
      { id: 't1', name: 'Tabouret de bar', kind: 'chair', count: 1, widthM: 0.45, depthM: 0.45, color: '#3f4247', chairStyle: 'barStool' },
      { id: 't2', name: 'Comptoir carrelé', kind: 'bar', count: 1, widthM: 2, depthM: 0.6, barFront: 'tiles', barTop: 'or massif', barBack: false, heightM: 1 },
      { id: 't3', name: 'Sapin de Noël', kind: 'landscape', count: 1, widthM: 1.1, depthM: 1.1, heightM: 2.3 },
    ],
  }, {
    placed: [
      { id: 't0', units: [{ x: 1, y: 1.5 }] },
      { id: 't1', units: [{ x: 3, y: 1, faces: 'top' }] },
      { id: 't2', units: [{ x: 2, y: 4.6, faces: 'top' }] },
      { id: 't3', units: [{ x: 3.4, y: 4.2 }] },
    ],
  }, ROOM, CAMERAS), ROOM);

  it('arrive jusqu’au plan, et une matière inconnue est ignorée', () => {
    const [table, stool, bar, tree] = read().items;
    assert.deepEqual([table.color, table.chairStyle, table.chairColor, table.heightM], ['#d3202b', 'woven', '#6b2f35', undefined]);
    assert.deepEqual([stool.kind, stool.chairStyle], ['chair', 'barStool']);
    assert.deepEqual([bar.barFront, bar.barTop, bar.barBack, bar.heightM], ['tiles', undefined, false, 1]);
    assert.equal(tree.heightM, 2.3);
  });

  it('se corrige à la relecture', () => {
    const { draft } = applyRoomPlanVideoReview(read(), [], {
      checks: [
        { id: 'i0', verdict: 'fix', fix: { chairStyle: 'slatted', chairColor: '#8d9088' } },
        { id: 'i2', verdict: 'fix', fix: { barBack: true } },
      ],
    }, []);
    assert.deepEqual([draft.items[0].chairStyle, draft.items[0].chairColor, draft.items[0].color], ['slatted', '#8d9088', '#d3202b']);
    assert.equal(draft.items[2].barBack, true);
  });

  it('est demandé à tous les modèles', () => {
    for (const system of [ROOM_PLAN_VIDEO_INVENTORY_SYSTEM, ROOM_PLAN_VIDEO_FURNITURE_SYSTEM]) {
      for (const field of ['"chairColor"', '"woven"', '"barStool"', '"barBack"', '"heightM"']) assert.ok(system.includes(field), field);
    }
  });
});
