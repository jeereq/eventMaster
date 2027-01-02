'use client';

import React from 'react';
import CatalogueSearchLayout from '@/components/CatalogueSearchLayout';
import type { PublicFilmCard } from '@/lib/cinema';
import { FilmDayChips, FilmGroupedGrid, useFilmsCatalogue } from '@/components/marketplace/FilmsCatalogue';

/** Films à l'affiche : même page que les autres catalogues (en-tête, barre de filtres, grille, liste, carte). */
function PublicFilmsPageInner({ initial }: { initial: PublicFilmCard[] | null }) {
  const c = useFilmsCatalogue({ initial });
  return (
    <CatalogueSearchLayout
      activeNav="films"
      heroTitle="Au cinéma"
      heroAside={(
        <span className="text-sm text-[#c9d9d3]">Horaires à l’heure de Kinshasa</span>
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
      emptyTitle={c.hasCriteria ? 'Aucun film pour cette recherche' : 'Aucun film à l’affiche'}
      onClearSearch={c.hasCriteria ? c.clearSearch : undefined}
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
        primaryHref: '/register?kind=ORGANIZER&intent=pro',
        primaryLabel: 'Créer un compte organisateur',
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
