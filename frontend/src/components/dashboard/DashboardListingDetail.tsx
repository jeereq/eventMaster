'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import { api } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { catalogueReturnBackLabel, getCatalogueReturn } from '@/lib/catalogueQuery';
import AvailabilityCalendar from '@/components/AvailabilityCalendar';
import type { MarketplaceMapHandle } from '@/components/MarketplaceLocationsMap';
import ListingPublicDetails from '@/components/ListingPublicDetails';
import ListingReviews from '@/components/marketplace/ListingReviews';
import { trackListingView } from '@/lib/marketplaceReviews';
import ListingDetailLayout from '@/components/ListingDetailLayout';
import ListingDetailIntro from '@/components/ListingDetailIntro';
import ListingMapPanel from '@/components/ListingMapPanel';
import ListingRelationStatus from '@/components/ListingRelationStatus';
import { Badge } from '@/components/ui';
import {
  catalogueItemToMapMarker,
  formatLocationLine,
  formatQuotaLabel,
  serviceMobilityLabel,
  withDashboardListingHref,
  isServiceRentalCategory,
  serviceToCatalogueItem,
  venueToCatalogueItem,
  type PublicService,
  type PublicVenue,
} from '@/lib/marketplace';
import { roomTypeLabels, type RoomLayoutBlueprint, type RoomType } from '@/lib/roomLayoutUtils';
import type { MarketplaceFormTab } from '@/components/MarketplaceFormTabs';
import MarketplaceInquiryForm from '@/components/MarketplaceInquiryForm';
import MarketplaceBookingForm from '@/components/MarketplaceBookingForm';
import FavoriteHeart from '@/components/FavoriteHeart';
import { listingPublicUrl } from '@/lib/share';
import { useListingFavorites } from '@/lib/listingFavorites';
import { Building2, KeyRound, Sparkles } from '@/components/icons';
import MarketplaceActivityFeed from '@/components/marketplace/MarketplaceActivityFeed';

const RoomLayoutPreview = dynamic(() => import('@/components/RoomLayoutPreview'), {
  loading: () => <div className="h-48 rounded-[var(--radius-card)] bg-surface-muted" aria-hidden />,
});

export default function DashboardListingDetail({ kind }: { kind: 'venue' | 'service' }) {
  const params = useParams();
  const searchParams = useSearchParams();
  const slug = params.slug as string;
  const { user, tenant, access } = useAuth();
  const { isFavorite, toggleFavorite } = useListingFavorites();
  const mapRef = useRef<MarketplaceMapHandle>(null);
  const [venue, setVenue] = useState<PublicVenue | null>(null);
  const [service, setService] = useState<PublicService | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [photoIndex, setPhotoIndex] = useState(0);
  const [pickedDate, setPickedDate] = useState('');
  const [pickedEndDate, setPickedEndDate] = useState('');
  const [tab, setTab] = useState<MarketplaceFormTab>('details');
  const [wantRoute, setWantRoute] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!slug) return;
      setLoading(true);
      setError('');
      try {
        if (kind === 'venue') {
          const data = await api.get(`/public/venues/${encodeURIComponent(slug)}`);
          if (!cancelled) {
            setVenue(data);
            setService(null);
            trackListingView('venue', data?.slug);
          }
        } else {
          const data = await api.get(`/public/services/${encodeURIComponent(slug)}`);
          if (!cancelled) {
            setService(data);
            setVenue(null);
            trackListingView('service', data?.slug);
          }
        }
      } catch (err: unknown) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Fiche introuvable.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [kind, slug, reloadNonce]);

  const startRoute = (itemId: string) => {
    setWantRoute(true);
    setTab('map');
    window.setTimeout(() => mapRef.current?.startDirectionsFor(itemId), 80);
  };

  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const isClient = tenant?.accountKind === 'CLIENT' || access?.level === 'client';
  // Fiche de sa propre organisation : aperçu seulement (on ne réserve pas sa propre offre).
  const [isOwnListing, setIsOwnListing] = useState(false);
  const canTransact = Boolean(tenant?.id) && !isSuperAdmin && !isOwnListing;
  const linkedEventId = searchParams.get('event') || undefined;
  const defaultBackHref = isSuperAdmin
    ? '/dashboard/admin/catalogue'
    : isClient
      ? '/dashboard/catalogue'
      : kind === 'venue'
        ? '/dashboard/rooms'
        : '/dashboard/marketplace';
  const [backHref, setBackHref] = useState(defaultBackHref);

  useEffect(() => {
    setBackHref(getCatalogueReturn(defaultBackHref, '/dashboard'));
  }, [defaultBackHref]);
  const isRental = isServiceRentalCategory(service?.category);
  const backLabel = catalogueReturnBackLabel(backHref);
  const listingKind = kind === 'venue' ? 'venue' : isRental ? 'rental' : 'service';
  const listingIcon = kind === 'venue'
    ? <Building2 className="w-10 h-10 text-muted mx-auto mb-3" />
    : isRental
      ? <KeyRound className="w-10 h-10 text-muted mx-auto mb-3" />
      : <Sparkles className="w-10 h-10 text-muted mx-auto mb-3" />;
  const listingFallback = kind === 'venue'
    ? <Building2 className="w-12 h-12" />
    : isRental
      ? <KeyRound className="w-12 h-12" />
      : <Sparkles className="w-12 h-12" />;

  const item = venue
    ? withDashboardListingHref(venueToCatalogueItem(venue))
    : service
      ? withDashboardListingHref(serviceToCatalogueItem(service))
      : null;
  const quotaLabel = venue
    ? formatQuotaLabel(venue.quotaMin, venue.quotaMax)
    : service
      ? formatQuotaLabel(service.quotaMin, service.quotaMax)
      : null;
  const isPublic = venue?.isPublic ?? service?.isPublic ?? true;
  const isBlockedByAdmin = Boolean(venue?.isBlockedByAdmin || service?.isBlockedByAdmin);
  const shareKind = kind === 'venue' ? 'venue' : isRental ? 'rental' : 'service';
  const lat = venue?.latitude ?? service?.latitude ?? null;
  const lng = venue?.longitude ?? service?.longitude ?? null;
  const mobilityLabel = service
    ? serviceMobilityLabel(service.travels ?? Boolean(service.coverageRadiusKm), service.coverageRadiusKm)
    : '';

  return (
    <ListingDetailLayout
      backHref={backHref}
      backLabel={backLabel}
      embedded
      loading={loading}
      error={error || (!loading && !venue && !service ? 'Fiche introuvable.' : '')}
      errorIcon={listingIcon}
      errorMessage={kind === 'venue' ? 'Salle introuvable.' : isRental ? 'Fiche matériel introuvable.' : 'Prestation introuvable.'}
      onRetry={() => setReloadNonce((n) => n + 1)}
      heroUrl={(venue?.photos || service?.photos || [])[0]}
      fallbackIcon={listingFallback}
      chip={
        venue
          ? (roomTypeLabels[venue.roomType as RoomType] || venue.roomType)
          : (service?.categoryLabel || '')
      }
      title={venue?.headline || service?.title || ''}
      subtitle={venue?.orgName || service?.orgName || ''}
      photos={venue?.photos || service?.photos || []}
      photoIndex={photoIndex}
      onPhotoIndex={setPhotoIndex}
      tab={tab}
      onTab={setTab}
      priceFromFc={(venue?.priceFromFc ?? service?.priceFromFc) ?? null}
      priceUnitLabel={venue?.priceUnitLabel || service?.priceUnitLabel}
      quotaLabel={quotaLabel}
      activityPreview={venue?.activityPreview || service?.activityPreview}
      relatedServices={venue?.relatedServices || service?.relatedServices}
      relatedVenues={venue?.relatedVenues || service?.relatedVenues}
      preview={isSuperAdmin || isOwnListing}
      shareKind={shareKind}
      shareUrl={slug ? listingPublicUrl(shareKind, slug) : undefined}
      heroAction={isClient && slug ? (
        <FavoriteHeart
          active={isFavorite(kind, slug)}
          onToggle={() => void toggleFavorite(kind, slug)}
          className="bg-surface/95"
        />
      ) : undefined}
      listingKind={listingKind}
      details={item ? (
        <div className="flex flex-col gap-8">
          <ListingDetailIntro
            facts={[
              venue ? (formatLocationLine(venue) ? { label: 'Lieu', value: formatLocationLine(venue) } : null) : null,
              venue?.address ? { label: 'Adresse', value: venue.address } : null,
              venue?.capacity ? { label: 'Capacité', value: `${venue.capacity} places` } : null,
              service ? (formatLocationLine(service) ? { label: 'Zone', value: formatLocationLine(service) } : null) : null,
              mobilityLabel ? { label: 'Déplacement', value: mobilityLabel } : null,
            ].filter(Boolean) as Array<{ label: string; value: string }>}
            description={venue?.description || service?.description}
            onItinerary={lat != null && lng != null ? () => startRoute(item.id) : undefined}
          >
            {isBlockedByAdmin ? (
              <Badge variant="danger">Suspendue — masquée du marketplace public</Badge>
            ) : null}
            {!isPublic && !isBlockedByAdmin ? (
              <Badge variant="default">Brouillon — non visible sur le marketplace public</Badge>
            ) : null}
          </ListingDetailIntro>
          <ListingPublicDetails details={venue?.details || service?.details} kind={listingKind} />
          {(venue?.slug || service?.slug) && isPublic && !isBlockedByAdmin ? (
            <ListingReviews
              kind={venue ? 'venue' : 'service'}
              slug={(venue?.slug || service?.slug) as string}
              vendorName={venue?.orgName || service?.orgName}
            />
          ) : null}
          {venue?.layoutPreview ? (
            <div>
              <h2 className="text-sm font-semibold mb-2">Plan de la salle</h2>
              <RoomLayoutPreview
                blueprint={venue.layoutPreview as RoomLayoutBlueprint}
                quality="showcase"
                showViewToggle
              />
            </div>
          ) : null}
        </div>
      ) : null}
      availability={
        venue || service ? (
          <AvailabilityCalendar
            compact
            title={canTransact ? 'Choisir vos dates' : 'Disponibilités'}
            bookedDates={venue?.bookedDates || service?.bookedDates}
            blockedDates={venue?.blockedDates || service?.blockedDates}
            selectedDate={canTransact ? pickedDate : undefined}
            selectedEndDate={canTransact ? pickedEndDate : undefined}
            onSelectRange={
              canTransact
                ? (from, to) => {
                    setPickedDate(from);
                    setPickedEndDate(to);
                  }
                : undefined
            }
          />
        ) : null
      }
      relationStatus={slug ? (
        <ListingRelationStatus
          kind={kind}
          slug={slug}
          listingTitle={venue?.headline || service?.title}
          onRelation={(relation) => setIsOwnListing(relation?.viewerRole === 'vendor')}
        />
      ) : null}
      map={item ? (
        lat != null && lng != null ? (
          <ListingMapPanel
            mapRef={mapRef}
            marker={catalogueItemToMapMarker(item)}
            city={venue?.city || service?.city}
            locationLine={venue ? formatLocationLine(venue) : service ? formatLocationLine(service) : ''}
            address={venue?.address}
            wantRoute={wantRoute}
            onStartRoute={() => {
              setWantRoute(true);
              mapRef.current?.startDirectionsFor(item.id);
            }}
          />
        ) : (
          <p className="text-sm text-muted">Aucune position n’a encore été indiquée pour cette fiche.</p>
        )
      ) : null}
      activity={
        venue ? (
          <MarketplaceActivityFeed
            scope={{ kind: 'venue', slug: venue.slug }}
            authorLabel={venue.headline || venue.orgName || 'Cette salle'}
            layout="grid"
          />
        ) : service?.orgSlug ? (
          <MarketplaceActivityFeed
            scope={{ kind: 'vendor', slug: service.orgSlug }}
            authorLabel={service.orgName || 'Ce prestataire'}
            layout="grid"
          />
        ) : null
      }
      inquiry={canTransact && venue ? (
        <MarketplaceInquiryForm
          endpoint={`/public/venues/${encodeURIComponent(venue.slug)}/inquire`}
          successCopy="Demande transmise au propriétaire."
          eventDate={pickedDate}
          onEventDateChange={setPickedDate}
          eventEndDate={pickedEndDate}
          onEventEndDateChange={setPickedEndDate}
          eventId={linkedEventId}
        />
      ) : canTransact && service ? (
        <MarketplaceInquiryForm
          endpoint={`/public/services/${encodeURIComponent(service.slug)}/inquire`}
          successCopy="Demande transmise au prestataire."
          eventDate={pickedDate}
          onEventDateChange={setPickedDate}
          eventEndDate={pickedEndDate}
          onEventEndDateChange={setPickedEndDate}
          eventId={linkedEventId}
          deliveryMode={service.deliveryMode}
          deliveryPriceFc={service.deliveryPriceFc}
          deliveryByCommune={service.details?.deliveryByCommune}
          deliveryCity={service.city}
        />
      ) : null}
      booking={canTransact && venue ? (
        <MarketplaceBookingForm
          listingSlug={venue.slug}
          unavailableDates={venue.unavailableDates}
          depositRate={venue.depositRate}
          bookedDates={venue.bookedDates}
          blockedDates={venue.blockedDates}
          priceFromFc={venue.priceFromFc}
          priceUnit={venue.priceUnit}
          eventDate={pickedDate}
          eventEndDate={pickedEndDate}
          onEventDateChange={setPickedDate}
          onEventEndDateChange={setPickedEndDate}
          showCalendar={false}
          eventId={linkedEventId}
        />
      ) : canTransact && service ? (
        <MarketplaceBookingForm
          offeringSlug={service.slug}
          unavailableDates={service.unavailableDates}
          depositRate={service.depositRate}
          bookedDates={service.bookedDates}
          blockedDates={service.blockedDates}
          priceFromFc={service.promoActive && service.promoPriceFc != null ? service.promoPriceFc : service.priceFromFc}
          priceUnit={service.priceUnit}
          deliveryMode={service.deliveryMode}
          deliveryPriceFc={service.deliveryPriceFc}
          deliveryByCommune={service.details?.deliveryByCommune}
          deliveryCity={service.city}
          eventDate={pickedDate}
          eventEndDate={pickedEndDate}
          onEventDateChange={setPickedDate}
          onEventEndDateChange={setPickedEndDate}
          showCalendar={false}
          eventId={linkedEventId}
        />
      ) : null}
    />
  );
}
