/**
 * Barème d'annulation d'une réservation confirmée (même règle que le serveur,
 * backend/src/services/bookingCancellationPolicy.ts) : sert à prévenir l'utilisateur
 * avant qu'il confirme. Le serveur reste seul juge du montant.
 */

export const FULL_REFUND_DAYS = 30;
export const HALF_REFUND_DAYS = 7;
export const DISPUTE_WINDOW_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

function utcDay(date: Date): number {
  return Math.floor(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / DAY_MS);
}

export function daysBeforeEvent(eventDate: Date, now: Date): number {
  return utcDay(eventDate) - utcDay(now);
}

export function refundRateFor(party: 'ORGANIZER' | 'VENDOR', daysBefore: number): number {
  if (party === 'VENDOR') return 1;
  if (daysBefore >= FULL_REFUND_DAYS) return 1;
  if (daysBefore >= HALF_REFUND_DAYS) return 0.5;
  return 0;
}

export type CancellationPreview = {
  daysBefore: number;
  refundRate: number;
  refundFc: number;
  /** Phrase à afficher avant confirmation. */
  message: string;
};

const fc = (n: number) => `${n.toLocaleString('fr-FR')} FC`;

export function cancellationPreview(params: {
  party: 'ORGANIZER' | 'VENDOR';
  eventDate: string | Date;
  now: Date;
  paidDepositFc: number | null | undefined;
}): CancellationPreview | null {
  const daysBefore = daysBeforeEvent(new Date(params.eventDate), params.now);
  if (daysBefore < 0) return null;
  const refundRate = refundRateFor(params.party, daysBefore);
  const paid = Math.max(0, Math.floor(params.paidDepositFc || 0));
  const refundFc = Math.floor(paid * refundRate);
  let message: string;
  if (!paid) {
    message = 'L’acompte n’a pas été payé via EventMaster : réglez un éventuel remboursement directement entre vous.';
  } else if (params.party === 'VENDOR') {
    message = `Vous annulez : l’organisateur sera remboursé de tout son acompte (${fc(refundFc)}), EventMaster le retiendra sur votre reversement ou vous le réclamera.`;
  } else if (refundRate === 1) {
    message = `Vous annulez ${daysBefore} jours avant : tout l’acompte vous sera rendu (${fc(refundFc)}).`;
  } else if (refundRate > 0) {
    message = `Vous annulez ${daysBefore} jours avant : la moitié de l’acompte vous sera rendue (${fc(refundFc)}).`;
  } else {
    message = `Vous annulez moins de ${HALF_REFUND_DAYS} jours avant : l’acompte (${fc(paid)}) reste acquis au prestataire.`;
  }
  return { daysBefore, refundRate, refundFc, message };
}

/** Un litige peut-il être signalé sur cette réservation ? */
export function canReportDispute(item: {
  status: string;
  eventDate: string;
  eventEndDate?: string | null;
  dispute?: { status: string } | null;
  depositPayment?: { status: string } | null;
}, now: Date): boolean {
  if (item.dispute?.status === 'OPEN') return false;
  if (!['CONFIRMED', 'COMPLETED', 'CANCELLED'].includes(item.status)) return false;
  if (item.status === 'CANCELLED' && item.depositPayment?.status !== 'PAID') return false;
  const end = new Date(item.eventEndDate || item.eventDate);
  return daysBeforeEvent(end, now) >= -DISPUTE_WINDOW_DAYS;
}
