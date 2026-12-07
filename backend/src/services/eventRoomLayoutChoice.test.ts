import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mainLayoutSource, mergeFormPlanIntoImportedPlan, parseEventLayoutChoice, withLayoutSource } from './eventRoomLayoutChoice.ts';

describe('disposition choisie pour un événement', () => {
  it('reprend la disposition principale sans choix valide', () => {
    assert.equal(parseEventLayoutChoice(undefined), 'main');
    assert.equal(parseEventLayoutChoice(''), 'main');
    assert.equal(parseEventLayoutChoice('   '), 'main');
    assert.equal(parseEventLayoutChoice(42), 'main');
    assert.equal(parseEventLayoutChoice('a'.repeat(65)), 'main');
    assert.equal(parseEventLayoutChoice('../etc'), 'main');
  });

  it('garde un identifiant de disposition enregistrée', () => {
    assert.equal(parseEventLayoutChoice(' 3f1c2a4e-9b7d-4c1e-8f00-0a1b2c3d4e5f '), '3f1c2a4e-9b7d-4c1e-8f00-0a1b2c3d4e5f');
    assert.equal(parseEventLayoutChoice('main'), 'main');
  });

  it('note l’origine du plan importé', () => {
    const plan = withLayoutSource({ tables: [] }, { id: 'abc', name: 'Cocktail' });
    assert.deepEqual(plan, { tables: [], roomLayoutSource: { id: 'abc', name: 'Cocktail' } });
  });

  it('nomme la principale comme dans l’éditeur', () => {
    assert.deepEqual(mainLayoutSource(null), { id: 'main', name: 'Disposition principale' });
    assert.deepEqual(mainLayoutSource(' Banquet '), { id: 'main', name: 'Banquet' });
  });
});

describe('plan importé et formulaire de l’événement', () => {
  const imported = {
    tables: [
      { id: 't1', sourceFurnitureId: 't1', name: 'Table 1', capacity: 8, rotation: 30, seats: { 0: null } },
      { id: 'r1', sourceFurnitureId: 'r1', name: 'Rangée A', shape: 'arc', capacity: 10, seats: {} },
    ],
    fixtures: [{ id: 'stage1', kind: 'stage' }],
    roomLayoutSource: { id: 'main', name: 'Plan principal' },
  };

  it('garde les tables importées et ne reprend du formulaire que la zone de chaque table', () => {
    const merged = mergeFormPlanIntoImportedPlan(imported, {
      tables: [{ id: 't1', name: 'Table 1', capacity: 8, pricingZoneId: 'vip' }],
      pricingZones: [{ id: 'vip' }],
      neighborSharingPolicy: { mode: 'all' },
    });
    assert.equal(merged.tables.length, 2);
    assert.deepEqual(merged.tables[0], { ...imported.tables[0], pricingZoneId: 'vip' });
    assert.deepEqual(merged.tables[1], imported.tables[1]);
    assert.deepEqual(merged.fixtures, imported.fixtures);
    assert.deepEqual(merged.pricingZones, [{ id: 'vip' }]);
    assert.deepEqual(merged.neighborSharingPolicy, { mode: 'all' });
  });

  it('le formulaire n’écrase pas l’origine ni les éléments du plan importé', () => {
    const merged = mergeFormPlanIntoImportedPlan(imported, {
      roomLayoutSource: { id: 'ancienne', name: 'Ancienne' },
      fixtures: [],
      tables: [],
    });
    assert.deepEqual(merged.roomLayoutSource, imported.roomLayoutSource);
    assert.deepEqual(merged.fixtures, imported.fixtures);
    assert.equal(merged.tables.length, 2);
  });

  it('sans plan dans le formulaire, garde le plan importé tel quel', () => {
    assert.equal(mergeFormPlanIntoImportedPlan(imported, undefined), imported);
    assert.equal(mergeFormPlanIntoImportedPlan(imported, [1, 2]), imported);
  });
});
