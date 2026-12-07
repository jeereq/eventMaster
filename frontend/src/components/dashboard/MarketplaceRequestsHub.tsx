'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useRealtimeRefresh } from '@/context/RealtimeContext';
import { isNotificationOf, isPaymentChange } from '@/lib/realtimeStream';
import { PLATFORM_NOTIFICATION_TYPE } from '@/config/platformNotifications';
import { useAuth } from '@/context/AuthContext';
import { Alert, Button, EmptyState, Card, UnderlineTabs, type UnderlineTab } from '@/components/ui';
import {
  dashboardServiceHref,
  dashboardVenueHref,
  isServiceRentalCategory,
  type MarketplaceBookingItem,
  type MarketplaceInquiryItem,
} from '@/lib/marketplace';
import { formatFc } from '@/config/landingPricing';
import MarketplaceBookingsPanel from '@/components/MarketplaceBookingsPanel';
import MarketplaceInquiriesPanel from '@/components/MarketplaceInquiriesPanel';
import { rememberCurrentCatalogueList, useRememberListReturn } from '@/lib/catalogueQuery';
import {
  Bookmark,
  Heart,
  Inbox,
  Loader2,
  Store,
  Trash2,
} from '@/components/icons';
import { usePlatformSite } from '@/context/PlatformSiteContext';
import { depositPercent } from '@/lib/platformRates';
import { useListingFavorites } from '@/lib/listingFavorites';
import type { SavedEventPack } from '@/lib/eventPlan';
import { eventTypeLabel } from '@/lib/listingDetails';
import { canPublishVenueCatalog, canSellOnMarketplace } from '@/lib/planAccess';
import { cn } from '@/lib/cn';

const MARKETPLACE_REALTIME_TYPES = [
  PLATFORM_NOTIFICATION_TYPE.MARKETPLACE_INQUIRY,
  PLATFORM_NOTIFICATION_TYPE.MARKETPLACE_BOOKING,
  PLATFORM_NOTIFICATION_TYPE.MARKETPLACE_BOOKING_STATUS,
] as const;

type HubTab = 'quotes' | 'bookings' | 'packs' | 'favorites';
export type MarketplaceHubSection = 'quotes' | 'bookings';

const SECTION_PATH: Record<MarketplaceHubSection, string> = {
  quotes: '/dashboard/quotes',
  bookings: '/dashboard/bookings',
};

/**
 * Devis et réservations sont deux vues distinctes :
 * - /dashboard/quotes : les demandes de devis seules ;
 * - /dashboard/bookings : les réservations (et, côté organisateur, packs et favoris).
 */
export default function MarketplaceRequestsHub({ section }: { section: MarketplaceHubSection }) {
  useRememberListReturn();
  const { access, tenant, planFeatures, planQuota } = useAuth();
  const { site } = usePlatformSite();
  const searchParams = useSearchParams();
  const router = useRouter();

  const canActAsVendor =
    Boolean(access?.canManageRooms) ||
    canSellOnMarketplace({
      accountKind: tenant?.accountKind,
      planFeatures,
      planQuota,
      planId: tenant?.plan,
    }) ||
    canPublishVenueCatalog(planFeatures, planQuota, tenant?.plan);

  const requestedRole = searchParams.get('role');
  const [role, setRole] = useState<'vendor' | 'organizer'>(
    canActAsVendor && (
      requestedRole === 'vendor'
      || (
        !requestedRole
        && (
          tenant?.accountKind === 'VENDOR'
          || tenant?.accountKind === 'BOTH'
          || planFeatures?.audience === 'VENUE'
          || planFeatures?.audience === 'SERVICE'
          || planFeatures?.audience === 'CATALOG'
        )
      )
    )
      ? 'vendor'
      : 'organizer',
  );

  const requestedTab = searchParams.get('tab');
  const eventFilter = searchParams.get('event') || 'all';
  const highlightInquiryId = searchParams.get('inquiryId');
  const highlightBookingId = searchParams.get('bookingId');
  const basePath = SECTION_PATH[section];
  const [tab, setTab] = useState<HubTab>(
    section === 'quotes'
      ? 'quotes'
      : requestedTab === 'packs' || requestedTab === 'favorites'
        ? requestedTab
        : 'bookings',
  );
  const [bookings, setBookings] = useState<MarketplaceBookingItem[]>([]);
  const [commissionDueFc, setCommissionDueFc] = useState(0);
  const [onlinePaymentAvailable, setOnlinePaymentAvailable] = useState(false);
  const [vendorBlockedDates, setVendorBlockedDates] = useState<string[]>([]);
  const [inquiries, setInquiries] = useState<MarketplaceInquiryItem[]>([]);
  const [packs, setPacks] = useState<SavedEventPack[]>([]);
  const [orgEvents, setOrgEvents] = useState<Array<{ id: string; title: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const favorites = useListingFavorites();
  const isClient = access?.level === 'client';
  const isProtocol = Boolean(access?.isProtocolOnly);

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    setError('');
    try {
      const activeRole = role;
      const [bookingData, inquiryData, packData, eventsData] = await Promise.all([
        section === 'bookings'
          ? api.get(`/marketplace/bookings?role=${activeRole}`)
          : Promise.resolve({ bookings: [] }),
        section === 'quotes'
          ? api.get(`/marketplace/inquiries?role=${activeRole}`).catch((err: unknown) => {
              setError(err instanceof Error ? err.message : 'Impossible de charger les demandes.');
              return { inquiries: [] };
            })
          : Promise.resolve({ inquiries: [] }),
        section === 'bookings' && activeRole === 'organizer' && !isProtocol
          ? api.get('/marketplace/event-packs').catch(() => ({ packs: [] }))
          : Promise.resolve({ packs: [] }),
        api.get('/events').catch(() => ({ events: [] })),
      ]);
      setBookings(bookingData.bookings || []);
      setCommissionDueFc(bookingData.commissionDueFc || 0);
      setOnlinePaymentAvailable(Boolean(bookingData.onlinePaymentAvailable));
      setVendorBlockedDates(Array.isArray(bookingData.blockedDates) ? bookingData.blockedDates : []);
      setInquiries(inquiryData.inquiries || []);
      setPacks(Array.isArray(packData.packs) ? packData.packs : []);
      const eventRows = Array.isArray(eventsData) ? eventsData : eventsData.events || [];
      setOrgEvents(eventRows.map((row: { id: string; title: string }) => ({ id: row.id, title: row.title })));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Impossible de charger vos demandes.');
    } finally {
      setLoading(false);
    }
  }, [role, isProtocol, section]);

  useEffect(() => {
    if (tenant?.id) load();
    else setLoading(false);
  }, [tenant?.id, load]);

  // Temps réel : nouvelle demande, devis chiffré ou accepté, réservation confirmée ou annulée…
  // chaque changement notifié à l'autre partie met la liste à jour sans recharger la page.
  useRealtimeRefresh(
    (message) =>
      isNotificationOf(message, MARKETPLACE_REALTIME_TYPES)
      // Acompte ou commission payés / refusés : statut de paiement des réservations.
      || isPaymentChange(message, ['deposit', 'commission']),
    () => load({ silent: true }),
    { enabled: Boolean(tenant?.id) },
  );

  useEffect(() => {
    if (requestedRole === 'vendor' && canActAsVendor && role !== 'vendor') {
      setRole('vendor');
    } else if (requestedRole === 'organizer' && role !== 'organizer') {
      setRole('organizer');
    }
  }, [requestedRole, canActAsVendor, role]);

  useEffect(() => {
    if (section !== 'bookings') return;
    if (requestedTab === 'bookings' || requestedTab === 'packs' || requestedTab === 'favorites') {
      setTab(requestedTab);
    } else if (!requestedTab) {
      setTab('bookings');
    }
  }, [requestedTab, section]);

  /** Un seul changement d'URL pour le sens (reçues / envoyées) et la section (réservations, packs, favoris). */
  const selectView = (nextRole: 'vendor' | 'organizer', nextTab: HubTab) => {
    setRole(nextRole);
    setTab(nextTab);
    const params = new URLSearchParams(searchParams.toString());
    if (nextRole === 'vendor') params.set('role', 'vendor');
    else params.delete('role');
    if (nextTab === 'packs' || nextTab === 'favorites') params.set('tab', nextTab);
    else params.delete('tab');
    const qs = params.toString();
    router.replace(qs ? `${basePath}?${qs}` : basePath, { scroll: false });
  };

  const eventOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of orgEvents) map.set(row.id, row.title);
    for (const item of inquiries) {
      if (item.event?.id) map.set(item.event.id, item.event.title);
    }
    for (const item of bookings) {
      if (item.event?.id) map.set(item.event.id, item.event.title);
    }
    return Array.from(map, ([id, title]) => ({ id, title }));
  }, [orgEvents, inquiries, bookings]);

  const visibleInquiries = eventFilter === 'all'
    ? inquiries
    : inquiries.filter((item) => item.event?.id === eventFilter);
  const visibleBookings = eventFilter === 'all'
    ? bookings
    : bookings.filter((item) => item.event?.id === eventFilter);

  const setEventFilter = (id: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (!id || id === 'all') params.delete('event');
    else params.set('event', id);
    const qs = params.toString();
    router.replace(qs ? `${basePath}?${qs}` : basePath);
  };

  const openBookings = visibleBookings.filter((item) => item.status === 'REQUESTED' || item.status === 'ACCEPTED').length;

  useEffect(() => {
    if (!isProtocol) return;
    if (tab !== 'packs' && tab !== 'favorites') return;
    setTab('bookings');
    const params = new URLSearchParams(searchParams.toString());
    params.delete('tab');
    const qs = params.toString();
    router.replace(qs ? `${basePath}?${qs}` : basePath, { scroll: false });
  }, [isProtocol, tab, searchParams, router, basePath]);

  const listTab: HubTab = section === 'quotes' ? 'quotes' : 'bookings';
  const hasItems = tab === 'quotes' ? inquiries.length > 0 : tab === 'bookings' && bookings.length > 0;
  const showEventFilter = hasItems && eventOptions.length > 0;
  const showSavedTabs = section === 'bookings' && !isProtocol;

  type HubView = 'received' | 'sent' | 'packs' | 'favorites';
  const view: HubView = tab === 'packs' || tab === 'favorites' ? tab : role === 'vendor' ? 'received' : 'sent';
  const listCount = tab === 'bookings' && openBookings > 0 ? openBookings : null;
  const viewTabs: Array<UnderlineTab<HubView>> = [
    ...(canActAsVendor
      ? [{ id: 'received' as const, label: section === 'quotes' ? 'Reçus' : 'Reçues', count: role === 'vendor' ? listCount : null }]
      : []),
    ...(canActAsVendor || showSavedTabs
      ? [{
          id: 'sent' as const,
          label: canActAsVendor ? (section === 'quotes' ? 'Envoyés' : 'Envoyées') : 'Réservations',
          count: role === 'organizer' ? listCount : null,
        }]
      : []),
    ...(showSavedTabs
      ? [
          { id: 'packs' as const, label: 'Packs', count: packs.length },
          { id: 'favorites' as const, label: 'Favoris', count: favorites.items.length },
        ]
      : []),
  ];

  const eventSelect = showEventFilter ? (
    <select
      value={eventFilter}
      onChange={(e) => setEventFilter(e.target.value)}
      aria-label="Filtrer par événement"
      className="h-10 w-full max-w-64 rounded-[var(--radius-button)] border border-border bg-surface px-3 text-sm text-foreground transition focus:outline-hidden focus:ring-2 focus:ring-primary focus:border-transparent"
    >
      <option value="all">Tous les événements</option>
      {eventOptions.map((event) => (
        <option key={event.id} value={event.id}>{event.title}</option>
      ))}
    </select>
  ) : null;

  return (
    <div className="space-y-5 w-full">
      {viewTabs.length > 1 ? (
        <UnderlineTabs
          ariaLabel={section === 'quotes' ? 'Demandes de devis' : 'Réservations'}
          tabs={viewTabs}
          value={view}
          onChange={(next) => {
            if (next === 'received') selectView('vendor', listTab);
            else if (next === 'sent') selectView('organizer', listTab);
            else selectView('organizer', next);
          }}
          action={eventSelect}
        />
      ) : eventSelect ? (
        <div className="flex justify-end">{eventSelect}</div>
      ) : null}

      {error && <Alert variant="error">{error}</Alert>}

      {loading ? (
        <div className="flex items-center justify-center py-16 text-muted">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
      ) : tab === 'quotes' ? (
        <MarketplaceInquiriesPanel
          inquiries={visibleInquiries}
          organizerView={role === 'organizer'}
          onChanged={load}
          highlightInquiryId={highlightInquiryId}
        />
      ) : tab === 'bookings' ? (
        <MarketplaceBookingsPanel
          bookings={visibleBookings}
          commissionDueFc={role === 'vendor' ? commissionDueFc : 0}
          onlinePaymentAvailable={role === 'vendor' && onlinePaymentAvailable}
          onChanged={load}
          organizerView={role === 'organizer'}
          highlightBookingId={highlightBookingId}
          vendorBlockedDates={role === 'vendor' ? vendorBlockedDates : []}
        />
      ) : tab === 'packs' ? (
        packs.length === 0 ? (
          <EmptyState
            icon={<Bookmark className="w-5 h-5" />}
            title="Aucun pack enregistré"
            description="Enregistrez une sélection depuis le catalogue."
            action={
              <Link href="/dashboard/catalogue?hub=plan">
                <Button size="sm">Préparer un pack</Button>
              </Link>
            }
          />
        ) : (
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {packs.map((pack) => (
              <li key={pack.id}>
                <Card interactive className="space-y-2">
                  <p className="text-xs font-semibold text-muted">
                    {eventTypeLabel(pack.eventType)}
                    {pack.city ? ` · ${pack.city}` : ''}
                  </p>
                  <h3 className="text-sm font-semibold tracking-tight">{pack.name}</h3>
                  <p className="text-xs text-muted">
                    {formatFc(pack.totalFc)}
                    {pack.venue ? ` · ${pack.venue.title}` : ''}
                    {pack.services.length ? ` · ${pack.services.length} fiche${pack.services.length > 1 ? 's' : ''}` : ''}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Link href="/dashboard/catalogue?hub=plan" className="text-xs font-semibold text-primary hover:underline">
                      Ouvrir dans le catalogue
                    </Link>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )
      ) : favorites.items.length === 0 ? (
        <EmptyState
          icon={<Heart className="w-5 h-5" />}
          title="Aucun favori"
          description="Enregistrez une fiche depuis le marketplace."
          action={
            <Link href="/dashboard/catalogue">
              <Button size="sm">Parcourir le marketplace</Button>
            </Link>
          }
        />
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {favorites.items.map((item) => {
            const href =
              item.href
              || (item.kind === 'venue'
                ? dashboardVenueHref(item.slug)
                : dashboardServiceHref(item.slug, item.category));
            return (
              <li key={`${item.kind}:${item.slug}`}>
                <Card className="flex items-center gap-3">
                  <Link
                    href={href}
                    className="flex items-center gap-3 min-w-0 flex-1"
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      rememberCurrentCatalogueList();
                    }}
                  >
                    <div className="w-12 h-12 rounded-[var(--radius-card)] overflow-hidden bg-surface-muted shrink-0">
                      {item.coverUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={item.coverUrl} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-muted">
                          {item.kind === 'venue' ? <Store className="w-4 h-4" /> : <Inbox className="w-4 h-4" />}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className={cn(
                        'text-xs font-semibold ',
                        item.kind === 'venue'
                          ? 'text-primary'
                          : isServiceRentalCategory(item.category)
                            ? 'text-cyan-700 dark:text-cyan-400'
                            : 'text-[color:var(--festive-accent)]',
                      )}>
                        {item.kind === 'venue' ? 'Salle' : item.kind === 'event' ? `Événement${item.categoryLabel ? ` · ${item.categoryLabel}` : ''}` : item.categoryLabel || (isServiceRentalCategory(item.category) ? 'Matériel' : 'Prestataire')}
                      </p>
                      <p className="text-sm font-semibold truncate">{item.title}</p>
                      <p className="text-xs text-muted truncate">
                        {[item.orgName, item.location, item.priceFromFc != null ? formatFc(item.priceFromFc) : 'Sur devis'].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                  </Link>
                  <button
                    type="button"
                    aria-label="Retirer des favoris"
                    className="shrink-0 min-h-10 min-w-10 inline-flex items-center justify-center rounded-xl border border-border text-muted hover:text-rose-600 hover:border-rose-300"
                    onClick={() => void favorites.toggleFavorite(item.kind, item.slug)}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

    </div>
  );
}
