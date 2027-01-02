'use client';

import '@/app/public-pages.css';
import React from 'react';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import { cn } from '@/lib/cn';

export default function PublicPageShell({
  children,
  faqHref = '/#faq',
  hideFooter = false,
  hideHeader = false,
  mobileFooterPad = false,
}: {
  children: React.ReactNode;
  faqHref?: string;
  hideFooter?: boolean;
  hideHeader?: boolean;
  mobileFooterPad?: boolean;
}) {
  return (
    <div className={cn(
      'em-public-page flex flex-col min-h-screen bg-background text-foreground font-sans antialiased',
      hideFooter && 'h-dvh overflow-hidden',
    )}>
      {hideHeader ? null : <SiteHeader />}
      <main
        id="main-content"
        className={cn('flex-1 flex flex-col min-w-0', hideFooter && 'min-h-0 overflow-hidden')}
      >
        {children}
      </main>
      {hideFooter ? null : (
        <SiteFooter faqHref={faqHref} className={mobileFooterPad ? 'pb-24 lg:pb-0' : undefined} />
      )}
    </div>
  );
}

export type PublicBandTone = 'default' | 'deep' | 'yellow' | 'pink' | 'blue';

/** Aplats de l'accueil : vert nuit pour le marketplace, jaune / rose / bleu pour les studios. */
const BAND_TONES: Record<PublicBandTone, string> = {
  default: 'em-landing-hero text-foreground',
  deep: 'bg-[#012b24] text-white',
  yellow: 'bg-[#ffe680] text-[#14201e]',
  pink: 'bg-[#f3c0fa] text-[#14201e]',
  blue: 'bg-[#b3d6f6] text-[#14201e]',
};

export function PublicPageHero({
  title,
  description,
  children,
  compact = false,
  tone = 'default',
  aside,
  tabs,
}: {
  title: string;
  description?: string;
  children?: React.ReactNode;
  compact?: boolean;
  tone?: PublicBandTone;
  /** Contenu court à droite du titre (jetons, horaires…). */
  aside?: React.ReactNode;
  /** Languettes posées tout en bas du bandeau : l’onglet actif se soude au contenu. */
  tabs?: React.ReactNode;
}) {
  const deep = tone === 'deep';
  return (
    <section className={cn('relative', BAND_TONES[tone])}>
      <div className={cn(
        'page-container relative z-10 pt-[clamp(22px,3vw,40px)]',
        !tabs && (compact ? 'pb-[clamp(22px,3vw,40px)]' : 'pb-[clamp(28px,4vw,56px)]'),
      )}>
        <div className={cn(aside && 'flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-6')}>
          <div className="min-w-0 space-y-2 md:space-y-3">
            <h1 className="font-display em-band-title">{title.replace(/ ([?!:;»])/g, '\u00a0$1')}</h1>
            {description ? (
              <p className={cn('max-w-2xl text-sm leading-relaxed md:text-base', deep ? 'text-[#c9d9d3]' : tone === 'default' && 'text-muted')}>
                {description}
              </p>
            ) : null}
            {aside ? null : children}
          </div>
          {aside ? <div className="shrink-0">{aside}</div> : null}
        </div>
        {aside && children ? <div className="mt-3 md:mt-5">{children}</div> : null}
        {tabs ? <div className="mt-4 md:mt-6">{tabs}</div> : null}
      </div>
    </section>
  );
}
