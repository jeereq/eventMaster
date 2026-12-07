'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Crown, X } from '@/components/icons';
import { useAuth } from '@/context/AuthContext';
import {
  PLAN_UPGRADE_REQUIRED_EVENT,
  upgradeCtaHref,
  upgradeCtaLabel,
  type PlanUpgradeRequiredDetail,
  type PlanUpgradeSuggestion,
} from '@/lib/planUpgrade';

const DEDUPE_MS = 20_000;

/**
 * Alerte globale : une action vient d'être refusée par l'abonnement.
 * Nomme le forfait le moins cher qui la permet, avec un lien vers la mise à niveau
 * (ou, pour un membre de l'équipe sans accès à la facturation, l'invite à prévenir le propriétaire).
 */
export default function PlanUpgradeAlert() {
  const { access } = useAuth();
  const [state, setState] = useState<{ message: string; upgrade: PlanUpgradeSuggestion } | null>(null);
  const lastShown = useRef<{ key: string; at: number } | null>(null);

  const show = useCallback((detail: PlanUpgradeRequiredDetail) => {
    const message = (detail.message || '').trim();
    const key = `${detail.upgrade.planKey}|${message}`;
    const now = Date.now();
    if (lastShown.current && lastShown.current.key === key && now - lastShown.current.at < DEDUPE_MS) return;
    lastShown.current = { key, at: now };
    setState({ message, upgrade: detail.upgrade });
  }, []);

  useEffect(() => {
    const onRequired = (event: Event) => {
      const detail = (event as CustomEvent<PlanUpgradeRequiredDetail>).detail;
      if (detail?.upgrade) show(detail);
    };
    window.addEventListener(PLAN_UPGRADE_REQUIRED_EVENT, onRequired);
    return () => window.removeEventListener(PLAN_UPGRADE_REQUIRED_EVENT, onRequired);
  }, [show]);

  if (!state) return null;
  const { message, upgrade } = state;
  // Sans accès à la facturation (manager, protocole), seul le propriétaire peut changer de forfait.
  const canChangePlan = !access || access.isOwner || access.canViewBilling;
  const directUpgrade = upgrade.change === 'none';

  return (
    <div className="fixed top-3 inset-x-3 sm:inset-x-auto sm:right-4 sm:left-auto z-[85] w-auto sm:w-[min(25rem,calc(100vw-2rem))]">
      <div
        role="alert"
        aria-live="assertive"
        className="rounded-2xl border border-primary/30 bg-surface/95 shadow-xl px-3.5 py-3"
      >
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Crown className="h-4 w-4" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-foreground">Action non incluse dans votre forfait</p>
            {message ? <p className="mt-0.5 text-xs leading-snug text-muted">{message}</p> : null}
            {upgrade.planKey ? (
              <p className="mt-1.5 text-xs text-foreground">
                Forfait conseillé : <span className="font-semibold">{upgrade.planName}</span>{' '}
                <span className="text-muted tabular-nums">· {upgrade.priceLabel}</span>
              </p>
            ) : null}
            {canChangePlan || !directUpgrade ? (
              <Link
                href={upgradeCtaHref(upgrade)}
                onClick={() => setState(null)}
                className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-primary-solid px-3 text-xs font-bold text-primary-foreground"
              >
                {upgradeCtaLabel(upgrade)}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            ) : (
              <p className="mt-2 text-xs font-medium text-foreground">
                Demandez au propriétaire de l’organisation de passer à ce forfait.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setState(null)}
            className="rounded-lg p-1 text-muted hover:bg-surface-muted"
            aria-label="Fermer l’alerte"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
