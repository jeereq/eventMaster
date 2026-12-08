'use client';

import React, { useEffect, useMemo, useState } from 'react';
import BlockedDatesField from '@/components/BlockedDatesField';
import { Building2, CalendarOff } from '@/components/icons';
import { api } from '@/lib/api';
import { parseBlockedDates } from '@/lib/marketplace';

function todayKey() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

function formatDay(key: string) {
  return new Date(`${key}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

function plural(count: number, word: string) {
  return `${count} ${word}${count > 1 ? 's' : ''}`;
}

/**
 * Onglet « Disponibilités » d’une fiche (salle, prestation, matériel) :
 * jours bloqués propres à la fiche + jours hérités de l’organisation.
 */
export default function ListingAvailabilityPanel({
  value,
  onChange,
  bookedDates = [],
  listingLabel = 'cette fiche',
}: {
  value: string[];
  onChange: (next: string[]) => void;
  bookedDates?: string[];
  /** Ex. « cette salle », « ce matériel ». */
  listingLabel?: string;
}) {
  const [orgDates, setOrgDates] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    api
      .get('/marketplace/unavailable-dates')
      .then((data) => {
        if (!cancelled) setOrgDates(parseBlockedDates(data?.dates));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const today = todayKey();
  const upcomingOwn = useMemo(() => parseBlockedDates(value).filter((key) => key >= today), [value, today]);
  const upcomingOrg = useMemo(() => orgDates.filter((key) => key >= today), [orgDates, today]);
  const upcomingBooked = useMemo(
    () => parseBlockedDates(bookedDates).filter((key) => key >= today),
    [bookedDates, today],
  );
  const orgPreview = upcomingOrg.slice(0, 5).map(formatDay).join(', ');

  const stats = [
    { label: 'Bloqués sur la fiche', value: upcomingOwn.length, dot: 'bg-festive-accent' },
    { label: 'Organisation', value: upcomingOrg.length, dot: 'bg-slate-400' },
    { label: 'Réservés', value: upcomingBooked.length, dot: 'bg-danger' },
  ];

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h4 className="text-sm font-semibold text-foreground inline-flex items-center gap-1.5">
          <CalendarOff className="w-4 h-4 text-primary" aria-hidden />
          Disponibilités
        </h4>
        <p className="text-xs text-muted leading-relaxed">
          Les clients ne peuvent ni réserver ni demander de devis daté les jours bloqués de {listingLabel}, ni les
          jours bloqués pour toute l’organisation.
        </p>
      </div>

      <dl className="grid grid-cols-3 gap-2">
        {stats.map((item) => (
          <div key={item.label} className="rounded-[var(--radius-card)] border border-border bg-surface px-3 py-2">
            <dt className="text-xs text-muted inline-flex items-center gap-1.5">
              <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${item.dot}`} />
              {item.label}
            </dt>
            <dd className="text-base font-semibold text-foreground tabular-nums">{plural(item.value, 'jour')}</dd>
          </div>
        ))}
      </dl>

      {upcomingOrg.length ? (
        <div className="flex items-start gap-2.5 rounded-[var(--radius-card)] border border-border bg-surface-muted/60 px-3.5 py-3">
          <Building2 className="w-4 h-4 shrink-0 mt-0.5 text-muted" aria-hidden />
          <p className="text-xs text-muted leading-relaxed">
            <span className="font-semibold text-foreground">
              Hérités de l’organisation ({orgPreview}
              {upcomingOrg.length > 5 ? '…' : ''})
            </span>
            {' '}: ces jours s’appliquent à toutes vos fiches. Modifiez-les depuis « Mes indisponibilités », dans vos
            réservations.
          </p>
        </div>
      ) : null}

      <BlockedDatesField
        value={value}
        bookedDates={bookedDates}
        inheritedDates={orgDates}
        onChange={onChange}
      />
    </div>
  );
}
