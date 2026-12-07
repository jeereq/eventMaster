'use client';

import React, { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useRealtimeRefresh } from '@/context/RealtimeContext';
import { isPaymentChange } from '@/lib/realtimeStream';
import { Alert, Button, Input, Modal } from '@/components/ui';
import { segmentedItem, SEGMENTED_TRACK } from '@/components/ui/segmented';
import { formatFc } from '@/config/landingPricing';
import { cn } from '@/lib/cn';

/** Réservation dont on paie l'acompte (champs utiles à la modale). */
export type DepositPaymentTarget = {
  id: string;
  title: string;
  vendorName?: string | null;
  amountFc: number;
  depositFc: number;
};

export type DepositPaymentWatch = { bookingId: string; paymentId: string };
export type DepositPaymentNotice = { tone: 'info' | 'success' | 'error'; text: string };

/**
 * Suit un paiement d'acompte jusqu'à sa validation (la confirmation Mobile Money peut prendre une minute).
 * `onSettled` est appelé quand le paiement est payé ou refusé.
 */
export function useDepositPaymentWatch(
  watch: DepositPaymentWatch | null,
  setWatch: (next: DepositPaymentWatch | null) => void,
  setNotice: (notice: DepositPaymentNotice) => void,
  onSettled?: () => void | Promise<void>,
) {
  const settledRef = useRef(onSettled);
  const setWatchRef = useRef(setWatch);
  const setNoticeRef = useRef(setNotice);
  useEffect(() => {
    settledRef.current = onSettled;
    setWatchRef.current = setWatch;
    setNoticeRef.current = setNotice;
  });

  /** Vérification immédiate, appelée quand le serveur signale un changement de ce paiement. */
  const checkNowRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    if (!watch) return;
    let stopped = false;
    let running = false;
    let attempts = 0;
    let timer: number | undefined;
    const tick = async () => {
      if (stopped || running) return;
      running = true;
      attempts += 1;
      try {
        const data = await api.get(`/marketplace/bookings/${watch.bookingId}/deposit-payment/${watch.paymentId}`);
        const status = (data.payment as { status?: string } | null)?.status;
        if (status === 'PAID') {
          stopped = true;
          setNoticeRef.current({ tone: 'success', text: 'Acompte payé. Le prestataire va confirmer la réservation.' });
          setWatchRef.current(null);
          await settledRef.current?.();
          return;
        }
        if (status === 'FAILED') {
          stopped = true;
          setNoticeRef.current({ tone: 'error', text: 'Le paiement a échoué ou a été refusé. Vous pouvez réessayer.' });
          setWatchRef.current(null);
          await settledRef.current?.();
          return;
        }
      } catch {
        /* nouvel essai au prochain passage */
      } finally {
        running = false;
      }
      if (stopped) return;
      if (attempts >= 40) {
        setNoticeRef.current({ tone: 'info', text: 'Paiement toujours en attente. Il sera pris en compte dès que l’opérateur le confirme.' });
        setWatchRef.current(null);
        return;
      }
      timer = window.setTimeout(tick, 4000);
    };
    timer = window.setTimeout(tick, 3000);
    checkNowRef.current = () => {
      if (stopped || running) return;
      window.clearTimeout(timer);
      void tick();
    };
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      checkNowRef.current = () => undefined;
    };
  }, [watch]);
  // Temps réel : confirmation ou refus de l'opérateur, vérifiés aussitôt.
  useRealtimeRefresh(
    (message) => isPaymentChange(message, 'deposit', watch?.paymentId ?? null),
    () => checkNowRef.current(),
    { enabled: Boolean(watch), debounceMs: 200 },
  );
}

/**
 * Paiement de l'acompte d'une réservation acceptée, via FlexPay (Mobile Money ou carte).
 * Partagé par « Devis & réservations » et les fiches de l'onglet Explorer.
 */
export default function DepositPaymentModal({
  booking,
  onClose,
  onStarted,
}: {
  booking: DepositPaymentTarget | null;
  onClose: () => void;
  /** Paiement Mobile Money lancé : la validation se fait sur le téléphone. */
  onStarted: (watch: DepositPaymentWatch, message: string) => void;
}) {
  const [method, setMethod] = useState<'mobile' | 'card'>('mobile');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const bookingId = booking?.id;

  // Nouvelle réservation ouverte : on repart de Mobile Money, sans erreur précédente.
  const [shownBookingId, setShownBookingId] = useState(bookingId);
  if (shownBookingId !== bookingId) {
    setShownBookingId(bookingId);
    if (bookingId) {
      setMethod('mobile');
      setError('');
    }
  }

  const submit = async () => {
    if (!booking) return;
    setSubmitting(true);
    setError('');
    try {
      const data = await api.post(`/marketplace/bookings/${booking.id}/deposit-payment`, {
        paymentMethod: method,
        phone: method === 'mobile' ? phone : undefined,
      });
      if (data.paymentMethod === 'card' && data.redirectUrl) {
        window.location.href = data.redirectUrl;
        return;
      }
      onStarted(
        { bookingId: booking.id, paymentId: data.paymentId },
        data.message || 'Validez le paiement sur votre téléphone.',
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Impossible de lancer le paiement.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={Boolean(booking)}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title="Payer l’acompte en ligne"
      description={booking
        ? `Acompte de ${formatFc(booking.depositFc)} pour « ${booking.title} »${booking.vendorName ? ` auprès de ${booking.vendorName}` : ''}.`
        : undefined}
      size="md"
      footer={(
        <div className="flex items-center justify-end gap-2 w-full">
          <Button variant="ghost" disabled={submitting} onClick={onClose}>
            Annuler
          </Button>
          <Button loading={submitting} disabled={method === 'mobile' && !phone.trim()} onClick={submit}>
            {booking ? `Payer ${formatFc(booking.depositFc)}` : 'Payer'}
          </Button>
        </div>
      )}
    >
      {booking ? (
        <div className="space-y-4 py-2">
          <div className="rounded-2xl border border-primary/20 bg-primary/5 p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-muted">Montant total :</span>
              <span className="font-semibold text-foreground">{formatFc(booking.amountFc)}</span>
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-primary/15">
              <span className="font-semibold text-foreground">Acompte à payer maintenant :</span>
              <span className="text-sm font-bold text-primary">{formatFc(booking.depositFc)}</span>
            </div>
            <div className="flex items-center justify-between text-xs text-muted">
              <span>Reste à régler avec le prestataire :</span>
              <span className="font-medium text-foreground">{formatFc(booking.amountFc - booking.depositFc)}</span>
            </div>
          </div>
          <div className={cn('inline-flex', SEGMENTED_TRACK)} role="radiogroup" aria-label="Moyen de paiement">
            <button type="button" role="radio" aria-checked={method === 'mobile'} className={segmentedItem(method === 'mobile', 'px-3 py-1.5 text-xs')} onClick={() => setMethod('mobile')}>
              Mobile Money
            </button>
            <button type="button" role="radio" aria-checked={method === 'card'} className={segmentedItem(method === 'card', 'px-3 py-1.5 text-xs')} onClick={() => setMethod('card')}>
              Carte bancaire
            </button>
          </div>
          {method === 'mobile' ? (
            <Input
              label="Numéro M-Pesa, Orange Money, Airtel Money ou Afrimoney"
              placeholder="Ex : 0812345678"
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          ) : (
            <p className="text-xs text-muted">Vous serez redirigé vers la page de paiement sécurisée (Visa, Mastercard).</p>
          )}
          <p className="text-xs text-muted leading-relaxed">
            Le paiement passe par EventMaster, qui le reverse au prestataire. Vous pouvez aussi le payer directement et cliquer sur « Déjà versé » dans Devis & réservations.
          </p>
          {error ? <Alert variant="error">{error}</Alert> : null}
        </div>
      ) : null}
    </Modal>
  );
}
