'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import PublicPageShell from '@/components/PublicPageShell';
import ListingDetailLayout from '@/components/ListingDetailLayout';
import type { MarketplaceMapHandle } from '@/components/MarketplaceLocationsMap';
import EventTicketCheckoutForm from '@/components/EventTicketCheckoutForm';
import ListingMapPanel from '@/components/ListingMapPanel';
import EventDetailOverview from '@/components/marketplace/EventDetailOverview';
import { formatEventPrice } from '@/lib/eventCurrency';
import {
  catalogueItemToMapMarker,
  eventToCatalogueItem,
  sizedMediaUrl,
  type PublicEventCard,
  type PublicEventPost,
} from '@/lib/marketplace';
import { eventPublicListHref } from '@/lib/safeAppPath';
import { catalogueReturnBackLabel, getCatalogueReturn } from '@/lib/catalogueQuery';
import { CLIENT_AGENDA_HREF } from '@/lib/marketplace';
import { useAuth } from '@/context/AuthContext';
import type { MarketplaceFormTab } from '@/components/MarketplaceFormTabs';
import { Clapperboard, Ticket } from '@/components/icons';
import { cn } from '@/lib/cn';
import { eventPublicPriceDisplay } from '@/lib/ticketPricing';
import { photosFromEvent } from '@/lib/eventConfig';
import { filmPublicHref } from '@/lib/cinema';
import { donationWording } from '@/lib/donationsAccess';

function eventDateKey(iso: string) {
  return String(iso || '').slice(0, 10);
}

function PublicFeedPost({ post }: { post: PublicEventPost }) {
  return (
    <article className="rounded-[var(--radius-card)] border border-border bg-surface p-4 space-y-3">
      <p className="text-xs font-semibold text-muted">
        {new Date(post.createdAt).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}
      </p>
      {post.content && <p className="text-sm text-foreground leading-relaxed whitespace-pre-line">{post.content}</p>}
      {post.media.length > 0 && (
        <div className={cn('grid gap-1 rounded-[var(--radius-button)] overflow-hidden', post.media.length === 1 ? 'grid-cols-1' : 'grid-cols-2')}>
          {post.media.map((media, mIdx) =>
            media.type === 'VIDEO' ? (
              <video key={media.url} src={media.url} controls preload="metadata" className="w-full max-h-72 object-contain bg-black" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={media.url}
                src={sizedMediaUrl(media.url, 720)}
                alt={`Média publication ${mIdx + 1}`}
                loading="lazy"
                decoding="async"
                className="w-full max-h-72 object-cover"
              />
            ),
          )}
        </div>
      )}
    </article>
  );
}

function MarketplaceEventDetailInner({ initial }: { initial: PublicEventCard | null }) {
  const params = useParams();
  const slug = params.slug as string;
  const { tenant, access } = useAuth();
  const isClient = tenant?.accountKind === 'CLIENT' || access?.level === 'client';
  const defaultBackHref = isClient ? CLIENT_AGENDA_HREF : eventPublicListHref();
  const returnScope = isClient ? '/dashboard' : '/marketplace';
  const [backHref, setBackHref] = useState(defaultBackHref);
  const mapRef = useRef<MarketplaceMapHandle>(null);
  const [event, setEvent] = useState<PublicEventCard | null>(initial);
  const [loading, setLoading] = useState(!initial);
  // Fiche déjà rendue par le serveur : le premier chargement la met à jour sans repasser par l'écran d'attente.
  const quietRef = useRef(Boolean(initial));
  const [error, setError] = useState('');
  const [photoIndex, setPhotoIndex] = useState(0);
  const [tab, setTab] = useState<MarketplaceFormTab>('details');
  const [wantRoute, setWantRoute] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [paymentInProgress, setPaymentInProgress] = useState(false);

  useEffect(() => {
    setBackHref(getCatalogueReturn(defaultBackHref, returnScope));
  }, [defaultBackHref, returnScope]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!slug) return;
      const quiet = quietRef.current;
      quietRef.current = false;
      if (!quiet) setLoading(true);
      setError('');
      try {
        const data = await api.get(`/public/events/${encodeURIComponent(slug)}`);
        if (!cancelled) setEvent(data.event);
      } catch (err: unknown) {
        if (!cancelled && !quiet) setError(err instanceof Error ? err.message : 'Événement introuvable.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [slug, reloadNonce]);

  const item = event ? eventToCatalogueItem(event) : null;
  const photos = photosFromEvent(event?.photos);
  const posts = event?.posts || [];
  const heroUrl = event?.coverUrl || photos[0] || null;

  const startRoute = (itemId: string) => {
    setWantRoute(true);
    setTab('map');
    window.setTimeout(() => mapRef.current?.startDirectionsFor(itemId), 80);
  };

  const scrollToCheckout = (modeTab?: 'ticket' | 'donation', zoneId?: string) => {
    const el = document.getElementById('listing-contact');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
    if (modeTab === 'donation') {
      const donationTabBtn = document.getElementById('checkout-tab-donation');
      donationTabBtn?.click();
    } else if (modeTab === 'ticket') {
      const ticketTabBtn = document.getElementById('checkout-tab-ticket');
      ticketTabBtn?.click();
    }
    if (zoneId && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('em-select-ticket-zone', { detail: { zoneId } }));
    }
  };

  const hasDonations = Boolean(event?.donations && event.donations.enabled);
  // Nom choisi par l'organisateur (« Cadeau des mariés »…) à la place de « don ».
  const donationTexts = donationWording(event?.donations?.label);
  const inquireLabel = (() => {
    if (event?.soldOut) return 'Complet';
    if (!event?.ticketingEnabled && hasDonations) return donationTexts.custom || 'Faire un don solidaire';
    if (event?.ticketingEnabled && hasDonations) return `Billet / ${donationTexts.short}`;
    if (event?.paid) return 'Payer le billet';
    return 'Prendre mon billet';
  })();

  const formattedEventDate = event?.date
    ? new Date(event.date).toLocaleDateString('fr-FR', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : '';
  const heroSubtitle = [formattedEventDate, event?.location].filter(Boolean).join(' · ');
  // Date complète au-dessus du titre, à la même heure que la tuile « Date & horaire ».
  const heroEyebrow = event?.date
    ? `${new Date(event.date).toLocaleDateString('fr-FR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })} · ${new Date(event.date).toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
      })}`
    : undefined;

  return (
    <PublicPageShell faqHref="/faq" mobileFooterPad>
      <ListingDetailLayout
        backHref={backHref}
        backLabel={catalogueReturnBackLabel(backHref)}
        loading={loading}
        error={error || (!loading && !event ? 'Événement introuvable ou privé.' : '')}
        errorIcon={<Ticket className="w-10 h-10 text-muted mx-auto mb-3" />}
        errorMessage="Événement introuvable ou privé."
        onRetry={() => setReloadNonce((n) => n + 1)}
        heroUrl={heroUrl}
        fallbackIcon={<Ticket className="w-12 h-12" />}
        chip={event?.orgName ? `Organisé par ${event.orgName}` : 'Événement'}
        title={event?.title || ''}
        eyebrow={heroEyebrow}
        subtitle={event?.location || heroSubtitle}
        shareKind="event"
        shareSlug={event?.slug ?? undefined}
        photos={photos}
        photoIndex={photoIndex}
        onPhotoIndex={setPhotoIndex}
        tab={tab}
        onTab={setTab}
        priceFromFc={event ? eventPublicPriceDisplay(event).amountFc : null}
        priceUnitLabel={event ? eventPublicPriceDisplay(event).unitLabel : null}
        priceCaption={
          event && !event.paid
            ? hasDonations
              ? `Entrée libre & ${donationTexts.custom || 'Dons'}`
              : 'Entrée libre'
            : event?.currency === 'USD' && eventPublicPriceDisplay(event).amountFc != null
              ? formatEventPrice(eventPublicPriceDisplay(event).amountFc, 'USD', event.usdExchangeRateCdf)
              : undefined
        }
        hideBooking
        paymentInProgress={paymentInProgress}
        listingKind="event"
        inquireLabel={inquireLabel}
        details={event ? (
          <>
          {event.film ? (
            <Link
              href={filmPublicHref(event.film.slug)}
              className="mb-4 flex items-center gap-2 rounded-[var(--radius-card)] border border-border bg-surface p-3 text-sm font-semibold text-foreground hover:border-primary"
            >
              <Clapperboard className="w-4 h-4 text-primary" />
              Voir les autres séances de « {event.film.title} »
            </Link>
          ) : null}
          <EventDetailOverview
            event={event}
            onStartRoute={item ? () => startRoute(item.id) : undefined}
            onGoToCheckout={scrollToCheckout}
            posts={posts}
          />
          </>
        ) : null}
        map={event && item ? (
          event.latitude != null && event.longitude != null ? (
            <ListingMapPanel
              mapRef={mapRef}
              marker={catalogueItemToMapMarker(item)}
              locationLine={event.location}
              wantRoute={wantRoute}
              onStartRoute={() => {
                setWantRoute(true);
                mapRef.current?.startDirectionsFor(item.id);
              }}
            />
          ) : (
            <p className="text-sm text-muted">Aucune position n’a encore été indiquée pour cet événement.</p>
          )
        ) : null}
        inquiry={event ? (
          <Suspense fallback={<div className="border border-border rounded-[var(--radius-card)] p-5 bg-surface h-48 animate-pulse" />}>
            <EventTicketCheckoutForm event={event} onPaymentActivityChange={setPaymentInProgress} />
          </Suspense>
        ) : null}
      />
    </PublicPageShell>
  );
}

export default function MarketplaceEventDetailPage({ initial = null }: { initial?: PublicEventCard | null } = {}) {
  // Rendu complet côté serveur (la page lit déjà les paramètres d'URL) : pas de frontière Suspense
  // ici, sinon le HTML commence par l'écran d'attente et la liste arrive dans un bloc masqué.
  return <MarketplaceEventDetailInner initial={initial} />;
}
