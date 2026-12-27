import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { armchairSeats, isArmchair } from './roomArmchairs.ts';
import { calculateBlueprintCapacity, refreshBlueprintMetadata, type RoomLayoutBlueprint } from './roomLayoutUtils.ts';
import { showcasePlanFacts } from './showcasePlanCatalog.ts';

const canvas = { widthM: 10, heightM: 10 };
const plan = {
  version: 1,
  roomType: 'SIMPLE',
  canvas,
  metadata: { totalSeats: 0 },
  furniture: [{ id: 't', kind: 'table', capacity: 4 }, { id: 'c', kind: 'chair' }],
  fixtures: [
    { id: 'a', kind: 'homeFurniture', homeStyle: 'armchair', x: 0, y: 0, w: 8, h: 8 },
    { id: 'b', kind: 'loungeSofa', label: 'Fauteuil', x: 0, y: 0, w: 12, h: 9 },
    { id: 'd', kind: 'column', x: 0, y: 0, w: 5, h: 5 },
  ],
} as unknown as RoomLayoutBlueprint;

describe('fauteuils comptés comme places', () => {
  it('fauteuil du catalogue, importé d’une vidéo ou créé à la main', () => {
    assert.equal(isArmchair({ kind: 'homeFurniture', homeStyle: 'armchair' }, canvas), true);
    assert.equal(isArmchair({ kind: 'loungeSofa', label: 'Fauteuil 2 ?', w: 9, h: 9 }, canvas), true);
    assert.equal(isArmchair({ kind: 'loungeSofa', label: 'Canapé Lounge', w: 9, h: 9 }, canvas), true);
    assert.equal(isArmchair({ kind: 'customElement', label: '', customElement: { name: 'Fauteuil royal' } }, canvas), true);
  });

  it('ni un canapé, ni un autre meuble, ni un fauteuil roulant', () => {
    assert.equal(isArmchair({ kind: 'loungeSofa', label: 'Canapé 2 places', w: 16, h: 9 }, canvas), false);
    assert.equal(isArmchair({ kind: 'homeFurniture', homeStyle: 'bed', label: 'Fauteuil' }, canvas), false);
    assert.equal(isArmchair({ kind: 'customElement', label: 'Fauteuil roulant' }, canvas), false);
    assert.equal(isArmchair({ kind: 'column', w: 5, h: 5 }, canvas), false);
    assert.equal(armchairSeats(null), 0);
  });

  it('s’ajoutent aux tables et aux chaises, partout pareil', () => {
    assert.equal(calculateBlueprintCapacity(plan), 7);
    assert.equal(refreshBlueprintMetadata(plan).metadata.totalSeats, 7);
    assert.equal(showcasePlanFacts({ id: 'x', name: 'x', blueprint: plan } as never).seats, 7);
  });
});
