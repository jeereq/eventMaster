import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  comparePacks,
  compactFc,
  guestsInBrief,
  parseRoomSide,
  replaceGuestsInBrief,
  roomBriefWithGuests,
  roomFit,
  splitBudget,
  suggestRoomSize,
} from './simulatorInsights.ts';

describe('répartition du budget', () => {
  it('fait toujours 100 % et respecte le budget', () => {
    const parts = splitBudget(8_500_000, [
      { key: 'a', label: 'A', weight: 1 },
      { key: 'b', label: 'B', weight: 1 },
      { key: 'c', label: 'C', weight: 1 },
      { key: 'd', label: 'D', weight: 0 },
    ]);
    assert.equal(parts.length, 3);
    assert.equal(parts.reduce((sum, part) => sum + part.pct, 0), 100);
    assert.ok(Math.abs(parts.reduce((sum, part) => sum + part.amountFc, 0) - 8_500_000) <= 3);
  });

  it('ne montre rien sans budget ou sans besoin', () => {
    assert.deepEqual(splitBudget(0, [{ key: 'a', label: 'A', weight: 1 }]), []);
    assert.deepEqual(splitBudget(100, []), []);
  });
});

describe('comparaison des formules', () => {
  const item = (slug: string, category: string | undefined, categoryLabel: string, estimatedFc: number) =>
    ({ slug, title: slug, category, categoryLabel, estimatedFc });
  const rows = comparePacks([
    { id: 'eco', label: 'Éco', estimatedTotalFc: 0, venue: null, services: [item('dj1', 'DJ', 'DJ', 100), item('c1', 'CATERING', 'Traiteur', 0)] },
    {
      id: 'confort', label: 'Confort', estimatedTotalFc: 0, venue: item('v', undefined, 'Salle', 50),
      services: [item('dj2', 'DJ', 'DJ', 200), item('b1', undefined, 'Boissons', 10), item('b2', undefined, 'Boissons', 20)],
    },
  ]);

  it('met la salle en premier et distingue absent et sur devis', () => {
    assert.equal(rows[0].key, 'venue');
    assert.equal(rows[0].cells[0], null);
    const catering = rows.find((row) => row.key === 'CATERING');
    assert.equal(catering?.cells[0]?.amountFc, 0);
    assert.equal(catering?.cells[1], null);
  });

  it('additionne les lignes d’un même poste', () => {
    assert.equal(rows.find((row) => row.label === 'Boissons')?.cells[1]?.amountFc, 30);
  });

  it('abrège les montants', () => {
    assert.equal(compactFc(2_100_000), '2,1\u00a0M');
    assert.equal(compactFc(999_900), '1\u00a0M');
    assert.equal(compactFc(480_000), '480\u00a0k');
  });
});

describe('taille de salle', () => {
  it('conseille une salle confortable à tout effectif', () => {
    for (const type of ['BANQUET', 'CONFERENCE', 'AMPHITHEATER', 'TENT', 'SIMPLE']) {
      for (const guests of [10, 50, 100, 150, 333, 500, 1000]) {
        const size = suggestRoomSize(type, guests);
        assert.equal(roomFit(type, guests, size.widthM, size.heightM).status, 'good', `${type} ${guests}`);
      }
    }
  });

  it('signale une salle trop petite', () => {
    assert.deepEqual(roomFit('BANQUET', 200, 12, 10), { areaM2: 120, maxGuests: 100, comfortGuests: 48, status: 'over' });
    assert.equal(roomFit('BANQUET', 80, 12, 10).status, 'tight');
  });

  it('lit la virgule et refuse les valeurs hors limites', () => {
    assert.equal(parseRoomSide('12,5'), 12.5);
    assert.equal(parseRoomSide(''), null);
    assert.equal(parseRoomSide('3'), null);
    assert.equal(parseRoomSide('120'), null);
  });
});

describe('invités dans la description', () => {
  it('ignore les places par table', () => {
    assert.equal(guestsInBrief('10 tables de 8 places'), null);
    assert.equal(guestsInBrief('Gala 80 personnes, tables rondes de 8 places'), 80);
    assert.equal(guestsInBrief('Conférence 120 places'), 120);
    assert.equal(guestsInBrief('Banquet for 180 guests, honor table (12 seats)'), 180);
  });

  it('remplace seulement le total', () => {
    assert.equal(
      replaceGuestsInBrief('Gala 80 personnes, tables de 8 places', 150),
      'Gala 150 personnes, tables de 8 places',
    );
  });

  it('complète la description envoyée', () => {
    assert.equal(roomBriefWithGuests('', 100, 'Banquet'), 'Banquet pour 100 personnes, disposition harmonieuse.');
    assert.equal(roomBriefWithGuests('Mariage chic.', 100, 'Banquet'), 'Mariage chic, prévu pour 100 personnes.');
  });
});
