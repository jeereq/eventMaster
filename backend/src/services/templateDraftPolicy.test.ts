import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getDefaultPlans, applyAccountKindToPlan } from '../config/plansConfig.ts';
import {
  activeQuotaRefusal,
  draftQuotaRefusal,
  featureRefusal,
  hasRoomFor,
  parseDraftFlag,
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
    assert.ok(refusal.upgrade);
    assert.equal(typeof refusal.upgrade.change, 'string');
    assert.ok(plans[refusal.upgrade.planKey!].maxTemplates > 8);
    assert.match(refusal.error, /8\/8/);
    assert.match(refusal.error, new RegExp(refusal.upgrade.planName));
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
    assert.ok(plans[refusal.upgrade.planKey!].maxTemplateDrafts > plans.STANDARD.maxTemplateDrafts);
    assert.match(refusal.error, /brouillons/);
  });

  it('option manquante : nomme le forfait qui l’inclut', () => {
    const refusal = featureRefusal({
      planKey: 'STANDARD',
      accountKind: 'ORGANIZER',
      limits: plans.STANDARD,
      plans,
      usage: { templates: 2, templateDrafts: 0 },
      feature: 'customTemplates',
      canSaveAsDraft: true,
    });
    assert.ok(refusal.upgrade?.planKey && plans[refusal.upgrade.planKey].customTemplates);
    assert.match(refusal.error, new RegExp(refusal.upgrade!.planName));
    assert.match(refusal.error, /brouillon/);
  });
});
