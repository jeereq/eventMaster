'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { Alert, Button, Input } from '@/components/ui';
import { formatFc } from '@/config/landingPricing';
import { indicativeDeliveryFc } from '@/lib/listingDetails';
import DeliveryCommuneField from '@/components/DeliveryCommuneField';
import {
  eachDateKey,
  formatBookingPeriod,
  previewMarketplaceAmounts,
  type VenuePriceUnit,
} from '@/lib/marketplace';
import AvailabilityCalendar from '@/components/AvailabilityCalendar';
import ClientAuthChoice from '@/components/ClientAuthChoice';
import { Lock } from '@/components/icons';
import { usePathname } from 'next/navigation';
import { usePlatformSite } from '@/context/PlatformSiteContext';
import { depositPercent } from '@/lib/platformRates';
import { cn } from '@/lib/cn';

const fieldClass =
  'w-full min-h-11 px-3.5 py-2.5 rounded-[var(--radius-button)] border border-border bg-surface-muted text-sm text-foreground placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary';

export default function MarketplaceBookingForm({
  listingSlug,
  offeringSlug,
  unavailableDates = [],
  bookedDates = [],
  blockedDates = [],
  priceFromFc,
  priceUnit,
  deliveryMode,
  deliveryPriceFc,
  deliveryByCommune,
  deliveryCity,
  eventDate,
  eventEndDate,
  onEventDateChange,
  onEventEndDateChange,
  showCalendar = true,
  depositRate,
  eventId,
  onSent,
  flush = false,
}: {
  listingSlug?: string;
  offeringSlug?: string;
  unavailableDates?: string[];
  bookedDates?: string[];
  blockedDates?: string[];
  priceFromFc: number | null;
  priceUnit?: VenuePriceUnit | string | null;
  deliveryMode?: string | null;
  deliveryPriceFc?: number | null;
  deliveryByCommune?: Record<string, string> | null;
  deliveryCity?: string | null;
  eventDate?: string;
  eventEndDate?: string;
  onEventDateChange?: (value: string) => void;
  onEventEndDateChange?: (value: string) => void;
  showCalendar?: boolean;
  /** Taux d'acompte propre au professionnel (0 à 1) ; absent : taux par défaut de la plateforme. */
  depositRate?: number | null;
  eventId?: string;
  onSent?: () => void;
  flush?: boolean;
}) {
  const { token, loading } = useAuth();
  const { site } = usePlatformSite();
  const depositPct = depositRate != null ? Math.round(depositRate * 1000) / 10 : depositPercent(site);
  const pathname = usePathname();
  const nextPath = pathname || '/marketplace';
  const [internalDate, setInternalDate] = useState('');
  const [internalEndDate, setInternalEndDate] = useState('');
  const [guestCount, setGuestCount] = useState('');
  const [durationCount, setDurationCount] = useState('');
  const [notes, setNotes] = useState('');
  const [destinationCommune, setDestinationCommune] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState('');
  const [formError, setFormError] = useState('');

  const selectedDate = eventDate ?? internalDate;
  const selectedEnd = (eventEndDate ?? internalEndDate) || selectedDate;
  const setRange = (from: string, to: string) => {
    if (onEventDateChange) onEventDateChange(from);
    else setInternalDate(from);
    if (onEventEndDateChange) onEventEndDateChange(to);
    else setInternalEndDate(to);
  };
  const blocked = useMemo(() => new Set(unavailableDates), [unavailableDates]);
  const rangeKeys = selectedDate ? eachDateKey(selectedDate, selectedEnd || selectedDate) : [];
  const dateTaken = rangeKeys.some((key) => blocked.has(key));
  const kinshasaDelivery = deliveryMode === 'extra_fee'
    && String(deliveryCity || '').toLowerCase() === 'kinshasa';
  const publishedDelivery = indicativeDeliveryFc({
    deliveryMode,
    deliveryPriceFc,
    byCommune: deliveryByCommune,
    commune: destinationCommune,
  });
  const deliveryFee = kinshasaDelivery && !destinationCommune ? 0 : publishedDelivery.amountFc;
  const includedDelivery = deliveryMode === 'included' && deliveryPriceFc && deliveryPriceFc > 0 ? deliveryPriceFc : 0;
  const amounts = priceFromFc != null
    ? previewMarketplaceAmounts(priceFromFc, Math.max(1, rangeKeys.length), priceUnit, {
        commissionRate: site.marketplaceCommissionRate,
        depositRate: depositRate ?? site.marketplaceDepositRate,
      }, deliveryFee, Number.parseInt(guestCount, 10) || 0, Number.parseInt(durationCount, 10) || 0)
    : null;
  const perPerson = priceUnit === 'PERSON';
  const guestsNumber = Number.parseInt(guestCount, 10) || 0;
  const durationUnit = priceUnit === 'HOUR' ? 'heure' : priceUnit === 'MINUTE' ? 'minute' : null;
  const durationNumber = Number.parseInt(durationCount, 10) || 0;
  const loggedIn = Boolean(token);
  const bookingsHref = eventId
    ? `/dashboard/bookings?tab=bookings&event=${encodeURIComponent(eventId)}`
    : '/dashboard/bookings';
  const periodLabel = selectedDate ? formatBookingPeriod(selectedDate, selectedEnd) : '';

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSent('');
    if (!selectedDate) {
      setFormError('Choisissez une date, ou une période du… au…, sur le calendrier.');
      return;
    }
    if (rangeKeys.length > 31) {
      setFormError('La période ne peut pas dépasser 31 jours.');
      return;
    }
    if (dateTaken) {
      setFormError('Une ou plusieurs dates de cette période ne sont plus disponibles.');
      return;
    }
    if (kinshasaDelivery && !destinationCommune) {
      setFormError('Choisissez la commune de livraison à Kinshasa.');
      return;
    }
    if (perPerson && guestsNumber < 1) {
      setFormError('Ce tarif est par personne : indiquez le nombre d’invités.');
      return;
    }
    if (durationUnit && durationNumber < 1) {
      setFormError(`Ce tarif est à la ${durationUnit} : indiquez la durée totale.`);
      return;
    }
    setSending(true);
    try {
      const data = await api.post('/marketplace/bookings', {
        listingSlug,
        offeringSlug,
        eventDate: selectedDate,
        eventEndDate: selectedEnd && selectedEnd !== selectedDate ? selectedEnd : undefined,
        guestCount: guestCount || undefined,
        durationCount: durationUnit ? durationNumber : undefined,
        notes: notes || undefined,
        destinationCommune: destinationCommune || undefined,
        eventId: eventId || undefined,
      });
      setSent(data.message || 'Demande de réservation envoyée.');
      setNotes('');
      setGuestCount('');
      setDurationCount('');
      // La période envoyée est maintenant tenue par la demande : on la libère pour éviter un doublon.
      setRange('', '');
      onSent?.();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Réservation impossible.');
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return <p className="text-sm text-muted py-3" aria-live="polite">Vérification de la session…</p>;
  }

  const calendar = showCalendar ? (
    <AvailabilityCalendar
      title="Disponibilités"
      bookedDates={bookedDates}
      blockedDates={blockedDates.length ? blockedDates : unavailableDates}
      selectedDate={selectedDate}
      selectedEndDate={selectedEnd}
      onSelectRange={setRange}
    />
  ) : null;

  if (priceFromFc == null) {
    return (
      <div className="space-y-3">
        {calendar}
        <div className={cn(!flush && 'border border-border rounded-[var(--radius-card)] p-4 sm:p-5 bg-surface')}>
          <p className="text-xs text-muted leading-relaxed">
            Cette offre est sur devis. Utilisez Devis pour envoyer une demande : la réservation avec acompte n’est
            disponible que lorsqu’un tarif de départ est publié.
          </p>
        </div>
      </div>
    );
  }

  if (!loggedIn) {
    return (
      <div className="space-y-3">
        {calendar}
        <div className={cn('space-y-3', !flush && 'border border-border rounded-[var(--radius-card)] p-4 sm:p-5 bg-surface')}>
          <ClientAuthChoice
            nextPath={nextPath}
            description={`Un compte est requis pour demander une date. L’acompte (${depositPct} %) se verse après acceptation : en ligne par Mobile Money si le professionnel l’accepte, sinon directement à lui.`}
          />
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleBook} className="space-y-3">
      {calendar}
      <div className={cn('space-y-3', !flush && 'border border-border rounded-[var(--radius-card)] p-4 sm:p-5 bg-surface')}>
        <p className="text-xs text-muted leading-relaxed">
          Un jour libre, puis éventuellement le dernier. Acompte {depositPct} % après acceptation, en ligne ou directement au professionnel selon ses options.
        </p>
        {formError && !(kinshasaDelivery && !destinationCommune && formError.includes('commune')) ? (
          <Alert variant="error">{formError}</Alert>
        ) : null}
        {sent && <Alert variant="success">{sent}</Alert>}
        {selectedDate ? (
          <p className="text-sm">
            Période : <strong>{periodLabel}</strong>
            {rangeKeys.length > 1 ? ` · ${rangeKeys.length} jours` : ''}
          </p>
        ) : (
          <p className="text-xs text-muted">Aucune date sélectionnée.</p>
        )}
        {dateTaken && (
          <Alert variant="error">Cette période chevauche une date déjà bloquée ou réservée.</Alert>
        )}
        <Input
          label={perPerson ? 'Nombre d’invités (requis, tarif par personne)' : 'Nombre d’invités (estimé)'}
          type="number"
          min={1}
          required={perPerson}
          value={guestCount}
          onChange={(e) => setGuestCount(e.target.value)}
        />
        {durationUnit ? (
          <Input
            label={durationUnit === 'heure' ? 'Durée totale (heures, requis)' : 'Durée totale (minutes, requis)'}
            type="number"
            min={1}
            max={durationUnit === 'heure' ? 744 : 10080}
            step={1}
            required
            value={durationCount}
            onChange={(e) => setDurationCount(e.target.value)}
          />
        ) : null}
        {kinshasaDelivery ? (
          <DeliveryCommuneField
            commune={destinationCommune}
            onCommuneChange={setDestinationCommune}
            deliveryPriceFc={deliveryPriceFc}
            deliveryByCommune={deliveryByCommune}
            error={!destinationCommune && formError.includes('commune') ? formError : undefined}
          />
        ) : null}
        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-muted">Note (optionnel)</span>
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className={cn(fieldClass, 'min-h-[5.5rem] py-2.5')}
            placeholder="Horaires, type d’événement…"
          />
        </label>
        {amounts && (
          <div className="rounded-[var(--radius-button)] border border-border bg-surface-muted px-3 py-2 text-sm space-y-1 tabular-nums">
            <p>Montant indicatif : <strong>{formatFc(amounts.amountFc)}</strong></p>
            {priceUnit === 'DAY' && rangeKeys.length > 1 ? (
              <p className="text-muted">{formatFc(priceFromFc || 0)} / jour × {rangeKeys.length} jours</p>
            ) : null}
            {durationUnit ? (
              <p className="text-muted">
                {durationNumber > 0
                  ? `${formatFc(priceFromFc || 0)} / ${durationUnit} × ${durationNumber} ${durationUnit}${durationNumber > 1 ? 's' : ''}`
                  : `${formatFc(priceFromFc || 0)} / ${durationUnit} : indiquez la durée pour le total.`}
              </p>
            ) : null}
            {perPerson ? (
              <p className="text-muted">
                {guestsNumber > 0
                  ? `${formatFc(priceFromFc || 0)} / personne × ${guestsNumber} invités`
                  : `${formatFc(priceFromFc || 0)} / personne : indiquez le nombre d’invités pour le total.`}
              </p>
            ) : null}
            {kinshasaDelivery && !destinationCommune ? (
              <p className="text-sm text-muted">Le supplément s’affiche après le choix de la commune.</p>
            ) : deliveryFee ? (
              <p className="text-sm text-muted">
                {publishedDelivery.source === 'commune'
                  ? `Livraison vers ${publishedDelivery.commune} : ${formatFc(deliveryFee)}. Un devis peut la changer.`
                  : `Livraison : ${formatFc(deliveryFee)}. Un devis peut la changer.`}
              </p>
            ) : null}
            {includedDelivery ? (
              <p className="text-muted">Livraison incluse dans le tarif : {formatFc(includedDelivery)}</p>
            ) : null}
            <p>Acompte {depositPct} % à verser au professionnel : <strong>{formatFc(amounts.depositFc)}</strong></p>
            <p className="text-muted inline-flex items-center gap-1">
              <Lock className="w-3 h-3" /> Rien n’est débité maintenant : l’acompte se règle après acceptation.
            </p>
          </div>
        )}
        <Button type="submit" loading={sending} fullWidth disabled={dateTaken} className="min-h-11">
          Envoyer la demande de réservation
        </Button>
        <p className="text-xs text-muted">
          Suivi dans{' '}
          <Link href={bookingsHref} className="font-semibold text-primary hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 rounded-sm">
            Devis & réservations
          </Link>
          .
        </p>
      </div>
    </form>
  );
}
