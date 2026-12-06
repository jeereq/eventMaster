import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { planOverageItems, planOverageSummary } from './planOverage.ts';

const quota = (usage: Partial<Record<string, number>>, limits: Partial<Record<string, number>>) => ({
  usage: { templates: 0, rooms: 0, services: 0, orgManagers: 1, ...usage },
  limits: { maxTemplates: 10, maxRooms: 2, maxServices: 0, maxOrgManagers: 3, ...limits },
});

describe('dépassement du forfait', () => {
  it('rien à signaler quand tout tient', () => {
    assert.deepEqual(planOverageItems(quota({ rooms: 2 }, {})), []);
    assert.equal(planOverageSummary([]), null);
  });

  it('signale les salles et managers en trop', () => {
    const items = planOverageItems(quota({ rooms: 5, orgManagers: 3 }, { maxOrgManagers: 1 }));
    assert.deepEqual(items.map((i) => i.key), ['rooms', 'orgManagers']);
    assert.match(planOverageSummary(items) ?? '', /5 salles pour 2 incluses, 3 managers pour 1 inclus/);
  });

  it('ignore les quotas illimités', () => {
    assert.deepEqual(planOverageItems(quota({ templates: 20000 }, { maxTemplates: 9999 })), []);
  });
});

describe('targetPlanOverage / downgradeWarning', () => {
  it('signale le surplus du forfait visé', async () => {
    const { targetPlanOverage, downgradeWarning } = await import('./planOverage.ts');
    const usage = { templates: 1, rooms: 5, services: 0, orgManagers: 3 };
    const items = targetPlanOverage(usage, { maxRooms: 2, maxOrgManagers: 3 });
    assert.deepEqual(items.map((i) => i.key), ['rooms']);
    assert.match(downgradeWarning(items) || '', /^Avec ce forfait, vous dépasseriez : 5 salles pour 2 incluses\. Rien ne sera supprimé/);
    assert.equal(downgradeWarning(targetPlanOverage(usage, { maxRooms: 9999 })), null);
  });
});
