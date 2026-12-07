import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getDefaultPlans, applyAccountKindToPlan } from '../config/plansConfig.ts';
import {
  activeQuotaRefusal,
  draftQuotaRefusal,
  featureRefusal,
  hasRoomFor,
  parseDraftFlag,
  suggestPlanFor,
} from './templateDraftPolicy.ts';

const plans = getDefaultPlans();

describe('limites de brouillons par forfait', () => {
  it('chaque forfait déclare une limite de brouillons', () => {
    for (const [key, plan] of Object.entries(plans)) {
      assert.equal(typeof plan.maxTemplateDrafts, 'number', key);
    }
  });

  it('les forfaits organisateurs payants ont au moins autant de brouillons que de modèles utilisables', () => {
    for (const key of ['STANDARD', 'PREMIUM_1', 'PREMIUM_2', 'AGENCY', 'ENTERPRISE_1', 'ENTERPRISE_2'] as const) {
      assert.ok(plans[key].maxTemplateDrafts >= plans[key].maxTemplates, key);
    }
  });

  it('les forfaits catalogue et les comptes clients n’ont pas de brouillons', () => {
    assert.equal(plans.VENUE.maxTemplateDrafts, 0);
    assert.equal(plans.SERVICE.maxTemplateDrafts, 0);
    assert.equal(plans.CATALOG.maxTemplateDrafts, 0);
    assert.equal(applyAccountKindToPlan(plans.PREMIUM_1, 'CLIENT').maxTemplateDrafts, 0);
    assert.equal(applyAccountKindToPlan(plans.PREMIUM_1, 'VENDOR').maxTemplateDrafts, 0);
  });
});

describe('parseDraftFlag', () => {
  it('ne vaut brouillon que pour true', () => {
    assert.equal(parseDraftFlag(true), true);
    assert.equal(parseDraftFlag('true'), true);
    assert.equal(parseDraftFlag(false), false);
    assert.equal(parseDraftFlag('1'), false);
    assert.equal(parseDraftFlag(undefined), undefined);
  });
});

describe('hasRoomFor', () => {
  it('respecte le seuil illimité et le zéro', () => {
    assert.equal(hasRoomFor(5000, 9999), true);
    assert.equal(hasRoomFor(0, 0), false);
    assert.equal(hasRoomFor(4, 5), true);
    assert.equal(hasRoomFor(5, 5), false);
  });
});

describe('suggestPlanFor', () => {
  it('propose le forfait le moins cher de la même famille', () => {
    const hint = suggestPlanFor('STANDARD', 'ORGANIZER', plans, (p) => p.maxTemplates > 5);
    assert.equal(hint?.planKey, 'PREMIUM_1');
    assert.equal(hint?.planName, plans.PREMIUM_1.name);
    assert.equal(hint?.href, '/dashboard/billing?plan=PREMIUM_1');
  });

  it('ne propose pas un forfait Cinéma à un organisateur', () => {
    const hint = suggestPlanFor('PREMIUM_2', 'ORGANIZER', plans, (p) => p.maxTemplates > 10);
    assert.equal(hint?.planKey, 'AGENCY');
  });

  it('renvoie null si aucun forfait ne convient', () => {
    assert.equal(suggestPlanFor('FREE', 'ORGANIZER', plans, () => false), null);
  });
});

describe('refus de quota', () => {
  it('quota de modèles utilisables plein : propose le brouillon et le forfait supérieur', () => {
    const refusal = activeQuotaRefusal({
      planKey: 'PREMIUM_1',
      accountKind: 'ORGANIZER',
      limits: plans.PREMIUM_1,
      usage: { templates: 8, templateDrafts: 0 },
      plans,
    });
    assert.ok(refusal);
    assert.equal(refusal.code, 'PLAN_UPGRADE_REQUIRED');
    assert.equal(refusal.canSaveAsDraft, true);
    assert.equal(refusal.upgrade?.planKey, 'PREMIUM_2');
    assert.match(refusal.error, /8\/8/);
    assert.match(refusal.error, /Premium Plus/);
    assert.match(refusal.error, /brouillon/);
  });

  it('quota non atteint : aucun refus', () => {
    assert.equal(
      activeQuotaRefusal({ planKey: 'PREMIUM_1', limits: plans.PREMIUM_1, usage: { templates: 3, templateDrafts: 0 }, plans }),
      null,
    );
  });

  it('brouillons pleins : indique le forfait qui en donne plus', () => {
    const refusal = draftQuotaRefusal({
      planKey: 'STANDARD',
      accountKind: 'ORGANIZER',
      limits: plans.STANDARD,
      usage: { templates: 0, templateDrafts: plans.STANDARD.maxTemplateDrafts },
      plans,
    });
    assert.ok(refusal);
    assert.equal(refusal.canSaveAsDraft, false);
    assert.ok(refusal.upgrade);
    assert.ok(plans[refusal.upgrade.planKey].maxTemplateDrafts > plans.STANDARD.maxTemplateDrafts);
    assert.match(refusal.error, /brouillons/);
  });

  it('option manquante : nomme le forfait qui l’inclut', () => {
    const refusal = featureRefusal({
      planKey: 'STANDARD',
      accountKind: 'ORGANIZER',
      limits: plans.STANDARD,
      plans,
      feature: 'customTemplates',
      canSaveAsDraft: true,
    });
    assert.equal(refusal.upgrade?.planKey, 'PREMIUM_1');
    assert.match(refusal.error, /Premium/);
    assert.match(refusal.error, /brouillon/);
  });
});
