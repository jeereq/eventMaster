import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { importedBankGroups, releaseImportedGroups } from './roomImportGroups.ts';
import { ensureBlueprintDefaults, type RoomLayoutBlueprint } from './roomLayoutUtils.ts';

const row = (id: string, tier: number, over = {}) => ({ id, kind: 'row', seatCount: 10, x: 50, y: 20 + tier * 5, tier, rotation: 0, ...over });
const table = (id: string, groupId?: string) => ({ id, kind: 'table', shape: 'round', capacity: 4, x: 30, y: 30, groupId });
/** Ce que prend un clic : l’élément et ceux de son groupe. */
const taken = (items: Array<{ id: string; groupId?: string }>, id: string) => {
  const group = items.find((item) => item.id === id)?.groupId;
  return items.filter((item) => item.id === id || (group && item.groupId === group)).map((item) => item.id);
};

describe('roomImportGroups', () => {
  it('salle déjà importée : cliquer une table ou un canapé ne prend plus que lui', () => {
    const bp = ensureBlueprintDefaults({
      canvas: { widthM: 10, heightM: 10 },
      furniture: [table('t1', 'ai-import-table'), table('t2', 'ai-import-table'), table('t3', 'group-abc'), table('t4', 'group-abc')],
      fixtures: ['c1', 'c2'].map((id) => ({ id, kind: 'loungeSofa', x: 10, y: 10, w: 10, h: 10, groupId: 'ai-import-loungeSofa' })),
    } as unknown as RoomLayoutBlueprint);
    assert.deepEqual(taken(bp.furniture, 't1'), ['t1']);
    assert.deepEqual(taken(bp.fixtures, 'c1'), ['c1']);
    // Un groupe fait à la main n’est pas touché.
    assert.deepEqual(taken(bp.furniture, 't3'), ['t3', 't4']);
  });

  it('rangées à plat : libres ; rangées d’un même gradin : un bloc par orientation', () => {
    assert.equal(importedBankGroups([row('a', 0), row('b', 0)]).size, 0);
    const banks = importedBankGroups([row('a', 0), row('b', 1), row('c', 2), row('d', 1, { rotation: 90 }), row('e', 2, { rotation: 90 }), row('f', 3, { onStand: true })]);
    assert.equal(banks.get('a'), banks.get('c'));
    assert.equal(banks.get('d'), banks.get('e'));
    assert.notEqual(banks.get('a'), banks.get('d'));
    assert.equal(banks.has('f'), false);
  });

  it('tribunes et groupes de l’utilisateur : même liste rendue, sans copie', () => {
    const kept = [table('t1', 'group-abc'), { ...row('r', 1), groupId: 'ai-import-stand-2' }, { id: 'z', kind: 'zone', groupId: 'ai-import-field' }];
    assert.equal(releaseImportedGroups(kept), kept);
    const old = [table('t1', 'ai-import-table')];
    assert.equal(releaseImportedGroups(old), releaseImportedGroups(old));
    assert.equal(releaseImportedGroups(old)[0].groupId, undefined);
  });
});
