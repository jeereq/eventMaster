'use client';

import React, { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Alert, Modal } from '@/components/ui';
import { useFallbackPollInterval, useRealtimeRefresh } from '@/context/RealtimeContext';
import { isNotificationOf, notificationRef } from '@/lib/realtimeStream';
import { PLATFORM_NOTIFICATION_TYPE } from '@/config/platformNotifications';
import type { MarketplaceBookingItem, MarketplaceInquiryThreadMessage } from '@/lib/marketplace';
import {
  ConversationComposer,
  ConversationMessageList,
  mergeConversationMessages,
} from '@/components/marketplace/MarketplaceConversation';

const POLL_OFFLINE_MS = 5_000;
/** Temps réel actif : simple filet de sécurité. */
const POLL_LIVE_MS = 30_000;

type BookingThreadResponse = {
  messages?: MarketplaceInquiryThreadMessage[];
  status?: MarketplaceBookingItem['status'];
  closed?: boolean;
  closedReason?: string | null;
};

/**
 * Discussion d'une réservation entre l'organisateur et le professionnel.
 * Une réservation issue d'un devis reprend la conversation du devis ; les étapes
 * (acceptée, acompte, confirmée, annulée) s'y affichent au fil des messages.
 */
export default function BookingConversationModal({
  booking,
  organizerView,
  onClose,
  onActivity,
}: {
  booking: MarketplaceBookingItem | null;
  organizerView: boolean;
  onClose: () => void;
  /** Messages lus ou envoyés : la liste met à jour sa pastille et son aperçu. */
  onActivity?: (bookingId: string, patch: Partial<MarketplaceBookingItem>) => void;
}) {
  const [messages, setMessages] = useState<MarketplaceInquiryThreadMessage[]>([]);
  const [loading, setLoading] = useState(Boolean(booking));
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [closedReason, setClosedReason] = useState<string | null>(null);
  const side = organizerView ? 'CLIENT' : 'VENDOR';
  const bookingId = booking?.id ?? null;

  const load = async (opts?: { silent?: boolean; initial?: boolean }) => {
    if (!bookingId) return;
    if (!opts?.silent && !opts?.initial) setLoading(true);
    try {
      const data = await api.get(`/marketplace/bookings/${bookingId}/messages?as=${side}`) as BookingThreadResponse;
      const incoming = Array.isArray(data.messages) ? data.messages : [];
      setMessages((prev) => mergeConversationMessages(prev, incoming));
      setClosedReason(data.closed ? (data.closedReason || 'La discussion est fermée.') : null);
      const last = incoming[incoming.length - 1];
      onActivity?.(bookingId, {
        unreadCount: 0,
        messageCount: incoming.filter((m) => m.authorRole !== 'SYSTEM').length,
        lastMessage: last
          ? { body: last.body, createdAt: last.createdAt, authorRole: last.authorRole, kind: last.kind }
          : null,
        ...(data.status ? { status: data.status } : {}),
      });
      if (!opts?.silent) setError('');
    } catch (err: unknown) {
      if (!opts?.silent) setError(err instanceof Error ? err.message : 'Impossible de charger la discussion.');
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  };

  // Une instance par réservation (clé posée par le parent) : rien à remettre à zéro ici.
  useEffect(() => {
    if (bookingId) void load({ initial: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingId]);

  const pollMs = useFallbackPollInterval(POLL_LIVE_MS, POLL_OFFLINE_MS);
  useEffect(() => {
    if (!bookingId || closedReason) return;
    const interval = window.setInterval(() => void load({ silent: true }), pollMs);
    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingId, closedReason, pollMs]);

  useRealtimeRefresh(
    (message) =>
      Boolean(bookingId)
      && (
        (isNotificationOf(message, [
          PLATFORM_NOTIFICATION_TYPE.MARKETPLACE_BOOKING,
          PLATFORM_NOTIFICATION_TYPE.MARKETPLACE_BOOKING_STATUS,
        ]) && notificationRef(message, 'bookingId') === bookingId)
        // Message écrit depuis l'onglet Devis sur le devis d'origine.
        || (Boolean(booking?.inquiryId)
          && isNotificationOf(message, [PLATFORM_NOTIFICATION_TYPE.MARKETPLACE_INQUIRY])
          && notificationRef(message, 'inquiryId') === booking?.inquiryId)
      ),
    () => load({ silent: true }),
    { debounceMs: 150, enabled: Boolean(bookingId) },
  );

  const send = async () => {
    if (!bookingId) return;
    const body = draft.trim();
    if (!body) return;
    setSending(true);
    setError('');
    try {
      const data = await api.post(`/marketplace/bookings/${bookingId}/messages`, { body, authorRole: side }) as {
        message?: MarketplaceInquiryThreadMessage;
      };
      if (data.message) {
        const created = data.message;
        setMessages((prev) => mergeConversationMessages(prev, [created]));
        onActivity?.(bookingId, {
          unreadCount: 0,
          messageCount: messages.filter((m) => m.authorRole !== 'SYSTEM').length + 1,
          lastMessage: { body: created.body, createdAt: created.createdAt, authorRole: created.authorRole, kind: created.kind },
        });
      }
      setDraft('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Impossible d’envoyer le message.');
    } finally {
      setSending(false);
    }
  };

  const counterpart = booking
    ? organizerView
      ? booking.vendorName || 'le professionnel'
      : booking.organizerName || 'le client'
    : '';

  return (
    <Modal
      open={Boolean(booking)}
      onClose={() => {
        if (!sending) onClose();
      }}
      title={booking ? `Discussion — ${booking.title}` : 'Discussion'}
      description={
        booking
          ? closedReason
            ? closedReason
            : `Échangez avec ${counterpart} : horaires, accès, installation, acompte… Chaque message le prévient aussitôt.`
          : undefined
      }
      size="lg"
      footer={
        booking && !closedReason ? (
          <ConversationComposer
            value={draft}
            onChange={setDraft}
            onSubmit={() => void send()}
            sending={sending}
            placeholder={organizerView ? 'Écrire au professionnel…' : 'Écrire au client…'}
          />
        ) : (
          <p className="w-full text-xs text-muted">Les messages restent visibles.</p>
        )
      }
    >
      <div className="space-y-3">
        {error ? <Alert variant="error">{error}</Alert> : null}
        {booking ? (
          <ConversationMessageList
            messages={messages}
            viewerSide={side}
            clientName={booking.organizerName || 'Client'}
            vendorName={booking.vendorName || 'Professionnel'}
            loading={loading}
            intro={booking.notes ? (
              <div className="rounded-2xl border border-border bg-surface-muted/70 px-3 py-2.5 text-sm">
                <p className="mb-1 text-xs font-semibold text-muted">Note jointe à la réservation</p>
                <p className="whitespace-pre-line break-words text-foreground">{booking.notes}</p>
              </div>
            ) : null}
            emptyHint={closedReason ? undefined : `Aucun message pour l’instant. Écrivez à ${counterpart} pour préparer le jour J.`}
          />
        ) : null}
      </div>
    </Modal>
  );
}
