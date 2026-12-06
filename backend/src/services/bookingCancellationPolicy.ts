/**
 * Annulation d'une réservation confirmée du catalogue et litiges.
 *
 * Barème de l'acompte rendu à l'organisateur :
 * - l'organisateur annule 30 jours ou plus avant la date : 100 % ;
 * - entre 7 et 29 jours avant : 50 % ;
 * - moins de 7 jours avant : rien ;
 * - le prestataire annule : 100 %, quelle que soit la date.
 *
 * Le remboursement est fait par l'équipe EventMaster (Super Admin) : la plateforme
 * enregistre le montant dû, puis le Super Admin le marque remboursé.
 */

export const FULL_REFUND_DAYS = 30;
export const HALF_REFUND_DAYS = 7;
/** Délai après la date de l'événement pendant lequel un litige peut encore être signalé. */
export const DISPUTE_WINDOW_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

export type CancellingParty = 'ORGANIZER' | 'VENDOR';

export type CancellationTerms = {
  /** Jours pleins entre maintenant et la date de l'événement. */
  daysBefore: number;
  /** Part de l'acompte rendue, entre 0 et 1. */
  refundRate: number;
  /** Montant à rendre, en francs, arrondi à l'unité inférieure. */
  refundFc: number;
};

function utcDay(date: Date): number {
  return Math.floor(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / DAY_MS);
}

export function daysBeforeEvent(eventDate: Date, now: Date): number {
  return utcDay(eventDate) - utcDay(now);
}

export function refundRateFor(party: CancellingParty, daysBefore: number): number {
  if (party === 'VENDOR') return 1;
  if (daysBefore >= FULL_REFUND_DAYS) return 1;
  if (daysBefore >= HALF_REFUND_DAYS) return 0.5;
  return 0;
}

/** Conditions d'annulation, ou une erreur si l'annulation n'est plus possible. */
export function cancellationTerms(params: {
  party: CancellingParty;
  eventDate: Date;
  now: Date;
  /** Acompte payé en ligne via EventMaster (0 si réglé hors plateforme). */
  paidDepositFc: number;
}): { error: string } | CancellationTerms {
  const daysBefore = daysBeforeEvent(params.eventDate, params.now);
  if (daysBefore < 0) {
    return { error: 'La date est passée : signalez plutôt un litige si la prestation pose problème.' };
  }
  const refundRate = refundRateFor(params.party, daysBefore);
  const paid = Math.max(0, Math.floor(params.paidDepositFc || 0));
  return { daysBefore, refundRate, refundFc: Math.floor(paid * refundRate) };
}

const DISPUTABLE_STATUSES = new Set(['CONFIRMED', 'COMPLETED', 'CANCELLED']);

/** Raison de refuser un signalement de litige, sinon null. */
export function disputeError(booking: {
  status: string;
  eventDate: Date;
  eventEndDate: Date | null;
  disputeStatus: string | null;
  hasPaidDeposit: boolean;
}, now: Date): string | null {
  if (booking.disputeStatus === 'OPEN') return 'Un litige est déjà ouvert sur cette réservation.';
  if (!DISPUTABLE_STATUSES.has(booking.status)) {
    return 'Un litige ne peut être signalé que sur une réservation confirmée, terminée ou annulée.';
  }
  if (booking.status === 'CANCELLED' && !booking.hasPaidDeposit) {
    return 'Cette réservation annulée n’a pas d’acompte payé en ligne : rien à arbitrer.';
  }
  const end = booking.eventEndDate ?? booking.eventDate;
  if (daysBeforeEvent(end, now) < -DISPUTE_WINDOW_DAYS) {
    return `Le délai de signalement (${DISPUTE_WINDOW_DAYS} jours après l’événement) est dépassé.`;
  }
  return null;
}

/** Filtre Prisma : réservations sans litige ouvert ni remboursement en attente. */
export const NO_OPEN_DISPUTE = {
  AND: [
    { OR: [{ disputeStatus: null }, { disputeStatus: { not: 'OPEN' } }] },
    { OR: [{ refundDueFc: null }, { refundDueFc: 0 }, { refundedAt: { not: null } }] },
  ],
};

/**
 * Le reversement de l'acompte au prestataire attend tant qu'un litige est ouvert, ou
 * qu'un remboursement reste à faire (annulation ou litige tranché) : le Super Admin tranche d'abord.
 */
export function depositPayoutHeld(booking: {
  status: string;
  disputeStatus: string | null;
  refundDueFc: number | null;
  refundedAt: Date | null;
} | null | undefined): boolean {
  if (!booking) return false;
  if (booking.disputeStatus === 'OPEN') return true;
  return (booking.refundDueFc ?? 0) > 0 && !booking.refundedAt;
}
