export const TERMS_VERSION = '2.2';
export const PRIVACY_VERSION = '2.0';
export const REFUND_VERSION = '1.5';
export const LEGAL_LAST_UPDATED = '30 novembre 2026';

/**
 * Commission plateforme sur le montant collecté (billets + dons), en plus de l’abonnement.
 * Taux par défaut ci-dessous, ajustable par l’admin pour une organisation ou un événement,
 * toujours dans cette fourchette. Les prestations obtenues via la marketplace n’y sont pas soumises.
 */
export const COLLECTION_COMMISSION_MIN_PERCENT = 3;
export const COLLECTION_COMMISSION_MAX_PERCENT = 10;

/** Taux de commission par défaut par type de collecte (avant réglage propre à l’organisation ou à l’événement) */
export const TICKETING_RETENTION_PERCENT = 5;
export const DONATIONS_RETENTION_PERCENT = 4;

export function collectionCommissionRangeLabel() {
  return `${COLLECTION_COMMISSION_MIN_PERCENT} % à ${COLLECTION_COMMISSION_MAX_PERCENT} %`;
}

export const LEGAL_DOCUMENTS = {
  TERMS: { type: 'TERMS', version: TERMS_VERSION },
  PRIVACY: { type: 'PRIVACY', version: PRIVACY_VERSION },
} as const;
