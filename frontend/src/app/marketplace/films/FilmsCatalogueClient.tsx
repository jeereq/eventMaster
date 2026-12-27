'use client';

import React from 'react';
import CatalogueSearchLayout from '@/components/CatalogueSearchLayout';
import { Clapperboard } from '@/components/icons';
import type { PublicFilmCard } from '@/lib/cinema';
import { FilmDayChips, FilmGroupedGrid, useFilmsCatalogue } from '@/components/marketplace/FilmsCatalogue';

/** Films à l'affiche : même page que les autres catalogues (en-tête, barre de filtres, grille, liste, carte). */
function PublicFilmsPageInner({ initial }: { initial: PublicFilmCard[] | null }) {
  const c = useFilmsCatalogue({ initial });
  return (
    <CatalogueSearchLayout
      activeNav="films"
      heroTitle="Au cinéma"
      heroDescription="Films à l’affiche et leurs séances à Kinshasa. Choisissez votre place, payez en Mobile Money et présentez votre billet QR à l’entrée."
      heroAside={(
        <span className="inline-flex items-center gap-2 rounded-full bg-[#0b5e48] px-3.5 py-2 text-sm text-white">
          <Clapperboard className="w-4 h-4 text-[#6ee6b6]" aria-hidden />
          Horaires à l’heure de Kinshasa
        </span>
      )}
      aboveResults={c.mode === 'grid' || c.mode === 'list' ? (
        <FilmDayChips
          value={c.applied.day}
          onChange={(day) => c.applyFilters({ ...c.applied, day })}
          facets={c.facets}
          now={c.now}
        />
      ) : null}
      renderGrid={(visible) => (
        <FilmGroupedGrid
          items={visible}
          rowsBySlug={c.rowsBySlug}
          withDay={Boolean(c.applied.day)}
          now={c.now}
          grouped={c.applied.sort === 'next' && !c.applied.proximity}
        />
      )}
      mode={c.mode}
      onViewChange={c.setView}
      gridCols={c.gridCols}
      items={c.items}
      markers={c.markers}
      loading={c.loading}
      error={c.error}
      emptyTitle="Aucun film"
      emptyDescription={c.films.length ? 'Essayez un autre jour ou retirez un filtre.' : 'Aucun film à l’affiche pour le moment.'}
      page={c.page}
      pageSize={c.pageSize}
      onPageChange={c.setPage}
      onPageSizeChange={c.setPageSize}
      itemLabel="films"
      searchCenter={c.searchCenter}
      radiusKm={c.searchCenter ? c.applied.radiusKm : 0}
      city={c.applied.city}
      searchOriginLabel={c.applied.proximity === 'around' ? 'Vous êtes ici' : 'Lieu de recherche'}
      cta={{
        title: 'Vous gérez un cinéma ?',
        description: 'Publiez vos films et vendez les places en ligne.',
        primaryHref: '/register?kind=ORGANIZER&intent=pro',
        primaryLabel: 'Créer un compte organisateur',
        secondaryHref: '/contact',
        secondaryLabel: 'Nous contacter',
      }}
      renderFilters={c.renderFilters}
    />
  );
}

export default function PublicFilmsPage({ initial = null }: { initial?: PublicFilmCard[] | null } = {}) {
  // Rendu complet côté serveur (la page lit déjà les paramètres d'URL) : pas de frontière Suspense
  // ici, sinon le HTML commence par l'écran d'attente et la liste arrive dans un bloc masqué.
  return <PublicFilmsPageInner initial={initial} />;
}
