'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import AgeBadge from '@/components/cinema/AgeBadge';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { Alert, Button } from '@/components/ui';
import { ArrowLeft, Clapperboard, ExternalLink, Trash2 } from '@/components/icons';
import { filmPublicHref, formatDuration, type OrganizerFilm } from '@/lib/cinema';
import { useCinemaTint } from '@/components/cinema/useCinemaTint';
import ShareButton from '@/components/ShareButton';
import { filmSessionsShareText } from '@/lib/filmShare';
import {
  EMPTY_DRAFT,
  FilmForm,
  SalesTable,
  SessionsForm,
  draftFrom,
  errorText,
  filmPayload,
  type FilmDraft,
  type Msg,
  type SavedPayout,
} from '../filmParts';

const CINEMA_HREF = '/dashboard/cinema';

/** Page d'un film : sa fiche, la programmation de ses séances en série et ses ventes par séance. */
export default function DashboardCinemaFilmPage() {
  const { filmId } = useParams<{ filmId: string }>();
  const router = useRouter();
  const { user, tenant, access } = useAuth();
  const [films, setFilms] = useState<OrganizerFilm[] | null>(null);
  const [savedPayout, setSavedPayout] = useState<SavedPayout | null>(null);
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<Msg>(null);
  const [salesKey, setSalesKey] = useState(0);

  const load = useCallback(
    () =>
      api
        .get('/films')
        .then((data) => {
          setFilms(data.films || []);
          setSavedPayout(data.savedPayout || null);
        })
        .catch((err) => {
          setFilms([]);
          setMessage({ type: 'error', text: errorText(err, 'Impossible de charger le film.') });
        }),
    [],
  );

  useEffect(() => {
    if (access?.canCreateEvents) load();
  }, [access?.canCreateEvents, load]);

  const film = films?.find((f) => f.id === filmId) || null;
  const draft = useMemo(() => (film ? draftFrom(film) : EMPTY_DRAFT), [film]);
  useCinemaTint(film?.posterUrl);
  const shareSessions = useMemo(
    () => (film?.events || []).map((e) => ({ date: e.date, hidden: !e.isPublic })),
    [film],
  );

  if (user?.role !== 'USER' || !tenant) return null;
  if (!access?.canCreateEvents) {
    return <Alert variant="error">Accès réservé aux personnes qui peuvent créer des événements dans l’organisation.</Alert>;
  }

  const updateFilm = async (next: FilmDraft) => {
    if (!film) return;
    try {
      // Le serveur recopie aussi titre, résumé, affiche, durée et publication sur les séances à venir.
      const data = await api.put(`/films/${film.id}`, filmPayload(next));
      const n = Number(data?.sessionsUpdated || 0);
      setEditing(false);
      setMessage({
        type: 'success',
        text: n > 0 ? `Film enregistré : ${n} séance${n > 1 ? 's' : ''} à venir mise${n > 1 ? 's' : ''} à jour.` : 'Film enregistré.',
      });
      await load();
    } catch (err) {
      setMessage({ type: 'error', text: errorText(err, 'Impossible d’enregistrer le film.') });
    }
  };

  const togglePublished = async () => {
    if (!film) return;
    try {
      await api.put(`/films/${film.id}/publication`, { isPublished: !film.isPublished });
      setMessage({ type: 'success', text: film.isPublished ? 'Film retiré de l’affiche.' : 'Film publié : les séances sont en vente.' });
      await load();
    } catch (err) {
      setMessage({ type: 'error', text: errorText(err, 'Impossible de changer la publication.') });
    }
  };

  const deleteFilm = async () => {
    if (!film || !window.confirm(`Supprimer « ${film.title} » et ses séances ?`)) return;
    try {
      await api.delete(`/films/${film.id}`);
      router.push(CINEMA_HREF);
    } catch (err) {
      setMessage({ type: 'error', text: errorText(err, 'Suppression impossible.') });
    }
  };

  const back = (
    <Link
      href={CINEMA_HREF}
      className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-button)] pr-3 text-sm font-semibold text-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden />
      Films et séances
    </Link>
  );

  if (films === null) {
    return (
      <div className="space-y-4 w-full">
        {back}
        <p className="text-sm text-muted">Chargement…</p>
      </div>
    );
  }

  if (!film) {
    return (
      <div className="space-y-4 w-full">
        {back}
        {message ? <Alert variant="error">{message.text}</Alert> : <Alert variant="error">Film introuvable.</Alert>}
      </div>
    );
  }

  const meta = [formatDuration(film.durationMin), film.genre].filter(Boolean).join(' · ');

  return (
    // Marge basse : le dernier bloc doit pouvoir remonter au-dessus du bouton flottant « Studios IA ».
    <div className="space-y-6 w-full md:pb-16">
      {back}

      <section className="em-cinema-band rounded-[var(--radius-card)] p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-4">
          {film.posterUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={film.posterUrl} alt={`Affiche de ${film.title}`} className="aspect-[2/3] h-36 shrink-0 rounded-md object-cover" />
          ) : (
            <span className="flex aspect-[2/3] h-36 shrink-0 items-center justify-center rounded-md bg-surface-muted">
              <Clapperboard className="h-6 w-6 text-muted" aria-hidden />
            </span>
          )}
          <div className="min-w-0 flex-1 basis-60">
            <h2 className="text-balance text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">{film.title}</h2>
            <p className="mt-1 flex items-center gap-2 text-sm text-muted">
              {[meta, film.isPublished ? 'À l’affiche' : 'Brouillon'].filter(Boolean).join(' · ')}
              <AgeBadge age={film.ageRating} />
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button size="sm" variant={film.isPublished ? 'secondary' : 'primary'} onClick={togglePublished}>
                {film.isPublished ? 'Retirer de l’affiche' : 'Publier'}
              </Button>
              {film.isPublished ? (
                <a href={filmPublicHref(film.slug)} target="_blank" rel="noreferrer" className="inline-flex">
                  <Button size="sm" variant="secondary" leftIcon={<ExternalLink className="w-4 h-4" />}>Page publique</Button>
                </a>
              ) : null}
              {film.isPublished ? (
                <>
                  <ShareButton
                    variant="button"
                    showLabel
                    label="Partager le film"
                    title={film.title}
                    text={film.title}
                    url={filmPublicHref(film.slug)}
                    className="min-h-9"
                  />
                  {shareSessions.length ? (
                    // Toutes les séances à venir en un message (WhatsApp, SMS), avec le lien de la fiche pour réserver.
                    <ShareButton
                      variant="button"
                      showLabel
                      copyText
                      label="Partager toutes les séances"
                      copiedLabel="Séances copiées"
                      title={`${film.title} : les séances`}
                      text={filmSessionsShareText({ title: film.title, cinema: tenant?.name }, shareSessions)}
                      url={filmPublicHref(film.slug)}
                      className="min-h-9"
                    />
                  ) : null}
                </>
              ) : null}
              <Button size="sm" variant="ghost" onClick={() => setEditing((v) => !v)}>
                {editing ? 'Fermer' : 'Modifier'}
              </Button>
              <Button size="sm" variant="ghost" onClick={deleteFilm} aria-label="Supprimer le film">
                <Trash2 className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </div>
        {editing ? <FilmForm key={film.id} initial={draft} submitLabel="Enregistrer" onSubmit={updateFilm} /> : null}
      </section>

      {message ? <Alert variant={message.type === 'success' ? 'success' : 'error'}>{message.text}</Alert> : null}

      <section className="rounded-[var(--radius-card)] border border-border bg-surface p-5 space-y-4">
        <h3 className="text-base font-bold text-foreground">Programmer des séances</h3>
        <SessionsForm
          key={film.id}
          film={film}
          savedPayout={savedPayout}
          onCreated={(text) => {
            setMessage({ type: 'success', text });
            setSalesKey((k) => k + 1);
            void load();
          }}
        />
      </section>

      <section className="rounded-[var(--radius-card)] border border-border bg-surface p-5 space-y-4">
        <h3 className="text-base font-bold text-foreground">Ventes par séance</h3>
        <SalesTable
          film={film}
          reloadKey={salesKey}
          onChanged={(m) => {
            setMessage(m);
            void load();
          }}
        />
      </section>
    </div>
  );
}
