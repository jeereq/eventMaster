import {
  loadPlatformSettings,
  type TicketPaymentProvider,
} from './platformSettingsService';
import {
  FLEXPAY_CHECK_URL_BASE,
  FLEXPAY_CORPORATE_PAY_URL,
  buildFlexPayCardBody,
  buildFlexPayCheckUrl,
  buildFlexPayMobileBody,
  flexPayAuthHeader,
  isFlexPayAcceptedCode,
  mapFlexPayTransactionStatus,
  pickFlexPaySecret,
  pickFlexPayUrl,
  type FlexPayCheckStatus,
} from './flexPayCorporateApi';

export { mapFlexPayTransactionStatus, type FlexPayCheckStatus };

export type FlexPayCurrency = 'CDF' | 'USD';
export type FlexPayMethod = 'card' | 'mobile';

export type FlexPayPayRequest = {
  reference: string;
  amount: number;
  currency?: FlexPayCurrency;
  description: string;
  callbackUrl: string;
  approveUrl: string;
  cancelUrl: string;
  declineUrl: string;
  language?: 'fr' | 'en';
};

export type FlexPayMobilePayRequest = {
  reference: string;
  amount: number;
  currency?: FlexPayCurrency;
  phone: string;
  callbackUrl: string;
};

export type FlexPayPayResult = {
  orderNumber: string;
  redirectUrl: string | null;
  raw: Record<string, unknown>;
};

export type FlexPayCheckResult = {
  found: boolean;
  status: FlexPayCheckStatus;
  reference: string | null;
  orderNumber: string | null;
  amount: number | null;
  amountCustomer: number | null;
  currency: string | null;
  channel: string | null;
  providerReference: string | null;
  raw: Record<string, unknown>;
};

export type FlexPayCallbackParsed = {
  reference: string;
  orderNumber: string;
  success: boolean;
  statusRaw: string;
  channel: string | null;
  amountCustomer: number | null;
  providerReference: string | null;
  raw: Record<string, unknown>;
};

/** Données Prisma à merger pour TicketOrder / SubscriptionRequest. */
export type FlexPayMetadataUpdate = {
  flexPayChannel?: string;
  flexPayAmountCustomer?: number;
  flexPayProviderReference?: string;
};

function parseOptionalNumber(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function normalizeFlexPayChannel(value: unknown): string | null {
  const raw = String(value ?? '').trim().toLowerCase();
  return raw || null;
}

function extractProviderReference(src: Record<string, unknown>): string | null {
  const v =
    src.provider_reference ??
    src.providerReference ??
    src.ProviderReference ??
    src.providerRef;
  const s = String(v ?? '').trim();
  return s || null;
}

export function buildFlexPayMetadataUpdate(
  source: {
    channel?: string | null;
    amountCustomer?: number | null;
    providerReference?: string | null;
  },
): FlexPayMetadataUpdate {
  const data: FlexPayMetadataUpdate = {};
  if (source.channel) data.flexPayChannel = source.channel;
  if (source.amountCustomer != null && Number.isFinite(source.amountCustomer)) {
    data.flexPayAmountCustomer = source.amountCustomer;
  }
  if (source.providerReference) data.flexPayProviderReference = source.providerReference;
  return data;
}

/**
 * Construit une référence FlexPay valide et unique (max 25 caractères).
 * FlexPay impose : le paramètre reference ne peut pas dépasser 25 caractères.
 */
export function buildFlexPayReference(prefix: string, id: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9]/g, '').toLowerCase().slice(0, 4);
  const cleanId = id.replace(/[^a-zA-Z0-9]/g, '');
  const shortId = cleanId.slice(-12) || '000000000000';
  const time = (Date.now() % 10000000).toString(36);
  const ref = `${cleanPrefix}_${time}_${shortId}`;
  return ref.slice(0, 25);
}

/** Normalise un numéro RDC vers 243XXXXXXXXX. */
export function normalizeFlexPayPhone(input: string): string | null {
  const digits = String(input || '').replace(/\D/g, '');
  if (!digits) return null;
  let phone = digits;
  if (phone.startsWith('00')) phone = phone.slice(2);
  if (phone.startsWith('0') && phone.length === 10) phone = `243${phone.slice(1)}`;
  if (phone.length === 9 && /^[89]/.test(phone)) phone = `243${phone}`;
  if (!phone.startsWith('243') || phone.length < 12 || phone.length > 13) return null;
  return phone;
}

/**
 * Configuration FlexPay (API corporate v2.0).
 * Le token et le code marchand viennent des variables d'environnement
 * (FLEXPAY_TOKEN / FLEXPAY_MERCHANT, ou les anciennes FLEXPAY_CARD_*), sinon des réglages admin.
 * Mobile Money et carte passent par le même point d'entrée ; la vérification par apicheck.
 */
export function getFlexPayCardConfig() {
  const settings = loadPlatformSettings();
  const env = process.env;
  const token = pickFlexPaySecret(env, ['FLEXPAY_TOKEN', 'FLEXPAY_CARD_TOKEN'], settings.flexPayCardToken);
  const merchant = pickFlexPaySecret(
    env,
    ['FLEXPAY_MERCHANT', 'FLEXPAY_CARD_MERCHANT'],
    settings.flexPayCardMerchant,
  );

  return {
    token,
    merchant,
    payUrl: pickFlexPayUrl(
      env,
      ['FLEXPAY_PAY_URL', 'FLEXPAY_CARD_PAY_URL'],
      settings.flexPayCardPayUrl,
      FLEXPAY_CORPORATE_PAY_URL,
    ),
    checkUrlBase: pickFlexPayUrl(
      env,
      ['FLEXPAY_CHECK_URL', 'FLEXPAY_CARD_CHECK_URL'],
      settings.flexPayCardCheckUrl,
      FLEXPAY_CHECK_URL_BASE,
    ),
    mobilePayUrl: pickFlexPayUrl(
      env,
      ['FLEXPAY_PAY_URL', 'FLEXPAY_MOBILE_PAY_URL'],
      settings.flexPayMobilePayUrl,
      FLEXPAY_CORPORATE_PAY_URL,
    ),
    mobileCheckUrlBase: pickFlexPayUrl(
      env,
      ['FLEXPAY_CHECK_URL', 'FLEXPAY_MOBILE_CHECK_URL'],
      settings.flexPayMobileCheckUrl,
      FLEXPAY_CHECK_URL_BASE,
    ),
  };
}

export function isFlexPayCardConfigured(): boolean {
  const { token, merchant } = getFlexPayCardConfig();
  if (!token || !merchant) return false;
  const bare = token.replace(/^Bearer\s+/i, '').trim().toLowerCase();
  return bare.length > 0 && !bare.includes('mock');
}

/** @deprecated Ne plus utiliser pour court-circuiter un paiement — préférer isFlexPayCardConfigured(). */
export function isFlexPayCardMock(): boolean {
  return !isFlexPayCardConfigured();
}

export function assertFlexPayConfigured(): void {
  if (!isFlexPayCardConfigured()) {
    throw new Error('Paiements FlexPay non configurés (token / merchant manquants).');
  }
}

/** Billets : uniquement FlexPay (plus de Stripe). */
export function resolveTicketCheckoutProvider(): TicketPaymentProvider {
  return 'flexpay_card';
}

/**
 * Crée une session de paiement carte FlexPay (Visa / Mastercard).
 * Doc corporate v2.0 : POST …/paymentService (type 2) → { code: "0", orderNumber, url }
 */
export async function createFlexPayCardCheckout(input: FlexPayPayRequest): Promise<FlexPayPayResult> {
  assertFlexPayConfigured();
  const cfg = getFlexPayCardConfig();
  const body = buildFlexPayCardBody({
    merchant: cfg.merchant,
    reference: input.reference,
    amount: input.amount,
    currency: input.currency || 'CDF',
    callbackUrl: input.callbackUrl,
    approveUrl: input.approveUrl,
    cancelUrl: input.cancelUrl,
    declineUrl: input.declineUrl,
  });

  const res = await fetch(cfg.payUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: flexPayAuthHeader(cfg.token),
    },
    body: JSON.stringify(body),
  });

  const raw = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || !isFlexPayAcceptedCode(raw.code)) {
    throw new Error(String(raw.message || `FlexPay a refusé le paiement (HTTP ${res.status}).`));
  }

  const orderNumber = String(raw.orderNumber || '');
  const redirectUrl = String(raw.url || '');
  if (!orderNumber || !redirectUrl) {
    throw new Error('Réponse FlexPay incomplète (orderNumber / url manquants).');
  }

  return { orderNumber, redirectUrl, raw };
}

/**
 * Déclenche un paiement Mobile Money FlexPay (Airtel / Orange / M-Pesa / Afrimoney).
 * Doc corporate v2.0 : POST …/paymentService (type 1) → { code: "0", orderNumber, message }
 */
export async function createFlexPayMobileCheckout(
  input: FlexPayMobilePayRequest,
): Promise<FlexPayPayResult> {
  assertFlexPayConfigured();
  const cfg = getFlexPayCardConfig();
  const phone = normalizeFlexPayPhone(input.phone);
  if (!phone) {
    throw new Error('Numéro Mobile Money invalide. Utilisez le format 243XXXXXXXXX.');
  }

  const body = buildFlexPayMobileBody({
    merchant: cfg.merchant,
    reference: input.reference,
    phone,
    amount: input.amount,
    currency: input.currency || 'CDF',
    callbackUrl: input.callbackUrl,
  });

  const res = await fetch(cfg.mobilePayUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: flexPayAuthHeader(cfg.token),
    },
    body: JSON.stringify(body),
  });

  const raw = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || !isFlexPayAcceptedCode(raw.code)) {
    throw new Error(
      String(raw.message || `FlexPay Mobile Money a refusé le paiement (HTTP ${res.status}).`),
    );
  }

  const orderNumber = String(raw.orderNumber || raw.order_number || '');
  if (!orderNumber) {
    throw new Error('Réponse FlexPay Mobile Money incomplète (orderNumber manquant).');
  }

  return { orderNumber, redirectUrl: null, raw };
}

async function checkOrderAt(
  baseUrl: string,
  token: string,
  orderNumber: string,
): Promise<FlexPayCheckResult> {
  const url = buildFlexPayCheckUrl(baseUrl, orderNumber);
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: flexPayAuthHeader(token),
    },
  });

  const raw = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!isFlexPayAcceptedCode(raw.code) || !raw.transaction || typeof raw.transaction !== 'object') {
    return {
      found: false,
      status: 'unknown',
      reference: null,
      orderNumber,
      amount: null,
      amountCustomer: null,
      currency: null,
      channel: null,
      providerReference: null,
      raw,
    };
  }

  const tx = raw.transaction as Record<string, unknown>;
  const statusCode = String(tx.status ?? '');
  return {
    found: true,
    status: mapFlexPayTransactionStatus(statusCode),
    reference: tx.reference != null ? String(tx.reference) : null,
    orderNumber: tx.orderNumber != null ? String(tx.orderNumber) : orderNumber,
    amount: parseOptionalNumber(tx.amount),
    amountCustomer: parseOptionalNumber(tx.amountCustomer),
    currency: tx.currency != null ? String(tx.currency) : null,
    channel: normalizeFlexPayChannel(tx.channel),
    providerReference: extractProviderReference(tx),
    raw,
  };
}

/**
 * Vérifie une transaction FlexPay (Mobile Money ou carte) via apicheck.
 * Une seconde adresse n'est interrogée que si elle a été configurée à part.
 */
export async function checkFlexPayCardOrder(orderNumber: string): Promise<FlexPayCheckResult> {
  const cfg = getFlexPayCardConfig();
  if (!cfg.token) throw new Error('FlexPay non configuré.');

  const first = await checkOrderAt(cfg.checkUrlBase, cfg.token, orderNumber);
  if (first.found || cfg.mobileCheckUrlBase === cfg.checkUrlBase) return first;
  return checkOrderAt(cfg.mobileCheckUrlBase, cfg.token, orderNumber);
}

/** Interprète un callback FlexPay (API Paiement v1.5 + variantes Card). */
export function parseFlexPayCallbackPayload(
  body: Record<string, unknown>,
  query: Record<string, unknown>,
): FlexPayCallbackParsed {
  const src = { ...query, ...body };
  const reference = String(
    src.reference || src.Reference || src.merchantReference || src.merchant_reference || '',
  ).trim();
  const orderNumber = String(src.orderNumber || src.order_number || src.OrderNumber || '').trim();
  const statusRaw = String(src.status || src.Status || src.code || '').trim();
  const success =
    statusRaw === '0' ||
    statusRaw.toLowerCase() === 'success' ||
    statusRaw.toLowerCase() === 'approved' ||
    String(src.transactionStatus || '').toLowerCase() === 'success';

  return {
    reference,
    orderNumber,
    success,
    statusRaw,
    channel: normalizeFlexPayChannel(src.channel),
    amountCustomer: parseOptionalNumber(src.amountCustomer ?? src.amount_customer),
    providerReference: extractProviderReference(src),
    raw: src,
  };
}

export function getPublicApiBaseUrl(): string {
  return (
    process.env.API_PUBLIC_URL ||
    process.env.BACKEND_PUBLIC_URL ||
    process.env.BACKEND_URL ||
    `http://localhost:${process.env.PORT || 5001}`
  )
    .trim()
    .replace(/\/$/, '');
}
