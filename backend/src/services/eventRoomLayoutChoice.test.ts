import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mainLayoutSource, parseEventLayoutChoice, withLayoutSource } from './eventRoomLayoutChoice.ts';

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
