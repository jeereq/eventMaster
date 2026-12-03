import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { applyCinemaZones, parseCinemaZones, rezoneSessionPlan, samePlanTables, seatRowsFromTables, zonesFromSessionPlan } from './cinemaZones.ts';

const tables = [
  { id: 'r2', name: 'B', x: 10, y: 20, capacity: 12 },
  { id: 'r1', name: 'A', x: 10, y: 10, capacity: 10 },
  { id: 'c1', name: 'Siège', x: 5, y: 30, capacity: 1 },
  { id: 'c2', name: 'Siège', x: 8, y: 30.5, capacity: 1 },
  { id: 'deco', name: 'Plante', x: 0, y: 0, capacity: 0 },
];

describe('cinemaZones', () => {
  it('regroupe les rangées de l’écran vers le fond', () => {
    const rows = seatRowsFromTables(tables);
    assert.deepEqual(
      rows.map((r) => [r.label, r.seats, r.tableIds]),
      [
        ['A', 10, ['r1']],
        ['B', 12, ['r2']],
        ['Rangée 3', 2, ['c1', 'c2']],
      ],
    );
  });

  it('valide les zones et affecte chaque rangée', () => {
    const zones = [
      { id: 'std', name: 'Standard', priceFc: 8000 },
      { id: 'vip', name: 'Confort', priceFc: 15000 },
    ];
    const ok = parseCinemaZones(zones, { r2: 'vip', c1: 'vip', c2: 'nope' }, tables);
    assert.ok(ok.ok);
    if (ok.ok) {
      assert.equal(ok.tableZones.r1, 'std');
      assert.equal(ok.tableZones.r2, 'vip');
      assert.equal(ok.tableZones.c2, 'std');
      assert.equal(ok.zones[1].color.startsWith('#'), true);
    }
    assert.equal(parseCinemaZones([zones[0]], {}, tables).ok, false);
    assert.equal(parseCinemaZones([zones[0], { id: 'x', name: 'X', priceFc: 0 }], {}, tables).ok, false);
    assert.equal(parseCinemaZones([zones[0], { id: 'x', name: '', priceFc: 5 }], {}, tables).ok, false);
    // Une zone sans aucune rangée est refusée.
    assert.equal(parseCinemaZones(zones, {}, tables).ok, false);
  });

  it('écrit les zones dans le plan et les relit', () => {
    const zones = [
      { id: 'std', name: 'Standard', priceFc: 8000, color: '#2563eb' },
      { id: 'vip', name: 'Confort', priceFc: 15000, color: '#d97706' },
    ];
    const plan = applyCinemaZones({ tables: [{ id: 'r1' }, { id: 'r2' }] }, zones, { r1: 'std', r2: 'vip' });
    assert.equal(plan.pricingZones.length, 2);
    assert.deepEqual(plan.tables, [{ id: 'r1', pricingZoneId: 'std' }, { id: 'r2', pricingZoneId: 'vip' }]);
    const back = zonesFromSessionPlan(plan);
    assert.deepEqual(back?.tableZones, { r1: 'std', r2: 'vip' });
    assert.equal(zonesFromSessionPlan({ tables: [] }), null);
  });

  it('change la grille d’une séance déjà créée sans toucher aux sièges pris', () => {
    const zones = [
      { id: 'std', name: 'Standard', priceFc: 8000, color: '#2563eb' },
      { id: 'vip', name: 'Confort', priceFc: 15000, color: '#d97706' },
    ];
    const session = {
      roomName: 'Salle 1',
      pricingZones: zones,
      tables: [
        { id: 'r1', name: 'A', x: 50, y: 10, capacity: 2, pricingZoneId: 'std', seats: { 0: 'guest-1', 1: null } },
        { id: 'r2', name: 'B', x: 50, y: 20, capacity: 2, pricingZoneId: 'vip', seats: { 0: null, 1: null } },
      ],
    };
    const next = rezoneSessionPlan(
      session,
      [
        { id: 'std', name: 'Standard', priceFc: 6000, color: '#2563eb' },
        { id: 'vip', name: 'Confort', priceFc: 20000, color: '#d97706' },
      ],
      { r1: 'vip', r2: 'std' },
    );
    assert.ok(next.ok);
    if (next.ok) {
      assert.equal(next.minPriceFc, 6000);
      assert.equal(next.plan.roomName, 'Salle 1');
      const back = zonesFromSessionPlan(next.plan);
      assert.deepEqual(back?.tableZones, { r1: 'vip', r2: 'std' });
      assert.deepEqual(back?.zones.map((z) => z.priceFc), [6000, 20000]);
      const t1 = (next.plan.tables as Array<{ id: string; seats: Record<string, string | null> }>)[0];
      assert.equal(t1.seats[0], 'guest-1');
    }
    // Le plan de départ n'est pas modifié.
    assert.equal(session.tables[0].pricingZoneId, 'std');
    assert.equal(rezoneSessionPlan(session, [zones[0]], {}).ok, false);
    assert.equal(rezoneSessionPlan(null, zones, {}).ok, false);
  });

  it('reconnaît deux séances sur le même plan', () => {
    assert.equal(samePlanTables({ tables: [{ id: 'a' }, { id: 'b' }] }, { tables: [{ id: 'b' }, { id: 'a' }] }), true);
    assert.equal(samePlanTables({ tables: [{ id: 'a' }] }, { tables: [{ id: 'a' }, { id: 'c' }] }), false);
    assert.equal(samePlanTables({ tables: [] }, { tables: [] }), false);
  });
});
