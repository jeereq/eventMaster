import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  arrangeVideoLounge,
  arrangeVideoSpacing,
  nameVideoObjects,
  parseRoomPlanVisionDraft,
  type RoomPlanVisionCustomObject,
  type RoomPlanVisionItem,
} from './roomPlanAiService.ts';
import { placeVideoScreens, realVideoSizes, resolveMuralFrames, turnFramePoint, uprightVideoSofas } from './roomPlanVideoObjects.ts';
import { readRoomPlanVideoSurvey } from './roomPlanVideoSurvey.ts';

// Toile de 10 × 10 m : 1 % = 10 cm.
const canvas = { widthM: 10, heightM: 10 };
const item = (kind: RoomPlanVisionItem['kind'], x: number, y: number, w: number, h: number, extra: Partial<RoomPlanVisionItem> = {}): RoomPlanVisionItem => ({ kind, x, y, w, h, anchor: 'box', ...extra });
const overlap = (a: RoomPlanVisionItem, b: RoomPlanVisionItem) => a.x < b.x + b.w! - 0.2 && b.x < a.x + a.w! - 0.2 && a.y < b.y + b.h! - 0.2 && b.y < a.y + a.h! - 0.2;

describe('canapés lus dans une vidéo', () => {
  it('redresse un canapé décrit à plat avec un quart de tour, sans déplacer son milieu', () => {
    const [sofa] = uprightVideoSofas([item('loungeSofa', 20, 30, 20, 9, { rotation: 90 })], canvas);
    assert.deepEqual([sofa.x, sofa.y, sofa.w, sofa.h, sofa.rotation], [25.5, 24.5, 9, 20, 90]);
    const straight = item('loungeSofa', 20, 30, 20, 9, { rotation: 180 });
    assert.equal(uprightVideoSofas([straight], canvas)[0], straight);
  });

  it('deux canapés de 3,2 m l’un dans l’autre ressortent à leur taille, côte à côte', () => {
    // Ce que l’éditeur a montré : « Canapé 2 places » 1 et 3, tournés vers la table, à 85 cm l’un de l’autre.
    const read = [
      item('loungeSofa', 30, 15, 32, 9, { rotation: 90, label: 'Canapé 2 places' }),
      item('loungeSofa', 30, 23.5, 32, 9, { rotation: 90, label: 'Canapé 2 places' }),
      item('coffeeTable', 62, 20, 15, 15, { label: 'Table' }),
    ];
    const sized = realVideoSizes(uprightVideoSofas(read, canvas), [], canvas);
    const lounge = arrangeVideoLounge(sized.items, canvas);
    const { items } = arrangeVideoSpacing({ canvas, outline: { shape: 'rectangle', x: 0, y: 0, w: 100, h: 100 }, walls: [], items: lounge.items });
    const [a, b, table] = items;
    assert.ok(!overlap(a, b) && !overlap(a, table) && !overlap(b, table), JSON.stringify(items));
    assert.ok(a.h! <= 19.1 && b.h! <= 19.1 && a.h! > a.w!);
    assert.equal(a.rotation, 90);
  });

  it('un canapé à plat à gauche de sa table pivote vers elle, ou garde son sens s’il n’a pas la place', () => {
    const table = item('coffeeTable', 50, 45, 8, 8);
    const free = arrangeVideoLounge([item('loungeSofa', 24, 45, 20, 9), table], canvas).items[0];
    assert.equal(free.rotation, 90);
    assert.ok(free.h! > free.w!);
    assert.equal(free.x + free.w!, 44);
    const stuck = arrangeVideoLounge([item('loungeSofa', 24, 45, 20, 9), table, item('bar', 30, 56, 15, 10)], canvas).items[0];
    assert.equal(stuck.rotation, undefined);
    assert.ok(stuck.w! > stuck.h!);
  });

  it('deux rangs de canapés l’un derrière l’autre ne sont pas collés en rangée', () => {
    const out = arrangeVideoLounge([item('loungeSofa', 20, 20, 20, 9), item('loungeSofa', 20, 35, 20, 9)], canvas);
    assert.equal(out.joined, 0);
  });
});

it('garde le sens d’un objet donné à 270°', () => {
  const read = parseRoomPlanVisionDraft({ items: [{ kind: 'loungeSofa', x: 80, y: 40, w: 9, h: 18, rotation: 270 }] }, canvas);
  assert.equal(read.items[0].rotation, -90);
});

describe('tailles réelles', () => {
  const drum = (extra: Partial<RoomPlanVisionCustomObject> = {}): RoomPlanVisionCustomObject => ({
    name: 'Fût', frameUrl: 'https://x/f.jpg', box: { x: 0, y: 0, w: 1, h: 1 }, x: 0, y: 88, w: 12, h: 12, widthM: 1.2, depthM: 1.2, heightM: 1.3, shape: 'cylinder', ...extra,
  });

  it('ramène un fût à 65 cm de large en le gardant contre son mur', () => {
    const { customObjects, resized } = realVideoSizes([], [drum()], canvas);
    assert.equal(resized, 1);
    const [f] = customObjects;
    assert.deepEqual([f.widthM, f.depthM, f.heightM], [0.65, 0.65, 1]);
    assert.deepEqual([f.x, f.y, f.w, f.h], [0, 93.5, 6.5, 6.5]);
  });

  it('laisse les objets justes ou inconnus', () => {
    const billard = drum({ name: 'Billard', widthM: 2.5, depthM: 1.4, shape: 'box' });
    assert.equal(realVideoSizes([], [billard], canvas).customObjects[0], billard);
    const sofa = item('loungeSofa', 10, 10, 16, 8.5, { label: 'Canapé 2 places' });
    assert.equal(realVideoSizes([sofa], [], canvas).items[0], sofa);
    const long = item('loungeSofa', 10, 10, 45, 8.5, { label: 'Banquette' });
    assert.equal(realVideoSizes([long], [], canvas).items[0], long);
  });
});

describe('écran au mur', () => {
  const room = { x0: 0.1, y0: 0.1, x1: 9.9, y1: 9.9 };
  it('plaque la télévision contre le mur, à l’intérieur, et la laisse regarder la salle', () => {
    const { items: [tv], placed } = placeVideoScreens({ canvas, items: [item('screen', 40, 99, 22, 3, { label: 'Écran TV', rotation: 0 })] }, room);
    assert.equal(placed, 1);
    assert.equal(tv.y + tv.h!, 99);
    assert.equal(tv.rotation, undefined);
    const { items: [left] } = placeVideoScreens({ canvas, items: [item('screen', 4, 40, 2, 14, { label: 'Écran TV' })] }, room);
    assert.deepEqual([left.x, left.h], [1, 14]);
  });

  it('ne déplace pas un écran de projection', () => {
    const projection = item('screen', 30, 5, 30, 3, { label: 'Écran de projection' });
    assert.equal(placeVideoScreens({ canvas, items: [projection] }, room).items[0], projection);
  });
});

describe('murs peints et poteaux', () => {
  const survey = {
    canvas: { widthM: 10, heightM: 10 },
    walls: [{
      start: { x: 0, y: 100 }, end: { x: 0, y: 0 }, color: '#55585c',
      bands: [{ fromM: 0, toM: 0.9, color: '#e8e6e0' }, { fromM: 1, toM: 0.9, color: '#000000' }],
      art: [{ kind: 'image', t: 0.5, yM: 2, widthM: 5, heightM: 2, coversWall: true, frame: 3, corners: [[0, 0], [50, 0], [50, 40], [0, 40]] }],
    }],
    items: [
      { kind: 'column', x: 50, y: 40, w: 2, h: 2, label: 'Poteau treillis', columnShape: 'truss', columnMaterial: 'metal', color: '#1b1b1d' },
      { kind: 'zone', x: 0, y: 30, w: 50, h: 60, label: 'Gazon', material: 'grass' },
      { kind: 'zone', x: 0, y: 0, w: 20, h: 20, label: 'Coin VIP' },
    ],
  };

  it('garde les bandes, la fresque, le treillis et les sols de matière différente', () => {
    const parsed = parseRoomPlanVisionDraft(survey, canvas);
    const read = readRoomPlanVideoSurvey(survey, parsed, { frames: 5 });
    assert.deepEqual(read.walls[0].bands, [{ fromM: 0, toM: 0.9, color: '#e8e6e0' }]);
    assert.deepEqual(read.walls[0].art?.[0].corners, [[0, 0], [0.5, 0], [0.5, 0.4], [0, 0.4]]);
    assert.equal(read.walls[0].art?.[0].coversWall, true);
    assert.deepEqual(read.structure.map((part) => [part.kind, part.columnShape, part.columnMaterial, part.material]), [
      ['column', 'truss', 'metal', undefined], ['zone', undefined, undefined, 'grass'],
    ]);
  });

  it('donne à la fresque son image redressée, avec les coins tournés comme elle', () => {
    const wall = { start: { x: 0, y: 0 }, end: { x: 100, y: 0 }, doors: [], windows: [], art: [
      { kind: 'image' as const, t: 0.5, face: 'inside' as const, frame: 1, corners: [[0.1, 0.2], [0.6, 0.2], [0.6, 0.5], [0.1, 0.5]] as Array<[number, number]> },
      { kind: 'image' as const, t: 0.2, face: 'inside' as const, frame: 9, corners: [[0, 0], [1, 0], [1, 1], [0, 1]] as Array<[number, number]> },
    ] };
    const [out] = resolveMuralFrames([wall], ['a', 'b-tournée'], ['a', 'b'], [{ frame: 1, turn: 90, readable: true }]);
    assert.equal(out.art?.[0].frameUrl, 'b-tournée');
    assert.deepEqual(out.art?.[0].corners?.[0], [0.8, 0.1]);
    assert.equal(out.art?.[1].frameUrl, undefined);
    assert.equal(out.art?.[1].corners, undefined);
    assert.deepEqual(turnFramePoint([0.1, 0.2], 270), [0.2, 0.9]);
  });
});

it('numérote sans ambiguïté un nom qui contient déjà un chiffre', () => {
  const sofa = (y: number) => item('loungeSofa', 10, y, 16, 9, { label: 'Canapé 2 places' });
  assert.deepEqual(nameVideoObjects([sofa(10), sofa(40)], [], canvas).items.map((i) => i.label), ['Canapé 2 places n° 1', 'Canapé 2 places n° 2']);
});
