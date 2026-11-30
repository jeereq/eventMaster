'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Button, Input } from '@/components/ui';

type Percent = number | null;

type RatesResponse = {
  minPercent: number;
  maxPercent: number;
  platform: { ticketPercent: number; donationPercent: number };
  own: { ticketPercent: Percent; donationPercent: Percent };
  organization?: { ticketPercent: Percent; donationPercent: Percent };
  effective: {
    ticketPercent: number;
    ticketSource: 'event' | 'organization' | 'platform';
    donationPercent: number;
    donationSource: 'event' | 'organization' | 'platform';
  };
  message?: string;
};

const SOURCE_LABEL: Record<RatesResponse['effective']['ticketSource'], string> = {
  event: 'réglé sur cet événement',
  organization: 'taux de l’organisation',
  platform: 'taux de la plateforme',
};

function apiErrorText(err: unknown, fallback: string): string {
  const msg = (err as { data?: { error?: unknown } } | null)?.data?.error;
  return typeof msg === 'string' && msg ? msg : fallback;
}

const fmt = (n: number) => `${n.toLocaleString('fr-FR')} %`;
const toField = (p: Percent) => (p == null ? '' : String(p).replace('.', ','));

/**
 * Réglage admin des commissions billets / dons (3 à 10 %) d'une organisation ou d'un événement.
 * Champ vide = pas de taux propre : le niveau supérieur s'applique. Les ventes passées gardent leur taux.
 */
export default function CommissionRatesPanel({ scope, id }: { scope: 'tenant' | 'event'; id: string }) {
  const url = scope === 'tenant' ? `/admin/tenants/${id}/commission-rates` : `/admin/events/${id}/commission-rates`;
  const [data, setData] = useState<RatesResponse | null>(null);
  const [ticket, setTicket] = useState('');
  const [donation, setDonation] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const apply = useCallback((res: RatesResponse) => {
    setData(res);
    setTicket(toField(res.own.ticketPercent));
    setDonation(toField(res.own.donationPercent));
  }, []);

  useEffect(() => {
    let cancelled = false;
    api
      .get(url)
      .then((res: RatesResponse) => {
        if (!cancelled) apply(res);
      })
      .catch((err: unknown) => {
        if (!cancelled) setFeedback({ type: 'error', text: apiErrorText(err, 'Commissions indisponibles.') });
      });
    return () => {
      cancelled = true;
    };
  }, [url, apply]);

  const save = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const res: RatesResponse = await api.put(url, {
        ticketPercent: ticket.trim() === '' ? null : ticket.trim(),
        donationPercent: donation.trim() === '' ? null : donation.trim(),
      });
      apply(res);
      setFeedback({ type: 'success', text: res.message || 'Commissions enregistrées.' });
    } catch (err: unknown) {
      setFeedback({ type: 'error', text: apiErrorText(err, 'Enregistrement impossible.') });
    } finally {
      setSaving(false);
    }
  };

  const fallback = (kind: 'ticket' | 'donation') => {
    if (!data) return '';
    const org = data.organization?.[kind === 'ticket' ? 'ticketPercent' : 'donationPercent'];
    if (scope === 'event' && org != null) return `Vide = taux de l’organisation (${fmt(org)})`;
    const p = data.platform[kind === 'ticket' ? 'ticketPercent' : 'donationPercent'];
    return `Vide = taux de la plateforme (${fmt(p)})`;
  };

  return (
    <section className="rounded-xl border border-border bg-surface-muted/40 p-4 space-y-3" aria-label="Commissions">
      <div>
        <p className="text-sm font-bold text-foreground">Commissions billets et dons</p>
        <p className="text-xs text-muted mt-0.5">
          Entre {data?.minPercent ?? 3} et {data?.maxPercent ?? 10} %.{' '}
          {scope === 'tenant' ? 'S’applique à tous les événements de l’organisation' : 'S’applique à cet événement uniquement'},
          pour les prochaines ventes. Les prestations de la marketplace restent à 0 %.
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Input
          label="Billets (%)"
          inputMode="decimal"
          value={ticket}
          onChange={(e) => setTicket(e.target.value)}
          placeholder={data ? String(data.effective.ticketPercent).replace('.', ',') : ''}
          hint={fallback('ticket')}
        />
        <Input
          label="Dons (%)"
          inputMode="decimal"
          value={donation}
          onChange={(e) => setDonation(e.target.value)}
          placeholder={data ? String(data.effective.donationPercent).replace('.', ',') : ''}
          hint={fallback('donation')}
        />
      </div>
      {data ? (
        <p className="text-xs text-muted">
          Appliqué aujourd’hui : billets {fmt(data.effective.ticketPercent)} ({SOURCE_LABEL[data.effective.ticketSource]}),
          dons {fmt(data.effective.donationPercent)} ({SOURCE_LABEL[data.effective.donationSource]}).
        </p>
      ) : null}
      {feedback ? (
        <p
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={feedback.type === 'error' ? 'text-xs font-semibold text-red-600 dark:text-red-400' : 'text-xs font-semibold text-emerald-700 dark:text-emerald-400'}
        >
          {feedback.text}
        </p>
      ) : null}
      <div className="flex justify-end">
        <Button type="button" size="sm" onClick={save} disabled={saving || !data}>
          {saving ? 'Enregistrement…' : 'Enregistrer les commissions'}
        </Button>
      </div>
    </section>
  );
}
