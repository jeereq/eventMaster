import { formatFlexPayApiAmount, type FlexPayChargeCurrency } from './flexPayChargeCurrency.ts';

/**
 * API de Paiement Corporate FlexPaie (doc v2.0, 23/05/2026).
 *
 * - Un seul point d'entrée pour Mobile Money (type 1) et carte bancaire (type 2) :
 *   POST https://corporateapi.flexpay.cd/api/rest/v1/paymentService
 * - Vérification autonome d'une transaction :
 *   GET https://apicheck.flexpaie.com/api/rest/v1/check/{orderNumber}
 *
 * Ce module ne fait aucun appel réseau : il construit les adresses et les corps de requête,
 * pour qu'ils restent testables sans base ni secrets.
 */

export const FLEXPAY_CORPORATE_PAY_URL = 'https://corporateapi.flexpay.cd/api/rest/v1/paymentService';
export const FLEXPAY_CHECK_URL_BASE = 'https://apicheck.flexpaie.com/api/rest/v1/check';

/** Anciennes passerelles FlexPay, remplacées par l'API corporate. */
const LEGACY_FLEXPAY_HOSTS = ['cardpayment.flexpay.cd', 'backend.flexpay.cd'];

export function isLegacyFlexPayUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return LEGACY_FLEXPAY_HOSTS.includes(host);
  } catch {
    return false;
  }
}

/**
 * Choisit une adresse FlexPay : variables d'environnement d'abord (dans l'ordre donné),
 * puis le réglage plateforme, puis l'adresse par défaut. Un réglage enregistré qui pointe
 * encore vers une ancienne passerelle est ignoré, sinon il masquerait la nouvelle API.
 */
export function pickFlexPayUrl(
  env: Record<string, string | undefined>,
  envKeys: string[],
  settingValue: string | undefined,
  fallback: string,
): string {
  for (const key of envKeys) {
    const value = env[key]?.trim();
    if (value) return value;
  }
  const setting = (settingValue || '').trim();
  if (setting && !isLegacyFlexPayUrl(setting)) return setting;
  return fallback;
}

/** Premier secret non vide : variables d'environnement d'abord, réglage plateforme ensuite. */
export function pickFlexPaySecret(
  env: Record<string, string | undefined>,
  envKeys: string[],
  settingValue: string | undefined,
): string {
  for (const key of envKeys) {
    const value = env[key]?.trim();
    if (value) return value;
  }
  return (settingValue || '').trim();
}

export function flexPayAuthHeader(token: string): string {
  const t = token.trim();
  return /^Bearer\s+/i.test(t) ? t : `Bearer ${t}`;
}

/** FlexPay limite la référence à 25 caractères. */
export function clampFlexPayReference(reference: string): string {
  return reference.trim().slice(0, 25);
}

export type FlexPayMobileBodyInput = {
  merchant: string;
  reference: string;
  phone: string;
  amount: number;
  currency: FlexPayChargeCurrency;
  callbackUrl: string;
};

/** Corps d'une demande Mobile Money (type 1). */
export function buildFlexPayMobileBody(input: FlexPayMobileBodyInput) {
  return {
    merchant: input.merchant,
    type: '1',
    phone: input.phone,
    reference: clampFlexPayReference(input.reference),
    amount: formatFlexPayApiAmount(input.amount, input.currency),
    currency: input.currency,
    callback_url: input.callbackUrl,
  };
}

export type FlexPayCardBodyInput = {
  merchant: string;
  reference: string;
  amount: number;
  currency: FlexPayChargeCurrency;
  callbackUrl: string;
  approveUrl: string;
  cancelUrl: string;
  declineUrl: string;
};

/** Corps d'une demande carte bancaire (type 2). La réponse porte l'url de la page de paiement. */
export function buildFlexPayCardBody(input: FlexPayCardBodyInput) {
  return {
    merchant: input.merchant,
    type: '2',
    reference: clampFlexPayReference(input.reference),
    amount: formatFlexPayApiAmount(input.amount, input.currency),
    currency: input.currency,
    callback_url: input.callbackUrl,
    approve_url: input.approveUrl,
    cancel_url: input.cancelUrl,
    decline_url: input.declineUrl,
  };
}

export function buildFlexPayCheckUrl(baseUrl: string, orderNumber: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/${encodeURIComponent(orderNumber)}`;
}

export type FlexPayCheckStatus = 'success' | 'failed' | 'pending' | 'unknown';

/**
 * Statut d'une transaction (doc « Vérification de Transaction » v2.0) :
 * 0 réussie · 1 échouée · 2 en attente · 3 sera remboursée · 4 remboursée · 5 annulée par le marchand.
 * Une transaction qui va être remboursée ne sera jamais encaissée : elle compte comme échouée.
 */
export function mapFlexPayTransactionStatus(statusCode: string): FlexPayCheckStatus {
  switch (String(statusCode ?? '').trim()) {
    case '0':
      return 'success';
    case '1':
    case '3':
    case '4':
    case '5':
      return 'failed';
    case '2':
      return 'pending';
    default:
      return 'unknown';
  }
}

/** FlexPay renvoie parfois « 0 » et parfois « 0.0 » pour une requête acceptée. */
export function isFlexPayAcceptedCode(code: unknown): boolean {
  const c = String(code ?? '').trim();
  return c === '0' || c === '0.0';
}

/** Message montré quand les identifiants FlexPay manquent ou sont refusés (le détail va dans les journaux). */
export const FLEXPAY_UNAVAILABLE_MESSAGE =
  'Le paiement en ligne est momentanément indisponible. Réessayez plus tard ou contactez le support.';

/** Un message FlexPay est-il lisible par un client (et pas une trace technique) ? */
function isReadableFlexPayMessage(message: string): boolean {
  const m = message.trim();
  if (m.length < 6 || m.length > 200) return false;
  if (/[{}<>]|exception|stack|sql|null|undefined|token|merchant|bearer|unauthori[sz]ed|http\s*\d/i.test(m)) return false;
  return /\s/.test(m);
}

/**
 * Message d'erreur clair pour le client quand FlexPay refuse d'ouvrir un paiement.
 * `httpStatus` 0 = FlexPay injoignable (réseau, délai dépassé).
 */
export function flexPayStartErrorMessage(input: {
  httpStatus: number;
  flexPayMessage?: unknown;
  method: 'mobile' | 'card';
}): string {
  const { httpStatus } = input;
  if (httpStatus === 401 || httpStatus === 403) return FLEXPAY_UNAVAILABLE_MESSAGE;
  if (httpStatus === 0 || httpStatus >= 500) {
    return 'FlexPay ne répond pas pour le moment. Réessayez dans quelques minutes.';
  }
  const message = String(input.flexPayMessage ?? '').trim();
  if (message && isReadableFlexPayMessage(message)) {
    return `Paiement refusé par FlexPay : ${message.replace(/[.\s]+$/, '')}.`;
  }
  return input.method === 'mobile'
    ? 'Le paiement Mobile Money n’a pas pu être lancé. Vérifiez le numéro et le solde, puis réessayez.'
    : 'Le paiement par carte n’a pas pu être lancé. Réessayez dans quelques minutes.';
}
