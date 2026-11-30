/**
 * Règles des remboursements de billets, sans base de données (testées par ticketRefundPolicy.test.ts).
 */

export type RefundMethod = 'MOBILE_MONEY' | 'MANUAL';

/**
 * Mobile Money renvoyé automatiquement quand : le billet a été payé par Mobile Money, on a le numéro,
 * FlexPay Pay Out est configuré et la recette de la séance n'a pas encore été reversée à l'organisateur
 * (l'argent est donc encore chez EventMaster). Sinon l'équipe rembourse à la main.
 */
export function chooseRefundMethod(input: {
  paymentProvider: string | null;
  phone: string | null;
  payoutConfigured: boolean;
  alreadyPaidOutFc: number;
}): { method: RefundMethod; why: string | null } {
  if (input.paymentProvider !== 'flexpay_mobile') {
    return { method: 'MANUAL', why: 'Billet payé par carte : remboursement fait par l’équipe EventMaster.' };
  }
  if (!input.phone) return { method: 'MANUAL', why: 'Numéro Mobile Money inconnu : remboursement fait par l’équipe EventMaster.' };
  if (!input.payoutConfigured) return { method: 'MANUAL', why: 'Remboursement automatique indisponible : fait par l’équipe EventMaster.' };
  if (input.alreadyPaidOutFc > 0) {
    return { method: 'MANUAL', why: 'La recette a déjà été reversée : remboursement à régler avec l’équipe EventMaster.' };
  }
  return { method: 'MOBILE_MONEY', why: null };
}

type SeatTable = { id: string; seats?: Record<string, string | null> };

/** Libère dans le plan les sièges occupés par ces billets (invités). */
export function freeSeatsInPlan<T extends { tables?: SeatTable[] }>(tablePlan: T, guestIds: string[]): { plan: T; freed: number } {
  const ids = new Set(guestIds);
  let freed = 0;
  const tables = (tablePlan.tables || []).map((t) => {
    if (!t.seats) return t;
    let changed = false;
    const seats: Record<string, string | null> = {};
    for (const [k, v] of Object.entries(t.seats)) {
      if (v && ids.has(v)) {
        seats[k] = null;
        freed += 1;
        changed = true;
      } else seats[k] = v;
    }
    return changed ? { ...t, seats } : t;
  });
  return { plan: { ...tablePlan, tables }, freed };
}

/** Choix d'annulation d'une séance. */
export type CancelRefundMode = 'all' | 'none';

export function parseCancelRequest(body: unknown): { ok: true; refund: CancelRefundMode; reason: string } | { ok: false; error: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const refund = b.refund === 'none' ? 'none' : b.refund === 'all' ? 'all' : null;
  if (!refund) return { ok: false, error: 'Choisissez de rembourser les spectateurs ou non.' };
  const reason = String(b.reason || '').trim().slice(0, 300);
  if (!reason) return { ok: false, error: 'Indiquez la raison de l’annulation : elle est envoyée aux spectateurs.' };
  return { ok: true, refund, reason };
}

/** Libellé d'état d'un remboursement pour l'organisateur. */
export function refundStatusLabel(status: string): string {
  switch (status) {
    case 'SUCCESS':
      return 'Remboursé';
    case 'PENDING':
      return 'Remboursement en cours';
    case 'FAILED':
      return 'Remboursement refusé';
    case 'MANUAL':
      return 'À rembourser par EventMaster';
    default:
      return status;
  }
}
