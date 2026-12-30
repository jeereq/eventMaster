'use client';

import React, { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import StudioLoadingPanel from '@/components/StudioLoadingPanel';
import PublicPageShell, { PublicPageHero, type PublicBandTone } from '@/components/PublicPageShell';
import PublicCtaBand from '@/components/PublicCtaBand';
import { Alert, Button } from '@/components/ui';
import { api } from '@/lib/api';
import {
  claimAiTokenCheckoutReturn,
  getAiSimulationAllowance,
  createEmptyAiAllowance,
  syncDeviceAiTokensWithBackend,
  type AiAllowance,
  AI_ALLOWANCE_CHANGED,
} from '@/lib/aiTokens';
import { usePlatformSite } from '@/context/PlatformSiteContext';
import { useAuth } from '@/context/AuthContext';
import { resolveUsdExchangeRateCdf, enabledMarketplaceCities } from '@/lib/platformCities';
import { LISTING_EVENT_TYPES, type ListingEventTypeId } from '@/lib/listingDetails';
import type { EventPrepAiDefaults } from '@/components/EventPrepAiSimulator';
import PublicEmptyState from '@/components/PublicEmptyState';
import { folderTab } from '@/components/ui/segmented';
import { isAiSimulationThresholdReached } from '@/components/AiSimulationCounter';
import { cn } from '@/lib/cn';

const EventPrepAiSimulator = dynamic(() => import('@/components/EventPrepAiSimulator'), {
  ssr: false,
  loading: () => (
    <StudioLoadingPanel
      className="min-h-[28rem]"
      label="Chargement du simulateur de budget"
      hint="Préparation des formules à partir du catalogue."
    />
  ),
});

const LandingInvitationAiGenerator = dynamic(
  () => import('@/components/landing/LandingInvitationAiGenerator'),
  {
    ssr: false,
    loading: () => (
      <StudioLoadingPanel
        className="min-h-[28rem]"
        label="Chargement du studio d’invitations"
        hint="Préparation de la carte 9:16 à partager."
      />
    ),
  },
);

const LandingRoomPlanAiStudio = dynamic(
  () => import('@/components/landing/LandingRoomPlanAiStudio'),
  {
    ssr: false,
    loading: () => (
      <StudioLoadingPanel
        className="min-h-[28rem]"
        label="Chargement du studio plan de salle"
        hint="Préparation de l’éditeur 2D et de la vue 3D."
      />
    ),
  },
);

const AiTokenPurchaseModal = dynamic(
  () => import('@/components/AiTokenPurchaseModal'),
  { ssr: false },
);

export type SimulatorStudioTab = 'budget' | 'invite' | 'room';

/** Un aplat et une question par studio, comme les cartes de l’accueil. */
const STUDIOS: Array<{ id: SimulatorStudioTab; label: string; title: string; tone: PublicBandTone }> = [
  { id: 'budget', label: 'Budget', title: 'Combien coûte votre fête ?', tone: 'yellow' },
  { id: 'invite', label: 'Invitation', title: 'Créez votre invitation', tone: 'pink' },
  { id: 'room', label: 'Plan de salle', title: 'Dessinez votre salle', tone: 'blue' },
];

/** Bandeau de fin de page : la suite logique du studio ouvert, pas un message unique pour les trois. */
const STUDIO_NEXT_STEP: Record<SimulatorStudioTab, (isLoggedIn: boolean) => React.ComponentProps<typeof PublicCtaBand>> = {
  budget: (isLoggedIn) => ({
    title: 'Retenez un pack, puis demandez vos devis',
    primaryHref: isLoggedIn ? '/dashboard/catalogue' : '/register?kind=CLIENT&intent=seeker&action=ai_simulator',
    primaryLabel: isLoggedIn ? 'Voir mes packs' : 'Créer un compte client',
  }),
  invite: (isLoggedIn) => ({
    title: 'Envoyez votre carte et suivez les réponses',
    primaryHref: isLoggedIn ? '/dashboard' : '/register?kind=ORGANIZER&intent=personal&action=template',
    primaryLabel: isLoggedIn ? 'Aller à mon espace' : 'Créer mon compte',
  }),
  room: (isLoggedIn) => ({
    title: 'Placez vos invités sur le plan',
    primaryHref: isLoggedIn ? '/dashboard' : '/register?kind=ORGANIZER&intent=personal&action=room_editor',
    primaryLabel: isLoggedIn ? 'Aller à mon espace' : 'Créer mon compte',
  }),
};

/** Briefs ouverts par les liens de l’accueil (/simulateur?scenario=…). */
type ScenarioBrief = {
  id: string;
  eventType: ListingEventTypeId;
  city: string;
  commune: string;
  guests: number;
  budgetTargetFc: number;
  prompt: string;
};

const SCENARIOS: ScenarioBrief[] = [
  {
    id: 'mariage-kin',
    eventType: 'wedding',
    city: 'Kinshasa',
    commune: 'Gombe',
    guests: 150,
    budgetTargetFc: 8_500_000,
    prompt: 'Mariage élégant pour 150 convives à Gombe, Kinshasa. Ambiance chic, besoin salle, traiteur, photographe, DJ et décoration dans un budget de 8 500 000 FC.',
  },
  {
    id: 'anniversaire-lshi',
    eventType: 'birthday',
    city: 'Lubumbashi',
    commune: '',
    guests: 80,
    budgetTargetFc: 3_800_000,
    prompt: 'Anniversaire / soirée pour 80 personnes à Lubumbashi. Ambiance festive, cocktail, DJ et photo, budget 3 800 000 FC.',
  },
  {
    id: 'gala-pro',
    eventType: 'gala',
    city: 'Kinshasa',
    commune: '',
    guests: 250,
    budgetTargetFc: 16_000_000,
    prompt: 'Gala d’entreprise pour 250 invités à Kinshasa. Dîner assis, maître de cérémonie, photo/vidéo et scénographie, budget 16 000 000 FC.',
  },
];

function scenarioToDefaults(scenario: ScenarioBrief, rate = 2800): EventPrepAiDefaults {
  return {
    eventType: scenario.eventType,
    city: scenario.city,
    commune: scenario.commune,
    guestCount: scenario.guests,
    budgetMaxUsd: rate > 0 ? Math.round(scenario.budgetTargetFc / rate) : undefined,
    budgetMaxFc: scenario.budgetTargetFc,
    prompt: scenario.prompt,
  };
}

export default function SimulateurPageClient() {
  const { site } = usePlatformSite();
  const { user } = useAuth();
  const isLoggedIn = Boolean(user);
  const exchangeRate = resolveUsdExchangeRateCdf(site?.usdExchangeRateCdf);
  const marketplaceCities = enabledMarketplaceCities(site);

  const [activeStudio, setActiveStudio] = useState<SimulatorStudioTab>('budget');
  const [checkoutNotice, setCheckoutNotice] = useState<'success' | 'canceled' | 'pending' | 'failed' | null>(null);
  const [allowance, setAllowance] = useState<AiAllowance>(createEmptyAiAllowance);
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [liveDefaults, setLiveDefaults] = useState<EventPrepAiDefaults | undefined>(undefined);
  const [preferDefaults, setPreferDefaults] = useState(false);
  /** Invités repris du budget ou du lien, pour ouvrir le plan de salle à la bonne taille. */
  const [roomGuests, setRoomGuests] = useState<number | undefined>(undefined);

  const isBudgetBlocked = site?.studioVisibility?.budget === false;
  const isInviteBlocked = site?.studioVisibility?.invite === false;
  const isRoomBlocked = site?.studioVisibility?.room === false;

  const isStudioBlocked = (tab: SimulatorStudioTab) =>
    tab === 'budget' ? isBudgetBlocked : tab === 'invite' ? isInviteBlocked : isRoomBlocked;

  const tokensLow = !allowance.unlimited && isAiSimulationThresholdReached(allowance);

  useEffect(() => {
    const claim = claimAiTokenCheckoutReturn();
    if (claim !== 'none') setCheckoutNotice(claim);

    setAllowance(getAiSimulationAllowance());
    void syncDeviceAiTokensWithBackend(api).then((synced) => {
      if (synced) setAllowance(synced);
    });

    const onAllowance = () => setAllowance(getAiSimulationAllowance());
    window.addEventListener(AI_ALLOWANCE_CHANGED, onAllowance);
    return () => window.removeEventListener(AI_ALLOWANCE_CHANGED, onAllowance);
  }, []);

  // Détection du paramètre URL initial (?studio=... ou ?tab=... ou ?scenario=...)
  const didInitFromUrl = useRef(false);
  useEffect(() => {
    if (didInitFromUrl.current) return;
    if (typeof window === 'undefined') return;
    didInitFromUrl.current = true;
    const params = new URLSearchParams(window.location.search);

    let nextStudio: SimulatorStudioTab = 'budget';
    const studioParam = params.get('studio') || params.get('tab') || params.get('atelier');
    if (studioParam === 'invite' || studioParam === 'invitations' || studioParam === 'invitation') {
      nextStudio = 'invite';
    } else if (studioParam === 'room' || studioParam === 'plans-3d' || studioParam === 'plan' || studioParam === 'salle') {
      nextStudio = 'room';
    } else if (studioParam === 'budget') {
      nextStudio = 'budget';
    }
    setActiveStudio(nextStudio);

    const paramScenario = params.get('scenario');
    const scenarioMatch = paramScenario ? SCENARIOS.find((s) => s.id === paramScenario) : undefined;
    if (scenarioMatch) {
      setLiveDefaults(scenarioToDefaults(scenarioMatch, exchangeRate));
      setPreferDefaults(true);
    } else {
      // Brief prérempli depuis le formulaire de l'accueil (?type=wedding&guests=150&date=2026-12-14).
      const typeParam = params.get('type');
      const guestsParam = Number(params.get('guests'));
      const dateParam = params.get('date');
      const cityParam = params.get('city');
      const budgetParam = Number(params.get('budget'));
      const seed: EventPrepAiDefaults = {};
      if (typeParam && LISTING_EVENT_TYPES.some((t) => t.id === typeParam)) seed.eventType = typeParam as ListingEventTypeId;
      if (Number.isFinite(guestsParam) && guestsParam > 0 && guestsParam <= 100000) {
        seed.guestCount = Math.round(guestsParam);
        setRoomGuests(seed.guestCount);
      }
      if (cityParam && marketplaceCities.some((name) => name === cityParam)) seed.city = cityParam;
      if (Number.isFinite(budgetParam) && budgetParam > 0 && budgetParam <= 10_000_000) seed.budgetMaxUsd = Math.round(budgetParam);
      if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) seed.eventDate = dateParam;
      if (Object.keys(seed).length > 0) {
        setLiveDefaults(seed);
        setPreferDefaults(true);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- lecture unique de l’adresse à l’ouverture
  }, [exchangeRate]);

  const handleSwitchStudio = (tab: SimulatorStudioTab) => {
    setActiveStudio(tab);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('studio', tab);
      window.history.replaceState(null, '', url.pathname + url.search);
    }
  };

  const handleTabKeyDown = (e: React.KeyboardEvent, currentTab: SimulatorStudioTab) => {
    const tabs = STUDIOS.map((studio) => studio.id);
    const currentIndex = tabs.indexOf(currentTab);
    let nextTab: SimulatorStudioTab | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextTab = tabs[(currentIndex + 1) % tabs.length];
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') nextTab = tabs[(currentIndex - 1 + tabs.length) % tabs.length];
    else if (e.key === 'Home') nextTab = tabs[0];
    else if (e.key === 'End') nextTab = tabs[tabs.length - 1];
    if (!nextTab) return;
    e.preventDefault();
    handleSwitchStudio(nextTab);
    document.getElementById(`studio-tab-${nextTab}`)?.focus();
  };

  const studio = STUDIOS.find((item) => item.id === activeStudio) || STUDIOS[0];

  return (
    <PublicPageShell faqHref="/faq" mobileFooterPad>
      <PublicPageHero
        compact
        tone={studio.tone}
        title={studio.title}
        aside={!allowance.unlimited ? (
          /* Un seul endroit pour le solde et la recharge, commun aux trois studios. */
          <button
            type="button"
            onClick={() => setPurchaseModalOpen(true)}
            className={cn(
              'group inline-flex min-h-[46px] items-center gap-3.5 rounded-[8px] bg-[#fff] p-[5px] pl-4 text-[15px] text-[#14201e] tabular-nums touch-manipulation',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14201e] focus-visible:ring-offset-2 focus-visible:ring-offset-transparent',
              tokensLow && 'ring-2 ring-[#b94c1e]',
            )}
            aria-label={`${allowance.totalRemaining} jeton${allowance.totalRemaining > 1 ? 's' : ''} IA restant${allowance.totalRemaining > 1 ? 's' : ''}. Recharger`}
          >
            <span>
              <b className="font-semibold">{allowance.totalRemaining}</b> jeton{allowance.totalRemaining > 1 ? 's' : ''}
            </span>
            <span className="inline-flex min-h-9 items-center rounded-[5px] bg-[#2c5a45] px-3.5 font-semibold text-white transition-colors group-hover:bg-[#1f4433]">Recharger</span>
          </button>
        ) : null}
        tabs={(
          <div role="tablist" aria-label="Choix du studio" className="flex gap-1">
            {STUDIOS.map((item) => {
              const selected = activeStudio === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  id={`studio-tab-${item.id}`}
                  aria-controls={`studio-panel-${item.id}`}
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => handleSwitchStudio(item.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, item.id)}
                  className={folderTab(selected, 'flex-1 sm:flex-none px-2 sm:px-[18px] cursor-pointer whitespace-nowrap', false)}
                >
                  {item.label}
                  {isStudioBlocked(item.id) ? <span className="max-sm:sr-only text-xs font-medium">Bientôt</span> : null}
                </button>
              );
            })}
          </div>
        )}
      />

      <div className="page-container space-y-5 pt-[clamp(20px,2.5vw,32px)] pb-[clamp(28px,4vw,56px)]">
        {/* Messages d'achat de jetons */}
        {checkoutNotice === 'success' ? (
          <Alert variant="success">Jetons IA crédités. Vous pouvez lancer votre simulation.</Alert>
        ) : null}
        {checkoutNotice === 'canceled' ? (
          <Alert variant="warning">Paiement annulé : vous n’avez pas été débité.</Alert>
        ) : null}
        {checkoutNotice === 'pending' ? (
          <Alert variant="info">Paiement en cours de confirmation. Vos jetons s’ajouteront dès que FlexPay l’aura validé.</Alert>
        ) : null}
        {checkoutNotice === 'failed' ? (
          <Alert variant="warning">Paiement refusé : aucun jeton n’a été ajouté. Vous pouvez réessayer.</Alert>
        ) : null}

        {/* ─── STUDIO BUDGET ─── */}
        {activeStudio === 'budget' && (
          <div
            id="studio-panel-budget"
            role="tabpanel"
            aria-labelledby="studio-tab-budget"
            className="space-y-4 animate-in fade-in duration-200 motion-reduce:animate-none"
          >
            {isBudgetBlocked ? (
              <PublicEmptyState
                title="Le simulateur de budget arrive bientôt"
                action={(
                  <Button href="/marketplace" variant="primary" size="sm" className="min-h-11">
                    Explorer le catalogue
                  </Button>
                )}
              />
            ) : (
              <>
                <section
                  id="simulateur"
                  aria-label="Simulateur de budget"
                  className="scroll-mt-24"
                >
                  <EventPrepAiSimulator
                    embedded
                    defaultOpen
                    defaults={liveDefaults}
                    preferDefaults={preferDefaults}
                    onDrawRoom={isRoomBlocked ? undefined : (guests) => {
                      setRoomGuests(guests);
                      handleSwitchStudio('room');
                      window.scrollTo({ top: 0 });
                    }}
                  />
                </section>
              </>
            )}
          </div>
        )}

        {/* ─── STUDIO INVITATIONS ─── */}
        {activeStudio === 'invite' && (
          <div
            id="studio-panel-invite"
            role="tabpanel"
            aria-labelledby="studio-tab-invite"
            className="animate-in fade-in duration-200 motion-reduce:animate-none"
          >
            {isInviteBlocked ? (
              <PublicEmptyState
                title="Le studio d’invitations arrive bientôt"
                action={(
                  <div className="flex flex-wrap gap-2.5">
                    <Button href="/modeles" variant="primary" size="sm" className="min-h-11">
                      Voir les modèles
                    </Button>
                    <Button href="/marketplace" variant="secondary" size="sm" className="min-h-11">
                      Voir les prestataires
                    </Button>
                  </div>
                )}
              />
            ) : (
              <LandingInvitationAiGenerator lockExpanded inline />
            )}
          </div>
        )}

        {/* ─── STUDIO PLANS 2D / 3D ─── */}
        {activeStudio === 'room' && (
          <div
            id="studio-panel-room"
            role="tabpanel"
            aria-labelledby="studio-tab-room"
            className="animate-in fade-in duration-200 motion-reduce:animate-none"
          >
            {isRoomBlocked ? (
              <PublicEmptyState
                title="Le studio de plans arrive bientôt"
                action={(
                  <div className="flex flex-wrap gap-2.5">
                    <Button href="/plans-3d" variant="primary" size="sm" className="min-h-11">
                      Voir les plans 3D
                    </Button>
                    <Button href="/dashboard/rooms" variant="secondary" size="sm" className="min-h-11">
                      Ouvrir l’éditeur
                    </Button>
                  </div>
                )}
              />
            ) : (
              <LandingRoomPlanAiStudio lockExpanded inline initialGuests={roomGuests} />
            )}
          </div>
        )}
      </div>

      <PublicCtaBand {...STUDIO_NEXT_STEP[activeStudio](isLoggedIn)} />

      {purchaseModalOpen ? (
        <AiTokenPurchaseModal
          open={purchaseModalOpen}
          onClose={() => setPurchaseModalOpen(false)}
          onSuccess={() => {
            setPurchaseModalOpen(false);
            setAllowance(getAiSimulationAllowance());
          }}
        />
      ) : null}
    </PublicPageShell>
  );
}

/** Studio masqué par l’administration : message court et pistes pour continuer. */
