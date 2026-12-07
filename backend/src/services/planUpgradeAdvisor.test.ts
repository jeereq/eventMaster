import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getDefaultPlans } from '../config/plansConfig.ts';
import {
  planUpgradeErrorBody,
  suggestPlanUpgrade,
  upgradeHintSentence,
  withUpgradeHint,
} from './planUpgradeAdvisor.ts';

const plans = getDefaultPlans();

test('essai gratuit organisateur : modèles personnalisés → Premium, le moins cher qui les inclut', () => {
  const s = suggestPlanUpgrade({ plan: 'FREE', accountKind: 'ORGANIZER' }, { kind: 'feature', feature: 'customTemplates' }, plans);
  // Particulier 50 coûte 24 000 FC / mois en équivalent (72 000 FC / trimestre) : il passe avant Premium.
  assert.equal(s.planKey, 'PERSONAL_50');
  assert.equal(s.change, 'none');
  assert.equal(s.href, '/dashboard/billing?plan=PERSONAL_50');
  assert.match(s.priceLabel, /trimestre/);
});

test('Business : reste dans la famille B2B', () => {
  const s = suggestPlanUpgrade({ plan: 'STANDARD', accountKind: 'ORGANIZER' }, { kind: 'feature', feature: 'customTemplates' }, plans);
  assert.equal(s.planKey, 'PREMIUM_1');
  assert.equal(s.change, 'none');
  assert.match(s.priceLabel, /mois/);

  const ocr = suggestPlanUpgrade({ plan: 'STANDARD', accountKind: 'ORGANIZER' }, { kind: 'feature', feature: 'mockupOcr' }, plans);
  assert.equal(ocr.planKey, 'PREMIUM_2');

  const reports = suggestPlanUpgrade({ plan: 'PREMIUM_1', accountKind: 'ORGANIZER' }, { kind: 'feature', feature: 'adminReports' }, plans);
  assert.equal(reports.planKey, 'AGENCY');
});

test('quota : le forfait doit couvrir le total demandé', () => {
  const s = suggestPlanUpgrade({ plan: 'STANDARD', accountKind: 'ORGANIZER' }, { kind: 'quota', quota: 'guests', needed: 200 }, plans);
  assert.equal(s.planKey, 'PREMIUM_2'); // 264 invités
  const events = suggestPlanUpgrade({ plan: 'STANDARD', accountKind: 'ORGANIZER' }, { kind: 'quota', quota: 'events', needed: 5 }, plans);
  assert.equal(events.planKey, 'PREMIUM_1');
});

test('les forfaits Cinéma ne sont proposés que pour les séances', () => {
  const events = suggestPlanUpgrade({ plan: 'AGENCY', accountKind: 'ORGANIZER' }, { kind: 'quota', quota: 'events', needed: 15 }, plans);
  assert.equal(events.planKey, 'ENTERPRISE_1');
  const cinema = suggestPlanUpgrade({ plan: 'STANDARD', accountKind: 'ORGANIZER' }, { kind: 'cinema' }, plans);
  assert.equal(cinema.planKey, 'CINEMA_1');
});

test('Particulier : un besoin hors famille passe par le support', () => {
  const s = suggestPlanUpgrade({ plan: 'PERSONAL_50', accountKind: 'ORGANIZER' }, { kind: 'publicEvents' }, plans);
  assert.equal(s.planKey, 'STANDARD');
  assert.equal(s.change, 'family');
  assert.match(upgradeHintSentence(s), /support/);
});

test('compte salle : organiser des événements demande un autre type de compte', () => {
  const s = suggestPlanUpgrade({ plan: 'VENUE', accountKind: 'VENDOR' }, { kind: 'quota', quota: 'events', needed: 1 }, plans);
  assert.equal(s.change, 'accountKind');
  assert.ok(s.planKey);
});

test('compte salle : publier une prestation → Salle & presta, qui garde ses salles', () => {
  const s = suggestPlanUpgrade(
    { plan: 'VENUE', accountKind: 'VENDOR', usage: { rooms: 2 } },
    { kind: 'quota', quota: 'services', needed: 1 },
    plans,
  );
  assert.equal(s.planKey, 'CATALOG');
  assert.equal(s.change, 'family');
  // Sans usage connu, « Prestataire » (moins cher, sans salle) serait proposé.
  const bare = suggestPlanUpgrade({ plan: 'VENUE', accountKind: 'VENDOR' }, { kind: 'quota', quota: 'services', needed: 1 }, plans);
  assert.equal(bare.planKey, 'SERVICE');
});

test('on évite un forfait qui mettrait l’organisation en dépassement', () => {
  const s = suggestPlanUpgrade(
    { plan: 'STANDARD', accountKind: 'ORGANIZER', usage: { rooms: 3, orgManagers: 3 } },
    { kind: 'feature', feature: 'customTemplates' },
    plans,
  );
  assert.equal(s.planKey, 'PREMIUM_1');
  const free = suggestPlanUpgrade(
    { plan: 'FREE', accountKind: 'ORGANIZER', usage: { services: 1 } },
    { kind: 'feature', feature: 'customTemplates' },
    plans,
  );
  // Particulier n'a pas de prestation : Premium les garde.
  assert.equal(free.planKey, 'PREMIUM_1');
});

test('au-delà du catalogue : offre Custom sur devis', () => {
  const s = suggestPlanUpgrade({ plan: 'ENTERPRISE_3', accountKind: 'ORGANIZER' }, { kind: 'quota', quota: 'events', needed: 500 }, plans);
  assert.equal(s.planKey, null);
  assert.equal(s.change, 'quote');
  assert.equal(s.href, '/contact');
});

test('niveau d’éditeur et type de salle', () => {
  const s = suggestPlanUpgrade({ plan: 'FREE', accountKind: 'ORGANIZER' }, { kind: 'roomType', roomType: 'BANQUET' }, plans);
  assert.equal(s.planKey, 'PERSONAL_50');
  const b2b = suggestPlanUpgrade({ plan: 'STANDARD', accountKind: 'ORGANIZER' }, { kind: 'roomType', roomType: 'CUSTOM' }, plans);
  assert.equal(b2b.planKey, 'ENTERPRISE_1');
});

test('une promotion active rend le forfait moins cher', () => {
  const promo = getDefaultPlans();
  promo.PREMIUM_2 = { ...promo.PREMIUM_2, promoActive: true, promoMonthlyPriceFc: 50000 };
  const s = suggestPlanUpgrade({ plan: 'STANDARD', accountKind: 'ORGANIZER' }, { kind: 'feature', feature: 'customTemplates' }, promo);
  assert.equal(s.planKey, 'PREMIUM_2');
  assert.match(s.priceLabel, /50/);
});

test('condition libre (nouvelle limite)', () => {
  const s = suggestPlanUpgrade(
    { plan: 'STANDARD', accountKind: 'ORGANIZER' },
    { kind: 'custom', test: (plan) => plan.maxTemplates >= 16 },
    plans,
  );
  assert.equal(s.planKey, 'AGENCY');
});

test('message : la formule générique est remplacée par le forfait précis', () => {
  const s = suggestPlanUpgrade({ plan: 'STANDARD', accountKind: 'ORGANIZER' }, { kind: 'quota', quota: 'templates', needed: 6 }, plans);
  const msg = withUpgradeHint('Quota de modèles atteint (max 5). Passez à un forfait supérieur.', s);
  assert.equal(msg.includes('forfait supérieur'), false);
  assert.match(msg, /^Quota de modèles atteint \(max 5\)\. Forfait le moins cher qui le permet : Premium/);

  const renew = withUpgradeHint(
    'Quota atteint (4/4). Il se renouvelle au prochain cycle de facturation, ou passez à un forfait supérieur.',
    s,
  );
  assert.match(renew, /facturation\. Forfait le moins cher/);

  const body = planUpgradeErrorBody('Fonction non incluse.', s);
  assert.equal(body.code, 'PLAN_UPGRADE_REQUIRED');
  assert.equal(body.upgrade, s);
  assert.equal(withUpgradeHint('Texte', null), 'Texte');
});
