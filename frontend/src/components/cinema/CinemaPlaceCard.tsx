'use client';

import React, { useState } from 'react';
import { api } from '@/lib/api';
import { Alert, Button, Input } from '@/components/ui';
import { ExternalLink, Link2 } from '@/components/icons';
import CityLocationFields from '@/components/CityLocationFields';
import LocationPickerMap from '@/components/LocationPickerMap';
import { placeArea, placeMapLinks, type CinemaPlace } from '@/lib/cinema';

interface PlaceDraft {
  location: string;
  city: string;
  commune: string;
  neighborhood: string;
  latitude: string;
  longitude: string;
}

function draftFrom(place: CinemaPlace | null): PlaceDraft {
  return {
    location: place?.location || '',
    city: place?.city || '',
    commune: place?.commune || '',
    neighborhood: place?.neighborhood || '',
    latitude: place?.latitude != null ? String(place.latitude) : '',
    longitude: place?.longitude != null ? String(place.longitude) : '',
  };
}

function errorText(err: unknown, fallback: string) {
  const e = err as { data?: { error?: string }; message?: string };
  return e?.data?.error || e?.message || fallback;
}

/**
 * Lieu du cinéma, replié sur une ligne (adresse, quartier, état du repère). Le formulaire ne s'ouvre
 * qu'à la demande : adresse, ville / commune / quartier et repère sur la carte (clic ou recherche ;
 * le lien Google Maps à coller reste replié lui aussi). Enregistré une fois, repris par toutes les séances.
 */
export default function CinemaPlaceCard({
  place,
  onSaved,
}: {
  place: CinemaPlace | null;
  onSaved: (text: string) => void;
}) {
  const hasPoint = place?.latitude != null && place?.longitude != null;
  // Repliée par défaut : une ligne suffit tant qu'on ne modifie pas le lieu.
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<PlaceDraft>(() => draftFrom(place));
  const [link, setLink] = useState('');
  const [showLink, setShowLink] = useState(false);
  const [reading, setReading] = useState(false);
  const [linkInfo, setLinkInfo] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const draftHasPoint = draft.latitude !== '' && draft.longitude !== '';
  const area = placeArea(place);
  const links = place ? placeMapLinks(place) : null;

  const readLink = async () => {
    if (!link.trim()) return;
    setReading(true);
    setLinkInfo(null);
    try {
      const point = await api.post('/films/maps-link', { url: link.trim() });
      setDraft((d) => ({ ...d, latitude: String(point.latitude), longitude: String(point.longitude) }));
      setLinkInfo({ type: 'success', text: 'Repère placé depuis le lien. Vérifiez-le sur la carte.' });
    } catch (err) {
      setLinkInfo({ type: 'error', text: errorText(err, 'Ce lien ne contient pas de position.') });
    } finally {
      setReading(false);
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!draftHasPoint) return setError('Placez le repère du cinéma sur la carte, ou collez son lien Google Maps.');
    setSaving(true);
    try {
      const data = await api.put('/films/place', {
        location: draft.location,
        city: draft.city,
        commune: draft.commune,
        neighborhood: draft.neighborhood,
        latitude: draft.latitude,
        longitude: draft.longitude,
      });
      const n = Number(data?.sessionsUpdated || 0);
      setEditing(false);
      onSaved(n > 0 ? `Lieu enregistré : ${n} séance${n > 1 ? 's' : ''} à venir mise${n > 1 ? 's' : ''} à jour.` : 'Lieu enregistré pour les prochaines séances.');
    } catch (err) {
      setError(errorText(err, 'Impossible d’enregistrer le lieu.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-[var(--radius-card)] border border-border bg-surface px-4 py-3 space-y-4">
      {!editing ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="min-w-0 text-sm text-foreground">
            <span className="font-bold">Lieu du cinéma</span>
            {place?.location ? <span className="text-muted"> · {[place.location, area].filter(Boolean).join(' · ')}</span> : null}
            {place && !hasPoint ? <span className="font-semibold text-amber-700 dark:text-amber-300"> · Repère manquant</span> : null}
          </p>
          <div className="flex shrink-0 items-center gap-1">
            {links ? (
              <a
                href={links.google}
                target="_blank"
                rel="noreferrer"
                aria-label="Voir le cinéma sur Google Maps"
                title="Voir sur Google Maps"
                className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-button)] text-muted hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <ExternalLink className="h-4 w-4" aria-hidden />
              </a>
            ) : null}
            <Button
              size="sm"
              variant={place && hasPoint ? 'ghost' : 'secondary'}
              onClick={() => {
                setDraft(draftFrom(place));
                setEditing(true);
              }}
            >
              {!place ? 'Renseigner' : hasPoint ? 'Modifier' : 'Compléter'}
            </Button>
          </div>
        </div>
      ) : (
        <h2 className="text-base font-bold text-foreground">Lieu du cinéma</h2>
      )}

      {editing ? (
        <form className="space-y-4" onSubmit={save}>
          <Input
            label="Adresse"
            value={draft.location}
            onChange={(e) => setDraft((d) => ({ ...d, location: e.target.value }))}
            placeholder="Ex. 12, avenue du Commerce, en face de la poste"
            required
          />
          <CityLocationFields
            inline
            hint=""
            city={draft.city}
            commune={draft.commune}
            neighborhood={draft.neighborhood}
            onChange={(next) => setDraft((d) => ({ ...d, ...next }))}
          />

          {/* La carte porte sa propre recherche et dit si le repère est placé. */}
          <LocationPickerMap
            latitude={draft.latitude}
            longitude={draft.longitude}
            city={draft.city}
            commune={draft.commune}
            height={220}
            required
            onChange={({ latitude, longitude }) => setDraft((d) => ({ ...d, latitude, longitude }))}
          />

          {showLink ? (
            <div className="space-y-1.5">
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="url"
                  inputMode="url"
                  autoFocus
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void readLink();
                    }
                  }}
                  placeholder="https://maps.app.goo.gl/…"
                  aria-label="Lien Google Maps du cinéma"
                  className="min-h-[44px] w-full min-w-0 rounded-[var(--radius-button)] border border-border bg-surface px-3 text-sm"
                />
                <Button type="button" variant="secondary" loading={reading} disabled={!link.trim()} onClick={() => void readLink()}>
                  Placer le repère
                </Button>
              </div>
              {linkInfo ? (
                <p className={`text-xs font-semibold ${linkInfo.type === 'success' ? 'text-emerald-700 dark:text-emerald-400' : 'text-danger'}`}>
                  {linkInfo.text}
                </p>
              ) : null}
            </div>
          ) : null}

          {error ? <Alert variant="error">{error}</Alert> : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" loading={saving}>Enregistrer</Button>
            <Button type="button" variant="ghost" onClick={() => setEditing(false)}>Annuler</Button>
            {!showLink ? (
              <Button type="button" variant="ghost" leftIcon={<Link2 className="w-4 h-4" />} onClick={() => setShowLink(true)}>
                Coller un lien Google Maps
              </Button>
            ) : null}
          </div>
        </form>
      ) : null}
    </div>
  );
}
