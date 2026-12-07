import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  copyName,
  countByCategory,
  filterShowcasePlans,
  moveShowcasePlan,
  showcasePlanFacts,
} from './showcasePlanCatalog.ts';

const banquet = {
  id: 'a',
  name: 'Salle de fête',
  category: 'banquet',
  order: 1,
  blueprint: {
    canvas: { widthM: 24, heightM: 18 },
    roomOutline: { shape: 'octagon' },
    furniture: [
      { kind: 'table', capacity: 10, hiddenSeatIndices: [0, 1] },
      { kind: 'table', capacity: 8 },
      { kind: 'zone' },
    ],
  },
};
const conference = {
  id: 'b',
  name: 'Conférence standard',
  description: 'Rangées face à la scène',
  category: 'pro',
  order: 2,
  isPublished: false,
  blueprint: { canvas: { widthM: 18, heightM: 12 }, furniture: [{ kind: 'row', seatCount: 60 }, { kind: 'row', seatCount: 60 }, { kind: 'chair' }] },
};
const cocktail = { id: 'c', name: 'Cocktail', category: 'cocktail', order: 3, blueprint: null };

describe('showcasePlanFacts', () => {
  it('compte places, tables, rangées et surface', () => {
    assert.deepEqual(showcasePlanFacts(banquet), {
      seats: 16, tables: 2, rows: 0, widthM: 24, heightM: 18, areaM2: 432, shape: 'octagon', shapeLabel: 'Octogonale',
    });
    const conf = showcasePlanFacts(conference);
    assert.equal(conf.seats, 121);
    assert.equal(conf.rows, 2);
    assert.equal(showcasePlanFacts(cocktail).seats, 0);
  });
});

describe('filterShowcasePlans', () => {
  const all = [banquet, conference, cocktail];
  it('cherche sans tenir compte des accents ni de la casse', () => {
    assert.deepEqual(filterShowcasePlans(all, { query: 'FETE' }).map((p) => p.id), ['a']);
    assert.deepEqual(filterShowcasePlans(all, { query: 'scène rangées' }).map((p) => p.id), ['b']);
    assert.deepEqual(filterShowcasePlans(all, { query: 'entreprise' }).map((p) => p.id), ['b']);
  });
  it('filtre par catégorie, taille et publication', () => {
    assert.deepEqual(filterShowcasePlans(all, { category: 'pro' }).map((p) => p.id), ['b']);
    assert.deepEqual(filterShowcasePlans(all, { capacity: 'small' }).map((p) => p.id), ['a', 'c']);
    assert.deepEqual(filterShowcasePlans(all, { capacity: 'large' }).map((p) => p.id), []);
    assert.deepEqual(filterShowcasePlans(all, { capacity: 'medium' }).map((p) => p.id), ['b']);
    assert.deepEqual(filterShowcasePlans(all, { publication: 'hidden' }).map((p) => p.id), ['b']);
    assert.deepEqual(filterShowcasePlans(all, { publication: 'published' }).map((p) => p.id), ['a', 'c']);
  });
});

describe('ordre et copies', () => {
  it('déplace un modèle et renumérote', () => {
    const moved = moveShowcasePlan([banquet, conference, cocktail], 'c', -1);
    assert.deepEqual(moved.map((p) => [p.id, p.order]), [['a', 1], ['c', 2], ['b', 3]]);
    assert.deepEqual(moveShowcasePlan([banquet, conference], 'a', -1).map((p) => p.id), ['a', 'b']);
  });
  it('compte par catégorie', () => {
    assert.deepEqual(countByCategory([banquet, conference, { name: 'x' }]), { all: 3, banquet: 1, pro: 1, other: 1 });
  });
  it('donne un nom libre à la copie', () => {
    assert.equal(copyName('Banquet', []), 'Banquet (copie)');
    assert.equal(copyName('Banquet', ['Banquet (copie)']), 'Banquet (copie 2)');
    assert.equal(copyName('Banquet (copie)', ['Banquet (copie)']), 'Banquet (copie 2)');
  });
});
