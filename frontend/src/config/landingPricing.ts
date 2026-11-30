export type BillingCycle = 'monthly' | 'annual';

/** Réduction appliquée au total annuel (12 mois B2B / 4 trimestres B2C). */
export const ANNUAL_DISCOUNT_PERCENT = 10;
export const ANNUAL_PERIOD_COUNT_B2C = 4;
export const ANNUAL_PERIOD_COUNT_DEFAULT = 12;

export type PlanAudience = 'B2B' | 'B2C' | 'VENUE' | 'SERVICE' | 'CATALOG';

export type PlanId =
  | 'FREE'
  | 'PERSONAL_50'
  | 'PERSONAL_100'
  | 'PERSONAL_200'
  | 'PERSONAL_PLUS'
  | 'STANDARD'
  | 'PREMIUM_1'
  | 'PREMIUM_2'
  | 'AGENCY'
  | 'ENTERPRISE_1'
  | 'ENTERPRISE_2'
  | 'ENTERPRISE_3'
  | 'CUSTOM'
  | 'VENUE'
  | 'SERVICE'
  | 'CATALOG'
  | 'CINEMA_1'
  | 'CINEMA_3';

export const PLAN_IDS: PlanId[] = [
  'FREE',
  'PERSONAL_50',
  'PERSONAL_100',
  'PERSONAL_200',
  'PERSONAL_PLUS',
  'STANDARD',
  'PREMIUM_1',
  'PREMIUM_2',
  'AGENCY',
  'ENTERPRISE_1',
  'ENTERPRISE_2',
  'ENTERPRISE_3',
  'CUSTOM',
  'VENUE',
  'SERVICE',
  'CATALOG',
  'CINEMA_1',
  'CINEMA_3',
];

/** Forfaits Cinéma : films et séances illimités ; multiplexe sur devis (Custom). */
export const CINEMA_PLAN_IDS: PlanId[] = ['CINEMA_1', 'CINEMA_3'];

export const PAID_PLAN_IDS: PlanId[] = PLAN_IDS.filter((id) => id !== 'FREE');

export const B2C_PLAN_IDS: PlanId[] = [
  'PERSONAL_50',
  'PERSONAL_100',
  'PERSONAL_200',
  'PERSONAL_PLUS',
];

export const MONTH_BILLING_DAYS = 30;
export const B2C_BILLING_DAYS = 90;
export const YEAR_BILLING_DAYS = 365;

export function isB2cPlanId(id: string): boolean {
  return B2C_PLAN_IDS.includes(id as PlanId) || id.startsWith('PERSONAL');
}

export function durationDaysForPlan(id: string, cycle: BillingCycle = 'monthly'): number {
  if (cycle === 'annual') return YEAR_BILLING_DAYS;
  if (isB2cPlanId(id)) return B2C_BILLING_DAYS;
  return MONTH_BILLING_DAYS;
}

export function isAnnualDurationDays(durationDays?: number | null): boolean {
  return durationDays != null && Number.isFinite(durationDays) && durationDays >= YEAR_BILLING_DAYS;
}

/** 4 trimestres (Particulier) ou 12 mois (B2B / marketplace). */
export function annualPeriodCountForPlan(id: string): number {
  return isB2cPlanId(id) ? ANNUAL_PERIOD_COUNT_B2C : ANNUAL_PERIOD_COUNT_DEFAULT;
}

export function periodAmountToInvoiceBase(
  periodFc: number,
  planId: string,
  durationDays?: number | null,
): number {
  const period = Math.max(0, Math.round(periodFc));
  if (period <= 0) return 0;
  if (isAnnualDurationDays(durationDays)) {
    return period * annualPeriodCountForPlan(planId);
  }
  return period;
}

export function annualPayableFromPeriod(periodFc: number, planId: string): number {
  const base = periodAmountToInvoiceBase(periodFc, planId, YEAR_BILLING_DAYS);
  return Math.round(base * (1 - ANNUAL_DISCOUNT_PERCENT / 100));
}

export function annualPromoPayableFromPeriod(
  catalogPeriodFc: number,
  promoPeriodFc: number,
  planId: string,
): number {
  const catalogAnnual = annualPayableFromPeriod(catalogPeriodFc, planId);
  const promoAnnual = Math.round(Math.max(0, promoPeriodFc) * annualPeriodCountForPlan(planId));
  return Math.min(promoAnnual, catalogAnnual);
}

export function invoiceCatalogLabel(planId: string, durationDays?: number | null): string {
  if (!isAnnualDurationDays(durationDays)) {
    return isB2cPlanId(planId) ? '1 trimestre' : '1 mois';
  }
  return isB2cPlanId(planId) ? '4 trimestres' : '12 mois';
}

export function getPlanBaseAmountFc(
  periodFc: number,
  planId: string,
  durationDays?: number | null,
): number {
  return periodAmountToInvoiceBase(periodFc, planId, durationDays);
}

export interface DurationPreset {
  days: number;
  label: string;
  annual?: boolean;
}

export function durationPresetsForPlan(id: string): DurationPreset[] {
  if (id === 'FREE') return [];
  if (isB2cPlanId(id)) {
    return [
      { days: B2C_BILLING_DAYS, label: 'Trimestre (90 j)' },
      { days: YEAR_BILLING_DAYS, label: 'Annuel (365 j)', annual: true },
    ];
  }
  return [
    { days: MONTH_BILLING_DAYS, label: 'Mois (30 j)' },
    { days: YEAR_BILLING_DAYS, label: 'Annuel (365 j)', annual: true },
  ];
}

export function planPricePeriodSuffix(id: string, cycle: BillingCycle = 'monthly'): string {
  if (id === 'FREE') return '';
  if (cycle === 'annual') return '/ an';
  return isB2cPlanId(id) ? '/ trimestre' : '/ mois';
}

export const VENDOR_PLAN_IDS: PlanId[] = ['VENUE', 'SERVICE', 'CATALOG'];
export const B2B_PLAN_IDS: PlanId[] = PLAN_IDS.filter(
  (id) => !B2C_PLAN_IDS.includes(id) && !VENDOR_PLAN_IDS.includes(id),
);

const B2B_PAID_IDS: PlanId[] = B2B_PLAN_IDS.filter((id) => id !== 'FREE');

/** Forfaits payants visibles en facturation selon le type de compte. */
export function paidPlanIdsForAccountKind(kind?: string | null): PlanId[] {
  switch (kind) {
    case 'CLIENT':
      // Migration payante : org (B2C/B2B) ou catalogue (salle / presta / salle+presta)
      return [...B2C_PLAN_IDS, ...B2B_PAID_IDS, ...VENDOR_PLAN_IDS];
    case 'VENDOR':
      return [...VENDOR_PLAN_IDS];
    case 'BOTH':
      return [...B2C_PLAN_IDS, ...VENDOR_PLAN_IDS, ...B2B_PAID_IDS];
    case 'ORGANIZER':
    default:
      return [...B2C_PLAN_IDS, ...B2B_PAID_IDS];
  }
}

export function planAudience(id: PlanId): PlanAudience {
  if (B2C_PLAN_IDS.includes(id)) return 'B2C';
  if (id === 'VENUE' || id === 'SERVICE' || id === 'CATALOG') return id;
  return 'B2B';
}

/** Tous les forfaits d’un même genre (inclut FREE pour le genre B2B). */
export function planIdsForAudience(audience: PlanAudience): PlanId[] {
  switch (audience) {
    case 'B2C':
      return [...B2C_PLAN_IDS];
    case 'VENUE':
      return ['VENUE'];
    case 'SERVICE':
      return ['SERVICE'];
    case 'CATALOG':
      return ['CATALOG'];
    case 'B2B':
    default:
      return [...B2B_PLAN_IDS];
  }
}

/**
 * Genre effectif pour la facturation : forfait payant actuel, sinon forfait
 * en attente à l’inscription, sinon essai FREE (pas encore verrouillé).
 */
export function resolveBillingGenrePlan(
  currentPlan?: string | null,
  pendingPlan?: string | null,
): PlanId | null {
  const current = (currentPlan || 'FREE') as string;
  if (current !== 'FREE' && (PLAN_IDS as string[]).includes(current)) {
    return current as PlanId;
  }
  const pending = (pendingPlan || '').trim();
  if (pending && pending !== 'FREE' && (PLAN_IDS as string[]).includes(pending)) {
    return pending as PlanId;
  }
  return null;
}

/**
 * Forfaits affichés / demandables : intersection type de compte × genre d’abonnement.
 * - Essai FREE sans pending : catalogue autorisé par le type de compte.
 * - Forfait payant (ou pending) : uniquement le même genre (ex. B2B → Business / Premium / Enterprise).
 */
export function billingPlanIdsForContext(opts: {
  accountKind?: string | null;
  currentPlan?: string | null;
  pendingPlan?: string | null;
}): PlanId[] {
  const byKind = paidPlanIdsForAccountKind(opts.accountKind);
  const genrePlan = resolveBillingGenrePlan(opts.currentPlan, opts.pendingPlan);

  if (!genrePlan) {
    const withFree: PlanId[] = ['FREE', ...byKind];
    return withFree.filter((id, index) => withFree.indexOf(id) === index);
  }

  const genreIds = planIdsForAudience(planAudience(genrePlan));
  const current = (opts.currentPlan || 'FREE') as PlanId;
  return genreIds.filter(
    (id) => id === current || id === 'FREE' || byKind.includes(id) || id === genrePlan,
  );
}

/** Forfaits payants demandables (sans FREE), même règles que billingPlanIdsForContext. */
export function paidPlanIdsForBillingContext(opts: {
  accountKind?: string | null;
  currentPlan?: string | null;
  pendingPlan?: string | null;
}): PlanId[] {
  return billingPlanIdsForContext(opts).filter((id) => id !== 'FREE');
}

export function planAudienceLabel(audience: PlanAudience | string): string {
  switch (audience) {
    case 'B2C':
      return 'B2C';
    case 'VENUE':
      return 'Salle';
    case 'SERVICE':
      return 'Métier';
    case 'CATALOG':
      return 'Salle + métiers';
    default:
      return 'B2B';
  }
}

export const PREMIUM_PLAN_IDS: PlanId[] = ['PREMIUM_1', 'PREMIUM_2'];
export const ENTERPRISE_PLAN_IDS: PlanId[] = ['ENTERPRISE_1', 'ENTERPRISE_2', 'ENTERPRISE_3', 'CUSTOM'];

/** Devise unique de la plateforme : franc congolais. */
export const CURRENCY_CODE = 'FC';
export const CURRENCY_NAME = 'franc congolais';

export function formatFc(amount: number | string | null | undefined): string {
  const num = typeof amount === 'number' ? amount : parseFloat(String(amount ?? 0));
  const val = Number.isFinite(num) ? num : 0;
  // fr-FR sépare les milliers par une espace fine (U+202F) que la police de titres
  // n'affiche pas : on la remplace par une espace insécable classique.
  return `${val.toLocaleString('fr-FR').replace(/\u202f/g, '\u00a0')} ${CURRENCY_CODE}`;
}

/** Normalise un libellé de prix (jamais USD/EUR). */
export function ensureFcPrice(price?: string | null, fallbackFc?: number): string {
  const raw = (price || '').trim();
  if (raw && !/[\$€£]|USD|EUR/i.test(raw) && /\d/.test(raw)) {
    if (/FC|CDF/i.test(raw)) return raw.replace(/CDF/gi, CURRENCY_CODE);
    return `${raw} ${CURRENCY_CODE}`;
  }
  return formatFc(fallbackFc ?? 0);
}

export function annualMonthlyEquivalent(monthlyFc: number): string {
  if (monthlyFc <= 0) return formatFc(0);
  return formatFc(Math.round(monthlyFc * (1 - ANNUAL_DISCOUNT_PERCENT / 100)));
}

export function annualEquivalentNote(planId: string, periodFc: number): string {
  const eq = annualMonthlyEquivalent(periodFc);
  return isB2cPlanId(planId) ? `Soit ${eq} / trimestre` : `Soit ${eq} / mois`;
}

export interface PlanFeatureRow {
  label: string;
  category: string;
  values: Record<PlanId, string | boolean>;
}

export interface LandingPlan {
  id: PlanId;
  ms365Name: string;
  tagline: string;
  monthlyPriceFc: number;
  monthlyNote: string;
  cta: string;
  ctaHref: string;
  ctaVariant: 'outline' | 'primary' | 'contact';
  tier: 'essentials' | 'personal' | 'business' | 'premium' | 'enterprise' | 'venue' | 'service' | 'catalog' | 'cinema';
  audience: PlanAudience;
  highlighted?: boolean;
  badge?: string;
  highlights: string[];
}

export const LANDING_PLANS: LandingPlan[] = [
  {
    id: 'FREE',
    ms365Name: 'Essentiel',
    tagline: 'Découverte : tester EventMaster — flux invitations, ou 1 salle / 1 prestation (ou matériel).',
    monthlyPriceFc: 0,
    monthlyNote: 'Gratuit, sans carte bancaire',
    cta: 'Essayer sans carte',
    ctaHref: '/register?kind=ORGANIZER&intent=personal&plan=FREE',
    ctaVariant: 'outline',
    tier: 'essentials',
    audience: 'B2B',
    highlights: ['1 événement · 50 invités (essai)', '4 essais IA offerts, puis jetons', 'Invitations, réponse à l’invitation, QR, PDF/GPS', '1 salle · 1 prestation / matériel'],
  },
  {
    id: 'PERSONAL_50',
    ms365Name: 'Particulier 50',
    tagline: 'Mariage, anniversaire, fête privée jusqu’à 50 invités — sans marketplace.',
    monthlyPriceFc: 72000,
    monthlyNote: 'par particulier / trimestre',
    cta: 'Organiser jusqu’à 50 invités',
    ctaHref: '/register?kind=ORGANIZER&intent=personal&plan=PERSONAL_50',
    ctaVariant: 'primary',
    tier: 'personal',
    audience: 'B2C',
    badge: '50 invités / trim.',
    highlights: ['2 événements · 50 invités / trim.', '4 essais IA · recharge de jetons', 'QR, modèles, éditeur 2D/3D complet (80 tables)', '2 salles · hors marketplace'],
  },
  {
    id: 'PERSONAL_100',
    ms365Name: 'Particulier 100',
    tagline: 'Fête privée jusqu’à 100 invités : organisation complète, sans marketplace.',
    monthlyPriceFc: 108000,
    monthlyNote: 'par particulier / trimestre',
    cta: 'Organiser jusqu’à 100 invités',
    ctaHref: '/register?kind=ORGANIZER&intent=personal&plan=PERSONAL_100',
    ctaVariant: 'primary',
    tier: 'personal',
    audience: 'B2C',
    badge: '100 invités / trim.',
    highlights: ['2 événements · 100 invités / trim.', '4 essais IA · recharge de jetons', 'QR, modèles, éditeur 2D/3D complet (80 tables)', '2 salles · hors marketplace'],
  },
  {
    id: 'PERSONAL_200',
    ms365Name: 'Particulier 200',
    tagline: 'Fête privée jusqu’à 200 invités : organisation complète, sans marketplace.',
    monthlyPriceFc: 144000,
    monthlyNote: 'par particulier / trimestre',
    cta: 'Organiser jusqu’à 200 invités',
    ctaHref: '/register?kind=ORGANIZER&intent=personal&plan=PERSONAL_200',
    ctaVariant: 'primary',
    tier: 'personal',
    audience: 'B2C',
    highlighted: true,
    badge: '200 invités / trim.',
    highlights: ['2 événements · 200 invités / trim.', '4 essais IA · recharge de jetons', 'QR, modèles, éditeur 2D/3D complet (80 tables)', '2 salles · hors marketplace'],
  },
  {
    id: 'PERSONAL_PLUS',
    ms365Name: 'Particulier +200',
    tagline: 'Grande fête privée : plus de 200 invités (jusqu’à 540 / trim.), sans marketplace.',
    monthlyPriceFc: 216000,
    monthlyNote: 'par particulier / trimestre',
    cta: 'Organiser plus de 200 invités',
    ctaHref: '/register?kind=ORGANIZER&intent=personal&plan=PERSONAL_PLUS',
    ctaVariant: 'primary',
    tier: 'personal',
    audience: 'B2C',
    badge: '+200 invités',
    highlights: ['2 événements · 540 invités / trim.', '4 essais IA · recharge de jetons', 'QR, modèles, éditeur 2D/3D complet (80 tables)', '2 salles · hors marketplace'],
  },
  {
    id: 'STANDARD',
    ms365Name: 'Business',
    tagline: 'B2B — réceptions, protocole QR, salles publiables et prestations marketplace illimitées.',
    monthlyPriceFc: 36000,
    monthlyNote: 'par organisation / mois',
    cta: 'Passer en Business',
    ctaHref: '/register?kind=ORGANIZER&intent=pro&plan=STANDARD',
    ctaVariant: 'primary',
    tier: 'business',
    audience: 'B2B',
    highlights: ['4 événements · 84 invités / mois', '4 essais IA · recharge de jetons', '3 salles publiables · éditeur Business (16 tables)', 'Prestations marketplace illimitées'],
  },
  {
    id: 'PREMIUM_1',
    ms365Name: 'Premium',
    tagline: 'B2B — éditeur avancé, modèles custom, salles publiables et prestations marketplace illimitées.',
    monthlyPriceFc: 66000,
    monthlyNote: 'par organisation / mois',
    cta: 'Débloquer Premium',
    ctaHref: '/register?kind=ORGANIZER&intent=pro&plan=PREMIUM_1',
    ctaVariant: 'primary',
    tier: 'premium',
    audience: 'B2B',
    highlights: ['6 événements · 168 invités / mois', '4 essais IA · recharge de jetons', '5 salles publiables · éditeur Premium (36 tables)', 'Prestations marketplace illimitées'],
  },
  {
    id: 'PREMIUM_2',
    ms365Name: 'Premium Plus',
    tagline: 'B2B — OCR maquette, protocole complet, salles publiables et prestations marketplace illimitées.',
    monthlyPriceFc: 102000,
    monthlyNote: 'par organisation / mois',
    cta: 'Prendre le plus demandé',
    ctaHref: '/register?kind=ORGANIZER&intent=pro&plan=PREMIUM_2',
    ctaVariant: 'primary',
    tier: 'premium',
    audience: 'B2B',
    highlighted: true,
    badge: 'Le plus populaire',
    highlights: ['8 événements · 264 invités / mois', '4 essais IA · recharge de jetons', '10 salles publiables · éditeur Premium (36 tables)', 'Prestations marketplace illimitées'],
  },
  {
    id: 'AGENCY',
    ms365Name: 'Agence',
    tagline: 'B2B — agences : plus de volume que Premium Plus, 400 SMS inclus, rapports et support prioritaire.',
    monthlyPriceFc: 300000,
    monthlyNote: 'par organisation / mois',
    cta: 'Choisir Agence',
    ctaHref: '/register?kind=ORGANIZER&intent=pro&plan=AGENCY',
    ctaVariant: 'primary',
    tier: 'enterprise',
    audience: 'B2B',
    highlights: ['14 événements · 800 invités / mois', '4 essais IA · recharge de jetons', '20 salles publiables · éditeur avancé (36 tables)', 'Prestations marketplace illimitées'],
  },
  {
    id: 'ENTERPRISE_1',
    ms365Name: 'Enterprise',
    tagline: 'B2B — volume élevé, éditeur complet, salles publiables et prestations marketplace illimitées.',
    monthlyPriceFc: 420000,
    monthlyNote: 'par organisation / mois',
    cta: 'Gérer un gros volume',
    ctaHref: '/register?kind=ORGANIZER&intent=pro&plan=ENTERPRISE_1',
    ctaVariant: 'primary',
    tier: 'enterprise',
    audience: 'B2B',
    highlights: ['15 événements · 1 140 invités / mois', '4 essais IA · recharge de jetons', '25 salles publiables · éditeur complet (80 tables)', 'Prestations marketplace illimitées'],
  },
  {
    id: 'ENTERPRISE_2',
    ms365Name: 'Enterprise Pro',
    tagline: 'B2B — agences : volume élevé, éditeur complet, catalogue salle + presta inclus.',
    monthlyPriceFc: 630000,
    monthlyNote: 'par organisation / mois',
    cta: 'Passer en Enterprise Pro',
    ctaHref: '/register?kind=ORGANIZER&intent=pro&plan=ENTERPRISE_2',
    ctaVariant: 'primary',
    tier: 'enterprise',
    audience: 'B2B',
    highlights: ['25 événements · 1 680 invités / mois', '4 essais IA · recharge de jetons', '50 salles publiables · éditeur complet (80 tables)', 'Prestations marketplace illimitées'],
  },
  {
    id: 'ENTERPRISE_3',
    ms365Name: 'Enterprise Max',
    tagline: 'B2B — 40 événements, 2 280 invités / mois, salles et prestations illimitées, SLA 24/7 et onboarding dédié.',
    monthlyPriceFc: 840000,
    monthlyNote: 'par organisation / mois',
    cta: 'Parler à un conseiller',
    ctaHref: '/contact',
    ctaVariant: 'contact',
    tier: 'enterprise',
    audience: 'B2B',
    badge: 'Sur-mesure',
    highlights: ['40 événements · 2 280 invités / mois', '4 essais IA · recharge de jetons', 'Salles & prestations marketplace illimitées', 'SLA 24/7 · éditeur complet (80 tables)'],
  },
  {
    id: 'CUSTOM',
    ms365Name: 'Custom',
    tagline: 'B2B — sur mesure pour les très gros volumes : quotas, prix et accompagnement négociés.',
    monthlyPriceFc: 1200000,
    monthlyNote: 'à partir de, par organisation / mois',
    cta: 'Parler à un conseiller',
    ctaHref: '/contact',
    ctaVariant: 'contact',
    tier: 'enterprise',
    audience: 'B2B',
    badge: 'Sur-mesure',
    highlights: ['Événements et invités sur mesure (base 60 · 3 240 / mois)', '4 essais IA · recharge de jetons', 'Salles & prestations marketplace illimitées', 'SLA 24/7 · accompagnement dédié'],
  },
  {
    id: 'CINEMA_1',
    ms365Name: 'Cinéma',
    tagline: 'Une salle de cinéma : films et séances illimités, choix du siège, billet valable pour sa seule séance.',
    monthlyPriceFc: 150000,
    monthlyNote: 'par cinéma / mois',
    cta: 'Vendre mes séances',
    ctaHref: '/register?kind=ORGANIZER&intent=pro&plan=CINEMA_1',
    ctaVariant: 'primary',
    tier: 'cinema',
    audience: 'B2B',
    badge: 'Cinéma',
    highlights: ['1 salle · séances et événements illimités', 'Billets hors quota d’invités', 'Ventes et entrées par séance', 'Commission de 3 à 10 % sur les billets'],
  },
  {
    id: 'CINEMA_3',
    ms365Name: 'Cinéma 3 salles',
    tagline: 'Jusqu’à 3 salles : programmation en série, plan partagé par salle, ventes et entrées par séance.',
    monthlyPriceFc: 300000,
    monthlyNote: 'par cinéma / mois',
    cta: 'Vendre mes séances',
    ctaHref: '/register?kind=ORGANIZER&intent=pro&plan=CINEMA_3',
    ctaVariant: 'primary',
    tier: 'cinema',
    audience: 'B2B',
    highlights: ['Jusqu’à 3 salles · séances et événements illimités', 'Billets hors quota d’invités', 'Multiplexe au-delà : sur devis', 'Commission de 3 à 10 % sur les billets'],
  },
  {
    id: 'VENUE',
    ms365Name: 'Salle',
    tagline: 'Salles illimitées, éditeur 2D/3D complet — sans événements ni prestations.',
    monthlyPriceFc: 17900,
    monthlyNote: 'par gestionnaire de salles / mois',
    cta: 'Mettre mes salles en ligne',
    ctaHref: '/register?kind=VENDOR&intent=vendor&plan=VENUE&action=venue',
    ctaVariant: 'primary',
    tier: 'venue',
    audience: 'VENUE',
    highlighted: true,
    badge: 'Salles',
    highlights: ['Salles illimitées · éditeur complet (80 tables)', '4 essais IA · recharge de jetons', 'Sans événements ni invités'],
  },
  {
    id: 'SERVICE',
    ms365Name: 'Prestataire',
    tagline: 'Prestations et Matériel & Équipements illimités (habits, véhicules, sono…) — sans salles ni événements.',
    monthlyPriceFc: 11900,
    monthlyNote: 'par prestataire / mois',
    cta: 'Publier mes prestations',
    ctaHref: '/register?kind=VENDOR&intent=vendor&plan=SERVICE&action=services',
    ctaVariant: 'primary',
    tier: 'service',
    audience: 'SERVICE',
    badge: 'Métiers',
    highlights: [
      'Prestations + Matériel & Équipements illimités',
      '4 essais IA · recharge de jetons',
      'Sans salles ni événements',
    ],
  },
  {
    id: 'CATALOG',
    ms365Name: 'Salle & presta',
    tagline: 'Salles, prestations et Matériel & Équipements illimités (éditeur complet) — sans événements ni invités.',
    monthlyPriceFc: 23900,
    monthlyNote: 'par offre / mois',
    cta: 'Vendre salles et métiers',
    ctaHref: '/register?kind=VENDOR&intent=vendor&plan=CATALOG',
    ctaVariant: 'primary',
    tier: 'catalog',
    audience: 'CATALOG',
    badge: 'Salle + métiers',
    highlights: [
      'Salles ∞ + prestations / matériel ∞',
      'Éditeur 2D/3D complet (80 tables)',
      '4 essais IA · recharge de jetons',
    ],
  },
];

type VendorPlanId = 'VENUE' | 'SERVICE' | 'CATALOG';

function fillVendorPlans(
  rows: Array<{
    category: string;
    label: string;
    values: Partial<Record<PlanId, string | boolean>>;
  }>,
): PlanFeatureRow[] {
  const vendorFallback: Record<VendorPlanId, string | boolean> = {
    VENUE: false,
    SERVICE: false,
    CATALOG: false,
  };
  // « Custom » reprend Enterprise Max sauf mention contraire (quotas négociés).
  // Les forfaits Cinéma reprennent Agence (ils ne sont pas dans le tableau comparatif).
  return rows.map((row) => ({
    ...row,
    values: {
      ...vendorFallback,
      CUSTOM: row.values.ENTERPRISE_3 ?? false,
      CINEMA_1: row.values.AGENCY ?? false,
      CINEMA_3: row.values.AGENCY ?? false,
      ...row.values,
    } as Record<PlanId, string | boolean>,
  }));
}

function b2cSame<T extends string | boolean>(
  v: T,
): Record<'PERSONAL_50' | 'PERSONAL_100' | 'PERSONAL_200' | 'PERSONAL_PLUS', T> {
  return {
    PERSONAL_50: v,
    PERSONAL_100: v,
    PERSONAL_200: v,
    PERSONAL_PLUS: v,
  };
}

/** Tableau comparatif — proposition fonctionnalités calibrée sur les prix. */
export const FEATURE_COMPARISON: PlanFeatureRow[] = fillVendorPlans([
  {
    category: 'Événements',
    label: 'Événements actifs',
    values: {
      FREE: '1',
      ...b2cSame('2'),
      STANDARD: '4',
      PREMIUM_1: '6',
      PREMIUM_2: '8',
      AGENCY: '14',
      ENTERPRISE_1: '15',
      ENTERPRISE_2: '25',
      ENTERPRISE_3: '40',
      CUSTOM: 'Sur mesure',
      VENUE: '—',
      SERVICE: '—',
      CATALOG: '—',
    },
  },
  {
    category: 'Événements',
    label: 'Invités inclus par période payée (quota org.)',
    values: {
      FREE: '50 (total essai)',
      PERSONAL_50: '50 / trim.',
      PERSONAL_100: '100 / trim.',
      PERSONAL_200: '200 / trim.',
      PERSONAL_PLUS: '540 / trim.',
      STANDARD: '84 / mois',
      PREMIUM_1: '168 / mois',
      PREMIUM_2: '264 / mois',
      AGENCY: '800 / mois',
      ENTERPRISE_1: '1 140 / mois',
      ENTERPRISE_2: '1 680 / mois',
      ENTERPRISE_3: '2 280 / mois',
      CUSTOM: 'Sur mesure',
      VENUE: '—',
      SERVICE: '—',
      CATALOG: '—',
    },
  },
  {
    category: 'Événements',
    label: "Modèles d'invitation",
    values: {
      FREE: '2',
      ...b2cSame('Illimité'),
      STANDARD: '5',
      PREMIUM_1: '8',
      PREMIUM_2: '10',
      AGENCY: '16',
      ENTERPRISE_1: '18',
      ENTERPRISE_2: '30',
      ENTERPRISE_3: 'Illimité',
      VENUE: '—',
      SERVICE: '—',
      CATALOG: '—',
    },
  },
  {
    category: 'Événements',
    label: 'Modèles personnalisés',
    values: {
      FREE: false,
      ...b2cSame(true),
      STANDARD: false,
      PREMIUM_1: true,
      PREMIUM_2: true,
      AGENCY: true,
      ENTERPRISE_1: true,
      ENTERPRISE_2: true,
      ENTERPRISE_3: true,
    },
  },
  {
    category: 'Événements',
    label: 'Import maquette (image + palette)',
    values: {
      FREE: false,
      ...b2cSame(true),
      STANDARD: false,
      PREMIUM_1: true,
      PREMIUM_2: true,
      AGENCY: true,
      ENTERPRISE_1: true,
      ENTERPRISE_2: true,
      ENTERPRISE_3: true,
    },
  },
  {
    category: 'Événements',
    label: 'OCR texte sur maquette',
    values: {
      FREE: false,
      ...b2cSame(true),
      STANDARD: false,
      PREMIUM_1: false,
      PREMIUM_2: true,
      AGENCY: true,
      ENTERPRISE_1: true,
      ENTERPRISE_2: true,
      ENTERPRISE_3: true,
    },
  },
  {
    category: 'Salles & plans',
    label: 'Salles organisation',
    values: {
      FREE: '1',
      ...b2cSame('2'),
      STANDARD: '3',
      PREMIUM_1: '5',
      PREMIUM_2: '10',
      AGENCY: '20',
      ENTERPRISE_1: '25',
      ENTERPRISE_2: '50',
      ENTERPRISE_3: 'Illimité',
      VENUE: 'Illimité',
      SERVICE: '—',
      CATALOG: 'Illimité',
    },
  },
  {
    category: 'Salles & plans',
    label: 'Prestations marketplace',
    values: {
      FREE: '1',
      ...b2cSame('—'),
      STANDARD: 'Illimité',
      PREMIUM_1: 'Illimité',
      PREMIUM_2: 'Illimité',
      AGENCY: 'Illimité',
      ENTERPRISE_1: 'Illimité',
      ENTERPRISE_2: 'Illimité',
      ENTERPRISE_3: 'Illimité',
      VENUE: '—',
      SERVICE: 'Illimité',
      CATALOG: 'Illimité',
    },
  },
  {
    category: 'Salles & plans',
    label: 'Éditeur de salle 2D / 3D',
    values: {
      FREE: 'Basique',
      ...b2cSame('Complet'),
      STANDARD: 'Standard',
      PREMIUM_1: 'Avancé',
      PREMIUM_2: 'Avancé',
      AGENCY: 'Avancé',
      ENTERPRISE_1: 'Complet',
      ENTERPRISE_2: 'Complet',
      ENTERPRISE_3: 'Complet',
      VENUE: 'Complet',
      SERVICE: '—',
      CATALOG: 'Complet',
    },
  },
  {
    category: 'Salles & plans',
    label: 'Formes de tables & agencements',
    values: {
      FREE: '2 formes',
      ...b2cSame('Toutes formes'),
      STANDARD: '4 formes + grille',
      PREMIUM_1: 'Toutes formes',
      PREMIUM_2: 'Toutes formes',
      AGENCY: 'Toutes formes',
      ENTERPRISE_1: 'Toutes formes',
      ENTERPRISE_2: 'Toutes formes',
      ENTERPRISE_3: 'Toutes formes',
      VENUE: 'Toutes formes',
      SERVICE: '—',
      CATALOG: 'Toutes formes',
    },
  },
  {
    category: 'Salles & plans',
    label: 'Tables / rangées max. (éditeur)',
    values: {
      FREE: '8 tables',
      ...b2cSame('80 tables · 40 rangées'),
      STANDARD: '16 tables · 10 rangées',
      PREMIUM_1: '36 tables · 24 rangées',
      PREMIUM_2: '36 tables · 24 rangées',
      AGENCY: '36 tables · 24 rangées',
      ENTERPRISE_1: '80 tables · 40 rangées',
      ENTERPRISE_2: '80 tables · 40 rangées',
      ENTERPRISE_3: '80 tables · 40 rangées',
      VENUE: '80 tables · 40 rangées',
      SERVICE: '—',
      CATALOG: '80 tables · 40 rangées',
    },
  },
  {
    category: 'Salles & plans',
    label: 'Thèmes d’ambiance & éclairage (12 presets)',
    values: {
      FREE: false,
      ...b2cSame(true),
      STANDARD: true,
      PREMIUM_1: true,
      PREMIUM_2: true,
      AGENCY: true,
      ENTERPRISE_1: true,
      ENTERPRISE_2: true,
      ENTERPRISE_3: true,
      VENUE: true,
      SERVICE: false,
      CATALOG: true,
    },
  },
  {
    category: 'Salles & plans',
    label: 'Scénographie & décors (scène, buffet, VIP, fleurs)',
    values: {
      FREE: false,
      ...b2cSame(true),
      STANDARD: false,
      PREMIUM_1: true,
      PREMIUM_2: true,
      AGENCY: true,
      ENTERPRISE_1: true,
      ENTERPRISE_2: true,
      ENTERPRISE_3: true,
      VENUE: true,
      SERVICE: false,
      CATALOG: true,
    },
  },
  {
    category: 'Salles & plans',
    label: 'Invités simulés (avatars) dans la salle',
    values: {
      FREE: false,
      ...b2cSame(true),
      STANDARD: true,
      PREMIUM_1: true,
      PREMIUM_2: true,
      AGENCY: true,
      ENTERPRISE_1: true,
      ENTERPRISE_2: true,
      ENTERPRISE_3: true,
      VENUE: true,
      SERVICE: false,
      CATALOG: true,
    },
  },
  {
    category: 'Salles & plans',
    label: 'Invités simulés avec photo de la personne',
    values: {
      FREE: false,
      ...b2cSame(true),
      STANDARD: false,
      PREMIUM_1: true,
      PREMIUM_2: true,
      AGENCY: true,
      ENTERPRISE_1: true,
      ENTERPRISE_2: true,
      ENTERPRISE_3: true,
      VENUE: true,
      SERVICE: false,
      CATALOG: true,
    },
  },
  {
    category: 'Salles & plans',
    label: 'Escaliers & balcons (liaisons multi-niveaux)',
    values: {
      FREE: false,
      ...b2cSame(true),
      STANDARD: false,
      PREMIUM_1: true,
      PREMIUM_2: true,
      AGENCY: true,
      ENTERPRISE_1: true,
      ENTERPRISE_2: true,
      ENTERPRISE_3: true,
      VENUE: true,
      SERVICE: false,
      CATALOG: true,
    },
  },
  {
    category: 'Salles & plans',
    label: 'Bâtiments multi-étages (Duplex, Villa, Chapiteau)',
    values: {
      FREE: true,
      ...b2cSame(true),
      STANDARD: true,
      PREMIUM_1: true,
      PREMIUM_2: true,
      AGENCY: true,
      ENTERPRISE_1: true,
      ENTERPRISE_2: true,
      ENTERPRISE_3: true,
      VENUE: true,
      SERVICE: false,
      CATALOG: true,
    },
  },
  {
    category: 'Salles & plans',
    label: 'Rendu 3D showcase & vue animée',
    values: {
      FREE: false,
      ...b2cSame(true),
      STANDARD: false,
      PREMIUM_1: true,
      PREMIUM_2: true,
      AGENCY: true,
      ENTERPRISE_1: true,
      ENTERPRISE_2: true,
      ENTERPRISE_3: true,
      VENUE: true,
      SERVICE: false,
      CATALOG: true,
    },
  },
  {
    category: 'Salles & plans',
    label: 'Thèmes personnalisés & images sur-mesure',
    values: {
      FREE: false,
      ...b2cSame(true),
      STANDARD: false,
      PREMIUM_1: false,
      PREMIUM_2: false,
      AGENCY: false,
      ENTERPRISE_1: true,
      ENTERPRISE_2: true,
      ENTERPRISE_3: true,
      VENUE: true,
      SERVICE: false,
      CATALOG: true,
    },
  },
  {
    category: 'Équipe & rôles',
    label: 'Managers organisation',
    values: {
      FREE: '1',
      ...b2cSame('1'),
      STANDARD: '3',
      PREMIUM_1: '5',
      PREMIUM_2: '10',
      AGENCY: '15',
      ENTERPRISE_1: '18',
      ENTERPRISE_2: '30',
      ENTERPRISE_3: 'Illimité',
      VENUE: '3',
      SERVICE: '2',
      CATALOG: '3',
    },
  },
  {
    category: 'Équipe & rôles',
    label: 'Protocole org. / salle / événement',
    values: {
      FREE: false,
      ...b2cSame(true),
      STANDARD: true,
      PREMIUM_1: true,
      PREMIUM_2: true,
      AGENCY: true,
      ENTERPRISE_1: true,
      ENTERPRISE_2: true,
      ENTERPRISE_3: true,
      VENUE: false,
      SERVICE: false,
      CATALOG: false,
    },
  },
  {
    category: 'Protocole',
    label: 'Scan QR caméra (confirmation de présence)',
    values: {
      FREE: true,
      ...b2cSame(true),
      STANDARD: true,
      PREMIUM_1: true,
      PREMIUM_2: true,
      AGENCY: true,
      ENTERPRISE_1: true,
      ENTERPRISE_2: true,
      ENTERPRISE_3: true,
      VENUE: false,
      SERVICE: false,
      CATALOG: false,
    },
  },
  {
    category: 'Protocole',
    label: 'Notification placement invité (WA / e-mail)',
    values: {
      FREE: true,
      ...b2cSame(true),
      STANDARD: true,
      PREMIUM_1: true,
      PREMIUM_2: true,
      AGENCY: true,
      ENTERPRISE_1: true,
      ENTERPRISE_2: true,
      ENTERPRISE_3: true,
      VENUE: false,
      SERVICE: false,
      CATALOG: false,
    },
  },
  {
    category: 'Protocole',
    label: 'Livraison PDF + GPS dès confirmation de présence',
    values: {
      FREE: true,
      ...b2cSame(true),
      STANDARD: true,
      PREMIUM_1: true,
      PREMIUM_2: true,
      AGENCY: true,
      ENTERPRISE_1: true,
      ENTERPRISE_2: true,
      ENTERPRISE_3: true,
      VENUE: false,
      SERVICE: false,
      CATALOG: false,
    },
  },
  {
    category: 'Intelligence Artificielle & Packs',
    label: 'Jetons IA (budget, invitations, plans de salle)',
    values: {
      FREE: '4 essais offerts',
      ...b2cSame('4 essais offerts'),
      STANDARD: '4 essais offerts',
      PREMIUM_1: '4 essais offerts',
      PREMIUM_2: '4 essais offerts',
      AGENCY: '4 essais offerts',
      ENTERPRISE_1: '4 essais offerts',
      ENTERPRISE_2: '4 essais offerts',
      ENTERPRISE_3: '4 essais offerts',
      VENUE: '4 essais offerts',
      SERVICE: '4 essais offerts',
      CATALOG: '4 essais offerts',
    },
  },
  {
    category: 'Intelligence Artificielle & Packs',
    label: 'Recharge de jetons',
    values: {
      FREE: 'Achat (prix et seuil configurables)',
      ...b2cSame('Achat (prix et seuil configurables)'),
      STANDARD: 'Achat (prix et seuil configurables)',
      PREMIUM_1: 'Achat (prix et seuil configurables)',
      PREMIUM_2: 'Achat (prix et seuil configurables)',
      AGENCY: 'Achat (prix et seuil configurables)',
      ENTERPRISE_1: 'Achat (prix et seuil configurables)',
      ENTERPRISE_2: 'Achat (prix et seuil configurables)',
      ENTERPRISE_3: 'Achat (prix et seuil configurables)',
      VENUE: 'Achat (prix et seuil configurables)',
      SERVICE: 'Achat (prix et seuil configurables)',
      CATALOG: 'Achat (prix et seuil configurables)',
    },
  },
  {
    category: 'Mobile',
    label: 'Application iOS & Android (en construction, non déployée)',
    values: {
      FREE: false,
      ...b2cSame(false),
      STANDARD: false,
      PREMIUM_1: false,
      PREMIUM_2: false,
      AGENCY: false,
      ENTERPRISE_1: false,
      ENTERPRISE_2: false,
      ENTERPRISE_3: false,
    },
  },
  {
    category: 'Mobile',
    label: 'Scan QR protocole (app caméra native — bientôt)',
    values: {
      FREE: false,
      ...b2cSame(false),
      STANDARD: false,
      PREMIUM_1: false,
      PREMIUM_2: false,
      AGENCY: false,
      ENTERPRISE_1: false,
      ENTERPRISE_2: false,
      ENTERPRISE_3: false,
    },
  },
  {
    category: 'Mobile',
    label: 'Notifications push (app — bientôt)',
    values: {
      FREE: false,
      ...b2cSame(false),
      STANDARD: false,
      PREMIUM_1: false,
      PREMIUM_2: false,
      AGENCY: false,
      ENTERPRISE_1: false,
      ENTERPRISE_2: false,
      ENTERPRISE_3: false,
    },
  },
  {
    category: 'Invités',
    label: 'Portail de réponse à l’invitation + badge QR',
    values: {
      FREE: true,
      ...b2cSame(true),
      STANDARD: true,
      PREMIUM_1: true,
      PREMIUM_2: true,
      AGENCY: true,
      ENTERPRISE_1: true,
      ENTERPRISE_2: true,
      ENTERPRISE_3: true,
      VENUE: false,
      SERVICE: false,
      CATALOG: false,
    },
  },
  {
    category: 'Invités',
    label: 'Champs de réponse à l’invitation personnalisables (genre, allergies, boissons, menu)',
    values: {
      FREE: true,
      ...b2cSame(true),
      STANDARD: true,
      PREMIUM_1: true,
      PREMIUM_2: true,
      AGENCY: true,
      ENTERPRISE_1: true,
      ENTERPRISE_2: true,
      ENTERPRISE_3: true,
      VENUE: false,
      SERVICE: false,
      CATALOG: false,
    },
  },
  {
    category: 'Invités',
    label: 'Formulaires de réponse à l’invitation analytiques (export CSV)',
    values: {
      FREE: false,
      ...b2cSame(true),
      STANDARD: false,
      PREMIUM_1: true,
      PREMIUM_2: true,
      AGENCY: true,
      ENTERPRISE_1: true,
      ENTERPRISE_2: true,
      ENTERPRISE_3: true,
      VENUE: false,
      SERVICE: false,
      CATALOG: false,
    },
  },
  {
    category: 'Invités',
    label: 'Envoi invitations (WhatsApp & E-mail)',
    values: {
      FREE: true,
      ...b2cSame(true),
      STANDARD: true,
      PREMIUM_1: true,
      PREMIUM_2: true,
      AGENCY: true,
      ENTERPRISE_1: true,
      ENTERPRISE_2: true,
      ENTERPRISE_3: true,
      VENUE: false,
      SERVICE: false,
      CATALOG: false,
    },
  },
  {
    category: 'Rapports',
    label: 'Export revenus & commissions (admin)',
    values: {
      FREE: false,
      ...b2cSame(true),
      STANDARD: false,
      PREMIUM_1: false,
      PREMIUM_2: false,
      AGENCY: true,
      ENTERPRISE_1: true,
      ENTERPRISE_2: true,
      ENTERPRISE_3: true,
      VENUE: false,
      SERVICE: false,
      CATALOG: false,
    },
  },
  {
    category: 'Support',
    label: 'Support & SLA',
    values: {
      FREE: 'Communauté',
      ...b2cSame('E-mail'),
      STANDARD: 'E-mail',
      PREMIUM_1: 'E-mail',
      PREMIUM_2: 'Prioritaire',
      AGENCY: 'Prioritaire',
      ENTERPRISE_1: 'Prioritaire',
      ENTERPRISE_2: 'Dédié',
      ENTERPRISE_3: 'SLA 24/7',
      VENUE: 'E-mail',
      SERVICE: 'E-mail',
      CATALOG: 'E-mail',
    },
  },
]);

export const ROLE_HIGHLIGHTS = [
  {
    title: 'Manager organisation',
    description: 'Pilote l’équipe, les événements et les modèles.',
    icon: 'shield',
  },
  {
    title: 'Protocole',
    description: 'Scanne les badges à l’entrée, depuis le téléphone. Présence et siège validés.',
    icon: 'scan',
  },
  {
    title: 'Gestionnaire de salle',
    description: 'Publie le lieu, gère les dates et le plan de table.',
    icon: 'building',
  },
  {
    title: 'Métier (prestations & matériel)',
    description: 'Publie prestations et Matériel & Équipements. Les demandes arrivent dans votre espace.',
    icon: 'briefcase',
  },
  {
    title: 'Client marketplace',
    description: 'Cherche une salle, un métier ou du matériel — compare, demande un devis, sans organiser d’événement.',
    icon: 'heart',
  },
  {
    title: 'Commercial plateforme',
    description: 'Parraine des organisations pour EventMaster et suit ses commissions ({commercialPercent} %).',
    icon: 'briefcase',
  },
];

export const PLATFORM_PILLARS = [
  {
    title: 'Salles & plans de table',
    description: 'Dessinez la salle, glissez tables et sièges. Le plan suit l’événement.',
    icon: 'layout',
  },
  {
    title: 'Accueil QR',
    description: 'Scannez le badge à l’entrée, depuis le navigateur du téléphone.',
    icon: 'qr',
  },
  {
    title: 'Application mobile',
    description: 'iOS et Android bientôt. En attendant, tout marche déjà dans le navigateur.',
    icon: 'smartphone',
  },
  {
    title: 'Invitations et réponses à l’invitation',
    description: 'Un lien par invité. PDF, plan et GPS après confirmation et place attribuée.',
    icon: 'mail',
  },
  {
    title: 'Marketplace',
    description: 'Salles, prestataires, matériel & équipements. Acompte {depositPercent} % par défaut, réglable par chaque prestataire · sans commission marketplace.',
    icon: 'calendar'
  },
  {
    title: 'Rôles clairs',
    description: 'Chacun voit seulement ce qu’il gère : organisation, accueil, salle ou prestation.',
    icon: 'users'
  },
  {
    title: 'Espaces séparés',
    description: 'Chaque organisation a son espace. Le compte client n’exige pas d’abonnement.',
    icon: 'lock',
  },
  {
    title: 'Commerciaux plateforme',
    description: 'Les commerciaux EventMaster parrainent des organisations ({commercialPercent} % sur la période facturée).',
    icon: 'trending'
  }
];

export function parsePriceFc(price: string): number {
  return parseInt(price.replace(/[^\d]/g, ''), 10) || 0;
}

export function computePromoSavingsPercent(catalogFc: number, promoFc: number): number | null {
  if (catalogFc <= 0 || promoFc <= 0 || promoFc >= catalogFc) return null;
  return Math.round((1 - promoFc / catalogFc) * 100);
}

export interface PlanCapabilityBadge {
  id: string;
  label: string;
  tone: 'indigo' | 'violet' | 'emerald' | 'amber' | 'rose';
}

export function getPlanCapabilityBadges(
  planId: PlanId,
  db?: {
    roomEditorLevel?: string;
    customTemplates?: boolean;
    mockupOcr?: boolean;
    maxEvents?: number;
    maxRooms?: number;
    maxServices?: number;
  } | null,
): PlanCapabilityBadge[] {
  const badges: PlanCapabilityBadge[] = [];

  if (planId === 'FREE') badges.push({ id: 'starter', label: 'Gratuit', tone: 'emerald' });
  if (B2C_PLAN_IDS.includes(planId)) badges.push({ id: 'b2c', label: 'Particulier', tone: 'amber' });

  // Quotas illimités (>= 9999) : d'après la base quand elle a répondu, sinon d'après l'id.
  // Les badges salles / prestations ne concernent que les forfaits marketplace (sans événements).
  const unlimited = (value?: number) => value != null && value >= 9999;
  const marketplaceOnly = db?.maxEvents != null ? db.maxEvents <= 0 : false;
  const unlimitedRooms = db ? marketplaceOnly && unlimited(db.maxRooms) : planId === 'VENUE' || planId === 'CATALOG';
  const unlimitedServices = db
    ? marketplaceOnly && unlimited(db.maxServices)
    : planId === 'SERVICE' || planId === 'CATALOG';
  if (unlimitedRooms && unlimitedServices) {
    badges.push({ id: 'catalog', label: 'Salles & prestas ∞', tone: 'violet' });
  } else if (unlimitedRooms) {
    badges.push({ id: 'venue', label: 'Salles illimitées', tone: 'emerald' });
  } else if (unlimitedServices) {
    badges.push({ id: 'service', label: 'Prestas illimitées', tone: 'indigo' });
  }

  const editorLevel =
    db?.roomEditorLevel ??
    ([
      'PERSONAL_50',
      'PERSONAL_100',
      'PERSONAL_200',
      'PERSONAL_PLUS',
      'ENTERPRISE_1',
      'ENTERPRISE_2',
      'ENTERPRISE_3',
      'CUSTOM',
      'VENUE',
      'CATALOG',
      'CINEMA_1',
      'CINEMA_3',
    ].includes(planId)
      ? 'complete'
      : ['PREMIUM_1', 'PREMIUM_2', 'AGENCY'].includes(planId)
        ? 'advanced'
        : planId === 'STANDARD'
          ? 'standard'
          : 'basic');
  if (editorLevel === 'complete') {
    badges.push({ id: 'editorComplete', label: 'Éditeur complet', tone: 'indigo' });
  } else if (editorLevel === 'advanced') {
    badges.push({ id: 'editorAdvanced', label: 'Éditeur avancé', tone: 'indigo' });
  } else if (editorLevel === 'standard') {
    badges.push({ id: 'editorStandard', label: 'Éditeur Business', tone: 'indigo' });
  }

  const custom = db?.customTemplates ?? FEATURE_COMPARISON.find((r) => r.label === 'Modèles personnalisés')?.values[planId];
  const mockup = FEATURE_COMPARISON.find((r) => r.label === 'Import maquette (image + palette)')?.values[planId];
  const ocr = db?.mockupOcr ?? FEATURE_COMPARISON.find((r) => r.label === 'OCR texte sur maquette')?.values[planId];
  const rsvpAnalytics = FEATURE_COMPARISON.find((r) => r.label === 'Formulaires de réponse à l’invitation analytiques (export CSV)')?.values[planId];

  if (custom && !B2C_PLAN_IDS.includes(planId)) badges.push({ id: 'custom', label: 'Modèles custom', tone: 'violet' });
  if (mockup && !B2C_PLAN_IDS.includes(planId)) badges.push({ id: 'mockup', label: 'Import maquette', tone: 'violet' });
  if (ocr && !B2C_PLAN_IDS.includes(planId)) badges.push({ id: 'ocr', label: 'OCR maquette', tone: 'violet' });
  if (rsvpAnalytics && !B2C_PLAN_IDS.includes(planId)) badges.push({ id: 'rsvp', label: 'Réponses analytiques', tone: 'emerald' });
  if (db && unlimited(db.maxEvents)) {
    badges.push({ id: 'unlimited', label: 'Volume illimité', tone: 'rose' });
  }

  return badges;
}

/** Prix affiché : `monthlyPriceFc` de la BD en priorité, puis libellé `price`, puis fallback landing. */
export function resolvePlanMonthlyFc(
  plan: Pick<LandingPlan, 'monthlyPriceFc'>,
  db?: { price?: string | null; monthlyPriceFc?: number | null } | null,
): number {
  if (db?.monthlyPriceFc != null && Number.isFinite(db.monthlyPriceFc)) {
    return db.monthlyPriceFc;
  }
  if (db?.price) {
    const parsed = parsePriceFc(db.price);
    if (parsed > 0) return parsed;
  }
  return plan.monthlyPriceFc;
}

export function getPlanDisplayPrice(
  plan: LandingPlan,
  cycle: BillingCycle,
  dbPrice?: string | null,
  dbMonthlyFc?: number | null,
  promoPeriodFc?: number | null,
): string {
  if (plan.id === 'FREE') return formatFc(0);
  const monthlyFc = resolvePlanMonthlyFc(plan, {
    price: dbPrice,
    monthlyPriceFc: dbMonthlyFc,
  });
  if (cycle === 'monthly') {
    if (promoPeriodFc != null && Number.isFinite(promoPeriodFc) && promoPeriodFc >= 0) {
      return formatFc(promoPeriodFc);
    }
    return formatFc(monthlyFc);
  }
  if (promoPeriodFc != null && Number.isFinite(promoPeriodFc) && promoPeriodFc >= 0) {
    return formatFc(annualPromoPayableFromPeriod(monthlyFc, promoPeriodFc, plan.id));
  }
  return formatFc(annualPayableFromPeriod(monthlyFc, plan.id));
}

export function planTierLabel(tier: LandingPlan['tier']): string {
  switch (tier) {
    case 'essentials':
      return 'Découverte';
    case 'personal':
      return 'Particulier';
    case 'business':
      return 'Business';
    case 'premium':
      return 'Business Premium';
    case 'enterprise':
      return 'Business Enterprise';
    case 'venue':
      return 'Salles';
    case 'service':
      return 'Métier';
    case 'catalog':
      return 'Salle + métiers';
    case 'cinema':
      return 'Cinéma';
  }
}
