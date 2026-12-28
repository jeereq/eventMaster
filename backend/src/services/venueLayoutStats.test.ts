import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeLayoutArea,
  computeLayoutCapacity,
  computeLayoutStats,
} from './venueLayoutStats.ts';
import { calculateBlueprintCapacity } from './roomLayoutService.ts';

describe('capacité d’une disposition', () => {
  it('additionne tables, rangées et chaises libres en retirant les sièges masqués', () => {
    const capacity = computeLayoutCapacity({
      furniture: [
        { kind: 'table', capacity: 10, hiddenSeatIndices: [0, 1] },
        { kind: 'table', capacity: 8 },
        { kind: 'row', seatCount: 12 },
        { kind: 'chair' },
        { kind: 'zone' },
      ],
    });
    assert.equal(capacity, 8 + 8 + 12 + 1);
  });

  it('compte les places d’une tribune de stade, pas celles d’un gradin à rangées', () => {
    const capacity = computeLayoutCapacity({
      furniture: [
        { kind: 'zone', stand: { seats: 3000 } },
        { kind: 'zone', stand: { seats: 0 } },
        { kind: 'zone', stand: { seats: 'beaucoup' } },
        { kind: 'row', seatCount: 20 },
      ],
    });
    assert.equal(capacity, 3020);
  });

  it('compte un fauteuil pour une place et un canapé pour ses assises, pas les autres meubles', () => {
    const canvas = { widthM: 10, heightM: 10 };
    const fixtures = [
      { kind: 'homeFurniture', homeStyle: 'armchair' },
      { kind: 'loungeSofa', label: 'Fauteuil 2 ?', w: 12, h: 9 },
      { kind: 'loungeSofa', label: 'Canapé Lounge', w: 9, h: 9 },
      { kind: 'customElement', customElement: { name: 'Fauteuil royal' } },
      { kind: 'loungeSofa', label: 'Canapé 2 places n° 1', w: 16, h: 9 },
      { kind: 'loungeSofa', label: 'Canapé Lounge', w: 26, h: 9.5 },
      { kind: 'loungeSofa', sofaStyle: 'metalFrame', w: 9, h: 16 },
      { kind: 'homeFurniture', homeStyle: 'bed' },
      { kind: 'customElement', label: 'Fauteuil roulant' },
      { kind: 'column', w: 5, h: 5 },
    ];
    assert.equal(computeLayoutCapacity({ canvas, fixtures, furniture: [{ kind: 'chair' }] }), 12);
    assert.equal(computeLayoutCapacity({ canvas, fixtures }), 11);
    // Le calcul fait à l’enregistrement d’une salle suit la même règle.
    assert.equal(calculateBlueprintCapacity({ canvas, fixtures, furniture: [{ kind: 'chair' }] } as never), 12);
  });

  it('ne descend jamais sous zéro', () => {
    assert.equal(
      computeLayoutCapacity({ furniture: [{ kind: 'table', capacity: 2, hiddenSeatIndices: [0, 1, 2, 3] }] }),
      0,
    );
  });

  it('vaut zéro sans mobilier', () => {
    assert.equal(computeLayoutCapacity({}), 0);
  });
});

describe('surface d’une disposition', () => {
  it('utilise tout le canvas sans contour', () => {
    assert.equal(computeLayoutArea({ canvas: { widthM: 20, heightM: 15 } }), 300);
  });

  it('applique la part du contour et le facteur de forme', () => {
    const rectangle = computeLayoutArea({
      canvas: { widthM: 20, heightM: 10 },
      roomOutline: { shape: 'rectangle', w: 90, h: 90 },
    });
    assert.equal(rectangle, 162);

    const circle = computeLayoutArea({
      canvas: { widthM: 20, heightM: 10 },
      roomOutline: { shape: 'circle', w: 100, h: 100 },
    });
    assert.equal(circle, 118);
  });

  it('additionne les salles d’un bâtiment, sans compter les coins vides ni oublier l’étage', () => {
    const space = { ceilingM: 3 };
    assert.equal(computeLayoutArea({
      canvas: { widthM: 20, heightM: 10 },
      roomOutline: { shape: 'custom', w: 100, h: 100, points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 0, y: 100 }] },
      furniture: [
        { kind: 'zone', w: 50, h: 100, space }, { kind: 'zone', w: 50, h: 50, space }, { kind: 'zone', w: 50, h: 50, space }, { kind: 'zone', w: 10, h: 10 },
      ],
    }), 200);
    // Salles supprimées à la main : reste le contour tracé.
    assert.equal(computeLayoutArea({
      canvas: { widthM: 20, heightM: 10 },
      roomOutline: { shape: 'custom', w: 100, h: 100, points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 50, y: 50 }, { x: 50, y: 100 }, { x: 0, y: 100 }] },
    }), 150);
  });

  it('renvoie null quand les dimensions sont absentes ou invalides', () => {
    assert.equal(computeLayoutArea({}), null);
    assert.equal(computeLayoutArea({ canvas: { widthM: 0, heightM: 10 } }), null);
    assert.equal(computeLayoutArea({ canvas: { widthM: Number.NaN, heightM: 10 } }), null);
  });
});

describe('statistiques d’une disposition', () => {
  it('tolère une valeur qui n’est pas un plan', () => {
    assert.deepEqual(computeLayoutStats(null), { capacityMax: 0, areaM2: null });
    assert.deepEqual(computeLayoutStats('x'), { capacityMax: 0, areaM2: null });
  });

  it('combine capacité et surface', () => {
    assert.deepEqual(
      computeLayoutStats({ canvas: { widthM: 10, heightM: 10 }, furniture: [{ kind: 'row', seatCount: 30 }] }),
      { capacityMax: 30, areaM2: 100 },
    );
  });
});
