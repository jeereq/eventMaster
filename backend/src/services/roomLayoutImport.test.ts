import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  blueprintToTablePlan,
  mergeBlueprintIntoTablePlan,
  replaceTablePlanFromBlueprint,
  type RoomLayoutBlueprint,
} from './roomLayoutService.ts';

const table = (id: string, capacity = 8) => ({
  id,
  kind: 'table' as const,
  name: id,
  shape: 'round' as const,
  capacity,
  chairType: 'CHIAVARI' as const,
  x: 10,
  y: 10,
});

/** Plan tel que l'éditeur peut l'enregistrer : métadonnées et décor sont facultatifs. */
const bareBlueprint = (furniture: unknown[]) =>
  ({ version: 1, roomType: 'BANQUET', canvas: { widthM: 12, heightM: 10 }, furniture }) as unknown as RoomLayoutBlueprint;

describe('import du plan d’une salle dans le plan de table', () => {
  it('importe une salle dont le plan n’a ni métadonnées ni décor', () => {
    const plan = blueprintToTablePlan(bareBlueprint([table('t1'), table('t2', 6)]));
    assert.equal(plan.tables.length, 2);
    assert.deepEqual(plan.fixtures, []);
    assert.equal(plan.depthView, false);
    assert.ok(plan.importedAt);
  });

  it('date l’import d’une salle sans mobilier pour recharger le plan de l’événement', () => {
    const plan = blueprintToTablePlan({
      ...bareBlueprint([]),
      fixtures: [{ id: 's', kind: 'stage', x: 0, y: 0, w: 10, h: 5 }],
      metadata: { totalSeats: 0, floorType: 'marble' },
    } as RoomLayoutBlueprint);
    assert.equal(plan.tables.length, 0);
    assert.equal(plan.fixtures.length, 1);
    assert.equal(plan.floorType, 'marble');
    assert.ok(plan.importedAt);
  });

  it('garde places, zones tarifaires et réglages de l’événement en mettant à jour', () => {
    const existing = {
      tables: [
        { id: 'evt-1', sourceFurnitureId: 't1', capacity: 8, seats: { 0: 'g1', 3: 'g2' }, pricingZoneId: 'vip' },
        { id: 'evt-2', sourceFurnitureId: 't2', capacity: 8, pricingZoneId: 'standard' },
        { id: 'manuelle', capacity: 4, seats: { 0: 'g3' } },
      ],
      pricingZones: [{ id: 'vip', name: 'VIP', price: 50 }],
      neighborSharingPolicy: { mode: 'full' },
      lightingPreset: 'gala',
    };
    const merged = mergeBlueprintIntoTablePlan(existing, bareBlueprint([table('t1'), table('t2')])) as any;
    assert.equal(merged.tables.length, 3);
    assert.equal(merged.tables[0].id, 'evt-1');
    assert.equal(merged.tables[0].seats[3], 'g2');
    assert.equal(merged.tables[0].pricingZoneId, 'vip');
    assert.equal(merged.tables[1].id, 'evt-2');
    assert.equal(merged.tables[1].pricingZoneId, 'standard');
    assert.equal(merged.tables[2].id, 'manuelle');
    assert.deepEqual(merged.pricingZones, existing.pricingZones);
    assert.deepEqual(merged.neighborSharingPolicy, existing.neighborSharingPolicy);
    assert.equal(merged.lightingPreset, 'gala');
  });

  it('repart d’un plan vide sans perdre les zones tarifaires', () => {
    const existing = {
      tables: [{ id: 'evt-1', sourceFurnitureId: 't1', capacity: 8, seats: { 0: 'g1' }, pricingZoneId: 'vip' }],
      pricingZones: [{ id: 'vip', name: 'VIP', price: 50 }],
    };
    const plan = replaceTablePlanFromBlueprint(existing, bareBlueprint([table('t1')])) as any;
    assert.equal(plan.tables.length, 1);
    assert.equal(plan.tables[0].seats[0], null);
    assert.equal(plan.tables[0].pricingZoneId, 'vip');
    assert.deepEqual(plan.pricingZones, existing.pricingZones);
  });

  it('ignore les entrées illisibles d’un ancien plan', () => {
    const merged = mergeBlueprintIntoTablePlan({ tables: [null, 'x'] } as any, bareBlueprint([table('t1')]));
    assert.equal(merged.tables.length, 1);
  });
});
