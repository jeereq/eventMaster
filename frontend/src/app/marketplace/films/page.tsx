'use client';

import { Suspense } from 'react';
import PublicPageShell from '@/components/PublicPageShell';
import FilmsCatalogue from '@/components/marketplace/FilmsCatalogue';

/** Tous les films à l'affiche, avec les filtres par jour, genre, public, cinéma, prix et devise. */
export default function PublicFilmsPage() {
  return (
    <PublicPageShell faqHref="/faq">
      <div className="page-container w-full max-w-6xl pt-4 pb-16 sm:pt-8">
        <Suspense fallback={<div className="h-72 animate-pulse rounded-2xl bg-surface-muted" />}>
          <FilmsCatalogue />
        </Suspense>
      </div>
    </PublicPageShell>
  );
}
