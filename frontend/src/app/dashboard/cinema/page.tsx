'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { Alert, Button, Input, PageHero } from '@/components/ui';
import { Clapperboard, Plus, Trash2, ExternalLink } from '@/components/icons';
import { eventPublicHref } from '@/lib/safeAppPath';
import {
  WEEKDAYS,
  countPlannedSessions,
  fillRate,
  formatDuration,
  formatFc,
  groupSessionsByDay,
  kinshasaTime,
  parseTimesInput,
  type FilmSessionRow,
  type OrganizerFilm,
} from '@/lib/cinema';

type Msg = { type: 'success' | 'error'; text: string } | null;

interface SalesRow extends FilmSessionRow {
  label: string;
  revenueFc: number;
  checkedIn: number;
}

interface FilmDraft {
  title: string;
  synopsis: string;
  posterUrl: string;
  trailerUrl: string;
  durationMin: string;
  ageRating: string;
  genre: string;
  isPublished: boolean;
}

const EMPTY_DRAFT: FilmDraft = {
  title: '',
  synopsis: '',
  posterUrl: '',
  trailerUrl: '',
  durationMin: '',
  ageRating: '',
  genre: '',
  isPublished: false,
};

function draftFrom(film: OrganizerFilm): FilmDraft {
  return {
    title: film.title,
    synopsis: film.synopsis || '',
    posterUrl: film.posterUrl || '',
    trailerUrl: film.trailerUrl || '',
    durationMin: film.durationMin ? String(film.durationMin) : '',
    ageRating: film.ageRating != null ? String(film.ageRating) : '',
    genre: film.genre || '',
    isPublished: film.isPublished,
  };
}

function errorText(err: unknown, fallback: string) {
  const e = err as { data?: { error?: string }; message?: string };
  return e?.data?.error || e?.message || fallback;
}

function todayIso(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Kinshasa' }).format(d);
}

// ── Fiche film ────────────────────────────────────────────────────────────────

function FilmForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: FilmDraft;
  submitLabel: string;
  onSubmit: (draft: FilmDraft) => Promise<void>;
  onCancel?: () => void;
}) {
  // Le parent remonte le formulaire (key) quand le film change : pas de resynchronisation ici.
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const set = (key: keyof FilmDraft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setDraft((d) => ({ ...d, [key]: e.target.value }));

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        try {
          await onSubmit(draft);
        } finally {
          setSaving(false);
        }
      }}
    >
      <Input label="Titre du film" value={draft.title} onChange={set('title')} required maxLength={160} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Input label="Durée (minutes)" type="number" min={1} max={600} value={draft.durationMin} onChange={set('durationMin')} />
        <Input label="Âge minimum" type="number" min={0} max={21} value={draft.ageRating} onChange={set('ageRating')} hint="Laissez vide si tous publics." />
        <Input label="Genre" value={draft.genre} onChange={set('genre')} maxLength={60} placeholder="Action, comédie…" />
      </div>
      <Input label="Lien de l’affiche (image)" type="url" value={draft.posterUrl} onChange={set('posterUrl')} placeholder="https://…" />
      <Input label="Lien de la bande-annonce" type="url" value={draft.trailerUrl} onChange={set('trailerUrl')} placeholder="https://youtube.com/…" />
      <div className="space-y-1.5">
        <label htmlFor="film-synopsis" className="block text-xs font-semibold text-muted">Résumé</label>
        <textarea
          id="film-synopsis"
          value={draft.synopsis}
          onChange={set('synopsis')}
          rows={4}
          maxLength={4000}
          className="w-full rounded-[var(--radius-button)] border border-border bg-surface px-3 py-2 text-sm text-foreground"
        />
      </div>
      <label className="flex items-center gap-2 text-sm text-foreground">
        <input
          type="checkbox"
          checked={draft.isPublished}
          onChange={(e) => setDraft((d) => ({ ...d, isPublished: e.target.checked }))}
        />
        Publier le film et ses séances (visibles et en vente)
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={saving}>{submitLabel}</Button>
        {onCancel ? <Button type="button" variant="ghost" onClick={onCancel}>Annuler</Button> : null}
      </div>
    </form>
  );
}

function filmPayload(d: FilmDraft) {
  return {
    title: d.title,
    synopsis: d.synopsis || null,
    posterUrl: d.posterUrl || null,
    trailerUrl: d.trailerUrl || null,
    durationMin: d.durationMin ? Number(d.durationMin) : null,
    ageRating: d.ageRating ? Number(d.ageRating) : null,
    genre: d.genre || null,
    isPublished: d.isPublished,
  };
}

// ── Séances en série ──────────────────────────────────────────────────────────

function SessionsForm({ film, onCreated }: { film: OrganizerFilm; onCreated: (msg: string) => void }) {
  const [rooms, setRooms] = useState<Array<{ id: string; name: string }>>([]);
  const [roomId, setRoomId] = useState('');
  const [from, setFrom] = useState(todayIso());
  const [to, setTo] = useState(todayIso(6));
  const [timesRaw, setTimesRaw] = useState('18:00, 20:30');
  const [weekdays, setWeekdays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [priceFc, setPriceFc] = useState('10000');
  const [payoutPhone, setPayoutPhone] = useState('');
  const [payoutHolderName, setPayoutHolderName] = useState('');
  const [terms, setTerms] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [planRequired, setPlanRequired] = useState(false);

  useEffect(() => {
    api
      .get('/rooms')
      .then((data) => {
        const list = ((data?.rooms || []) as Array<{ id: string; name: string }>).map((r) => ({ id: r.id, name: r.name }));
        setRooms(list);
        setRoomId((cur) => cur || list[0]?.id || '');
      })
      .catch(() => setRooms([]));
  }, []);

  const times = parseTimesInput(timesRaw);
  const planned = times.ok ? countPlannedSessions({ from, to, times: times.times, weekdays }) : 0;
  const paid = Number(priceFc) > 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!times.ok) return setError(times.error);
    setSaving(true);
    try {
      const data = await api.post(`/films/${film.id}/sessions`, {
        roomId,
        from,
        to,
        times: times.times,
        weekdays,
        priceFc: Number(priceFc) || 0,
        payoutPhone: payoutPhone || undefined,
        payoutHolderName: payoutHolderName || undefined,
        acceptCollectionTerms: terms,
      });
      const skipped = Number(data?.skipped || 0);
      onCreated(`${data?.message || 'Séances créées.'}${skipped > 0 ? ` ${skipped} existaient déjà.` : ''}`);
    } catch (err) {
      setError(errorText(err, 'Impossible de créer les séances.'));
      setPlanRequired((err as { data?: { code?: string } })?.data?.code === 'CINEMA_PLAN_REQUIRED');
    } finally {
      setSaving(false);
    }
  };

  if (rooms.length === 0) {
    return (
      <Alert variant="info">
        Il faut d’abord une salle avec un plan de sièges. <Link href="/dashboard/rooms" className="underline">Ouvrir Salles</Link>
      </Alert>
    );
  }

  return (
    <form className="space-y-4" onSubmit={submit}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="session-room" className="block text-xs font-semibold text-muted">Salle</label>
          <select
            id="session-room"
            value={roomId}
            onChange={(e) => setRoomId(e.target.value)}
            className="w-full min-h-[44px] rounded-[var(--radius-button)] border border-border bg-surface px-3 text-sm"
          >
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        </div>
        <Input label="Horaires" value={timesRaw} onChange={(e) => setTimesRaw(e.target.value)} hint="Séparés par une virgule, heure de Kinshasa." />
        <Input label="Du" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Input label="Au" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      <fieldset className="space-y-1.5">
        <legend className="text-xs font-semibold text-muted">Jours</legend>
        <div className="flex flex-wrap gap-2">
          {WEEKDAYS.map((d) => {
            const on = weekdays.includes(d.value);
            return (
              <button
                key={d.value}
                type="button"
                aria-pressed={on}
                onClick={() => setWeekdays((w) => (on ? w.filter((x) => x !== d.value) : [...w, d.value]))}
                className={`min-h-[40px] min-w-[52px] rounded-[var(--radius-button)] border px-3 text-sm ${
                  on ? 'border-primary bg-primary/10 text-primary font-semibold' : 'border-border text-muted'
                }`}
              >
                {d.short}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-3">
        <Input label="Prix de la place (FC)" type="number" min={0} step={500} value={priceFc} onChange={(e) => setPriceFc(e.target.value)} hint="0 pour une séance gratuite." />
        {paid ? (
          <>
            <Input label="Mobile Money pour les reversements" value={payoutPhone} onChange={(e) => setPayoutPhone(e.target.value)} placeholder="+243…" />
            <Input label="Titulaire du compte" value={payoutHolderName} onChange={(e) => setPayoutHolderName(e.target.value)} />
          </>
        ) : null}
      </div>
      {paid ? (
        <label className="flex items-start gap-2 text-sm text-foreground">
          <input type="checkbox" className="mt-1" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
          J’accepte les conditions de la billetterie : commission de 3 à 10 % sur chaque billet vendu, reversement sur le numéro indiqué.
        </label>
      ) : null}
      {error ? (
        <Alert variant="error">
          {error}
          {planRequired ? (
            <>
              {' '}
              <Link href="/dashboard/billing?tab=plans&plan=CINEMA_1" className="underline font-semibold">Choisir le forfait Cinéma</Link>
            </>
          ) : null}
        </Alert>
      ) : null}
      <Button type="submit" loading={saving} disabled={planned === 0} leftIcon={<Plus className="w-4 h-4" />}>
        {planned > 0 ? `Créer ${planned} séance${planned > 1 ? 's' : ''}` : 'Aucune séance à créer'}
      </Button>
    </form>
  );
}

// ── Ventes par séance ─────────────────────────────────────────────────────────

function SalesTable({ film, reloadKey, onChanged }: { film: OrganizerFilm; reloadKey: number; onChanged: (msg: Msg) => void }) {
  const [rows, setRows] = useState<SalesRow[] | null>(null);
  const [totals, setTotals] = useState<{ sold: number; revenueFc: number; checkedIn: number } | null>(null);
  const [showPast, setShowPast] = useState(false);

  // Heure du dernier chargement : les séances terminées depuis plus de 3 h sont masquées par défaut.
  const [loadedAt, setLoadedAt] = useState(0);

  const load = useCallback(
    () =>
      api
        .get(`/films/${film.id}/sales`)
        .then((data) => {
          setRows(data.sessions || []);
          setTotals(data.totals || null);
          setLoadedAt(Date.now());
        })
        .catch(() => setRows([])),
    [film.id],
  );

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  const visible = useMemo(() => {
    if (!rows) return [];
    const cutoff = loadedAt - 3 * 3600_000;
    return showPast ? rows : rows.filter((r) => new Date(r.date).getTime() >= cutoff);
  }, [rows, showPast, loadedAt]);

  const remove = async (row: SalesRow) => {
    if (!window.confirm(`Supprimer la séance du ${row.label} ?`)) return;
    try {
      await api.delete(`/films/${film.id}/sessions/${row.id}`);
      onChanged({ type: 'success', text: 'Séance supprimée.' });
      void load();
    } catch (err) {
      onChanged({ type: 'error', text: errorText(err, 'Suppression impossible.') });
    }
  };

  if (!rows) return <p className="text-sm text-muted">Chargement des ventes…</p>;
  if (rows.length === 0) return <p className="text-sm text-muted">Aucune séance pour l’instant.</p>;

  return (
    <div className="space-y-4">
      {totals ? (
        <div className="grid grid-cols-3 gap-3">
          {[
            ['Billets vendus', String(totals.sold)],
            ['Recette', formatFc(totals.revenueFc)],
            ['Entrées scannées', String(totals.checkedIn)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-[var(--radius-card)] border border-border bg-surface p-3">
              <p className="text-xs text-muted">{label}</p>
              <p className="text-lg font-bold text-foreground tabular-nums">{value}</p>
            </div>
          ))}
        </div>
      ) : null}
      <label className="flex items-center gap-2 text-xs text-muted">
        <input type="checkbox" checked={showPast} onChange={(e) => setShowPast(e.target.checked)} />
        Afficher les séances passées
      </label>
      {groupSessionsByDay(visible).map((group) => (
        <div key={group.day} className="space-y-2">
          <h4 className="text-sm font-semibold capitalize text-foreground">{group.label}</h4>
          <ul className="divide-y divide-border rounded-[var(--radius-card)] border border-border bg-surface">
            {group.sessions.map((row) => {
              const rate = fillRate(row);
              return (
                <li key={row.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
                  <span className="w-14 font-semibold tabular-nums">{kinshasaTime(row.date)}</span>
                  <span className="min-w-24 text-muted">{row.room?.name || ''}</span>
                  <span className="flex-1 min-w-40">
                    <span className="tabular-nums">{row.ticketsSold} / {row.ticketsTotal ?? '∞'}</span>
                    <span className="ml-2 inline-block h-1.5 w-24 rounded-full bg-surface-muted align-middle">
                      <span className="block h-1.5 rounded-full bg-primary" style={{ width: `${rate}%` }} />
                    </span>
                  </span>
                  <span className="tabular-nums">{formatFc(row.revenueFc)}</span>
                  <span className="text-muted tabular-nums">{row.checkedIn} entrés</span>
                  <span className="flex gap-1">
                    <Link href={`/dashboard/events/${row.id}?tab=protocol`} className="inline-flex">
                      <Button size="sm" variant="secondary">Scanner</Button>
                    </Link>
                    {row.slug ? (
                      <a href={eventPublicHref(row.slug)} target="_blank" rel="noreferrer" className="inline-flex" aria-label="Page de vente">
                        <Button size="sm" variant="ghost"><ExternalLink className="w-4 h-4" /></Button>
                      </a>
                    ) : null}
                    {row.ticketsSold === 0 ? (
                      <Button size="sm" variant="ghost" onClick={() => remove(row)} aria-label="Supprimer la séance">
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function DashboardCinemaPage() {
  const { user, tenant, access } = useAuth();
  const [films, setFilms] = useState<OrganizerFilm[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<Msg>(null);
  const [salesKey, setSalesKey] = useState(0);

  const load = useCallback(
    () =>
      api
        .get('/films')
        .then((data) => setFilms(data.films || []))
        .catch((err) => {
          setFilms([]);
          setMessage({ type: 'error', text: errorText(err, 'Impossible de charger les films.') });
        }),
    [],
  );

  useEffect(() => {
    if (access?.canCreateEvents) load();
  }, [access?.canCreateEvents, load]);

  const selected = films?.find((f) => f.id === selectedId) || null;
  const selectedDraft = useMemo(() => (selected ? draftFrom(selected) : EMPTY_DRAFT), [selected]);

  if (user?.role !== 'USER' || !tenant) return null;
  if (!access?.canCreateEvents) {
    return <Alert variant="error">Accès réservé aux personnes qui peuvent créer des événements dans l’organisation.</Alert>;
  }

  const createFilm = async (draft: FilmDraft) => {
    try {
      const data = await api.post('/films', filmPayload(draft));
      setCreating(false);
      setSelectedId(data.film.id);
      setMessage({ type: 'success', text: 'Film créé. Ajoutez maintenant ses séances.' });
      await load();
    } catch (err) {
      setMessage({ type: 'error', text: errorText(err, 'Impossible de créer le film.') });
    }
  };

  const updateFilm = async (draft: FilmDraft) => {
    if (!selected) return;
    try {
      await api.put(`/films/${selected.id}`, filmPayload(draft));
      if (draft.isPublished !== selected.isPublished) {
        await api.put(`/films/${selected.id}/publication`, { isPublished: draft.isPublished });
      }
      setEditing(false);
      setMessage({ type: 'success', text: 'Film enregistré.' });
      await load();
    } catch (err) {
      setMessage({ type: 'error', text: errorText(err, 'Impossible d’enregistrer le film.') });
    }
  };

  const togglePublished = async () => {
    if (!selected) return;
    try {
      await api.put(`/films/${selected.id}/publication`, { isPublished: !selected.isPublished });
      setMessage({ type: 'success', text: selected.isPublished ? 'Film retiré de l’affiche.' : 'Film publié : les séances sont en vente.' });
      await load();
    } catch (err) {
      setMessage({ type: 'error', text: errorText(err, 'Impossible de changer la publication.') });
    }
  };

  const deleteFilm = async () => {
    if (!selected || !window.confirm(`Supprimer « ${selected.title} » et ses séances ?`)) return;
    try {
      await api.delete(`/films/${selected.id}`);
      setSelectedId(null);
      setMessage({ type: 'success', text: 'Film supprimé.' });
      await load();
    } catch (err) {
      setMessage({ type: 'error', text: errorText(err, 'Suppression impossible.') });
    }
  };

  return (
    <div className="space-y-6 w-full">
      <PageHero
        eyebrow="Cinéma"
        title="Films et séances"
        subtitle="Ajoutez un film, programmez ses séances sur le plan de votre salle, suivez les ventes séance par séance."
        image="/images/pages/billetterie.jpg"
      />

      {message ? <Alert variant={message.type === 'success' ? 'success' : 'error'}>{message.text}</Alert> : null}

      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        <aside className="space-y-3">
          <Button
            className="w-full"
            leftIcon={<Plus className="w-4 h-4" />}
            onClick={() => {
              setCreating(true);
              setSelectedId(null);
            }}
          >
            Nouveau film
          </Button>
          {films === null ? <p className="text-sm text-muted">Chargement…</p> : null}
          {films?.length === 0 && !creating ? (
            <p className="text-sm text-muted">Aucun film. Commencez par en ajouter un.</p>
          ) : null}
          <ul className="space-y-2">
            {films?.map((f) => (
              <li key={f.id}>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(f.id);
                    setCreating(false);
                    setEditing(false);
                  }}
                  className={`flex w-full items-center gap-3 rounded-[var(--radius-card)] border p-2 text-left ${
                    f.id === selectedId ? 'border-primary bg-primary/5' : 'border-border bg-surface hover:bg-card-hover'
                  }`}
                >
                  {f.posterUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={f.posterUrl} alt="" className="h-16 w-11 shrink-0 rounded object-cover" />
                  ) : (
                    <span className="flex h-16 w-11 shrink-0 items-center justify-center rounded bg-surface-muted">
                      <Clapperboard className="w-5 h-5 text-muted" />
                    </span>
                  )}
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-foreground">{f.title}</span>
                    <span className="block text-xs text-muted">
                      {f._count.events} séance{f._count.events > 1 ? 's' : ''} · {f.isPublished ? 'À l’affiche' : 'Brouillon'}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <section className="min-w-0 space-y-6">
          {creating ? (
            <div className="rounded-[var(--radius-card)] border border-border bg-surface p-5 space-y-4">
              <h2 className="text-lg font-bold text-foreground">Nouveau film</h2>
              <FilmForm initial={EMPTY_DRAFT} submitLabel="Créer le film" onSubmit={createFilm} onCancel={() => setCreating(false)} />
            </div>
          ) : null}

          {selected && !creating ? (
            <>
              <div className="rounded-[var(--radius-card)] border border-border bg-surface p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-foreground">{selected.title}</h2>
                    <p className="text-sm text-muted">
                      {[formatDuration(selected.durationMin), selected.genre, selected.ageRating ? `${selected.ageRating}+` : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selected.isPublished ? (
                      <a href={`/films/${selected.slug}`} target="_blank" rel="noreferrer" className="inline-flex">
                        <Button size="sm" variant="secondary" leftIcon={<ExternalLink className="w-4 h-4" />}>Page publique</Button>
                      </a>
                    ) : null}
                    <Button size="sm" variant={selected.isPublished ? 'secondary' : 'primary'} onClick={togglePublished}>
                      {selected.isPublished ? 'Retirer de l’affiche' : 'Publier'}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditing((v) => !v)}>
                      {editing ? 'Fermer' : 'Modifier'}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={deleteFilm} aria-label="Supprimer le film">
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
                {editing ? <FilmForm key={selected.id} initial={selectedDraft} submitLabel="Enregistrer" onSubmit={updateFilm} /> : null}
              </div>

              <div className="rounded-[var(--radius-card)] border border-border bg-surface p-5 space-y-4">
                <h3 className="text-base font-bold text-foreground">Programmer des séances</h3>
                <p className="text-sm text-muted">
                  Chaque séance reprend le plan de la salle : les spectateurs choisissent leur siège, et le billet n’est valable que pour sa séance.
                </p>
                <SessionsForm
                  key={selected.id}
                  film={selected}
                  onCreated={(text) => {
                    setMessage({ type: 'success', text });
                    setSalesKey((k) => k + 1);
                    void load();
                  }}
                />
              </div>

              <div className="rounded-[var(--radius-card)] border border-border bg-surface p-5 space-y-4">
                <h3 className="text-base font-bold text-foreground">Ventes par séance</h3>
                <SalesTable
                  film={selected}
                  reloadKey={salesKey}
                  onChanged={(m) => {
                    setMessage(m);
                    void load();
                  }}
                />
              </div>
            </>
          ) : null}

          {!selected && !creating && films && films.length > 0 ? (
            <p className="text-sm text-muted">Choisissez un film à gauche pour programmer ses séances et voir ses ventes.</p>
          ) : null}
        </section>
      </div>
    </div>
  );
}
