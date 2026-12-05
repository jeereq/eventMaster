'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useParams, usePathname } from 'next/navigation';
import { api } from '@/lib/api';
import PublicPageShell from '@/components/PublicPageShell';
import MarketplaceInquiryForm from '@/components/MarketplaceInquiryForm';
import MarketplaceBookingForm from '@/components/MarketplaceBookingForm';
import AvailabilityCalendar from '@/components/AvailabilityCalendar';
import type { MarketplaceMapHandle } from '@/components/MarketplaceLocationsMap';
import ListingPublicDetails from '@/components/ListingPublicDetails';
import ListingDetailLayout from '@/components/ListingDetailLayout';
import ListingDetailIntro from '@/components/ListingDetailIntro';
import ListingMapPanel from '@/components/ListingMapPanel';
import ListingRelationStatus from '@/components/ListingRelationStatus';
import {
  catalogueItemToMapMarker,
  formatLocationLine,
  formatQuotaLabel,
  serviceMobilityLabel,
  serviceToCatalogueItem,
  isServiceRentalCategory,
  type PublicService,
} from '@/lib/marketplace';
import type { MarketplaceFormTab } from '@/components/MarketplaceFormTabs';
import { Sparkles, KeyRound } from '@/components/icons';
import MarketplaceActivityFeed from '@/components/marketplace/MarketplaceActivityFeed';
import ListingReviews from '@/components/marketplace/ListingReviews';
import { trackListingView } from '@/lib/marketplaceReviews';

export default function MarketplaceServiceDetailPage({ initial = null }: { initial?: PublicService | null } = {}) {
  const params = useParams();
  const pathname = usePathname();
  const slug = params.slug as string;
  const mapRef = useRef<MarketplaceMapHandle>(null);
  const [service, setService] = useState<PublicService | null>(initial);
  const [loading, setLoading] = useState(!initial);
  // Fiche déjà rendue par le serveur : le premier chargement la met à jour sans repasser par l'écran d'attente.
  const quietRef = useRef(Boolean(initial));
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
      const quiet = quietRef.current;
      quietRef.current = false;
      if (!quiet) setLoading(true);
      setError('');
      try {
        const data = await api.get(`/public/services/${encodeURIComponent(slug)}`);
        if (!cancelled) {
          setService(data);
          trackListingView('service', data?.slug);
        }
      } catch (err: unknown) {
        if (!cancelled && !quiet) setError(err instanceof Error ? err.message : 'Prestation introuvable.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [slug, reloadNonce]);

  const startRoute = (itemId: string) => {
    setWantRoute(true);
    setTab('map');
    window.setTimeout(() => mapRef.current?.startDirectionsFor(itemId), 80);
  };

  const item = service ? serviceToCatalogueItem(service) : null;
  const quotaLabel = service ? formatQuotaLabel(service.quotaMin, service.quotaMax) : null;
  const isRental = pathname.includes('/locations') || isServiceRentalCategory(service?.category);
  const mobilityLabel = service
    ? serviceMobilityLabel(service.travels ?? Boolean(service.coverageRadiusKm), service.coverageRadiusKm)
    : '';

  return (
    <PublicPageShell faqHref="/faq" mobileFooterPad>
      <ListingDetailLayout
        backHref={isRental ? '/marketplace/locations' : '/marketplace/prestataires'}
        backLabel={isRental ? 'Tout le matériel & équipements' : 'Tous les prestataires'}
        loading={loading}
        error={error || (!loading && !service ? (isRental ? 'Fiche matériel introuvable.' : 'Prestation introuvable.') : '')}
        errorIcon={isRental ? <KeyRound className="w-10 h-10 text-muted mx-auto mb-3" /> : <Sparkles className="w-10 h-10 text-muted mx-auto mb-3" />}
        errorMessage={isRental ? 'Fiche matériel introuvable.' : 'Prestation introuvable.'}
        onRetry={() => setReloadNonce((n) => n + 1)}
        heroUrl={service?.photos[0]}
        fallbackIcon={isRental ? <KeyRound className="w-12 h-12" /> : <Sparkles className="w-12 h-12" />}
        chip={service?.categoryLabel || ''}
        title={service?.title || ''}
        subtitle={service?.orgName || ''}
        shareKind={isRental ? 'rental' : 'service'}
        shareSlug={service?.slug}
        photos={service?.photos || []}
        photoIndex={photoIndex}
        onPhotoIndex={setPhotoIndex}
        tab={tab}
        onTab={setTab}
        priceFromFc={service?.promoActive && service.promoPriceFc != null ? service.promoPriceFc : service?.priceFromFc ?? null}
        compareAtFc={service?.promoActive && service.promoPriceFc != null ? service.priceFromFc : null}
        priceNote={service?.promoActive && service.promoPriceFc != null ? (service.promoLabel || 'Promotion') : null}
        priceUnitLabel={service?.priceUnitLabel}
        quotaLabel={quotaLabel}
        activityPreview={service?.activityPreview}
        relatedServices={service?.relatedServices}
        relatedVenues={service?.relatedVenues}
        listingKind={isRental ? 'rental' : 'service'}
        details={service && item ? (
        <div className="flex flex-col gap-8">
            <ListingDetailIntro
              facts={[
                formatLocationLine(service) ? { label: 'Zone', value: formatLocationLine(service) } : null,
                mobilityLabel ? { label: 'Déplacement', value: mobilityLabel } : null,
              ].filter(Boolean) as Array<{ label: string; value: string }>}
              description={service.description}
              onItinerary={service.latitude != null && service.longitude != null ? () => startRoute(item.id) : undefined}
            />
            <ListingPublicDetails details={service.details} kind={isRental ? 'rental' : 'service'} />
            <ListingReviews kind="service" slug={service.slug} vendorSlug={service.orgSlug} vendorName={service.orgName} />
          </div>
        ) : null}
        availability={service ? (
          <AvailabilityCalendar
            compact
            title="Choisir vos dates"
            bookedDates={service.bookedDates}
            blockedDates={service.blockedDates}
            selectedDate={pickedDate}
            selectedEndDate={pickedEndDate}
            onSelectRange={(from, to) => {
              setPickedDate(from);
              setPickedEndDate(to);
            }}
          />
        ) : null}
        relationStatus={service?.slug ? <ListingRelationStatus kind="service" slug={service.slug} /> : null}
        map={service && item ? (
          service.latitude != null && service.longitude != null ? (
            <ListingMapPanel
              mapRef={mapRef}
              marker={catalogueItemToMapMarker(item)}
              city={service.city}
              locationLine={formatLocationLine(service)}
              wantRoute={wantRoute}
              onStartRoute={() => {
                setWantRoute(true);
                mapRef.current?.startDirectionsFor(item.id);
              }}
            />
          ) : (
            <p className="text-sm text-muted">Aucune position n’a encore été indiquée pour {isRental ? 'ce matériel' : 'cette prestation'}.</p>
          )
        ) : null}
        activity={service?.orgSlug ? (
          <MarketplaceActivityFeed
            scope={{ kind: 'vendor', slug: service.orgSlug }}
            authorLabel={service.orgName || 'Ce prestataire'}
            layout="grid"
          />
        ) : null}
        inquiry={service ? (
          <MarketplaceInquiryForm
            endpoint={`/public/services/${encodeURIComponent(service.slug)}/inquire`}
            successCopy="Demande transmise au prestataire."
            eventDate={pickedDate}
            onEventDateChange={setPickedDate}
            eventEndDate={pickedEndDate}
            onEventEndDateChange={setPickedEndDate}
            deliveryMode={service.deliveryMode}
            deliveryPriceFc={service.deliveryPriceFc}
            deliveryByCommune={service.details?.deliveryByCommune}
            deliveryCity={service.city}
          />
        ) : null}
        booking={service ? (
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
          />
        ) : null}
      />
    </PublicPageShell>
  );
}
