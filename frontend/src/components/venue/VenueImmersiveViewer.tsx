'use client';

import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { Box, Images, Loader2, Maximize2, Minimize2, PanelLeftClose, PanelLeftOpen, Send, Users } from '@/components/icons';
import ShareButton from '@/components/ShareButton';
import { cn } from '@/lib/cn';
import { sizedMediaUrl, type PublicVenue } from '@/lib/marketplace';
import type { RoomLayoutBlueprint } from '@/lib/roomLayoutUtils';
import { MAIN_LAYOUT_ID, hasLayoutChoice, normalizeLayouts, resolveInitialLayoutId } from '@/lib/venueLayouts';
import { SCENE_BAR_SURFACE, sceneCellClass } from '@/components/room/SceneCommandBar';
import VenueGalleryDialog from './VenueGalleryDialog';
import VenueViewerPanel from './VenueViewerPanel';
import { useElementFullscreen } from './useElementFullscreen';
import { useOverlayLayer } from '@/components/ui/Modal';
import { useVenueLayoutBlueprint } from './useVenueLayoutBlueprint';
import GuestDressCodePicker from '@/components/room/GuestDressCodePicker';
import {
  DEFAULT_GUEST_SIMULATION,
  GUEST_FILL_CHOICES,
  type GuestDressCodeSetting,
  type GuestSimulationSettings,
} from '@/lib/roomGuestSimulation';

const RoomLayoutPreview = dynamic(() => import('@/components/RoomLayoutPreview'), {
  ssr: false,
  loading: () => (
    <div className="absolute inset-0 flex items-end justify-center pb-3 pointer-events-none">
      <span className="rounded-full bg-foreground/80 px-2.5 py-1 text-xs font-semibold text-background">Chargement 3D…</span>
    </div>
  ),
});

const DESKTOP_MEDIA_QUERY = '(min-width: 1024px)';
const POSTER_WIDTH = 1280;

/** Actions de la fiche : icône au-dessus du nom sur téléphone, à côté dès la tablette. Même barre que les commandes 3D. */
const actionClass = cn(sceneCellClass(true), 'min-w-0 flex-auto px-0.5 sm:h-[44px] sm:min-w-[44px] sm:flex-none sm:flex-row sm:gap-1.5 sm:px-3');
const actionOnClass = 'bg-primary-solid text-primary-foreground hover:bg-primary-solid hover:text-primary-foreground';

interface Props {
  venue: PublicVenue;
  /** Lien d'un autre espace du même propriétaire. */
  spaceHref?: (slug: string) => string;
  spaceLinkTarget?: '_self' | '_blank';
  /** Action « Contacter » dans la page (défilement vers le formulaire de devis). */
  onContact?: () => void;
  /** Lien « Contacter » quand la visionneuse est intégrée ailleurs (ouvre la fiche EventMaster). */
  contactHref?: string;
  shareUrl?: string;
  className?: string;
}

export default function VenueImmersiveViewer({
  venue,
  spaceHref = (slug) => `/marketplace/salles/${encodeURIComponent(slug)}`,
  spaceLinkTarget = '_self',
  onContact,
  contactHref,
  shareUrl,
  className,
}: Props) {
  const layouts = useMemo(() => normalizeLayouts(venue.layouts), [venue.layouts]);
  const mainBlueprint = (venue.layoutPreview as RoomLayoutBlueprint | null | undefined) ?? null;
  const spaces = venue.relatedVenues ?? [];
  const hasPanel = hasLayoutChoice(layouts) || spaces.length > 0;

  const [started, setStarted] = useState(false);
  const [activeLayoutId, setActiveLayoutId] = useState(() => resolveInitialLayoutId(layouts, MAIN_LAYOUT_ID));
  const [panelOpen, setPanelOpen] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const { ref, isFullscreen, cssFullscreen, toggle, exit } = useElementFullscreen<HTMLElement>();
  /** Plein écran « CSS » (iPhone) : au-dessus du header du site, sans déplacer le canvas WebGL. */
  const cssFullscreenZ = useOverlayLayer(cssFullscreen);
  /** « Salle remplie » : invités simulés, si l'abonnement de la salle l'inclut. */
  const crowdAllowed = venue.guestAvatars === true;
  const [crowd, setCrowd] = useState<GuestSimulationSettings | null>(null);
  const [dressCode, setDressCode] = useState<GuestDressCodeSetting | null>(null);

  const { blueprint, loading, error, prefetch } = useVenueLayoutBlueprint({
    venueSlug: venue.slug,
    activeLayoutId,
    mainBlueprint,
    enabled: started,
  });

  // Visite remplie : thème choisi par le visiteur ; les photos de personnes du plan restent privées.
  const shownBlueprint = useMemo(() => {
    if (!blueprint || !crowd || !crowdAllowed) return blueprint;
    return {
      ...blueprint,
      metadata: {
        ...blueprint.metadata,
        guestPortraits: undefined,
        guestDressCode: dressCode ?? blueprint.metadata?.guestDressCode,
      },
    };
  }, [blueprint, crowd, crowdAllowed, dressCode]);
  const crowdOn = Boolean(crowd && crowdAllowed);
  const toggleCrowd = () => {
    setCrowd((current) => (current ? null : { ...DEFAULT_GUEST_SIMULATION, ...(blueprint?.metadata?.guestSimulation ?? {}) }));
  };

  // Sur grand écran, le panneau s'ouvre dès que la visite démarre ; sur mobile il reste fermé.
  const startExperience = () => {
    setStarted(true);
    if (window.matchMedia(DESKTOP_MEDIA_QUERY).matches) setPanelOpen(true);
  };

  // La fenêtre galerie / le formulaire ne s'affichent pas au-dessus d'un élément en plein écran.
  const openGallery = () => {
    void exit();
    setGalleryOpen(true);
  };
  const handleContact = () => {
    void exit();
    onContact?.();
  };

  const posterUrl = venue.coverUrl ?? venue.photos[0] ?? null;
  const title = venue.headline || venue.name;
  const contactVisible = Boolean(onContact || contactHref);

  return (
    <section
      ref={ref}
      aria-label={`Visite 3D · ${title}`}
      className={cn(
        'relative isolate overflow-hidden bg-stage text-stage-foreground',
        isFullscreen
          ? cn('h-dvh w-full rounded-none', cssFullscreen && 'fixed inset-0', '[--scene-safe-bottom:env(safe-area-inset-bottom,0px)]')
          : 'aspect-square min-h-[300px] rounded-[var(--radius-card)] shadow-[var(--shadow-soft)] sm:aspect-[16/10] landscape:max-h-[80dvh] lg:aspect-[21/9] lg:landscape:max-h-[55dvh]',
        className,
      )}
      style={cssFullscreen ? { zIndex: cssFullscreenZ } : undefined}
    >
      <div className="absolute inset-0">
        {started && shownBlueprint ? (
          <RoomLayoutPreview
            blueprint={shownBlueprint}
            quality="showcase"
            showMeta={false}
            fill
            allowExpand={false}
            hostTopInset
            showViewToggle
            guestSimulation={crowdOn ? crowd : null}
          />
        ) : (
          <div className="absolute inset-0">
            {posterUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={sizedMediaUrl(posterUrl, POSTER_WIDTH)}
                alt={`${title}, vue de la salle`}
                className="h-full w-full object-cover"
                loading="eager"
                decoding="async"
              />
            ) : null}
            <div className="absolute inset-0 bg-gradient-to-t from-stage/90 via-stage/40 to-stage/20" aria-hidden />
            <div className="absolute inset-0 flex items-center justify-center p-4">
              <button
                type="button"
                onClick={startExperience}
                disabled={started}
                className="inline-flex min-h-12 items-center gap-2 rounded-[var(--radius-button)] bg-primary-solid px-5 text-sm font-semibold text-primary-foreground shadow-lg transition hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 touch-manipulation"
              >
                {started ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <Box className="h-4 w-4" aria-hidden />}
                {started ? 'Chargement…' : 'Explorer en 3D'}
              </button>
            </div>
          </div>
        )}
      </div>

      {started && hasPanel && panelOpen ? (
        <VenueViewerPanel
          layouts={layouts}
          activeLayoutId={activeLayoutId}
          onSelectLayout={setActiveLayoutId}
          onPrefetchLayout={prefetch}
          spaces={spaces}
          spaceHref={spaceHref}
          spaceLinkTarget={spaceLinkTarget}
          className="absolute inset-x-2 bottom-[4.75rem] z-20 max-h-[48%] lg:inset-x-auto lg:left-2.5 lg:top-[4.5rem] lg:bottom-[4.75rem] lg:max-h-none lg:w-72"
        />
      ) : null}

      <div
        role="toolbar"
        aria-label="Actions de la salle"
        className={cn('absolute left-2.5 right-2.5 top-2.5 z-20 flex items-center gap-0.5 rounded-2xl p-1 sm:left-auto', SCENE_BAR_SURFACE)}
      >
        {started && hasPanel ? (
          <button
            type="button"
            onClick={() => setPanelOpen((open) => !open)}
            aria-pressed={panelOpen}
            className={cn(actionClass, panelOpen && 'bg-stage-foreground/15')}
          >
            {panelOpen ? <PanelLeftClose className="h-4 w-4" aria-hidden /> : <PanelLeftOpen className="h-4 w-4" aria-hidden />}
            {hasLayoutChoice(layouts) ? (
              <>
                <span className="sm:hidden">Plans</span>
                <span className="hidden sm:inline">Dispositions</span>
              </>
            ) : (
              <>
                <span className="sm:hidden">Salles</span>
                <span className="hidden sm:inline">Autres salles</span>
              </>
            )}
          </button>
        ) : null}
        {started && crowdAllowed ? (
          <button
            type="button"
            onClick={toggleCrowd}
            aria-pressed={crowdOn}
            title={crowdOn ? 'Vider la salle' : 'Voir la salle remplie d’invités'}
            className={cn(actionClass, crowdOn && actionOnClass)}
          >
            <Users className="h-4 w-4" aria-hidden />
            <span className="sm:hidden">Invités</span>
            <span className="hidden sm:inline">Salle remplie</span>
          </button>
        ) : null}
        {venue.photos.length > 0 ? (
          <button type="button" onClick={openGallery} className={actionClass}>
            <Images className="h-4 w-4" aria-hidden />
            <span className="sm:hidden">Photos</span>
            <span className="hidden sm:inline">Galerie</span>
          </button>
        ) : null}
        <button type="button" onClick={() => void toggle()} aria-pressed={isFullscreen} className={actionClass}>
          {isFullscreen ? <Minimize2 className="h-4 w-4" aria-hidden /> : <Maximize2 className="h-4 w-4" aria-hidden />}
          <span className="sm:hidden">{isFullscreen ? 'Réduire' : 'Agrandir'}</span>
          <span className="hidden sm:inline">{isFullscreen ? 'Réduire' : 'Plein écran'}</span>
        </button>
        <ShareButton
          title={title}
          text={venue.orgName}
          url={shareUrl}
          variant="icon"
          caption="Partager"
          className={cn(actionClass, 'w-auto border-0 bg-transparent shadow-none sm:w-[44px] sm:px-0 [&_span]:sm:hidden')}
        />
        {contactVisible ? (
          contactHref ? (
            <a
              href={contactHref}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(actionClass, actionOnClass, 'hover:opacity-95')}
            >
              <Send className="h-4 w-4" aria-hidden />
              <span className="sm:hidden">Contact</span>
              <span className="hidden sm:inline">Contacter</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={handleContact}
              className={cn(actionClass, actionOnClass, 'hover:opacity-95')}
            >
              <Send className="h-4 w-4" aria-hidden />
              <span className="sm:hidden">Contact</span>
              <span className="hidden sm:inline">Contacter</span>
            </button>
          )
        ) : null}
      </div>

      {crowdOn && crowd ? (
        <div
          className="absolute bottom-[4.75rem] right-2.5 z-20 flex max-w-[calc(100%-1.25rem)] flex-wrap items-center gap-1.5 rounded-xl border border-border/70 bg-background/95 p-1.5 text-foreground shadow-lg backdrop-blur-md"
          role="group"
          aria-label="Réglages de la salle remplie"
        >
          <label className="inline-flex min-h-11 items-center gap-1.5 rounded-[var(--radius-button)] border border-border bg-surface-muted px-3 text-xs font-bold text-muted">
            <Users className="h-3.5 w-3.5" aria-hidden />
            <span>Remplissage</span>
            <select
              value={String(crowd.fill)}
              onChange={(e) => setCrowd({ ...crowd, fill: Number(e.target.value) })}
              className="bg-transparent text-xs font-bold text-foreground outline-none"
              aria-label="Part des places occupées"
            >
              {GUEST_FILL_CHOICES.map((f) => (
                <option key={f} value={String(f)}>{Math.round(f * 100)} %</option>
              ))}
            </select>
          </label>
          <GuestDressCodePicker
            value={dressCode ?? shownBlueprint?.metadata?.guestDressCode ?? { id: 'mixte' }}
            onChange={setDressCode}
          />
        </div>
      ) : null}

      <div className="pointer-events-none absolute inset-x-0 top-[4.75rem] z-20 flex justify-center px-3" aria-live="polite">
        {loading ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-foreground/80 px-3 py-1 text-xs font-semibold text-background">
            <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
            Chargement de la disposition…
          </span>
        ) : error ? (
          <span role="alert" className="rounded-full bg-danger px-3 py-1 text-xs font-semibold text-white">{error}</span>
        ) : null}
      </div>

      <VenueGalleryDialog open={galleryOpen} onClose={() => setGalleryOpen(false)} photos={venue.photos} title={title} />
    </section>
  );
}
