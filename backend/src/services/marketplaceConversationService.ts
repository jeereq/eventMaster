import type { Prisma } from '@prisma/client';
import { prisma } from '../db';
import {
  CONVERSATION_AUTHOR,
  CONVERSATION_KIND,
  CONVERSATION_MESSAGE_MAX_CHARS,
  countUnread,
  latestReadAt,
  type ConversationSide,
} from './marketplaceConversationPolicy';

/**
 * Discussion devis / réservation (base de données).
 * - Devis : messages rattachés à la demande.
 * - Réservation : ses propres messages, plus ceux du devis dont elle découle.
 * Un message écrit depuis une réservation issue d'un devis porte les deux liens : il apparaît
 * aussi dans la conversation du devis.
 */

export const conversationMessageSelect = {
  id: true,
  authorRole: true,
  authorUserId: true,
  kind: true,
  body: true,
  createdAt: true,
  bookingId: true,
} as const;

export function inquiryThreadWhere(inquiryId: string): Prisma.MarketplaceInquiryMessageWhereInput {
  return { inquiryId };
}

export function bookingThreadWhere(booking: { id: string; inquiryId: string | null }): Prisma.MarketplaceInquiryMessageWhereInput {
  return booking.inquiryId
    ? { OR: [{ bookingId: booking.id }, { inquiryId: booking.inquiryId }] }
    : { bookingId: booking.id };
}

export async function listThreadMessages(where: Prisma.MarketplaceInquiryMessageWhereInput) {
  return prisma.marketplaceInquiryMessage.findMany({
    where,
    orderBy: { createdAt: 'asc' },
    take: 500,
    select: conversationMessageSelect,
  });
}

/** Marque la conversation comme lue pour un côté, sur le devis et la réservation liés. */
export async function markThreadRead(opts: {
  side: ConversationSide;
  inquiryId?: string | null;
  bookingIds?: string[];
}) {
  const now = new Date();
  const tasks: Promise<unknown>[] = [];
  if (opts.inquiryId) {
    tasks.push(prisma.marketplaceInquiry.updateMany({
      where: { id: opts.inquiryId },
      data: opts.side === 'CLIENT' ? { clientReadAt: now } : { vendorReadAt: now },
    }));
  }
  const bookingIds = (opts.bookingIds || []).filter(Boolean);
  if (bookingIds.length) {
    tasks.push(prisma.marketplaceBooking.updateMany({
      where: { id: { in: bookingIds } },
      data: opts.side === 'CLIENT' ? { organizerReadAt: now } : { vendorReadAt: now },
    }));
  }
  await Promise.all(tasks);
}

/**
 * Étape automatique d'une réservation (acceptée, acompte, confirmée, annulée…) ajoutée à la
 * discussion. Ne bloque jamais l'action métier : une erreur est seulement journalisée.
 */
export async function addBookingEventMessage(
  booking: { id: string; inquiryId: string | null },
  body: string,
  actorUserId?: string | null,
) {
  try {
    await prisma.marketplaceInquiryMessage.create({
      data: {
        bookingId: booking.id,
        inquiryId: booking.inquiryId,
        authorRole: CONVERSATION_AUTHOR.SYSTEM,
        authorUserId: actorUserId ?? null,
        kind: CONVERSATION_KIND.EVENT,
        body: body.slice(0, CONVERSATION_MESSAGE_MAX_CHARS),
      },
    });
  } catch (error) {
    console.warn('[Conversation] étape de réservation non enregistrée:', (error as Error)?.message || error);
  }
}

/**
 * Messages non lus par demande de devis, pour un côté.
 * La lecture la plus récente (devis ou réservation liée) fait foi.
 */
export async function inquiryUnreadCounts(
  side: ConversationSide,
  inquiries: Array<{ id: string; clientReadAt: Date | null; vendorReadAt: Date | null }>,
  linkedBookings: Array<{ inquiryId: string | null; organizerReadAt: Date | null; vendorReadAt: Date | null }> = [],
): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (!inquiries.length) return result;
  const other = side === 'CLIENT' ? CONVERSATION_AUTHOR.VENDOR : CONVERSATION_AUTHOR.CLIENT;
  const rows = await prisma.marketplaceInquiryMessage.findMany({
    where: { inquiryId: { in: inquiries.map((row) => row.id) }, authorRole: other },
    select: { inquiryId: true, authorRole: true, createdAt: true },
  });
  const byInquiry = new Map<string, typeof rows>();
  for (const row of rows) {
    if (!row.inquiryId) continue;
    const list = byInquiry.get(row.inquiryId) || [];
    list.push(row);
    byInquiry.set(row.inquiryId, list);
  }
  const bookingByInquiry = new Map(linkedBookings.filter((b) => b.inquiryId).map((b) => [b.inquiryId as string, b]));
  for (const inquiry of inquiries) {
    const booking = bookingByInquiry.get(inquiry.id);
    const readAt = side === 'CLIENT'
      ? latestReadAt(inquiry.clientReadAt, booking?.organizerReadAt)
      : latestReadAt(inquiry.vendorReadAt, booking?.vendorReadAt);
    result.set(inquiry.id, countUnread(byInquiry.get(inquiry.id) || [], side, readAt));
  }
  return result;
}

/** Messages non lus et dernier message par réservation, du point de vue de chaque ligne. */
export async function bookingConversationSummaries(
  bookings: Array<{
    id: string;
    inquiryId: string | null;
    viewerSide: ConversationSide;
    organizerReadAt: Date | null;
    vendorReadAt: Date | null;
    inquiryClientReadAt?: Date | null;
    inquiryVendorReadAt?: Date | null;
  }>,
): Promise<Map<string, { unread: number; messageCount: number; lastMessage: { body: string; createdAt: Date; authorRole: string; kind: string } | null }>> {
  const result = new Map<string, { unread: number; messageCount: number; lastMessage: { body: string; createdAt: Date; authorRole: string; kind: string } | null }>();
  if (!bookings.length) return result;
  const bookingIds = bookings.map((b) => b.id);
  const inquiryIds = bookings.map((b) => b.inquiryId).filter((id): id is string => Boolean(id));
  const rows = await prisma.marketplaceInquiryMessage.findMany({
    where: {
      OR: [
        { bookingId: { in: bookingIds } },
        ...(inquiryIds.length ? [{ inquiryId: { in: inquiryIds } }] : []),
      ],
    },
    orderBy: { createdAt: 'asc' },
    select: { id: true, bookingId: true, inquiryId: true, authorRole: true, kind: true, body: true, createdAt: true },
  });
  for (const booking of bookings) {
    const seen = new Set<string>();
    const thread = rows.filter((row) => {
      const match = row.bookingId === booking.id || (booking.inquiryId && row.inquiryId === booking.inquiryId);
      if (!match || seen.has(row.id)) return false;
      seen.add(row.id);
      return true;
    });
    const readAt = booking.viewerSide === 'CLIENT'
      ? latestReadAt(booking.organizerReadAt, booking.inquiryClientReadAt)
      : latestReadAt(booking.vendorReadAt, booking.inquiryVendorReadAt);
    const last = thread[thread.length - 1];
    result.set(booking.id, {
      unread: countUnread(thread, booking.viewerSide, readAt),
      messageCount: thread.filter((row) => row.authorRole !== CONVERSATION_AUTHOR.SYSTEM).length,
      lastMessage: last
        ? { body: last.body.slice(0, 280), createdAt: last.createdAt, authorRole: last.authorRole, kind: last.kind }
        : null,
    });
  }
  return result;
}
