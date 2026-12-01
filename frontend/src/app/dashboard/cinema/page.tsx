'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { Alert } from '@/components/ui';
import CinemaHero from '@/components/cinema/CinemaHero';
import CinemaRail from '@/components/cinema/CinemaRail';
import CinemaProgramme from '@/components/cinema/CinemaProgramme';
import CinemaPlaceCard from '@/components/cinema/CinemaPlaceCard';
import { cinemaFilmHref, type CinemaPlace, type OrganizerFilm } from '@/lib/cinema';
import { EMPTY_DRAFT, FilmForm, errorText, filmPayload, type FilmDraft, type Msg } from './filmParts';

/**
 * Onglet Cinéma : film à la une, films à l'affiche, brouillons, programme et lieu.
 * La fiche d'un film (séances, ventes) s'ouvre sur sa propre page.
 */
export default function DashboardCinemaPage() {
  const { user, tenant, access } = useAuth();
  const router = useRouter();
  const [films, setFilms] = useState<OrganizerFilm[] | null>(null);
  const [savedPlace, setSavedPlace] = useState<CinemaPlace | null>(null);
  const [placeKey, setPlaceKey] = useState(0);
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState<Msg>(null);

  const load = useCallback(
    () =>
      api
        .get('/films')
        .then((data) => {
          setFilms(data.films || []);
          setSavedPlace(data.savedPlace || null);
          // Le formulaire du lieu repart des valeurs enregistrées après chaque chargement.
          setPlaceKey((k) => k + 1);
        })
        .catch((err) => {
          setFilms([]);
          setMessage({ type: 'error', text: errorText(err, 'Impossible de charger les films.') });
        }),
    [],
  );

  useEffect(() => {
    if (access?.canCreateEvents) load();
  }, [access?.canCreateEvents, load]);

  if (user?.role !== 'USER' || !tenant) return null;
  if (!access?.canCreateEvents) {
    return <Alert variant="error">Accès réservé aux personnes qui peuvent créer des événements dans l’organisation.</Alert>;
  }

  const openFilm = (id: string) => router.push(cinemaFilmHref(id));

  const createFilm = async (draft: FilmDraft) => {
    try {
      const data = await api.post('/films', filmPayload(draft));
      // La page du film prend le relais : c'est là qu'on programme ses séances.
      router.push(cinemaFilmHref(data.film.id));
    } catch (err) {
      setMessage({ type: 'error', text: errorText(err, 'Impossible de créer le film.') });
    }
  };

  const placeCard = (
    <CinemaPlaceCard
      key={placeKey}
      place={savedPlace}
      onSaved={(text) => {
        setMessage({ type: 'success', text });
        void load();
      }}
    />
  );

  return (
    // Marge basse : le dernier bloc doit pouvoir remonter au-dessus du bouton flottant « Studios IA ».
    <div className="space-y-6 w-full md:pb-16">
      <CinemaHero
        films={films}
        onOpenFilm={openFilm}
        onNewFilm={() => {
          setCreating(true);
          window.setTimeout(() => document.getElementById('cinema-new-film')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
        }}
      />

      {message ? <Alert variant={message.type === 'success' ? 'success' : 'error'}>{message.text}</Alert> : null}

      {creating ? (
        <div id="cinema-new-film" className="scroll-mt-20 rounded-[var(--radius-card)] border border-border bg-surface p-5 space-y-4">
          <h2 className="text-lg font-bold text-foreground">Nouveau film</h2>
          <FilmForm initial={EMPTY_DRAFT} submitLabel="Créer le film" onSubmit={createFilm} onCancel={() => setCreating(false)} />
        </div>
      ) : null}

      {/* Tant que le lieu n'est pas renseigné, il passe en premier : les séances en ont besoin. */}
      {films !== null && !savedPlace ? placeCard : null}

      {films === null ? <p className="text-sm text-muted">Chargement…</p> : null}

      {films && films.length > 0 ? (
        <>
          {films.some((f) => f.isPublished) ? (
            <CinemaRail id="cinema-rail-published" title="À l’affiche" films={films.filter((f) => f.isPublished)} onSelectFilm={openFilm} />
          ) : null}
          {films.some((f) => !f.isPublished) ? (
            <CinemaRail id="cinema-rail-drafts" title="Brouillons" films={films.filter((f) => !f.isPublished)} onSelectFilm={openFilm} />
          ) : null}
          <CinemaProgramme films={films} onSelectFilm={openFilm} />
        </>
      ) : null}

      {films !== null && savedPlace ? placeCard : null}
    </div>
  );
}
