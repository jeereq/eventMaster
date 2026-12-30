'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Building2, Mail, Sparkles, Wand2 } from '@/components/icons';
import { Modal } from '@/components/ui';

const EventPrepAiSimulator = dynamic(() => import('@/components/EventPrepAiSimulator'), {
  ssr: false,
});
import AiTokenBuyButton from '@/components/AiTokenBuyButton';
import AiTokenPurchaseModal from '@/components/AiTokenPurchaseModal';
import { isAiSimulationThresholdReached } from '@/components/AiSimulationCounter';
import { api } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { usePlatformSite } from '@/context/PlatformSiteContext';
import { cn } from '@/lib/cn';
import {
  AI_ALLOWANCE_CHANGED,
  AI_INVITATION_COMPOSE_TOKEN_COST,
  AI_ROOM_PLAN_TOKEN_COST,
  AI_SIMULATION_TOKEN_COST,
  getAiSimulationAllowance,
  createEmptyAiAllowance,
  syncDeviceAiTokensWithBackend,
  type AiAllowance,
} from '@/lib/aiTokens';
import { resolveAiFabPlacement, revealAndScrollToSection } from '@/lib/aiFabPlacement';
import { isAiFabHiddenRoute } from '@/lib/aiFabVisibility';


/** Ce que le bouton flottant ne doit jamais cacher (boutons d’action, liens, champs). */
const FAB_COVERED_ACTIONS = 'a[href], button, input, select, textarea, [role="button"], [role="tab"], [role="link"]';

export default function GlobalAiSimulatorFab() {
  const pathname = usePathname() || '/';
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, tenant, planFeatures, access } = useAuth();
  const { site } = usePlatformSite();
  const isBudgetBlocked = site?.studioVisibility?.budget === false;
  const isInviteBlocked = site?.studioVisibility?.invite === false;
  const isRoomBlocked = site?.studioVisibility?.room === false;
  const allStudiosBlocked = isBudgetBlocked && isInviteBlocked && isRoomBlocked;
  const [open, setOpen] = useState(false);
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [allowance, setAllowance] = useState<AiAllowance>(createEmptyAiAllowance);
  const fabRef = useRef<HTMLButtonElement>(null);
  /** Le bouton recouvre un lien ou un bouton de la page : il s’efface le temps de passer. */
  const [coversAction, setCoversAction] = useState(false);
  /** Page d’un événement : icône seule sur ordinateur, masqué sur mobile (« Simulateur » est dans la barre du bas). */
  const iconOnly = /^\/dashboard\/events\/[^/]+/.test(pathname);
  /** Pages publiques : l’icône suffit, le nom reste dans l’infobulle. */
  const labelHidden = !pathname.startsWith('/dashboard');

  const hidden =
    Boolean(access?.isProtocolOnly) ||
    // La console Super Admin n’a pas d’usage des studios IA ; le bouton masquait les listes.
    (user?.role === 'SUPER_ADMIN' && pathname.startsWith('/dashboard')) ||
    isAiFabHiddenRoute(pathname);

  const canUseRooms = Boolean(
    user &&
    tenant?.accountKind !== 'CLIENT' &&
    planFeatures?.roomEditorLevel &&
    planFeatures.roomEditorLevel !== 'basic',
  );

  const placement = useMemo(
    () => resolveAiFabPlacement({
      pathname,
      search: searchParams?.toString() || '',
      canUseRooms,
      emptyTokens: !allowance.unlimited && allowance.totalRemaining <= 0,
    }),
    [pathname, searchParams, canUseRooms, allowance.totalRemaining],
  );

  useEffect(() => {
    const sync = () => setAllowance(getAiSimulationAllowance());
    sync();
    void syncDeviceAiTokensWithBackend(api).then((serverAllowance) => {
      setAllowance(serverAllowance);
    });
    window.addEventListener(AI_ALLOWANCE_CHANGED, sync);
    return () => window.removeEventListener(AI_ALLOWANCE_CHANGED, sync);
  }, [open, pathname]);

  useEffect(() => {
    if (hidden || allStudiosBlocked) return;
    let frame = 0;
    const check = () => {
      frame = 0;
      const fab = fabRef.current;
      if (!fab) return;
      const rect = fab.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const xs = [rect.left + 6, rect.left + rect.width / 2, rect.right - 6];
      const ys = [rect.top + 6, rect.top + rect.height / 2, rect.bottom - 6];
      let covers = false;
      for (const x of xs) {
        for (const y of ys) {
          const under = document.elementsFromPoint(x, y);
          if (under.some((el) => !fab.contains(el) && el.closest(FAB_COVERED_ACTIONS))) {
            covers = true;
            break;
          }
        }
        if (covers) break;
      }
      setCoversAction((prev) => (prev === covers ? prev : covers));
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(check);
    };
    schedule();
    const settle = window.setTimeout(schedule, 800);
    window.addEventListener('scroll', schedule, { passive: true, capture: true });
    window.addEventListener('resize', schedule);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.clearTimeout(settle);
      window.removeEventListener('scroll', schedule, { capture: true });
      window.removeEventListener('resize', schedule);
    };
  }, [hidden, allStudiosBlocked, pathname]);

  if (hidden || allStudiosBlocked) return null;

  const showCounter = isAiSimulationThresholdReached(allowance);
  const comingSoon =
    (isBudgetBlocked && placement.highlight === 'budget') ||
    (isInviteBlocked && placement.highlight === 'invite') ||
    (isRoomBlocked && placement.highlight === 'room');
  const Icon = placement.highlight === 'invite'
    ? Mail
    : placement.highlight === 'room'
      ? Building2
      : Wand2;

  const handleClick = () => {
    if (!allowance.unlimited && allowance.totalRemaining <= 0) {
      setPurchaseOpen(true);
      return;
    }
    if (placement.click === 'scroll' && placement.scrollId) {
      revealAndScrollToSection(placement.scrollId);
      return;
    }
    if (placement.click === 'href' && placement.href) {
      router.push(placement.href);
      return;
    }
    setOpen(true);
  };

  return (
    <>
      <button
        ref={fabRef}
        type="button"
        onClick={handleClick}
        data-covers-action={coversAction ? '' : undefined}
        data-mood={placement.mood === 'celebrate' ? 'celebrate' : undefined}
        className={cn(
          'em-ai-fab em-ai-fab-pill fixed z-[60] right-[max(1rem,env(safe-area-inset-right))] bottom-[var(--em-site-fab-bottom)] md:bottom-6 md:right-6',
          // Téléphone, tableau de bord : la barre du bas porte déjà le bouton « Simulateur ».
          pathname.startsWith('/dashboard') && 'max-md:hidden',
          iconOnly
            ? 'hidden md:inline-flex items-center justify-center w-12 h-12 rounded-full'
            : cn('inline-flex items-center gap-3 min-h-12 p-1.5 rounded-full', !labelHidden && 'lg:pr-5'),
          'cursor-pointer touch-manipulation text-left',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          placement.mood === 'celebrate' ? 'text-stage-foreground' : 'text-foreground',
        )}
        aria-label={placement.ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={comingSoon ? `${placement.label} · Fonctionnalité à venir` : placement.title}
      >
        <span
          className={cn(
            'flex h-9 w-9 shrink-0 items-center justify-center rounded-full shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]',
            placement.mood === 'celebrate' ? 'bg-festive-on-stage/20 text-festive-on-stage' : 'bg-primary-solid text-primary-foreground',
          )}
        >
          <Icon className="h-[18px] w-[18px]" aria-hidden />
        </span>
        <span className={cn('min-w-0 text-sm font-bold tracking-tight', iconOnly || labelHidden ? 'sr-only' : 'max-lg:sr-only')}>{placement.label}</span>
        {showCounter && !iconOnly ? (
          <span
            className={cn(
              'shrink-0 rounded-full px-2 py-0.5 text-xs font-bold tabular-nums',
              placement.mood === 'celebrate' ? 'bg-festive-on-stage/20 text-festive-on-stage' : 'bg-primary/10 text-primary',
            )}
          >
            {allowance.unlimited ? '∞' : allowance.totalRemaining}
          </span>
        ) : null}
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        size="xl"
        title={placement.modalTitle}
        description={placement.modalDescription}
      >
        <div className="space-y-4">
          {!allowance.unlimited ? (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-[var(--radius-card)] border border-primary/25 bg-primary/8 px-3.5 py-3">
              <p className="text-xs text-foreground leading-snug min-w-0">
                {allowance.totalRemaining <= 0
                  ? 'Plus de jetons pour lancer une simulation budget.'
                  : `${allowance.totalRemaining} jeton${allowance.totalRemaining > 1 ? 's' : ''} restant${allowance.totalRemaining > 1 ? 's' : ''} · 1 jeton = 1 simulation.`}
              </p>
              <AiTokenBuyButton
                compact
                variant={allowance.totalRemaining <= 0 ? 'primary' : 'secondary'}
                onClick={() => {
                  setOpen(false);
                  setPurchaseOpen(true);
                }}
              />
            </div>
          ) : null}
          <div className="grid gap-2 sm:grid-cols-3">
            <ShortcutCard
              href={placement.catalogueHref}
              icon={Wand2}
              title={isBudgetBlocked ? 'Pack budget (À venir)' : 'Pack budget'}
              detail={isBudgetBlocked ? 'Fonctionnalité en préparation' : `${AI_SIMULATION_TOKEN_COST} jeton · 3 formules`}
              active={placement.highlight === 'budget'}
              onNavigate={() => setOpen(false)}
            />
            <ShortcutCard
              href={placement.inviteHref}
              icon={Mail}
              title={isInviteBlocked ? 'Invitation (À venir)' : 'Invitation'}
              detail={isInviteBlocked ? 'Fonctionnalité en préparation' : `Dès ${AI_INVITATION_COMPOSE_TOKEN_COST} jetons · carte éditable`}
              active={placement.highlight === 'invite'}
              onNavigate={() => setOpen(false)}
            />
            {canUseRooms ? (
              <ShortcutCard
                href={placement.roomsHref}
                icon={Building2}
                title={isRoomBlocked ? 'Plan de salle (À venir)' : 'Plan de salle'}
                detail={isRoomBlocked ? 'Fonctionnalité en préparation' : `${AI_ROOM_PLAN_TOKEN_COST} jetons · photo`}
                active={placement.highlight === 'room'}
                onNavigate={() => setOpen(false)}
              />
            ) : (
              <ShortcutCard
                href={placement.inviteHref}
                icon={Sparkles}
                title="Même portefeuille"
                detail="Les jetons suivent cet appareil"
                active={placement.highlight === 'tokens'}
                onNavigate={() => setOpen(false)}
              />
            )}
          </div>

          {placement.highlight === 'room' ? (
            <p className="text-sm text-muted leading-relaxed rounded-[var(--radius-card)] border border-border bg-surface-muted/60 px-3.5 py-3">
              À la création d’une salle, choisissez <strong className="text-foreground">Depuis une photo</strong> ou <strong className="text-foreground">À la main</strong>.
              L’IA reprend emplacements, couleurs et matières visibles — sans inventer de décor.
            </p>
          ) : null}

          {placement.highlight === 'invite' && pathname.startsWith('/dashboard/templates') ? (
            <p className="text-sm text-muted leading-relaxed rounded-[var(--radius-card)] border border-border bg-surface-muted/60 px-3.5 py-3">
              Utilisez <strong className="text-foreground">Créer avec l’IA</strong> dans le studio — le bouton ci-dessous sert au budget.
            </p>
          ) : null}

          {open ? (
            <EventPrepAiSimulator
              defaultOpen={placement.embedSimulator}
              onAllowanceChange={(next) => setAllowance(next)}
            />
          ) : null}
        </div>
      </Modal>

      <AiTokenPurchaseModal
        open={purchaseOpen}
        onClose={() => setPurchaseOpen(false)}
        onSuccess={() => {
          void syncDeviceAiTokensWithBackend(api).then((serverAllowance) => {
            setAllowance(serverAllowance);
          });
        }}
      />
    </>
  );
}

function ShortcutCard({
  href,
  icon: Icon,
  title,
  detail,
  active,
  onNavigate,
}: {
  href: string;
  icon: typeof Wand2;
  title: string;
  detail: string;
  active: boolean;
  onNavigate: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      className={cn(
        'min-h-11 rounded-[var(--radius-card)] border px-3 py-2.5 flex items-start gap-2.5 transition',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
        active
          ? 'border-primary bg-primary/8'
          : 'border-border bg-surface hover:bg-surface-muted',
      )}
    >
      <span className="w-8 h-8 rounded-xl bg-primary/12 text-primary flex items-center justify-center shrink-0">
        <Icon className="w-4 h-4" aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block text-xs font-bold text-foreground">{title}</span>
        <span className="block text-xs text-muted leading-snug">{detail}</span>
      </span>
    </Link>
  );
}
