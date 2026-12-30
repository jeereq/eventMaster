'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Minimize2, SlidersHorizontal } from '@/components/icons';
import PublicPageShell, { PublicPageHero } from '@/components/PublicPageShell';
import PublicCtaBand from '@/components/PublicCtaBand';
import MarketplacePublicNav, { type MarketplaceNavId } from '@/components/MarketplacePublicNav';
import MarketplaceLocationsMap, { type MarketplaceMapMarker } from '@/components/MarketplaceLocationsMap';
import CatalogueResults, { CatalogueResultsSkeleton } from '@/components/CatalogueResults';
import CatalogueMobileExplore from '@/components/CatalogueMobileExplore';
import PublicEmptyState from '@/components/PublicEmptyState';
import { Button, Pagination, usePaginateItems } from '@/components/ui';
import useIsMobile from '@/hooks/useIsMobile';
import {
  isCatalogueMapView,
  type CatalogueItem,
  type CatalogueViewMode,
} from '@/lib/marketplace';
import { cn } from '@/lib/cn';
import type { CatalogueGridCols } from '@/components/CatalogueViewToggle';

export function CatalogueFocusStage({
  markers,
  header,
  filters,
  error,
  loading,
  searchCenter,
  radiusKm,
  city,
  searchOriginLabel,
  listingSearch = false,
  navigateOnClick = false,
  className,
}: {
  markers: MarketplaceMapMarker[];
  header?: React.ReactNode;
  filters?: React.ReactNode;
  error?: string;
  loading?: boolean;
  searchCenter?: { lat: number; lng: number } | null;
  radiusKm?: number;
  city?: string | null;
  searchOriginLabel?: string;
  listingSearch?: boolean;
  navigateOnClick?: boolean;
  className?: string;
}) {
  const [filtersVisible, setFiltersVisible] = useState(true);

  return (
    <div className={cn('relative isolate flex-1 min-h-0', className)}>
      <div className="absolute inset-0 z-0">
        <MarketplaceLocationsMap
          className="h-full"
          markers={markers}
          listingSearch={listingSearch}
          navigateOnClick={navigateOnClick}
          height="100%"
          variant="focus"
          searchCenter={searchCenter}
          radiusKm={searchCenter ? radiusKm : 0}
          city={city}
          searchOriginLabel={searchOriginLabel}
        />
      </div>
      <div className="absolute inset-x-0 top-0 z-30 p-2 sm:p-4 space-y-2 bg-gradient-to-b from-background/85 via-background/40 to-transparent pointer-events-none">
        <div className="pointer-events-auto flex items-start gap-2">
          {header ? <div className="min-w-0 flex-1">{header}</div> : null}
          {filters ? (
            <button
              type="button"
              onClick={() => setFiltersVisible((open) => !open)}
              aria-pressed={filtersVisible}
              aria-controls="catalogue-focus-filters"
              aria-label={filtersVisible ? 'Masquer les filtres' : 'Afficher les filtres'}
              title={filtersVisible ? 'Masquer les filtres' : 'Afficher les filtres'}
              className="min-h-11 min-w-11 shrink-0 inline-flex items-center justify-center gap-1.5 px-3 rounded-[var(--radius-button)] bg-surface/95 border border-white/25 dark:border-white/10 shadow-lg text-xs font-semibold text-foreground hover:bg-surface transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">{filtersVisible ? 'Masquer' : 'Filtres'}</span>
            </button>
          ) : null}
        </div>
        {filters && filtersVisible ? (
          <div id="catalogue-focus-filters" className="pointer-events-auto w-full max-w-3xl em-focus-filters">
            {filters}
          </div>
        ) : null}
        {error ? (
          <p className="pointer-events-auto text-sm text-danger bg-surface/95 rounded-lg px-3 py-2 shadow-lg" role="alert">
            {error}
          </p>
        ) : null}
        {loading ? (
          <p className="pointer-events-none text-xs font-medium text-muted bg-surface/95 rounded-full px-3 py-1.5 w-fit shadow-lg" role="status">
            Mise à jour de la carte…
          </p>
        ) : null}
      </div>
    </div>
  );
}

const emptySubscribe = () => () => {};

/** Plein écran dans le dashboard : sidebar, header mobile et bottom bar restent visibles. */
export function CatalogueImmersiveStage({ children }: { children: React.ReactNode }) {
  const isClient = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  useEffect(() => {
    const main = document.getElementById('main-content');
    if (!main) return;
    const previous = main.style.overflow;
    main.style.overflow = 'hidden';
    return () => {
      main.style.overflow = previous;
    };
  }, []);

  if (!isClient) return null;
  const target = document.getElementById('em-dashboard-stage') || document.body;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Carte marketplace"
      className={cn(
        'fixed z-[25] bg-background overflow-hidden flex flex-col',
        'top-12 inset-x-0 bottom-[calc(3.85rem+env(safe-area-inset-bottom,0px))]',
        'md:inset-y-0 md:left-[var(--em-sidebar-width,16rem)] md:right-0 md:bottom-0',
      )}
    >
      <div className="relative flex-1 min-h-0 h-full">
        {children}
      </div>
    </div>,
    target,
  );
}

export default function CatalogueSearchLayout({
  activeNav,
  heroTitle,
  cta,
  renderFilters,
  items,
  markers,
  loading,
  error,
  emptyTitle,
  onClearSearch,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  itemLabel,
  mode,
  onViewChange,
  searchCenter,
  radiusKm,
  city,
  searchOriginLabel,
  showKindLegend = false,
  gridCols = 4,
  heroTone = 'deep',
  heroAside,
  aboveResults,
  belowResults,
  renderGrid,
}: {
  /** Rubrique du marketplace à surligner. Absente : la page n’en fait pas partie, pas de barre d’onglets. */
  activeNav?: MarketplaceNavId;
  heroTitle: string;
  cta: {
    title: string;
    primaryHref: string;
    primaryLabel: string;
  };
  renderFilters: (variant: 'site' | 'float') => React.ReactNode;
  items: CatalogueItem[];
  markers: MarketplaceMapMarker[];
  loading: boolean;
  error?: string;
  emptyTitle: string;
  /** Recherche ou filtre en cours : la liste vide propose de les effacer. */
  onClearSearch?: () => void;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  itemLabel: string;
  mode: CatalogueViewMode;
  onViewChange: (mode: CatalogueViewMode) => void;
  searchCenter?: { lat: number; lng: number } | null;
  radiusKm?: number;
  city?: string | null;
  searchOriginLabel?: string;
  showKindLegend?: boolean;
  gridCols?: CatalogueGridCols;
  heroTone?: 'default' | 'deep';
  heroAside?: React.ReactNode;
  /** Raccourcis posés entre les filtres et les résultats (ex. « Ce week-end »). */
  aboveResults?: React.ReactNode;
  /** Contenu posé sous les résultats, avant l'appel à rejoindre la plateforme. */
  belowResults?: React.ReactNode;
  /** Rendu propre de la vue grille (la page de la liste garde liste, carte et pagination). */
  renderGrid?: (items: CatalogueItem[]) => React.ReactNode;
}) {
  const isMobile = useIsMobile();
  const visibleItems = usePaginateItems(items, page, pageSize);
  const mapMode = isCatalogueMapView(mode);
  const lastBrowseRef = useRef<Exclude<CatalogueViewMode, 'map' | 'focus'>>('grid');

  useEffect(() => {
    if (mode === 'grid' || mode === 'list') lastBrowseRef.current = mode;
  }, [mode]);

  const exitMap = () => onViewChange(lastBrowseRef.current);
  const clearButton = onClearSearch ? (
    <Button type="button" variant="secondary" className="min-h-11" onClick={onClearSearch}>
      Effacer les filtres
    </Button>
  ) : undefined;

  if (isMobile && mapMode) {
    return (
      <PublicPageShell faqHref="/faq" hideFooter hideHeader>
        <div className="flex-1 min-h-0">
        <CatalogueMobileExplore
          items={items}
          markers={markers}
          loading={loading}
          error={error}
          emptyTitle={emptyTitle}
          emptyAction={clearButton}
          searchCenter={searchCenter}
          radiusKm={radiusKm}
          city={city}
          searchOriginLabel={searchOriginLabel}
          onExit={exitMap}
          nav={activeNav ? (
            <MarketplacePublicNav
              variant="rail"
              active={activeNav}
              className="bg-surface/90 border-white/25 dark:border-white/10 shadow-lg"
            />
          ) : undefined}
          filters={renderFilters('float')}
        />
        </div>
      </PublicPageShell>
    );
  }

  if (mode === 'focus') {
    return (
      <PublicPageShell faqHref="/faq" hideFooter>
        <CatalogueFocusStage
          markers={markers}
          loading={loading}
          error={error}
          searchCenter={searchCenter}
          radiusKm={radiusKm}
          city={city}
          searchOriginLabel={searchOriginLabel}
          header={
            <div className="flex items-start justify-end gap-2">
              {activeNav ? (
                <MarketplacePublicNav
                  variant="rail"
                  active={activeNav}
                  className="flex-1 min-w-0 bg-surface/95 border-white/25 dark:border-white/10 shadow-lg"
                />
              ) : null}
              <button
                type="button"
                onClick={exitMap}
                aria-label="Quitter la carte"
                title="Quitter la carte"
                className="min-h-11 min-w-11 shrink-0 inline-flex items-center justify-center gap-1.5 px-3 rounded-[var(--radius-button)] bg-surface/95 border border-white/25 dark:border-white/10 shadow-lg text-xs font-semibold text-foreground hover:bg-surface transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Quitter</span>
              </button>
            </div>
          }
          filters={renderFilters('float')}
        />
      </PublicPageShell>
    );
  }

  return (
    <PublicPageShell faqHref="/faq">
      <PublicPageHero
        compact
        title={heroTitle}
        tone={heroTone}
        aside={heroAside}
        tabs={activeNav ? <MarketplacePublicNav variant="tabs" active={activeNav} /> : undefined}
      />

      <div className="page-container py-3 md:py-8 flex-1 space-y-3 md:space-y-6">
        <div className="sticky top-[var(--em-site-header)] z-20 py-2 bg-background">
          {renderFilters('site')}
        </div>
        {aboveResults}
        {error ? <p className="text-sm text-danger" role="alert">{error}</p> : null}

        {mapMode ? (
          <div className="relative isolate space-y-3">
            {showKindLegend && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-[3px] bg-primary" />
                  Salles
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[color:var(--festive-accent)]" />
                  Prestataires
                  <span className="hidden sm:inline text-xs">(services)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rotate-45 rounded-[1px] bg-cyan-700" />
                  Matériel & Équipements
                  <span className="hidden sm:inline text-xs">(mobilier, sono, véhicules)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600" />
                  Événements
                </span>
                <span className="w-full sm:w-auto text-xs leading-relaxed">
                  Cercle orange = prestataire (DJ, photo, traiteur). Losange cyan = matériel & équipements (habits, véhicule, sono, mobilier).
                </span>
              </div>
            )}
            {loading && markers.length === 0 ? (
          <CatalogueResultsSkeleton mode={mode} count={pageSize} gridCols={gridCols} />
            ) : (
              <MarketplaceLocationsMap
                markers={markers}
                listingSearch
                navigateOnClick={false}
                height={480}
                searchCenter={searchCenter}
                radiusKm={searchCenter ? radiusKm : 0}
                city={city}
                searchOriginLabel={searchOriginLabel}
              />
            )}
          </div>
        ) : loading ? (
          <CatalogueResultsSkeleton mode={mode} count={pageSize} gridCols={gridCols} />
        ) : error && items.length === 0 ? null : (
          <>
            {visibleItems.length === 0 ? (
              <PublicEmptyState title={emptyTitle} action={clearButton} />
            ) : renderGrid && mode !== 'list' ? (
              renderGrid(visibleItems)
            ) : (
              <CatalogueResults
                items={visibleItems}
                mode={mode === 'list' ? 'list' : 'grid'}
                gridCols={gridCols}
                emptyTitle={emptyTitle}
              />
            )}
            <Pagination
              page={page}
              pageSize={pageSize}
              total={items.length}
              onPageChange={onPageChange}
              onPageSizeChange={onPageSizeChange}
              itemLabel={itemLabel}
              loading={loading}
            />
          </>
        )}
        {belowResults}
      </div>

      <PublicCtaBand
        title={cta.title}
        primaryHref={cta.primaryHref}
        primaryLabel={cta.primaryLabel}
      />
    </PublicPageShell>
  );
}
