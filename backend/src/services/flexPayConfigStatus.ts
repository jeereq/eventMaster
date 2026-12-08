/**
 * État de la configuration FlexPay (encaissements et versements), sans jamais exposer de valeur :
 * seulement les noms des variables manquantes. Testé par flexPayConfigStatus.test.ts.
 */

type Env = Record<string, string | undefined>;

export type FlexPayConfigIssue = { level: 'error' | 'warning'; message: string };

export type FlexPayConfigStatus = {
  payIn: boolean;
  payOut: boolean;
  issues: FlexPayConfigIssue[];
};

function has(env: Env, key: string): boolean {
  return Boolean((env[key] || '').trim());
}

function isLocalUrl(value: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:|\/|$)/i.test(value.trim());
}

export function describeFlexPayConfig(
  env: Env,
  adminSettings: { flexPayCardToken?: string; flexPayCardMerchant?: string } = {},
): FlexPayConfigStatus {
  const issues: FlexPayConfigIssue[] = [];
  const production = (env.NODE_ENV || '').trim() === 'production';

  // Encaissements : token + code marchand (variables, anciens noms, ou réglages admin).
  const token =
    (env.FLEXPAY_TOKEN || '').trim() || (env.FLEXPAY_CARD_TOKEN || '').trim() || (adminSettings.flexPayCardToken || '').trim();
  const merchant =
    (env.FLEXPAY_MERCHANT || '').trim() ||
    (env.FLEXPAY_CARD_MERCHANT || '').trim() ||
    (adminSettings.flexPayCardMerchant || '').trim();
  const missingPayIn = [!token ? 'FLEXPAY_TOKEN' : null, !merchant ? 'FLEXPAY_MERCHANT' : null].filter(Boolean);
  const mockToken = /mock/i.test(token.replace(/^Bearer\s+/i, ''));
  if (missingPayIn.length) {
    issues.push({
      level: 'error',
      message: `Encaissements FlexPay désactivés : ${missingPayIn.join(' et ')} manquant (variables d'environnement ou réglages admin). Tout paiement en ligne est refusé.`,
    });
  } else if (mockToken) {
    issues.push({ level: 'error', message: 'Encaissements FlexPay désactivés : FLEXPAY_TOKEN est un jeton de test (« mock »).' });
  }
  if (!has(env, 'FLEXPAY_TOKEN') && has(env, 'FLEXPAY_CARD_TOKEN')) {
    issues.push({ level: 'warning', message: 'FLEXPAY_CARD_TOKEN est un ancien nom : renommez-le FLEXPAY_TOKEN.' });
  }
  if (!has(env, 'FLEXPAY_MERCHANT') && has(env, 'FLEXPAY_CARD_MERCHANT')) {
    issues.push({ level: 'warning', message: 'FLEXPAY_CARD_MERCHANT est un ancien nom : renommez-le FLEXPAY_MERCHANT.' });
  }

  // Adresse publique de l'API : URL de callback, de retour carte et de callback des versements.
  const apiUrl = (env.API_PUBLIC_URL || env.BACKEND_PUBLIC_URL || env.BACKEND_URL || '').trim();
  if (!apiUrl) {
    issues.push({
      level: production ? 'error' : 'warning',
      message:
        'API_PUBLIC_URL manquant : FlexPay reçoit une adresse localhost pour ses callbacks et le retour de la page carte. Les confirmations n’arrivent alors que par la vérification de l’app et le rattrapage.',
    });
  } else if (production && (isLocalUrl(apiUrl) || !/^https:\/\//i.test(apiUrl))) {
    issues.push({ level: 'error', message: 'API_PUBLIC_URL doit être l’adresse https publique de l’API, joignable par FlexPay.' });
  }
  const frontendUrl = (env.FRONTEND_URL || '').trim();
  if (!frontendUrl) {
    issues.push({
      level: production ? 'error' : 'warning',
      message: 'FRONTEND_URL manquant : après un paiement carte, le client est renvoyé vers localhost.',
    });
  } else if (production && isLocalUrl(frontendUrl)) {
    issues.push({ level: 'error', message: 'FRONTEND_URL pointe vers localhost en production.' });
  }

  // Versements (remboursements, reversements aux organisateurs et prestataires).
  const base = has(env, 'FLEXPAY_PAYOUT_BASE_URL');
  const missingPayOut = [
    has(env, 'FLEXPAY_PAYOUT_USERNAME') ? null : 'FLEXPAY_PAYOUT_USERNAME',
    has(env, 'FLEXPAY_PAYOUT_PASSWORD') ? null : 'FLEXPAY_PAYOUT_PASSWORD',
    has(env, 'FLEXPAY_PAYOUT_MERCHANT') ? null : 'FLEXPAY_PAYOUT_MERCHANT',
    base || has(env, 'FLEXPAY_PAYOUT_AUTH_URL') ? null : 'FLEXPAY_PAYOUT_BASE_URL (ou FLEXPAY_PAYOUT_AUTH_URL)',
    base || has(env, 'FLEXPAY_PAYOUT_PAY_URL') ? null : 'FLEXPAY_PAYOUT_PAY_URL',
    base || has(env, 'FLEXPAY_PAYOUT_CHECK_URL') ? null : 'FLEXPAY_PAYOUT_CHECK_URL',
  ].filter((v): v is string => Boolean(v));
  if (missingPayOut.length) {
    issues.push({
      level: 'warning',
      message: `Versements FlexPay désactivés (${missingPayOut.join(', ')} manquant) : remboursements Mobile Money et reversements automatiques passent en traitement manuel.`,
    });
  }

  return {
    payIn: missingPayIn.length === 0 && !mockToken,
    payOut: missingPayOut.length === 0,
    issues,
  };
}
