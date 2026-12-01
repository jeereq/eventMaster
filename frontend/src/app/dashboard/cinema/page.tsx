'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { Alert, Button, Input, PageHero, PhoneInput } from '@/components/ui';
import { DEFAULT_PHONE_COUNTRY_CODE, composeE164 } from '@/lib/phone';
import { Clapperboard, ExternalLink, ImagePlus, Plus, Trash2, Wallet } from '@/components/icons';
import { eventPublicHref } from '@/lib/safeAppPath';
import { uploadImageFile } from '@/lib/cloudinaryUpload';
import CinemaPlaceCard from '@/components/cinema/CinemaPlaceCard';
import ZonePricingEditor from '@/components/cinema/ZonePricingEditor';
import SessionManagePanel from '@/components/cinema/SessionManagePanel';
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
  filmPublicHref,
  formatDuration,
  formatFc,
  groupSessionsByDay,
  kinshasaTime,
  parseTimesInput,
  type CinemaPlace,
  type SeatRow,
  type ZoneDraft,
  type FilmSessionRow,
  type OrganizerFilm,
} from '@/lib/cinema';

type Msg = { type: 'success' | 'error'; text: string } | null;

type SavedPayout = { phoneMasked: string; holderName: string | null };

interface SalesRow extends FilmSessionRow {
  label: string;
  revenueFc: number;
  checkedIn: number;
  ticketPricingMode?: string | null;
  cancellation: { at: string; reason: string; refund: string } | null;
  /** Remboursements par statut (PENDING, SUCCESS, FAILED, MANUAL). */
  refunds?: Record<string, number>;
}

interface FilmDraft {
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

const EMPTY_DRAFT: FilmDraft = {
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

function draftFrom(film: OrganizerFilm): FilmDraft {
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

function errorText(err: unknown, fallback: string) {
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

function filmPayload(d: FilmDraft) {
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

function SessionsForm({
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
    <form className="space-y-4" onSubmit={submit}>
      <div className="grid gap-4 sm:grid-cols-2">
        <fieldset className="space-y-1.5 sm:col-span-2">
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
          <div className="max-w-xs">
            <Input label="Prix de la place (FC)" type="number" min={0} step={500} value={priceFc} onChange={(e) => setPriceFc(e.target.value)} hint="0 pour une séance gratuite." />
          </div>
        )}
        <p className="text-xs text-muted">Les spectateurs paient par Mobile Money (M-Pesa, Orange Money, Airtel Money, Afrimoney) ou carte.</p>
      </fieldset>
      {paid ? (
        <div className="space-y-3 rounded-[var(--radius-card)] border border-border bg-surface-muted p-3">
          <div className="flex items-start gap-2">
            <Wallet className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
            <div>
              <p className="text-sm font-semibold text-foreground">Reversement Mobile Money</p>
              <p className="text-xs text-muted">Le montant net (après commission) est reversé chaque nuit sur ce numéro M-Pesa, Orange Money, Airtel Money ou Afrimoney.</p>
            </div>
          </div>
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
              />
              <Input label="Titulaire du compte (facultatif)" value={payoutHolderName} onChange={(e) => setPayoutHolderName(e.target.value)} />
            </div>
          )}
        </div>
      ) : null}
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

function SalesTable({ film, reloadKey, onChanged }: { film: OrganizerFilm; reloadKey: number; onChanged: (msg: Msg) => void }) {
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

// ── Page ──────────────────────────────────────────────────────────────────────

export default function DashboardCinemaPage() {
  const { user, tenant, access } = useAuth();
  const [films, setFilms] = useState<OrganizerFilm[] | null>(null);
  const [savedPayout, setSavedPayout] = useState<SavedPayout | null>(null);
  const [savedPlace, setSavedPlace] = useState<CinemaPlace | null>(null);
  const [placeKey, setPlaceKey] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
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
      // Le serveur recopie aussi titre, résumé, affiche, durée et publication sur les séances à venir.
      const data = await api.put(`/films/${selected.id}`, filmPayload(draft));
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

      {films !== null ? (
        <CinemaPlaceCard
          key={placeKey}
          place={savedPlace}
          onSaved={(text) => {
            setMessage({ type: 'success', text });
            void load();
          }}
        />
      ) : null}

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
                      <a href={filmPublicHref(selected.slug)} target="_blank" rel="noreferrer" className="inline-flex">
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
                  savedPayout={savedPayout}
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
