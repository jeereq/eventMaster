'use client';

import React, { useRef, useState } from 'react';
import { AlertCircle, ImagePlus, PenLine, Upload, Users, Video, X } from '@/components/icons';
import { ROOM_PLAN_PHOTO_ACCEPT, ROOM_PLAN_VIDEO_ACCEPT, ROOM_PLAN_VIDEO_MAX_SECONDS } from '@/lib/roomPlanAi';
import { Button, Input } from '@/components/ui';
import { STUDIO_FIELD, STUDIO_LABEL, StudioSegmented } from '@/components/StudioAiTabs';
import { cn } from '@/lib/cn';

/**
 * Formulaire « Composer » du Studio IA de l’éditeur de salle, partagé avec le simulateur
 * public et les studios du tableau de bord : même parcours, qu’on soit connecté ou non.
 * L’hôte garde l’appel IA, les jetons et l’application du plan.
 */

export type RoomPlanComposeIntent = 'brief' | 'photo' | 'video';

/** Vidéo de la salle (Studio IA du tableau de bord uniquement). */
export type RoomPlanComposeVideo = {
  file: File | null;
  previewUrl: string;
  /** Durée lue par le navigateur, 0 si inconnue. */
  durationS: number;
  onPick: (file: File | undefined) => void;
  onRemove: () => void;
  /** Images que l’IA lira, tirées de la vidéo sur l’appareil. */
  frames?: Array<{ t: number; dataUrl: string }>;
  framesState?: 'idle' | 'extracting' | 'ready' | 'unavailable';
  /** Avancement de la préparation des images (0 à 1). */
  framesProgress?: number;
  /** Reprendre la salle et son mobilier, ou la salle vide seulement. */
  scope: 'full' | 'architecture';
  onScopeChange: (scope: 'full' | 'architecture') => void;
  /** Taille connue, telle que saisie ; vide : l’IA mesure la salle. */
  size: RoomPlanVideoSizeFields;
  onSizeChange: (size: RoomPlanVideoSizeFields) => void;
  /** Le plan contient déjà une salle : la vidéo peut en montrer une autre, du même bâtiment. */
  join?: boolean;
  onJoinChange?: (join: boolean) => void;
};

export type RoomPlanVideoSizeFields = { width: string; length: string; ceiling: string };

/** Conseils de tournage : ce qui aide l’IA à reconstituer la salle. */
export const ROOM_VIDEO_TIPS = [
  'Partez d’un coin et faites un tour lent de la salle, sans tourner le téléphone en route.',
  'Longez les murs et filmez chaque porte, fenêtre, colonne, la scène et le bar.',
  'Montrez le sol le long de deux murs : les carreaux servent à mesurer la salle.',
  'Dites les dimensions à voix haute si vous les connaissez («\u00a025 mètres sur 14\u00a0»).',
  'Filmez la salle, pas les personnes : évitez les visages, les gros plans et la table devant vous.',
  'Allumez la salle et bougez lentement : une image floue ne sert à rien.',
  '30 à 90 secondes : une vidéo de 10 secondes ne montre pas toute la salle.',
  'Grand bâtiment : une vidéo par salle, en commençant par sa porte. Vous les assemblez ensuite sur le même plan.',
];

function formatSeconds(total: number): string {
  const s = Math.round(total);
  const m = Math.floor(s / 60);
  return m > 0 ? `${m} min ${String(s % 60).padStart(2, '0')} s` : `${s} s`;
}

export const ROOM_SCENARIOS = [
  { label: '💍 Mariage 100 pl.', prompt: 'Mariage princier 100 convives, tables rondes avec chemin d’honneur, piste de danse centrale et estrade d’honneur.' },
  { label: '🥂 Gala VIP 80 pl.', prompt: 'Gala de charité VIP 80 personnes, tables rondes de 8 places, espace cocktail avec mange-debout et estrade.' },
  { label: '🍽️ Bistrot & Lounge', prompt: 'Restaurant bistrot chic avec banquettes confortables le long des murs, tables duo, grand comptoir bar et tabourets.' },
  { label: '🎤 Conférence 120 pl.', prompt: 'Conférence plénière 120 places en rangées amphithéâtre, allée centrale dégagée, pupitre, estrade et écran géant.' },
  { label: '🌿 Plein air & Jardin', prompt: 'Terrasse festive en plein air, parasols, mange-debout, buffet traiteur avec pergola et guirlandes lumineuses.' },
];

const CAPACITY_PRESETS = [50, 80, 100, 150, 200];

function withCapacity(prompt: string, capacity: number): string {
  if (!prompt.trim()) return `Plan de réception pour ${capacity} personnes, disposition harmonieuse.`;
  if (/\b\d+\s*(personnes|convives|places|invités)\b/i.test(prompt)) {
    return prompt.replace(/\b\d+\s*(personnes|convives|places|invités)\b/i, `${capacity} personnes`);
  }
  return `${prompt.trim()}, prévu pour ${capacity} personnes.`;
}

function RadioCards<T extends string>({ legend, name, value, options, disabled, onChange }: {
  legend: string;
  name: string;
  value: T;
  options: ReadonlyArray<{ id: T; label: string; hint: string }>;
  disabled?: boolean;
  onChange: (next: T) => void;
}) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-semibold text-foreground">{legend}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((option) => (
          <label
            key={option.id}
            className={cn(
              'flex items-start gap-2.5 min-h-11 px-3 py-2.5 rounded-[var(--radius-button)] border cursor-pointer transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/50',
              value === option.id ? 'border-primary bg-primary/10' : 'border-border bg-surface hover:border-primary/50',
            )}
          >
            <input
              type="radio"
              name={name}
              className="mt-1 accent-primary"
              checked={value === option.id}
              disabled={disabled}
              onChange={() => onChange(option.id)}
            />
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-foreground">{option.label}</span>
              <span className="block text-xs text-muted">{option.hint}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export default function RoomPlanAiComposeForm({
  idPrefix,
  intent,
  onIntentChange,
  prompt,
  onPromptChange,
  file,
  previewUrl,
  onPickFile,
  onRemovePhoto,
  busy,
  error,
  onDismissError,
  onRetry,
  onRecharge,
  onShowExamples,
  beforeBrief,
  briefTools,
  note,
  video,
  light = false,
}: {
  idPrefix: string;
  intent: RoomPlanComposeIntent;
  onIntentChange: (intent: RoomPlanComposeIntent) => void;
  prompt: string;
  onPromptChange: (next: string) => void;
  file: File | null;
  previewUrl: string;
  /** Reçoit le fichier choisi ou déposé ; l’hôte le valide. */
  onPickFile: (file: File | undefined) => void;
  onRemovePhoto: () => void;
  busy: boolean;
  error?: string;
  onDismissError: () => void;
  onRetry: () => void;
  onRecharge: () => void;
  onShowExamples: () => void;
  /** Champs propres à l’hôte, posés avant la description (ex. type de salle). */
  beforeBrief?: React.ReactNode;
  /** Studios publics : lien posé à droite du titre de la description. */
  briefTools?: React.ReactNode;
  /** Rappel affiché sous le formulaire (ex. salle actuelle, plan remplacé). */
  note?: React.ReactNode;
  /** Ajoute le point de départ « Vidéo » (absent du simulateur public). */
  video?: RoomPlanComposeVideo;
  /** Studios publics : sans aide, sans idées ni compteur ; l’hôte demande déjà le nombre d’invités. */
  light?: boolean;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const briefField = (
    <textarea
      id={`${idPrefix}-brief`}
      rows={intent === 'brief' && !light ? 4 : 2}
      maxLength={1500}
      value={prompt}
      disabled={busy}
      onChange={(event) => onPromptChange(event.target.value)}
      placeholder={intent === 'video'
        ? 'Ex. Grand Théâtre de Kinshasa, 2 000 places, un balcon. Ou : la salle fait 25 m sur 14, scène au fond…'
        : intent === 'photo'
        ? 'Ex. Stade des Martyrs, tribune officielle à gauche. Ou : garder la scène au fond, 10 tables rondes…'
        : 'Ex. Mariage de 120 invités, tables rondes, piste de danse au centre, estrade d’honneur…'}
      className={light
        ? cn(STUDIO_FIELD, 'min-h-24 resize-y py-3')
        : 'w-full rounded-[var(--radius-button)] border border-border bg-surface px-3.5 py-2.5 text-base sm:text-sm text-foreground placeholder:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 resize-y'}
    />
  );

  return (
    <div className={light ? 'space-y-5' : 'space-y-4'}>
      <input
        ref={fileRef}
        type="file"
        accept={ROOM_PLAN_PHOTO_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-label="Ajouter une photo de la salle"
        onChange={(event) => {
          onPickFile(event.target.files?.[0]);
          event.target.value = '';
        }}
      />

      {video ? (
        <input
          ref={videoRef}
          type="file"
          accept={ROOM_PLAN_VIDEO_ACCEPT}
          className="sr-only"
          tabIndex={-1}
          aria-label="Ajouter une vidéo de la salle"
          onChange={(event) => {
            video.onPick(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
      ) : null}

      {light ? (
        <StudioSegmented
          label="Point de départ"
          value={intent}
          options={[
            { id: 'brief', label: 'Décrire la salle' },
            { id: 'photo', label: 'Partir d’une photo' },
          ]}
          onChange={onIntentChange}
          disabled={busy}
        />
      ) : (
      <div
        role="radiogroup"
        aria-label="Point de départ"
        className={cn(
          'grid gap-1 p-1 rounded-[var(--radius-card)] bg-surface-muted border border-border',
          video ? 'grid-cols-3' : 'grid-cols-2',
        )}
      >
        {([
          { id: 'brief', label: 'Décrire l’événement', shortLabel: 'Décrire', hint: 'Quelques mots suffisent', icon: PenLine },
          { id: 'photo', label: 'Partir d’une photo', shortLabel: 'Photo', hint: 'Photo ou plan de la salle', icon: ImagePlus },
          ...(video
            ? [{ id: 'video', label: 'Partir d’une vidéo', shortLabel: 'Vidéo', hint: 'Filmez la salle en marchant', icon: Video }] as const
            : []),
        ] as const).map((option) => {
          const active = intent === option.id;
          const Icon = option.icon;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={busy}
              onClick={() => onIntentChange(option.id)}
              className={cn(
                'min-h-11 px-3 py-2 rounded-[var(--radius-button)] text-left transition flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
                active ? 'bg-surface shadow-[var(--shadow-soft)] text-foreground' : 'text-muted hover:text-foreground',
              )}
            >
              <Icon className={cn('w-4 h-4 shrink-0', active ? 'text-primary-solid' : '')} aria-hidden />
              <span className="min-w-0">
                <span className="block text-sm font-semibold truncate">
                  <span className="sm:hidden">{option.shortLabel}</span>
                  <span className="hidden sm:inline">{option.label}</span>
                </span>
                <span className="hidden sm:block text-xs text-muted truncate">{option.hint}</span>
              </span>
            </button>
          );
        })}
      </div>
      )}

      {intent === 'photo' ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingOver(true);
          }}
          onDragLeave={() => setIsDraggingOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingOver(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) onPickFile(dropped);
          }}
          className={cn(
            'rounded-[var(--radius-card)] transition overflow-hidden',
            light ? 'border-[1.5px]' : 'border-2 border-dashed',
            isDraggingOver ? 'border-primary bg-primary/10' : 'border-border bg-surface',
          )}
        >
          {previewUrl ? (
            <div className="flex flex-col sm:flex-row gap-3 p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previewUrl} alt="Photo à analyser" className="w-full sm:w-40 h-32 object-cover rounded-[var(--radius-button)] border border-border" />
              <div className="min-w-0 flex-1 space-y-2">
                <p className="text-sm font-semibold text-foreground truncate">{file?.name}</p>
                <p className="text-xs text-muted">
                  {file ? `${(file.size / (1024 * 1024)).toFixed(2)} Mo` : ''}
                  {light ? null : ' · l’IA reprend les murs, les tables et le décor visibles.'}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => fileRef.current?.click()}>
                    Changer de photo
                  </Button>
                  <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={onRemovePhoto}>
                    Retirer
                  </Button>
                </div>
              </div>
            </div>
          ) : light ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
              className="flex min-h-[72px] w-full items-center gap-3 px-4 text-left touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40"
            >
              <ImagePlus className="h-6 w-6 shrink-0 text-primary-solid dark:text-primary" aria-hidden />
              <span>
                <span className="block text-[15px] font-semibold text-foreground">Ajouter la photo de la salle</span>
                <span className="block text-[13px] text-muted">JPEG, PNG ou WebP, 8 Mo max</span>
              </span>
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
              className="w-full flex flex-col items-center justify-center gap-2 px-4 py-8 text-center hover:bg-surface-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              <span className="w-11 h-11 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                <Upload className="w-5 h-5" aria-hidden />
              </span>
              <span className="text-sm font-semibold text-foreground">Glissez une photo ici ou choisissez un fichier</span>
              <span className="text-xs text-muted">JPEG, PNG ou WebP jusqu’à 8 Mo · photo de la salle ou plan dessiné</span>
            </button>
          )}
        </div>
      ) : null}

      {intent === 'video' && video ? (
        <div className="space-y-3">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingOver(true);
            }}
            onDragLeave={() => setIsDraggingOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingOver(false);
              const dropped = e.dataTransfer.files?.[0];
              if (dropped) video.onPick(dropped);
            }}
            className={cn(
              'rounded-[var(--radius-card)] border-2 border-dashed transition overflow-hidden',
              isDraggingOver ? 'border-primary bg-primary/10' : 'border-border bg-surface',
            )}
          >
            {video.file && video.previewUrl ? (
              <div className="flex flex-col sm:flex-row gap-3 p-3">
                <video
                  src={video.previewUrl}
                  controls
                  muted
                  playsInline
                  preload="metadata"
                  aria-label="Vidéo à analyser"
                  className="w-full sm:w-48 h-32 object-cover rounded-[var(--radius-button)] border border-border bg-black"
                />
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="text-sm font-semibold text-foreground truncate">{video.file.name}</p>
                  <p className="text-xs text-muted">
                    {(video.file.size / (1024 * 1024)).toFixed(1)} Mo
                    {video.durationS > 0 ? ` · ${formatSeconds(video.durationS)}` : ''}
                    {' · '}l’IA assemble toutes les vues en un seul plan.
                  </p>
                  {video.durationS > ROOM_PLAN_VIDEO_MAX_SECONDS ? (
                    <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                      Seules les {ROOM_PLAN_VIDEO_MAX_SECONDS} premières secondes seront lues.
                    </p>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => videoRef.current?.click()}>
                      Changer de vidéo
                    </Button>
                    <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={video.onRemove}>
                      Retirer
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => videoRef.current?.click()}
                className="w-full flex flex-col items-center justify-center gap-2 px-4 py-8 text-center hover:bg-surface-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              >
                <span className="w-11 h-11 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                  <Video className="w-5 h-5" aria-hidden />
                </span>
                <span className="text-sm font-semibold text-foreground">Filmez la salle ou choisissez une vidéo</span>
                <span className="text-xs text-muted">MP4, MOV ou WebM jusqu’à 80 Mo · 30 à 90 secondes</span>
              </button>
            )}
          </div>

          {video.file && video.framesState === 'extracting' ? (
            <p className="text-xs text-muted" role="status" aria-live="polite">
              Préparation des images de la salle… {Math.round((video.framesProgress ?? 0) * 100)} %
            </p>
          ) : null}
          {video.file && video.framesState === 'ready' && video.frames?.length ? (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-foreground">
                Les {video.frames.length} images que l’IA va lire
                <span className="font-normal text-muted"> · les plus nettes de la vidéo</span>
              </p>
              <ul className="flex gap-1.5 overflow-x-auto pb-1" aria-label="Images tirées de la vidéo">
                {video.frames.map((frame) => (
                  <li key={frame.t} className="shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={frame.dataUrl}
                      alt={`Image à ${frame.t.toFixed(1)} s`}
                      className="h-16 w-auto max-w-24 object-cover rounded-md border border-border bg-black"
                    />
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {video.file && video.framesState === 'unavailable' ? (
            <p className="text-xs text-muted">
              Cet appareil ne peut pas afficher les images de la vidéo : elle sera envoyée entière et le serveur
              en tirera les images. Si l’envoi échoue, filmez en MP4.
            </p>
          ) : null}

          {video.onJoinChange ? (
            <RadioCards
              legend="Cette vidéo montre"
              name={`${idPrefix}-video-join`}
              value={video.join ? 'join' : 'new'}
              disabled={busy}
              onChange={(next) => video.onJoinChange?.(next === 'join')}
              options={[
                { id: 'new', label: 'Une nouvelle salle', hint: 'Elle remplace le plan en cours' },
                { id: 'join', label: 'Une autre salle du bâtiment', hint: 'Elle s’ajoute au plan : à côté ou à l’étage' },
              ]}
            />
          ) : null}
          <RadioCards
            legend="Que reprendre de la vidéo ?"
            name={`${idPrefix}-video-scope`}
            value={video.scope}
            disabled={busy}
            onChange={video.onScopeChange}
            options={[
              { id: 'full', label: 'Salle et mobilier', hint: 'Murs, ouvertures et tous les objets visibles' },
              { id: 'architecture', label: 'Salle vide', hint: 'Murs, portes, fenêtres, colonnes et luminaires' },
            ]}
          />

          <fieldset className="space-y-1.5">
            <legend className="text-sm font-semibold text-foreground">
              Taille de la salle <span className="font-normal text-muted">(si vous la connaissez)</span>
            </legend>
            <div className="grid grid-cols-3 gap-2">
              {([
                { key: 'width', label: 'Largeur (m)', placeholder: 'ex. 12' },
                { key: 'length', label: 'Longueur (m)', placeholder: 'ex. 20' },
                { key: 'ceiling', label: 'Plafond (m)', placeholder: 'ex. 3' },
              ] as const).map((field) => (
                <Input
                  key={field.key}
                  label={field.label}
                  inputMode="decimal"
                  placeholder={field.placeholder}
                  value={video.size[field.key]}
                  disabled={busy}
                  onChange={(event) => video.onSizeChange({ ...video.size, [field.key]: event.target.value })}
                />
              ))}
            </div>
            <p className="text-xs text-muted">
              Laissez vide : l’IA mesure la salle avec les carreaux, les portes et les meubles visibles.
            </p>
          </fieldset>

          <div className="rounded-[var(--radius-card)] border border-border bg-surface-muted/50 p-3">
            <p className="text-xs font-semibold text-foreground mb-1.5">Pour un bon résultat</p>
            <ol className="space-y-1 text-xs text-muted list-decimal pl-4 leading-relaxed">
              {ROOM_VIDEO_TIPS.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ol>
          </div>
        </div>
      ) : null}

      {beforeBrief}

      {light ? (
        <div>
          <div className="flex items-center justify-between gap-3">
            <label htmlFor={`${idPrefix}-brief`} className={STUDIO_LABEL}>
              {intent === 'brief' ? 'Décrivez la fête en une phrase' : 'Précisions (facultatif)'}
            </label>
            {briefTools ? <span className="-mb-2 -mt-4 flex items-center">{briefTools}</span> : null}
          </div>
          {briefField}
        </div>
      ) : (
        <label className="block space-y-1.5" htmlFor={`${idPrefix}-brief`}>
          <span className="flex items-center justify-between gap-2">
            <span className="font-display text-lg font-semibold text-foreground">
              {intent === 'brief' ? 'Votre événement' : 'Précisions (facultatif)'}
            </span>
            <span className="text-xs text-muted tabular-nums">{prompt.length}/1500</span>
          </span>
          {briefField}
        </label>
      )}

      {intent === 'brief' && !light ? (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs text-muted font-semibold flex items-center gap-1 mr-0.5">
              <Users className="w-3.5 h-3.5 text-primary" aria-hidden />
              Invités
            </span>
            {CAPACITY_PRESETS.map((cap) => (
              <button
                key={cap}
                type="button"
                disabled={busy}
                onClick={() => onPromptChange(withCapacity(prompt, cap))}
                className="min-h-9 px-2.5 text-xs font-semibold rounded-full border border-border hover:border-primary/50 hover:bg-primary/10 text-foreground transition bg-surface"
              >
                {cap}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs text-muted font-semibold mr-0.5">Idées</span>
            {ROOM_SCENARIOS.map((sc) => (
              <button
                key={sc.label}
                type="button"
                disabled={busy}
                onClick={() => onPromptChange(sc.prompt)}
                aria-pressed={prompt === sc.prompt}
                className={cn(
                  'min-h-9 px-2.5 text-xs font-semibold rounded-full border transition',
                  prompt === sc.prompt
                    ? 'border-primary/50 bg-primary/10 text-primary'
                    : 'border-border bg-surface hover:border-primary/50 hover:bg-primary/5 text-foreground',
                )}
              >
                {sc.label}
              </button>
            ))}
            <button
              type="button"
              className="min-h-9 px-1 text-xs font-semibold text-primary hover:underline"
              onClick={onShowExamples}
            >
              Plus d’exemples
            </button>
          </div>
        </div>
      ) : null}

      {note ? <p className="text-xs text-muted leading-relaxed">{note}</p> : null}

      {error ? (
        <div
          role="alert"
          aria-live="assertive"
          className="p-4 rounded-xl border border-rose-500/50 bg-rose-50 dark:bg-rose-950/40 text-rose-950 dark:text-rose-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm ring-1 ring-rose-500/20 animate-in fade-in"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="p-1 rounded-full bg-rose-500/20 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-rose-700 dark:text-rose-300">
                Composition interrompue
              </p>
              <p className="text-xs text-rose-800 dark:text-rose-200 mt-0.5 leading-relaxed break-words">{error}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
            {error.toLowerCase().includes('jeton') ? (
              <Button size="sm" type="button" onClick={onRecharge}>
                Recharger
              </Button>
            ) : (
              <Button size="sm" type="button" disabled={busy} onClick={onRetry}>
                Réessayer
              </Button>
            )}
            <button
              type="button"
              onClick={onDismissError}
              className="p-1 text-muted hover:text-foreground rounded"
              aria-label="Fermer l'erreur"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
