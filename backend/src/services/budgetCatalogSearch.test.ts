import assert from 'node:assert/strict';
import test from 'node:test';
import {
  foldText,
  keywordHits,
  mergeBySlug,
  parseBudgetWishes,
  placeMatches,
  serviceRelevance,
  stemWord,
  targetCategories,
} from './budgetCatalogSearch.ts';

test('les textes se comparent sans accents, majuscules ni tirets', () => {
  assert.equal(foldText('  Ngaliéma — Q.  Mbinza-Pigeon '), 'ngaliema — q mbinza pigeon');
  assert.equal(foldText('L’Shi'), 'l shi');
  assert.equal(foldText(null), '');
});

test('le quartier correspond malgré les accents et les espaces', () => {
  assert.equal(placeMatches('Ma Campagne', 'Macampagne'), true);
  assert.equal(placeMatches('Quartier Ngaliéma', 'ngaliema'), true);
  assert.equal(placeMatches('Binza', 'Binza Delvaux'), true);
  assert.equal(placeMatches('Kintambo', 'Gombe'), false);
  assert.equal(placeMatches(null, 'Gombe'), false);
  assert.equal(placeMatches('Gombe', ''), false);
});

test('le pluriel simple est ramené au singulier', () => {
  assert.equal(stemWord('chaises'), 'chaise');
  assert.equal(stemWord('gateaux'), 'gateau');
  assert.equal(stemWord('chapiteaux'), 'chapiteau');
  assert.equal(stemWord('bus'), 'bus');
  assert.equal(stemWord('sans'), 'sans');
});

test('les envies écrites librement donnent les catégories', () => {
  const wishes = parseBudgetWishes('Mariage chic avec un DJ, des chaises Chiavari, une tente et un photographe. Décoration dorée.');
  for (const id of ['DJ', 'RENTAL_CHAIRS', 'RENTAL_TENT', 'PHOTOGRAPHY', 'DECORATION']) {
    assert.ok(wishes.categories.includes(id), id);
  }
  assert.ok(wishes.keywords.includes('mariage'));
  assert.ok(wishes.keywords.includes('doree'));
  assert.ok(!wishes.keywords.includes('avec'));
});

test('« sans DJ » et « pas de tente » écartent la catégorie', () => {
  const wishes = parseBudgetWishes('Anniversaire sans DJ, pas de tente, mais un traiteur');
  assert.deepEqual(wishes.excluded.sort(), ['DJ', 'RENTAL_TENT']);
  assert.deepEqual(wishes.categories, ['CATERING']);
});

test('l’expression la plus longue l’emporte sur le mot seul', () => {
  const wishes = parseBudgetWishes('chemins de table dorés');
  assert.deepEqual(wishes.categories, ['RENTAL_TABLEWARE']);
});

test('les mots-clés se retrouvent dans le titre ou la description', () => {
  assert.equal(keywordHits(['Décoration de mariage', 'Thème doré et blanc'], ['mariage', 'doree', 'piscine']), 1);
  assert.equal(keywordHits(['Décor doré'], ['dore']), 1);
  assert.equal(keywordHits([], ['mariage']), 0);
});

test('une catégorie cochée ou demandée passe devant la proximité', () => {
  const wishes = parseBudgetWishes('un photographe pour un mariage');
  const base = { texts: ['Photos de mariage'], checkedCategories: ['DJ'], wishes };
  const dj = serviceRelevance({ ...base, category: 'DJ', place: 0 });
  const photo = serviceRelevance({ ...base, category: 'PHOTOGRAPHY', place: 0 });
  const nearby = serviceRelevance({ ...base, texts: [], category: 'SECURITY', place: 70 });
  assert.ok(dj > nearby);
  assert.ok(photo > nearby);
  const refused = serviceRelevance({ ...base, checkedCategories: [], category: 'DJ', place: 0, wishes: parseBudgetWishes('sans dj') });
  assert.ok(refused < 0);
});

test('les catégories ciblées suivent les cases cochées puis les envies', () => {
  assert.deepEqual(targetCategories(['CATERING'], parseBudgetWishes('un traiteur et une tente, sans sono')), ['CATERING', 'RENTAL_TENT']);
  // Une case cochée l’emporte sur le texte.
  assert.deepEqual(targetCategories(['DJ'], parseBudgetWishes('sans DJ')), ['DJ']);
});

test('la fusion garde une seule fiche par slug', () => {
  assert.deepEqual(mergeBySlug([{ slug: 'a', n: 1 }], [{ slug: 'a', n: 2 }, { slug: 'b', n: 3 }]), [{ slug: 'a', n: 1 }, { slug: 'b', n: 3 }]);
});

test('une faute de frappe dans un métier est comprise', () => {
  const wishes = parseBudgetWishes('un trateur, un fotographe et de la vaiselle, sans decorration');
  assert.deepEqual([...wishes.categories].sort(), ['CATERING', 'PHOTOGRAPHY', 'RENTAL_TABLEWARE']);
  assert.deepEqual(wishes.excluded, ['DECORATION']);
});

test('un mot proche mais différent ne devient pas un métier', () => {
  assert.deepEqual(parseBudgetWishes('Grand banquet au bord du fleuve, budget serré, ambiance chaleureuse, couleurs dorées').categories, []);
});
