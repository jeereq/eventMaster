'use client';

import React, { useState } from 'react';
import { api } from '@/lib/api';
import { Alert, Button, Input } from '@/components/ui';
import { ExternalLink, Link2, MapPin } from '@/components/icons';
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
 * Lieu du cinéma : adresse, ville / commune / quartier et repère sur la carte (clic, recherche,
 * ou lien Google Maps collé). Enregistré une fois, repris par toutes les séances.
 */
export default function CinemaPlaceCard({
  place,
  onSaved,
}: {
  place: CinemaPlace | null;
  onSaved: (text: string) => void;
}) {
  const hasPoint = place?.latitude != null && place?.longitude != null;
  const [editing, setEditing] = useState(!place || !hasPoint);
  const [draft, setDraft] = useState<PlaceDraft>(() => draftFrom(place));
  const [link, setLink] = useState('');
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
    <div className="rounded-[var(--radius-card)] border border-border bg-surface p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <MapPin className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-foreground">Lieu du cinéma</h2>
            {place && !editing ? (
              <>
                <p className="text-sm font-semibold text-foreground">{place.location}</p>
                {area ? <p className="text-xs text-muted">{area}</p> : null}
                {!hasPoint ? <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">Repère sur la carte manquant.</p> : null}
              </>
            ) : (
              <p className="text-sm text-muted">Affiché sur chaque film et chaque séance, avec le lien pour s’y rendre.</p>
            )}
          </div>
        </div>
        {place && !editing ? (
          <div className="flex flex-wrap gap-2">
            {links ? (
              <a href={links.google} target="_blank" rel="noreferrer" className="inline-flex">
                <Button size="sm" variant="secondary" leftIcon={<ExternalLink className="w-4 h-4" />}>Voir sur Google Maps</Button>
              </a>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setDraft(draftFrom(place));
                setEditing(true);
              }}
            >
              Modifier
            </Button>
          </div>
        ) : null}
      </div>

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
            city={draft.city}
            commune={draft.commune}
            neighborhood={draft.neighborhood}
            onChange={(next) => setDraft((d) => ({ ...d, ...next }))}
          />

          <div className="space-y-2 rounded-[var(--radius-card)] border border-border bg-surface-muted p-3">
            <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Link2 className="h-4 w-4 text-primary" aria-hidden /> Coller un lien Google Maps
            </p>
            <p className="text-xs text-muted">
              Dans Google Maps, touchez votre cinéma, puis « Partager » et « Copier le lien ». Un lien OpenStreetMap ou des coordonnées (-4.32, 15.31) marchent aussi.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="url"
                inputMode="url"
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

          <div className="space-y-1.5">
            <p className="text-xs text-muted">
              {draftHasPoint ? (
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  Repère placé ({Number(draft.latitude).toFixed(4)}, {Number(draft.longitude).toFixed(4)}). Touchez la carte pour l’ajuster.
                </span>
              ) : (
                'Ou cherchez l’adresse, puis touchez la carte à l’endroit exact de l’entrée.'
              )}
            </p>
            <LocationPickerMap
              latitude={draft.latitude}
              longitude={draft.longitude}
              city={draft.city}
              commune={draft.commune}
              height={300}
              required
              onChange={({ latitude, longitude }) => setDraft((d) => ({ ...d, latitude, longitude }))}
            />
          </div>

          {error ? <Alert variant="error">{error}</Alert> : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={saving}>Enregistrer le lieu</Button>
            {place ? (
              <Button type="button" variant="ghost" onClick={() => setEditing(false)}>Annuler</Button>
            ) : null}
          </div>
          <p className="text-xs text-muted">Le lieu s’applique aussi aux séances à venir déjà programmées.</p>
        </form>
      ) : null}
    </div>
  );
}
