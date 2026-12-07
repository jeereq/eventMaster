'use client';
import { useMessagingChannels } from '@/hooks/useMessagingChannels';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { Alert, Button, Input } from '@/components/ui';
import { formatFc } from '@/config/landingPricing';
import { formatQueueEta, useSalesQueue } from '@/lib/salesQueue';
import { seatZoneSummaries, seatsInZone, shouldPickZoneFirst } from '@/lib/seatZoneStep';
import { Ticket, Plus, Minus, X, Check, Users, Loader2, Heart } from '@/components/icons';
import { cn } from '@/lib/cn';
import { SEGMENTED_TRACK, segmentedItem } from '@/components/ui/segmented';
import ClientAuthChoice from '@/components/ClientAuthChoice';
import { eventPublicHref } from '@/lib/safeAppPath';
import type { PublicEventCard } from '@/lib/marketplace';
import { resolveLightingFromProgram, normalizeEventProgram } from '@/lib/eventProgram';
import { lightingPresetLabels } from '@/lib/roomRenderQuality';
import { normalizeTicketPricingMode, sortPricingZones, zoneSoldOut, type PricingZone } from '@/lib/ticketPricing';
import TicketPricingGrid from '@/components/TicketPricingGrid';
import { resolveBlueprintWalls } from '@/lib/roomLayoutUtils';
import { formatCheckoutSeatLabel, isStandaloneChairPlan } from '@/lib/seatSelectionLayout';
import SeatSelectionPlanCanvas, { type SeatSelectionPlanCanvasProps } from '@/components/SeatSelectionPlanCanvas';
import SeatSelection3DViewer from '@/components/SeatSelection3DViewer';
import { PlanViewToggle, type PlanViewMode } from '@/components/PlanViewChrome';
import PaymentAccountPicker from '@/components/PaymentAccountPicker';
import PaymentPendingView from '@/components/PaymentPendingView';
import DonationCurrencyToggle from '@/components/donations/DonationCurrencyToggle';
import { donationWording } from '@/lib/donationsAccess';
import {
  fcToUsd,
  formatDonationAmount,
  formatDonationTotals,
  parseDonationInput,
  resolveDonationOptions,
  sanitizeDonationInput,
  type DonationCurrency,
} from '@/lib/donationCurrency';
import {
  clearPendingTicketPayment,
  readPendingTicketPayment,
  writePendingTicketPayment,
} from '@/lib/pendingTicketPayment';
import type { FlexPayChargeCurrency } from '@/lib/flexPayCurrency';
import { eventFixedCharge, formatEventPrice, parseEventCurrency } from '@/lib/eventCurrency';
import { isOpenSpace } from '@/lib/roomPlots';
import type { FlexPayMobileOperatorId } from '@/lib/flexPayOperators';

type SeatRow = {
  tableId: string;
  tableName: string;
  seatIndex: number;
  available: boolean;
  x: number;
  y: number;
  shape: string;
  capacity: number;
  priceFc: number;
  pricingZoneId: string | null;
  pricingZoneName: string | null;
  rowMeta?: {
    tier?: number;
    curve?: number;
    elevationM?: number;
    aisleSplit?: boolean;
    aisleWidthPct?: number;
    focusX?: number;
    focusY?: number;
    seatCodes?: string[];
  } | null;
  chairMeta?: { standalone?: boolean; rotation?: number; isPmr?: boolean } | null;
  /** Rotation de la table / rangée (degrés, convention de la vue 3D). */
  rotation?: number | null;
  isPmr?: boolean;
  seatCode?: string | null;
};

type SeatInventoryMeta = {
  fixtures: unknown[];
  roomOutline: unknown;
  roomThemeId: string | null;
  floorType: string | null;
  floorImageUrl: string | null;
  pricingZones?: unknown[];
  roomLayoutBlueprint?: any;
  roomType?: string | null;
};

const ZONE_COLOR_FALLBACK = 'var(--festive-accent)';
const FALLBACK_TICKETS_PER_CHECKOUT = 50;

export default function EventTicketCheckoutForm({
  event,
  onPaymentActivityChange,
}: {
  event: PublicEventCard;
  onPaymentActivityChange?: (active: boolean) => void;
}) {
  const messaging = useMessagingChannels();
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const { user, token, loading: authLoading } = useAuth();
  const slug = event.slug || '';
  const queue = useSalesQueue(slug, Boolean(event.salesQueue));
  const nextPath = pathname || eventPublicHref(slug);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [buyerName, setBuyerName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [seats, setSeats] = useState<SeatRow[]>([]);
  const [planMeta, setPlanMeta] = useState<SeatInventoryMeta | null>(null);
  const [selectedSeats, setSelectedSeats] = useState<Array<{ tableId: string; seatIndex: number }>>([]);
  const [selectedZoneId, setSelectedZoneId] = useState('');
  const [activeTableId, setActiveTableId] = useState<string | null>(null);
  /** Grande salle : zone choisie avant d'afficher les sièges (null = pas encore choisie). */
  const [seatZoneId, setSeatZoneId] = useState<string | null>(null);
  const [seatsLoading, setSeatsLoading] = useState(false);
  const [planViewMode, setPlanViewMode] = useState<PlanViewMode>('3d');
  const [pendingOrder, setPendingOrder] = useState<{
    orderId: string;
    method: 'card' | 'mobile';
  } | null>(null);
  const [paidResult, setPaidResult] = useState<{ rsvpUrl?: string } | null>(null);

  const pricingMode = normalizeTicketPricingMode(event.ticketPricingMode);
  const zonePricing = pricingMode === 'by_zone';
  const seatMode = Boolean(event.seatSelectionEnabled);
  const pricingZones = event.pricingZones ?? [];
  const maxQuantity = useMemo(() => {
    const ownerLimit = event.ticketsPerBuyerLimit;
    const personalCap =
      ownerLimit != null && ownerLimit > 0 ? ownerLimit : FALLBACK_TICKETS_PER_CHECKOUT;
    const inventoryCap = event.ticketsRemaining != null ? event.ticketsRemaining : personalCap;
    return Math.max(1, Math.min(personalCap, inventoryCap, FALLBACK_TICKETS_PER_CHECKOUT));
  }, [event.ticketsPerBuyerLimit, event.ticketsRemaining]);

  const planWalls = useMemo(() => {
    if (planMeta?.roomLayoutBlueprint) {
      // Espace ouvert (plein air) : pas de murs sur le plan.
      if (isOpenSpace(planMeta.roomLayoutBlueprint.metadata)) return [];
      return resolveBlueprintWalls(planMeta.roomLayoutBlueprint);
    }
    return [];
  }, [planMeta?.roomLayoutBlueprint]);

  const planCanvasWidthM = planMeta?.roomLayoutBlueprint?.canvas?.widthM ?? 20;
  const planCanvasHeightM = planMeta?.roomLayoutBlueprint?.canvas?.heightM ?? 16;

  const programHint = useMemo(() => {
    const lighting = resolveLightingFromProgram(
      normalizeEventProgram(event.eventProgram),
      new Date(),
      event.date,
    );
    return lightingPresetLabels[lighting];
  }, [event.eventProgram, event.date]);

  useEffect(() => {
    if (!user) return;
    setBuyerName((prev) => prev || user.name || '');
    setBuyerPhone((prev) => prev || user.phone || '');
  }, [user]);

  useEffect(() => {
    const stored = readPendingTicketPayment(slug);
    const queryOrder = search.get('order');
    const paused = search.get('payment') === 'paused' || search.get('canceled') === '1' || search.get('declined') === '1';
    if (stored) {
      setPendingOrder({ orderId: stored.orderId, method: stored.method });
      return;
    }
    if (paused && queryOrder) {
      const method = search.get('method') === 'card' ? 'card' : 'mobile';
      setPendingOrder({ orderId: queryOrder, method });
      writePendingTicketPayment({ orderId: queryOrder, slug, method, eventTitle: event.title });
    }
  }, [slug, search, event.title]);

  useEffect(() => {
    onPaymentActivityChange?.(Boolean(pendingOrder) && !paidResult);
  }, [pendingOrder, paidResult, onPaymentActivityChange]);

  // Synchronisation et présélection de la zone tarifaire (ordre de prix croissant par défaut)
  useEffect(() => {
    if (!zonePricing || seatMode || pricingZones.length === 0) return;
    const zoneQuery = search.get('zone');
    if (zoneQuery && pricingZones.some((z) => z.id === zoneQuery && !zoneSoldOut(z))) {
      setSelectedZoneId(zoneQuery);
      return;
    }
    const current = pricingZones.find((z) => z.id === selectedZoneId);
    if (!selectedZoneId || (current && zoneSoldOut(current))) {
      const sorted = sortPricingZones(pricingZones, 'asc').filter((z) => !zoneSoldOut(z));
      if (sorted.length > 0) {
        setSelectedZoneId(sorted[0].id);
      }
    }
  }, [zonePricing, seatMode, pricingZones, search, selectedZoneId]);

  useEffect(() => {
    const handleSelectZoneEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ zoneId: string }>).detail;
      if (detail?.zoneId && pricingZones.some((z) => z.id === detail.zoneId)) {
        setSelectedZoneId(detail.zoneId);
      }
    };
    window.addEventListener('em-select-ticket-zone', handleSelectZoneEvent);
    return () => window.removeEventListener('em-select-ticket-zone', handleSelectZoneEvent);
  }, [pricingZones]);

  const reloadSeats = React.useCallback(async () => {
    if (!seatMode || !slug) return;
    try {
      const data = await api.get(`/public/events/${slug}/seats`);
      setSeats(Array.isArray(data.seats) ? data.seats : []);
      setPlanMeta({
        fixtures: Array.isArray(data.fixtures) ? data.fixtures : [],
        roomOutline: data.roomOutline ?? null,
        roomThemeId: data.roomThemeId ?? null,
        floorType: data.floorType ?? null,
        floorImageUrl: data.floorImageUrl ?? null,
        pricingZones: Array.isArray(data.pricingZones) ? data.pricingZones : [],
        roomLayoutBlueprint: data.roomLayoutBlueprint ?? null,
        roomType: data.roomType ?? null,
      });
    } catch {
      // Ignorer
    }
  }, [seatMode, slug]);

  useEffect(() => {
    if (!seatMode || !slug) return;
    let cancelled = false;
    setSeatsLoading(true);
    api.get(`/public/events/${slug}/seats`)
      .then((data) => {
        if (cancelled) return;
        setSeats(Array.isArray(data.seats) ? data.seats : []);
        setPlanMeta({
          fixtures: Array.isArray(data.fixtures) ? data.fixtures : [],
          roomOutline: data.roomOutline ?? null,
          roomThemeId: data.roomThemeId ?? null,
          floorType: data.floorType ?? null,
          floorImageUrl: data.floorImageUrl ?? null,
          pricingZones: Array.isArray(data.pricingZones) ? data.pricingZones : [],
          roomLayoutBlueprint: data.roomLayoutBlueprint ?? null,
          roomType: data.roomType ?? null,
        });
      })
      .catch(() => {
        if (!cancelled) setError('Impossible de charger les places disponibles.');
      })
      .finally(() => {
        if (!cancelled) setSeatsLoading(false);
      });
    return () => { cancelled = true; };
  }, [seatMode, slug]);

  const tables = useMemo(() => {
    const map = new Map<string, { name: string; seats: SeatRow[] }>();
    for (const s of seats) {
      const cur = map.get(s.tableId) ?? { name: s.tableName, seats: [] };
      cur.seats.push(s);
      map.set(s.tableId, cur);
    }
    return [...map.entries()];
  }, [seats]);

  const toggleSeat = (tableId: string, seatIndex: number) => {
    setSelectedSeats((prev) => {
      const exists = prev.some((s) => s.tableId === tableId && s.seatIndex === seatIndex);
      if (exists) {
        return prev.filter((s) => !(s.tableId === tableId && s.seatIndex === seatIndex));
      }
      if (prev.length >= maxQuantity) {
        setError(
          event.ticketsPerBuyerLimit
            ? `L’organisateur autorise au plus ${event.ticketsPerBuyerLimit} billet${event.ticketsPerBuyerLimit > 1 ? 's' : ''} par personne.`
            : `Vous pouvez sélectionner au maximum ${maxQuantity} place${maxQuantity > 1 ? 's' : ''} à la fois.`,
        );
        return prev;
      }
      setError('');
      return [...prev, { tableId, seatIndex }];
    });
  };

  const removeSeat = (tableId: string, seatIndex: number) => {
    setSelectedSeats((prev) => prev.filter((s) => !(s.tableId === tableId && s.seatIndex === seatIndex)));
  };

  const selectedSeatObjects = useMemo(() => {
    return selectedSeats
      .map((sel) => seats.find((s) => s.tableId === sel.tableId && s.seatIndex === sel.seatIndex))
      .filter((s): s is SeatRow => Boolean(s));
  }, [seats, selectedSeats]);

  const zoneStep = useMemo(() => shouldPickZoneFirst(seats), [seats]);
  const seatZones = useMemo(
    () => (zoneStep ? seatZoneSummaries(seats, pricingZones) : []),
    [zoneStep, seats, pricingZones],
  );
  const activeSeatZone = zoneStep ? seatZones.find((z) => z.zoneId === seatZoneId) ?? null : null;
  const visibleSeats = useMemo(
    () => (zoneStep ? seatsInZone(seats, activeSeatZone?.zoneId ?? null) : seats),
    [zoneStep, seats, activeSeatZone],
  );
  const pickingZone = zoneStep && !activeSeatZone;
  // Séance de cinéma : les places déjà réservées disparaissent du plan 2D et de la salle 3D.
  const hideTakenSeats = Boolean(event.film);

  const selectedZone = useMemo(
    () => pricingZones.find((z) => z.id === selectedZoneId) ?? null,
    [pricingZones, selectedZoneId],
  );

  const totalFc = useMemo(() => {
    if (seatMode) {
      return selectedSeatObjects.reduce(
        (acc, s) => acc + (s.priceFc > 0 ? s.priceFc : Math.max(0, event.ticketPriceFc)),
        0,
      );
    }
    if (zonePricing && selectedZone) {
      return selectedZone.priceFc * quantity;
    }
    if (zonePricing && event.priceFromFc) {
      return event.priceFromFc * quantity;
    }
    return Math.max(0, event.ticketPriceFc) * quantity;
  }, [seatMode, selectedSeatObjects, zonePricing, selectedZone, quantity, event.priceFromFc, event.ticketPriceFc]);

  const zoneColorById = useMemo(() => {
    const map = new Map<string, string>();
    for (const z of pricingZones) {
      if (z.color) map.set(z.id, z.color);
    }
    return map;
  }, [pricingZones]);

  // Devise imposée par l'organisateur : prix, billets et dons uniquement dans celle-ci.
  const imposedCurrency = parseEventCurrency(event.currency);
  const eventRate = event.usdExchangeRateCdf || event.donations?.usdExchangeRateCdf || 0;
  const fmtPrice = (amountFc: number) =>
    imposedCurrency ? formatEventPrice(amountFc, imposedCurrency, eventRate) : formatFc(amountFc);

  const [paymentMethod, setPaymentMethod] = useState<'card' | 'mobile'>('mobile');
  const [currency, setCurrency] = useState<FlexPayChargeCurrency>(imposedCurrency ?? 'CDF');
  const [mmPhone, setMmPhone] = useState('');
  const [operator, setOperator] = useState<FlexPayMobileOperatorId>('orange');

  const donationsConfig = event.donations;
  const hasDonations = Boolean(donationsConfig?.enabled);
  // Nom choisi par l'organisateur (« Cadeau des mariés »…) à la place de « don ».
  const donationTexts = donationWording(donationsConfig?.label);
  const [checkoutTab, setCheckoutTab] = useState<'ticket' | 'donation'>(
    hasDonations && !event.ticketingEnabled ? 'donation' : 'ticket',
  );

  const [donationCurrency, setDonationCurrency] = useState<DonationCurrency>(imposedCurrency ?? 'CDF');
  const donationOptions = resolveDonationOptions(donationsConfig, donationCurrency);
  const donationRate = donationsConfig?.usdExchangeRateCdf || 0;
  const fmtDonation = (amount: number) => formatDonationAmount(amount, donationCurrency);
  const defaultDonationAmt = donationOptions.suggested[0] || donationOptions.min || 5000;
  const [donationAmountInput, setDonationAmountInput] = useState(String(defaultDonationAmt));
  const [isAnonymousDonation, setIsAnonymousDonation] = useState(false);
  const [donationNote, setDonationNote] = useState('');
  const effectiveDonationAmount = Math.max(0, parseDonationInput(donationAmountInput, donationCurrency));
  const changeDonationCurrency = (next: DonationCurrency) => {
    if (next === donationCurrency || imposedCurrency) return;
    const opts = resolveDonationOptions(donationsConfig, next);
    setDonationCurrency(next);
    setDonationAmountInput(String(opts.suggested[0] || opts.min));
    setError('');
  };

  const submitDonation = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const cleanBuyerName = isAnonymousDonation ? 'Donateur anonyme' : buyerName.trim();
      const cleanBuyerPhone = buyerPhone.trim().replace(/\s+/g, '');
      const rawMobilePhone = (mmPhone.trim() || buyerPhone.trim()).replace(/\s+/g, '').replace(/^\+/, '');
      const parsedAmount = effectiveDonationAmount;
      const minAmount = donationOptions.min;

      if (!isAnonymousDonation && !cleanBuyerName) {
        setError(donationTexts.custom ? 'Veuillez renseigner votre nom pour le reçu.' : 'Veuillez renseigner votre nom pour le reçu de don.');
        setBusy(false);
        return;
      }
      if (!cleanBuyerPhone) {
        setError(messaging.whatsapp ? 'Veuillez renseigner votre numéro de téléphone ou WhatsApp.' : 'Veuillez renseigner votre numéro de téléphone.');
        setBusy(false);
        return;
      }
      if (!Number.isFinite(parsedAmount) || parsedAmount < minAmount) {
        setError(`Le montant minimum ${donationTexts.custom ? `(${donationTexts.custom})` : 'du don'} est de ${fmtDonation(minAmount)}.`);
        setBusy(false);
        return;
      }
      if (paymentMethod === 'mobile' && !rawMobilePhone) {
        setError('Indiquez un numéro Mobile Money valide (ex: 24389XXXXXXX).');
        setBusy(false);
        return;
      }

      const data = await api.post(`/public/events/${slug}/checkout`, {
        isDonation: true,
        currency: donationCurrency,
        amount: parsedAmount,
        isAnonymous: isAnonymousDonation,
        donationNote: donationNote.trim() || undefined,
        buyerName: cleanBuyerName,
        buyerPhone: cleanBuyerPhone,
        paymentMethod,
        ...(paymentMethod === 'mobile' ? { phone: rawMobilePhone, operator } : {}),
      });

      if (data.checkoutUrl) {
        if (data.orderId) {
          writePendingTicketPayment({
            orderId: data.orderId,
            slug,
            method: 'card',
            eventTitle: `${donationTexts.name} : ${event.title}`,
          });
          setPendingOrder({ orderId: data.orderId, method: 'card' });
        }
        window.location.href = data.checkoutUrl;
        return;
      }
      const isFlex =
        data.provider === 'flexpay_mobile' || data.provider === 'flexpay_card';
      if (isFlex && data.orderId && !data.rsvpUrl) {
        const method = data.provider === 'flexpay_card' ? 'card' : 'mobile';
        writePendingTicketPayment({
          orderId: data.orderId,
          slug,
          method,
          eventTitle: `${donationTexts.name} : ${event.title}`,
        });
        setPendingOrder({ orderId: data.orderId, method });
        return;
      }
      const rsvp = data.rsvpUrl ? `&rsvp=${encodeURIComponent(data.rsvpUrl)}` : '';
      router.push(
        `${eventPublicHref(slug)}/succes?order=${data.orderId || ''}${rsvp}`,
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Impossible d’enregistrer le don.');
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const cleanBuyerName = buyerName.trim();
      const cleanBuyerPhone = buyerPhone.trim().replace(/\s+/g, '');
      const rawMobilePhone = (mmPhone.trim() || buyerPhone.trim()).replace(/\s+/g, '').replace(/^\+/, '');

      if (!cleanBuyerName) {
        setError('Veuillez renseigner votre nom complet.');
        setBusy(false);
        return;
      }
      if (!cleanBuyerPhone) {
        setError(messaging.whatsapp ? 'Veuillez renseigner votre numéro de téléphone ou WhatsApp.' : 'Veuillez renseigner votre numéro de téléphone.');
        setBusy(false);
        return;
      }
      if (seatMode && selectedSeats.length === 0) {
        setError('Sélectionnez au moins une place sur le plan.');
        setBusy(false);
        return;
      }
      if (zonePricing && !seatMode && !selectedZoneId) {
        setError('Choisissez une zone tarifaire.');
        setBusy(false);
        return;
      }
      if (event.paid && paymentMethod === 'mobile' && !rawMobilePhone) {
        setError('Indiquez un numéro Mobile Money valide (ex: 24389XXXXXXX).');
        setBusy(false);
        return;
      }

      // Règle d'or : vérifier la disponibilité des places en temps réel AVANT d'initier le paiement
      if (seatMode && selectedSeats.length > 0) {
        try {
          const check = await api.post(`/public/events/${slug}/check-seats`, {
            seats: selectedSeats,
          });
          if (check && check.allAvailable === false) {
            setError(
              'Une ou plusieurs places sélectionnées viennent d’être réservées par un autre participant. Le plan a été actualisé.',
            );
            await reloadSeats();
            if (Array.isArray(check.unavailable)) {
              const unavailKeys = new Set(check.unavailable.map((u: any) => `${u.tableId}:${u.seatIndex}`));
              setSelectedSeats((prev) => prev.filter((s) => !unavailKeys.has(`${s.tableId}:${s.seatIndex}`)));
            }
            setBusy(false);
            return;
          }
        } catch {
          // Si le pre-check échoue, le backend re-vérifie strictement avant de créer la commande
        }
      }

      const data = await api.post(`/public/events/${slug}/checkout`, {
        buyerName: cleanBuyerName,
        buyerPhone: cleanBuyerPhone,
        quantity: seatMode ? selectedSeats.length : quantity,
        ...(event.paid ? { paymentMethod } : {}),
        ...(event.paid && paymentMethod === 'mobile'
          ? { phone: rawMobilePhone, operator, currency }
          : {}),
        ...(seatMode && selectedSeats.length > 0 ? { seats: selectedSeats } : {}),
        ...(zonePricing && !seatMode && selectedZoneId ? { pricingZoneId: selectedZoneId } : {}),
        ...(queue.ticket ? { queueTicket: queue.ticket } : {}),
      });
      if (data.checkoutUrl) {
        if (data.orderId) {
          writePendingTicketPayment({
            orderId: data.orderId,
            slug,
            method: 'card',
            eventTitle: event.title,
          });
          setPendingOrder({ orderId: data.orderId, method: 'card' });
        }
        window.location.href = data.checkoutUrl;
        return;
      }
      const isFlex =
        data.provider === 'flexpay_mobile' || data.provider === 'flexpay_card';
      if (isFlex && data.orderId && !data.rsvpUrl) {
        const method = data.provider === 'flexpay_card' ? 'card' : 'mobile';
        writePendingTicketPayment({
          orderId: data.orderId,
          slug,
          method,
          eventTitle: event.title,
        });
        setPendingOrder({ orderId: data.orderId, method });
        return;
      }
      const rsvp = data.rsvpUrl ? `&rsvp=${encodeURIComponent(data.rsvpUrl)}` : '';
      router.push(
        `${eventPublicHref(slug)}/succes?order=${data.orderId || ''}${rsvp}`,
      );
    } catch (err: unknown) {
      void reloadSeats();
      if ((err as { data?: { code?: string } } | null)?.data?.code === 'SALES_QUEUE') queue.rejoin();
      setError(err instanceof Error ? err.message : 'Inscription impossible.');
    } finally {
      setBusy(false);
    }
  };

  const pollPending = async () => {
    if (!pendingOrder) return { status: 'error' as const, message: 'Commande manquante.' };
    const data = await api.get(`/public/payments/flexpay/orders/${pendingOrder.orderId}/verify`);
    if (data.paid) {
      clearPendingTicketPayment(pendingOrder.orderId);
      setPaidResult({ rsvpUrl: data.rsvpUrl || '' });
      return { status: 'paid' as const };
    }
    if (data.status === 'failed') {
      return { status: 'failed' as const, message: data.message || 'Le paiement a échoué ou a été refusé.' };
    }
    return { status: 'pending' as const, message: data.message || 'En attente de confirmation FlexPay…' };
  };

  const retryPending = async () => {
    if (!pendingOrder) return;
    const phone = (mmPhone.trim() || buyerPhone.trim()).replace(/\s+/g, '').replace(/^\+/, '');
    const data = await api.post(`/public/payments/flexpay/orders/${pendingOrder.orderId}/retry`, {
      paymentMethod: pendingOrder.method,
      ...(pendingOrder.method === 'mobile' ? { phone, operator, currency } : {}),
    });
    if (data.checkoutUrl) {
      window.location.href = data.checkoutUrl;
    }
  };

  const cancelPending = async () => {
    if (!pendingOrder) return;
    await api.post(`/public/payments/flexpay/orders/${pendingOrder.orderId}/cancel`, {});
    clearPendingTicketPayment(pendingOrder.orderId);
    setPendingOrder(null);
    setError('Commande annulée. Vous pouvez en créer une nouvelle.');
  };

  const showAuthChoice = !authLoading && !token;

  return (
    <div className="border border-border rounded-[var(--radius-card)] p-4 sm:p-5 bg-surface space-y-3.5">
      {/* Switcher Billets / Don si les deux sont disponibles */}
      {hasDonations && (event.ticketingEnabled || !event.paid) && (
        <div
          role="tablist"
          aria-label="Mode de contribution"
          className={cn('grid grid-cols-2', SEGMENTED_TRACK)}
        >
          <button
            type="button"
            role="tab"
            id="checkout-tab-ticket"
            aria-selected={checkoutTab === 'ticket'}
            aria-controls="checkout-panel-ticket"
            onClick={() => setCheckoutTab('ticket')}
            className={segmentedItem(checkoutTab === 'ticket', 'px-2 text-xs sm:text-sm flex items-center justify-center gap-1.5')}
          >
            <Ticket className="w-3.5 h-3.5 text-primary" />
            <span>Billets & Accès</span>
          </button>
          <button
            type="button"
            role="tab"
            id="checkout-tab-donation"
            aria-selected={checkoutTab === 'donation'}
            aria-controls="checkout-panel-donation"
            onClick={() => setCheckoutTab('donation')}
            className={segmentedItem(
              checkoutTab === 'donation',
              cn('px-2 text-xs sm:text-sm flex items-center justify-center gap-1.5', checkoutTab === 'donation' && 'text-rose-700 dark:text-rose-400'),
            )}
          >
            <Heart className="w-3.5 h-3.5 fill-rose-500/20 text-rose-500" />
            <span>{donationTexts.custom || 'Faire un don libre'}</span>
          </button>
        </div>
      )}

      {/* Titre selon le tab actif */}
      {checkoutTab === 'donation' ? (
        <h2 className="text-sm font-semibold text-foreground inline-flex items-center gap-2">
          <Heart className="w-4 h-4 text-rose-500 fill-rose-500/20" />
          {donationTexts.custom ? `${donationTexts.custom} · montant libre` : 'Faire un don solidaire à montant libre'}
        </h2>
      ) : (
        <h2 className="text-sm font-semibold text-foreground inline-flex items-center gap-2">
          <Ticket className="w-4 h-4" />
          {event.paid ? 'Acheter un billet' : 'S’inscrire'}
        </h2>
      )}

      {checkoutTab === 'ticket' && zonePricing && event.priceFromFc != null && (
        <p className="text-xs text-muted">
          Tarifs à partir de {fmtPrice(event.priceFromFc)}
          {pricingZones.length > 0 && (
            <span className="ml-1">
              ({pricingZones.map((z) => `${z.name} ${fmtPrice(z.priceFc)}`).join(' · ')})
            </span>
          )}
        </p>
      )}
      {checkoutTab === 'ticket' && programHint && (
        <p className="text-xs text-muted">Ambiance programme actuelle : {programHint}</p>
      )}
      {(search.get('canceled') || search.get('payment') === 'paused') && !pendingOrder && (
        <Alert variant="info">
          Paiement interrompu. La commande reste ouverte quelques heures : vous pouvez la reprendre ou en créer une nouvelle.
        </Alert>
      )}
      {search.get('declined') && (
        <Alert variant="error">Le paiement a été refusé par l’opérateur. Relancez ou changez de moyen.</Alert>
      )}
      {error && <Alert variant="error">{error}</Alert>}
      {paidResult ? (
        <div className="space-y-3">
          <Alert variant="success">Paiement confirmé. Votre réservation est validée.</Alert>
          {paidResult.rsvpUrl ? (
            <Link href={paidResult.rsvpUrl} className="inline-flex">
              <Button type="button">Ouvrir mon espace invité</Button>
            </Link>
          ) : (
            <Link href="/dashboard/tickets" className="inline-flex">
              <Button type="button">Voir mes billets</Button>
            </Link>
          )}
        </div>
      ) : pendingOrder ? (
        <PaymentPendingView
          realtimePayment={{ kind: 'ticket', id: pendingOrder.orderId }}
          method={pendingOrder.method}
          title="Paiement en cours"
          description={
            pendingOrder.method === 'mobile'
              ? 'Validez la demande sur votre téléphone. Fermer cette fenêtre ne l’annule pas.'
              : 'Terminez le paiement chez FlexPay, ou reprenez-le ici si vous avez fermé la page.'
          }
          onPoll={pollPending}
          onRetry={retryPending}
          onCancelPayment={cancelPending}
          onPaid={() => {
            /* pollPending already sets paidResult */
          }}
        />
      ) : showAuthChoice ? (
        <ClientAuthChoice
          nextPath={nextPath}
          description="Un compte est requis pour réserver une place ou effectuer un don. Après connexion, vous revenez à cette fiche."
        />
      ) : checkoutTab === 'donation' ? (
        <div
          id="checkout-panel-donation"
          role="tabpanel"
          aria-labelledby="checkout-tab-donation"
          className="space-y-4"
        >
          {/* Cause soutenue */}
          {donationsConfig?.cause && (
            <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-3 space-y-1">
              <span className="text-xs font-bold text-rose-600 dark:text-rose-400 block">
                Cause soutenue
              </span>
              <p className="text-xs text-foreground leading-relaxed">{donationsConfig.cause}</p>
            </div>
          )}

          {/* Jauge de collecte */}
          {donationsConfig && (
            <div className="rounded-xl border border-border bg-surface-muted/50 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-foreground flex items-center gap-1.5">
                  <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-500/30" />
                  {fmtPrice(donationsConfig.collectedAmountFc || 0)} récoltés
                </span>
                {donationsConfig.targetAmountFc ? (
                  <span className="text-muted font-medium text-right">
                    Objectif : {fmtPrice(donationsConfig.targetAmountFc)}
                    {donationRate > 0 && !imposedCurrency ? ` ≈ ${formatDonationAmount(fcToUsd(donationsConfig.targetAmountFc, donationRate), 'USD')}` : ''} (
                    {Math.min(
                      100,
                      Math.round(
                        ((donationsConfig.collectedAmountFc || 0) / donationsConfig.targetAmountFc) * 100,
                      ),
                    )}
                    %)
                  </span>
                ) : (
                  <span className="text-muted text-xs">
                    {donationsConfig.donorsCount || 0} {donationTexts.custom ? 'contribution' : 'donateur'}
                    {(donationsConfig.donorsCount || 0) > 1 ? 's' : ''}
                  </span>
                )}
              </div>

              {donationsConfig.targetAmountFc && (
                <div
                  role="progressbar"
                  aria-label="Progression de la collecte de dons"
                  aria-valuenow={donationsConfig.collectedAmountFc || 0}
                  aria-valuemin={0}
                  aria-valuemax={donationsConfig.targetAmountFc}
                  aria-valuetext={`${fmtPrice(donationsConfig.collectedAmountFc || 0)} récoltés sur un objectif de ${fmtPrice(donationsConfig.targetAmountFc)}`}
                  className="h-2 w-full bg-surface rounded-full overflow-hidden border border-border"
                >
                  <div
                    className="h-full bg-gradient-to-r from-rose-500 to-amber-500 transition-all duration-500 rounded-full"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.max(
                          4,
                          Math.round(
                            ((donationsConfig.collectedAmountFc || 0) /
                              donationsConfig.targetAmountFc) *
                              100,
                          ),
                        ),
                      )}%`,
                    }}
                  />
                </div>
              )}

              <div className="flex items-center justify-between text-xs text-muted">
                <span>
                  {donationsConfig.donorsCount || 0} donateur
                  {(donationsConfig.donorsCount || 0) > 1 ? 's' : ''} solidaire
                  {(donationsConfig.donorsCount || 0) > 1 ? 's' : ''}
                </span>
                {donationsConfig.targetAmountFc && (
                  <span>
                    {fmtPrice(
                      Math.max(
                        0,
                        donationsConfig.targetAmountFc - (donationsConfig.collectedAmountFc || 0),
                      ),
                    )}{' '}
                    restant
                  </span>
                )}
              </div>
              {donationsConfig.collectedByCurrency?.USD?.count && !imposedCurrency ? (
                <p className="text-xs text-muted">
                  Reçu : {formatDonationTotals(donationsConfig.collectedByCurrency)} (dollars comptés au taux du jour)
                </p>
              ) : null}
            </div>
          )}

          <form onSubmit={submitDonation} className="space-y-3.5">
            {imposedCurrency ? (
              <p className="text-xs text-muted">
                L’organisateur a fixé la devise de cet événement : votre don est versé en{' '}
                <strong className="text-foreground">
                  {imposedCurrency === 'USD' ? 'dollars américains (USD)' : 'francs congolais (CDF)'}
                </strong>
                .
              </p>
            ) : (
              <DonationCurrencyToggle
                value={donationCurrency}
                onChange={changeDonationCurrency}
                rate={donationRate}
              />
            )}

            {/* Montants suggérés */}
            {donationOptions.suggested.length > 0 && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground block">
                    Suggestions rapides de montant
                  </label>
                  <div className="grid grid-cols-2 xs:grid-cols-3 sm:grid-cols-4 gap-2">
                    {donationOptions.suggested.map((amt) => {
                      const active = effectiveDonationAmount === amt;
                      return (
                        <button
                          key={amt}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setDonationAmountInput(String(amt))}
                          className={cn(
                            'min-h-11 px-2.5 py-2 text-xs font-bold rounded-lg border transition flex items-center justify-center text-center touch-manipulation active:scale-95',
                            active
                              ? 'bg-rose-700 text-white border-rose-700 shadow-xs'
                              : 'bg-surface hover:bg-surface-muted text-foreground border-border',
                          )}
                        >
                          {fmtDonation(amt)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

            {/* Saisie montant libre */}
            <div className="space-y-1">
              <Input
                label={`Montant libre ${donationTexts.custom ? '' : 'du don '}en ${donationCurrency === 'USD' ? 'dollars' : 'FC'} (min ${fmtDonation(donationOptions.min)})`}
                type="text"
                inputMode={donationCurrency === 'USD' ? 'decimal' : 'numeric'}
                value={donationAmountInput}
                onChange={(e) => setDonationAmountInput(sanitizeDonationInput(e.target.value, donationCurrency))}
                required
              />
              <p className="text-xs text-muted">
                Paiement direct sécurisé via Mobile Money (M-Pesa, Orange, Airtel, Afrimoney) ou Carte bancaire.
              </p>
            </div>

            {/* Identité donateur */}
            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2 cursor-pointer text-xs">
                <input
                  type="checkbox"
                  checked={isAnonymousDonation}
                  onChange={(e) => setIsAnonymousDonation(e.target.checked)}
                  className="rounded border-border text-primary focus:ring-primary/30 w-4 h-4"
                />
                <span className="font-medium text-foreground">
                  {donationTexts.custom ? 'Rester anonyme' : 'Faire ce don de manière anonyme'} (votre nom ne sera pas rendu public)
                </span>
              </label>

              {!isAnonymousDonation && (
                <Input
                  label="Nom complet pour le reçu"
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  required
                />
              )}

              <Input
                label={messaging.whatsapp ? 'Numéro de téléphone ou WhatsApp (pour le reçu de paiement)' : 'Numéro de téléphone (pour le reçu de paiement)'}
                value={buyerPhone}
                onChange={(e) => setBuyerPhone(e.target.value)}
                required
              />

              <Input
                label="Message d’encouragement ou note (optionnel)"
                value={donationNote}
                onChange={(e) => setDonationNote(e.target.value)}
                placeholder="Un mot pour l'organisateur ou les bénéficiaires…"
              />
            </div>

            {/* Pass donateur */}
            {donationsConfig?.donorAttendancePass !== false && (
              <div className="p-3 rounded-xl bg-primary/5 border border-primary/20 text-xs flex items-start gap-2 text-foreground">
                <Ticket className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold block">Pass d’accès invité inclus</span>
                  <span className="text-xs text-muted">
                    {donationTexts.custom ? `Votre « ${donationTexts.custom} »` : 'Votre don'} vous ouvre automatiquement un pass d&apos;accès invité « Donateur » avec badge QR pour entrer à l&apos;événement.
                  </span>
                </div>
              </div>
            )}

            {/* Paiement Mobile Money ou Carte */}
            <PaymentAccountPicker
              method={paymentMethod}
              onMethodChange={setPaymentMethod}
              operator={operator}
              onOperatorChange={setOperator}
              phone={mmPhone}
              onPhoneChange={setMmPhone}
              amountHint={donationTexts.custom ? 'Montant à débiter' : 'Montant du don à débiter'}
              fixedCharge={{
                currency: donationCurrency,
                amount: effectiveDonationAmount,
                label: fmtDonation(effectiveDonationAmount),
              }}
            />

            <Button type="submit" loading={busy} fullWidth className="min-h-11 bg-rose-700 hover:bg-rose-800 text-white font-bold">
              Confirmer et verser mon don de {fmtDonation(effectiveDonationAmount)}
            </Button>
          </form>
        </div>
      ) : event.soldOut ? (
        <p className="text-sm text-muted">Plus de places disponibles pour la billetterie.</p>
      ) : (
        <form
          id="checkout-panel-ticket"
          role="tabpanel"
          aria-labelledby="checkout-tab-ticket"
          onSubmit={submit}
          className="space-y-3"
        >
          {token && user && (
            <p className="text-xs text-muted">
              Connecté en tant que {user.name || user.email}. Les billets apparaîtront dans{' '}
              <Link href="/dashboard/tickets" className="text-primary font-semibold underline">Mes billets</Link>.
            </p>
          )}
          <Input label="Nom complet" value={buyerName} onChange={(e) => setBuyerName(e.target.value)} required />
          <Input label="Téléphone" value={buyerPhone} onChange={(e) => setBuyerPhone(e.target.value)} />

          {zonePricing && !seatMode && (
            <TicketPricingGrid
              zones={pricingZones}
              selectedZoneId={selectedZoneId}
              onSelectZone={(zoneId) => setSelectedZoneId(zoneId)}
              variant="compact"
              sortOrder="asc"
              showHeading
              formatPrice={fmtPrice}
            />
          )}

          {seatMode ? (
            <div className="space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <div>
                  <p className="text-xs font-bold text-foreground flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-primary" />
                    Choisissez vos places sur le plan interactif
                  </p>
                  <p className="text-xs text-muted">
                    {selectedSeats.length === 0
                      ? 'Touchez un ou plusieurs sièges libres sur le plan (jusqu’à 8 places)'
                      : `${selectedSeats.length} place${selectedSeats.length > 1 ? 's' : ''} sélectionnée${selectedSeats.length > 1 ? 's' : ''} (max ${maxQuantity})`}
                  </p>
                </div>
                <div className="flex items-center gap-2 self-start sm:self-auto">
                  <PlanViewToggle
                    value={planViewMode}
                    onChange={setPlanViewMode}
                  />
                  {selectedSeats.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedSeats([])}
                      className="text-xs text-danger hover:underline font-semibold px-3 min-h-11 rounded-[var(--radius-button)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                    >
                      Tout désélectionner
                    </button>
                  )}
                </div>
              </div>

              {seatsLoading ? (
                <div className="p-8 rounded-2xl border border-dashed border-border bg-surface text-center space-y-2">
                  <Loader2 className="w-6 h-6 animate-spin text-primary mx-auto" />
                  <p className="text-xs text-muted">Chargement du plan de salle interactif…</p>
                </div>
              ) : seats.length === 0 ? (
                <p className="text-xs text-muted">Aucune place libre sur le plan.</p>
              ) : pickingZone ? (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-foreground">1. Choisissez une zone, puis votre siège.</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {seatZones.map((z) => (
                      <button
                        key={z.zoneId}
                        type="button"
                        disabled={z.free === 0}
                        onClick={() => {
                          setSeatZoneId(z.zoneId);
                          setActiveTableId(null);
                        }}
                        className="flex min-h-14 items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2 text-left transition hover:border-primary/50 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                      >
                        <span
                          aria-hidden
                          className="h-3 w-3 shrink-0 rounded-full"
                          style={{ background: zoneColorById.get(z.zoneId) || z.color || 'var(--color-primary)' }}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-foreground">{z.name}</span>
                          <span className="block text-xs text-muted">
                            {z.free === 0
                              ? 'Complet'
                              : `${z.free.toLocaleString('fr-FR')} place${z.free > 1 ? 's' : ''} libre${z.free > 1 ? 's' : ''}`}
                          </span>
                        </span>
                        {z.priceFc > 0 ? <span className="text-sm font-bold text-foreground">{fmtPrice(z.priceFc)}</span> : null}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  {activeSeatZone ? (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2">
                      <p className="text-xs text-foreground">
                        2. Zone <span className="font-semibold">{activeSeatZone.name}</span> : touchez un siège libre.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSeatZoneId(null);
                          setActiveTableId(null);
                        }}
                        className="text-xs font-semibold text-primary hover:underline min-h-11 px-2"
                      >
                        Changer de zone
                      </button>
                    </div>
                  ) : null}
                  {planViewMode === '3d' ? (
                    <SeatSelection3DViewer
                      seats={visibleSeats}
                      selectedSeats={selectedSeats}
                      onToggleSeat={(tableId, seatIndex) => toggleSeat(tableId, seatIndex)}
                      pricingZones={pricingZones.length > 0 ? pricingZones : (planMeta?.pricingZones as PricingZone[]) || []}
                      zoneColorById={zoneColorById}
                      planMeta={planMeta}
                      activeTableId={activeTableId}
                      onActiveTableChange={setActiveTableId}
                      trailerUrl={event.film?.trailerUrl ?? null}
                      screenImageUrl={event.coverUrl || event.film?.posterUrl || null}
                      hideUnavailableSeats={hideTakenSeats}
                      lightingPreset={resolveLightingFromProgram(
                        normalizeEventProgram(event.eventProgram),
                        new Date(),
                        event.date,
                      )}
                    />
                  ) : (
                    <SeatSelectionPlanCanvas
                      seats={visibleSeats}
                      fixtures={planMeta?.fixtures as SeatSelectionPlanCanvasProps['fixtures']}
                      roomOutline={planMeta?.roomOutline as SeatSelectionPlanCanvasProps['roomOutline']}
                      walls={planWalls}
                      canvasWidthM={planCanvasWidthM}
                      canvasHeightM={planCanvasHeightM}
                      roomThemeId={planMeta?.roomThemeId}
                      floorType={planMeta?.floorType}
                      floorImageUrl={planMeta?.floorImageUrl}
                      pricingZones={pricingZones.length > 0 ? pricingZones : (planMeta?.pricingZones as PricingZone[]) || []}
                      activeTableId={activeTableId}
                      onSelectTable={setActiveTableId}
                      selectedSeats={selectedSeats}
                      onSelect={(tableId, seatIndex) => toggleSeat(tableId, seatIndex)}
                      zoneColorById={zoneColorById}
                      showZonePricing={zonePricing}
                      hideUnavailableSeats={hideTakenSeats}
                      height={420}
                      fullscreenSummary={{ count: selectedSeats.length, totalFc }}
                    />
                  )}

                  {/* Badges des places sélectionnées */}
                  {selectedSeatObjects.length > 0 && (
                    <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 space-y-2">
                      <p className="text-xs font-bold text-foreground flex items-center justify-between">
                        <span>Places sélectionnées ({selectedSeatObjects.length})</span>
                        <span className="text-primary">{fmtPrice(totalFc)}</span>
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedSeatObjects.map((s, idx) => {
                          const zoneColor = s.pricingZoneId ? zoneColorById.get(s.pricingZoneId) : undefined;
                          return (
                            <span
                              key={`${s.tableId}-${s.seatIndex}`}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-surface border border-border text-xs font-medium text-foreground shadow-xs"
                            >
                              <span className="w-5 h-5 rounded-full bg-primary text-primary-foreground text-xs font-black flex items-center justify-center">
                                {idx + 1}
                              </span>
                              <span>
                                {formatCheckoutSeatLabel({
                                  tableName: s.tableName,
                                  seatIndex: s.seatIndex,
                                  seatCode: s.seatCode || s.rowMeta?.seatCodes?.[s.seatIndex],
                                  standalone: isStandaloneChairPlan(s.chairMeta),
                                  isPmr: s.isPmr,
                                })}
                              </span>
                              {s.pricingZoneName && (
                                <span
                                  className="text-xs px-1 py-0.2 rounded font-semibold"
                                  style={{
                                    backgroundColor: zoneColor ? `${zoneColor}22` : undefined,
                                    color: zoneColor || undefined,
                                  }}
                                >
                                  {s.pricingZoneName}
                                </span>
                              )}
                              {zonePricing && s.priceFc > 0 && (
                                <span className="text-xs text-muted font-mono tabular-nums">
                                  {fmtPrice(s.priceFc)}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => removeSeat(s.tableId, s.seatIndex)}
                                className="text-muted hover:text-danger ml-1 rounded-md min-w-11 min-h-11 inline-flex items-center justify-center touch-manipulation active:scale-95 hover:bg-danger/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                                title="Retirer ce siège"
                                aria-label={`Retirer ${formatCheckoutSeatLabel({
                                  tableName: s.tableName,
                                  seatIndex: s.seatIndex,
                                  seatCode: s.seatCode || s.rowMeta?.seatCodes?.[s.seatIndex],
                                  standalone: isStandaloneChairPlan(s.chairMeta),
                                  isPmr: s.isPmr,
                                })}`}
                              >
                                <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <details className="text-xs">
                    <summary className="cursor-pointer text-muted hover:text-foreground font-medium py-1">
                      Liste des places par table ({seats.filter((s) => s.available).length} disponibles)
                    </summary>
                    <div className="mt-2 max-h-40 overflow-y-auto space-y-2 pr-1">
                      {tables.map(([tableId, info]) => (
                        <div key={tableId} className="rounded border border-border p-2">
                          <p className="text-xs font-bold text-foreground mb-1.5">{info.name}</p>
                          <div className="flex flex-wrap gap-1.5">
                            {info.seats.map((s) => {
                              const active = selectedSeats.some(
                                (sel) => sel.tableId === s.tableId && sel.seatIndex === s.seatIndex,
                              );
                              const zoneColor = s.pricingZoneId ? zoneColorById.get(s.pricingZoneId) : undefined;
                              return (
                                <button
                                  key={`${s.tableId}-${s.seatIndex}`}
                                  type="button"
                                  disabled={!s.available}
                                  onClick={() => toggleSeat(s.tableId, s.seatIndex)}
                                  className={`min-w-[2.25rem] min-h-[2.25rem] px-2.5 py-1.5 rounded-lg text-xs font-bold border transition touch-manipulation active:scale-95 ${
                                    !s.available
                                      ? 'opacity-40 cursor-not-allowed border-border text-muted'
                                      : active
                                        ? 'bg-primary-solid text-primary-foreground border-primary-solid shadow-xs'
                                        : 'border-border hover:border-primary text-foreground'
                                  }`}
                                  style={!active && zoneColor ? { borderColor: zoneColor } : undefined}
                                >
                                  {s.seatCode || s.seatIndex + 1}{s.isPmr ? ' · PMR' : ''}
                                  {active && <Check className="w-2.5 h-2.5 inline-block ml-0.5" />}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </details>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">Nombre de billets</label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  disabled={quantity <= 1}
                  className="w-11 h-11 rounded-lg border border-border bg-surface text-foreground flex items-center justify-center hover:bg-surface-muted disabled:opacity-40 active:scale-95 transition touch-manipulation"
                  aria-label="Diminuer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <div className="w-16 h-11 rounded-lg border border-border bg-surface flex items-center justify-center font-bold text-sm text-foreground tabular-nums">
                  {quantity}
                </div>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(maxQuantity, q + 1))}
                  disabled={quantity >= maxQuantity}
                  className="w-11 h-11 rounded-lg border border-border bg-surface text-foreground flex items-center justify-center hover:bg-surface-muted disabled:opacity-40 active:scale-95 transition touch-manipulation"
                  aria-label="Augmenter"
                >
                  <Plus className="w-4 h-4" />
                </button>
                <span className="text-xs text-muted">
                  {quantity > 1 ? `(${quantity} places)` : '(1 place)'}
                </span>
              </div>
              <p className="text-xs text-muted">
                {event.ticketsPerBuyerLimit
                  ? `Jusqu’à ${event.ticketsPerBuyerLimit} billet${event.ticketsPerBuyerLimit > 1 ? 's' : ''} par personne. Vous pouvez payer plusieurs fois, dans cette limite.`
                  : 'Vous pouvez acheter plusieurs fois avec le même compte.'}
              </p>
            </div>
          )}

          {event.paid && (
            <PaymentAccountPicker
              method={paymentMethod}
              onMethodChange={setPaymentMethod}
              operator={operator}
              onOperatorChange={setOperator}
              phone={mmPhone}
              onPhoneChange={setMmPhone}
              amountFc={totalFc}
              amountHint="Montant du billet prélevé"
              currency={currency}
              onCurrencyChange={setCurrency}
              fixedCharge={imposedCurrency ? eventFixedCharge(totalFc, imposedCurrency, eventRate) : undefined}
            />
          )}
          {!queue.admitted ? (
            <div role="status" className="rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm text-foreground space-y-1">
              <p className="font-semibold">Vous êtes dans la file d’attente.</p>
              <p className="text-xs text-muted">
                {queue.position > 0
                  ? `${queue.position.toLocaleString('fr-FR')} personne${queue.position > 1 ? 's' : ''} avant vous, ${formatQueueEta(queue.etaSeconds)}. `
                  : ''}
                Gardez cette page ouverte : le paiement s’ouvre dès que c’est votre tour.
              </p>
            </div>
          ) : null}
          <Button type="submit" loading={busy} disabled={!queue.admitted} fullWidth className="min-h-11">
            {!queue.admitted ? 'En attente de votre tour…' : event.paid ? 'Payer et réserver' : 'Confirmer l’inscription'}
          </Button>
        </form>
      )}
    </div>
  );
}
