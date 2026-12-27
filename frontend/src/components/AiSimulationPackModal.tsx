'use client';

import MarketEstimateBadge from '@/components/MarketEstimateBadge';
import React, { useState } from 'react';
import Link from 'next/link';
import { BookmarkPlus, Building2, CalendarPlus, KeyRound, Sparkles, UserPlus } from '@/components/icons';
import { Button, Modal } from '@/components/ui';
import AiTokenBuyButton from '@/components/AiTokenBuyButton';
import { formatFc } from '@/config/landingPricing';
import { cn } from '@/lib/cn';
import { isServiceRentalCategory, sizedMediaUrl } from '@/lib/marketplace';
import type { EventPlanAiItem, EventPlanAiPackage, EventPlanAiResult } from '@/lib/eventPlan';
import { usePlatformSite } from '@/context/PlatformSiteContext';
import { resolveUsdExchangeRateCdf } from '@/lib/platformCities';
import EventPrepListingModal, { type EventPrepPreviewTarget } from '@/components/EventPrepListingModal';

export default function AiSimulationPackModal({
  open,
  onClose,
  result,
  selectedId,
  onSelectPack,
  budgetMaxFc,
  eventDate,
  guestCount,
  isLoggedIn,
  canCreateEvents,
  saveBusy,
  saveMessage,
  onSavePack,
  onBuyTokens,
  onApply,
  applyLabel,
  onApplyAll,
  onOpenListing,
}: {
  open: boolean;
  onClose: () => void;
  result: EventPlanAiResult | null;
  selectedId: string | null;
  onSelectPack: (id: string) => void;
  budgetMaxFc: number;
  eventDate?: string;
  guestCount?: number;
  isLoggedIn: boolean;
  canCreateEvents: boolean;
  saveBusy?: boolean;
  saveMessage?: string;
  onSavePack?: () => void;
  onBuyTokens?: () => void;
  onApply?: (pack: EventPlanAiPackage) => void;
  applyLabel?: string;
  onApplyAll?: (packages: EventPlanAiPackage[]) => void;
  onOpenListing?: (target: EventPrepPreviewTarget) => void;
}) {
  const { site } = usePlatformSite();
  const exchangeRate = resolveUsdExchangeRateCdf(site?.usdExchangeRateCdf);

  const [listing, setListing] = useState<EventPrepPreviewTarget | null>(null);
  const packages = result?.packages || [];
  const selected = packages.find((pack) => pack.id === selectedId) || packages[0] || null;
  const leftover = selected && budgetMaxFc > 0 ? budgetMaxFc - selected.estimatedTotalFc : null;
  const totalUsd = selected ? Math.round(selected.estimatedTotalFc / exchangeRate) : 0;
  const leftoverUsd = leftover != null ? Math.round(leftover / exchangeRate) : null;

  const openElement = (target: EventPrepPreviewTarget) => {
    if (onOpenListing) onOpenListing(target);
    else setListing(target);
  };

  return (
    <>
      <Modal
        open={open && Boolean(selected)}
        onClose={onClose}
        size="xl"
        title={selected ? selected.label : 'Éléments de la simulation'}
        description={
          selected
            ? selected.summary || 'Salle, prestataires et matériel composés pour ce projet.'
            : undefined
        }
        footer={
          selected ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 w-full">
              <div className="min-w-0">
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="text-base font-bold text-foreground">
                    Total : {totalUsd.toLocaleString('fr-FR')} $
                  </span>
                  <span className="text-xs text-muted">
                    ({formatFc(selected.estimatedTotalFc)})
                  </span>
                </div>
                {leftover != null ? (
                  <p className={cn('text-xs font-medium mt-0.5', leftover >= 0 ? 'text-primary-solid' : 'text-festive-accent')}>
                    {leftover >= 0
                      ? `Reste : ${leftoverUsd != null ? `${leftoverUsd.toLocaleString('fr-FR')} $ · ` : ''}${formatFc(leftover)}`
                      : `Dépassement : ${leftoverUsd != null ? `${Math.abs(leftoverUsd).toLocaleString('fr-FR')} $ · ` : ''}${formatFc(Math.abs(leftover))}`}
                  </p>
                ) : null}
                <p className="text-xs text-muted">
                  Taux calculé : 1 $ = {exchangeRate.toLocaleString('fr-FR')} FC
                </p>
                {saveMessage ? <p className="text-xs text-muted mt-1">{saveMessage}</p> : null}
              </div>
              {onApply ? (
                <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={!selected.venue && selected.services.length === 0}
                    onClick={() => onApply(selected)}
                  >
                    {applyLabel || 'Appliquer'}
                  </Button>
                  {onApplyAll && packages.length ? (
                    <Button size="sm" variant="secondary" onClick={() => onApplyAll(packages)}>
                      Tout appliquer
                    </Button>
                  ) : null}
                </div>
              ) : isLoggedIn ? (
                <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
                  {onSavePack ? (
                    <Button
                      size="sm"
                      variant="primary"
                      leftIcon={<BookmarkPlus className="w-3.5 h-3.5" />}
                      loading={saveBusy}
                      disabled={!selected.venue && selected.services.length === 0}
                      onClick={onSavePack}
                    >
                      Retenir ce pack
                    </Button>
                  ) : null}
                  {canCreateEvents ? (
                    <Button
                      href="/dashboard/events?create=1"
                      size="sm"
                      variant="secondary"
                      className="w-full sm:w-auto"
                      leftIcon={<CalendarPlus className="w-3.5 h-3.5" />}
                    >
                      Créer l’événement
                    </Button>
                  ) : null}
                  {onBuyTokens ? (
                    <AiTokenBuyButton compact variant="secondary" onClick={onBuyTokens} />
                  ) : null}
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
                  <Button
                    href="/register?kind=CLIENT&intent=seeker&action=ai_simulator"
                    size="sm"
                    variant="primary"
                    className="w-full sm:w-auto"
                    leftIcon={<UserPlus className="w-3.5 h-3.5" />}
                  >
                    Créer un compte
                  </Button>
                  {onBuyTokens ? (
                    <AiTokenBuyButton compact variant="secondary" onClick={onBuyTokens} />
                  ) : null}
                </div>
              )}
            </div>
          ) : null
        }
      >
        {selected ? (
          <div className="space-y-4">
            {packages.length > 1 ? (
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-1 px-1">
                {packages.map((pack) => {
                  const active = pack.id === selected.id;
                  return (
                    <button
                      key={pack.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSelectPack(pack.id)}
                      className={cn(
                        'shrink-0 min-h-11 px-3 rounded-[var(--radius-button)] text-xs font-semibold border transition',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
                        active
                          ? 'bg-primary-solid text-primary-foreground border-primary-solid'
                          : 'border-border text-muted hover:text-foreground',
                      )}
                    >
                      {pack.label}
                    </button>
                  );
                })}
              </div>
            ) : null}

            {selected.rationale ? (
              <p className="text-sm text-muted leading-relaxed">{selected.rationale}</p>
            ) : null}

            {selected.warnings.length > 0 ? (
              <ul className="space-y-1 text-xs text-festive-accent bg-festive-accent-soft p-2.5 rounded-[var(--radius-card)] border border-festive-accent/20">
                {selected.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            ) : null}

            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {selected.venue ? (
                <li>
                  <ElementRow
                    item={selected.venue}
                    kind="Salle"
                    icon={<Building2 className="w-4 h-4" />}
                    rate={exchangeRate}
                    href={selected.venue.slug.startsWith('budget:') ? selected.venue.href : undefined}
                    onOpen={() => openElement({ kind: 'venue', slug: selected.venue!.slug })}
                  />
                  {selected.venue.marketEstimate ? (
                    <div className="mt-1.5 pl-1"><MarketEstimateBadge estimate={selected.venue.marketEstimate} /></div>
                  ) : null}
                </li>
              ) : null}
              {selected.services.map((item) => {
                const rental = isServiceRentalCategory(item.category);
                const estimate = item.slug.startsWith('budget:');
                return (
                  <li key={item.slug}>
                    <ElementRow
                      item={item}
                      kind={item.marketEstimate ? (item.categoryLabel || 'Estimation') : estimate ? (item.categoryLabel || 'Boissons') : rental ? 'Matériel' : 'Prestataire'}
                      icon={rental ? <KeyRound className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
                      rate={exchangeRate}
                      href={estimate ? item.href : undefined}
                      onOpen={() => openElement({ kind: 'service', slug: item.slug })}
                    />
                    {item.marketEstimate ? (
                      <div className="mt-1.5 pl-1"><MarketEstimateBadge estimate={item.marketEstimate} /></div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {selected.missing?.length ? (
              <div className="rounded-[var(--radius-card)] border border-border p-3">
                <p className="text-sm font-semibold text-foreground">Pas dans cette formule</p>
                <ul className="mt-1 space-y-1 text-sm text-muted">
                  {selected.missing.map((line) => (
                    <li key={line.category}><span className="font-medium text-foreground">{line.label}</span> : {line.reason}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            <p className="text-xs text-muted">Touchez un élément pour l’ouvrir — la fiche complète n’est pas quittée.</p>
          </div>
        ) : null}
      </Modal>

      {onOpenListing ? null : (
        <EventPrepListingModal
          target={listing}
          selected={false}
          dateKey={eventDate || ''}
          guestCount={guestCount}
          onClose={() => setListing(null)}
        />
      )}
    </>
  );
}

function ElementRow({
  item,
  kind,
  icon,
  rate = 2800,
  href,
  onOpen,
}: {
  item: EventPlanAiItem;
  kind: string;
  icon: React.ReactNode;
  rate?: number;
  href?: string;
  onOpen: () => void;
}) {
  const itemUsd = item.estimatedFc > 0 ? Math.round(item.estimatedFc / rate) : 0;
  const className = 'w-full flex items-center gap-3 rounded-[var(--radius-button)] border border-border px-2.5 py-2 min-h-11 text-left hover:border-primary/40 hover:bg-surface-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50';
  const body = (
    <>
      <div className="w-11 h-11 rounded-lg overflow-hidden bg-surface-muted shrink-0">
        {item.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={sizedMediaUrl(item.coverUrl, 96)}
            alt={item.title ? `Visuel de ${item.title}` : 'Visuel'}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-muted">{icon}</div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted">{kind}</p>
        <span className="text-sm font-semibold truncate block">{item.title}</span>
        <p className="text-xs text-muted truncate">
          {[
            item.categoryLabel,
            item.orgName,
            item.location,
            item.distanceKm != null ? `à ${item.distanceKm.toLocaleString('fr-FR')} km` : '',
            item.latitude != null && item.longitude != null ? 'GPS' : '',
          ].filter(Boolean).join(' · ')}
        </p>
        {item.detail ? <p className="text-xs text-muted">{item.detail}</p> : null}
      </div>
      {item.estimatedFc > 0 ? (
        <div className="text-right shrink-0">
          <span className="text-xs font-bold text-foreground block">
            {itemUsd.toLocaleString('fr-FR')} $
          </span>
          <span className="text-xs text-muted block">
            {formatFc(item.estimatedFc)}
          </span>
        </div>
      ) : (
        <span className="text-xs text-muted shrink-0">{item.detail ? 'Sans tarif' : 'Sur devis'}</span>
      )}
    </>
  );

  if (href) {
    return (
      <Link href={href} className={className}>
        {body}
      </Link>
    );
  }

  return (
    <button type="button" onClick={onOpen} className={className}>
      {body}
    </button>
  );
}
