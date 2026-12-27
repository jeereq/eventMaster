import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  benchHeightM, benchSpanM, normalizeStand, placeStand, standAisles, standCapacity, standExtentM, standFrame, standOutline,
  standPlanLines, standPlanPoint, standRowY, standSeats, standSectionSeats, standSectionSpan, standTopM,
} from './roomStands.ts';

const canvas = { widthM: 40, heightM: 50 };
const straight = normalizeStand({ shape: 'straight', lengthM: 20, rows: 10, rowDepthM: 0.9, riseM: 0.3, baseM: 1, sections: 2, aisleM: 1.2 });
const arc = normalizeStand({ shape: 'arc', radiusM: 15, sweepDeg: 60, rows: 10, rowDepthM: 0.9, riseM: 0.3, sections: 3, aisleM: 1.2 });

describe('tribunes et gradins', () => {
  it('complète et borne un plan enregistré incomplet', () => {
    const s = normalizeStand({ shape: 'arc', rows: 900, riseM: 9, sections: 0, seats: Number.NaN });
    assert.equal(s.rows, 90);
    assert.equal(s.riseM, 0.7);
    assert.equal(s.sections, 1);
    assert.equal(s.seats, 0);
    assert.ok(s.radiusM && s.sweepDeg);
    assert.equal(normalizeStand(null).shape, 'straight');
  });

  it('monte d’une marche par rang', () => {
    assert.equal(standRowY(straight, 0), 1);
    assert.ok(Math.abs(standTopM(straight) - 3.7) < 1e-9);
  });

  it('déduit les escaliers du nombre de places', () => {
    assert.equal(standAisles(straight), 1);
    assert.equal(standAisles(normalizeStand({ shape: 'arc', sweepDeg: 360, sections: 8 })), 8);
    // (20 m − 1,2 m) / 2 blocs / 0,5 m = 18 places.
    assert.equal(standSectionSeats(straight, 0), 18);
    assert.equal(standCapacity(straight), 360);
  });

  it('offre plus de places aux rangs du fond quand le gradin est courbe', () => {
    assert.ok(standSectionSeats(arc, 9) > standSectionSeats(arc, 0));
  });

  it('laisse l’escalier entre deux blocs', () => {
    const [, end] = standSectionSpan(straight, 0, 20);
    const [start] = standSectionSpan(straight, 1, 20);
    assert.ok(Math.abs((start - end) * 20 - 1.2) < 1e-6);
  });

  it('pose le nez du premier rang où on le demande, dans les quatre directions', () => {
    for (const spec of [straight, arc]) {
      for (const angle of [0, 90, 180, -90, 35]) {
        const zone = placeStand(spec, { x: 18, y: 20 }, angle, canvas);
        const nose = standPlanPoint(spec, zone, 0.5, 0, canvas);
        assert.ok(Math.abs((nose.x / 100) * 40 - 18) < 0.02 && Math.abs((nose.y / 100) * 50 - 20) < 0.02, `${spec.shape} ${angle}`);
        // Le dernier rang s’éloigne dans la direction demandée : 0 = vers le bas, 90 = vers la droite.
        const back = standPlanPoint(spec, zone, 0.5, 9, canvas);
        const dx = ((back.x - nose.x) / 100) * 40;
        const dy = ((back.y - nose.y) / 100) * 50;
        assert.ok(Math.abs(dx - 9 * Math.sin((angle * Math.PI) / 180)) < 0.02);
        assert.ok(Math.abs(dy - 9 * Math.cos((angle * Math.PI) / 180)) < 0.02);
      }
    }
  });

  it('mesure la vraie emprise d’un gradin tourné', () => {
    const e = standExtentM(straight, placeStand(straight, { x: 10, y: 25 }, 90, canvas), canvas);
    assert.ok(Math.abs(e.x0 - 10) < 0.02 && Math.abs(e.x1 - 19) < 0.02);
    assert.ok(Math.abs(e.y1 - e.y0 - 20) < 0.02);
  });

  it('tient dans son emprise et trace rangs et escaliers', () => {
    const f = standFrame(arc);
    for (const [x, z] of standOutline(arc)) {
      assert.ok(Math.abs(x) <= f.widthM / 2 + 1e-6 && Math.abs(z) <= f.depthM / 2 + 1e-6);
    }
    const lines = standPlanLines(arc);
    assert.equal(lines.rows.length, 9);
    assert.equal(lines.aisles.length, 2);
  });

  it('ne compte que les places dessinées par la tribune', () => {
    assert.equal(standSeats({ kind: 'zone', stand: { seats: 1200 } }), 1200);
    assert.equal(standSeats({ kind: 'zone', stand: { seats: 0 } }), 0);
    assert.equal(standSeats({ kind: 'zone' }), 0);
    assert.equal(standSeats({ kind: 'table', stand: { seats: 5 } }), 0);
  });
});

describe('bancs et pupitres', () => {
  it('garde les réglages connus et oublie les autres', () => {
    const s = normalizeStand({ ...arc, finish: 'stone', seating: 'bench', outside: 'hill' });
    assert.deepEqual([s.finish, s.seating, s.outside], ['stone', 'bench', 'hill']);
    const odd = normalizeStand({ ...arc, finish: 'or' as never, seating: 'trône' as never, outside: 'douves' as never });
    assert.ok(odd.finish !== ('or' as never) && !odd.seating && !odd.outside);
  });

  it('serre davantage sur un banc que sur des sièges, et le tient dans la marche', () => {
    const bench = normalizeStand({ ...arc, seating: 'bench' });
    assert.ok(standCapacity(bench) > standCapacity(arc));
    const [from, to] = benchSpanM(bench);
    assert.ok(from > 0 && to < bench.rowDepthM && to - from > 0.3);
    assert.ok(benchHeightM(bench) >= 0.34 && benchHeightM(bench) <= 0.46);
  });
});
