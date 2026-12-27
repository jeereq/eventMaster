'use client';

import React from 'react';
import { cn } from '@/lib/cn';
import type { InvitationCeremonyId, InvitationStructuredBrief } from '@/config/invitationStructuredBrief';

type Tone = { background: string; ink: string; accent: string };

const TONES: Record<string, Tone> = {
  'Or ivoire': { background: 'linear-gradient(180deg,#fbf5e6,#f1e2bf)', ink: '#3b2f16', accent: '#8a6414' },
  'Wax royal': { background: 'linear-gradient(180deg,#5a1a3c,#8c2f1d)', ink: '#fff4e2', accent: '#ffc861' },
  Kuba: { background: 'linear-gradient(180deg,#4a2c17,#6d431f)', ink: '#fbeeda', accent: '#eebd76' },
  Floral: { background: 'linear-gradient(180deg,#fdf1f1,#f6dcdf)', ink: '#4a2430', accent: '#a13a57' },
  Sobre: { background: 'linear-gradient(180deg,#fafaf8,#ececea)', ink: '#23262a', accent: '#50565e' },
  Crépuscule: { background: 'linear-gradient(180deg,#2b2350,#8a3f55)', ink: '#fff3ea', accent: '#ffc79a' },
  Champagne: { background: 'linear-gradient(180deg,#fbf3e8,#ecd9bf)', ink: '#43331f', accent: '#85602d' },
  Forêt: { background: 'linear-gradient(180deg,#12382a,#1f5a42)', ink: '#f1f8f2', accent: '#f0cb7c' },
};

const CEREMONY_TONE: Record<InvitationCeremonyId, string> = {
  mariage: 'Or ivoire',
  dot: 'Wax royal',
  anniversaire: 'Floral',
  gala: 'Crépuscule',
  bapteme: 'Sobre',
  autre: 'Champagne',
};

/** Carte 9:16 avec les textes déjà saisis : on vérifie noms et date avant de dépenser des jetons. */
export default function InvitationDraftPreview({
  brief,
  photoUrl,
}: {
  brief: InvitationStructuredBrief;
  /** Carte à transformer ou modèle choisi, montré derrière les textes. */
  photoUrl?: string;
}) {
  const mood = brief.mood.find((item) => TONES[item]);
  const tone: Tone = photoUrl
    ? { background: '#101513', ink: '#ffffff', accent: '#ffd88a' }
    : TONES[mood ?? (brief.ceremony ? CEREMONY_TONE[brief.ceremony] : 'Or ivoire')];
  const honorees = brief.honorees.trim();
  const title = brief.title.trim();
  const date = brief.date.trim();
  const description = brief.description.trim();
  const placeholder = 'opacity-65';

  return (
    <div className="flex w-full flex-col items-center gap-4">
      <div
        className="relative flex aspect-[9/16] w-full max-w-[17rem] flex-col items-center justify-center gap-4 overflow-hidden rounded-2xl p-6 text-center shadow-[var(--shadow-soft)]"
        style={{ background: tone.background, color: tone.ink }}
        role="group"
        aria-label="Aperçu de vos textes sur la carte"
      >
        {photoUrl ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photoUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
            <span className="absolute inset-0 bg-black/60" aria-hidden />
          </>
        ) : null}
        <span className="pointer-events-none absolute inset-3 rounded-xl border opacity-50" style={{ borderColor: tone.accent }} aria-hidden />
        <p className={cn('relative line-clamp-3 max-w-full break-words text-sm font-semibold', !title && placeholder)} style={{ color: tone.accent }}>
          {title || 'Titre de la fête'}
        </p>
        <p className={cn('relative line-clamp-4 max-w-full break-words font-display text-2xl font-semibold leading-tight', !honorees && placeholder)}>
          {honorees || 'Vos noms'}
        </p>
        <span className="relative h-px w-12" style={{ background: tone.accent }} aria-hidden />
        <p className={cn('relative line-clamp-2 max-w-full break-words text-sm font-medium', !date && placeholder)}>
          {date || 'Date et heure'}
        </p>
        <p className={cn('relative line-clamp-5 max-w-full whitespace-pre-line break-words text-sm', !description && placeholder)}>
          {description || 'Lieu, tenue, petit mot'}
        </p>
      </div>
      <p className="max-w-[18rem] text-center text-sm text-muted">
        Vos textes s’affichent ici pendant la saisie. L’IA peindra le décor et la mise en page.
      </p>
    </div>
  );
}
