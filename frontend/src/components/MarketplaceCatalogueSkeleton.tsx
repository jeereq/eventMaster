'use client';

import PublicPageShell, { PublicPageHero } from '@/components/PublicPageShell';
import MarketplacePublicNav, { type MarketplaceNavId } from '@/components/MarketplacePublicNav';
import { CatalogueResultsSkeleton } from '@/components/CatalogueResults';
import { Skeleton } from '@/components/ui/Skeleton';

/** Première peinture des onglets marketplace, identique d’un onglet à l’autre. */
export default function MarketplaceCatalogueSkeleton({
  active,
  title,
  label = 'Chargement du marketplace',
}: {
  active?: MarketplaceNavId;
  title: string;
  label?: string;
}) {
  return (
    <PublicPageShell faqHref="/faq">
      <PublicPageHero
        compact
        tone="deep"
        title={title}
        tabs={active ? <MarketplacePublicNav variant="tabs" active={active} /> : undefined}
      />
      <div className="page-container py-3 md:py-8 flex-1 space-y-3 md:space-y-6">
        <div
          className="sticky top-[var(--em-site-header)] z-20 py-2 bg-background"
          aria-hidden
        >
          <div className="flex items-center gap-2">
            <Skeleton className="h-11 min-w-0 flex-1 rounded-[8px] md:max-w-sm" />
            <Skeleton className="h-11 w-24 rounded-[var(--radius-button)] md:ml-auto" />
            <Skeleton className="hidden h-[52px] w-[184px] rounded-[8px] md:block" />
          </div>
        </div>
        <CatalogueResultsSkeleton count={8} label={label} />
      </div>
    </PublicPageShell>
  );
}
