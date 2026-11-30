import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { applyCinemaZones, parseCinemaZones, seatRowsFromTables, zonesFromSessionPlan } from './cinemaZones.ts';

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
});
