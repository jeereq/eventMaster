'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { SITE_CONTACT } from '@/config/siteContent';
import { applyBrandToDocument } from '@/lib/brandTheme';
import { resolveUsdExchangeRateCdf, sanitizeEnabledCities } from '@/lib/platformCities';
import {
  authOtpMethodOptions,
  methodsToAuthOtpChannels,
  sanitizeAuthOtpChannels,
  type AuthOtpChannels,
} from '@/lib/authOtpChannels';
import {
  DEFAULT_WELCOME_AI_GRANTS,
  sanitizeWelcomeAiGrants,
  type WelcomeGrantRules,
} from '@/lib/welcomeAiGrants';
import {
  DEFAULT_AUDIO_NOTIFICATIONS,
  sanitizeAudioNotifications,
  syncAudioNotificationSettings,
  type AudioNotificationsSettings,
} from '@/lib/audioNotifications';
import {
  DEFAULT_DONATIONS_ACCESS,
  type DonationsAccess,
} from '@/lib/donationsAccess';

export interface StudioVisibilitySettings {
  budget: boolean;
  invite: boolean;
  room: boolean;
}

export const DEFAULT_STUDIO_VISIBILITY: StudioVisibilitySettings = {
  budget: true,
  invite: true,
  room: true,
};

export interface PublicSiteConfig {
  platformName: string;
  platformTagline: string;
  supportEmail: string;
  supportPhone: string;
  supportPhoneHref: string;
  whatsappNote: string;
  addressLine1: string;
  addressLine2: string;
  addressShort: string;
  supportHours: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  allowRegistration: boolean;
  onlinePaymentsEnabled: boolean;
  saasPaymentMode: 'manual' | 'flexpay';
  ticketPaymentProvider: 'flexpay_card';
  brandPrimary: string;
  brandAccent: string;
  marketplaceCommissionRate: number;
  marketplaceDepositRate: number;
  marketplaceCommissionPercent: number;
  marketplaceDepositPercent: number;
  commercialFirstCommissionRate: number;
  commercialRenewalCommissionRate: number;
  commercialFirstCommissionPercent: number;
  commercialRenewalCommissionPercent: number;
  usdExchangeRateCdf: number;
  enabledCities: string[];
  authOtpChannels: AuthOtpChannels;
  notificationChannels: Array<'EMAIL' | 'WHATSAPP' | 'SMS' | 'PUSH'>;
  aiTokenPriceCdf: number;
  aiTokenMinPurchaseCdf: number;
  welcomeAiGrants: WelcomeGrantRules;
  audioNotifications: AudioNotificationsSettings;
  studioVisibility: StudioVisibilitySettings;
  subscriptionDiscountAccess: {
    enabled: boolean;
    periodStart: string | null;
    periodEnd: string | null;
  };
  donationsAccess: DonationsAccess;
}

export const DEFAULT_PUBLIC_SITE: PublicSiteConfig = {
  platformName: 'EventMaster',
  platformTagline: 'Préparez votre événement en un clic.',
  supportEmail: SITE_CONTACT.email,
  supportPhone: SITE_CONTACT.phone,
  supportPhoneHref: SITE_CONTACT.phoneHref,
  whatsappNote: SITE_CONTACT.whatsappNote,
  addressLine1: SITE_CONTACT.addressLine1,
  addressLine2: SITE_CONTACT.addressLine2,
  addressShort: SITE_CONTACT.addressShort,
  supportHours: SITE_CONTACT.supportHours,
  maintenanceMode: false,
  maintenanceMessage:
    'La plateforme est temporairement en maintenance. Merci de réessayer dans quelques instants.',
  allowRegistration: true,
  onlinePaymentsEnabled: true,
  saasPaymentMode: 'manual',
  ticketPaymentProvider: 'flexpay_card',
  brandPrimary: '',
  brandAccent: '',
  marketplaceCommissionRate: 0,
  marketplaceDepositRate: 0.3,
  marketplaceCommissionPercent: 8,
  marketplaceDepositPercent: 30,
  commercialFirstCommissionRate: 0.3,
  commercialRenewalCommissionRate: 0.2,
  commercialFirstCommissionPercent: 30,
  commercialRenewalCommissionPercent: 20,
  usdExchangeRateCdf: 2800,
  enabledCities: ['Kinshasa', 'Lubumbashi', 'Goma'],
  authOtpChannels: 'EMAIL',
  // Prudence tant que les réglages ne sont pas chargés : aucun canal téléphone n’est annoncé
  // avant confirmation par le serveur (un canal désactivé ne doit jamais être mis en avant).
  notificationChannels: ['EMAIL', 'PUSH'],
  aiTokenPriceCdf: 416,
  aiTokenMinPurchaseCdf: 2500,
  welcomeAiGrants: DEFAULT_WELCOME_AI_GRANTS,
  audioNotifications: DEFAULT_AUDIO_NOTIFICATIONS,
  studioVisibility: DEFAULT_STUDIO_VISIBILITY,
  subscriptionDiscountAccess: { enabled: true, periodStart: null, periodEnd: null },
  donationsAccess: DEFAULT_DONATIONS_ACCESS,
};

interface PlatformSiteContextValue {
  site: PublicSiteConfig;
  ready: boolean;
  refresh: () => Promise<void>;
}

const PlatformSiteContext = createContext<PlatformSiteContextValue | undefined>(undefined);

function apiBase() {
  return process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5001/api';
}

const SITE_REFRESH_MIN_MS = 120_000;
const SITE_RETRY_DELAYS_MS = [3_000, 10_000, 30_000];
const SITE_CACHE_KEY = 'em-public-site-v1';

/** Derniers réglages publics reçus du serveur, pour afficher tout de suite les bons moyens de connexion. */
function readCachedSite(): Partial<PublicSiteConfig> | null {
  try {
    const raw = window.localStorage.getItem(SITE_CACHE_KEY);
    const data = raw ? JSON.parse(raw) : null;
    return data && typeof data === 'object' ? (data as Partial<PublicSiteConfig>) : null;
  } catch {
    return null;
  }
}

function writeCachedSite(data: Partial<PublicSiteConfig>) {
  try {
    window.localStorage.setItem(SITE_CACHE_KEY, JSON.stringify(data));
  } catch {
    /* stockage indisponible : sans conséquence */
  }
}

function normalizeSite(data: Partial<PublicSiteConfig>): PublicSiteConfig {
  const notificationChannels =
    Array.isArray(data.notificationChannels) && data.notificationChannels.length > 0
      ? (data.notificationChannels as Array<'EMAIL' | 'WHATSAPP' | 'SMS' | 'PUSH'>)
      : DEFAULT_PUBLIC_SITE.notificationChannels;
  const enabledChannels = new Set<string>(notificationChannels);
  const otpMethods = authOtpMethodOptions(sanitizeAuthOtpChannels(data.authOtpChannels)).filter((m) =>
    enabledChannels.has(m),
  );
  return {
    ...DEFAULT_PUBLIC_SITE,
    ...data,
    usdExchangeRateCdf: resolveUsdExchangeRateCdf(data.usdExchangeRateCdf, DEFAULT_PUBLIC_SITE.usdExchangeRateCdf),
    enabledCities: sanitizeEnabledCities(data.enabledCities),
    // Un canal désactivé sur la plateforme n’est jamais proposé pour les codes de validation.
    authOtpChannels: otpMethods.length > 0 ? methodsToAuthOtpChannels(otpMethods) : 'EMAIL',
    notificationChannels,
    aiTokenPriceCdf: Number(data.aiTokenPriceCdf) > 0
      ? Math.round(Number(data.aiTokenPriceCdf))
      : DEFAULT_PUBLIC_SITE.aiTokenPriceCdf,
    aiTokenMinPurchaseCdf: Number(data.aiTokenMinPurchaseCdf) > 0
      ? Math.round(Number(data.aiTokenMinPurchaseCdf))
      : DEFAULT_PUBLIC_SITE.aiTokenMinPurchaseCdf,
    welcomeAiGrants: sanitizeWelcomeAiGrants(data.welcomeAiGrants),
    audioNotifications: sanitizeAudioNotifications(data.audioNotifications),
    subscriptionDiscountAccess: {
      enabled: data.subscriptionDiscountAccess?.enabled !== false,
      periodStart: data.subscriptionDiscountAccess?.periodStart ?? null,
      periodEnd: data.subscriptionDiscountAccess?.periodEnd ?? null,
    },
    donationsAccess: data.donationsAccess || DEFAULT_DONATIONS_ACCESS,
  };
}

function applySiteToDocument(next: PublicSiteConfig) {
  if (next.brandPrimary || next.brandAccent) {
    applyBrandToDocument({
      primary: next.brandPrimary || undefined,
      accent: next.brandAccent || next.brandPrimary || undefined,
    });
  } else {
    applyBrandToDocument(null);
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('em-brand-applied'));
  }

  if (typeof document !== 'undefined' && next.platformName) {
    // Les titres portent le nom par défaut (« Tarifs — EventMaster ») : seul ce nom change.
    document.title = document.title.replace(/EventMaster/g, next.platformName);
  }
}

async function fetchPublicSite(): Promise<Partial<PublicSiteConfig> | null> {
  try {
    const res = await fetch(`${apiBase()}/public/site`, { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()) as Partial<PublicSiteConfig>;
  } catch {
    return null;
  }
}

export function PlatformSiteProvider({ children }: { children: React.ReactNode }) {
  const [site, setSite] = useState<PublicSiteConfig>(DEFAULT_PUBLIC_SITE);
  const [ready, setReady] = useState(false);

  const applySite = useCallback((next: PublicSiteConfig) => {
    setSite(next);
    applySiteToDocument(next);
  }, []);

  const lastRefreshAt = useRef(0);
  const refreshRun = useRef(0);

  const refresh = useCallback(async (force = false): Promise<void> => {
    const now = Date.now();
    if (!force && lastRefreshAt.current > 0 && now - lastRefreshAt.current < SITE_REFRESH_MIN_MS) {
      return;
    }
    lastRefreshAt.current = now;
    const run = ++refreshRun.current;
    // Serveur injoignable (réveil du serveur, réseau) : on garde les derniers réglages connus et on
    // réessaie, au lieu de retomber sur les réglages par défaut (e-mail seul).
    for (let attempt = 0; attempt <= SITE_RETRY_DELAYS_MS.length; attempt++) {
      if (attempt > 0) {
        await new Promise((resolve) => setTimeout(resolve, SITE_RETRY_DELAYS_MS[attempt - 1]));
        if (run !== refreshRun.current) return;
      }
      const data = await fetchPublicSite();
      if (run !== refreshRun.current) return;
      if (data) {
        applySite(normalizeSite(data));
        writeCachedSite(data);
        setReady(true);
        return;
      }
      if (attempt >= 1) setReady(true);
    }
  }, [applySite]);

  useEffect(() => {
    const cached = readCachedSite();
    // Réglages déjà connus sur cet appareil : affichés tout de suite, puis rafraîchis.
    const first = cached ? Promise.resolve().then(() => {
      applySite(normalizeSite(cached));
      setReady(true);
    }) : Promise.resolve();
    void first.then(() => refresh(true));
    const onUpdated = () => void refresh(true);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh(false);
    };
    window.addEventListener('em-platform-settings-updated', onUpdated);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('em-platform-settings-updated', onUpdated);
      document.removeEventListener('visibilitychange', onVisible);
      refreshRun.current += 1;
    };
  }, [applySite, refresh]);

  useEffect(() => {
    syncAudioNotificationSettings(site.audioNotifications);
  }, [site.audioNotifications]);

  const value = useMemo(() => ({ site, ready, refresh: () => refresh(true) }), [site, ready, refresh]);

  return (
    <PlatformSiteContext.Provider value={value}>
      {children}
    </PlatformSiteContext.Provider>
  );
}

export function usePlatformSite() {
  const ctx = useContext(PlatformSiteContext);
  if (!ctx) {
    return {
      site: DEFAULT_PUBLIC_SITE,
      ready: false,
      refresh: async () => undefined,
    };
  }
  return ctx;
}
