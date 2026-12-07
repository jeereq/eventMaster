'use client';

import React, { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Building2, Check, Loader2, Search, X } from '@/components/icons';
import type { PublicVenue } from '@/lib/marketplace';

/** Salle du catalogue choisie comme salle de l’événement (elle peut appartenir à une autre organisation). */
export type ExternalVenueChoice = {
  slug: string;
  name: string;
  orgName: string | null;
  address: string | null;
  city: string | null;
  capacity: number | null;
  coverUrl: string | null;
};

export function externalVenueFromPublic(venue: PublicVenue): ExternalVenueChoice {
  return {
    slug: venue.slug,
    name: venue.name || venue.headline,
    orgName: venue.orgName || null,
    address: venue.address,
    city: venue.city,
    capacity: venue.capacity,
    coverUrl: venue.coverUrl,
  };
}

/**
 * Recherche dans les salles publiées au catalogue, y compris celles des autres organisations.
 * La salle choisie devient celle de l’événement et de ses préparatifs ; son plan public est repris.
 */
export default function ExternalVenuePicker({
  value,
  onChange,
  defaultQuery = '',
}: {
  value: ExternalVenueChoice | null;
  onChange: (venue: ExternalVenueChoice | null) => void;
  defaultQuery?: string;
}) {
  const [query, setQuery] = useState(defaultQuery);
  const [results, setResults] = useState<PublicVenue[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams();
        if (query.trim()) params.set('q', query.trim());
        const data = (await api.get(`/public/venues${params.toString() ? `?${params}` : ''}`)) as { venues?: PublicVenue[] };
        if (!cancelled) setResults(Array.isArray(data.venues) ? data.venues.slice(0, 9) : []);
      } catch (err: unknown) {
        if (!cancelled) {
          setResults([]);
          setError(err instanceof Error ? err.message : 'Impossible de charger les salles.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  return (
    <div className="space-y-2.5">
      <span className="flex items-center gap-1.5 text-xs font-semibold text-muted">
        <Building2 className="w-3.5 h-3.5" />
        Ou une salle publiée par une autre organisation
      </span>
      {value ? (
        <div className="flex items-center gap-3 rounded-xl border border-primary bg-primary/5 px-3 py-2.5 ring-2 ring-primary/25">
          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary-solid text-primary-foreground" aria-hidden>
            <Check className="h-3 w-3" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-foreground">{value.name}</span>
            <span className="block truncate text-[11px] text-muted">
              {[value.orgName, value.city, value.capacity ? `${value.capacity} places` : null].filter(Boolean).join(' · ')}
            </span>
          </span>
          <button
            type="button"
            onClick={() => onChange(null)}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            aria-label={`Retirer ${value.name}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}
      <label className="relative block">
        <span className="sr-only">Rechercher une salle du catalogue</span>
        <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Nom, ville, quartier, organisation…"
          className="h-11 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-sm"
        />
      </label>
      {error ? <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p> : null}
      {loading && results.length === 0 ? (
        <p className="flex items-center gap-2 text-xs text-muted"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Recherche…</p>
      ) : results.length === 0 ? (
        <p className="text-xs text-muted">Aucune salle publiée pour cette recherche.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-3" aria-label="Salles du catalogue">
          {results.map((venue) => {
            const selected = value?.slug === venue.slug;
            return (
              <li key={venue.slug} className="min-w-0">
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onChange(selected ? null : externalVenueFromPublic(venue))}
                  className={cn(
                    'flex w-full min-h-16 items-center gap-3 rounded-xl border px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
                    selected ? 'border-primary bg-primary/5' : 'border-border bg-surface hover:bg-surface-muted',
                  )}
                >
                  <span aria-hidden className="flex h-11 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-primary/10 text-primary">
                    {venue.coverUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={venue.coverUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                    ) : (
                      <Building2 className="h-5 w-5" />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-semibold text-foreground">{venue.name || venue.headline}</span>
                    <span className="block truncate text-[11px] text-muted">
                      {[venue.orgName, venue.city, venue.capacity ? `${venue.capacity} places` : null].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-[11px] text-muted">
        La salle choisie devient aussi celle des préparatifs, et son plan publié est repris dans le plan de table. Aucune réservation n’est créée.
      </p>
    </div>
  );
}
