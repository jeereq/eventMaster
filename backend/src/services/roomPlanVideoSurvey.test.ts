import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyVideoRoomCheck,
  emptyDraftFromSurvey,
  mergeFurnitureIntoSurvey,
  parseVideoCameras,
  readKnownRoomSize,
  readRoomPlanVideoSurvey,
  resizeVideoRoom,
  roomPlanVideoRoomText,
  roomPlanVideoSizeNote,
  roomPlanVideoSurveyText,
  turnedFrameUrl,
  type RoomPlanKnownSize,
} from './roomPlanVideoSurvey.ts';
import {
  analyzeRoomPlanVideo,
  parseRoomPlanVisionDraft,
  parseWallOpenings,
  type RoomPlanVisionItem,
} from './roomPlanAiService.ts';

const seat = (over: Partial<RoomPlanVisionItem>): RoomPlanVisionItem => ({ kind: 'loungeSofa', x: 0, y: 0, w: 10, h: 10, anchor: 'box', ...over });

/** Relevé tel que l’IA le renvoie : salle dessinée à 5–95 %, comme l’ancienne convention des plans. */
const ANSWER = {
  cameras: [
    { frame: 0, turn: 0, facing: 'top', x: 50, y: 90, readable: true, shows: 'bar et écrans' },
    { frame: 1, turn: 90, facing: 'right', readable: true, shows: 'baie vitrée' },
    { frame: 2, turn: 0, readable: false },
    { frame: 9, turn: 0, readable: true },
  ],
  sides: { top: 'bar et écrans', right: 'baie vitrée' },
  rulers: [
    { what: '15 carreaux de 60 cm le long du bar', axis: 'width', meters: 9, frames: [0] },
    { what: '9 travées de plafond de 1,8 m', axis: 'length', meters: 16.2, frames: [0, 1] },
  ],
  canvas: { widthM: 9, heightM: 16 },
  ceilingM: 3.2,
  sizeSource: 'measured',
  sizeConfidence: 0.7,
  light: 'evening',
  walls: [
    { start: { x: 5, y: 5 }, end: { x: 95, y: 5 }, texture: 'brick', openings: [{ kind: 'door', t: 0.2, widthM: 0.9 }, { kind: 'window', t: 0.7 }] },
    { start: { x: 95, y: 5 }, end: { x: 95, y: 95 }, type: 'glass' },
    { start: { x: 95, y: 95 }, end: { x: 5, y: 95 }, type: 'railing', heightM: 1.1 },
    { start: { x: 5, y: 95 }, end: { x: 5, y: 5 } },
  ],
  items: [
    { kind: 'column', x: 50, y: 50, w: 4, h: 2.25, frames: [0, 1] },
    { kind: 'loungeSofa', x: 10, y: 10, w: 20, h: 5 },
  ],
  appearance: { floorType: 'carrelage', floorColor: '#c9c4bb', wallColor: '#3a2f2a' },
  confidence: 0.7,
  warnings: ['Le côté de l’entrée n’a pas été filmé.'],
};

function surveyOf(raw: Record<string, unknown> = ANSWER, known?: RoomPlanKnownSize) {
  const parsed = parseRoomPlanVisionDraft({ ...raw, view: 'perspective' }, { widthM: 20, heightM: 16 });
  return readRoomPlanVideoSurvey(raw, { ...parsed, warnings: [] }, { frames: 3, known });
}

describe('relevé de la salle filmée', () => {
  it('la salle mesurée remplit la toile, de mur à mur', () => {
    const survey = surveyOf();
    assert.equal(survey.room.widthM, 9);
    assert.equal(survey.room.lengthM, 16);
    assert.equal(survey.room.ceilingM, 3.2);
    assert.equal(survey.room.sizeSource, 'measured');
    assert.equal(survey.room.light, 'evening');
    // L’axe du mur est à 10 cm du bord : la salle fait vraiment 9 m, plus 90 % de 9 m.
    assert.deepEqual(survey.walls[0].start, { x: 1.1, y: 0.6 });
    assert.deepEqual(survey.walls[0].end, { x: 98.9, y: 0.6 });
    assert.ok(survey.outline.w > 97);
    // La colonne est au milieu de la salle et y reste ; le canapé n’a rien à faire dans le relevé.
    assert.deepEqual(survey.structure.map((i) => i.kind), ['column']);
    assert.ok(Math.abs(survey.structure[0].x - 50) < 0.6);
    assert.deepEqual(survey.structure[0].frames, [0, 1]);
  });

  it('garde la nature de chaque côté : vitré, garde-corps, matière', () => {
    const { walls } = surveyOf();
    assert.deepEqual(walls.map((w) => w.type ?? 'wall'), ['wall', 'glass', 'railing', 'wall']);
    assert.equal(walls[0].texture, 'brick');
    assert.equal(walls[2].heightM, 1.1);
    assert.equal(walls[0].openings?.length, 2);
  });

  it('une taille donnée par la personne l’emporte', () => {
    const { room, walls } = surveyOf(ANSWER, { widthM: 12, lengthM: 20, ceilingM: 4 });
    assert.deepEqual([room.widthM, room.lengthM, room.ceilingM, room.sizeSource, room.sizeConfidence], [12, 20, 4, 'user', 1]);
    assert.equal(walls[0].start.x, 0.8);
  });

  it('sans taille lue, prend la médiane des repères ; un seul repère reste une estimation', () => {
    const rulers = [...ANSWER.rulers, { what: 'baie de 7 vitres', axis: 'length', meters: 14, frames: [1] }];
    const { room } = surveyOf({ ...ANSWER, canvas: undefined, rulers });
    assert.equal(room.widthM, 9);
    assert.equal(room.lengthM, 15.1);
    assert.equal(surveyOf({ ...ANSWER, rulers: [ANSWER.rulers[0]] }).room.sizeSource, 'estimated');
  });

  it('lit le sens et le côté regardé de chaque image, sans numéro inventé', () => {
    const cameras = parseVideoCameras(ANSWER.cameras, 3);
    assert.deepEqual(cameras.map((c) => c.frame), [0, 1, 2]);
    assert.equal(cameras[1].turn, 90);
    assert.equal(cameras[2].readable, false);
    assert.equal(parseVideoCameras([{ frame: 0, turn: -90 }])[0].turn, 270);
  });

  it('redresse une image Cloudinary, et elle seule', () => {
    const url = 'https://res.cloudinary.com/demo/image/upload/v1/f.jpg';
    assert.equal(turnedFrameUrl(url, 90), 'https://res.cloudinary.com/demo/image/upload/a_90/v1/f.jpg');
    assert.equal(turnedFrameUrl(url, 0), url);
    assert.equal(turnedFrameUrl('https://autre.test/image/upload/f.jpg', 90), 'https://autre.test/image/upload/f.jpg');
  });

  it('ne transmet pas la taille du plan en cours, seulement celle donnée par la personne', () => {
    const unknown = roomPlanVideoSurveyText({ durationS: 20, frames: 8, rawBrief: '' });
    assert.match(unknown, /UNKNOWN: measure it/);
    const known = roomPlanVideoSurveyText({ durationS: 20, frames: 8, rawBrief: '', known: { widthM: 12, lengthM: 20 } });
    assert.match(known, /widthM=12, heightM=20/);
    assert.match(known, /short sides run along x/);
  });

  it('décrit la salle aux lectures suivantes : taille, côtés, murs numérotés, images', () => {
    const survey = surveyOf();
    const text = roomPlanVideoRoomText(emptyDraftFromSurvey(survey), survey.cameras);
    assert.match(text, /ROOM: 9 m wide \(x\) × 16 m long \(y\), ceiling 3\.2 m/);
    assert.match(text, /top \(y=0\): bar et écrans/);
    assert.match(text, /w0 solid wall .*w0\.o0 door at t=0\.2, 0\.9 m wide; w0\.o1 window/);
    assert.match(text, /w1 glass wall/);
    assert.match(text, /Image 1: looks towards right — baie vitrée/);
    assert.match(text, /Image 2: unreadable/);
  });
});

describe('mobilier posé dans la salle relevée', () => {
  it('garde les mètres et le contact avec les murs quand la taille change', () => {
    const items = [seat({ x: 0, y: 0, w: 10, h: 10 }), seat({ x: 90, y: 45, w: 10, h: 10 })];
    // Une banquette de 2 m occupe 10 % d’une salle de 20 m, et 20 % d’une salle de 10 m.
    const [left, right] = resizeVideoRoom(items, [], { widthM: 20, heightM: 16 }, { widthM: 10, heightM: 16 }).items;
    assert.deepEqual([left.x, left.w, left.h], [0, 20, 10]);
    assert.deepEqual([right.x, right.w], [80, 20]);
    assert.equal(right.y, 45);
  });

  it('un coin salon garde ses écarts : ce sont les passages qui s’élargissent', () => {
    // Salle de 10 × 10 m, 1 % = 10 cm : canapé contre le mur de gauche, table basse à 40 cm, canapé à droite.
    const items = [seat({ x: 0, y: 40, w: 9, h: 22 }), seat({ kind: 'coffeeTable', x: 13, y: 45, w: 7, h: 12 }), seat({ x: 91, y: 40, w: 9, h: 22 })];
    const next = resizeVideoRoom(items, [], { widthM: 10, heightM: 10 }, { widthM: 14, heightM: 10 }).items;
    const m = (value: number) => Math.round((value / 100) * 14 * 10) / 10;
    assert.equal(next[0].x, 0);
    assert.equal(m(next[1].x) - m(next[0].x + next[0].w!), 0.4);
    assert.ok(Math.abs(m(next[2].x + next[2].w!) - 14) < 0.05);
  });

  it('la taille, les murs et les colonnes viennent du relevé, pas de la lecture du mobilier', () => {
    const survey = surveyOf();
    const furniture = parseRoomPlanVisionDraft({
      view: 'perspective',
      canvas: { widthM: 20, heightM: 16 },
      appearance: { floorType: 'parquet', tableSurface: 'wood' },
      items: [{ kind: 'loungeSofa', x: 0, y: 40, w: 4.5, h: 13.75 }, { kind: 'door', x: 50, y: 0, w: 5, h: 2 }, { kind: 'column', x: 20, y: 20, w: 2, h: 2 }],
      walls: [],
    }, { widthM: 20, heightM: 16 });
    const { draft } = mergeFurnitureIntoSurvey(survey, furniture);
    assert.deepEqual(draft.canvas, { widthM: 9, heightM: 16 });
    assert.deepEqual(draft.items.map((i) => i.kind), ['column', 'loungeSofa']);
    // 0,9 m de profondeur lus sur 20 m : toujours 0,9 m dans la salle de 9 m.
    assert.equal(draft.items[1].w, 10);
    assert.equal(draft.items[1].x, 0);
    assert.equal(draft.walls.length, 4);
    assert.equal(draft.appearance.floorType, 'carrelage');
    assert.equal(draft.appearance.tableSurface, 'wood');
  });
});

describe('relecture de la salle', () => {
  const base = () => {
    const draft = emptyDraftFromSurvey(surveyOf());
    return { ...draft, items: [...draft.items, seat({ x: 0, y: 40, w: 10, h: 13 })] };
  };

  it('recoupe les deux mesures et garde les meubles à leur taille', () => {
    const { draft, notes } = applyVideoRoomCheck(base(), [], { widthM: 12, lengthM: 16.4 }, parseWallOpenings);
    // √(9 × 12) ≈ 10,4 m ; 16 et 16,4 m disent la même chose.
    assert.deepEqual(draft.canvas, { widthM: 10.4, heightM: 16 });
    assert.equal(draft.room?.widthM, 10.4);
    assert.match(notes.join(' '), /10,4 × 16 m au lieu de 9 × 16 m/);
    const sofa = draft.items[1];
    assert.ok(Math.abs((sofa.w! / 100) * 10.4 - 0.9) < 0.02);
    assert.equal(sofa.x, 0);
  });

  it('ne suit pas une mesure aberrante, mais baisse la certitude', () => {
    const { draft } = applyVideoRoomCheck(base(), [], { widthM: 40 }, parseWallOpenings);
    assert.equal(draft.canvas.widthM, 9);
    assert.equal(draft.room?.sizeSource, 'estimated');
    assert.ok(draft.room!.sizeConfidence <= 0.25);
  });

  it('ne touche pas à une taille donnée par la personne', () => {
    const draft = emptyDraftFromSurvey(surveyOf(ANSWER, { widthM: 12, lengthM: 20 }));
    const out = applyVideoRoomCheck(draft, [], { widthM: 9, lengthM: 14, ceilingM: 5 }, parseWallOpenings);
    assert.deepEqual(out.draft.canvas, { widthM: 12, heightM: 20 });
  });

  it('retire les ouvertures invisibles, ajoute les oubliées, corrige la nature d’un mur', () => {
    const { draft, notes } = applyVideoRoomCheck(base(), [], {
      removeOpenings: ['w0.o1'],
      addOpenings: [{ wall: 'w3', kind: 'door', t: 0.5, widthM: 1.6 }, { wall: 'w0', kind: 'door', t: 0.22 }],
      walls: [{ id: 'w1', type: 'open' }],
    }, parseWallOpenings);
    assert.deepEqual(draft.walls[0].openings?.map((o) => o.kind), ['door']);
    assert.deepEqual(draft.walls[0].windows, []);
    assert.deepEqual(draft.walls[3].doors, [0.5]);
    assert.equal(draft.walls[1].type, 'open');
    assert.match(notes.join(' '), /1 ouverture retirée .*1 ouverture oubliée ajoutée 1 mur corrigé/);
  });
});

describe('taille donnée par la personne', () => {
  it('accepte deux côtés plausibles, et rien d’autre', () => {
    assert.deepEqual(readKnownRoomSize({ widthM: 12, lengthM: '20,5', ceilingM: 3 }), { widthM: 12, lengthM: 20.5, ceilingM: 3 });
    assert.equal(readKnownRoomSize({ widthM: 12 }), undefined);
    assert.equal(readKnownRoomSize({ widthM: 0, lengthM: 20 }), undefined);
    assert.equal(readKnownRoomSize('12 × 20'), undefined);
  });

  it('annonce la taille retenue et d’où elle vient', () => {
    const { room } = surveyOf();
    assert.equal(roomPlanVideoSizeNote(room), 'Salle mesurée dans la vidéo : 9 × 16 m, plafond à 3,2 m (15 carreaux de 60 cm le long du bar ; 9 travées de plafond de 1,8 m).');
    assert.match(roomPlanVideoSizeNote({ ...room, sizeSource: 'estimated' }), /^Taille estimée, à vérifier/);
    assert.match(roomPlanVideoSizeNote({ ...room, sizeSource: 'user' }), /que vous avez donnée/);
  });
});

describe('analyzeRoomPlanVideo : la salle, puis le mobilier, puis la relecture', () => {
  const originalFetch = globalThis.fetch;
  const names = ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_AI_API_KEY', 'NANO_BANANA_API_KEY', 'OPENAI_API_KEY'];
  const saved = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  afterEach(() => {
    globalThis.fetch = originalFetch;
    for (const name of names) {
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
    }
  });

  const frames = Array.from({ length: 3 }, (_, i) => `https://res.cloudinary.com/demo/image/upload/v1/frames/f${i}.jpg`);
  type Body = { messages: Array<{ role: string; content: unknown }> };

  function mockOpenAi(review: Record<string, unknown>) {
    for (const name of names) delete process.env[name];
    process.env.OPENAI_API_KEY = 'sk-test';
    const images: string[] = [];
    const asked: Array<{ step: string; text: string }> = [];
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
      const href = String(url);
      if (href.includes('/image/upload/')) {
        images.push(href);
        return new Response(new Uint8Array(2048), { status: 200, headers: { 'content-type': 'image/jpeg' } });
      }
      const body = JSON.parse(String(init?.body)) as Body;
      const system = String(body.messages[0].content);
      const step = /building surveyor/.test(system) ? 'survey' : /strict/.test(system) ? 'review' : 'furniture';
      asked.push({ step, text: String((body.messages[1].content as Array<Record<string, unknown>>)[0].text) });
      const answer = step === 'survey'
        ? ANSWER
        : step === 'review'
          ? review
          : {
            view: 'perspective',
            canvas: { widthM: 9, heightM: 16 },
            inventory: [{ name: 'Canapé', kind: 'loungeSofa', count: 1, frames: [0] }],
            items: [{ kind: 'loungeSofa', label: 'Canapé', x: 0, y: 40, w: 10, h: 13.8, frames: [0, 1] }],
            customObjects: [{ name: 'Narguilé', frame: 1, box: { x: 0.2, y: 0.2, w: 0.3, h: 0.6 }, x: 30, y: 45, widthM: 0.4, heightM: 0.9, shape: 'cutout' }],
          };
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer) } }] }), { status: 200 });
    }) as typeof fetch;
    return { images, asked };
  }

  it('pose le mobilier dans la salle mesurée et redresse les images filmées de travers', async () => {
    const { images, asked } = mockOpenAi({ checks: [{ id: 'i1', verdict: 'keep', frames: [0] }], room: { removeOpenings: ['w0.o1'] } });
    const draft = await analyzeRoomPlanVideo({ frameUrls: frames, durationS: 12, widthM: 20, heightM: 16 });
    assert.deepEqual(asked.map((a) => a.step), ['survey', 'furniture', 'review']);
    // La toile du plan en cours (20 × 16) n’est jamais soufflée à l’IA.
    assert.ok(asked.every((a) => !/20 m wide|widthM=20|width=20/.test(a.text)));
    assert.match(asked[1].text, /ROOM: 9 m wide/);
    assert.match(asked[2].text, /i1 loungeSofa "Canapé"/);
    assert.deepEqual(draft.canvas, { widthM: 9, heightM: 16 });
    assert.equal(draft.source, 'video');
    assert.equal(draft.room?.ceilingM, 3.2);
    assert.equal(draft.walls[0].openings?.length, 1);
    // Image 1 filmée téléphone tourné : relue et découpée debout.
    const upright = 'https://res.cloudinary.com/demo/image/upload/a_90/v1/frames/f1.jpg';
    assert.ok(images.some((url) => url.endsWith('/a_90/v1/frames/f1.jpg')));
    assert.equal(draft.frameUrls?.[1], upright);
    assert.equal(draft.customObjects?.[0].frameUrl, upright);
    assert.deepEqual(draft.items.find((i) => i.kind === 'loungeSofa')?.frames, [0]);
    assert.match(draft.warnings[0], /^Salle mesurée dans la vidéo : 9 × 16 m/);
    assert.ok(draft.warnings.some((w) => /1 ouverture retirée/.test(w)));
  });

  it('salle vide : deux lectures, aucun meuble', async () => {
    const { asked } = mockOpenAi({
      checks: [],
      missing: [{ kind: 'column', x: 20, y: 50, w: 4, h: 2.5 }, { kind: 'table', x: 40, y: 40, w: 10, h: 6 }],
    });
    const draft = await analyzeRoomPlanVideo({ frameUrls: frames, durationS: 12, widthM: 20, heightM: 16, scope: 'architecture' });
    assert.deepEqual(asked.map((a) => a.step), ['survey', 'review']);
    assert.equal(draft.scope, 'architecture');
    assert.deepEqual(draft.items.map((i) => i.kind), ['column', 'column']);
    assert.deepEqual(draft.items.map((i) => i.label).sort(), ['Colonne 1', 'Colonne 2']);
    assert.equal(draft.customObjects, undefined);
    assert.equal(draft.walls.length, 4);
  });

  it('la taille donnée par la personne est transmise et gardée', async () => {
    const { asked } = mockOpenAi({ checks: [], room: { widthM: 7, lengthM: 11 } });
    const draft = await analyzeRoomPlanVideo({
      frameUrls: frames, durationS: 12, widthM: 20, heightM: 16, knownSize: { widthM: 12, lengthM: 20 },
    });
    assert.match(asked[0].text, /KNOWN SIZE/);
    assert.deepEqual(draft.canvas, { widthM: 12, heightM: 20 });
    // Lu à 0,9 m dans une salle de 9 m : le canapé fait toujours 0,9 m dans 12 m.
    const sofa = draft.items.find((i) => i.kind === 'loungeSofa')!;
    assert.ok(Math.abs((sofa.w! / 100) * 12 - 0.9) < 0.03);
  });
});
