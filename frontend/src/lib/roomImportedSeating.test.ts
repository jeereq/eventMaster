import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  VENUE_SIDE_MAX_M, balconyHeadroomM, dropCountedSeating, fitDraftToVenue, planSeating, sanitizeSeatingBlock,
  seatingObstacles, seatingTotal, standNeedsStructure, standSeatRows, type RoomPlanSeatingBlock,
} from './roomImportedSeating.ts';
import { ROW_SEAT_MAX } from './roomAmphitheaterGeom.ts';
import { placeStand, standExtentM, standSeats } from './roomStands.ts';

const block = (over: Partial<RoomPlanSeatingBlock> = {}): RoomPlanSeatingBlock => ({
  name: 'Parterre', side: 'bottom', arcDeg: 50, rows: 28, seatsPerRow: 48, sections: 3,
  firstRowM: 4, baseM: 0, rowDepthM: 0.95, riseM: 0.16, ...over,
});
const theatre = [
  block(),
  block({ name: 'Balcon', arcDeg: 70, rows: 10, seatsPerRow: 58, sections: 5, firstRowM: 21, baseM: 5.4, riseM: 0.38, balcony: true }),
];
const stage = { x: 22, y: 0.5, w: 56, h: 24 };
let n = 0;
const id = () => `r${(n += 1)}`;

describe('import d’une grande salle', () => {
  it('pose le Grand Théâtre de Kinshasa à sa capacité, sans rien faire sortir des murs', () => {
    const plan = planSeating({ canvas: { widthM: 38, heightM: 44 }, seating: theatre, venue: { type: 'theatre', capacity: 2000, capacitySource: 'known' }, stage });
    assert.equal(plan.bookable, true);
    assert.equal(plan.pieces.length, 2);
    let seats = 0;
    for (const piece of plan.pieces) {
      const zone = placeStand(piece.spec, piece.front, piece.angleDeg, plan.canvas);
      const e = standExtentM(piece.spec, zone, plan.canvas);
      assert.ok(e.x0 >= 0.5 && e.x1 <= plan.canvas.widthM - 0.5 && e.y1 <= plan.canvas.heightM + 0.01, piece.name);
      const rows = standSeatRows(piece.spec, { ...zone, label: piece.name }, plan.canvas, { id, focus: { x: 50, y: 10 } });
      assert.ok(rows.every((r) => r.onStand && r.seatCount <= ROW_SEAT_MAX));
      seats += rows.reduce((t, r) => t + r.seatCount, 0);
    }
    assert.ok(Math.abs(seats - 2000) <= 60, `${seats} places`);
  });

  it('laisse passer un public debout sous le balcon', () => {
    const plan = planSeating({ canvas: { widthM: 38, heightM: 44 }, seating: theatre, venue: { type: 'theatre', capacity: 2000 }, stage });
    const [low, high] = plan.pieces.map((p) => ({ spec: p.spec, zone: placeStand(p.spec, p.front, p.angleDeg, plan.canvas) }));
    assert.equal(high.spec.suspended, true);
    assert.ok(balconyHeadroomM(high, low, plan.canvas) >= 2.2);
  });

  it('dessine les 80 000 places du Stade des Martyrs autour de la piste', () => {
    const plan = planSeating({
      canvas: { widthM: 180, heightM: 260 },
      seating: [
        block({ name: 'Anneau bas', side: 'all', arcDeg: 180, rows: 36, seatsPerRow: 1100, sections: 40, firstRowM: 5, baseM: 1.6, rowDepthM: 0.8, riseM: 0.36 }),
        block({ name: 'Anneau haut', side: 'all', arcDeg: 180, rows: 28, seatsPerRow: 1350, sections: 40, firstRowM: 30, baseM: 14.5, rowDepthM: 0.8, riseM: 0.5, balcony: true }),
      ],
      venue: { type: 'stadium', capacity: 80_000, capacitySource: 'known', openAir: true, field: 'footballTrack' },
    });
    assert.equal(plan.bookable, false);
    assert.equal(plan.field?.kind, 'footballTrack');
    assert.equal(plan.pieces.reduce((t, p) => t + standSeats({ kind: 'zone', stand: p.spec }), 0), 80_000);
    assert.ok(plan.canvas.widthM <= VENUE_SIDE_MAX_M && plan.canvas.heightM <= VENUE_SIDE_MAX_M);
    assert.equal(plan.enlarged, true);
  });

  it('garde la taille donnée par la personne', () => {
    const plan = planSeating({ canvas: { widthM: 30, heightM: 32 }, seating: theatre, stage, fixedSize: true });
    assert.deepEqual(plan.canvas, { widthM: 30, heightM: 32 });
    assert.equal(plan.enlarged, false);
  });

  it('corrige un zéro de trop', () => {
    const b = sanitizeSeatingBlock(block({ rows: 2800, rowDepthM: 9, firstRowM: -4, side: 'nord' as never }));
    assert.equal(b.rows, 90);
    assert.equal(b.rowDepthM, 1.5);
    assert.equal(b.firstRowM, 0);
    assert.equal(b.side, 'bottom');
    assert.equal(seatingTotal([block({ seats: 100 }), block({ rows: 2, seatsPerRow: 10 })]), 120);
  });

  it('coupe un rang devant un poteau', () => {
    const plan = planSeating({ canvas: { widthM: 30, heightM: 30 }, seating: [block({ arcDeg: 0, rows: 6, seatsPerRow: 20, sections: 1 })], stage });
    const piece = plan.pieces[0];
    const zone = { ...placeStand(piece.spec, piece.front, piece.angleDeg, plan.canvas), label: 'Parterre' };
    const count = (obstacles?: ReturnType<typeof seatingObstacles>) =>
      standSeatRows(piece.spec, zone, plan.canvas, { id, focus: { x: 50, y: 10 }, obstacles }).reduce((t, r) => t + r.seatCount, 0);
    const post = seatingObstacles([{ kind: 'column', x: 48, y: (piece.front.y + 2) / plan.canvas.heightM * 100, w: 3, h: 3 }], plan.canvas);
    assert.equal(post.length, 1);
    assert.ok(count(post) < count());
    // Un tapis ou une porte ne gêne personne.
    assert.equal(seatingObstacles([{ kind: 'door', x: 48, y: 50, w: 3, h: 3 }], plan.canvas).length, 0);
  });

  it('agrandit la salle sans décoller les objets des murs', () => {
    const from = { widthM: 20, heightM: 20 };
    const draft = { walls: [], items: [
      { kind: 'column', label: 'Mur gauche', x: 1, y: 50, w: 2, h: 2 },
      { kind: 'column', label: 'Mur droit', x: 97, y: 50, w: 2, h: 2 },
      { kind: 'curtain', label: 'Rideau', x: 1, y: 2, w: 98, h: 2 },
    ] };
    const out = fitDraftToVenue(draft, from, { canvas: { widthM: 40, heightM: 40 }, shift: { x: 10, y: 0 }, enlarged: true });
    assert.ok(Math.abs((out.items[0].x / 100) * 40 - 0.2) < 1e-6);
    assert.ok(Math.abs(40 - ((out.items[1].x + out.items[1].w) / 100) * 40 - 0.2) < 1e-6);
    assert.ok((out.items[2].w / 100) * 40 > 39);
  });

  it('ne pose pas deux fois les sièges déjà comptés', () => {
    const plan = planSeating({ canvas: { widthM: 38, heightM: 44 }, seating: theatre, stage });
    const zones = plan.pieces.map((p) => ({ spec: p.spec, zone: placeStand(p.spec, p.front, p.angleDeg, plan.canvas) }));
    const inside = { x: (plan.pieces[0].front.x / plan.canvas.widthM) * 100 - 1, y: ((plan.pieces[0].front.y + 4) / plan.canvas.heightM) * 100, w: 2, h: 1 };
    const kept = dropCountedSeating([
      { kind: 'row', label: 'Rang A', ...inside },
      { kind: 'balcony', label: 'Balcon', x: 10, y: 80, w: 80, h: 10 },
      { kind: 'column', label: 'Poteau', ...inside },
    ], zones, plan.canvas);
    assert.deepEqual(kept.map((k) => k.kind), ['column']);
  });

  it('dispense de structure un gradin plat', () => {
    const plan = planSeating({ canvas: { widthM: 38, heightM: 44 }, seating: theatre, stage });
    assert.equal(standNeedsStructure(plan.pieces[1].spec), true);
    assert.equal(standNeedsStructure({ ...plan.pieces[0].spec, riseM: 0, baseM: 0 }), false);
  });
});
