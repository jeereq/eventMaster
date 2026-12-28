import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyRoomVideoEdits,
  findingName,
  importedCeilingM,
  importedWallSegment,
  parseMeters,
  roomVideoFindings,
  roomVideoSizeSource,
} from './roomVideoImport.ts';
import { createWallOpening, wallLengthMeters } from './roomLayoutUtils.ts';
import type { RoomPlanVisionDraft, RoomPlanVisionItem } from './roomPlanAi.ts';

const canvas = { widthM: 10, heightM: 12 };
const look = { heightM: 3.4, texture: 'plaster' as const, color: '#cccccc' };
const wall = (over: Record<string, unknown> = {}) => ({
  start: { x: 1, y: 1 }, end: { x: 99, y: 1 }, doors: [], windows: [], ...over,
});
const item = (over: Partial<RoomPlanVisionItem>): RoomPlanVisionItem => ({ kind: 'loungeSofa', x: 0, y: 0, w: 10, h: 10, anchor: 'box', ...over });
const draft = (over: Partial<RoomPlanVisionDraft> = {}): RoomPlanVisionDraft => ({
  view: 'perspective',
  canvas: { widthM: 10, heightM: 10 },
  outline: { shape: 'rectangle', x: 1, y: 1, w: 98, h: 98 },
  walls: [],
  items: [
    item({ kind: 'column', label: 'Colonne', x: 50, y: 50, w: 4, h: 4, frames: [2] }),
    item({ label: 'Canapé 1', x: 0, y: 40, w: 9, h: 22, frames: [1] }),
    item({ label: 'Canapé 2 ?', x: 91, y: 40, w: 9, h: 22, certainty: 0.4, doubt: 'dossier bas' }),
    item({ kind: 'coffeeTable', label: 'Table basse', x: 13, y: 45, w: 7, h: 12 }),
  ],
  customObjects: [{ name: 'Narguilé', frameUrl: 'https://x.test/3.jpg', box: { x: 0, y: 0, w: 1, h: 1 }, x: 22, y: 50, w: 4, h: 4, widthM: 0.4, depthM: 0.4, heightM: 0.9, shape: 'cutout' }],
  confidence: 0.7,
  warnings: [],
  source: 'video',
  frameUrls: ['https://x.test/0.jpg', 'https://x.test/1.jpg', 'https://x.test/2.jpg'],
  room: { widthM: 10, lengthM: 10, ceilingM: 3.2, sizeSource: 'measured', sizeConfidence: 0.7, rulers: [{ what: '16 carreaux de 60 cm', meters: 9.6, axis: 'width', frames: [0] }] },
  ...over,
});

describe('murs relevés dans une vidéo', () => {
  it('un mur plein prend la hauteur du plafond et garde sa propre matière', () => {
    const segment = importedWallSegment({ ...wall(), texture: 'brick', color: '#884433' }, [], canvas, look);
    assert.equal(segment.heightM, 3.4);
    assert.equal(segment.texture, 'brick');
    assert.equal(segment.color, '#884433');
  });

  it('une paroi vitrée est couverte de vitrages, sans mordre sur sa porte', () => {
    const door = createWallOpening('door', { t: 0.5, widthM: 1.6 });
    const segment = importedWallSegment(wall({ type: 'glass' }) as never, [door], canvas, look);
    const lengthM = wallLengthMeters(segment, canvas);
    const spans = segment.openings!.map((o) => [o.t * lengthM - o.widthM / 2, o.t * lengthM + o.widthM / 2]).sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < spans.length; i += 1) assert.ok(spans[i][0] >= spans[i - 1][1] - 0.011, 'aucun chevauchement');
    assert.ok(spans[0][0] >= 0 && spans[spans.length - 1][1] <= lengthM);
    const glazed = spans.reduce((sum, [a, b]) => sum + b - a, 0);
    assert.ok(glazed > lengthM * 0.9, 'presque tout le mur est ouvert');
    assert.equal(segment.openings!.find((o) => o.kind === 'door')?.style, 'glass');
  });

  it('un garde-corps reste bas', () => {
    assert.equal(importedWallSegment(wall({ type: 'railing' }) as never, [], canvas, look).heightM, 1.1);
    assert.equal(importedWallSegment(wall({ type: 'railing', heightM: 3 }) as never, [], canvas, look).heightM, 1.4);
  });

  it('borne le plafond', () => {
    assert.equal(importedCeilingM(draft()), 3.2);
    assert.equal(importedCeilingM({ room: undefined }), undefined);
    assert.equal(importedCeilingM({ room: { ...draft().room!, ceilingM: 40 } }), 12);
    // Une aréna ou un théâtre peut vraiment monter à 40 m.
    assert.equal(importedCeilingM({ room: { ...draft().room!, ceilingM: 40 }, venue: { type: 'arena' } }), 40);
  });
});

describe('corrections après l’import', () => {
  it('changer la taille ne déforme rien et ne décolle rien des murs', () => {
    const next = applyRoomVideoEdits(draft(), { widthM: 14 });
    const m = (value: number) => (value / 100) * 14;
    const [, left, right, table] = next.items;
    assert.deepEqual(next.canvas, { widthM: 14, heightM: 10 });
    assert.ok(Math.abs(m(left.w!) - 0.9) < 0.01);
    assert.equal(left.x, 0);
    assert.ok(Math.abs(m(right.x + right.w!) - 14) < 0.03);
    // La table basse reste à 40 cm de son canapé, et le narguilé à 20 cm de la table.
    assert.ok(Math.abs(m(table.x) - m(left.x + left.w!) - 0.4) < 0.03);
    assert.ok(Math.abs(m(next.customObjects![0].x) - m(table.x + table.w!) - 0.2) < 0.03);
    assert.equal(next.room?.sizeSource, 'user');
  });

  it('le gazon et le carrelage suivent la salle agrandie, un coin salon garde sa taille', () => {
    const base = draft();
    const floors = [
      { kind: 'zone' as const, label: 'Gazon', x: 0, y: 0, w: 60, h: 100, material: 'grass' as const },
      { kind: 'zone' as const, label: 'Carrelage', x: 60, y: 0, w: 40, h: 100, material: 'tile' as const },
      { kind: 'zone' as const, label: 'Coin salon', x: 10, y: 10, w: 20, h: 20 },
    ];
    const next = applyRoomVideoEdits(draft({ items: [...base.items, ...floors] }), { widthM: base.canvas.widthM * 2 });
    const [grass, tile, lounge] = next.items.slice(-3);
    assert.deepEqual([grass.x, grass.w, tile.x, tile.w], [0, 60, 60, 40]);
    assert.equal(lounge.w, 10);
  });

  it('retire les objets décochés, sans toucher aux autres', () => {
    const next = applyRoomVideoEdits(draft(), { removedItems: [2], removedCustom: [0] });
    assert.deepEqual(next.items.map((i) => i.label), ['Colonne', 'Canapé 1', 'Table basse']);
    assert.equal(next.customObjects, undefined);
    assert.equal(next.room?.sizeSource, 'measured');
  });

  it('salle vide : seul le bâtiment reste', () => {
    const next = applyRoomVideoEdits(draft(), { emptyRoom: true });
    assert.deepEqual(next.items.map((i) => i.kind), ['column']);
    assert.equal(next.customObjects, undefined);
    assert.equal(next.scope, 'architecture');
  });

  it('un ancien plan sans relevé accepte aussi une taille', () => {
    const next = applyRoomVideoEdits(draft({ room: undefined }), { lengthM: 15, ceilingM: 4 });
    assert.deepEqual([next.room?.lengthM, next.room?.ceilingM, next.room?.sizeSource], [15, 4, 'user']);
  });

  it('corrige les rangs et la capacité d’un lieu importé', () => {
    const seating = [{ name: 'Parterre', side: 'bottom' as const, arcDeg: 40, rows: 20, seatsPerRow: 30, sections: 2, firstRowM: 3, baseM: 0, rowDepthM: 0.95, riseM: 0.15 }];
    const venue = { type: 'theatre' as const, capacity: 600, capacitySource: 'counted' as const };
    const more = [{ ...seating[0], rows: 24 }];
    const next = applyRoomVideoEdits(draft({ seating, venue }), { seating: more, capacity: 720 });
    assert.equal(next.seating?.[0].rows, 24);
    assert.deepEqual([next.venue?.capacity, next.venue?.capacitySource], [720, 'said']);
    // Sans correction, le relevé reste celui de l’IA.
    assert.equal(applyRoomVideoEdits(draft({ seating, venue }), {}).venue?.capacitySource, 'counted');
  });

  it('une photo sans relevé de salle n’en reçoit pas un vide', () => {
    assert.equal(applyRoomVideoEdits(draft({ room: undefined }), {}).room, undefined);
  });

  it('lit une taille saisie à la française', () => {
    assert.equal(parseMeters('12,5', 5, 80), 12.5);
    assert.equal(parseMeters(' 3 ', 5, 80), 5);
    assert.equal(parseMeters('', 5, 80), undefined);
    assert.equal(parseMeters('douze', 5, 80), undefined);
  });
});

describe('liste de ce que l’IA a vu', () => {
  it('regroupe les objets numérotés, le bâtiment d’abord, avec leur image', () => {
    const findings = roomVideoFindings(draft(), (i) => i.kind);
    assert.deepEqual(findings.map((f) => [f.name, f.members.length]), [['Colonne', 1], ['Canapé', 2], ['Table basse', 1], ['Narguilé', 1]]);
    assert.equal(findings[0].frameUrl, 'https://x.test/2.jpg');
    assert.equal(findings[1].frameUrl, 'https://x.test/1.jpg');
    assert.equal(findings[1].doubt, 'dossier bas');
    assert.equal(findings[3].custom, true);
    assert.equal(findingName('Fauteuil 12 ?'), 'Fauteuil');
  });

  it('dit d’où vient la taille', () => {
    assert.equal(roomVideoSizeSource(draft().room), 'Mesurée sur 16 carreaux de 60 cm (9,6 m).');
    assert.match(roomVideoSizeSource({ ...draft().room!, sizeSource: 'estimated' }), /vérifiez-la/);
    assert.match(roomVideoSizeSource(undefined), /vérifiez-la/);
  });
});

describe('lieu peint et carrelé', () => {
  it('un mur garde ses bandes peintes, sans plinthe ni corniche par-dessus', () => {
    const segment = importedWallSegment({ ...wall(), bands: [{ fromM: 0, toM: 0.8, color: '#7d3b36' }, { fromM: 3, toM: 9, color: '#1c93c4' }] }, [], canvas, look);
    assert.deepEqual(segment.bands?.map((b) => [b.fromM, b.toM]), [[0, 0.8], [3, 3.4]]);
    assert.equal(segment.trim, 'none');
    assert.equal(importedWallSegment(wall(), [], canvas, look).bands, undefined);
  });

  it('tourne un objet sans décaler les numéros des objets retirés', () => {
    const edited = applyRoomVideoEdits(draft(), { turns: { 1: 1 }, removedItems: [0], customTurns: { 0: 1 } });
    assert.deepEqual(edited.items.map((i) => i.label), ['Canapé 1', 'Canapé 2 ?', 'Table basse']);
    assert.equal(edited.items[0].faces, 'bottom');
    assert.equal(edited.items[1].faces, undefined);
    assert.equal(edited.customObjects![0].rotation, 270);
  });
});
