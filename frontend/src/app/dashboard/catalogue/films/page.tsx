'use client';

import { Suspense } from 'react';
import FilmsCatalogue from '@/components/marketplace/FilmsCatalogue';

/** Films à l'affiche depuis Explorer, avec les mêmes filtres que la marketplace publique. */
export default function DashboardFilmsPage() {
  return (
    <div className="mx-auto w-full max-w-6xl pb-16">
      <Suspense fallback={<div className="h-72 animate-pulse rounded-2xl bg-surface-muted" />}>
        <FilmsCatalogue dashboard />
      </Suspense>
    </div>
  );
}
