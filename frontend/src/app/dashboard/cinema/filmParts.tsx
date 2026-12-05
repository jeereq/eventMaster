'use client';

/**
 * Pièces de la fiche d'un film, partagées par la page Cinéma (création) et la page du film
 * (modification, séances en série, ventes par séance).
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { Alert, Button, Input, PhoneInput } from '@/components/ui';
import { DEFAULT_PHONE_COUNTRY_CODE, composeE164 } from '@/lib/phone';
import { ExternalLink, ImagePlus, Plus, Trash2, Wallet, Wand2 } from '@/components/icons';
import { eventPublicHref } from '@/lib/safeAppPath';
import { uploadImageFile } from '@/lib/cloudinaryUpload';
import ZonePricingEditor from '@/components/cinema/ZonePricingEditor';
import SessionManagePanel from '@/components/cinema/SessionManagePanel';
import ShareButton from '@/components/ShareButton';
import {
  AGE_OPTIONS,
  GENRE_SUGGESTIONS,
  WEEKDAYS,
  joinDuration,
  splitDuration,
  trailerHost,
  countPlannedSessions,
  defaultRowZones,
  defaultZones,
  expandRowZones,
  fillRate,
  formatFc,
  groupSessionsByDay,
  kinshasaTime,
  parseTimesInput,
  type SeatRow,
  type ZoneDraft,
  type FilmSessionRow,
  type OrganizerFilm,
} from '@/lib/cinema';

export type Msg = { type: 'success' | 'error'; text: string } | null;

export type SavedPayout = { phoneMasked: string; holderName: string | null };

interface SalesRow extends FilmSessionRow {
  label: string;
  revenueFc: number;
  checkedIn: number;
  ticketPricingMode?: string | null;
  cancellation: { at: string; reason: string; refund: string } | null;
  /** Remboursements par statut (PENDING, SUCCESS, FAILED, MANUAL). */
  refunds?: Record<string, number>;
}

export interface FilmDraft {
  title: string;
  synopsis: string;
  posterUrl: string;
  trailerUrl: string;
  durationH: string;
  durationM: string;
  /** '' = tous publics. */
  ageRating: string;
  genre: string;
  isPublished: boolean;
}

export const EMPTY_DRAFT: FilmDraft = {
  title: '',
  synopsis: '',
  posterUrl: '',
  trailerUrl: '',
  durationH: '',
  durationM: '',
  ageRating: '',
  genre: '',
  isPublished: false,
};

export function draftFrom(film: OrganizerFilm): FilmDraft {
  const d = splitDuration(film.durationMin);
  return {
    title: film.title,
    synopsis: film.synopsis || '',
    posterUrl: film.posterUrl || '',
    trailerUrl: film.trailerUrl || '',
    durationH: d.h,
    durationM: d.m,
    ageRating: film.ageRating != null ? String(film.ageRating) : '',
    genre: film.genre || '',
    isPublished: film.isPublished,
  };
}

export function errorText(err: unknown, fallback: string) {
  const e = err as { data?: { error?: string }; message?: string };
  return e?.data?.error || e?.message || fallback;
}

function todayIso(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Kinshasa' }).format(d);
}

// ── Fiche film ────────────────────────────────────────────────────────────────

const FIELD_CLASS =
  'w-full min-h-[44px] rounded-[var(--radius-button)] border border-border bg-surface px-3 text-sm text-foreground';

/** Affiche : envoi d'une image (ou lien), aperçu au format affiche 2:3. */
function PosterField({ value, onChange }: { value: string; onChange: (url: string) => void }) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [showLink, setShowLink] = useState(false);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) return setError('Choisissez une image (JPG, PNG ou WebP).');
    if (file.size > 8 * 1024 * 1024) return setError('Image trop lourde : 8 Mo au maximum.');
    setError('');
    setUploading(true);
    try {
      const uploaded = await uploadImageFile(file);
      onChange(uploaded.url);
    } catch (err) {
      setError(errorText(err, 'Envoi de l’affiche impossible.'));
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-2">
      <span className="block text-xs font-semibold text-muted">Affiche</span>
      <label
        className="relative flex aspect-[2/3] w-full cursor-pointer items-center justify-center overflow-hidden rounded-[var(--radius-card)] border-2 border-dashed border-border bg-surface-muted hover:border-primary"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void pick(e.dataTransfer.files?.[0]);
        }}
      >
        <input type="file" accept="image/*" className="sr-only" onChange={(e) => void pick(e.target.files?.[0])} />
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="Affiche du film" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <span className="flex flex-col items-center gap-2 px-4 text-center text-xs text-muted">
            <ImagePlus className="w-7 h-7" aria-hidden />
            {uploading ? 'Envoi en cours…' : 'Touchez pour ajouter l’affiche, ou déposez une image ici'}
          </span>
        )}
        {value && uploading ? (
          <span className="absolute inset-x-0 bottom-0 bg-black/60 py-1 text-center text-xs text-white">Envoi en cours…</span>
        ) : null}
      </label>
      {error ? <p className="text-xs text-danger">{error}</p> : null}
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
        {value ? (
          <button type="button" className="font-semibold text-danger" onClick={() => onChange('')}>Retirer</button>
        ) : null}
        <button type="button" className="font-semibold text-primary" onClick={() => setShowLink((v) => !v)}>
          {showLink ? 'Masquer le lien' : 'Coller un lien d’image'}
        </button>
      </div>
      {showLink ? (
        <input
          type="url"
          aria-label="Lien de l’affiche"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="https://…"
          className={FIELD_CLASS}
        />
      ) : null}
    </div>
  );
}

// ── Préremplissage depuis le web ─────────────────────────────────────────────

type LookupSource = 'tmdb' | 'wikidata';
interface LookupHit {
  source: LookupSource;
  id: string;
  title: string;
  year: number | null;
  posterUrl: string | null;
}
interface LookupFilm extends LookupHit {
  synopsis: string | null;
  trailerUrl: string | null;
  durationMin: number | null;
  ageRating: number | null;
  genre: string | null;
  sourceUrl: string | null;
}

const SOURCE_LABEL: Record<LookupSource, string> = { tmdb: 'TMDB', wikidata: 'Wikipédia' };

/** Champs de la fiche remplacés par ceux trouvés sur le web ; le titre saisi est gardé. */
export function applyLookup(draft: FilmDraft, film: LookupFilm): { draft: FilmDraft; filled: string[] } {
  const next = { ...draft };
  const filled: string[] = [];
  if (film.posterUrl) {
    next.posterUrl = film.posterUrl;
    filled.push('affiche');
  }
  if (film.durationMin) {
    const d = splitDuration(film.durationMin);
    next.durationH = d.h;
    next.durationM = d.m;
    filled.push('durée');
  }
  if (film.genre) {
    next.genre = film.genre;
    filled.push('genre');
  }
  if (film.ageRating != null) {
    next.ageRating = film.ageRating > 0 ? String(film.ageRating) : '';
    filled.push('public');
  }
  if (film.trailerUrl) {
    next.trailerUrl = film.trailerUrl;
    filled.push('bande-annonce');
  }
  if (film.synopsis) {
    next.synopsis = film.synopsis.slice(0, 4000);
    filled.push('résumé');
  }
  return { draft: next, filled };
}

/**
 * Bouton « Préremplir depuis le web » sous le titre : cherche le film, laisse choisir le bon
 * parmi les résultats, puis remplit la fiche. Le préremplissage peut être annulé.
 */
function FilmWebLookup({ draft, onApply }: { draft: FilmDraft; onApply: (next: FilmDraft) => void }) {
  const [hits, setHits] = useState<LookupHit[] | null>(null);
  const [source, setSource] = useState<LookupSource | null>(null);
  const [searching, setSearching] = useState(false);
  const [picking, setPicking] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ filled: string[]; before: FilmDraft; film: LookupFilm } | null>(null);
  const query = draft.title.trim();

  const search = async () => {
    if (query.length < 2) return setError('Saisissez d’abord le titre du film.');
    setError('');
    setDone(null);
    setSearching(true);
    try {
      const data = await api.get(`/films/lookup?q=${encodeURIComponent(query)}`);
      setHits(data.results || []);
      setSource(data.source || null);
    } catch (err) {
      setHits(null);
      setError(errorText(err, 'La recherche sur le web a échoué.'));
    } finally {
      setSearching(false);
    }
  };

  const pick = async (hit: LookupHit) => {
    setError('');
    setPicking(hit.id);
    try {
      const data = await api.get(`/films/lookup/${hit.source}/${encodeURIComponent(hit.id)}`);
      const film = data.film as LookupFilm;
      const { draft: next, filled } = applyLookup(draft, film);
      if (!filled.length) {
        setError('Ce film n’a pas d’informations utiles sur le web. Remplissez la fiche à la main.');
        return;
      }
      setDone({ filled, before: draft, film });
      setHits(null);
      onApply(next);
    } catch (err) {
      setError(errorText(err, 'Impossible de lire la fiche de ce film.'));
    } finally {
      setPicking(null);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button type="button" variant="secondary" size="sm" onClick={() => void search()} loading={searching} disabled={query.length < 2}>
          <Wand2 className="w-4 h-4" aria-hidden />
          Préremplir depuis le web
        </Button>
        <span className="text-xs text-muted">Affiche, résumé, durée, genre et bande-annonce d’après le titre.</span>
      </div>

      {hits ? (
        <div className="rounded-[var(--radius-card)] border border-border bg-surface-muted p-3 space-y-2">
          {hits.length ? (
            <>
              <p className="text-xs font-semibold text-muted">Choisissez le bon film</p>
              <ul className="grid gap-2 sm:grid-cols-2">
                {hits.map((h) => (
                  <li key={`${h.source}-${h.id}`}>
                    <button
                      type="button"
                      onClick={() => void pick(h)}
                      disabled={picking != null}
                      className="flex w-full min-h-[44px] items-center gap-3 rounded-[var(--radius-button)] border border-border bg-surface p-2 text-left hover:border-primary disabled:opacity-60"
                    >
                      {h.posterUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={h.posterUrl} alt="" className="h-14 w-10 flex-none rounded object-cover" loading="lazy" />
                      ) : (
                        <span className="h-14 w-10 flex-none rounded bg-surface-muted" aria-hidden />
                      )}
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-foreground">{h.title}</span>
                        <span className="block text-xs text-muted">{picking === h.id ? 'Lecture de la fiche…' : h.year ?? 'Année inconnue'}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-xs text-muted">Aucun film trouvé pour « {query} ». Vérifiez l’orthographe ou remplissez la fiche à la main.</p>
          )}
          <div className="flex items-center justify-between gap-2 text-xs text-muted">
            <span>{source ? `Source : ${SOURCE_LABEL[source]}` : null}</span>
            <button type="button" className="font-semibold text-primary" onClick={() => setHits(null)}>Fermer</button>
          </div>
        </div>
      ) : null}

      {done ? (
        <p className="text-xs text-muted">
          Prérempli depuis {SOURCE_LABEL[done.film.source]}
          {done.film.year ? ` (${done.film.title}, ${done.film.year})` : ` (${done.film.title})`} : {done.filled.join(', ')}. Vérifiez avant
          d’enregistrer.{' '}
          {done.film.sourceUrl ? (
            <a href={done.film.sourceUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary">
              Voir la fiche
            </a>
          ) : null}{' '}
          <button
            type="button"
            className="font-semibold text-primary"
            onClick={() => {
              onApply({ ...done.before, title: draft.title });
              setDone(null);
            }}
          >
            Annuler
          </button>
        </p>
      ) : null}
      {error ? <p className="text-xs text-danger">{error}</p> : null}
    </div>
  );
}

export function FilmForm({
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
  const [error, setError] = useState('');
  const set = (key: keyof FilmDraft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setDraft((d) => ({ ...d, [key]: e.target.value }));
  const host = draft.trailerUrl ? trailerHost(draft.trailerUrl) : null;
  const minutes = joinDuration(draft.durationH, draft.durationM);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.title.trim()) return setError('Le titre du film est obligatoire.');
    if (minutes != null && minutes > 600) return setError('La durée ne peut pas dépasser 10 heures.');
    setError('');
    setSaving(true);
    try {
      await onSubmit(draft);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="grid gap-6 sm:grid-cols-[180px_1fr]" onSubmit={submit} noValidate>
      <PosterField value={draft.posterUrl} onChange={(url) => setDraft((d) => ({ ...d, posterUrl: url }))} />

      <div className="min-w-0 space-y-4">
        <Input label="Titre du film *" value={draft.title} onChange={set('title')} maxLength={160} placeholder="Ex. Le Fleuve" autoFocus={!initial.title} />
        <FilmWebLookup draft={draft} onApply={setDraft} />

        <div className="grid gap-4 sm:grid-cols-2">
          <fieldset className="space-y-1.5">
            <legend className="text-xs font-semibold text-muted">Durée</legend>
            <div className="flex items-center gap-2">
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={10}
                aria-label="Heures"
                value={draft.durationH}
                onChange={set('durationH')}
                placeholder="1"
                className={`${FIELD_CLASS} w-20`}
              />
              <span className="text-sm text-muted">h</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={59}
                aria-label="Minutes"
                value={draft.durationM}
                onChange={set('durationM')}
                placeholder="45"
                className={`${FIELD_CLASS} w-20`}
              />
              <span className="text-sm text-muted">min</span>
            </div>
            <p className="text-xs text-muted">Sert à calculer la fin de chaque séance (durée + 20 min de battement).</p>
          </fieldset>

          <div className="space-y-1.5">
            <label htmlFor="film-genre" className="block text-xs font-semibold text-muted">Genre</label>
            <input id="film-genre" list="film-genres" value={draft.genre} onChange={set('genre')} maxLength={60} placeholder="Choisir ou écrire" className={FIELD_CLASS} />
            <datalist id="film-genres">
              {GENRE_SUGGESTIONS.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
          </div>
        </div>

        <fieldset className="space-y-1.5">
          <legend className="text-xs font-semibold text-muted">Public</legend>
          <div className="flex flex-wrap gap-2">
            {AGE_OPTIONS.map((opt) => {
              const v = opt.value == null ? '' : String(opt.value);
              const on = draft.ageRating === v;
              return (
                <button
                  key={opt.label}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setDraft((d) => ({ ...d, ageRating: v }))}
                  className={`min-h-[40px] rounded-[var(--radius-button)] border px-3 text-sm ${
                    on ? 'border-primary bg-primary/10 font-semibold text-primary' : 'border-border text-muted'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="space-y-1.5">
          <label htmlFor="film-trailer" className="block text-xs font-semibold text-muted">Bande-annonce</label>
          <input id="film-trailer" type="url" value={draft.trailerUrl} onChange={set('trailerUrl')} placeholder="Lien YouTube ou Vimeo" className={FIELD_CLASS} />
          {draft.trailerUrl ? (
            <p className="text-xs text-muted">
              {host === 'youtube' ? 'Vidéo YouTube reconnue.' : host === 'vimeo' ? 'Vidéo Vimeo reconnue.' : 'Lien enregistré : vérifiez qu’il ouvre bien la vidéo.'}
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between">
            <label htmlFor="film-synopsis" className="block text-xs font-semibold text-muted">Résumé</label>
            <span className="text-xs text-muted tabular-nums">{draft.synopsis.length} / 4000</span>
          </div>
          <textarea
            id="film-synopsis"
            value={draft.synopsis}
            onChange={set('synopsis')}
            rows={4}
            maxLength={4000}
            placeholder="Deux ou trois phrases pour donner envie, sans dévoiler la fin."
            className="w-full rounded-[var(--radius-button)] border border-border bg-surface px-3 py-2 text-sm text-foreground"
          />
        </div>

        <label className="flex items-start gap-3 rounded-[var(--radius-card)] border border-border bg-surface-muted p-3 text-sm text-foreground">
          <input
            type="checkbox"
            className="mt-1"
            checked={draft.isPublished}
            onChange={(e) => setDraft((d) => ({ ...d, isPublished: e.target.checked }))}
          />
          <span>
            <span className="block font-semibold">{draft.isPublished ? 'À l’affiche' : 'Brouillon'}</span>
            <span className="block text-xs text-muted">
              À l’affiche, le film apparaît sur la page Cinéma du site et ses séances sont en vente. En brouillon, rien n’est visible du public.
            </span>
          </span>
        </label>

        {error ? <Alert variant="error">{error}</Alert> : null}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={saving}>{submitLabel}</Button>
          {onCancel ? <Button type="button" variant="ghost" onClick={onCancel}>Annuler</Button> : null}
        </div>
      </div>
    </form>
  );
}

export function filmPayload(d: FilmDraft) {
  return {
    title: d.title.trim(),
    synopsis: d.synopsis.trim() || null,
    posterUrl: d.posterUrl || null,
    trailerUrl: d.trailerUrl.trim() || null,
    durationMin: joinDuration(d.durationH, d.durationM),
    ageRating: d.ageRating ? Number(d.ageRating) : null,
    genre: d.genre.trim() || null,
    isPublished: d.isPublished,
  };
}

// ── Séances en série ──────────────────────────────────────────────────────────

export function SessionsForm({
  film,
  savedPayout,
  onCreated,
}: {
  film: OrganizerFilm;
  savedPayout: SavedPayout | null;
  onCreated: (msg: string) => void;
}) {
  const [rooms, setRooms] = useState<Array<{ id: string; name: string; capacity: number | null }>>([]);
  const [roomId, setRoomId] = useState('');
  const [pricingMode, setPricingMode] = useState<'global' | 'by_zone'>('global');
  const [rows, setRows] = useState<SeatRow[]>([]);
  const [rowsRoomId, setRowsRoomId] = useState('');
  const [zones, setZones] = useState<ZoneDraft[]>(defaultZones);
  const [rowZones, setRowZones] = useState<Record<string, string>>({});
  const [from, setFrom] = useState(todayIso());
  const [to, setTo] = useState(todayIso(6));
  const [timesRaw, setTimesRaw] = useState('18:00, 20:30');
  const [weekdays, setWeekdays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [priceFc, setPriceFc] = useState('10000');
  const [payoutCc, setPayoutCc] = useState(DEFAULT_PHONE_COUNTRY_CODE);
  const [payoutNational, setPayoutNational] = useState('');
  const [changePayout, setChangePayout] = useState(false);
  const [payoutHolderName, setPayoutHolderName] = useState('');
  const [terms, setTerms] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [planRequired, setPlanRequired] = useState(false);

  useEffect(() => {
    api
      .get('/rooms')
      .then((data) => {
        const list = ((data?.rooms || []) as Array<{ id: string; name: string; capacity?: number | null }>).map((r) => ({
          id: r.id,
          name: r.name,
          capacity: r.capacity ?? null,
        }));
        setRooms(list);
        setRoomId((cur) => cur || list[0]?.id || '');
      })
      .catch(() => setRooms([]));
  }, []);

  // Rangées de la salle choisie, et la dernière grille de prix par zone utilisée dans cette salle.
  useEffect(() => {
    if (!roomId) return;
    let cancelled = false;
    api
      .get(`/films/rooms/${roomId}/rows`)
      .then((data) => {
        if (cancelled) return;
        const list = (data?.rows || []) as SeatRow[];
        const last = data?.lastPricing as { zones: Array<{ id: string; name: string; priceFc: number; color: string }>; tableZones: Record<string, string> } | null;
        const nextZones: ZoneDraft[] = last?.zones?.length
          ? last.zones.map((z) => ({ id: z.id, name: z.name, priceFc: String(z.priceFc), color: z.color }))
          : defaultZones();
        setRows(list);
        setRowsRoomId(roomId);
        setZones(nextZones);
        setRowZones(defaultRowZones(list, nextZones, last?.tableZones));
        if (last?.zones?.length) setPricingMode('by_zone');
      })
      .catch(() => {
        if (!cancelled) setRows([]);
      });
    return () => {
      cancelled = true;
    };
  }, [roomId]);

  const times = parseTimesInput(timesRaw);
  const planned = times.ok ? countPlannedSessions({ from, to, times: times.times, weekdays }) : 0;
  const zonePrices = zones.map((z) => Number(z.priceFc) || 0);
  const byZone = pricingMode === 'by_zone';
  const paid = byZone ? zonePrices.some((p) => p > 0) : Number(priceFc) > 0;
  const rowsReady = rowsRoomId === roomId;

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
        priceFc: byZone ? undefined : Number(priceFc) || 0,
        pricingMode,
        zones: byZone ? zones.map((z) => ({ id: z.id, name: z.name, priceFc: Number(z.priceFc) || 0, color: z.color })) : undefined,
        tableZones: byZone ? expandRowZones(rows, rowZones) : undefined,
        // Sans nouveau numéro, le serveur reprend le dernier compte de reversement de l'organisation.
        payoutPhone: composeE164(payoutCc, payoutNational) || undefined,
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
    <form className="space-y-5" onSubmit={submit}>
      <fieldset className="space-y-1.5">
        <legend className="text-xs font-semibold text-muted">Salle</legend>
        <div className="flex flex-wrap gap-2">
          {rooms.map((r) => {
            const on = r.id === roomId;
            return (
              <button
                key={r.id}
                type="button"
                aria-pressed={on}
                onClick={() => setRoomId(r.id)}
                className={`min-h-[44px] rounded-[var(--radius-button)] border px-4 text-left text-sm ${
                  on ? 'border-primary bg-primary/10 text-primary font-semibold' : 'border-border bg-surface text-foreground hover:border-primary/40'
                }`}
              >
                {r.name}
                {r.capacity ? <span className="ml-1.5 text-xs font-normal text-muted">{r.capacity} places</span> : null}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-3">
        <Input label="Du" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Input label="Au" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        <Input label="Horaires" value={timesRaw} onChange={(e) => setTimesRaw(e.target.value)} placeholder="18:00, 20:30" />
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
      <fieldset className="space-y-3">
        <legend className="text-xs font-semibold text-muted">Billetterie</legend>
        <div className="inline-flex rounded-[var(--radius-button)] border border-border bg-surface-muted p-1" role="radiogroup" aria-label="Type de prix">
          {([
            ['global', 'Prix unique'],
            ['by_zone', 'Prix par zone'],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={pricingMode === value}
              onClick={() => setPricingMode(value)}
              className={`min-h-[40px] rounded-[calc(var(--radius-button)-2px)] px-4 text-sm ${
                pricingMode === value ? 'bg-surface font-semibold text-foreground shadow-sm' : 'text-muted'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {byZone ? (
          rowsReady ? (
            <ZonePricingEditor rows={rows} zones={zones} rowZones={rowZones} onZones={setZones} onRowZones={setRowZones} />
          ) : (
            <p className="text-sm text-muted">Lecture du plan de la salle…</p>
          )
        ) : (
          <div className="grid gap-4 sm:grid-cols-3">
            <Input label="Prix de la place (FC)" type="number" min={0} step={500} value={priceFc} onChange={(e) => setPriceFc(e.target.value)} placeholder="0 = gratuit" />
          </div>
        )}
      </fieldset>
      {paid ? (
        <div className="space-y-3 rounded-[var(--radius-card)] border border-border bg-surface-muted p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Wallet className="h-4 w-4 shrink-0 text-primary" aria-hidden />
            Reversement chaque nuit
          </p>
          {savedPayout && !changePayout ? (
            <p className="text-sm text-foreground">
              Numéro enregistré : <span className="font-semibold tabular-nums">{savedPayout.phoneMasked}</span>
              {savedPayout.holderName ? ` (${savedPayout.holderName})` : ''}.{' '}
              <button type="button" className="font-semibold text-primary" onClick={() => setChangePayout(true)}>Changer</button>
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <PhoneInput
                label="Numéro Mobile Money"
                countryCode={payoutCc}
                national={payoutNational}
                onCountryCodeChange={setPayoutCc}
                onNationalChange={setPayoutNational}
                showRecorded={false}
              />
              <Input label="Titulaire du compte (facultatif)" value={payoutHolderName} onChange={(e) => setPayoutHolderName(e.target.value)} />
            </div>
          )}
        </div>
      ) : null}
      {paid ? (
        <label className="flex items-start gap-2 text-sm text-foreground">
          <input type="checkbox" className="mt-1" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
          J’accepte la commission de 3 à 10 % par billet vendu.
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

function refundSummary(refunds?: Record<string, number>) {
  if (!refunds) return '';
  const parts = [
    refunds.SUCCESS ? `${refunds.SUCCESS} remboursé${refunds.SUCCESS > 1 ? 's' : ''}` : '',
    refunds.PENDING ? `${refunds.PENDING} en cours` : '',
    refunds.MANUAL ? `${refunds.MANUAL} manuel${refunds.MANUAL > 1 ? 's' : ''}` : '',
    refunds.FAILED ? `${refunds.FAILED} échoué${refunds.FAILED > 1 ? 's' : ''}` : '',
  ].filter(Boolean);
  return parts.length ? `Remboursements : ${parts.join(', ')}` : '';
}

export function SalesTable({ film, reloadKey, onChanged }: { film: OrganizerFilm; reloadKey: number; onChanged: (msg: Msg) => void }) {
  const [rows, setRows] = useState<SalesRow[] | null>(null);
  const [totals, setTotals] = useState<{ sold: number; revenueFc: number; checkedIn: number } | null>(null);
  const [showPast, setShowPast] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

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
                <li key={row.id} className="p-3 text-sm">
                  <div className={`flex flex-wrap items-center gap-3 ${row.cancellation ? 'opacity-70' : ''}`}>
                  <span className="w-14 font-semibold tabular-nums">{kinshasaTime(row.date)}</span>
                  <span className="min-w-24 text-muted">{row.room?.name || ''}</span>
                  {row.cancellation ? (
                    <span className="rounded-full bg-danger/10 px-2 py-0.5 text-xs font-semibold text-danger">Annulée</span>
                  ) : !row.isPublic ? (
                    <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs font-semibold text-muted">Masquée</span>
                  ) : null}
                  {refundSummary(row.refunds) ? <span className="text-xs text-muted">{refundSummary(row.refunds)}</span> : null}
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
                    {row.slug && row.isPublic && !row.cancellation ? (
                      // Lien de la séance : on arrive directement sur le choix de la place.
                      <ShareButton
                        variant="button"
                        label="Partager"
                        title={`${film.title} · ${row.label}`}
                        text={`🎬 ${film.title} · ${row.label}${row.room?.name ? ` · ${row.room.name}` : ''}\nChoisissez votre place :`}
                        url={eventPublicHref(row.slug)}
                        className="min-h-9"
                      />
                    ) : null}
                    <Button
                      size="sm"
                      variant={openId === row.id ? 'primary' : 'secondary'}
                      onClick={() => setOpenId(openId === row.id ? null : row.id)}
                      aria-expanded={openId === row.id}
                    >
                      Gérer
                    </Button>
                    {row.ticketsSold === 0 && !Object.keys(row.refunds || {}).length ? (
                      <Button size="sm" variant="ghost" onClick={() => remove(row)} aria-label="Supprimer la séance">
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    ) : null}
                  </span>
                  </div>
                  {openId === row.id ? (
                    <div className="mt-3">
                      <SessionManagePanel
                        key={row.id}
                        filmId={film.id}
                        session={row}
                        onDone={(msg) => {
                          onChanged(msg);
                          if (msg.type === 'success') setOpenId(null);
                          void load();
                        }}
                      />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
