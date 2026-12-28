import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyRoomPlanVideoReview,
  arrangeVideoSpacing,
  nameVideoObjects,
  parseRoomPlanCustomObjects,
  parseRoomPlanVideoInventory,
  parseRoomPlanVisionDraft,
  parseWallOpenings,
  reconcileRoomPlanItemsWithInventory,
  roomPlanVideoSystemPrompt,
  type RoomPlanVisionDraft,
  type RoomPlanVisionItem,
} from './roomPlanAiService.ts';
import { bedroomScale, fitRoomToBed, headBedsToWall, homeObjectsAsItems, homeStyleFromName, readHomeStyle } from './roomPlanHomeFurniture.ts';
import { realVideoSizes } from './roomPlanVideoObjects.ts';
import { applyVideoRoomCheck, emptyDraftFromSurvey, readKnownRoomSize, readRoomPlanVideoSurvey } from './roomPlanVideoSurvey.ts';

const FRAME = 'https://res.cloudinary.com/demo/image/upload/a.jpg';
const meters = (item: Pick<RoomPlanVisionItem, 'w' | 'h'>, canvas: { widthM: number; heightM: number }) => (
  [(item.w! / 100) * canvas.widthM, (item.h! / 100) * canvas.heightM]
);
const survey = (raw: Record<string, unknown>, fallback = { widthM: 10, heightM: 10 }) => (
  readRoomPlanVideoSurvey(raw, parseRoomPlanVisionDraft({ ...raw, view: 'perspective' }, fallback))
);
const bedroom = (over: Partial<RoomPlanVisionDraft> = {}): RoomPlanVisionDraft => ({
  ...emptyDraftFromSurvey(survey({ canvas: { widthM: 10, heightM: 10 }, sizeSource: 'estimated', sizeConfidence: 0.3 })),
  ...over,
});

describe('meubles de maison reconnus à leur nom', () => {
  it('distingue le lit, le matelas sur palettes, l’armoire et le portant', () => {
    assert.equal(homeStyleFromName('Lit double'), 'bed');
    assert.equal(homeStyleFromName('Matelas sur palettes'), 'lowBed');
    assert.equal(homeStyleFromName('Lit sur palettes'), 'lowBed');
    assert.equal(homeStyleFromName('Armoire 3 portes'), 'closet');
    assert.equal(homeStyleFromName('Portant à vêtements'), 'clothesRack');
    assert.equal(homeStyleFromName('Pile de valises'), 'luggage');
    assert.equal(homeStyleFromName('Table de chevet'), 'nightstand');
  });

  it('ne prend pas un canapé-lit, une literie de décor ou un mur porteur pour un lit ou un portant', () => {
    assert.equal(homeStyleFromName('Canapé-lit'), undefined);
    assert.equal(homeStyleFromName('Canapé lit'), undefined);
    assert.equal(homeStyleFromName('Sofa bed'), undefined);
    assert.equal(homeStyleFromName('Mur portant'), undefined);
    assert.equal(homeStyleFromName('Élite'), undefined);
    assert.equal(homeStyleFromName('Billard'), undefined);
  });

  it('garde le modèle donné par l’IA, sauf un matelas annoncé comme un lit classique', () => {
    assert.equal(readHomeStyle('closet', 'Placard'), 'closet');
    assert.equal(readHomeStyle('bed', 'Matelas'), 'lowBed');
    assert.equal(readHomeStyle('inconnu', 'Commode'), 'dresser');
  });

  it('lit un lit rangé en « table » ou en « bed », et signale un meuble inconnu', () => {
    const draft = parseRoomPlanVisionDraft({
      items: [
        { kind: 'bed', x: 10, y: 10, w: 40, h: 45, label: 'Lit' },
        { kind: 'table', x: 60, y: 10, w: 40, h: 45, label: 'Lit simple' },
        { kind: 'table', x: 60, y: 60, w: 20, h: 20, label: 'Table' },
        { kind: 'homeFurniture', x: 5, y: 80, w: 20, h: 10, label: 'Truc' },
      ],
    }, { widthM: 4, heightM: 4 });
    assert.deepEqual(draft.items.map((item) => item.kind), ['homeFurniture', 'homeFurniture', 'table']);
    assert.equal(draft.items[0].homeStyle, 'bed');
    assert.equal(draft.items[1].seats, undefined);
    assert.ok(draft.warnings.some((w) => w.includes('Truc')));
  });
});

describe('chambre filmée', () => {
  const canvas = { widthM: 10, heightM: 10 };
  const [bed, aquarium] = parseRoomPlanCustomObjects([
    { name: 'Lit double', frame: 0, box: { x: 0, y: 0.4, w: 0.8, h: 0.5 }, x: 2, y: 1, widthM: 4.65, depthM: 2.45, heightM: 0.5, shape: 'box' },
    { name: 'Aquarium', frame: 0, box: { x: 0.1, y: 0.1, w: 0.3, h: 0.3 }, x: 70, y: 70, widthM: 1, depthM: 0.4, heightM: 0.6, shape: 'box' },
  ], () => FRAME);

  it('remplace le bloc couvert d’une photo par le lit du catalogue', () => {
    const out = homeObjectsAsItems([], [bed, aquarium], canvas, () => 0);
    assert.deepEqual(out.customObjects.map((obj) => obj.name), ['Aquarium']);
    assert.equal(out.items.length, 1);
    assert.equal(out.items[0].homeStyle, 'bed');
    assert.deepEqual(out.items[0].frames, [0]);
  });

  it('ne pose pas deux fois le même lit', () => {
    const seen: RoomPlanVisionItem = { kind: 'homeFurniture', homeStyle: 'bed', x: 5, y: 5, w: 30, h: 20, anchor: 'box' };
    const out = homeObjectsAsItems([seen], [bed], canvas);
    assert.deepEqual(out.items, [seen]);
    assert.equal(out.customObjects.length, 0);
  });

  it('déduit la taille de la pièce du lit, et remet le lit à sa taille', () => {
    const { items } = homeObjectsAsItems([], [bed], canvas);
    const factor = bedroomScale(bedroom({ items }));
    const sized = realVideoSizes(items, [], canvas);
    const out = fitRoomToBed(bedroom({ items: sized.items }), [], factor);
    assert.ok(out.draft.canvas.widthM > 4 && out.draft.canvas.widthM < 6, `${out.draft.canvas.widthM} m`);
    assert.equal(out.draft.room?.widthM, out.draft.canvas.widthM);
    assert.equal(out.draft.room?.sizeSource, 'estimated');
    const [long, deep] = meters(out.draft.items[0], out.draft.canvas).sort((a, b) => b - a);
    assert.ok(long <= 2.3 && long >= 1.9 && deep <= 2.1, `${long} × ${deep} m`);
  });

  it('ne touche ni à une taille donnée par la personne, ni à une salle mesurée crédible', () => {
    const { items } = homeObjectsAsItems([], [bed], canvas);
    const draft = bedroom({ items });
    assert.equal(bedroomScale({ ...draft, room: { ...draft.room!, sizeSource: 'user' } }), 1);
    assert.equal(bedroomScale({ ...draft, canvas: { widthM: 6, heightM: 6 }, room: { ...draft.room!, sizeSource: 'measured' } }), 1);
    const real: RoomPlanVisionItem = { kind: 'homeFurniture', homeStyle: 'bed', x: 0, y: 0, w: 50, h: 40, anchor: 'box' };
    assert.equal(bedroomScale({ ...draft, canvas: { widthM: 4, heightM: 4 }, items: [real] }), 1);
  });

  it('cale un lit de coin contre ses deux murs', () => {
    const room = { widthM: 4, heightM: 5 };
    const item: RoomPlanVisionItem = { kind: 'homeFurniture', homeStyle: 'lowBed', x: 8, y: 6, w: 40, h: 40, anchor: 'box' };
    const out = arrangeVideoSpacing({ canvas: room, walls: [], outline: { shape: 'rectangle', x: 0, y: 0, w: 100, h: 100 }, items: [item] });
    assert.equal(out.items[0].x, 0);
    assert.equal(out.items[0].y, 0);
    assert.equal(out.walled, 1);
  });

  it('met la tête d’un lit double contre le mur, sans toucher un lit de coin ni un lit simple', () => {
    const plan = { widthM: 5, heightM: 5 };
    const room = { x0: 0, y0: 0, x1: 5, y1: 5 };
    const at = (x: number, y: number, w: number, h: number): RoomPlanVisionItem => ({ kind: 'homeFurniture', homeStyle: 'bed', x, y, w, h, anchor: 'box' });
    const [turned] = headBedsToWall([at(30, 2, 40, 30)], plan, room);
    assert.deepEqual([turned.x, turned.y, turned.w, turned.h], [35, 0, 30, 40]);
    const kept = [at(0, 2, 40, 30), at(30, 2, 40, 18), at(30, 0, 30, 40)];
    assert.deepEqual(headBedsToWall(kept, plan, room), kept);
  });

  it('garde le lit quand l’inventaire le range en « custom »', () => {
    const inventory = parseRoomPlanVideoInventory([
      { name: 'Lit double', kind: 'custom', count: 1, frames: [0] },
      { name: 'Écran TV', kind: 'screen', count: 1, frames: [1] },
    ]);
    const items: RoomPlanVisionItem[] = [{ kind: 'homeFurniture', homeStyle: 'bed', x: 0, y: 0 }, { kind: 'screen', x: 50, y: 0 }];
    assert.deepEqual(reconcileRoomPlanItemsWithInventory(items, inventory).items, items);
  });

  it('réduit un objet inconnu plus grand que la chambre', () => {
    const [big] = parseRoomPlanCustomObjects([
      { name: 'Meuble étrange', frame: 0, box: { x: 0, y: 0, w: 0.5, h: 0.5 }, x: 0, y: 0, widthM: 4, depthM: 2, heightM: 1, shape: 'box' },
    ], () => FRAME);
    const out = realVideoSizes([], [big], { widthM: 4, heightM: 5 });
    assert.equal(out.customObjects[0].widthM, 2.4);
    assert.equal(out.customObjects[0].depthM, 1.2);
  });

  it('nomme un meuble sans étiquette d’après son modèle', () => {
    const out = nameVideoObjects([{ kind: 'homeFurniture', homeStyle: 'clothesRack', x: 0, y: 0 }]);
    assert.equal(out.items[0].label, 'Portant à vêtements');
  });
});

describe('taille d’une petite pièce', () => {
  it('accepte une chambre de 3,2 m et une taille saisie de 3 m', () => {
    const { room } = survey({ canvas: { widthM: 3.2, heightM: 4 }, sizeSource: 'measured', rulers: [{ what: 'porte', meters: 3.2, axis: 'width' }, { what: 'lit', meters: 4, axis: 'length' }] });
    assert.deepEqual([room.widthM, room.lengthM], [3.2, 4]);
    assert.deepEqual(readKnownRoomSize({ widthM: 3, lengthM: 3.5 }), { widthM: 3, lengthM: 3.5 });
  });

  it('ne reprend pas la toile de 10 m du plan en cours pour une chambre sans mesure', () => {
    const { room } = survey({ use: 'bedroom', walls: [] });
    assert.ok(room.widthM < 5 && room.lengthM < 5);
    assert.ok(room.sizeConfidence <= 0.1);
    assert.equal(room.use, 'bedroom');
  });

  it('borne une chambre lue à 12 m, mais pas une salle de réception', () => {
    assert.equal(survey({ use: 'bedroom', canvas: { widthM: 12, heightM: 6 } }).room.widthM, 8);
    assert.equal(survey({ use: 'hall', canvas: { widthM: 12, heightM: 6 } }).room.widthM, 12);
  });

  it('suit la seconde mesure quand la première n’avait aucun repère', () => {
    const draft = emptyDraftFromSurvey(survey({ walls: [] }));
    const out = applyVideoRoomCheck(draft, [], { widthM: 3.6, lengthM: 4.4 }, parseWallOpenings);
    assert.deepEqual([out.draft.canvas.widthM, out.draft.canvas.heightM], [3.6, 4.4]);
  });

  it('rapproche les deux mesures d’une chambre lue trois fois trop grande', () => {
    const draft = emptyDraftFromSurvey(survey({ use: 'bedroom', canvas: { widthM: 8, heightM: 8 }, sizeConfidence: 0.4 }));
    const out = applyVideoRoomCheck(draft, [], { widthM: 3.4, lengthM: 3.4 }, parseWallOpenings);
    assert.ok(out.draft.canvas.widthM < 5.5);
  });
});

describe('écran et rideaux vus', () => {
  it('retient une télé éteinte posée par terre, et la corrige à la relecture', () => {
    const draft = parseRoomPlanVisionDraft({
      items: [{ kind: 'screen', x: 95, y: 40, w: 3, h: 25, label: 'Télé', mount: 'floor', powered: false }],
    }, { widthM: 4, heightM: 5 });
    assert.equal(draft.items[0].mount, 'floor');
    assert.equal(draft.items[0].powered, false);
    const review = { checks: [{ id: 'i0', verdict: 'fix', fix: { mount: 'wall', powered: true } }] };
    const out = applyRoomPlanVideoReview(draft, [], review, [FRAME]);
    assert.equal(out.draft.items[0].mount, 'wall');
    assert.equal(out.draft.items[0].powered, true);
  });

  it('attache le rideau à sa fenêtre, jamais à une porte', () => {
    const [window, door] = parseWallOpenings([
      { kind: 'window', t: 0.5, widthM: 1.2, curtainColor: '#5a6b3a' },
      { kind: 'door', t: 0.2, curtainColor: '#5a6b3a' },
    ]);
    assert.equal(window.curtainColor, '#5a6b3a');
    assert.equal(door.curtainColor, undefined);
  });

  it('demande à l’IA les meubles de chambre et la pose des écrans', () => {
    const prompt = roomPlanVideoSystemPrompt(true);
    assert.match(prompt, /"homeStyle"/);
    assert.match(prompt, /clothes rack/);
    assert.match(prompt, /"mount": "wall"\|"floor"\|"stand"/);
  });
});
