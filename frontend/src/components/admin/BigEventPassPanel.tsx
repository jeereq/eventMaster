'use client';

import React, { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Button, Input } from '@/components/ui';
import type { BigEventPassInfo } from '@/lib/bigEventPass';
import { formatPassCapacity, formatPassPrice } from '@/lib/bigEventPass';

function apiErrorText(err: unknown, fallback: string): string {
  const msg = (err as { data?: { error?: unknown } } | null)?.data?.error;
  return typeof msg === 'string' && msg ? msg : fallback;
}

/**
 * Réglage admin du pass Grand événement d'un événement : 5 000 à 20 000 places au tarif standard,
 * au-delà sur devis. Les billets d'un événement avec pass ne comptent pas dans le quota du forfait.
 */
export default function BigEventPassPanel({ eventId }: { eventId: string }) {
  const url = `/admin/events/${eventId}/big-event-pass`;
  const [data, setData] = useState<BigEventPassInfo | null>(null);
  const [capacity, setCapacity] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const apply = (res: BigEventPassInfo) => {
    setData(res);
    setCapacity(res.capacity != null ? String(res.capacity) : res.request ? String(res.request.capacity) : '');
  };

  useEffect(() => {
    let cancelled = false;
    api
      .get(url)
      .then((res: BigEventPassInfo) => {
        if (cancelled) return;
        setData(res);
        setCapacity(res.capacity != null ? String(res.capacity) : res.request ? String(res.request.capacity) : '');
      })
      .catch((err: unknown) => {
        if (!cancelled) setFeedback({ type: 'error', text: apiErrorText(err, 'Pass indisponible.') });
      });
    return () => {
      cancelled = true;
    };
  }, [url]);

  const save = async (value: string | null) => {
    setSaving(true);
    setFeedback(null);
    try {
      const res: BigEventPassInfo & { message?: string } = await api.put(url, { capacity: value });
      apply(res);
      setFeedback({ type: 'success', text: res.message || 'Pass enregistré.' });
    } catch (err: unknown) {
      setFeedback({ type: 'error', text: apiErrorText(err, 'Enregistrement impossible.') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-xl border border-border bg-surface-muted/40 p-4 space-y-3" aria-label="Pass Grand événement">
      <div>
        <p className="text-sm font-bold text-foreground">Pass Grand événement</p>
        <p className="text-xs text-muted mt-0.5">
          {data
            ? data.tiers.map((t) => `${formatPassCapacity(t.capacity)} places : ${formatPassPrice(t.priceFc)}`).join(' · ')
            : 'Chargement…'}
          . Au-delà de 20 000 places : sur devis. Les billets ne comptent pas dans le quota du forfait.
        </p>
      </div>
      {data?.active ? (
        <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
          Actif : {formatPassCapacity(data.capacity ?? 0)} places.
        </p>
      ) : null}
      {data?.request && !data.active ? (
        <p className="text-xs text-foreground">
          Demande de l’organisateur : {formatPassCapacity(data.request.capacity)} places
          {data.request.onQuote ? ' (sur devis)' : data.request.tier ? ` (pass ${formatPassCapacity(data.request.tier.capacity)}, ${formatPassPrice(data.request.tier.priceFc)})` : ''}
          {data.request.message ? ` : « ${data.request.message} »` : ''}
        </p>
      ) : null}
      <Input
        label="Capacité du pass (places)"
        inputMode="numeric"
        value={capacity}
        onChange={(e) => setCapacity(e.target.value)}
        placeholder="20000"
        hint="Activez après paiement. Le plafond de billets de l’événement est ramené à cette capacité."
      />
      {feedback ? (
        <p
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={feedback.type === 'error' ? 'text-xs font-semibold text-red-600 dark:text-red-400' : 'text-xs font-semibold text-emerald-700 dark:text-emerald-400'}
        >
          {feedback.text}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        {data?.active ? (
          <Button type="button" size="sm" variant="secondary" onClick={() => save(null)} disabled={saving}>
            Retirer le pass
          </Button>
        ) : null}
        <Button type="button" size="sm" onClick={() => save(capacity.trim() || null)} disabled={saving || !data || !capacity.trim()}>
          {saving ? 'Enregistrement…' : data?.active ? 'Modifier le pass' : 'Activer le pass'}
        </Button>
      </div>
    </section>
  );
}
