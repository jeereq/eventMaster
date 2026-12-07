import type { DonationCurrencyTotals } from '@/lib/donationCurrency';

export type DonationAccessMode = 'all' | 'restricted';

export interface DonationsAccess {
  /** Fonctionnalité globale activée ou désactivée sur la plateforme. */
  enabled: boolean;
  /** 'all' = ouvert à tout le monde sans restrictions · 'restricted' = réservé aux organisations autorisées. */
  mode: DonationAccessMode;
  /** Liste des identifiants d'organisations (tenants) autorisées lorsque mode = 'restricted'. */
  tenantIds: string[];
  /** Montant minimum d'un don libre en Francs Congolais (FC). */
  minAmountFc: number;
  /** Montants suggérés rapides par défaut (FC). */
  defaultSuggestedAmountsFc: number[];
}

export const DEFAULT_DONATIONS_ACCESS: DonationsAccess = {
  enabled: true,
  mode: 'all',
  tenantIds: [],
  minAmountFc: 1000,
  defaultSuggestedAmountsFc: [2500, 5000, 10000, 25000, 50000, 100000],
};

export interface EventDonationsConfig {
  enabled: boolean;
  targetAmountFc: number | null;
  minAmountFc: number;
  cause: string | null;
  /** Nom choisi par l'organisateur à la place de « Don » (ex. « Cadeau des mariés »). null = « Don ». */
  label?: string | null;
  suggestedAmountsFc: number[];
  /** Don minimum en dollars. */
  minAmountUsd?: number;
  /** Montants suggérés en dollars. */
  suggestedAmountsUsd?: number[];
  donorAttendancePass: boolean;
  collectedAmountFc?: number;
  /** Dons payés, cumulés par devise. */
  collectedByCurrency?: DonationCurrencyTotals;
  /** Taux du jour (FC pour 1 $). */
  usdExchangeRateCdf?: number;
  donorsCount?: number;
  allowedByPlatform?: boolean;
}

export const DEFAULT_EVENT_DONATIONS_CONFIG: EventDonationsConfig = {
  enabled: false,
  targetAmountFc: null,
  minAmountFc: 1000,
  cause: null,
  label: null,
  suggestedAmountsFc: [2500, 5000, 10000, 25000, 50000, 100000],
  minAmountUsd: 1,
  suggestedAmountsUsd: [5, 10, 20, 50, 100],
  donorAttendancePass: true,
};

export function resolveDonationsAccess(
  tenantId: string | null | undefined,
  access?: DonationsAccess | null,
): { allowed: boolean; reason: string } {
  if (!access || !access.enabled) {
    return {
      allowed: false,
      reason: 'Les donations à montant libre sont actuellement désactivées sur la plateforme.',
    };
  }

  if (access.mode === 'all') {
    return {
      allowed: true,
      reason: '',
    };
  }

  if (tenantId && access.tenantIds && access.tenantIds.includes(tenantId)) {
    return {
      allowed: true,
      reason: '',
    };
  }

  return {
    allowed: false,
    reason: 'Les donations à montant libre ne sont pas autorisées pour votre organisation. Contactez l’administrateur pour activer cette option.',
  };
}

/** Longueur maximale du nom personnalisé des dons (identique au serveur). */
export const DONATION_LABEL_MAX_LENGTH = 40;

/** Exemples proposés à l'organisateur pour renommer les dons. */
export const DONATION_LABEL_SUGGESTIONS = ['Cadeau des mariés', 'Contribution', 'Participation', 'Soutien', 'Offrande'];

/**
 * Textes affichés aux invités pour les dons. Sans nom personnalisé, on garde les textes d'origine
 * (« Faire un don », « Don »…) ; avec un nom (« Cadeau des mariés »), il remplace « don » partout.
 */
export interface DonationWording {
  /** Nom personnalisé, ou null. */
  custom: string | null;
  /** Onglet / bouton principal : « Faire un don » ou « Cadeau des mariés ». */
  action: string;
  /** Libellé court (barre d'onglets mobile) : « Don » ou le nom (raccourci si trop long). */
  short: string;
  /** Nom seul : « Don » ou « Cadeau des mariés ». */
  name: string;
  /** Dans une phrase : « votre don » ou « votre contribution « Cadeau des mariés » ». */
  yours: string;
}

export function donationWording(label: string | null | undefined): DonationWording {
  const custom = typeof label === 'string' && label.trim() ? label.trim() : null;
  if (!custom) {
    return { custom: null, action: 'Faire un don', short: 'Don', name: 'Don', yours: 'votre don' };
  }
  return {
    custom,
    action: custom,
    short: custom.length > 14 ? `${custom.slice(0, 13).trimEnd()}…` : custom,
    name: custom,
    yours: `votre contribution « ${custom} »`,
  };
}
