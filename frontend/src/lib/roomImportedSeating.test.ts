import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  VENUE_SIDE_MAX_M, balconyHeadroomM, dropCountedSeating, fitDraftToVenue, planSeating, sanitizeSeatingBlock,
  seatingObstacles, seatingTotal, standNeedsStructure, standSeatRows, standSpotAt, type RoomPlanSeatingBlock,
} from './roomImportedSeating.ts';
import { ROW_SEAT_MAX } from './roomAmphitheaterGeom.ts';
import { placeStand, standExtentM, standPlanPoint, standSeats } from './roomStands.ts';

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

describe('import d’un amphithéâtre', () => {
  const bench = (over: Partial<RoomPlanSeatingBlock>) => block({ rowDepthM: 0.8, riseM: 0.4, seatType: 'bench', finish: 'stone', ...over });
  const placed = (plan: ReturnType<typeof planSeating>) => plan.pieces.map((p) => ({ spec: p.spec, name: p.name, zone: placeStand(p.spec, p.front, p.angleDeg, plan.canvas) }));
  /** Points intérieurs d’un gradin qui tombent aussi sur un autre. */
  const clashes = (plan: ReturnType<typeof planSeating>) => {
    const all = placed(plan);
    return all.flatMap((a) => all.filter((b) => b !== a && [0.1, 0.3, 0.5, 0.7, 0.9].some((u) => [0.1, 0.5, 0.9].some((r) => (
      standSpotAt(b.spec, b.zone, standPlanPoint(a.spec, a.zone, u, r * a.spec.rows * a.spec.rowDepthM, plan.canvas), plan.canvas)
    )))).map((b) => `${a.name} / ${b.name}`));
  };

  it('entoure l’arène ovale d’El Jem de gradins continus, à sa capacité', () => {
    const plan = planSeating({
      canvas: { widthM: 122, heightM: 148 },
      venue: { type: 'amphitheatre', capacity: 35_000, capacitySource: 'known', openAir: true, field: 'sandArena' },
      seating: [
        bench({ name: 'Gradins bas', side: 'all', rows: 18, seatsPerRow: 700, firstRowM: 2, baseM: 3 }),
        bench({ name: 'Gradins hauts', side: 'all', rows: 24, seatsPerRow: 850, firstRowM: 18, baseM: 11.5 }),
      ],
    });
    assert.equal(plan.pieces.length, 8);
    assert.equal(plan.seats, 35_000);
    assert.deepEqual(clashes(plan), []);
    // Le bout d’un arc touche le bout du suivant : pas de trou dans l’anneau.
    const ring = placed(plan).slice(0, 4);
    const ends = ring.map((p) => [0, 1].map((u) => {
      const q = standPlanPoint(p.spec, p.zone, u, 4, plan.canvas);
      return [(q.x / 100) * plan.canvas.widthM, (q.y / 100) * plan.canvas.heightM];
    }));
    for (const [i, pair] of ends.entries()) for (const e of pair) {
      const nearest = Math.min(...ends.flatMap((o, j) => (j === i ? [] : o.map((f) => Math.hypot(f[0] - e[0], f[1] - e[1])))));
      assert.ok(nearest < 0.15, `raccord à ${nearest} m`);
    }
    // Les arcades ne montrent que l’étage extérieur.
    assert.deepEqual([...new Set(plan.pieces.filter((p) => p.spec.outside === 'arcade').map((p) => p.block.name))], ['Gradins hauts']);
  });

  it('ouvre les gradins d’Épidaure autour de l’orchestre, dos à la colline', () => {
    const plan = planSeating({
      canvas: { widthM: 120, heightM: 110 },
      venue: { type: 'amphitheatre', capacity: 14_000, capacitySource: 'known', openAir: true, field: 'orchestra' },
      seating: [
        bench({ name: 'Gradins bas', arcDeg: 200, rows: 34, sections: 12, firstRowM: 2 }),
        bench({ name: 'Gradins hauts', arcDeg: 180, rows: 21, sections: 22, firstRowM: 31, baseM: 13 }),
      ],
    });
    assert.equal(plan.seats, 14_000);
    assert.deepEqual(clashes(plan), []);
    // Même centre pour l’orchestre et les deux étages.
    for (const p of plan.pieces) {
      const rad = (p.angleDeg * Math.PI) / 180;
      const cx = p.front.x - Math.sin(rad) * (p.spec.radiusM ?? 0);
      const cy = p.front.y - Math.cos(rad) * (p.spec.radiusM ?? 0);
      const box = plan.field?.box;
      assert.ok(box && Math.abs(cx - ((box.x + box.w / 2) / 100) * plan.canvas.widthM) < 0.02 && Math.abs(cy - ((box.y + box.h / 2) / 100) * plan.canvas.heightM) < 0.02);
    }
    assert.equal(plan.pieces[1].spec.outside, 'hill');
    assert.equal(plan.pieces[0].spec.finish, 'stone');
  });

  it('dessine les pupitres d’un amphi et garde ses sièges réservables', () => {
    const plan = planSeating({
      canvas: { widthM: 24, heightM: 22 }, stage: { x: 30, y: 2, w: 40, h: 14 }, venue: { type: 'amphitheatre', capacity: 420, capacitySource: 'counted' },
      seating: [block({ name: 'Amphi', rows: 16, seatsPerRow: 26, rowDepthM: 0.95, riseM: 0.3, seatType: 'desk' })],
    });
    const [piece] = plan.pieces;
    assert.deepEqual([piece.spec.seating, piece.spec.finish, plan.bookable], ['desk', 'concrete', true]);
    assert.ok(Math.abs(plan.seats - 420) <= 12, `${plan.seats}`);
  });

  it('pose les places d’un banc sur le banc', () => {
    const plan = planSeating({ canvas: { widthM: 40, heightM: 40 }, venue: { type: 'amphitheatre' }, seating: [bench({ rows: 6, seatsPerRow: 30, sections: 2 })], stage });
    const [p] = placed(plan);
    const rows = standSeatRows(p.spec, { ...p.zone, label: 'Bancs' }, plan.canvas, { id, focus: { x: 50, y: 5 } });
    assert.ok(rows.length > 0 && rows.every((r) => (r.benchM ?? 0) > 0.3 && (r.benchM ?? 0) < 0.5));
  });

  it('entoure une scène centrale sans croiser les gradins', () => {
    const plan = planSeating({ canvas: { widthM: 40, heightM: 40 }, venue: { type: 'arena' }, seating: [block({ side: 'all', rows: 8 })], stage: { x: 40, y: 40, w: 20, h: 20 } });
    assert.ok(plan.pieces.length >= 4);
    assert.deepEqual(clashes(plan), []);
  });

  it('garde la tribune du bureau d’un hémicycle, pas celle du public', () => {
    const plan = planSeating({ canvas: { widthM: 36, heightM: 32 }, venue: { type: 'amphitheatre' }, seating: [block({ arcDeg: 180, rows: 10, seatsPerRow: 50, sections: 6, seatType: 'desk' })], stage: { x: 34, y: 3, w: 32, h: 14 } });
    const kept = dropCountedSeating([
      { kind: 'podium', label: 'Tribune du bureau', x: 34, y: 3, w: 32, h: 14 },
      { kind: 'podium', label: 'Tribune nord', x: 34, y: 3, w: 32, h: 14 },
    ], placed(plan), plan.canvas);
    assert.deepEqual(kept.map((k) => k.label), ['Tribune du bureau']);
    // Les bouts de l’hémicycle s’arrêtent avant l’estrade, avec un passage.
    const [p] = placed(plan);
    const bottom = 0.17 * 32 + plan.shift.y;
    for (const u of [0, 1]) assert.ok((standPlanPoint(p.spec, p.zone, u, 0, plan.canvas).y / 100) * plan.canvas.heightM - bottom > 0.9);
  });
});
