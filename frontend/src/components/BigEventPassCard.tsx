'use client';

import React, { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Button, Input } from '@/components/ui';
import type { BigEventPassInfo } from '@/lib/bigEventPass';
import { BIG_EVENT_PASS_MAX_STANDARD, formatPassCapacity, formatPassPrice, parsePassCapacityInput, passTierFor } from '@/lib/bigEventPass';

function apiErrorText(err: unknown, fallback: string): string {
  const msg = (err as { data?: { error?: unknown } } | null)?.data?.error;
  return typeof msg === 'string' && msg ? msg : fallback;
}

/**
 * Côté organisateur : état du pass Grand événement et demande d'activation.
 * 5 000 à 20 000 places au tarif affiché ; au-delà, « Nous contacter » (sur devis).
 */
export default function BigEventPassCard({ eventId }: { eventId: string }) {
  const [loaded, setLoaded] = useState<{ eventId: string; info: BigEventPassInfo } | null>(null);
  const data = loaded?.eventId === eventId ? loaded.info : null;
  const [capacity, setCapacity] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .get(`/events/${eventId}/big-event-pass`)
      .then((res: BigEventPassInfo) => {
        if (!cancelled) setLoaded({ eventId, info: res });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  if (!data) return null;

  const wanted = parsePassCapacityInput(capacity);
  const tier = wanted ? passTierFor(data.tiers, wanted) : null;
  const onQuote = wanted != null && wanted > BIG_EVENT_PASS_MAX_STANDARD;

  const send = async () => {
    if (!wanted) return;
    setSending(true);
    setFeedback(null);
    try {
      const res: BigEventPassInfo & { message?: string } = await api.post(`/events/${eventId}/big-event-pass/request`, {
        capacity: wanted,
        message: message.trim() || null,
      });
      setLoaded({ eventId, info: res });
      setFeedback({ type: 'success', text: res.message || 'Demande envoyée.' });
    } catch (err: unknown) {
      setFeedback({ type: 'error', text: apiErrorText(err, 'Envoi impossible.') });
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="rounded-xl border border-border bg-surface-muted/40 p-4 space-y-3" aria-label="Pass Grand événement">
      <div>
        <p className="text-sm font-bold text-foreground">Pass Grand événement</p>
        <p className="text-xs text-muted mt-0.5">
          Pour un concert ou un festival de 5 000 à 20 000 places. Les billets ne comptent pas dans le quota d’invités de votre forfait.
        </p>
      </div>

      {data.active ? (
        <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
          Pass actif : jusqu’à {formatPassCapacity(data.capacity ?? 0)} billets, hors quota du forfait.
        </p>
      ) : (
        <>
          <ul className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            {data.tiers.map((t) => (
              <li key={t.capacity} className="rounded-lg border border-border bg-surface px-2 py-1.5">
                <span className="block font-semibold text-foreground">{formatPassCapacity(t.capacity)} places</span>
                <span className="text-muted">{formatPassPrice(t.priceFc)}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted">Plus de 20 000 places : nous contacter, sur devis.</p>

          {data.request ? (
            <p className="text-xs text-foreground">
              Demande envoyée pour {formatPassCapacity(data.request.capacity)} places
              {data.request.onQuote ? ' (sur devis)' : ''}. Notre équipe l’active après paiement.
            </p>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Places souhaitées"
              inputMode="numeric"
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
              placeholder="ex. 12000"
              hint={
                onQuote
                  ? 'Au-delà de 20 000 : notre équipe vous contacte pour un devis.'
                  : tier
                    ? `Pass ${formatPassCapacity(tier.capacity)} places : ${formatPassPrice(tier.priceFc)}`
                    : undefined
              }
            />
            <Input
              label="Message (optionnel)"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Date, artiste, besoins…"
            />
          </div>
          <div className="flex justify-end">
            <Button type="button" size="sm" onClick={send} disabled={sending || !wanted}>
              {sending ? 'Envoi…' : onQuote ? 'Nous contacter' : data.request ? 'Modifier la demande' : 'Demander le pass'}
            </Button>
          </div>
        </>
      )}

      {feedback ? (
        <p
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={feedback.type === 'error' ? 'text-xs font-semibold text-red-600 dark:text-red-400' : 'text-xs font-semibold text-emerald-700 dark:text-emerald-400'}
        >
          {feedback.text}
        </p>
      ) : null}
    </section>
  );
}
