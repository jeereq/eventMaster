/**
 * Règles de la discussion devis / réservation, sans base de données (testables).
 *
 * Une conversation réunit le client (organisateur) et le professionnel. Une réservation issue
 * d'un devis reprend la conversation du devis : on ne repart pas d'une page blanche.
 */

export const CONVERSATION_AUTHOR = {
  CLIENT: 'CLIENT',
  VENDOR: 'VENDOR',
  SYSTEM: 'SYSTEM',
} as const;

export const CONVERSATION_KIND = {
  TEXT: 'TEXT',
  QUOTE: 'QUOTE',
  DECLINE: 'DECLINE',
  EVENT: 'EVENT',
} as const;

export const CONVERSATION_MESSAGE_MAX_CHARS = 2000;

export type ConversationSide = 'CLIENT' | 'VENDOR';

/** Message tel que nécessaire au calcul des non-lus. */
export type UnreadCandidate = { authorRole: string; createdAt: Date | string };

/**
 * Nombre de messages de l'autre partie reçus après la dernière lecture.
 * Les étapes automatiques (SYSTEM) ne comptent pas : elles arrivent déjà en notification.
 */
export function countUnread(
  messages: UnreadCandidate[],
  viewer: ConversationSide,
  readAt: Date | string | null | undefined,
): number {
  const since = readAt ? new Date(readAt).getTime() : Number.NEGATIVE_INFINITY;
  let count = 0;
  for (const message of messages) {
    if (message.authorRole === viewer || message.authorRole === CONVERSATION_AUTHOR.SYSTEM) continue;
    if (new Date(message.createdAt).getTime() > since) count += 1;
  }
  return count;
}

/** Plus récente des deux dates de lecture (devis et réservation se partagent la conversation). */
export function latestReadAt(...dates: Array<Date | null | undefined>): Date | null {
  let best: Date | null = null;
  for (const date of dates) {
    if (date && (!best || date.getTime() > best.getTime())) best = date;
  }
  return best;
}

/**
 * Rôle de l'auteur quand le compte est des deux côtés (même organisation cliente et prestataire) :
 * on suit le côté demandé par l'écran, sinon le seul côté possible.
 */
export function resolveAuthorSide(opts: {
  isClient: boolean;
  isVendor: boolean;
  requested?: unknown;
}): ConversationSide | null {
  if (opts.isVendor && !opts.isClient) return 'VENDOR';
  if (opts.isClient && !opts.isVendor) return 'CLIENT';
  if (!opts.isClient && !opts.isVendor) return null;
  return String(opts.requested || '').toUpperCase() === 'CLIENT' ? 'CLIENT' : 'VENDOR';
}

/** Discussion d'une réservation : lisible toujours, fermée à l'écriture une fois annulée ou refusée. */
export function bookingChatClosedReason(status: string): string | null {
  if (status === 'CANCELLED') return 'Cette réservation est annulée : la discussion est en lecture seule.';
  if (status === 'DECLINED') return 'Cette réservation a été refusée : la discussion est en lecture seule.';
  return null;
}

/** Texte nettoyé d'un message, ou une erreur lisible. */
export function readMessageBody(raw: unknown): { body: string } | { error: string } {
  const body = String(raw ?? '').replace(/\r\n/g, '\n').trim();
  if (!body) return { error: 'Écrivez un message pour répondre.' };
  if (body.length > CONVERSATION_MESSAGE_MAX_CHARS) {
    return { error: `Le message ne peut pas dépasser ${CONVERSATION_MESSAGE_MAX_CHARS} caractères.` };
  }
  return { body };
}

/** Aperçu court pour une notification. */
export function messagePreview(body: string, max = 140): string {
  const flat = body.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

const fc = (amount: number) => `${amount.toLocaleString('fr-FR')} FC`;

/**
 * Texte de l'étape automatique ajoutée à la discussion à chaque étape d'une réservation,
 * pour que les deux parties voient l'historique au même endroit que les messages.
 */
export function bookingEventMessage(
  step:
    | { type: 'requested'; amountFc: number; depositFc: number; period?: string | null }
    | { type: 'accepted'; amountFc: number; depositFc: number }
    | { type: 'deposit-marked'; by: ConversationSide; depositFc: number }
    | { type: 'confirmed' }
    | { type: 'declined'; reason?: string | null }
    | { type: 'cancelled'; by: ConversationSide; reason?: string | null; refundDueFc?: number | null }
    | { type: 'dispute'; by: ConversationSide },
): string {
  switch (step.type) {
    case 'requested':
      return `Demande de réservation envoyée${step.period ? ` (${step.period})` : ''} : ${fc(step.amountFc)}, acompte ${fc(step.depositFc)}.`;
    case 'accepted':
      return `Réservation acceptée par le professionnel : ${fc(step.amountFc)}. Acompte attendu : ${fc(step.depositFc)}.`;
    case 'deposit-marked':
      return step.by === 'VENDOR'
        ? `Acompte de ${fc(step.depositFc)} marqué comme reçu par le professionnel.`
        : `Acompte de ${fc(step.depositFc)} signalé comme versé par le client.`;
    case 'confirmed':
      return 'Réservation confirmée. La date est bloquée.';
    case 'declined':
      return `Réservation refusée par le professionnel.${step.reason ? ` Motif : ${step.reason}` : ''}`;
    case 'cancelled': {
      const who = step.by === 'VENDOR' ? 'le professionnel' : 'le client';
      const refund = step.refundDueFc ? ` Acompte à rembourser : ${fc(step.refundDueFc)}.` : '';
      return `Réservation annulée par ${who}.${step.reason ? ` Motif : ${step.reason}` : ''}${refund}`;
    }
    case 'dispute':
      return `Litige signalé par ${step.by === 'VENDOR' ? 'le professionnel' : 'le client'}. L’équipe EventMaster va trancher.`;
    default:
      return '';
  }
}
