/**
 * Règles d'encaissement FlexPay (pay-in), sans base de données : testées par flexPayPayInPolicy.test.ts.
 *
 * Une commande (billet, don, forfait) peut avoir plusieurs tentatives FlexPay : chaque relance
 * crée un nouveau numéro de transaction. Le numéro courant est dans `flexPayOrderNumber`, les
 * anciens dans `flexPayPreviousOrderNumbers`. Une tentative ancienne peut encore être confirmée
 * par l'opérateur après la relance : elle doit alors payer la commande, ou être signalée comme
 * paiement en double si la commande est déjà payée par une autre tentative.
 */

export type FlexPayCheckOutcome = 'success' | 'failed' | 'pending' | 'unknown';

/** Nombre maximum d'anciens numéros conservés par commande. */
export const MAX_PREVIOUS_FLEXPAY_ORDER_NUMBERS = 10;

/** Ajoute le numéro remplacé par une relance à la liste des anciennes tentatives. */
export function withPreviousFlexPayOrderNumber(previous: readonly string[] | null | undefined, replaced: string | null | undefined): string[] {
  const list = (previous || []).filter((n) => typeof n === 'string' && n.trim());
  const value = String(replaced || '').trim();
  if (!value || list.includes(value)) return list.slice(-MAX_PREVIOUS_FLEXPAY_ORDER_NUMBERS);
  return [...list, value].slice(-MAX_PREVIOUS_FLEXPAY_ORDER_NUMBERS);
}

/** Tous les numéros FlexPay connus d'une commande, le courant en premier. */
export function knownFlexPayOrderNumbers(current: string | null | undefined, previous: readonly string[] | null | undefined): string[] {
  const out: string[] = [];
  const cur = String(current || '').trim();
  if (cur) out.push(cur);
  for (const n of [...(previous || [])].reverse()) {
    const v = String(n || '').trim();
    if (v && !out.includes(v)) out.push(v);
  }
  return out;
}

/**
 * Numéro à vérifier auprès de FlexPay. Le numéro annoncé par un callback n'est retenu que s'il
 * appartient bien à la commande (courant ou ancien) ; sinon on vérifie le numéro courant.
 */
export function pickFlexPayOrderNumberToVerify(
  hint: string | null | undefined,
  current: string | null | undefined,
  previous: readonly string[] | null | undefined,
): string | null {
  const known = knownFlexPayOrderNumbers(current, previous);
  const h = String(hint || '').trim();
  if (h && known.includes(h)) return h;
  return known[0] ?? null;
}

export type PayInDecision =
  /** Rien à faire : commande déjà payée par cette même transaction. */
  | 'already_paid'
  /** Commande déjà payée par une autre transaction, celle-ci aussi confirmée : à rembourser. */
  | 'duplicate'
  /** Transaction confirmée : payer la commande. */
  | 'pay'
  /** Tentative courante refusée : la commande passe en échec. */
  | 'fail'
  /** Ancienne tentative refusée : ne touche pas à la tentative en cours. */
  | 'ignore'
  /** Pas encore de réponse définitive. */
  | 'pending';

/**
 * Décide quoi faire d'une transaction vérifiée auprès de FlexPay.
 * `paidOrderNumber` est le numéro qui a payé la commande (null si inconnu ou non payée).
 */
export function decidePayIn(input: {
  orderPaid: boolean;
  paidOrderNumber: string | null | undefined;
  verifiedOrderNumber: string;
  currentOrderNumber: string | null | undefined;
  status: FlexPayCheckOutcome;
}): PayInDecision {
  const { orderPaid, verifiedOrderNumber, status } = input;
  const paidWith = String(input.paidOrderNumber || '').trim();
  if (orderPaid) {
    if (status !== 'success') return 'already_paid';
    // Payée sans numéro connu (ancienne commande) : on ne peut pas conclure à un doublon.
    if (!paidWith || paidWith === verifiedOrderNumber) return 'already_paid';
    return 'duplicate';
  }
  if (status === 'success') return 'pay';
  if (status === 'failed') {
    return verifiedOrderNumber === String(input.currentOrderNumber || '').trim() ? 'fail' : 'ignore';
  }
  return 'pending';
}

/**
 * Montant encaissé trop faible ? Seuls les débits en francs sont comparés strictement
 * (le montant envoyé à FlexPay est le montant FC de la commande, arrondi). En dollars,
 * le taux du jour peut avoir bougé : on ne bloque pas.
 */
export function isFlexPayAmountShort(input: {
  expectedFc: number;
  checkedAmount: number | null | undefined;
  checkedCurrency: string | null | undefined;
}): boolean {
  const currency = String(input.checkedCurrency || '').trim().toUpperCase();
  if (currency !== 'CDF' && currency !== 'FC') return false;
  const amount = Number(input.checkedAmount);
  if (!Number.isFinite(amount) || amount <= 0) return false;
  const expected = Math.max(1, Math.round(Number(input.expectedFc) || 0));
  return amount + 1 < expected;
}

/** Fenêtre de rattrapage des paiements restés en attente (callback perdu). */
export const PAY_IN_RECONCILE_MIN_AGE_MS = 10 * 60 * 1000;
export const PAY_IN_RECONCILE_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
