'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, Sparkles, Wand2, Clock, PlusCircle, Check, MapPin, LayoutGrid, Share2 } from '@/components/icons';
import { api } from '@/lib/api';
import { Alert, Button, Input } from '@/components/ui';
import { cn } from '@/lib/cn';
import { SEGMENTED_TRACK, segmentedItem } from '@/components/ui/segmented';
import { formatFc } from '@/config/landingPricing';
import { LISTING_EVENT_TYPES, VENUE_AMENITIES, type ListingAmenityId, type ListingEventTypeId } from '@/lib/listingDetails';
import { type ServiceCategory } from '@/lib/marketplace';
import BudgetSimulationScopePicker from '@/components/BudgetSimulationScopePicker';
import BudgetSimulationCriteria from '@/components/BudgetSimulationCriteria';
import { BUDGET_SCOPE_OPTIONS, type BudgetSimulationScope } from '@/lib/budgetSimulation';
import { parseDrinkOrderLines, type BeverageSaleUnit, type DrinkOrderLine } from '@/lib/beverageBrands';
import { communesForCity, neighborhoodsFor } from '@/lib/rdcCities';
import { enabledMarketplaceCities, resolveUsdExchangeRateCdf } from '@/lib/platformCities';
import type { EventPlanAiPackage, EventPlanAiResult } from '@/lib/eventPlan';
import { snapshotPlanItems } from '@/lib/eventPlan';
import {
  applyServerAllowance,
  AI_ALLOWANCE_CHANGED,
  consumeAiSimulation,
  getAiSimulationAllowance,
  createEmptyAiAllowance,
  AI_SIMULATION_TOKEN_COST,
  syncDeviceAiTokensWithBackend,
  type AiAllowance,
} from '@/lib/aiTokens';
import { useAuth } from '@/context/AuthContext';
import { usePlatformSite } from '@/context/PlatformSiteContext';
import AiTokenPurchaseModal from '@/components/AiTokenPurchaseModal';
import AiTokenBuyButton from '@/components/AiTokenBuyButton';
import { AiBudgetFullscreenLoader } from '@/components/AiComposeFullscreenLoader';
import AiSimulationCounter from '@/components/AiSimulationCounter';
import AiSimulationHistoryList from '@/components/AiSimulationHistoryList';
import PriceSourcePicker, { type PriceSource } from '@/components/PriceSourcePicker';
import AiSimulationPackModal from '@/components/AiSimulationPackModal';
import BudgetSearchReport from '@/components/BudgetSearchReport';
import BudgetSplitPreview from '@/components/BudgetSplitPreview';
import PackComparisonTable from '@/components/PackComparisonTable';
import { shareOrCopy } from '@/lib/share';
import {
  claimAiSimulationHistory,
  fetchAiSimulationHistory,
  historyItemToCache,
  readCachedAiSimulation,
  simulationEndpointBody,
  writeCachedAiSimulation,
} from '@/lib/aiSimulationHistory';
import {
  AI_AMBIANCES,
  AI_MOMENTS,
  AI_SETTINGS,
  type AiAmbianceId,
  type AiMomentId,
  type AiSettingId,
} from '@/lib/aiSimulationCriteria';
import {
  StudioQuietLinks,
  studioAiTabPanelId,
  type StudioAiTabId,
  STUDIO_FIELD,
  STUDIO_LABEL,
  STUDIO_LINK,
  studioChoiceTone,
} from '@/components/StudioAiTabs';
import { StudioBriefLine, StudioBriefPhoto, StudioEventTiles } from '@/components/StudioEventTiles';
import { EVENT_PREP_PROMPT_MODELS, type EventPrepPromptModel } from '@/config/eventPrepPromptModels';
import { playAiGenerationCompleteSound, unlockAudioNotifications } from '@/lib/audioNotifications';
import { getAuthToken } from '@/lib/authSession';

const VENUE_PARAM_AMENITIES = VENUE_AMENITIES.filter((item) =>
  ['parking', 'ac', 'generator', 'garden', 'sound', 'wifi', 'stage', 'security'].includes(item.id),
);

const FIELD_LABEL = 'text-xs font-semibold text-muted';
const NATIVE_FIELD =
  'w-full min-h-11 rounded-[var(--radius-button)] border border-border bg-surface-muted dark:bg-background px-3.5 py-2.5 text-base sm:text-sm text-foreground placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/25 focus-visible:border-primary';
const CHIP =
  'inline-flex items-center justify-center min-h-11 px-4 rounded-xl text-sm font-medium border-[1.5px] transition whitespace-nowrap shrink-0 sm:shrink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';

/** Champs et blocs du studio public (une question par écran). */
const QUESTION_TITLE = {
  type: 'Quel événement\u00a0?',
  place: 'Où\u00a0?',
  guests: 'Invités, date et budget',
  wishes: 'Vos envies',
} as const;
const STUDIO_CARD = 'rounded-[8px] border border-border bg-surface';
const PRICE_SOURCE_SUMMARY: Record<PriceSource, string> = {
  all: 'tous les prix',
  app: 'prix EventMaster',
  web: 'prix du web',
  facebook: 'prix Facebook',
  instagram: 'prix Instagram',
};

const SHORT_FIELD =
  'w-full min-h-11 rounded-xl border border-border bg-surface px-3 text-base sm:text-sm text-foreground placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/25 focus-visible:border-primary';
const SHORT_CHIP =
  'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';

export type EventPrepAiDefaults = {
  eventType?: ListingEventTypeId;
  city?: string;
  commune?: string;
  guestCount?: number;
  eventDate?: string;
  eventTitle?: string;
  prompt?: string;
  budgetMaxUsd?: number;
  budgetMaxFc?: number;
  keepVenueSlug?: string;
  keepServiceSlugs?: string[];
  neighborhood?: string;
  /** Besoins cochés à l’ouverture (tous par défaut). */
  includeVenue?: boolean;
  includeTrades?: boolean;
  includeRentals?: boolean;
};

/** Formule du milieu : celle que l’on conseille. Les anciennes simulations portent un autre identifiant. */
function recommendedPack(packages: EventPlanAiPackage[]): EventPlanAiPackage | undefined {
  return packages.find((pack) => pack.id === 'balanced' || pack.id.includes('equilibre')) || packages[1] || packages[0];
}

function todayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

const GUEST_PRESETS = [50, 100, 150, 250, 500];

export default function EventPrepAiSimulator({
  defaults,
  applyLabel = 'Appliquer à la préparation',
  onApply,
  onApplyAll,
  onOpenListing,
  defaultOpen = false,
  embedded = false,
  preferDefaults = false,
  openPurchaseOnMount = false,
  className,
  onAllowanceChange,
  short = false,
  onDrawRoom,
}: {
  defaults?: EventPrepAiDefaults;
  applyLabel?: string;
  onApply?: (pack: EventPlanAiPackage) => void;
  onApplyAll?: (packages: EventPlanAiPackage[]) => void;
  onOpenListing?: (target: { kind: 'venue' | 'service'; slug: string }) => void;
  defaultOpen?: boolean;
  embedded?: boolean;
  preferDefaults?: boolean;
  openPurchaseOnMount?: boolean;
  className?: string;
  onAllowanceChange?: (allowance: AiAllowance) => void;
  /** Version courte, pour la fenêtre d’un événement : le reste est rangé dans « Options ». */
  short?: boolean;
  /** Suite logique du budget : ouvrir le plan de salle avec le même nombre d’invités. */
  onDrawRoom?: (guests: number) => void;
}) {
  const { user, access } = useAuth();
  const isLoggedIn = Boolean(user);
  const canCreateEvents = Boolean(access?.canCreateEvents);
  const tabsId = useId();
  const citySelectRef = useRef<HTMLSelectElement>(null);
  // Le brief est toujours déplié : plus de bouton pour le replier.
  const [open, setOpen] = useState(true);
  const [activeTab, setActiveTab] = useState<StudioAiTabId>('create');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [refineOpen, setRefineOpen] = useState(false);
  // Studio public : une question par écran, puis l’écran des formules.
  const [wizardStepWanted, setWizardStepWanted] = useState(0);
  const [reviewWanted, setReviewWanted] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const briefCardRef = useRef<HTMLDivElement>(null);
  const [packModalOpen, setPackModalOpen] = useState(false);
  const { site } = usePlatformSite();
  const exchangeRate = resolveUsdExchangeRateCdf(site?.usdExchangeRateCdf);
  const marketplaceCities = enabledMarketplaceCities(site);

  const [eventType, setEventType] = useState<ListingEventTypeId>(defaults?.eventType || 'private');
  const [city, setCity] = useState(defaults?.city || '');
  const [commune, setCommune] = useState(defaults?.commune || '');
  const [neighborhood, setNeighborhood] = useState('');
  const [origin, setOrigin] = useState<{ lat: number; lng: number } | null>(null);
  const [geoBusy, setGeoBusy] = useState(false);
  const [geoError, setGeoError] = useState('');
  const [guestCount, setGuestCount] = useState(defaults?.guestCount && defaults.guestCount > 0 ? String(defaults.guestCount) : '');
  const [budgetCurrency, setBudgetCurrency] = useState<'USD' | 'CDF'>('USD');
  const [budgetInputVal, setBudgetInputVal] = useState(() => {
    if (defaults?.budgetMaxUsd && defaults.budgetMaxUsd > 0) return String(defaults.budgetMaxUsd);
    if (defaults?.budgetMaxFc && defaults.budgetMaxFc > 0) return String(Math.round(defaults.budgetMaxFc / exchangeRate));
    return '';
  });
  const [budgetMinInputVal, setBudgetMinInputVal] = useState('');
  const [eventDate, setEventDate] = useState(defaults?.eventDate?.slice(0, 10) || '');

  useEffect(() => {
    if (city && !marketplaceCities.includes(city as (typeof marketplaceCities)[number])) {
      setCity('');
      setCommune('');
    }
  }, [city, marketplaceCities]);

  const [prompt, setPrompt] = useState(initialPrompt(defaults));
  const [ambiance, setAmbiance] = useState<AiAmbianceId | ''>('');
  const [moment, setMoment] = useState<AiMomentId | ''>('');
  const [setting, setSetting] = useState<AiSettingId | ''>('');
  const [wantedCategories, setWantedCategories] = useState<ServiceCategory[]>([]);
  const [venueAmenities, setVenueAmenities] = useState<ListingAmenityId[]>([]);
  const [keepVenue, setKeepVenue] = useState(Boolean(defaults?.keepVenueSlug));
  const [includeVenue, setIncludeVenue] = useState(defaults?.includeVenue ?? true);
  const [includeTrades, setIncludeTrades] = useState(defaults?.includeTrades ?? true);
  const [includeRentals, setIncludeRentals] = useState(defaults?.includeRentals ?? true);
  const [budgetScope, setBudgetScope] = useState<BudgetSimulationScope>('complete');
  const [priceSource, setPriceSource] = useState<PriceSource>('all');
  const [wantedBrandIds, setWantedBrandIds] = useState<string[]>([]);
  const [wantedSaleUnits, setWantedSaleUnits] = useState<BeverageSaleUnit[]>([]);
  const [wantedDrinkLines, setWantedDrinkLines] = useState<DrinkOrderLine[]>([]);
  const [guestError, setGuestError] = useState('');
  const completeFlags = useRef({ venue: true, trades: true, rentals: true });
  // Version courte : formulaire ou historique, détails de l’événement, options.
  const [shortHistory, setShortHistory] = useState(false);
  const [editingEvent, setEditingEvent] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  /** Budget de la simulation rouverte depuis l’historique (sinon celui du formulaire). */
  const [historyBudgetFc, setHistoryBudgetFc] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [cityError, setCityError] = useState('');
  const [result, setResult] = useState<EventPlanAiResult | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(openPurchaseOnMount);
  const [allowance, setAllowance] = useState<AiAllowance>(createEmptyAiAllowance);
  const [history, setHistory] = useState<Awaited<ReturnType<typeof fetchAiSimulationHistory>>>([]);
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [shareMessage, setShareMessage] = useState('');
  const communes = useMemo(() => communesForCity(city), [city]);
  const neighborhoods = useMemo(() => neighborhoodsFor(city, commune), [city, commune]);
  const selected = result?.packages.find((pack) => pack.id === selectedId) || result?.packages[0] || null;

  const { budgetMaxUsdCalculated, budgetMaxFcCalculated } = useMemo(() => {
    const raw = String(budgetInputVal || '').replace(/\s+/g, '').replace(',', '.');
    const parsed = parseFloat(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return { budgetMaxUsdCalculated: 0, budgetMaxFcCalculated: 0 };
    }
    if (budgetCurrency === 'USD') {
      return {
        budgetMaxUsdCalculated: Math.round(parsed),
        budgetMaxFcCalculated: Math.round(parsed * exchangeRate),
      };
    } else {
      return {
        budgetMaxUsdCalculated: Math.round(parsed / exchangeRate),
        budgetMaxFcCalculated: Math.round(parsed),
      };
    }
  }, [budgetInputVal, budgetCurrency, exchangeRate]);

  const { budgetMinUsdCalculated, budgetMinFcCalculated } = useMemo(() => {
    const raw = String(budgetMinInputVal || '').replace(/\s+/g, '').replace(',', '.');
    const parsed = parseFloat(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return { budgetMinUsdCalculated: 0, budgetMinFcCalculated: 0 };
    }
    if (budgetCurrency === 'USD') {
      return {
        budgetMinUsdCalculated: Math.round(parsed),
        budgetMinFcCalculated: Math.round(parsed * exchangeRate),
      };
    } else {
      return {
        budgetMinUsdCalculated: Math.round(parsed / exchangeRate),
        budgetMinFcCalculated: Math.round(parsed),
      };
    }
  }, [budgetMinInputVal, budgetCurrency, exchangeRate]);

  const handleCurrencySwitch = (next: 'USD' | 'CDF') => {
    if (next === budgetCurrency) return;
    setBudgetCurrency(next);
    if (budgetMaxUsdCalculated > 0) {
      setBudgetInputVal(next === 'CDF' ? String(budgetMaxFcCalculated) : String(budgetMaxUsdCalculated));
    }
    if (budgetMinUsdCalculated > 0) {
      setBudgetMinInputVal(next === 'CDF' ? String(budgetMinFcCalculated) : String(budgetMinUsdCalculated));
    }
  };

  const parsedGuestCount = Number(guestCount) || 0;
  const guestRatio = useMemo(() => {
    if (parsedGuestCount <= 0 || budgetMaxFcCalculated <= 0) return null;
    const perGuestUsd = Math.round(budgetMaxUsdCalculated / parsedGuestCount);
    let tone: 'emerald' | 'amber' | 'primary' = 'primary';
    if (perGuestUsd < 15) {
      tone = 'amber';
    } else if (perGuestUsd >= 35) {
      tone = 'emerald';
    }
    return { perGuestUsd, tone };
  }, [parsedGuestCount, budgetMaxUsdCalculated, budgetMaxFcCalculated]);

  const budgetValue = budgetMaxFcCalculated;

  // Brief qui correspond aux formules affichées : s’il change, on le dit au lieu de laisser croire à un résultat à jour.
  const briefKey = JSON.stringify([
    eventType, city, commune, neighborhood, guestCount, budgetMaxFcCalculated, eventDate, prompt.trim(),
    includeVenue, includeTrades, includeRentals, budgetScope, priceSource, ambiance, moment, setting,
    budgetMinFcCalculated, wantedCategories, wantedBrandIds, wantedSaleUnits, wantedDrinkLines, venueAmenities,
  ]);
  const [resultBriefKey, setResultBriefKey] = useState('');
  useEffect(() => {
    setResultBriefKey(briefKey);
    setShareMessage('');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seul un nouveau résultat fixe le brief de référence
  }, [result]);
  const resultOutdated = Boolean(result?.packages.length) && resultBriefKey !== briefKey;

  // La question « Où ? » peut ne pas être à l’écran quand l’erreur tombe : le champ reçoit le focus une fois affiché.
  useEffect(() => {
    if (cityError) citySelectRef.current?.focus();
  }, [cityError]);

  const publishAllowance = (next: AiAllowance) => {
    setAllowance(next);
    onAllowanceChange?.(next);
  };

  const criteriaFromCache = (cached: ReturnType<typeof historyItemToCache>) => {
    const fromResult = cached.result.criteria || {};
    const fromBrief = cached.brief;
    setAmbiance((fromBrief.ambiance || fromResult.ambiance || '') as AiAmbianceId | '');
    setMoment((fromBrief.moment || fromResult.moment || '') as AiMomentId | '');
    setSetting((fromBrief.setting || fromResult.setting || '') as AiSettingId | '');
    const min = fromBrief.budgetMinFc ?? fromResult.budgetMinFc;
    if (min && Number(min) > 0) {
      if (budgetCurrency === 'USD') {
        setBudgetMinInputVal(String(Math.round(Number(min) / exchangeRate)));
      } else {
        setBudgetMinInputVal(String(Math.round(Number(min))));
      }
    } else {
      setBudgetMinInputVal('');
    }
    const cats = fromBrief.wantedCategories || fromResult.wantedCategories || [];
    setWantedCategories(cats.filter((id): id is ServiceCategory => Boolean(id)));
    const brandIds = fromBrief.wantedBrandIds || fromResult.wantedBrandIds || [];
    setWantedBrandIds(brandIds.filter((id): id is string => typeof id === 'string' && id.length > 0));
    const saleUnits = fromBrief.wantedSaleUnits || fromResult.wantedSaleUnits || [];
    setWantedSaleUnits(saleUnits.filter((unit): unit is BeverageSaleUnit => unit === 'BOTTLE' || unit === 'CRATE' || unit === 'PACK' || unit === 'OTHER'));
    setWantedDrinkLines(parseDrinkOrderLines(fromBrief.wantedDrinkLines || fromResult.wantedDrinkLines));
    const amenities = fromBrief.venueAmenities || fromResult.venueAmenities || [];
    setVenueAmenities(amenities.filter((id): id is ListingAmenityId => Boolean(id)));
    if (cats.length || amenities.length) {
      setAdvancedOpen(true);
    }
  };

  const applyCached = (
    cached: ReturnType<typeof historyItemToCache>,
    historyId?: string | null,
    openForm = false,
  ) => {
    if (cached.brief.eventType) setEventType(cached.brief.eventType as ListingEventTypeId);
    if (cached.brief.city != null) setCity(cached.brief.city);
    if (cached.brief.commune != null) setCommune(cached.brief.commune);
    if (cached.brief.neighborhood != null) setNeighborhood(cached.brief.neighborhood);
    if (cached.brief.guestCount) setGuestCount(String(cached.brief.guestCount));
    if (cached.brief.budgetMaxFc) {
      if (budgetCurrency === 'USD') {
        setBudgetInputVal(String(Math.round(Number(cached.brief.budgetMaxFc) / exchangeRate)));
      } else {
        setBudgetInputVal(String(Math.round(Number(cached.brief.budgetMaxFc))));
      }
    } else if (cached.brief.budgetMaxUsd) {
      if (budgetCurrency === 'USD') {
        setBudgetInputVal(String(cached.brief.budgetMaxUsd));
      } else {
        setBudgetInputVal(String(Math.round(Number(cached.brief.budgetMaxUsd) * exchangeRate)));
      }
    }
    if (cached.brief.eventDate) setEventDate(String(cached.brief.eventDate).slice(0, 10));
    if (cached.brief.prompt != null) setPrompt(cached.brief.prompt);
    criteriaFromCache(cached);
    setResult(cached.result);
    setSelectedId(cached.selectedId);
    setActiveHistoryId(historyId || null);
    setSaveMessage('');
    if (openForm || defaultOpen || embedded) setOpen(true);
  };

  const applyDefaults = (seed?: EventPrepAiDefaults) => {
    if (!seed) return;
    if (seed.eventType) setEventType(seed.eventType);
    if (seed.city != null) setCity(seed.city);
    if (seed.commune != null) setCommune(seed.commune);
    if (seed.neighborhood != null) setNeighborhood(seed.neighborhood);
    if (seed.guestCount && seed.guestCount > 0) setGuestCount(String(seed.guestCount));
    if (seed.budgetMaxUsd && seed.budgetMaxUsd > 0) {
      if (budgetCurrency === 'USD') {
        setBudgetInputVal(String(seed.budgetMaxUsd));
      } else {
        setBudgetInputVal(String(Math.round(seed.budgetMaxUsd * exchangeRate)));
      }
    } else if (seed.budgetMaxFc && seed.budgetMaxFc > 0) {
      if (budgetCurrency === 'CDF') {
        setBudgetInputVal(String(seed.budgetMaxFc));
      } else {
        setBudgetInputVal(String(Math.round(seed.budgetMaxFc / exchangeRate)));
      }
    }
    if (seed.eventDate) setEventDate(seed.eventDate.slice(0, 10));
    if (seed.keepVenueSlug) setKeepVenue(true);
    const nextPrompt = initialPrompt(seed);
    if (nextPrompt) setPrompt(nextPrompt);
  };

  const currentCriteria = () => ({
    ambiance: ambiance || undefined,
    moment: moment || undefined,
    setting: setting || undefined,
    neighborhood: neighborhood || undefined,
    budgetMinFc: budgetMinFcCalculated > 0 ? budgetMinFcCalculated : null,
    budgetMinUsd: budgetMinUsdCalculated > 0 ? budgetMinUsdCalculated : undefined,
    wantedCategories,
    wantedBrandIds,
    wantedSaleUnits,
    wantedDrinkLines,
    venueAmenities,
  });

  useEffect(() => {
    publishAllowance(getAiSimulationAllowance());
    const cached = preferDefaults ? null : readCachedAiSimulation();
    if (cached) applyCached(cached);
    else if (preferDefaults) applyDefaults(defaults);
    void syncDeviceAiTokensWithBackend(api).then((synced) => {
      if (synced) publishAllowance(synced);
    });
    void (async () => {
      const token = getAuthToken();
      const items = token ? await claimAiSimulationHistory() : await fetchAiSimulationHistory();
      setHistory(items);
      if (!cached && !preferDefaults && items[0]) applyCached(historyItemToCache(items[0]), items[0].id);
    })();
    const onChange = () => publishAllowance(getAiSimulationAllowance());
    window.addEventListener(AI_ALLOWANCE_CHANGED, onChange);
    return () => window.removeEventListener(AI_ALLOWANCE_CHANGED, onChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!preferDefaults || !defaults) return;
    applyDefaults(defaults);
    setResult(null);
    setSelectedId(null);
    setActiveHistoryId(null);
    setSaveMessage('');
    setPackModalOpen(false);
    setOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    preferDefaults,
    defaults?.eventType,
    defaults?.city,
    defaults?.commune,
    defaults?.guestCount,
    defaults?.budgetMaxUsd,
    defaults?.budgetMaxFc,
    defaults?.eventDate,
    defaults?.eventTitle,
    defaults?.prompt,
    exchangeRate,
  ]);

  const applyBudgetScope = (next: BudgetSimulationScope) => {
    if (next === budgetScope) return;
    if (budgetScope === 'complete' && next !== 'complete') {
      completeFlags.current = { venue: includeVenue, trades: includeTrades, rentals: includeRentals };
    }
    setBudgetScope(next);
    setGuestError('');
    setCityError('');
    if (next === 'drinks') {
      setIncludeVenue(false);
      setIncludeTrades(false);
      setIncludeRentals(false);
      setRefineOpen(true);
      return;
    }
    if (next === 'rentals') {
      setIncludeVenue(false);
      setIncludeTrades(false);
      setIncludeRentals(true);
      return;
    }
    if (next === 'services') {
      setIncludeVenue(false);
      setIncludeTrades(true);
      setIncludeRentals(false);
      return;
    }
    setIncludeVenue(completeFlags.current.venue);
    setIncludeTrades(completeFlags.current.trades);
    setIncludeRentals(completeFlags.current.rentals);
  };

  const run = async () => {
    if (loading) return;
    if (budgetScope === 'drinks') {
      if (!(Number(guestCount) > 0) && wantedDrinkLines.length === 0) {
        setGuestError('Indiquez le nombre d’invités pour chiffrer les boissons.');
        setWizardStepWanted(1);
        setReviewWanted(false);
        setCityError('');
        setError('');
        setActiveTab('create');
        return;
      }
    } else if (!city.trim()) {
      setCityError('Choisissez une ville pour composer les packs du catalogue local.');
      setWizardStepWanted(1);
      setReviewWanted(false);
      setGuestError('');
      setError('');
      setActiveTab('create');
      citySelectRef.current?.focus();
      return;
    }
    setCityError('');
    setGuestError('');
    setHistoryBudgetFc(null);
    const current = getAiSimulationAllowance();
    if (!current.canSimulate) {
      setPurchaseModalOpen(true);
      setError('Plus de simulations disponibles. Rechargez des jetons de recherche pour continuer.');
      publishAllowance(current);
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setError('Vous semblez hors ligne. Vérifiez votre connexion Internet puis réessayez.');
      return;
    }
    unlockAudioNotifications();
    setLoading(true);
    setError('');
    setSaveMessage('');
    try {
      const criteria = currentCriteria();
      const data = (await api.post('/public/event-plan-ai', simulationEndpointBody({
        eventType,
        city,
        commune,
        latitude: origin?.lat,
        longitude: origin?.lng,
        guestCount: guestCount ? Number(guestCount) : undefined,
        budgetMaxFc: budgetMaxFcCalculated > 0 ? budgetMaxFcCalculated : undefined,
        budgetMaxUsd: budgetMaxUsdCalculated > 0 ? budgetMaxUsdCalculated : undefined,
        eventDate: eventDate || undefined,
        prompt: prompt.trim() || undefined,
        includeVenue,
        includeTrades,
        includeRentals,
        budgetScope,
        priceSource,
        keepVenueSlug: keepVenue ? defaults?.keepVenueSlug : undefined,
        keepServiceSlugs: defaults?.keepServiceSlugs || [],
        ...criteria,
      }))) as EventPlanAiResult & { historyId?: string; remaining?: number; allowance?: AiAllowance };
      const packages = Array.isArray(data.packages) ? data.packages : [];
      const nextResult = { ...data, packages, criteria };
      const nextSelected = packages[1]?.id || packages[0]?.id || null;
      setResult(nextResult);
      setSelectedId(nextSelected);
      setPackModalOpen(true);
      setReviewWanted(packages.length > 0);
      if (data.allowance) {
        publishAllowance(applyServerAllowance(data.allowance));
      } else {
        publishAllowance(consumeAiSimulation());
      }
      writeCachedAiSimulation({
        brief: {
          prompt,
          eventType,
          city,
          commune,
          guestCount: guestCount ? Number(guestCount) : null,
          budgetMaxFc: budgetMaxFcCalculated > 0 ? budgetMaxFcCalculated : null,
          budgetMaxUsd: budgetMaxUsdCalculated > 0 ? budgetMaxUsdCalculated : null,
          eventDate,
          ...criteria,
        },
        result: nextResult,
        selectedId: nextSelected,
        savedAt: new Date().toISOString(),
      });
      if (data.historyId) setActiveHistoryId(data.historyId);
      void fetchAiSimulationHistory().then(setHistory);
      playAiGenerationCompleteSound();
    } catch (err: unknown) {
      const status = err && typeof err === 'object' && 'status' in err
        ? Number((err as { status?: number }).status)
        : 0;
      if (status === 402) {
        setPurchaseModalOpen(true);
        void syncDeviceAiTokensWithBackend(api).then(publishAllowance);
        setError('Solde de simulations épuisé. Rechargez pour générer de nouveaux packs.');
      } else if (status === 429) {
        setError('Trop de requêtes simultanées. Veuillez patienter une minute avant de relancer.');
      } else if (status === 503 || status === 504) {
        setError('Le service d’estimation IA est temporairement saturé. Veuillez réessayer dans un instant.');
      } else if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setError('Connexion interrompue. Vérifiez votre accès Internet puis réessayez.');
      } else {
        setError(err instanceof Error ? err.message : 'Simulation impossible. Réessayez dans un instant.');
      }
      setResult(null);
      setSelectedId(null);
    } finally {
      setLoading(false);
    }
  };

  const shareResult = async () => {
    if (!result?.packages.length) return;
    const params = new URLSearchParams({ studio: 'budget', type: eventType });
    if (Number(guestCount) > 0) params.set('guests', guestCount);
    if (city) params.set('city', city);
    if (budgetMaxUsdCalculated > 0) params.set('budget', String(budgetMaxUsdCalculated));
    if (eventDate) params.set('date', eventDate);
    const heading = [
      LISTING_EVENT_TYPES.find((item) => item.id === eventType)?.label,
      Number(guestCount) > 0 ? `${guestCount} invités` : '',
      city,
    ].filter(Boolean).join(' · ');
    const lines = result.packages.map((pack) =>
      `${pack.label} : ${formatFc(pack.estimatedTotalFc)} (≈ ${Math.round(pack.estimatedTotalFc / exchangeRate).toLocaleString('fr-FR')} $)`);
    try {
      const outcome = await shareOrCopy({
        title: `Budget ${heading}`,
        text: [heading, ...lines].join('\n'),
        url: `/simulateur?${params.toString()}`,
        copyText: true,
      });
      setShareMessage(outcome === 'copied' ? 'Estimation copiée : collez-la dans votre message.' : '');
    } catch {
      setShareMessage('Partage impossible sur cet appareil.');
    }
  };

  const saveSelectedPack = async () => {
    if (!selected || saveBusy) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setError('Connexion indisponible. Vérifiez votre accès Internet pour sauvegarder ce pack.');
      return;
    }
    setSaveBusy(true);
    setSaveMessage('');
    try {
      const items = snapshotPlanItems(selected.venue ? [selected.venue, ...selected.services] : selected.services);
      await api.post('/marketplace/event-packs', {
        name: `${selected.label} · ${city || 'EventMaster'}`,
        eventType,
        budgetFc: budgetValue > 0 ? budgetValue : selected.estimatedTotalFc,
        city: city || undefined,
        guestCount: guestCount ? Number(guestCount) : undefined,
        eventDate: eventDate || undefined,
        source: 'search',
        styleLabel: selected.label,
        items,
      });
      setSaveMessage('Pack retenu. Vous le retrouvez dans Catalogue → Packs.');
    } catch (err: unknown) {
      setSaveMessage(err instanceof Error ? err.message : 'Impossible de retenir ce pack.');
    } finally {
      setSaveBusy(false);
    }
  };

  const toggleChip = <T extends string>(value: T, current: T | '', set: (next: T | '') => void) => {
    set(current === value ? '' : value);
  };

  const isBudgetBlocked = site?.studioVisibility?.budget === false;
  const launchLabel = allowance.unlimited
    ? 'Lancer la simulation'
    : `Lancer la simulation · ${AI_SIMULATION_TOKEN_COST} jeton${AI_SIMULATION_TOKEN_COST > 1 ? 's' : ''}`;
  const wizardKeys = budgetScope === 'drinks'
    ? (['type', 'guests'] as const)
    : (['type', 'place', 'guests', 'wishes'] as const);
  const wizardStep = Math.min(wizardStepWanted, wizardKeys.length - 1);
  const wizardLast = wizardStep === wizardKeys.length - 1;
  const question = wizardKeys[wizardStep];
  /** Les formules sont prêtes : elles prennent la place des questions. */
  const reviewing = reviewWanted && Boolean(result?.packages.length);
  const goToWizardStep = (next: number) => {
    setWizardStepWanted(next);
    const top = briefCardRef.current?.getBoundingClientRect().top;
    if (top != null && top < 80) briefCardRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  const goWizardNext = () => {
    if (question === 'place' && !city.trim()) {
      setCityError('Choisissez une ville pour composer les packs du catalogue local.');
      citySelectRef.current?.focus();
      return;
    }
    goToWizardStep(wizardStep + 1);
  };
  const recalcLabel = allowance.unlimited
    ? 'Recalculer'
    : `Recalculer · ${AI_SIMULATION_TOKEN_COST} jeton${AI_SIMULATION_TOKEN_COST > 1 ? 's' : ''}`;
  const placeLabel = [neighborhood, commune, city].filter(Boolean).join(', ');
  /** Récapitulatif : seulement ce qui est déjà rempli. */
  const recapRows = [
    { label: 'Événement', value: LISTING_EVENT_TYPES.find((item) => item.id === eventType)?.label },
    { label: 'Lieu', value: budgetScope === 'drinks' ? '' : placeLabel },
    { label: 'Invités', value: Number(guestCount) > 0 ? guestCount : '' },
    {
      label: 'Date',
      value: eventDate
        ? new Date(`${eventDate}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
        : '',
    },
    { label: 'Budget max', value: budgetMaxUsdCalculated > 0 ? `${budgetMaxUsdCalculated.toLocaleString('fr-FR')}\u00a0$` : '' },
  ].filter((row) => row.value);
  /** Le même récapitulatif sur une ligne (téléphone, écran des formules). */
  const briefLine = recapRows
    .map((row) => (row.label === 'Invités' ? `${row.value} invités` : row.label === 'Budget max' ? `${row.value} max` : row.value))
    .join(' · ');
  const briefHint = budgetScope === 'drinks'
    ? (wantedDrinkLines.length > 0
      ? 'La commande précise remplace le calcul par invité. Vous pouvez lancer.'
      : Number(guestCount) > 0
        ? 'Les quantités suivront les invités. Passez en commande précise seulement si vous voulez un nombre exact.'
        : 'Indiquez les invités, ou ouvrez Affiner et choisissez Commande précise.')
    : !city.trim()
      ? 'Commencez par la ville : le catalogue local en dépend.'
      : budgetMaxFcCalculated <= 0
        ? 'Indiquez un budget maximum pour situer les trois formules.'
        : Number(guestCount) > 0
          ? 'Le brief est prêt. Affiner les marques ou les métiers reste facultatif.'
          : 'Ajoutez le nombre d’invités pour dimensionner la salle, les chaises et les boissons.';

  const briefReady = budgetScope === 'drinks'
    ? Number(guestCount) > 0 || wantedDrinkLines.length > 0
    : Boolean(city.trim()) && budgetMaxFcCalculated > 0 && Number(guestCount) > 0;

  const errorAlert = error ? (
    <Alert variant="error">
      <div className="space-y-2">
        <p>{error}</p>
        {error.toLowerCase().includes('aucune salle') || error.toLowerCase().includes('élargir') ? (
          <p className="text-xs opacity-90">
            Essayez une autre commune, toute la ville, ou un budget plus large.
          </p>
        ) : null}
        {!allowance.unlimited && /jeton|simulation|recharge/i.test(error) ? (
          <AiTokenBuyButton
            variant="primary"
            size="sm"
            onClick={() => setPurchaseModalOpen(true)}
          />
        ) : null}
      </div>
    </Alert>
  ) : null;

  if (isBudgetBlocked) {
    return (
      <section
        aria-label="Simulateur budget IA - Fonctionnalité à venir"
        className={cn(
          'rounded-[var(--radius-card)] border border-festive-accent/30 bg-surface p-6 sm:p-8 space-y-5 text-center shadow-xs',
          className,
        )}
      >
        <div className="w-14 h-14 rounded-2xl bg-festive-accent-soft text-festive-accent mx-auto flex items-center justify-center border border-festive-accent/30">
          <Clock className="w-7 h-7" />
        </div>

        <div className="space-y-2 max-w-lg mx-auto">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full bg-festive-accent-soft text-foreground border border-festive-accent/40">
            <Sparkles className="w-3.5 h-3.5" />
            Fonctionnalité à venir
          </span>
          <h3 className="text-lg font-bold text-foreground">
            Simulateur de Budget & Formules IA
          </h3>
          <p className="text-xs sm:text-sm text-muted leading-relaxed">
            Cette fonctionnalité d’estimation et de calcul automatique de formules budgétaires par intelligence artificielle est actuellement en cours de préparation et réservée pour un déploiement futur. Elle n’est pas utilisable pour le moment.
          </p>
        </div>

        <div className="p-4 rounded-xl bg-surface-muted/60 border border-border max-w-md mx-auto text-left space-y-2">
          <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
            <Wand2 className="w-3.5 h-3.5 text-primary-solid" />
            Ce que proposera cette fonctionnalité prochainement :
          </p>
          <ul className="text-xs text-muted space-y-1.5 list-disc list-inside">
            <li>Chiffrage instantané en 3 formules réelles (Éco, Équilibré, Confort)</li>
            <li>Recommandation des salles et prestataires certifiés du catalogue</li>
            <li>Devis personnalisables en Francs Congolais (CDF) et Dollars (USD)</li>
          </ul>
        </div>

        <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
          <Button href="/marketplace" variant="primary" size="sm">
            Explorer le catalogue de prestataires
          </Button>
        </div>
      </section>
    );
  }

  const gpsControls = (
    <>
            <div className="sm:col-span-2 flex flex-col sm:flex-row sm:items-center gap-2">
              <button
                type="button"
                disabled={geoBusy}
                aria-pressed={Boolean(origin)}
                aria-busy={geoBusy || undefined}
                aria-describedby={`${tabsId}-place-hint`}
                onClick={() => {
                  setGeoError('');
                  if (!navigator.geolocation) {
                    setGeoError('Cet appareil ne partage pas sa position.');
                    return;
                  }
                  setGeoBusy(true);
                  navigator.geolocation.getCurrentPosition(
                    (position) => {
                      setOrigin({ lat: position.coords.latitude, lng: position.coords.longitude });
                      setGeoBusy(false);
                    },
                    () => {
                      setOrigin(null);
                      setGeoError('Position refusée. Les prestataires restent classés par ville et commune.');
                      setGeoBusy(false);
                    },
                    { enableHighAccuracy: true, timeout: 8000 },
                  );
                }}
                className={cn(CHIP, 'w-full sm:w-auto whitespace-normal', embedded && 'rounded-[6px]', studioChoiceTone(Boolean(origin)))}
              >
                <MapPin className="w-3.5 h-3.5 mr-1 shrink-0" aria-hidden />
                {geoBusy ? 'Localisation…' : origin ? 'Position GPS utilisée' : 'Utiliser ma position GPS'}
              </button>
              {origin ? (
                <button
                  type="button"
                  onClick={() => setOrigin(null)}
                  className="min-h-11 px-2 text-xs font-semibold text-muted hover:text-foreground rounded-[var(--radius-button)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                >
                  Retirer le GPS
                </button>
              ) : null}
            </div>
            <p
              id={`${tabsId}-place-hint`}
              hidden={!geoError && !origin}
              className={cn('sm:col-span-2 text-xs', geoError ? 'text-danger font-medium' : 'text-muted')}
              role={geoError ? 'alert' : undefined}
            >
              {geoError
                || (origin
                  ? 'Les services et locations les plus proches passent devant.'
                  : commune
                    ? 'Le quartier et le GPS classent les prestataires et le matériel.'
                    : 'Choisissez une commune pour afficher les quartiers. Le GPS classe aussi sans quartier.')}
            </p>
    </>
  );

  const refineControls = (
    <>
          <BudgetSimulationCriteria
            scope={budgetScope}
            selectedBrandIds={wantedBrandIds}
            onToggleBrand={(id) => setWantedBrandIds((prev) => prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id])}
            selectedSaleUnits={wantedSaleUnits}
            onToggleSaleUnit={(unit) => setWantedSaleUnits((prev) => prev.includes(unit) ? prev.filter((item) => item !== unit) : [...prev, unit])}
            orderLines={wantedDrinkLines}
            onChangeOrderLines={setWantedDrinkLines}
            onClearCatalog={() => {
              setWantedBrandIds([]);
              setWantedSaleUnits([]);
            }}
            selectedCategories={wantedCategories}
            onToggleCategory={(id) => setWantedCategories((prev) => prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id])}
          />
          {budgetScope !== 'drinks' ? (
          <div className="rounded-[var(--radius-card)] border border-border">
            <button
              type="button"
              onClick={() => setAdvancedOpen((value) => !value)}
              aria-expanded={advancedOpen}
              aria-controls={`${tabsId}-advanced`}
              className="w-full flex items-center justify-between gap-2 min-h-11 px-3 py-2 text-left text-xs font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              Plus de paramètres
              <ChevronDown className={cn('w-4 h-4 text-muted transition', advancedOpen && 'rotate-180')} />
            </button>
            {advancedOpen ? (
              <div id={`${tabsId}-advanced`} className="px-3 pb-3 space-y-3 border-t border-border pt-3">
                <div className="space-y-1.5">
                  <p className={FIELD_LABEL}>Ambiance</p>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Ambiance">
                    {AI_AMBIANCES.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={ambiance === item.id}
                        onClick={() => toggleChip(item.id, ambiance, setAmbiance)}
                        className={cn(CHIP, studioChoiceTone(ambiance === item.id))}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <p className={FIELD_LABEL}>Moment</p>
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Moment">
                      {AI_MOMENTS.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          aria-pressed={moment === item.id}
                          onClick={() => toggleChip(item.id, moment, setMoment)}
                          className={cn(CHIP, studioChoiceTone(moment === item.id))}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <p className={FIELD_LABEL}>Lieu</p>
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Cadre du lieu">
                      {AI_SETTINGS.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          aria-pressed={setting === item.id}
                          onClick={() => toggleChip(item.id, setting, setSetting)}
                          className={cn(CHIP, studioChoiceTone(setting === item.id))}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="space-y-1">
                  <Input
                    label={budgetCurrency === 'USD' ? 'Budget minimum ($ USD)' : 'Budget minimum (FC CDF)'}
                    type="number"
                    min={0}
                    value={budgetMinInputVal}
                    onChange={(e) => setBudgetMinInputVal(e.target.value)}
                    placeholder={budgetCurrency === 'USD' ? 'Optionnel (ex: 500 $)' : 'Optionnel (ex: 1 400 000 FC)'}
                  />
                  {budgetMinFcCalculated > 0 ? (
                    <p className="text-xs text-muted text-right px-0.5">
                      {budgetCurrency === 'USD' ? (
                        <>Calculé en francs : <span className="font-semibold text-primary-solid">{budgetMinFcCalculated.toLocaleString('fr-FR')} FC</span></>
                      ) : (
                        <>Calculé en dollars : <span className="font-semibold text-primary-solid">{budgetMinUsdCalculated.toLocaleString('fr-FR')} $</span></>
                      )}
                    </p>
                  ) : null}
                </div>
                {includeVenue ? (
                  <div className="space-y-1.5">
                    <p className={FIELD_LABEL}>Équipements salle</p>
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Équipements salle">
                      {VENUE_PARAM_AMENITIES.map((item) => {
                        const active = venueAmenities.includes(item.id);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setVenueAmenities((prev) =>
                              prev.includes(item.id) ? prev.filter((id) => id !== item.id) : [...prev, item.id],
                            )}
                            className={cn(CHIP, studioChoiceTone(active))}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
          ) : null}
    </>
  );

  const budgetSplit = budgetScope === 'drinks' ? null : (
    <BudgetSplitPreview
      eventType={eventType}
      budgetFc={budgetMaxFcCalculated}
      exchangeRate={exchangeRate}
      currency={budgetCurrency}
      includeVenue={includeVenue}
      includeTrades={includeTrades}
      includeRentals={includeRentals}
      wantedCategories={wantedCategories}
    />
  );

  const loader = (
      <AiBudgetFullscreenLoader
        active={loading}
        stageHint={
          result?.packages.length
            ? 'Actualisation des formules à partir du catalogue…'
            : 'Recherche dans le catalogue, puis recommandation…'
        }
      />
  );

  const modals = (
    <>
      <AiSimulationPackModal
        open={packModalOpen}
        onClose={() => setPackModalOpen(false)}
        result={result}
        selectedId={selectedId}
        onSelectPack={setSelectedId}
        budgetMaxFc={historyBudgetFc ?? budgetValue}
        eventDate={eventDate}
        guestCount={guestCount ? Number(guestCount) : undefined}
        isLoggedIn={isLoggedIn}
        canCreateEvents={canCreateEvents}
        saveBusy={saveBusy}
        saveMessage={saveMessage}
        onSavePack={onApply ? undefined : () => void saveSelectedPack()}
        onBuyTokens={() => {
          setPackModalOpen(false);
          setPurchaseModalOpen(true);
        }}
        onApply={onApply ? (pack) => {
          onApply(pack);
          setPackModalOpen(false);
        } : undefined}
        applyLabel={applyLabel}
        onApplyAll={onApplyAll ? (packs) => {
          onApplyAll(packs);
          setPackModalOpen(false);
        } : undefined}
        onOpenListing={onOpenListing}
      />

      <AiTokenPurchaseModal
        open={purchaseModalOpen}
        onClose={() => setPurchaseModalOpen(false)}
        onSuccess={() => {
          void syncDeviceAiTokensWithBackend(api).then(publishAllowance);
        }}
      />
    </>
  );

  if (short) {
    const complete = budgetScope === 'complete';
    const nothingWanted = complete && !includeVenue && !includeTrades && !includeRentals;
    const showDetails = editingEvent || Boolean(cityError || guestError) || (budgetScope !== 'drinks' && !city.trim());
    const summary = [
      LISTING_EVENT_TYPES.find((item) => item.id === eventType)?.label,
      eventDate ? new Date(`${eventDate}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : null,
      [commune, city].filter(Boolean).join(', ') || null,
      Number(guestCount) > 0 ? `${guestCount} invité${Number(guestCount) > 1 ? 's' : ''}` : null,
    ].filter(Boolean).join(' · ');
    const needs = [
      { label: 'Salle', checked: includeVenue, set: setIncludeVenue },
      { label: 'Prestataires', checked: includeTrades, set: setIncludeTrades },
      { label: 'Matériel', checked: includeRentals, set: setIncludeRentals },
    ];
    const proposeLabel = allowance.unlimited
      ? 'Proposer'
      : `Proposer · ${AI_SIMULATION_TOKEN_COST} jeton${AI_SIMULATION_TOKEN_COST > 1 ? 's' : ''}`;
    const link =
      'inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-primary hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';

    return (
      <div className={cn('space-y-5', className)}>
        {shortHistory ? (
          <div className="space-y-3">
            <button type="button" onClick={() => setShortHistory(false)} className={cn(link, '-ml-3')}>
              Retour
            </button>
            {history.length > 0 ? (
              <AiSimulationHistoryList
                items={history}
                activeId={activeHistoryId}
                onOpen={(item) => {
                  // La proposition passée s’ouvre sans écraser les informations de l’événement.
                  const cached = historyItemToCache(item);
                  setResult(cached.result);
                  setSelectedId(cached.selectedId);
                  setActiveHistoryId(item.id);
                  setHistoryBudgetFc(Number(cached.brief.budgetMaxFc) || null);
                  setSaveMessage('');
                  setPackModalOpen(true);
                }}
              />
            ) : (
              <p className="text-sm text-muted">Aucune proposition pour l’instant.</p>
            )}
          </div>
        ) : (
          <>
            <div className="rounded-2xl bg-surface-muted/60 p-3">
              <div className="flex items-center gap-3">
                <p className="min-w-0 flex-1 pl-1 text-sm font-medium">{summary}</p>
                <button
                  type="button"
                  aria-expanded={showDetails}
                  onClick={() => setEditingEvent((value) => !value)}
                  className={cn(link, 'shrink-0')}
                >
                  {showDetails ? 'Fermer' : 'Modifier'}
                </button>
              </div>
              {showDetails ? (
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="space-y-1">
                    <span className={FIELD_LABEL}>Type d’événement</span>
                    <select value={eventType} onChange={(e) => setEventType(e.target.value as ListingEventTypeId)} className={SHORT_FIELD}>
                      {LISTING_EVENT_TYPES.map((item) => (
                        <option key={item.id} value={item.id}>{item.label}</option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className={FIELD_LABEL}>Date</span>
                    <input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} className={SHORT_FIELD} />
                  </label>
                  {budgetScope !== 'drinks' ? (
                    <>
                      <label className="space-y-1">
                        <span className={FIELD_LABEL}>Ville</span>
                        <select
                          ref={citySelectRef}
                          value={city}
                          aria-invalid={cityError ? true : undefined}
                          onChange={(e) => {
                            setCity(e.target.value);
                            setCommune('');
                            setNeighborhood('');
                            setCityError('');
                          }}
                          className={cn(SHORT_FIELD, cityError && 'border-danger/40')}
                        >
                          <option value="">Choisir une ville</option>
                          {marketplaceCities.map((name) => (
                            <option key={name} value={name}>{name}</option>
                          ))}
                        </select>
                        {cityError ? <span role="alert" className="block text-xs font-medium text-danger">{cityError}</span> : null}
                      </label>
                      <label className="space-y-1">
                        <span className={FIELD_LABEL}>Commune</span>
                        <select
                          value={commune}
                          onChange={(e) => {
                            setCommune(e.target.value);
                            setNeighborhood('');
                          }}
                          className={SHORT_FIELD}
                        >
                          <option value="">Toutes</option>
                          {communes.map((item) => (
                            <option key={item.name} value={item.name}>{item.name}</option>
                          ))}
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className={FIELD_LABEL}>Quartier</span>
                        <select value={neighborhood} disabled={!commune} onChange={(e) => setNeighborhood(e.target.value)} className={cn(SHORT_FIELD, 'disabled:opacity-55')}>
                          <option value="">Tous</option>
                          {neighborhoods.map((name) => (
                            <option key={name} value={name}>{name}</option>
                          ))}
                        </select>
                      </label>
                    </>
                  ) : null}
                  <label className="space-y-1">
                    <span className={FIELD_LABEL}>Invités</span>
                    <input
                      type="number"
                      min={1}
                      value={guestCount}
                      onChange={(e) => {
                        setGuestCount(e.target.value);
                        setGuestError('');
                      }}
                      className={SHORT_FIELD}
                    />
                    {guestError ? <span role="alert" className="block text-xs font-medium text-danger">{guestError}</span> : null}
                  </label>
                </div>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <label htmlFor={`${tabsId}-short-budget`} className="block text-sm font-semibold">Budget maximum</label>
              <div className="flex items-center gap-2">
                <input
                  id={`${tabsId}-short-budget`}
                  inputMode="numeric"
                  value={budgetInputVal}
                  onChange={(e) => setBudgetInputVal(e.target.value)}
                  placeholder={budgetCurrency === 'USD' ? 'Ex. 3 000' : 'Ex. 8 500 000'}
                  className={cn(SHORT_FIELD, 'min-w-0 flex-1')}
                />
                <div role="group" aria-label="Devise" className={cn('inline-flex shrink-0', SEGMENTED_TRACK)}>
                  {(['USD', 'CDF'] as const).map((currency) => (
                    <button
                      key={currency}
                      type="button"
                      aria-pressed={budgetCurrency === currency}
                      onClick={() => handleCurrencySwitch(currency)}
                      className={segmentedItem(budgetCurrency === currency)}
                    >
                      {currency === 'USD' ? '$' : 'FC'}
                    </button>
                  ))}
                </div>
              </div>
              {budgetMaxFcCalculated > 0 ? (
                <p className="text-xs text-muted tabular-nums">
                  {budgetCurrency === 'USD'
                    ? `${budgetMaxFcCalculated.toLocaleString('fr-FR')} FC`
                    : `${budgetMaxUsdCalculated.toLocaleString('fr-FR')} $`}
                </p>
              ) : null}
            </div>

            {complete ? (
              <div className="space-y-1.5">
                <p className="text-sm font-semibold">Il me faut</p>
                <div role="group" aria-label="Il me faut" className="flex flex-wrap gap-2">
                  {needs.map((need) => (
                    <button
                      key={need.label}
                      type="button"
                      aria-pressed={need.checked}
                      onClick={() => need.set(!need.checked)}
                      className={cn(SHORT_CHIP, need.checked ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-surface text-muted')}
                    >
                      {need.checked ? <Check className="w-4 h-4" /> : null}
                      {need.label}
                    </button>
                  ))}
                  {includeVenue && defaults?.keepVenueSlug ? (
                    <button
                      type="button"
                      aria-pressed={keepVenue}
                      onClick={() => setKeepVenue((value) => !value)}
                      className={cn(SHORT_CHIP, keepVenue ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-surface text-muted')}
                    >
                      {keepVenue ? <Check className="w-4 h-4" /> : null}
                      Garder ma salle
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            <label className="block space-y-1.5">
              <span className="block text-sm font-semibold">Une précision ?</span>
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                rows={2}
                placeholder="Facultatif : ambiance chic, DJ, habits…"
                className={cn(SHORT_FIELD, 'resize-y py-2.5')}
              />
            </label>

            <div className="border-t border-border pt-1">
              <button
                type="button"
                aria-expanded={optionsOpen}
                onClick={() => setOptionsOpen((value) => !value)}
                className="flex min-h-11 w-full items-center justify-between gap-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                Options
                <ChevronDown className={cn('w-4 h-4 text-muted transition', optionsOpen && 'rotate-180')} />
              </button>
              {optionsOpen ? (
                <div className="space-y-3 pt-2">
                  <BudgetSimulationScopePicker compact value={budgetScope} onChange={applyBudgetScope} />
                  <PriceSourcePicker value={priceSource} onChange={setPriceSource} />
                  {budgetScope !== 'drinks' ? <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{gpsControls}</div> : null}
                  {refineControls}
                  <label className="block space-y-1">
                    <span className={FIELD_LABEL}>Partir d’un exemple</span>
                    <select
                      value=""
                      onChange={(e) => {
                        const model = EVENT_PREP_PROMPT_MODELS.find((item) => item.id === e.target.value);
                        if (!model) return;
                        setCommune('');
                        setNeighborhood('');
                        applyDefaults({
                          eventType: model.eventType,
                          city: model.city,
                          guestCount: model.guestCount,
                          budgetMaxUsd: model.budgetMaxUsd,
                          prompt: model.prompt,
                        });
                      }}
                      className={SHORT_FIELD}
                    >
                      <option value="">Choisir</option>
                      {EVENT_PREP_PROMPT_MODELS.map((model) => (
                        <option key={model.id} value={model.id}>{model.title}</option>
                      ))}
                    </select>
                  </label>
                  {!allowance.unlimited && allowance.canSimulate ? (
                    <AiTokenBuyButton compact variant="secondary" onClick={() => setPurchaseModalOpen(true)} />
                  ) : null}
                </div>
              ) : null}
            </div>

            {errorAlert}
            {result?.warnings?.[0] ? <Alert variant="warning">{result.warnings[0]}</Alert> : null}

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              {allowance.canSimulate || loading ? (
                <Button
                  type="button"
                  onClick={() => void run()}
                  loading={loading}
                  disabled={nothingWanted}
                  leftIcon={<Sparkles className="w-4 h-4" />}
                  className="min-h-12 rounded-full px-6"
                >
                  {proposeLabel}
                </Button>
              ) : (
                <AiTokenBuyButton variant="primary" size="md" className="min-h-12" onClick={() => setPurchaseModalOpen(true)} />
              )}
              <div className="flex flex-wrap items-center justify-center gap-1">
                {result?.packages.length ? (
                  <button type="button" onClick={() => setPackModalOpen(true)} className={link}>
                    Voir la proposition
                  </button>
                ) : null}
                <button type="button" onClick={() => setShortHistory(true)} className={link}>
                  {history.length > 0 ? `Historique · ${history.length}` : 'Historique'}
                </button>
              </div>
            </div>
            {nothingWanted ? <p role="status" className="text-xs text-muted">Cochez au moins un besoin.</p> : null}
          </>
        )}
        {loader}
        {modals}
      </div>
    );
  }

  const applyExample = (model: EventPrepPromptModel) => {
    setCommune('');
    setNeighborhood('');
    applyDefaults({
      eventType: model.eventType,
      city: model.city,
      commune: model.commune,
      guestCount: model.guestCount,
      budgetMaxUsd: model.budgetMaxUsd,
      prompt: model.prompt,
    });
    // L’exemple remplit tout : on arrive directement à la dernière question.
    setWizardStepWanted(wizardKeys.length - 1);
    setReviewWanted(false);
    setActiveTab('create');
  };

  if (embedded) {
    const scopeLabel = BUDGET_SCOPE_OPTIONS.find((item) => item.id === budgetScope)?.label;
    const launchButton = allowance.canSimulate || loading ? (
      <Button
        onClick={() => void run()}
        loading={loading}
        leftIcon={<Sparkles className="hidden sm:block w-4 h-4" aria-hidden />}
        className="max-lg:flex-1 lg:min-w-[180px] min-h-[52px] max-sm:px-3 text-[15px] sm:text-base"
      >
        {result?.packages.length && !loading ? recalcLabel : launchLabel}
      </Button>
    ) : (
      <AiTokenBuyButton
        variant="primary"
        size="md"
        className="max-lg:flex-1 min-h-[52px]"
        onClick={() => setPurchaseModalOpen(true)}
      />
    );

    return (
      <section className={cn('min-w-0 space-y-6', className)}>
        {activeTab === 'create' && reviewing ? null : (
          <div ref={briefCardRef} className="scroll-mt-24">
            <div className="flex min-h-11 items-end justify-between gap-2 sm:gap-4">
              <h2 id={`${tabsId}-question`} className="em-question-title">
                {activeTab === 'prompts' ? 'Exemples' : activeTab === 'history' ? 'Historique' : QUESTION_TITLE[question]}
              </h2>
              <StudioQuietLinks
                value={activeTab}
                onChange={setActiveTab}
                idPrefix={tabsId}
                only={history.length > 0 ? undefined : 'prompts'}
                className={cn('-mb-2', activeTab === 'create' && wizardStep > 0 && 'max-sm:hidden')}
              />
            </div>
            {activeTab === 'create' ? (
              <>
                <p className="sr-only" aria-live="polite">Question {wizardStep + 1} sur {wizardKeys.length}</p>
                <div className="mt-3 flex gap-1.5" aria-hidden>
                  {wizardKeys.map((key, index) => (
                    <span
                      key={key}
                      className={cn(
                        'h-1 flex-1 rounded-full transition-colors duration-300 motion-reduce:transition-none',
                        index <= wizardStep ? 'bg-primary-solid dark:bg-primary' : 'bg-[#dedbd3] dark:bg-[#3a4944]',
                      )}
                    />
                  ))}
                </div>
              </>
            ) : null}
          </div>
        )}

        {activeTab === 'prompts' ? (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {EVENT_PREP_PROMPT_MODELS.map((model) => (
              <li key={model.id}>
                <button
                  type="button"
                  onClick={() => applyExample(model)}
                  className={cn(
                    'h-full w-full rounded-[8px] border-[1.5px] p-5 text-left transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                    studioChoiceTone(prompt.trim() === model.prompt.trim()),
                  )}
                >
                  <span className="block text-[17px] font-semibold">{model.title}</span>
                  <span className="mt-1 block text-sm text-muted">{model.summary}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : activeTab === 'history' ? (
          history.length > 0 ? (
            <div className={cn(STUDIO_CARD, 'p-[clamp(18px,2.6vw,32px)]')}>
              <AiSimulationHistoryList
                items={history}
                activeId={activeHistoryId}
                onOpen={(item) => {
                  applyCached(historyItemToCache(item), item.id, true);
                  setPackModalOpen(true);
                }}
              />
            </div>
          ) : (
            <p className="text-[15px] text-muted">Aucune simulation pour l’instant.</p>
          )
        ) : reviewing ? null : (
          <div
            className={cn(
              'grid grid-cols-1 gap-4',
              question === 'type'
                ? 'lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-y-5'
                : 'lg:grid-cols-[340px_minmax(0,1fr)] lg:grid-rows-[1fr_auto] lg:gap-0 lg:rounded-[8px] lg:bg-surface',
            )}
          >
            {question === 'type' ? (
              <>
                <div className="lg:col-span-2">
                  <StudioEventTiles
                    value={eventType}
                    onChange={setEventType}
                    name={`${tabsId}-type`}
                    labelledBy={`${tabsId}-question`}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-x-1 text-sm text-muted">
                  <p>
                    {scopeLabel}{budgetScope === 'complete' ? '' : ' seulement'}, {PRICE_SOURCE_SUMMARY[priceSource]}
                  </p>
                  <button
                    type="button"
                    aria-expanded={settingsOpen}
                    aria-controls={`${tabsId}-settings`}
                    onClick={() => setSettingsOpen((value) => !value)}
                    className={cn(STUDIO_LINK, 'shrink-0')}
                  >
                    {settingsOpen ? 'Fermer' : 'Modifier'}
                  </button>
                </div>
                {settingsOpen ? (
                  <div
                    id={`${tabsId}-settings`}
                    className="space-y-4 rounded-[8px] bg-surface p-4 sm:p-5 lg:col-span-2 lg:row-start-3"
                  >
                    <BudgetSimulationScopePicker compact value={budgetScope} onChange={applyBudgetScope} />
                    <PriceSourcePicker value={priceSource} onChange={setPriceSource} />
                  </div>
                ) : null}
              </>
            ) : (
              <>
                <div className="lg:hidden">
                  <StudioBriefLine type={eventType} text={briefLine} />
                </div>
                <aside className="max-lg:hidden lg:row-span-2">
                  <StudioBriefPhoto
                    type={eventType}
                    title={recapRows[0]?.value || ''}
                    rows={recapRows.slice(1)}
                  />
                </aside>
              </>
            )}

            {question === 'type' ? null : (
            <div
              role="group"
              aria-labelledby={`${tabsId}-question`}
              className="min-w-0 rounded-[8px] bg-surface p-[clamp(18px,3vw,36px)]"
            >
              {question === 'place' ? (
                <>
                  <div className="grid grid-cols-1 gap-x-3 gap-y-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor={`${tabsId}-city`} className={STUDIO_LABEL}>Ville</label>
                      <select
                        id={`${tabsId}-city`}
                        ref={citySelectRef}
                        value={city}
                        aria-invalid={cityError ? true : undefined}
                        aria-describedby={cityError ? `${tabsId}-city-error` : undefined}
                        onChange={(e) => {
                          setCity(e.target.value);
                          setCommune('');
                          setNeighborhood('');
                          setCityError('');
                        }}
                        className={cn(STUDIO_FIELD, cityError && 'border-danger/60 focus-visible:border-danger')}
                      >
                        <option value="">Choisir une ville</option>
                        {marketplaceCities.map((name) => (
                          <option key={name} value={name}>{name}</option>
                        ))}
                      </select>
                      {cityError ? (
                        <p id={`${tabsId}-city-error`} className="mt-1.5 text-sm font-medium text-danger" role="alert">
                          {cityError}
                        </p>
                      ) : null}
                    </div>
                    {communes.length > 0 ? (
                      <div>
                        <label htmlFor={`${tabsId}-commune`} className={STUDIO_LABEL}>Commune</label>
                        <select
                          id={`${tabsId}-commune`}
                          value={commune}
                          onChange={(e) => {
                            setCommune(e.target.value);
                            setNeighborhood('');
                          }}
                          className={STUDIO_FIELD}
                        >
                          <option value="">Toutes</option>
                          {communes.map((item) => (
                            <option key={item.name} value={item.name}>{item.name}</option>
                          ))}
                        </select>
                      </div>
                    ) : null}
                    {commune && neighborhoods.length > 0 ? (
                      <div>
                        <label htmlFor={`${tabsId}-neighborhood`} className={STUDIO_LABEL}>Quartier</label>
                        <select
                          id={`${tabsId}-neighborhood`}
                          value={neighborhood}
                          onChange={(e) => setNeighborhood(e.target.value)}
                          className={STUDIO_FIELD}
                        >
                          <option value="">Tous les quartiers</option>
                          {neighborhoods.map((name) => (
                            <option key={name} value={name}>{name}</option>
                          ))}
                        </select>
                      </div>
                    ) : null}
                    {gpsControls}
                  </div>
                </>
              ) : null}

              {question === 'guests' ? (
                <>
                  <div className="grid grid-cols-1 gap-x-3 gap-y-5 sm:grid-cols-2">
                    <div>
                      <label htmlFor={`${tabsId}-guests`} className={STUDIO_LABEL}>Invités</label>
                      <input
                        id={`${tabsId}-guests`}
                        type="number"
                        inputMode="numeric"
                        min={1}
                        value={guestCount}
                        onChange={(e) => {
                          setGuestCount(e.target.value);
                          setGuestError('');
                        }}
                        placeholder="120"
                        aria-invalid={guestError ? true : undefined}
                        aria-describedby={guestError ? `${tabsId}-guest-error` : undefined}
                        className={cn(STUDIO_FIELD, guestError && 'border-danger/60 focus-visible:border-danger')}
                      />
                      {guestError ? (
                        <p id={`${tabsId}-guest-error`} className="mt-1.5 text-sm font-medium text-danger" role="alert">
                          {guestError}
                        </p>
                      ) : null}
                      <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Raccourcis nombre d’invités">
                        {GUEST_PRESETS.map((count) => (
                          <button
                            key={count}
                            type="button"
                            aria-pressed={guestCount === String(count)}
                            onClick={() => {
                              setGuestCount(String(count));
                              setGuestError('');
                            }}
                            className={cn(
                              'inline-flex min-h-11 min-w-11 items-center justify-center rounded-[6px] border px-2.5 text-[13px] font-semibold tabular-nums transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                              guestCount === String(count) ? studioChoiceTone(true) : 'border-border bg-background text-foreground hover:border-primary/50',
                            )}
                          >
                            {count}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label htmlFor={`${tabsId}-date`} className={STUDIO_LABEL}>Date</label>
                      <input
                        id={`${tabsId}-date`}
                        type="date"
                        min={todayKey()}
                        value={eventDate}
                        onChange={(e) => setEventDate(e.target.value)}
                        className={STUDIO_FIELD}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <label htmlFor={`${tabsId}-budget`} className="text-[13px] font-semibold text-foreground">Budget maximum</label>
                        <div role="group" aria-label="Devise du budget" className="inline-flex gap-0.5 rounded-[8px] bg-[var(--em-track)] p-1">
                          {([['USD', '$ USD'], ['CDF', 'FC (CDF)']] as const).map(([currency, label]) => (
                            <button
                              key={currency}
                              type="button"
                              aria-pressed={budgetCurrency === currency}
                              onClick={() => handleCurrencySwitch(currency)}
                              className={cn(
                                'min-h-11 sm:min-h-9 rounded-[6px] px-3 text-[13px] transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                                budgetCurrency === currency
                                  ? 'bg-surface font-semibold text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                                  : 'text-muted hover:text-foreground',
                              )}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <input
                        id={`${tabsId}-budget`}
                        type="number"
                        inputMode="numeric"
                        min={1}
                        value={budgetInputVal}
                        onChange={(e) => setBudgetInputVal(e.target.value)}
                        placeholder={budgetCurrency === 'USD' ? 'Ex. 2 500' : 'Ex. 7 000 000'}
                        aria-describedby={budgetMaxFcCalculated > 0 ? `${tabsId}-budget-equal` : undefined}
                        className={STUDIO_FIELD}
                      />
                      {budgetMaxFcCalculated > 0 ? (
                        <p id={`${tabsId}-budget-equal`} className="mt-1.5 text-sm text-muted tabular-nums">
                          ≈ {budgetCurrency === 'USD'
                            ? `${budgetMaxFcCalculated.toLocaleString('fr-FR')}\u00a0FC`
                            : `${budgetMaxUsdCalculated.toLocaleString('fr-FR')}\u00a0$`}
                          {guestRatio ? ` · ${guestRatio.perGuestUsd.toLocaleString('fr-FR')}\u00a0$ par invité` : ''}
                        </p>
                      ) : null}
                    </div>
                  </div>
                </>
              ) : null}

              {question === 'wishes' ? (
                <>
                  {budgetScope === 'complete' ? (
                    <div className="mb-4 flex flex-wrap gap-x-6 text-sm text-foreground">
                      {([
                        ['Salle', includeVenue, setIncludeVenue],
                        ['Prestataires', includeTrades, setIncludeTrades],
                        ['Matériel & Équipements', includeRentals, setIncludeRentals],
                      ] as const).map(([label, checked, set]) => (
                        <label key={label} className="inline-flex min-h-11 cursor-pointer items-center gap-2.5">
                          <input type="checkbox" className="size-5 shrink-0 accent-primary-solid" checked={checked} onChange={(e) => set(e.target.checked)} />
                          {label}
                        </label>
                      ))}
                    </div>
                  ) : null}
                  <label htmlFor={`${tabsId}-prompt`} className={STUDIO_LABEL}>Décrivez votre événement</label>
                  <textarea
                    id={`${tabsId}-prompt`}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    rows={3}
                    placeholder="Ex. mariage 120 personnes à Gombe, ambiance chic, besoin traiteur + DJ + habits…"
                    className={cn(STUDIO_FIELD, 'min-h-24 resize-y py-3 leading-relaxed')}
                  />
                </>
              ) : null}

              {wizardLast ? (
                <div className="mt-6 border-t border-border pt-2">
                  <button
                    type="button"
                    aria-expanded={refineOpen}
                    aria-controls={`${tabsId}-refine`}
                    onClick={() => setRefineOpen((value) => !value)}
                    className="flex min-h-12 w-full items-center justify-between gap-2 rounded-[6px] text-left text-[15px] font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  >
                    Affiner le calcul
                    <ChevronDown className={cn('w-4 h-4 text-muted transition', refineOpen && 'rotate-180')} aria-hidden />
                  </button>
                  {refineOpen ? (
                    <div id={`${tabsId}-refine`} className="space-y-3 pt-2">
                      {refineControls}
                      {budgetSplit && budgetMaxFcCalculated > 0 ? (
                        <div className="rounded-[8px] border border-border p-4 sm:p-5">{budgetSplit}</div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
            )}

            <div
              className={cn(
                'max-lg:sticky max-lg:z-30 max-lg:bottom-[calc(var(--em-site-bottom-nav)+var(--em-site-install-bar))] md:max-lg:bottom-0',
                question === 'type' ? 'lg:col-start-2 lg:row-start-2' : 'lg:col-start-2 lg:px-9 lg:pb-9',
                'max-lg:-mx-[var(--em-gutter)] max-lg:border-t max-lg:border-border max-lg:bg-surface max-lg:px-[var(--em-gutter)] max-lg:pt-3 max-md:pb-5 md:max-lg:pb-3',
              )}
            >
              {errorAlert ? <div className="mb-3 max-h-40 overflow-y-auto">{errorAlert}</div> : null}
              <div className="flex justify-end gap-2.5">
                {wizardStep > 0 ? (
                  <Button
                    variant="secondary"
                    className="min-h-[52px] px-4 lg:min-w-[180px] lg:text-base"
                    disabled={loading}
                    onClick={() => goToWizardStep(wizardStep - 1)}
                  >
                    Retour
                  </Button>
                ) : null}
                {wizardLast ? launchButton : (
                  <Button className="max-lg:flex-1 lg:min-w-[180px] min-h-[52px] text-base" onClick={goWizardNext}>
                    Suivant
                  </Button>
                )}
              </div>
              {wizardLast && !allowance.canSimulate && !loading ? (
                <p className="mt-2 text-sm text-muted lg:text-right" role="status">Plus de jetons : rechargez pour lancer le calcul.</p>
              ) : null}
            </div>
          </div>
        )}

        {result?.packages.length && activeTab === 'create' ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
              <div>
                <h2 className="em-question-title">
                  {result.packages.length > 1 ? `Vos ${result.packages.length} formules` : 'Votre formule'}
                </h2>
                {reviewing ? (
                  <p className="mt-1 text-sm text-muted">{briefLine}</p>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-2">
                {reviewing ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="text-sm"
                    onClick={() => {
                      setReviewWanted(false);
                      goToWizardStep(0);
                    }}
                  >
                    Modifier
                  </Button>
                ) : null}
                {onDrawRoom && Number(guestCount) > 0 ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="text-sm"
                    leftIcon={<LayoutGrid className="w-4 h-4" />}
                    onClick={() => onDrawRoom(Number(guestCount))}
                  >
                    Dessiner la salle
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="secondary"
                  className="text-sm"
                  leftIcon={<Share2 className="w-4 h-4" />}
                  onClick={() => void shareResult()}
                >
                  Partager
                </Button>
              </div>
              <p role="status" className={cn('w-full text-sm text-muted', !shareMessage && 'hidden')}>{shareMessage}</p>
            </div>

            {resultOutdated && !loading ? (
              <Alert variant="info">Votre demande a changé : relancez le calcul pour mettre ces formules à jour.</Alert>
            ) : null}

            {result.catalog.widenedCommune || result.warnings?.length ? (
              <Alert variant="warning">
                {result.warnings?.[0] || 'Recherche élargie à toute la ville faute de fiches dans la commune.'}
              </Alert>
            ) : null}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
              {result.packages.map((pack) => {
                const recommended = result.packages.length > 1 && pack.id === recommendedPack(result.packages)?.id;
                const packLeftover = budgetValue > 0 ? budgetValue - pack.estimatedTotalFc : null;
                return (
                  <button
                    key={pack.id}
                    type="button"
                    aria-pressed={selected?.id === pack.id}
                    onClick={() => {
                      setSelectedId(pack.id);
                      setPackModalOpen(true);
                    }}
                    className={cn(
                      'group text-left rounded-[8px] bg-surface p-4 sm:p-5 flex flex-col gap-2.5 h-full transition cursor-pointer touch-manipulation',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                      recommended ? 'border-2 border-primary-solid dark:border-primary' : 'border border-border hover:border-primary/40',
                    )}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-display text-lg font-semibold text-foreground">{pack.label}</span>
                      {recommended ? (
                        <span className="text-xs font-semibold px-2.5 py-0.5 rounded-[5px] bg-[#e3f3ec] text-[#275a3d] dark:bg-primary/15 dark:text-primary">
                          Conseillée
                        </span>
                      ) : null}
                    </span>
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-display text-2xl sm:text-3xl leading-tight font-semibold text-foreground tabular-nums">
                        {formatFc(pack.estimatedTotalFc)}
                      </span>
                      <span className="text-sm text-muted tabular-nums">
                        ≈ {Math.round(pack.estimatedTotalFc / exchangeRate).toLocaleString('fr-FR')} $
                      </span>
                    </span>
                    <span className="text-sm text-muted">
                      {`${pack.venue ? '1 salle' : 'Sans salle'} · ${pack.services.length} poste${pack.services.length > 1 ? 's' : ''}`}
                      {pack.missing?.length ? ` · ${pack.missing.length} manquant${pack.missing.length > 1 ? 's' : ''}` : ''}
                      {Number(guestCount) > 0 ? ` · ${formatFc(Math.round(pack.estimatedTotalFc / Number(guestCount)))} par invité` : ''}
                    </span>
                    {packLeftover != null ? (
                      <span className={cn('text-xs font-semibold', packLeftover >= 0 ? 'text-primary-solid dark:text-primary' : 'text-amber-700 dark:text-amber-300')}>
                        {packLeftover >= 0
                          ? `Reste ${formatFc(packLeftover)} sur le budget`
                          : `Dépasse le budget de ${formatFc(Math.abs(packLeftover))}`}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
            <BudgetSearchReport search={result.search} />
            <PackComparisonTable
              packages={result.packages}
              recommendedId={recommendedPack(result.packages)?.id}
              guestCount={Number(guestCount) || 0}
              onOpen={(id) => {
                setSelectedId(id);
                setPackModalOpen(true);
              }}
            />
          </div>
        ) : null}

        {loader}
        {modals}
      </section>
    );
  }

  return (
    <section className={cn('rounded-[var(--radius-card)] border border-border bg-surface p-4 space-y-3', className)}>
      <div className="contents">
      <AiSimulationCounter
        allowance={allowance}
        onBuy={() => setPurchaseModalOpen(true)}
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
        <div className="flex items-center gap-1">
          {([
            ['history', history.length > 0 ? `Historique · ${history.length}` : 'Historique'],
            ['prompts', 'Exemples'],
          ] as Array<[StudioAiTabId, string]>).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={activeTab === id}
              onClick={() => setActiveTab(activeTab === id ? 'create' : id)}
              className={cn(
                'min-h-10 px-3 rounded-[var(--radius-button)] text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                activeTab === id ? 'bg-surface-muted text-foreground font-semibold' : 'text-muted hover:text-foreground',
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {!allowance.unlimited && activeTab !== 'history' ? (
          <AiTokenBuyButton
            compact
            variant={allowance.canSimulate ? 'secondary' : 'primary'}
            onClick={() => setPurchaseModalOpen(true)}
          />
        ) : null}
        {activeTab === 'history' && history.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
            <button
              type="button"
              onClick={() => setActiveTab('create')}
              className="min-h-11 px-3 text-xs font-semibold text-primary-solid hover:underline inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded-[var(--radius-button)]"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>Nouvelle simulation</span>
            </button>
          </div>
        ) : null}
      </div>

      {activeTab === 'prompts' ? (
        <div role="tabpanel" id={studioAiTabPanelId(tabsId, 'prompts')} className="space-y-3 pt-1">
          <p className="text-xs text-muted">
            Un bouton préremplit le brief, le type d’événement et le budget. Ajustez ensuite ville et date.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {EVENT_PREP_PROMPT_MODELS.map((model) => {
              const selected = prompt.trim() === model.prompt.trim();
              return (
                <button
                  key={model.id}
                  type="button"
                  onClick={() => applyExample(model)}
                  className={cn(
                    'text-left min-h-11 p-3 rounded-[var(--radius-card)] border transition',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                    selected
                      ? 'border-primary bg-primary/10'
                      : 'border-border bg-surface hover:border-primary/40',
                  )}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-foreground">{model.title}</span>
                    <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-primary/15 text-primary-solid border border-primary/20 shrink-0">
                      {model.badge}
                    </span>
                  </span>
                  <span className="block text-xs text-muted mt-1 leading-snug">{model.summary}</span>
                  <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary-solid">
                    {selected ? <Check className="w-3.5 h-3.5" /> : null}
                    {selected ? 'Prérempli' : 'Préremplir'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : activeTab === 'history' ? (
        <div role="tabpanel" id={studioAiTabPanelId(tabsId, 'history')} className="space-y-3 pt-1">
          {history.length > 0 ? (
            <AiSimulationHistoryList
              items={history}
              activeId={activeHistoryId}
              onOpen={(item) => {
                applyCached(historyItemToCache(item), item.id, true);
                setPackModalOpen(true);
              }}
            />
          ) : (
            <p className="py-3 text-sm text-muted">Aucune simulation pour l’instant.</p>
          )}
        </div>
      ) : (
        <div role="tabpanel" id={studioAiTabPanelId(tabsId, 'create')} className="space-y-3">
          {open ? (
        <div className="grid grid-cols-1 lg:items-start">
        <div
          ref={briefCardRef}
          className="order-1 lg:col-start-1 lg:row-start-1 min-w-0 lg:columns-2 lg:gap-x-10 [&>*]:mb-6 [&>*]:[break-inside:avoid]"
        >
          <div className="[column-span:all]">
            <BudgetSimulationScopePicker compact value={budgetScope} onChange={applyBudgetScope} />
          </div>
          <BudgetFormGroup title="Votre événement">
            <div className="space-y-1.5">
              <p className={FIELD_LABEL}>Type d’événement</p>
              <select
                value={eventType}
                aria-label="Type d’événement"
                onChange={(e) => setEventType(e.target.value as typeof eventType)}
                className={NATIVE_FIELD}
              >
                {LISTING_EVENT_TYPES.map((item) => (
                  <option key={item.id} value={item.id}>{item.label}</option>
                ))}
              </select>
            </div>
          </BudgetFormGroup>

          {budgetScope !== 'drinks' ? (
          <BudgetFormGroup title="Le lieu">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className={FIELD_LABEL}>Ville</span>
              <select
                ref={citySelectRef}
                value={city}
                aria-invalid={cityError ? true : undefined}
                aria-describedby={cityError ? `${tabsId}-city-error` : undefined}
                onChange={(e) => {
                  setCity(e.target.value);
                  setCommune('');
                  setNeighborhood('');
                  setCityError('');
                }}
                className={cn(NATIVE_FIELD, cityError && 'border-danger/40 focus-visible:border-danger')}
              >
                <option value="">Choisir une ville</option>
                {marketplaceCities.map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
              {cityError ? (
                <p id={`${tabsId}-city-error`} className="text-xs text-danger font-medium" role="alert">
                  {cityError}
                </p>
              ) : null}
            </label>
            <label className="space-y-1">
              <span className={FIELD_LABEL}>Commune</span>
              <select
                value={commune}
                onChange={(e) => {
                  setCommune(e.target.value);
                  setNeighborhood('');
                }}
                className={NATIVE_FIELD}
              >
                <option value="">Toutes</option>
                {communes.map((item) => (
                  <option key={item.name} value={item.name}>{item.name}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className={FIELD_LABEL}>Quartier</span>
              <select
                value={neighborhood}
                disabled={!commune}
                aria-describedby={`${tabsId}-place-hint`}
                onChange={(e) => setNeighborhood(e.target.value)}
                className={NATIVE_FIELD}
              >
                <option value="">{commune ? 'Tous les quartiers' : 'D’abord la commune'}</option>
                {neighborhoods.map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            </label>
            {gpsControls}
            </div>
          </BudgetFormGroup>
          ) : null}

          <BudgetFormGroup title="Invités, date et budget">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Input
                label="Invités"
                type="number"
                min={1}
                value={guestCount}
                onChange={(e) => {
                  setGuestCount(e.target.value);
                  setGuestError('');
                }}
                placeholder="120"
                aria-invalid={guestError ? true : undefined}
                aria-describedby={guestError ? `${tabsId}-guest-error` : undefined}
              />
              {guestError ? (
                <p id={`${tabsId}-guest-error`} className="text-xs text-danger font-medium" role="alert">
                  {guestError}
                </p>
              ) : budgetScope === 'drinks' ? (
                <p className="text-xs text-muted">Obligatoire pour calculer les quantités.</p>
              ) : null}
            </div>
            <div>
              <Input
                label="Date"
                type="date"
                min={todayKey()}
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
              />
            </div>
            </div>

            <div className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="space-y-0.5">
                  <span className={FIELD_LABEL}>Budget maximum</span>
                </div>

                {/* Devise USD / CDF */}
                <div
                  className="inline-flex rounded-lg p-0.5 bg-surface-muted border border-border text-xs"
                  role="group"
                  aria-label="Devise du budget"
                >
                  <button
                    type="button"
                    aria-pressed={budgetCurrency === 'USD'}
                    onClick={() => handleCurrencySwitch('USD')}
                    className={cn(
                      'px-3 min-h-11 font-bold rounded-md text-xs transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                      budgetCurrency === 'USD'
                        ? 'bg-primary-solid text-primary-foreground'
                        : 'text-muted hover:text-foreground',
                    )}
                  >
                    $ USD
                  </button>
                  <button
                    type="button"
                    aria-pressed={budgetCurrency === 'CDF'}
                    onClick={() => handleCurrencySwitch('CDF')}
                    className={cn(
                      'px-3 min-h-11 font-bold rounded-md text-xs transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                      budgetCurrency === 'CDF'
                        ? 'bg-primary-solid text-primary-foreground'
                        : 'text-muted hover:text-foreground',
                    )}
                  >
                    FC (CDF)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2 items-start">
                <Input
                  label=""
                  type="number"
                  min={1}
                  value={budgetInputVal}
                  onChange={(e) => setBudgetInputVal(e.target.value)}
                  placeholder={budgetCurrency === 'USD' ? 'Ex. 2 500' : 'Ex. 7 000 000'}
                  aria-label={budgetCurrency === 'USD' ? 'Budget maximum en dollars' : 'Budget maximum en francs congolais'}
                />
                <div className="sm:self-center px-3 py-2 rounded-[var(--radius-card)] bg-surface-muted border border-border/80 text-xs text-muted flex items-center justify-between sm:justify-start gap-2">
                  <span>Soit</span>
                  <span className="font-extrabold text-primary-solid tabular-nums">
                    {budgetCurrency === 'USD'
                      ? (budgetMaxFcCalculated > 0 ? `${budgetMaxFcCalculated.toLocaleString('fr-FR')} FC` : '—')
                      : (budgetMaxUsdCalculated > 0 ? `${budgetMaxUsdCalculated.toLocaleString('fr-FR')} $` : '—')}
                  </span>
                  <span className="tabular-nums" title="Taux de change appliqué">
                    · 1 $ = {exchangeRate.toLocaleString('fr-FR')} FC
                  </span>
                </div>
              </div>
            </div>

            {guestRatio ? (
              <p className="text-xs text-muted tabular-nums">
                ~{guestRatio.perGuestUsd} $ par invité · {guestRatio.tone === 'emerald' ? 'grand confort' : guestRatio.tone === 'amber' ? 'budget serré' : 'équilibré'}
              </p>
            ) : null}
          </BudgetFormGroup>

          {budgetScope !== 'drinks' ? (
          <BudgetFormGroup title="Vos envies">
            {budgetScope === 'complete' ? (
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-medium text-foreground">
              <label className="inline-flex items-center gap-2 min-h-11">
                <input type="checkbox" className="size-5 accent-primary shrink-0" checked={includeVenue} onChange={(e) => setIncludeVenue(e.target.checked)} />
                Salle
              </label>
              <label className="inline-flex items-center gap-2 min-h-11">
                <input type="checkbox" className="size-5 accent-primary shrink-0" checked={includeTrades} onChange={(e) => setIncludeTrades(e.target.checked)} />
                Prestataires
              </label>
              <label className="inline-flex items-center gap-2 min-h-11">
                <input type="checkbox" className="size-5 accent-primary shrink-0" checked={includeRentals} onChange={(e) => setIncludeRentals(e.target.checked)} />
                Matériel & Équipements
              </label>
              {defaults?.keepVenueSlug ? (
                <label className="inline-flex items-center gap-2 min-h-11">
                  <input type="checkbox" className="size-5 accent-primary shrink-0" checked={keepVenue} onChange={(e) => setKeepVenue(e.target.checked)} />
                  Garder la salle déjà retenue
                </label>
              ) : null}
            </div>
            ) : null}

            <label className="space-y-1 block">
              <span className={FIELD_LABEL}>Décrivez votre événement</span>
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                rows={3}
                placeholder="Ex. mariage 120 personnes à Gombe, ambiance chic, besoin traiteur + DJ + habits…"
                className={cn(NATIVE_FIELD, 'resize-y min-h-[4.5rem] py-2.5')}
              />
            </label>
          </BudgetFormGroup>
          ) : null}
        </div>

        <aside className="order-2 mt-3 min-w-0">
          <button
            type="button"
            className="w-full min-h-11 px-3 py-2 mb-3 rounded-[var(--radius-card)] border border-border bg-surface text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            aria-expanded={refineOpen}
            onClick={() => setRefineOpen((value) => !value)}
          >
            <span className="flex items-center justify-between gap-2 text-sm font-semibold text-foreground">
              {refineOpen ? 'Masquer les précisions' : 'Affiner le calcul'}
              <ChevronDown className={cn('w-4 h-4 text-muted transition', refineOpen && 'rotate-180')} />
            </span>
            <span className="block text-xs text-muted mt-0.5">Marques, quantités, métiers, matériel, ambiance, source des prix</span>
          </button>
          <div className={cn('space-y-3', !refineOpen && 'hidden')}>
            <PriceSourcePicker value={priceSource} onChange={setPriceSource} />
            {refineControls}
          </div>
        </aside>

          <div className="order-3 mt-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
            <Button
              onClick={() => void run()}
              loading={loading}
              leftIcon={<Sparkles className="w-4 h-4" />}
              disabled={!allowance.canSimulate && !loading}
              className="w-full sm:w-auto"
            >
              {launchLabel}
            </Button>
            {!allowance.unlimited && !allowance.canSimulate ? (
              <AiTokenBuyButton
                variant="primary"
                size="md"
                onClick={() => setPurchaseModalOpen(true)}
              />
            ) : null}
            <p className="text-xs text-muted" aria-live="polite">{briefReady ? '' : briefHint}</p>
          </div>
        </div>
      ) : null}

      {errorAlert}

      {loader}

      {/* Les trois formules s’ouvrent dans la fenêtre dès la fin du calcul (ou depuis l’historique). */}
      {result?.packages.length && (result.catalog.widenedCommune || result.warnings?.length) ? (
        <Alert variant="warning">
          {result.warnings?.[0] || 'Recherche élargie à toute la ville faute de fiches dans la commune.'}
        </Alert>
      ) : null}
        </div>
      )}
      </div>

      {modals}
    </section>
  );
}

/** Groupe de champs du formulaire (préparation depuis le tableau de bord). */
function BudgetFormGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-2.5 min-w-0">
      <legend className="sr-only">{title}</legend>
      <p aria-hidden className="text-sm font-semibold text-foreground">{title}</p>
      {children}
    </fieldset>
  );
}

function initialPrompt(defaults?: EventPrepAiDefaults) {
  if (defaults?.prompt) return defaults.prompt;
  if (defaults?.eventTitle) return `Préparer « ${defaults.eventTitle} » avec un mix salle / prestataires / matériel & équipements.`;
  return '';
}
