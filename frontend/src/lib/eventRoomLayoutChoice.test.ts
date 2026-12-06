import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { eventLayoutSourceId, hasEventLayoutChoice, initialEventLayoutId, type EventRoomLayoutOption } from './eventRoomLayoutChoice.ts';

const option = (id: string, isMain = false): EventRoomLayoutOption => ({
  id, name: id, capacityMax: null, areaM2: null, thumbnailUrl: null, isMain,
});

describe('disposition à importer dans un événement', () => {
  const options = [option('main', true), option('cocktail'), option('theatre')];

  it('présélectionne la disposition déjà importée', () => {
    assert.equal(initialEventLayoutId(options, 'theatre'), 'theatre');
  });

  it('revient à la principale si la disposition a été supprimée', () => {
    assert.equal(initialEventLayoutId(options, 'disparue'), 'main');
    assert.equal(initialEventLayoutId(options, null), 'main');
  });

  it('prend la première disposition quand la salle n’a pas de plan principal', () => {
    assert.equal(initialEventLayoutId([option('cocktail')], null), 'cocktail');
  });

  it('lit l’origine notée dans le plan de l’événement', () => {
    assert.equal(eventLayoutSourceId({ roomLayoutSource: { id: 'cocktail', name: 'Cocktail' } }), 'cocktail');
    assert.equal(eventLayoutSourceId({ tables: [] }), null);
    assert.equal(eventLayoutSourceId(null), null);
  });

  it('ne propose un choix qu’à partir de deux dispositions', () => {
    assert.equal(hasEventLayoutChoice([option('main', true)]), false);
    assert.equal(hasEventLayoutChoice(options), true);
  });
});
