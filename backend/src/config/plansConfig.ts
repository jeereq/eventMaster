/** Réduction appliquée au total annuel (12 mois B2B / 4 trimestres B2C). */
export const ANNUAL_DISCOUNT_PERCENT = 10;
export const ANNUAL_PERIOD_COUNT_B2C = 4;
export const ANNUAL_PERIOD_COUNT_DEFAULT = 12;

export type PlanAudience = 'B2B' | 'B2C' | 'VENUE' | 'SERVICE' | 'CATALOG';

export type PlanTypeKey =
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

export interface PlanDefinition {
  name: string;
  price: string;
  monthlyPriceFc: number;
  /** Promotion active — prix réduit affiché sur la landing et appliqué par défaut à la facturation. */
  promoActive?: boolean;
  promoPrice?: string;
  promoMonthlyPriceFc?: number;
  promoLabel?: string;
  description: string;
  /** B2B = organisations. B2C = particuliers. VENUE / SERVICE / CATALOG = catalogue salles & prestas. */
  audience: PlanAudience;
  maxEvents: number;
  maxGuests: number;
  maxTemplates: number;
  /**
   * Modèles d'invitation en brouillon : modifiables mais pas utilisables pour inviter.
   * Ils ne comptent pas dans maxTemplates (modèles utilisables), seulement ici.
   */
  maxTemplateDrafts: number;
  maxRooms: number;
  maxServices: number;
  maxOrgManagers: number;
  customTemplates: boolean;
  customRsvpFields: boolean;
  mockupOcr: boolean;
  protocolQr: boolean;
  seatNotifications: boolean;
  roomThemesFixtures: boolean;
  /** Invités simulés personnalisés : photo de la personne sur son avatar 3D. */
  guestPhotoAvatars: boolean;
  /** Invités simulés (avatars) dans l'éditeur de salle. */
  guestAvatars: boolean;
  adminReports: boolean;
  roomEditorLevel: 'basic' | 'standard' | 'advanced' | 'complete';
  supportLevel: 'community' | 'email' | 'priority' | 'dedicated' | 'sla247';
}

export type PlansConfiguration = Record<PlanTypeKey, PlanDefinition>;

export const PLAN_KEYS: PlanTypeKey[] = [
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

/** Forfaits Cinéma : séances illimitées (hors quota d'événements et d'invités), multiplexe sur devis (Custom). */
export const CINEMA_PLAN_KEYS: PlanTypeKey[] = ['CINEMA_1', 'CINEMA_3'];

export const B2C_PLAN_KEYS: PlanTypeKey[] = [
  'PERSONAL_50',
  'PERSONAL_100',
  'PERSONAL_200',
  'PERSONAL_PLUS',
];
export const VENDOR_PLAN_KEYS: PlanTypeKey[] = ['VENUE', 'SERVICE', 'CATALOG'];
export const B2B_PLAN_KEYS: PlanTypeKey[] = PLAN_KEYS.filter(
  (k) => !B2C_PLAN_KEYS.includes(k) && !VENDOR_PLAN_KEYS.includes(k),
);

export const PAID_PLAN_KEYS: PlanTypeKey[] = PLAN_KEYS.filter((k) => k !== 'FREE');

/** Cache hydraté depuis la table SubscriptionPlan (démarrage serveur / save admin). */
let plansCache: PlansConfiguration | null = null;

export function setPlansCache(plans: PlansConfiguration): void {
  plansCache = plans;
}

export function getCachedPlansConfiguration(): PlansConfiguration {
  return plansCache ?? getDefaultPlans();
}

export function parsePlanAudience(raw?: string | null): PlanAudience {
  if (raw === 'B2C' || raw === 'VENUE' || raw === 'SERVICE' || raw === 'CATALOG') return raw;
  return 'B2B';
}

export function formatPlanPriceFc(amount: number): string {
  return `${amount.toLocaleString('fr-FR')} FC`;
}

/** Équivalent d’une période déjà réduit (affichage secondaire). */
export function annualMonthlyEquivalent(monthlyFc: number): string {
  const discounted = Math.round(monthlyFc * (1 - ANNUAL_DISCOUNT_PERCENT / 100));
  return formatPlanPriceFc(discounted);
}

function organizerPlan(
  rest: Omit<PlanDefinition, 'maxServices' | 'customRsvpFields'> & {
    maxServices?: number;
    customRsvpFields?: boolean;
  },
): PlanDefinition {
  return {
    ...rest,
    maxServices: rest.maxServices ?? 0,
    customRsvpFields: rest.customRsvpFields ?? true,
  };
}

function personalPlan(
  rest: Pick<PlanDefinition, 'name' | 'price' | 'monthlyPriceFc' | 'description' | 'maxGuests'>,
): PlanDefinition {
  return organizerPlan({
    ...rest,
    audience: 'B2C',
    maxEvents: 2,
    maxTemplates: 9999,
    maxTemplateDrafts: 10,
    maxRooms: 2,
    maxServices: 0,
    maxOrgManagers: 3,
    customTemplates: true,
    customRsvpFields: true,
    mockupOcr: true,
    protocolQr: true,
    seatNotifications: true,
    roomThemesFixtures: true,
    guestPhotoAvatars: true,
    guestAvatars: true,
    adminReports: true,
    roomEditorLevel: 'complete',
    supportLevel: 'email',
  });
}

export function getDefaultPlans(): PlansConfiguration {
  return {
    FREE: organizerPlan({
      name: 'Essentiel',
      price: '0 FC',
      monthlyPriceFc: 0,
      description:
        'Découverte : tester EventMaster — flux invitations (Réponse à l’invitation, plan de table, QR, PDF/GPS) ou 1 salle / 1 prestation.',
      audience: 'B2B',
      maxEvents: 1,
      maxGuests: 50,
      maxTemplates: 2,
      maxTemplateDrafts: 2,
      maxRooms: 1,
      maxServices: 1,
      maxOrgManagers: 1,
      customTemplates: false,
      mockupOcr: false,
      protocolQr: true,
      seatNotifications: true,
      roomThemesFixtures: false,
      guestPhotoAvatars: false,
      guestAvatars: false,
      adminReports: false,
      roomEditorLevel: 'basic',
      supportLevel: 'community',
    }),
    PERSONAL_50: personalPlan({
      name: 'Particulier 50',
      price: '72.000 FC',
      monthlyPriceFc: 72000,
      description:
        'Fête privée jusqu’à 50 invités : organisation complète (QR, modèles, éditeur 2D/3D complet), 2 événements, 2 salles — sans catalogue. Facturation trimestrielle.',
      maxGuests: 50,
    }),
    PERSONAL_100: personalPlan({
      name: 'Particulier 100',
      price: '108.000 FC',
      monthlyPriceFc: 108000,
      description:
        'Fête privée jusqu’à 100 invités : organisation complète (QR, modèles, éditeur 2D/3D complet), 2 événements, 2 salles — sans catalogue. Facturation trimestrielle.',
      maxGuests: 100,
    }),
    PERSONAL_200: personalPlan({
      name: 'Particulier 200',
      price: '144.000 FC',
      monthlyPriceFc: 144000,
      description:
        'Fête privée jusqu’à 200 invités : organisation complète (QR, modèles, éditeur 2D/3D complet), 2 événements, 2 salles — sans catalogue. Facturation trimestrielle.',
      maxGuests: 200,
    }),
    PERSONAL_PLUS: personalPlan({
      name: 'Particulier +200',
      price: '216.000 FC',
      monthlyPriceFc: 216000,
      description:
        'Grande fête privée (plus de 200 invités) : organisation complète avec éditeur 2D/3D complet, jusqu’à 540 invités par trimestre, 2 événements, 2 salles — sans catalogue. Facturation trimestrielle.',
      maxGuests: 540,
    }),
    STANDARD: organizerPlan({
      name: 'Business',
      price: '36.000 FC',
      monthlyPriceFc: 36000,
      description:
        'B2B — réceptions, protocole QR, PDF/GPS : 3 salles publiables au catalogue et prestations marketplace illimitées.',
      audience: 'B2B',
      maxEvents: 4,
      maxGuests: 84,
      maxTemplates: 5,
      maxTemplateDrafts: 5,
      maxRooms: 3,
      maxServices: 9999,
      maxOrgManagers: 3,
      customTemplates: false,
      mockupOcr: false,
      protocolQr: true,
      seatNotifications: true,
      roomThemesFixtures: true,
      guestPhotoAvatars: false,
      guestAvatars: true,
      adminReports: false,
      roomEditorLevel: 'standard',
      supportLevel: 'email',
    }),
    PREMIUM_1: organizerPlan({
      name: 'Premium',
      price: '66.000 FC',
      monthlyPriceFc: 66000,
      description:
        'B2B — salles 2D avancées, modèles personnalisés : 5 salles publiables et prestations marketplace illimitées.',
      audience: 'B2B',
      maxEvents: 6,
      maxGuests: 168,
      maxTemplates: 8,
      maxTemplateDrafts: 10,
      maxRooms: 5,
      maxServices: 9999,
      maxOrgManagers: 5,
      customTemplates: true,
      mockupOcr: false,
      protocolQr: true,
      seatNotifications: true,
      roomThemesFixtures: true,
      guestPhotoAvatars: true,
      guestAvatars: true,
      adminReports: false,
      roomEditorLevel: 'advanced',
      supportLevel: 'email',
    }),
    PREMIUM_2: organizerPlan({
      name: 'Premium Plus',
      price: '102.000 FC',
      monthlyPriceFc: 102000,
      description:
        'B2B — protocole complet, OCR, multi-salles : 10 salles publiables et prestations marketplace illimitées.',
      audience: 'B2B',
      maxEvents: 8,
      maxGuests: 264,
      maxTemplates: 10,
      maxTemplateDrafts: 10,
      maxRooms: 10,
      maxServices: 9999,
      maxOrgManagers: 10,
      customTemplates: true,
      mockupOcr: true,
      protocolQr: true,
      seatNotifications: true,
      roomThemesFixtures: true,
      guestPhotoAvatars: true,
      guestAvatars: true,
      adminReports: false,
      roomEditorLevel: 'advanced',
      supportLevel: 'priority',
    }),
    AGENCY: organizerPlan({
      name: 'Agence',
      price: '300.000 FC',
      monthlyPriceFc: 300000,
      description:
        'B2B — agences : 800 invités par mois, 14 événements, 20 salles publiables, 400 SMS inclus, prestations marketplace illimitées, rapports et support prioritaire.',
      audience: 'B2B',
      maxEvents: 14,
      maxGuests: 800,
      maxTemplates: 16,
      maxTemplateDrafts: 20,
      maxRooms: 20,
      maxServices: 9999,
      maxOrgManagers: 15,
      customTemplates: true,
      mockupOcr: true,
      protocolQr: true,
      seatNotifications: true,
      roomThemesFixtures: true,
      guestPhotoAvatars: true,
      guestAvatars: true,
      adminReports: true,
      roomEditorLevel: 'advanced',
      supportLevel: 'priority',
    }),
    ENTERPRISE_1: organizerPlan({
      name: 'Enterprise',
      price: '420.000 FC',
      monthlyPriceFc: 420000,
      description:
        'B2B — volume élevé, éditeur complet : 25 salles publiables, prestations marketplace illimitées, rapports et support prioritaire.',
      audience: 'B2B',
      maxEvents: 15,
      maxGuests: 1140,
      maxTemplates: 18,
      maxTemplateDrafts: 30,
      maxRooms: 25,
      maxServices: 9999,
      maxOrgManagers: 18,
      customTemplates: true,
      mockupOcr: true,
      protocolQr: true,
      seatNotifications: true,
      roomThemesFixtures: true,
      guestPhotoAvatars: true,
      guestAvatars: true,
      adminReports: true,
      roomEditorLevel: 'complete',
      supportLevel: 'priority',
    }),
    ENTERPRISE_2: organizerPlan({
      name: 'Enterprise Pro',
      price: '630.000 FC',
      monthlyPriceFc: 630000,
      description:
        'B2B — agences : 50 salles publiables, prestations marketplace illimitées, éditeur complet et support dédié.',
      audience: 'B2B',
      maxEvents: 25,
      maxGuests: 1680,
      maxTemplates: 30,
      maxTemplateDrafts: 30,
      maxRooms: 50,
      maxServices: 9999,
      maxOrgManagers: 30,
      customTemplates: true,
      mockupOcr: true,
      protocolQr: true,
      seatNotifications: true,
      roomThemesFixtures: true,
      guestPhotoAvatars: true,
      guestAvatars: true,
      adminReports: true,
      roomEditorLevel: 'complete',
      supportLevel: 'dedicated',
    }),
    ENTERPRISE_3: organizerPlan({
      name: 'Enterprise Max',
      price: '840.000 FC',
      monthlyPriceFc: 840000,
      description:
        'B2B — 40 événements et 2 280 invités par mois, salles publiables et prestations marketplace illimitées, multi-agences, SLA 24/7 et onboarding dédié.',
      audience: 'B2B',
      maxEvents: 40,
      maxGuests: 2280,
      maxTemplates: 9999,
      maxTemplateDrafts: 9999,
      maxRooms: 9999,
      maxServices: 9999,
      maxOrgManagers: 9999,
      customTemplates: true,
      mockupOcr: true,
      protocolQr: true,
      seatNotifications: true,
      roomThemesFixtures: true,
      guestPhotoAvatars: true,
      guestAvatars: true,
      adminReports: true,
      roomEditorLevel: 'complete',
      supportLevel: 'sla247',
    }),
    CUSTOM: organizerPlan({
      name: 'Custom',
      price: '1.200.000 FC',
      monthlyPriceFc: 1200000,
      description:
        'B2B — sur mesure, à partir de 1 200 000 FC / mois : 60 événements et 3 240 invités par mois de base, quotas et prix ajustables selon le volume, salles et prestations illimitées, SLA 24/7 et accompagnement dédié.',
      audience: 'B2B',
      maxEvents: 60,
      maxGuests: 3240,
      maxTemplates: 9999,
      maxTemplateDrafts: 9999,
      maxRooms: 9999,
      maxServices: 9999,
      maxOrgManagers: 9999,
      customTemplates: true,
      mockupOcr: true,
      protocolQr: true,
      seatNotifications: true,
      roomThemesFixtures: true,
      guestPhotoAvatars: true,
      guestAvatars: true,
      adminReports: true,
      roomEditorLevel: 'complete',
      supportLevel: 'sla247',
    }),
    CINEMA_1: organizerPlan({
      name: 'Cinéma',
      price: '150.000 FC',
      monthlyPriceFc: 150000,
      description:
        'Cinéma — 1 salle : films, séances et événements illimités, choix du siège, billet valable pour sa seule séance, ventes par séance. Commission de 3 à 10 % sur les billets.',
      audience: 'B2B',
      maxEvents: 9999,
      maxGuests: 300,
      maxTemplates: 10,
      maxTemplateDrafts: 10,
      maxRooms: 1,
      maxServices: 9999,
      maxOrgManagers: 5,
      customTemplates: true,
      mockupOcr: false,
      protocolQr: true,
      seatNotifications: true,
      roomThemesFixtures: true,
      guestPhotoAvatars: false,
      guestAvatars: false,
      adminReports: true,
      roomEditorLevel: 'complete',
      supportLevel: 'priority',
    }),
    CINEMA_3: organizerPlan({
      name: 'Cinéma 3 salles',
      price: '300.000 FC',
      monthlyPriceFc: 300000,
      description:
        'Cinéma — jusqu’à 3 salles : films, séances et événements illimités, choix du siège, billet valable pour sa seule séance, ventes par séance. Multiplexe au-delà : sur devis.',
      audience: 'B2B',
      maxEvents: 9999,
      maxGuests: 600,
      maxTemplates: 20,
      maxTemplateDrafts: 10,
      maxRooms: 3,
      maxServices: 9999,
      maxOrgManagers: 10,
      customTemplates: true,
      mockupOcr: false,
      protocolQr: true,
      seatNotifications: true,
      roomThemesFixtures: true,
      guestPhotoAvatars: false,
      guestAvatars: false,
      adminReports: true,
      roomEditorLevel: 'complete',
      supportLevel: 'priority',
    }),
    VENUE: {
      name: 'Salle',
      price: '17.900 FC',
      monthlyPriceFc: 17900,
      description:
        'Gestionnaire de salles : salles illimitées, éditeur 2D/3D complet — sans prestations, sans événements ni invités.',
      audience: 'VENUE',
      maxEvents: 0,
      maxGuests: 0,
      maxTemplates: 0,
      maxTemplateDrafts: 0,
      maxRooms: 9999,
      maxServices: 0,
      maxOrgManagers: 3,
      customTemplates: false,
      mockupOcr: false,
      protocolQr: false,
      seatNotifications: false,
      roomThemesFixtures: true,
      guestPhotoAvatars: true,
      guestAvatars: true,
      adminReports: false,
      roomEditorLevel: 'complete',
      supportLevel: 'email',
      customRsvpFields: false,
    },
    SERVICE: {
      name: 'Prestataire',
      price: '11.900 FC',
      monthlyPriceFc: 11900,
      description:
        'Prestataire : prestations illimitées (traiteur, photo, DJ…) avec photos, vidéos, rayon et calendrier — sans salles, sans événements ni invités.',
      audience: 'SERVICE',
      maxEvents: 0,
      maxGuests: 0,
      maxTemplates: 0,
      maxTemplateDrafts: 0,
      maxRooms: 0,
      maxServices: 9999,
      maxOrgManagers: 2,
      customTemplates: false,
      mockupOcr: false,
      protocolQr: false,
      seatNotifications: false,
      roomThemesFixtures: false,
      guestPhotoAvatars: false,
      guestAvatars: false,
      adminReports: false,
      roomEditorLevel: 'basic',
      supportLevel: 'email',
      customRsvpFields: false,
    },
    CATALOG: {
      name: 'Salle & presta',
      price: '23.900 FC',
      monthlyPriceFc: 23900,
      description:
        'Les deux : salles et prestations illimitées (éditeur complet) — sans événements ni invités.',
      audience: 'CATALOG',
      maxEvents: 0,
      maxGuests: 0,
      maxTemplates: 0,
      maxTemplateDrafts: 0,
      maxRooms: 9999,
      maxServices: 9999,
      maxOrgManagers: 3,
      customTemplates: false,
      mockupOcr: false,
      protocolQr: false,
      seatNotifications: false,
      roomThemesFixtures: true,
      guestPhotoAvatars: true,
      guestAvatars: true,
      adminReports: false,
      roomEditorLevel: 'complete',
      supportLevel: 'email',
      customRsvpFields: false,
    },
  };
}

export function mergePlan(base: PlanDefinition, override?: Partial<PlanDefinition>): PlanDefinition {
  if (!override) return { ...base };
  const merged = {
    name: override.name ?? base.name,
    price: override.price ?? base.price,
    monthlyPriceFc: override.monthlyPriceFc ?? base.monthlyPriceFc,
    promoActive: override.promoActive ?? base.promoActive ?? false,
    promoPrice: override.promoPrice ?? base.promoPrice,
    promoMonthlyPriceFc: override.promoMonthlyPriceFc ?? base.promoMonthlyPriceFc,
    promoLabel: override.promoLabel ?? base.promoLabel,
    description: override.description ?? base.description,
    audience: override.audience ?? base.audience,
    maxEvents: override.maxEvents ?? base.maxEvents,
    maxGuests: override.maxGuests ?? base.maxGuests,
    maxTemplates: override.maxTemplates ?? base.maxTemplates,
    maxTemplateDrafts: override.maxTemplateDrafts ?? base.maxTemplateDrafts ?? 0,
    maxRooms: override.maxRooms ?? base.maxRooms,
    maxServices: override.maxServices ?? base.maxServices,
    maxOrgManagers: override.maxOrgManagers ?? base.maxOrgManagers,
    customTemplates: override.customTemplates ?? base.customTemplates,
    customRsvpFields: override.customRsvpFields ?? base.customRsvpFields ?? true,
    mockupOcr: override.mockupOcr ?? base.mockupOcr,
    protocolQr: override.protocolQr ?? base.protocolQr,
    seatNotifications: override.seatNotifications ?? base.seatNotifications,
    roomThemesFixtures: override.roomThemesFixtures ?? base.roomThemesFixtures,
    guestPhotoAvatars: override.guestPhotoAvatars ?? base.guestPhotoAvatars ?? false,
    guestAvatars: override.guestAvatars ?? base.guestAvatars ?? true,
    adminReports: override.adminReports ?? base.adminReports,
    roomEditorLevel: override.roomEditorLevel ?? base.roomEditorLevel,
    supportLevel: override.supportLevel ?? base.supportLevel,
  };
  if (override.price && override.monthlyPriceFc == null) {
    const digits = override.price.replace(/[^\d]/g, '');
    merged.monthlyPriceFc = digits ? parseInt(digits, 10) : base.monthlyPriceFc;
  }
  merged.price = formatPlanPriceFc(merged.monthlyPriceFc);
  if (override.promoPrice && override.promoMonthlyPriceFc === undefined) {
    const digits = override.promoPrice.replace(/[^\d]/g, '');
    merged.promoMonthlyPriceFc = digits ? parseInt(digits, 10) : base.promoMonthlyPriceFc;
  }
  return merged;
}

export function getCatalogMonthlyPriceFc(planKey: string): number {
  return getPlanLimits(planKey).monthlyPriceFc;
}

export function getEffectiveMonthlyPriceFc(planKey: string): number {
  const plan = getPlanLimits(planKey);
  if (plan.promoActive && plan.promoMonthlyPriceFc != null && plan.promoMonthlyPriceFc >= 0) {
    return plan.promoMonthlyPriceFc;
  }
  return plan.monthlyPriceFc;
}

export function getPlansConfiguration(): PlansConfiguration {
  // Source de vérité runtime : cache BD. Fallback : défauts code.
  return getCachedPlansConfiguration();
}

export function getPlanLimits(planKey: string): PlanDefinition {
  const plans = getPlansConfiguration();
  const normalized = normalizePlanKey(planKey);
  return plans[normalized] || plans.FREE;
}

/**
 * Quotas effectifs : un compte VENDOR (essai ou payant) n’organise pas d’événements.
 * Un compte client n’a aucun quota SaaS.
 */
export function applyAccountKindToPlan(
  plan: PlanDefinition,
  kind?: string | null,
  planKey?: string,
  pendingPlan?: string | null,
): PlanDefinition {
  if (kind === 'CLIENT') {
    return {
      ...plan,
      maxEvents: 0,
      maxGuests: 0,
      maxTemplates: 0,
      maxTemplateDrafts: 0,
      maxRooms: 0,
      maxServices: 0,
      maxOrgManagers: 0,
      customRsvpFields: false,
    };
  }
  if (kind === 'VENDOR') {
    const isFree = planKey ? normalizePlanKey(planKey) === 'FREE' : false;
    // Un prestataire inscrit sur la voie « prestations » (forfait visé SERVICE) ne gère pas
    // de salle, même pendant l'essai : seule la voie « salle » garde la salle d'essai.
    const serviceTrial = isFree && Boolean(pendingPlan) && normalizePlanKey(String(pendingPlan)) === 'SERVICE';
    return {
      ...plan,
      maxEvents: 0,
      maxGuests: 0,
      maxTemplates: 0,
      maxTemplateDrafts: 0,
      customRsvpFields: false,
      ...(serviceTrial
        ? { maxRooms: 0, description: 'Essai prestataire : 1 prestation, sans salle ni organisation d’événements.' }
        : isFree
          ? { description: 'Essai catalogue : 1 salle et 1 prestation, sans organisation d’événements.' }
          : {}),
    };
  }
  return plan;
}

export function getPlanLimitsForTenant(
  planKey: string,
  accountKind?: string | null,
  pendingPlan?: string | null,
): PlanDefinition {
  const normalized = normalizePlanKey(planKey);
  return applyAccountKindToPlan(getPlanLimits(normalized), accountKind, normalized, pendingPlan);
}

export function mergePlansForSave(
  incomingPlans: Partial<Record<PlanTypeKey, Partial<PlanDefinition>>>,
): PlansConfiguration {
  const defaults = getDefaultPlans();
  const current = getPlansConfiguration();
  const merged = { ...current };

  for (const key of PLAN_KEYS) {
    merged[key] = mergePlan(defaults[key], {
      ...current[key],
      ...(incomingPlans[key] || {}),
    });
  }

  return merged;
}

export function isPaidPlan(planKey: string): boolean {
  return planKey !== 'FREE' && PLAN_KEYS.includes(planKey as PlanTypeKey);
}

const B2B_PAID_KEYS: PlanTypeKey[] = B2B_PLAN_KEYS.filter((k) => k !== 'FREE');

/** Forfaits payants proposés selon le type de compte (essai FREE exclu). */
export function paidPlanKeysForAccountKind(kind?: string | null): PlanTypeKey[] {
  switch (kind) {
    case 'CLIENT':
      // Migration payante : B2C / B2B (→ ORGANIZER) ou Salle / Presta / Salle+presta (→ VENDOR / BOTH)
      return [...B2C_PLAN_KEYS, ...B2B_PAID_KEYS, ...VENDOR_PLAN_KEYS];
    case 'VENDOR':
      return [...VENDOR_PLAN_KEYS];
    case 'BOTH':
      return [...B2C_PLAN_KEYS, ...VENDOR_PLAN_KEYS, ...B2B_PAID_KEYS];
    case 'ORGANIZER':
    default:
      return [...B2C_PLAN_KEYS, ...B2B_PAID_KEYS];
  }
}

export function isPlanAllowedForAccountKind(planKey: string, kind?: string | null): boolean {
  const normalized = normalizePlanKey(planKey);
  if (normalized === 'FREE') return true;
  return paidPlanKeysForAccountKind(kind).includes(normalized);
}

/**
 * Même genre d’abonnement uniquement une fois un forfait payant actif
 * (ex. B2B → uniquement Business / Premium / Enterprise).
 */
export function isPlanAllowedForTenant(
  planKey: string,
  accountKind?: string | null,
  currentPlan?: string | null,
): boolean {
  if (!isPlanAllowedForAccountKind(planKey, accountKind)) return false;
  const normalized = normalizePlanKey(planKey);
  if (normalized === 'FREE') return true;
  const current = normalizePlanKey(currentPlan || 'FREE');
  if (current === 'FREE') return true;
  return getPlanLimits(current).audience === getPlanLimits(normalized).audience;
}

export function planGenreMismatchMessage(planKey: string, currentPlan?: string | null): string {
  const plan = getPlanLimits(planKey);
  const current = getPlanLimits(currentPlan || 'FREE');
  return `Le forfait ${plan.name} n’est pas du même genre que votre abonnement actuel (${current.name}). Restez dans la même famille (Particulier, Business, Salle, Prestataire ou Salle & presta).`;
}

/** Forfait d’inscription à mémoriser (null si gratuit, inconnu ou incompatible avec le kind). */
export function resolvePendingSignupPlan(
  planKey?: string | null,
  accountKind?: string | null,
): PlanTypeKey | null {
  if (!planKey || !String(planKey).trim()) return null;
  const normalized = normalizePlanKey(planKey);
  if (normalized === 'FREE') return null;
  if (!PLAN_KEYS.includes(normalized)) return null;
  if (accountKind === 'CLIENT') return null;
  if (!isPlanAllowedForAccountKind(normalized, accountKind)) return null;
  return normalized;
}

/** Type de compte à poser quand un admin assigne un forfait. */
export function accountKindForPlanAssignment(
  planKey: string,
  currentKind?: string | null,
): 'ORGANIZER' | 'VENDOR' | 'BOTH' | 'CLIENT' {
  const normalized = normalizePlanKey(planKey);
  if (currentKind === 'CLIENT' && normalized === 'FREE') return 'CLIENT';
  if (currentKind === 'CLIENT') {
    if (normalized === 'VENUE' || normalized === 'SERVICE') return 'VENDOR';
    if (normalized === 'CATALOG') return 'BOTH';
    return 'ORGANIZER';
  }
  if (currentKind && isPlanAllowedForAccountKind(normalized, currentKind)) {
    return currentKind as 'ORGANIZER' | 'VENDOR' | 'BOTH' | 'CLIENT';
  }
  if (normalized === 'VENUE' || normalized === 'SERVICE') return 'VENDOR';
  if (normalized === 'CATALOG') return 'BOTH';
  if (B2C_PLAN_KEYS.includes(normalized)) return 'ORGANIZER';
  if (currentKind === 'VENDOR' || currentKind === 'BOTH') return 'BOTH';
  return 'ORGANIZER';
}

export function planAudienceMismatchMessage(planKey: string, kind?: string | null): string {
  if (kind === 'CLIENT') {
    return 'Pour faire évoluer votre compte client, choisissez un forfait Particulier (B2C), Entreprise (B2B), Salle, Prestataire ou Salle & presta.';
  }
  const plan = getPlanLimits(planKey);
  if (kind === 'VENDOR') {
    return `Le forfait ${plan.name} n’est pas destiné aux comptes catalogue. Choisissez Salle, Prestataire ou Salle & presta.`;
  }
  return `Le forfait ${plan.name} n’est pas destiné à ce type de compte. Choisissez un forfait adapté (organisation ou catalogue).`;
}

/** Rétrocompatibilité : anciens identifiants Prisma */
export function normalizePlanKey(planKey: string): PlanTypeKey {
  const legacy: Record<string, PlanTypeKey> = {
    PREMIUM: 'PREMIUM_2',
    ENTERPRISE: 'ENTERPRISE_2',
    PERSONAL: 'PERSONAL_200',
  };
  if (legacy[planKey]) return legacy[planKey];
  if (PLAN_KEYS.includes(planKey as PlanTypeKey)) return planKey as PlanTypeKey;
  return 'FREE';
}

export const MONTH_DURATION_DAYS = 30;
export const QUARTER_DURATION_DAYS = 90;
export const YEAR_DURATION_DAYS = 365;

/** Films et séances : forfaits Cinéma, ou Custom pour un multiplexe (sur devis). */
export function planAllowsCinema(plan?: string | null): boolean {
  if (!plan) return false;
  const key = normalizePlanKey(plan);
  return CINEMA_PLAN_KEYS.includes(key) || key === 'CUSTOM';
}

export const CINEMA_PLAN_REQUIRED_ERROR =
  'Les séances de cinéma demandent le forfait Cinéma (1 salle à 150 000 FC / mois, jusqu’à 3 salles à 300 000 FC / mois). Multiplexe : sur devis.';

export function isB2cPlanKey(planKey: string): boolean {
  const normalized = normalizePlanKey(planKey);
  return B2C_PLAN_KEYS.includes(normalized);
}

/**
 * Organisation particulier (B2C) : forfait Particulier actif, ou essai gratuit ouvert pour un
 * forfait Particulier. Ces comptes organisent des fêtes privées : pas d’événement public.
 */
export function isB2cTenant(plan?: string | null, pendingPlan?: string | null): boolean {
  const current = normalizePlanKey(plan || 'FREE');
  if (isB2cPlanKey(current)) return true;
  return current === 'FREE' && Boolean(pendingPlan) && isB2cPlanKey(String(pendingPlan));
}

export function tenantCanPublishEvents(plan?: string | null, pendingPlan?: string | null): boolean {
  return !isB2cTenant(plan, pendingPlan);
}

/** Durée de licence / facture : trimestre B2C, mois sinon — ou durée demandée (ex. annuel 365 j, −10 %). */
export function resolveDurationDaysForPlan(planKey: string, requested?: number | null): number {
  if (requested != null && Number.isFinite(requested) && requested > 0) return requested;
  if (isB2cPlanKey(planKey)) return QUARTER_DURATION_DAYS;
  return MONTH_DURATION_DAYS;
}

export function isAnnualDurationDays(durationDays?: number | null): boolean {
  return durationDays != null && Number.isFinite(durationDays) && durationDays >= YEAR_DURATION_DAYS;
}

/** 4 trimestres (Particulier) ou 12 mois (B2B / marketplace). */
export function annualPeriodCountForPlanKey(planKey: string): number {
  return isB2cPlanKey(planKey) ? ANNUAL_PERIOD_COUNT_B2C : ANNUAL_PERIOD_COUNT_DEFAULT;
}

/** Prix catalogue d’une facture : 1 période, ou N périodes si annuel (avant −10 %). */
export function periodAmountToInvoiceBase(
  periodFc: number,
  planKey: string,
  durationDays?: number | null,
): number {
  const period = Math.max(0, Math.round(periodFc));
  if (period <= 0) return 0;
  if (isAnnualDurationDays(durationDays)) {
    return period * annualPeriodCountForPlanKey(planKey);
  }
  return period;
}

export function annualPayableFromPeriod(periodFc: number, planKey: string): number {
  const base = periodAmountToInvoiceBase(periodFc, planKey, YEAR_DURATION_DAYS);
  return Math.round(base * (1 - ANNUAL_DISCOUNT_PERCENT / 100));
}

export function annualPromoPayableFromPeriod(
  catalogPeriodFc: number,
  promoPeriodFc: number,
  planKey: string,
): number {
  const catalogAnnual = annualPayableFromPeriod(catalogPeriodFc, planKey);
  const promoAnnual = Math.round(Math.max(0, promoPeriodFc) * annualPeriodCountForPlanKey(planKey));
  return Math.min(promoAnnual, catalogAnnual);
}

export function getPlanBaseAmount(planKey: string, durationDays?: number | null): number {
  if (normalizePlanKey(planKey) === 'FREE') return 0;
  return periodAmountToInvoiceBase(getCatalogMonthlyPriceFc(planKey), planKey, durationDays);
}

export function resolveDefaultPromoApprovedAmount(
  planKey: string,
  durationDays: number | null | undefined,
  promoPeriodFc: number,
): number {
  if (isAnnualDurationDays(durationDays)) {
    return annualPromoPayableFromPeriod(getCatalogMonthlyPriceFc(planKey), promoPeriodFc, planKey);
  }
  return Math.max(0, Math.round(promoPeriodFc));
}

/**
 * Remises par défaut pour checkout / facture / renouvellement :
 * 1) promo catalogue (période ou annuel = min(promo×N, catalogue annuel −10 %))
 * 2) sinon annuel → −ANNUAL_DISCOUNT_PERCENT sur la base catalogue
 * 3) sinon aucune remise
 */
export function resolveDefaultSubscriptionDiscountOptions(
  planKey: string,
  durationDays?: number | null,
): { discountPercent?: number; approvedAmount?: number } {
  if (normalizePlanKey(planKey) === 'FREE') return {};
  const planDef = getPlanLimits(planKey);
  if (planDef.promoActive && planDef.promoMonthlyPriceFc != null && planDef.promoMonthlyPriceFc >= 0) {
    return {
      approvedAmount: resolveDefaultPromoApprovedAmount(
        planKey,
        durationDays,
        planDef.promoMonthlyPriceFc,
      ),
    };
  }
  if (isAnnualDurationDays(durationDays)) {
    return { discountPercent: ANNUAL_DISCOUNT_PERCENT };
  }
  return {};
}

export type TenantBillingCycleKey = 'PERIOD' | 'ANNUAL';

export function billingCycleFromDurationDays(durationDays?: number | null): TenantBillingCycleKey {
  return isAnnualDurationDays(durationDays) ? 'ANNUAL' : 'PERIOD';
}

export function durationDaysFromBillingCycle(
  planKey: string,
  billingCycle?: TenantBillingCycleKey | null,
): number {
  if (billingCycle === 'ANNUAL') return YEAR_DURATION_DAYS;
  return resolveDurationDaysForPlan(planKey);
}
