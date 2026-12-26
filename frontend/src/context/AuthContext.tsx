'use client';

import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { api } from '../lib/api';
import { parsePlanUpgradeHints, setPlanUpgradeHints } from '@/lib/planUpgrade';
import type { PlanId } from '@/config/landingPricing';
import { applyBrandToDocument, type TenantBranding } from '@/lib/brandTheme';
import type { TenantAccountKind } from '@/lib/marketplace';
import { safeAppPath } from '@/lib/safeAppPath';
import { appendFirstTourQuery } from '@/lib/firstLoginTour';
import { claimAiSimulationHistory } from '@/lib/aiSimulationHistory';
import { claimAiTemplateComposeHistory } from '@/lib/aiTemplateComposeHistory';
import { claimAiRoomPlanComposeHistory } from '@/lib/aiRoomPlanComposeHistory';
import { setAiTokenSessionUnlimited } from '@/lib/aiTokens';
import { SESSION_EXPIRED_EVENT } from '@/lib/sessionEvents';
import { requestMobileSplashAfterAuth } from '@/lib/mobileSplash';
import type { AuthOtpMethod } from '@/lib/authOtpChannels';
import {
  clearAuthSession,
  clearTabSession,
  endSupportTab,
  getAuthToken,
  isSignOutFromOtherTab,
  isSupportTab,
  readSessionProfile,
  renewAuthToken,
  saveSessionProfile,
  startAuthSession,
  startSupportTab,
} from '@/lib/authSession';

export interface OrgAccess {
  level: 'owner' | 'manager' | 'protocol' | 'staff' | 'client' | 'none';
  orgRole: 'MANAGER' | 'PROTOCOL' | null;
  isOwner: boolean;
  canManageTeam: boolean;
  canManageRooms: boolean;
  canCreateEvents: boolean;
  canCreateRooms: boolean;
  canManageAllEvents: boolean;
  canProtocolAllEvents: boolean;
  canViewBilling: boolean;
  canViewInvoices: boolean;
  isProtocolOnly: boolean;
}

export interface CommercialGrantedPermissions {
  canManageTemplates?: boolean;
  canManageMessageTemplates?: boolean;
  canManageCatalog?: boolean;
  canManageEvents?: boolean;
  canManageGuests?: boolean;
  canManageShowcasePlans?: boolean;
}

interface User {
  id: string;
  email: string;
  name: string;
  phone?: string | null;
  phoneCountryCode?: string | null;
  avatarUrl?: string | null;
  role: 'SUPER_ADMIN' | 'COMMERCIAL' | 'USER';
  orgRole?: 'MANAGER' | 'PROTOCOL' | null;
  impersonatedBy?: string | null;
  commercialPermissions?: CommercialGrantedPermissions | null;
}

interface Tenant {
  id: string;
  name: string;
  plan: PlanId;
  licenseActive?: boolean;
  licenseExpiresAt?: string | null;
  managerId?: string | null;
  branding?: TenantBranding;
  accountKind?: TenantAccountKind;
  pendingPlan?: PlanId | null;
}

export interface ResendOtpResult {
  message: string;
  /** Canal réellement utilisé (peut différer du canal demandé en cas de repli sur l’e-mail). */
  verificationMethod?: AuthOtpMethod;
  destination?: string;
}

interface RegisterResult {
  message: string;
  requiresVerification?: boolean;
  email?: string;
  verificationMethod?: AuthOtpMethod;
  /** Destination masquée du code (numéro ou e-mail). */
  destination?: string;
  welcomeTokens?: {
    granted: boolean;
    offer: string;
    tokensCount: number;
    valueFc: number;
  };
}

export interface PlanCapabilities {
  protocolQr: boolean;
  seatNotifications: boolean;
  customTemplates: boolean;
  customRsvpFields: boolean;
  mockupOcr: boolean;
  roomThemesFixtures: boolean;
  /** Photo de la personne sur les avatars d’invités simulés. */
  guestPhotoAvatars?: boolean;
  /** Invités simulés (avatars) dans l’éditeur de salle. */
  guestAvatars?: boolean;
  adminReports: boolean;
  roomEditorLevel: string;
  allowedRoomTypes?: string[];
  supportLevel: string;
  audience?: 'B2B' | 'B2C' | 'VENUE' | 'SERVICE' | 'CATALOG';
}

export interface PlanQuotaInfo {
  usage: {
    events: number;
    guests: number;
    /** Modèles utilisables (publiés). */
    templates: number;
    /** Modèles en brouillon (hors quota des modèles utilisables). */
    templateDrafts?: number;
    rooms: number;
    services: number;
    orgManagers: number;
  };
  limits: {
    maxEvents: number;
    maxGuests: number;
    maxTemplates: number;
    maxTemplateDrafts?: number;
    maxRooms: number;
    maxServices: number;
    maxOrgManagers: number;
  };
}

/** Organisation du compte (multi-organisation). */
export interface UserOrganization {
  tenantId: string;
  name: string;
  accountKind: string | null;
  orgRole: string | null;
  isOwner: boolean;
  isHome: boolean;
}


interface AuthContextType {
  user: User | null;
  /** Organisations du compte : celle d'origine en premier. Plus d'une → sélecteur. */
  organizations: UserOrganization[];
  switchOrganization: (tenantId: string) => Promise<void>;
  leaveOrganization: (tenantId: string) => Promise<void>;
  tenant: Tenant | null;
  access: OrgAccess | null;
  planFeatures: PlanCapabilities | null;
  planQuota: PlanQuotaInfo | null;
  /** Nom commercial du forfait actif, tel qu'il est en base. */
  planName: string | null;
  token: string | null;
  loading: boolean;
  supportSession: boolean;
  login: (email: string, password: string, options?: { next?: string | null }) => Promise<void>;
  register: (
    email: string,
    password: string,
    name: string,
    tenantName: string,
    phone?: string,
    verificationMethod?: AuthOtpMethod,
    acceptTerms?: boolean,
    acceptPrivacy?: boolean,
    referralCode?: string,
    phoneCountryCode?: string,
    nationalNumber?: string,
    accountKind?: TenantAccountKind,
    intent?: string,
    plan?: string,
  ) => Promise<RegisterResult>;
  verifyOtp: (email: string, otp: string, options?: { next?: string | null }) => Promise<void>;
  resendOtp: (email: string, verificationMethod?: AuthOtpMethod) => Promise<ResendOtpResult>;
  logout: () => void;
  sessionExpired: boolean;
  refreshBilling: () => Promise<void>;
  refreshPlanFeatures: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateUserAndTenant: (user: User, tenant: Tenant | null) => void;
  updateBranding: (payload: TenantBranding & { reset?: boolean }) => Promise<any>;
  enterSupportSession: (payload: SupportSessionPayload) => void;
  exitSupportSession: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export interface SupportSessionPayload {
  token: string;
  user: User;
  tenant: Tenant | null;
  access?: OrgAccess | null;
  support?: {
    impersonatedBy?: string;
    tenantName?: string;
  };
}

function postAuthPath(userRole?: string, access?: OrgAccess | null, tenant?: Tenant | null) {
  if (userRole === 'SUPER_ADMIN') return '/dashboard?tab=overview';
  if (userRole === 'COMMERCIAL') return '/dashboard?tab=tenants';
  if (access?.isProtocolOnly) return '/dashboard';
  if (access?.level === 'client' || tenant?.accountKind === 'CLIENT') return '/dashboard';
  return '/dashboard';
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [access, setAccess] = useState<OrgAccess | null>(null);
  const [organizations, setOrganizations] = useState<UserOrganization[]>([]);
  const [planFeatures, setPlanFeatures] = useState<PlanCapabilities | null>(null);
  const [planName, setPlanName] = useState<string | null>(null);
  const [planQuota, setPlanQuota] = useState<PlanQuotaInfo | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [supportSession, setSupportSession] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const router = useRouter();
  const pathname = usePathname();

  /** Vrai pendant la vérification de la session retrouvée au chargement de la page. */
  const restoringSession = useRef(false);

  const resetSessionState = () => {
    setToken(null);
    setUser(null);
    setTenant(null);
    setAccess(null);
    setOrganizations([]);
    setPlanFeatures(null);
    setPlanQuota(null);
    setPlanName(null);
    setPlanUpgradeHints(null);
    setSupportSession(false);
    setSessionExpired(false);
  };

  // Déconnexion dans un autre onglet : celui-ci se déconnecte aussi.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea !== window.localStorage || !isSignOutFromOtherTab(event)) return;
      clearTabSession();
      resetSessionState();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    const onExpired = () => {
      // Réponse tardive d'une session déjà fermée.
      if (!getAuthToken()) return;
      // Session gardée puis révoquée (mot de passe changé…) : un simple visiteur du site n'est pas interrompu.
      if (restoringSession.current && !window.location.pathname.startsWith('/dashboard')) {
        clearAuthSession();
        resetSessionState();
        return;
      }
      setSessionExpired(true);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  useEffect(() => {
    const savedToken = getAuthToken();
    const savedUser = readSessionProfile<User>('user');

    if (savedToken && savedUser) {
      setToken(savedToken);
      setUser(savedUser);
      setTenant(readSessionProfile<Tenant>('tenant'));
      setAccess(readSessionProfile<OrgAccess>('access'));
      setOrganizations(readSessionProfile<UserOrganization[]>('organizations') ?? []);
      setSupportSession(isSupportTab() || Boolean(savedUser.impersonatedBy));

      restoringSession.current = true;
      void refreshLiveSession().finally(() => {
        restoringSession.current = false;
      });
    }
    setLoading(false);
  }, []);

  const applySessionPayload = (data: {
    token?: string;
    user?: User;
    tenant?: Tenant | null;
    access?: OrgAccess | null;
    organizations?: UserOrganization[];
  }) => {
    if (Array.isArray(data.organizations)) {
      setOrganizations(data.organizations);
      saveSessionProfile('organizations', data.organizations);
    }
    if (data.token) {
      renewAuthToken(data.token);
      setToken(data.token);
    }
    if (data.user) {
      setUser(data.user);
      saveSessionProfile('user', data.user);
      if (data.user.impersonatedBy) setSupportSession(true);
    }
    if (data.tenant) {
      setTenant(data.tenant);
      saveSessionProfile('tenant', data.tenant);
    } else if (data.tenant === null) {
      setTenant(null);
      saveSessionProfile('tenant', null);
    }
    if (data.access !== undefined) {
      setAccess(data.access);
      saveSessionProfile('access', data.access);
    }
  };

  const SESSION_HEARTBEAT_MS = 10 * 60 * 1000;
  const SESSION_VISIBLE_MIN_MS = 45 * 1000;
  const lastSessionRefreshAt = useRef(0);

  const refreshLiveSession = async () => {
    const savedToken = getAuthToken();
    if (!savedToken) return;
    try {
      const data = await api.post('/auth/refresh');
      // Déconnecté (ici ou dans un autre onglet) pendant l'appel : ne pas rouvrir la session.
      if (getAuthToken() !== savedToken) return;
      applySessionPayload(data);
      lastSessionRefreshAt.current = Date.now();
    } catch (err: unknown) {
      const status = err && typeof err === 'object' && 'status' in err
        ? Number((err as { status?: number }).status)
        : 0;
      // 401 : déjà signalé par le client API (SESSION_EXPIRED_EVENT).
      if (status === 401) return;
      console.error('Error auto-refreshing session:', err);
    }
  };

  useEffect(() => {
    if (!token) return;
    const tick = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void refreshLiveSession();
    };
    const interval = window.setInterval(tick, SESSION_HEARTBEAT_MS);
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastSessionRefreshAt.current < SESSION_VISIBLE_MIN_MS) return;
      void refreshLiveSession();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [token]);

  const login = async (email: string, password: string, options?: { next?: string | null }) => {
    setLoading(true);
    try {
      const data = await api.post('/auth/login', { email, password });

      startAuthSession(data.token, { user: data.user, tenant: data.tenant, access: data.access });

      setToken(data.token);
      setUser(data.user);
      setTenant(data.tenant ?? null);
      setAccess(data.access ?? null);
      setSupportSession(false);
      setSessionExpired(false);
      setLoading(false);
      void claimAiSimulationHistory();
      void claimAiTemplateComposeHistory();
      void claimAiRoomPlanComposeHistory();

      requestMobileSplashAfterAuth();
      router.push(safeAppPath(options?.next) || postAuthPath(data.user?.role, data.access ?? null, data.tenant ?? null));
    } catch (error: any) {
      setLoading(false);
      if (error?.data?.notVerified && error?.data?.email) {
        const nextQ = safeAppPath(options?.next) ? `&next=${encodeURIComponent(safeAppPath(options?.next)!)}` : '';
        const toQ = error.data.destination ? `&to=${encodeURIComponent(error.data.destination as string)}` : '';
        router.push(`/verify-otp?email=${encodeURIComponent(error.data.email as string)}&method=${error.data.verificationMethod || 'EMAIL'}${toQ}&from=login${nextQ}`);
        return;
      }
      throw error;
    }
  };

  const register = async (
    email: string,
    password: string,
    name: string,
    tenantName: string,
    phone?: string,
    verificationMethod?: AuthOtpMethod,
    acceptTerms?: boolean,
    acceptPrivacy?: boolean,
    referralCode?: string,
    phoneCountryCode?: string,
    nationalNumber?: string,
    accountKind?: TenantAccountKind,
    intent?: string,
    plan?: string,
  ) => {
    setLoading(true);
    try {
      const data = await api.post('/auth/register', {
        email,
        password,
        name,
        tenantName,
        phone,
        phoneCountryCode,
        nationalNumber,
        verificationMethod,
        acceptTerms,
        acceptPrivacy,
        referralCode,
        accountKind,
        intent,
        plan,
      });
      setLoading(false);
      return {
        message: data.message || 'Inscription réussie ! Saisissez le code OTP reçu.',
        requiresVerification: data.requiresVerification,
        email: data.email,
        verificationMethod: data.verificationMethod,
        destination: data.destination as string | undefined,
        welcomeTokens: data.welcomeTokens,
      };
    } catch (error) {
      setLoading(false);
      throw error;
    }
  };

  const verifyOtp = async (email: string, otp: string, options?: { next?: string | null }) => {
    setLoading(true);
    try {
      const data = await api.post('/auth/verify-otp', { email, otp });
      startAuthSession(data.token, { user: data.user, tenant: data.tenant, access: data.access });
      setToken(data.token);
      setUser(data.user);
      setTenant(data.tenant ?? null);
      setAccess(data.access ?? null);
      setSupportSession(false);
      setSessionExpired(false);
      setLoading(false);
      void claimAiSimulationHistory();
      void claimAiTemplateComposeHistory();
      void claimAiRoomPlanComposeHistory();
      const dest = safeAppPath(options?.next) || postAuthPath(data.user?.role, data.access ?? null, data.tenant ?? null);
      requestMobileSplashAfterAuth();
      router.push(safeAppPath(options?.next) ? dest : appendFirstTourQuery(dest));
    } catch (error) {
      setLoading(false);
      throw error;
    }
  };

  const resendOtp = async (email: string, verificationMethod?: AuthOtpMethod) => {
    const data = await api.post('/auth/resend-otp', { email, verificationMethod });
    return {
      message: data.message as string,
      verificationMethod: data.verificationMethod as AuthOtpMethod | undefined,
      destination: data.destination as string | undefined,
    };
  };

  const updateUserAndTenant = (updatedUser: User, updatedTenant: Tenant | null) => {
    setUser(updatedUser);
    saveSessionProfile('user', updatedUser);
    setTenant(updatedTenant);
    saveSessionProfile('tenant', updatedTenant);
  };

  const logout = () => {
    clearAuthSession();
    resetSessionState();
    if (typeof window !== 'undefined') {
      window.location.assign('/login');
    } else {
      router.push('/login');
    }
  };

  const planFeaturesRequest = useRef<Promise<void> | null>(null);

  // Une seule requête à la fois, partagée par les écrans qui la demandent en même temps.
  const refreshPlanFeatures = () => {
    if (!planFeaturesRequest.current) {
      planFeaturesRequest.current = loadPlanFeatures().finally(() => {
        planFeaturesRequest.current = null;
      });
    }
    return planFeaturesRequest.current;
  };

  const loadPlanFeatures = async () => {
    try {
      const data = await api.get('/billing/plan-features');
      // Forfait conseillé pour chaque verrou (lu par les messages de lib/planAccess).
      setPlanUpgradeHints(parsePlanUpgradeHints(data.upgradeHints));
      setPlanName(typeof data.planName === 'string' && data.planName ? data.planName : null);
      setPlanFeatures(
        data.capabilities
          ? { ...data.capabilities, audience: data.audience ?? data.capabilities.audience }
          : null,
      );
      if (data.usage && data.limits) {
        setPlanQuota({
          usage: {
            events: data.usage.events ?? 0,
            guests: data.usage.guests ?? 0,
            templates: data.usage.templates ?? 0,
            templateDrafts: data.usage.templateDrafts ?? 0,
            rooms: data.usage.rooms ?? 0,
            services: data.usage.services ?? 0,
            orgManagers: data.usage.orgManagers ?? 0,
          },
          limits: {
            maxEvents: data.limits.maxEvents ?? 0,
            maxGuests: data.limits.maxGuests ?? 0,
            maxTemplates: data.limits.maxTemplates ?? 0,
            maxTemplateDrafts: data.limits.maxTemplateDrafts ?? 0,
            maxRooms: data.limits.maxRooms ?? 0,
            maxServices: data.limits.maxServices ?? 0,
            maxOrgManagers: data.limits.maxOrgManagers ?? 0,
          },
        });
      }
    } catch {
      // Erreur passagère : on garde les dernières valeurs connues plutôt que de tout verrouiller.
    }
  };

  useEffect(() => {
    setAiTokenSessionUnlimited(user?.role === 'SUPER_ADMIN' || supportSession);
  }, [user?.role, supportSession]);

  const hasPlanQuota = Boolean(
    token && tenant?.id && user?.role === 'USER' && tenant.accountKind !== 'CLIENT',
  );

  // Les quotas et options du forfait se modifient dans l'admin : on les relit à chaque écran
  // ouvert et au retour sur l'onglet, sans attendre une reconnexion.
  useEffect(() => {
    if (hasPlanQuota) {
      refreshPlanFeatures();
    }
  }, [hasPlanQuota, token, tenant?.id, tenant?.accountKind, pathname]);

  useEffect(() => {
    if (!hasPlanQuota) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshPlanFeatures();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [hasPlanQuota]);

  useEffect(() => {
    if (tenant?.branding) {
      applyBrandToDocument(tenant.branding);
    }
    // visiteur / org sans branding perso : la marque plateforme est gérée par PlatformSiteContext
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('em-brand-applied'));
    }
  }, [tenant?.id, tenant?.branding?.primary, tenant?.branding?.accent, tenant?.branding?.sidebar]);

  useEffect(() => {
    if (!tenant?.branding) return;
    const keepTenantBrand = () => applyBrandToDocument(tenant.branding);
    window.addEventListener('em-brand-applied', keepTenantBrand);
    return () => window.removeEventListener('em-brand-applied', keepTenantBrand);
  }, [tenant?.branding]);

  const updateBranding = async (payload: TenantBranding & { reset?: boolean }) => {
    const data = await api.put('/billing/branding', payload);
    if (data.tenant) {
      const next = { ...data.tenant, branding: data.branding };
      setTenant(next);
      saveSessionProfile('tenant', next);
      applyBrandToDocument(payload.reset ? null : data.branding);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('em-brand-applied'));
      }
    }
    return data;
  };

  const refreshBilling = async () => {
    try {
      const billingData = await api.get('/billing/status');
      if (tenant) {
        const updatedTenant = { ...tenant, plan: billingData.plan };
        setTenant(updatedTenant);
        saveSessionProfile('tenant', updatedTenant);
      }
      if (billingData.capabilities) {
        setPlanFeatures({
          ...billingData.capabilities,
          audience: billingData.planDetails?.audience ?? billingData.capabilities.audience,
        });
      }
      if (billingData.usage && billingData.limits) {
        setPlanQuota({ usage: billingData.usage, limits: billingData.limits });
      }
    } catch (error) {
      console.error('Error refreshing billing:', error);
    }
  };

  const refreshProfile = async () => {
    try {
      const data = await api.get('/auth/profile');
      applySessionPayload(data);
    } catch (error) {
      console.error('Error refreshing profile:', error);
    }
  };

  /** Bascule vers une autre organisation du compte puis recharge le tableau de bord. */
  const switchOrganization = async (tenantId: string) => {
    const data = await api.post('/auth/switch-organization', { tenantId });
    applySessionPayload(data);
    window.location.assign('/dashboard');
  };

  /** Quitte une organisation secondaire (l'organisation d'origine ne se quitte pas). */
  const leaveOrganization = async (tenantId: string) => {
    const wasActive = tenant?.id === tenantId;
    const data = await api.delete(`/auth/organizations/${encodeURIComponent(tenantId)}`);
    applySessionPayload(data);
    if (wasActive) window.location.assign('/dashboard');
  };

  const enterSupportSession = (payload: SupportSessionPayload) => {
    if (typeof window === 'undefined') return;
    const nextUser: User = {
      ...payload.user,
      impersonatedBy: payload.user.impersonatedBy || payload.support?.impersonatedBy || user?.id || null,
    };
    startSupportTab(payload.token, {
      user: nextUser,
      tenant: payload.tenant,
      access: payload.access ?? null,
    });
    window.location.assign('/dashboard');
  };

  const exitSupportSession = () => {
    if (typeof window === 'undefined') return;
    if (!endSupportTab()) {
      logout();
      return;
    }
    window.location.assign('/dashboard?tab=overview');
  };

  return (
    <AuthContext.Provider value={{
      user, tenant, access, organizations, switchOrganization, leaveOrganization, planFeatures, planQuota, planName, token, loading, supportSession, sessionExpired,
      login, register, verifyOtp, resendOtp,
      logout, refreshBilling, refreshPlanFeatures, refreshProfile, updateUserAndTenant, updateBranding,
      enterSupportSession, exitSupportSession,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
