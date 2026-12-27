'use client';

import BigEventPassCard from '@/components/BigEventPassCard';
import Image from 'next/image';
import { CARD_SHADOW } from '@/components/dashboard/KpiCard';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Building2,
  Globe,
  GlobeLock,
  LayoutGrid,
  LayoutTemplate,
  Loader2,
  Search,
  ExternalLink,
  Ticket,
  Sparkles,
  Check,
  MapPin,
  Calendar,
  Clock,
  CheckCircle2,
  Layers,
  Box,
  Coins,
  ArrowRight,
  ArrowLeft,
  ChevronRight,
  Info,
  ShieldCheck,
  AlertCircle,
  PartyPopper,
  Crown,
  Sliders,
  X,
  Heart,
  Wallet,
  Briefcase,
  Users,
  AlertTriangle,
  Music, Tent, Theater, Clapperboard,
} from '@/components/icons';
import { api } from '@/lib/api';
import ExternalVenuePicker, { type ExternalVenueChoice } from '@/components/ExternalVenuePicker';
import { readEventVenuePlan } from '@/lib/eventPrep';
import { Button, ConfirmDialog, Input, Modal, PhoneInput, parseStoredPhone } from '@/components/ui';
import { SEGMENTED_TRACK, segmentedItem } from '@/components/ui/segmented';
import MarketplaceMediaField from '@/components/MarketplaceMediaField';
import CityLocationFields from '@/components/CityLocationFields';
import RoomLayoutChoiceList from '@/components/RoomLayoutChoiceList';
import { useEventRoomLayouts } from '@/lib/useEventRoomLayouts';
import { hasEventLayoutChoice, initialEventLayoutId } from '@/lib/eventRoomLayoutChoice';
import EventGuestGuidelinesEditor from '@/components/EventGuestGuidelinesEditor';
import { cn } from '@/lib/cn';
import { DEFAULT_PHONE_COUNTRY_CODE, composeE164 } from '@/lib/phone';
import {
  DRESS_CODE_PRESETS,
  type DressCodePresetId,
  type GuestGuidelines,
} from '@/lib/guestGuidelines';
import { INVITATION_COLOR_THEMES } from '@/lib/templateColorThemes';
import {
  createEmptyProgram,
  createProgramSlot,
  normalizeEventProgram,
  type EventProgram,
} from '@/lib/eventProgram';
import { lightingPresetLabels, type LightingPreset } from '@/lib/roomRenderQuality';
import { calculateBlueprintCapacity, ensureBlueprintDefaults, type RoomLayoutBlueprint } from '@/lib/roomLayoutUtils';
import dynamic from 'next/dynamic';
import type { TablePlanPreviewTable } from '@/lib/tablePlanPreviewBlueprint';
import {
  EVENT_CONFIG_TABS,
  EVENT_CONFIG_TAB_DETAILS,
  EVENT_KIND_LABELS,
  kindPhotoUrl,
  EVENT_KINDS_PRO,
  EVENT_KINDS_SIMPLE,
  isTicketedEventKind,
  firstInvalidEventConfigTab,
  guidelinesFromEvent,
  kindFromEvent,
  nextEventConfigTab,
  previousEventConfigTab,
  parseWeddingNames,
  photosFromEvent,
  toDateTimeLocalValue,
  weddingTitle,
  type EventConfigMode,
  type EventConfigPayload,
  type EventConfigSource,
  type EventConfigTab,
  type EventKindId,
  type NeighborSharingMode,
  type NeighborSharingPolicy,
} from '@/lib/eventConfig';
import {
  createEmptyPricingZone,
  normalizeTicketPricingMode,
  pricingZonesFromTablePlan,
  TICKETING_ZONE_PRESETS,
  type PricingZone,
  type TicketPricingMode,
} from '@/lib/ticketPricing';
import { findRdcCommune } from '@/lib/rdcCities';
import { usePlatformSite } from '@/context/PlatformSiteContext';
import { useAuth } from '@/context/AuthContext';
import { isB2cPlanId } from '@/config/landingPricing';
import {
  resolveDonationsAccess,
  DEFAULT_DONATIONS_ACCESS,
  type EventDonationsConfig,
  DONATION_LABEL_MAX_LENGTH,
  DONATION_LABEL_SUGGESTIONS,
  donationWording,
} from '@/lib/donationsAccess';
import LandingInvitationPreview from '@/components/landing/LandingInvitationPreview';
import { templateContentToLandingPreview } from '@/lib/landingTemplateAdapter';
import CollectionTermsAcceptanceModal from '@/components/CollectionTermsAcceptanceModal';
import EventNotificationSettingsFields from '@/components/EventNotificationSettingsFields';
import {
  DEFAULT_EVENT_NOTIFICATION_SETTINGS,
  resolveEventNotificationSettings,
  type EventNotificationSettings,
} from '@/lib/eventNotifications';
import { hasValidCollectionTermsAcceptance } from '@/lib/collectionTerms';
import { formatUsdAmount } from '@/lib/donationCurrency';
import {
  EVENT_CURRENCY_OPTIONS,
  eventCurrencySymbol,
  parseEventCurrency,
  priceFcFromInput,
  priceInputFromFc,
  type EventCurrency,
} from '@/lib/eventCurrency';
import { resolveUsdExchangeRateCdf } from '@/lib/platformCities';
import { addLeafletBasemap } from '@/lib/leafletLoader';
import {
  COLLECTION_COMMISSION_MAX_PERCENT,
  COLLECTION_COMMISSION_MIN_PERCENT,
} from '@/config/legalConfig';

const RoomLayoutPreview = dynamic(() => import('@/components/RoomLayoutPreview'), {
  ssr: false,
  loading: () => <div className="h-64 rounded-[var(--radius-card)] bg-surface-muted animate-pulse" aria-hidden />,
});
const PublicEventZoneStudio3D = dynamic(() => import('@/components/PublicEventZoneStudio3D'), {
  ssr: false,
  loading: () => <div className="h-64 rounded-[var(--radius-card)] bg-surface-muted animate-pulse" aria-hidden />,
});

const SELECT_CLASS =
  'w-full px-3.5 py-2.5 bg-surface dark:bg-background border border-border/80 dark:border-border rounded-[var(--radius-button)] text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all';

/** Champ « Lieu » : même hauteur, arrondi et fond que les listes Ville / Commune / Quartier. */
const PLACE_FIELD_CLASS = 'min-h-11 !rounded-xl !bg-surface-muted';

const TEXTAREA_CLASS =
  'w-full px-3.5 py-2.5 bg-surface dark:bg-background border border-border/80 dark:border-border rounded-[var(--radius-button)] text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary resize-none transition-all';

/** Raccourci discret sous un champ (dates, durées). */
const QUICK_CHIP_CLASS =
  'inline-flex min-h-8 items-center rounded-full bg-surface-muted px-3 text-xs font-medium text-muted transition-colors hover:text-foreground touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';

const SIMPLE_DRESS_PRESETS: Array<Exclude<DressCodePresetId, 'custom' | 'white_tie' | 'theme_color'>> = [
  'cocktail',
  'smart_casual',
  'traditional',
  'outdoor',
  'black_tie',
];

const KIND_ICONS: Record<EventKindId, React.ComponentType<{ className?: string }>> = {
  WEDDING: Heart,
  BIRTHDAY: PartyPopper,
  BAPTISM: Sparkles,
  CORPORATE: Briefcase,
  CONFERENCE: Users,
  GALA: Crown,
  CONCERT: Music,
  FESTIVAL: Tent,
  SHOW: Theater,
  CINEMA: Clapperboard,
  OTHER: Calendar,
};

/** Teinte de chaque type d'événement (couleurs des graphiques, valables en clair et en sombre). */
const KIND_TINTS: Record<EventKindId, string> = {
  WEDDING: 'var(--chart-6)',
  BIRTHDAY: 'var(--chart-5)',
  BAPTISM: 'var(--chart-2)',
  CORPORATE: 'var(--chart-4)',
  CONFERENCE: 'var(--chart-1)',
  GALA: 'var(--chart-3)',
  CONCERT: 'var(--chart-1)',
  FESTIVAL: 'var(--chart-5)',
  SHOW: 'var(--chart-4)',
  CINEMA: 'var(--chart-2)',
  OTHER: 'var(--muted)',
};

/** Carte blanche flottante (style du tableau de bord) pour un groupe de champs. */
function FieldCard({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn('rounded-[20px] bg-surface p-4 sm:p-5', CARD_SHADOW, className)}>{children}</div>;
}

/** Bandeau du type choisi, comme l'en-tête de la page Événements : texte à gauche, photo fondue à droite. */
function KindBanner({
  kind,
  title,
  onChange,
}: {
  kind: EventKindId | '';
  title: string;
  onChange: () => void;
}) {
  const KindIcon = kind ? KIND_ICONS[kind] : Calendar;
  const tint = kind ? KIND_TINTS[kind] : 'var(--muted)';
  return (
    <div className={cn('relative isolate overflow-hidden rounded-[20px] bg-surface', CARD_SHADOW)}>
      {kind ? (
        <div
          className="absolute inset-y-0 right-0 -z-10 w-[62%]"
          style={{
            maskImage: 'linear-gradient(to right, transparent 0%, rgba(0,0,0,0.55) 45%, black 100%)',
            WebkitMaskImage: 'linear-gradient(to right, transparent 0%, rgba(0,0,0,0.55) 45%, black 100%)',
          }}
        >
          <Image src={kindPhotoUrl(kind)} alt="" fill sizes="(min-width: 640px) 440px, 62vw" className="object-cover" />
        </div>
      ) : null}
      <div className="flex min-h-[112px] items-center justify-between gap-4 p-4 sm:p-5">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-medium" style={{ color: tint }}>
            <KindIcon className="h-4 w-4 shrink-0" />
            {kind ? EVENT_KIND_LABELS[kind] : 'Type d’événement'}
          </p>
          <p
            className={cn(
              'mt-1.5 truncate text-[22px] font-semibold leading-tight tracking-tight sm:text-[26px]',
              title.trim() ? 'text-foreground' : 'text-muted/60',
            )}
          >
            {title.trim() || 'Sans titre'}
          </p>
        </div>
        <button
          type="button"
          onClick={onChange}
          className="shrink-0 rounded-full bg-surface px-4 py-2 text-sm font-medium text-foreground shadow-sm ring-1 ring-border transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          {kind ? 'Changer' : 'Choisir'}
        </button>
      </div>
    </div>
  );
}

/** Valeur du sélecteur quand la salle vient du catalogue (aucune salle de l’organisation ni « autre adresse »). */
const EXTERNAL_VENUE_VALUE = '__catalogue__';

/** « Salle de réception démo » s’affiche « Voir la salle de réception » : un clic ouvre sa vue 3D. */
function roomChoiceLabel(name: string) {
  const clean = name.replace(/\s+d[ée]mo$/i, '').trim();
  return /^salle\b/i.test(clean) ? `Voir la ${clean.charAt(0).toLowerCase()}${clean.slice(1)}` : `Voir ${clean}`;
}

/** Choix du lieu sur une ligne : la salle (vue 3D au clic), une autre adresse, ou la recherche au marketplace. */
function RoomPicker({
  rooms,
  value,
  loading,
  onChange,
}: {
  rooms: RoomOption[];
  value: string;
  loading: boolean;
  onChange: (roomId: string) => void;
}) {
  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-16 animate-pulse rounded-xl bg-surface-muted sm:h-28" />
        ))}
      </div>
    );
  }
  const optionClass = (selected: boolean) =>
    cn(
      // Même bordure que les champs Ville / Commune : un trait fin et l’arrondi `rounded-xl`.
      'group relative flex min-h-16 min-w-0 flex-row items-center justify-start gap-3 rounded-xl border px-3.5 py-2.5 text-left touch-manipulation',
      'sm:min-h-28 sm:flex-col sm:justify-center sm:gap-2 sm:py-3 sm:text-center',
      'transition-[border-color,background-color,box-shadow] duration-200 motion-reduce:transition-none',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2',
      selected ? 'border-primary bg-primary/5 ring-2 ring-primary/25' : 'border-border bg-surface hover:bg-surface-muted',
    );
  const visual =
    'flex h-11 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-primary/10 text-primary transition-transform duration-200 group-hover:-rotate-3 motion-reduce:group-hover:rotate-0 sm:h-12 sm:w-16';
  const label = 'block max-w-full text-[13px] font-semibold leading-tight text-foreground';
  const checkMark = (selected: boolean) =>
    selected ? (
      <span
        aria-hidden
        className="absolute right-2.5 top-2.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary-solid text-primary-foreground"
      >
        <Check className="h-3 w-3" />
      </span>
    ) : null;
  return (
    <div
      role="group"
      aria-label="Salle de l’événement"
      className={cn('grid grid-cols-1 gap-3 sm:grid-cols-3', rooms.length > 4 && 'max-h-[320px] overflow-y-auto p-1')}
    >
      {rooms.map((room) => {
        const selected = value === room.id;
        const blueprint =
          room.layoutBlueprint && typeof room.layoutBlueprint === 'object'
            ? ensureBlueprintDefaults(room.layoutBlueprint as RoomLayoutBlueprint)
            : null;
        const seats = (blueprint ? calculateBlueprintCapacity(blueprint) : 0) || room.capacity || 0;
        const size = blueprint ? `${blueprint.canvas.widthM} × ${blueprint.canvas.heightM} m` : null;
        const details = [seats ? `${seats} places` : null, size].filter(Boolean).join(' · ');
        return (
          <button
            key={room.id}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(room.id)}
            className={optionClass(selected)}
          >
            {checkMark(selected)}
            <span aria-hidden className={cn(visual, 'pointer-events-none')}>
              {blueprint ? (
                <RoomLayoutPreview
                  blueprint={blueprint}
                  quality="thumb"
                  showMeta={false}
                  className="!space-y-0 !rounded-none !border-0 !bg-transparent h-full w-full"
                />
              ) : (
                <Building2 className="h-5 w-5" />
              )}
            </span>
            <span className="min-w-0 max-w-full">
              <span className={label}>{roomChoiceLabel(room.name)}</span>
              {details ? <span className="mt-0.5 block truncate text-[11px] text-muted">{details}</span> : null}
            </span>
          </button>
        );
      })}
      <button
        type="button"
        aria-pressed={!value}
        onClick={() => onChange('')}
        className={optionClass(!value)}
      >
        {checkMark(!value)}
        <span aria-hidden className={visual}>
          <MapPin className="h-6 w-6" />
        </span>
        <span className={label}>Autre adresse</span>
      </button>
      {/* Nouvel onglet : le formulaire en cours reste ouvert. */}
      <a
        href="/marketplace/salles"
        target="_blank"
        rel="noopener noreferrer"
        className={optionClass(false)}
      >
        <span aria-hidden className={visual}>
          <Search className="h-6 w-6" />
        </span>
        <span className={cn(label, 'inline-flex items-center gap-1.5 sm:justify-center')}>
          Trouver une salle
          <ExternalLink aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted" />
        </span>
      </a>
    </div>
  );
}

/** Première étape d'une création : une carte par type d'événement. */
function EventKindPicker({
  kinds,
  selected,
  onPick,
}: {
  kinds: EventKindId[];
  selected: EventKindId | '';
  onPick: (kind: EventKindId) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {kinds.map((kind) => {
        const tint = KIND_TINTS[kind];
        const isSelected = selected === kind;
        return (
          <button
            key={kind}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onPick(kind)}
            className={cn(
              'group relative flex min-h-[148px] flex-col justify-end overflow-hidden rounded-[20px] bg-surface-muted p-3 text-left transition-[transform,box-shadow] duration-150 sm:min-h-[164px]',
              'hover:-translate-y-0.5 hover:shadow-[0_12px_30px_-16px_rgba(16,24,40,0.45)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2',
              'motion-reduce:transition-none motion-reduce:hover:translate-y-0',
              isSelected && 'ring-2 ring-offset-2',
            )}
            style={isSelected ? { ['--tw-ring-color' as string]: tint } : undefined}
          >
            <Image
              src={kindPhotoUrl(kind)}
              alt=""
              fill
              sizes="(min-width: 640px) 260px, 50vw"
              className="object-cover transition-transform duration-500 group-hover:scale-[1.04] motion-reduce:group-hover:scale-100"
            />
            <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
            {/* Balayage au survol : un reflet diagonal dans la couleur du type traverse la photo. */}
            <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden motion-reduce:hidden">
              <span
                className="absolute inset-y-[-20%] left-0 w-2/3 -translate-x-[160%] skew-x-[-18deg] opacity-0 mix-blend-screen transition-[translate,transform,opacity] duration-[2200ms] ease-in-out group-hover:translate-x-[210%] group-hover:opacity-100 group-focus-visible:translate-x-[210%] group-focus-visible:opacity-100"
                style={{
                  background: `linear-gradient(90deg, transparent 0%, color-mix(in srgb, ${tint} 70%, white) 50%, transparent 100%)`,
                }}
              />
            </span>
            <span className="relative text-[15px] font-semibold text-white drop-shadow-sm">{EVENT_KIND_LABELS[kind]}</span>
          </button>
        );
      })}
    </div>
  );
}

type RoomOption = {
  id: string;
  name: string;
  location: string | null;
  floor: string | null;
  capacity: number | null;
  layoutBlueprint?: unknown;
};

type TemplateOption = {
  id: string;
  name: string;
  content?: unknown;
};

type EventConfigFormProps = {
  open: boolean;
  onClose: () => void;
  initialEvent?: EventConfigSource | null;
  defaultMode: EventConfigMode;
  rooms: RoomOption[];
  loadingRooms?: boolean;
  templates: TemplateOption[];
  saving?: boolean;
  /** Erreur renvoyée par l’enregistrement (affichée dans le formulaire resté ouvert). */
  saveError?: string;
  createDisabled?: boolean;
  createDisabledTitle?: string;
  onSave: (payload: EventConfigPayload) => Promise<void> | void;
  onOpenTablePlan?: (eventId: string) => void;
};

/** « 5, 10, 20.5 » → [5, 10, 20.5] (dollars, triés, sans doublon). */
function parseUsdList(raw: string): number[] {
  return [
    ...new Set(
      raw
        .split(/[,;\s]+/)
        .map((v) => Math.round(Number(v.trim()) * 100) / 100)
        .filter((n) => Number.isFinite(n) && n > 0),
    ),
  ].sort((a, b) => a - b);
}

export default function EventConfigForm({
  open,
  onClose,
  initialEvent = null,
  defaultMode,
  rooms,
  loadingRooms = false,
  templates,
  saving = false,
  saveError = '',
  createDisabled = false,
  createDisabledTitle,
  onSave,
  onOpenTablePlan,
}: EventConfigFormProps) {
  const editingId = initialEvent?.id ?? null;
  /** Commissions réellement appliquées à cet événement (réglées par l'admin, entre 3 et 10 %). */
  const [loadedCommissionRates, setLoadedCommissionRates] = useState<{
    eventId: string;
    ticketPercent: number;
    donationPercent: number;
  } | null>(null);
  const commissionRates =
    open && editingId && loadedCommissionRates?.eventId === editingId ? loadedCommissionRates : null;
  useEffect(() => {
    if (!open || !editingId) return;
    let cancelled = false;
    api
      .get(`/events/${editingId}/commission-rates`)
      .then((data: { ticketPercent?: number; donationPercent?: number }) => {
        if (cancelled || typeof data?.ticketPercent !== 'number' || typeof data?.donationPercent !== 'number') return;
        setLoadedCommissionRates({ eventId: editingId, ticketPercent: data.ticketPercent, donationPercent: data.donationPercent });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [open, editingId]);
  const [mode, setMode] = useState<EventConfigMode>(defaultMode);
  const [tab, setTab] = useState<EventConfigTab>('essentials');
  const [title, setTitle] = useState('');
  const [titleManual, setTitleManual] = useState(false);
  const [partnerFirst, setPartnerFirst] = useState('');
  const [partnerSecond, setPartnerSecond] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [location, setLocation] = useState('');
  const [city, setCity] = useState('');
  const [commune, setCommune] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [eventKind, setEventKind] = useState<EventKindId | ''>('');
  /** Première étape d'une création : choisir le type avant le formulaire. */
  const [pickingKind, setPickingKind] = useState(false);
  /** Vue 3D de la salle choisie, ouverte à la demande dans une fenêtre à part. */
  const [roomViewerOpen, setRoomViewerOpen] = useState(false);
  const [clientName, setClientName] = useState('');
  const [estimatedGuests, setEstimatedGuests] = useState('');
  const [reminderFrequency, setReminderFrequency] = useState('NONE');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [ticketing, setTicketing] = useState(false);
  const [ticketPrice, setTicketPrice] = useState('');
  const [ticketPricingMode, setTicketPricingMode] = useState<TicketPricingMode>('global');
  const [pricingZones, setPricingZones] = useState<PricingZone[]>([]);
  const [tableZoneAssignments, setTableZoneAssignments] = useState<Record<string, string>>({});
  const [ticketsTotal, setTicketsTotal] = useState('');
  const [ticketsPerBuyerLimit, setTicketsPerBuyerLimit] = useState('');
  const [seatSelection, setSeatSelection] = useState(false);
  const [neighborSharingMode, setNeighborSharingMode] = useState<NeighborSharingMode>('first_name');
  const [shareSameTable, setShareSameTable] = useState(true);
  const [shareSameZone, setShareSameZone] = useState(false);
  const [eventProgram, setEventProgram] = useState<EventProgram>(() => createEmptyProgram());
  const [notificationSettings, setNotificationSettings] = useState<EventNotificationSettings>(
    () => ({ ...DEFAULT_EVENT_NOTIFICATION_SETTINGS }),
  );
  const [photos, setPhotos] = useState<string[]>([]);
  const [roomId, setRoomId] = useState('');
  /** Salle du catalogue (autre organisation possible) choisie à la place d’une salle de l’organisation. */
  const [externalVenue, setExternalVenue] = useState<ExternalVenueChoice | null>(null);
  const [initialVenueSlug, setInitialVenueSlug] = useState<string | null>(null);
  /** Disposition de la salle à importer dans le plan du nouvel événement (la principale par défaut). */
  const [roomLayoutId, setRoomLayoutId] = useState('main');
  const [roomLayoutBlueprint, setRoomLayoutBlueprint] = useState<{ id: string; blueprint: RoomLayoutBlueprint } | null>(null);
  const [formTemplateId, setFormTemplateId] = useState('');
  const [openTablePlanAfterSave, setOpenTablePlanAfterSave] = useState(false);
  const [guestGuidelines, setGuestGuidelines] = useState<GuestGuidelines>(guidelinesFromEvent(null));
  const [themeId, setThemeId] = useState<string | null>(initialEvent?.themeId ?? null);
  const [contactName, setContactName] = useState('');
  const [contactCc, setContactCc] = useState(DEFAULT_PHONE_COUNTRY_CODE);
  const [contactNational, setContactNational] = useState('');
  const [payoutCc, setPayoutCc] = useState(DEFAULT_PHONE_COUNTRY_CODE);
  const [payoutNational, setPayoutNational] = useState('');
  const [payoutHolderName, setPayoutHolderName] = useState('');
  const [searchingLocation, setSearchingLocation] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [formError, setFormError] = useState('');
  const [baselineToken, setBaselineToken] = useState(0);
  const [baseline, setBaseline] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const mapRef = useRef<any>(null);
  const markerRef = useRef<any>(null);

  const complete = mode === 'complete';
  const kinds = complete ? EVENT_KINDS_PRO : EVENT_KINDS_SIMPLE;
  const { site } = usePlatformSite();
  const { tenant, planFeatures } = useAuth();
  /** Forfaits Particulier (B2C) : événements privés uniquement. */
  const canPublishEvents = !(
    isB2cPlanId(tenant?.plan || '') ||
    planFeatures?.audience === 'B2C' ||
    (tenant?.plan === 'FREE' && isB2cPlanId(tenant?.pendingPlan || ''))
  );
  const onlinePaymentsEnabled = site.onlinePaymentsEnabled !== false;

  // Devise imposée (null = au choix du payeur). Les prix sont saisis dans cette devise
  // et stockés en FC ; en dollars, au taux figé de l'événement (ou au taux du jour).
  const [eventCurrency, setEventCurrency] = useState<EventCurrency | null>(null);
  const initialCurrency = parseEventCurrency(initialEvent?.currency);
  const currencyRate =
    initialCurrency === 'USD' && initialEvent?.currencyRateCdf && initialEvent.currencyRateCdf > 0
      ? initialEvent.currencyRateCdf
      : resolveUsdExchangeRateCdf(site.usdExchangeRateCdf);
  /** Devise verrouillée dès qu'un billet a été vendu (le serveur refuse aussi après un don payé). */
  const currencyLocked = Boolean(initialEvent?.ticketsSold && initialEvent.ticketsSold > 0);

  const [donationsEnabled, setDonationsEnabled] = useState(false);
  const [donationTargetFc, setDonationTargetFc] = useState('');
  const [donationMinAmountFc, setDonationMinAmountFc] = useState('1000');
  const [donationCause, setDonationCause] = useState('');
  /** Nom choisi à la place de « Don » (ex. « Cadeau des mariés »), vide = « Don ». */
  const [donationLabel, setDonationLabel] = useState('');
  const [donationSuggestedFc, setDonationSuggestedFc] = useState('2500, 5000, 10000, 25000, 50000');
  const [donationMinAmountUsd, setDonationMinAmountUsd] = useState('1');
  const [donationSuggestedUsd, setDonationSuggestedUsd] = useState('5, 10, 20, 50, 100');
  const [donorAttendancePass, setDonorAttendancePass] = useState(true);

  const tenantId = initialEvent?.tenantId || tenant?.id;
  const donationAccessStatus = useMemo(
    () => resolveDonationsAccess(tenantId, site.donationsAccess),
    [tenantId, site.donationsAccess],
  );
  const donationsAllowedByAdmin = donationAccessStatus.allowed;

  // Sous-onglets pour scinder les formulaires volumineux
  const [accessSubTab, setAccessSubTab] = useState<'ticketing' | 'seating' | 'donations'>('ticketing');

  // Sécurité et validation explicite en cas de billets déjà vendus
  const [pendingTicketRisks, setPendingTicketRisks] = useState<Array<{ title: string; risk: string }> | null>(null);
  const [ticketRiskConfirmed, setTicketRiskConfirmed] = useState(false);
  const [collectionTermsAccepted, setCollectionTermsAccepted] = useState(false);
  const [collectionTermsModal, setCollectionTermsModal] = useState<'ticketing' | 'donations' | 'both' | null>(
    null,
  );
  const [pendingCollectionEnable, setPendingCollectionEnable] = useState<
    'ticketing' | 'donations' | 'public-ticketing' | 'save' | null
  >(null);

  useEffect(() => {
    if (!onlinePaymentsEnabled && ticketing) setTicketing(false);
  }, [onlinePaymentsEnabled, ticketing]);

  useEffect(() => {
    if (!open) return;
    setConfirmDiscard(false);
    setBaseline(null);
    setBaselineToken((n) => n + 1);
    setTab('essentials');
    setAccessSubTab('ticketing');
    setPendingTicketRisks(null);
    setTicketRiskConfirmed(false);
    setCollectionTermsAccepted(hasValidCollectionTermsAcceptance(initialEvent?.collectionTerms));
    setCollectionTermsModal(null);
    setPendingCollectionEnable(null);
    setMode(defaultMode);
    setFormError('');
    setSearchError('');
    setPickingKind(!initialEvent);
    if (!initialEvent) {
      setTitle('');
      setTitleManual(false);
      setPartnerFirst('');
      setPartnerSecond('');
      setDescription('');
      setDate('');
      setEndsAt('');
      setLocation('');
      setCity('');
      setCommune('');
      setNeighborhood('');
      setEventKind('');
      setClientName('');
      setEstimatedGuests('');
      setReminderFrequency('NONE');
      setLatitude('');
      setLongitude('');
      setIsPublic(false);
      setTicketing(false);
      setTicketPrice('');
      setEventCurrency(null);
      setTicketPricingMode('global');
      setPricingZones([]);
      setTableZoneAssignments({});
      setTicketsTotal('');
      setSeatSelection(false);
      setEventProgram(createEmptyProgram());
      setPhotos([]);
      setRoomId('');
      setExternalVenue(null);
      setInitialVenueSlug(null);
      setFormTemplateId('');
      setOpenTablePlanAfterSave(false);
      setGuestGuidelines(guidelinesFromEvent(null));
      setContactName('');
      setContactCc(DEFAULT_PHONE_COUNTRY_CODE);
      setContactNational('');
      setPayoutCc(DEFAULT_PHONE_COUNTRY_CODE);
      setPayoutNational('');
      setPayoutHolderName('');
      setDonationsEnabled(false);
      setDonationTargetFc('');
      setDonationMinAmountFc('1000');
      setDonationCause('');
      setDonationLabel('');
      setDonationSuggestedFc('2500, 5000, 10000, 25000, 50000');
      setDonationMinAmountUsd('1');
      setDonationSuggestedUsd('5, 10, 20, 50, 100');
      setDonorAttendancePass(true);
      return;
    }

    const kind = kindFromEvent(initialEvent.eventKind);
    const names = kind === 'WEDDING' ? parseWeddingNames(initialEvent.title) : null;
    setTitle(initialEvent.title || '');
    setTitleManual(!names);
    setPartnerFirst(names?.first || '');
    setPartnerSecond(names?.second || '');
    setDescription(initialEvent.description || '');
    setDate(toDateTimeLocalValue(initialEvent.date));
    setEndsAt(toDateTimeLocalValue(initialEvent.endsAt));
    setLocation(initialEvent.location || '');
    setCity(initialEvent.city || '');
    setCommune(initialEvent.commune || '');
    setNeighborhood(initialEvent.neighborhood || '');
    setEventKind(kind);
    setClientName(initialEvent.clientName || '');
    setEstimatedGuests(initialEvent.estimatedGuests != null ? String(initialEvent.estimatedGuests) : '');
    setReminderFrequency(initialEvent.reminderFrequency || 'NONE');
    setNotificationSettings(resolveEventNotificationSettings(initialEvent.notificationSettings));
    setLatitude(initialEvent.latitude != null ? String(initialEvent.latitude) : '');
    setLongitude(initialEvent.longitude != null ? String(initialEvent.longitude) : '');
    setIsPublic(canPublishEvents && Boolean(initialEvent.isPublic));
    setTicketing(Boolean(initialEvent.ticketingEnabled));
    const loadedCurrency = parseEventCurrency(initialEvent.currency);
    const loadedRate =
      loadedCurrency === 'USD' && initialEvent.currencyRateCdf && initialEvent.currencyRateCdf > 0
        ? initialEvent.currencyRateCdf
        : resolveUsdExchangeRateCdf(site.usdExchangeRateCdf);
    setEventCurrency(loadedCurrency);
    setTicketPrice(priceInputFromFc(initialEvent.ticketPriceFc, loadedCurrency, loadedRate));
    setTicketPricingMode(normalizeTicketPricingMode(initialEvent.ticketPricingMode));
    setPricingZones(pricingZonesFromTablePlan(initialEvent.tablePlan));

    if (initialEvent?.tablePlan && typeof initialEvent.tablePlan === 'object') {
      const tPlan = initialEvent.tablePlan as any;
      if (Array.isArray(tPlan.tables)) {
        const map: Record<string, string> = {};
        for (const t of tPlan.tables) {
          if (t.id && t.pricingZoneId) map[t.id] = t.pricingZoneId;
        }
        setTableZoneAssignments(map);
      } else {
        setTableZoneAssignments({});
      }
    } else {
      setTableZoneAssignments({});
    }

    setTicketsTotal(initialEvent.ticketsTotal != null ? String(initialEvent.ticketsTotal) : '');
    setTicketsPerBuyerLimit(
      initialEvent.ticketsPerBuyerLimit != null ? String(initialEvent.ticketsPerBuyerLimit) : '',
    );
    setSeatSelection(Boolean((initialEvent as { seatSelectionEnabled?: boolean }).seatSelectionEnabled));

    const initialSharingPolicy = (initialEvent?.tablePlan as any)?.neighborSharingPolicy || (initialEvent as any)?.neighborSharingPolicy;
    if (initialSharingPolicy && typeof initialSharingPolicy === 'object') {
      setNeighborSharingMode(initialSharingPolicy.mode || (initialEvent?.isPublic ? 'first_name' : 'full'));
      setShareSameTable(initialSharingPolicy.shareSameTable !== false);
      setShareSameZone(Boolean(initialSharingPolicy.shareSameZone));
    } else {
      setNeighborSharingMode(initialEvent?.isPublic ? 'first_name' : 'full');
      setShareSameTable(true);
      setShareSameZone(false);
    }

    setEventProgram(normalizeEventProgram((initialEvent as { eventProgram?: unknown }).eventProgram));
    setPhotos(photosFromEvent(initialEvent.photos));
    setRoomId(initialEvent.roomId || initialEvent.room?.id || '');
    {
      const venuePlan = initialEvent.roomId ? null : readEventVenuePlan((initialEvent as { eventPrep?: unknown }).eventPrep);
      setInitialVenueSlug(venuePlan?.slug ?? null);
      setExternalVenue(
        venuePlan
          ? { slug: venuePlan.slug, name: venuePlan.name, orgName: venuePlan.orgName, address: null, city: null, capacity: null, coverUrl: null }
          : null,
      );
    }
    setOpenTablePlanAfterSave(false);
    setGuestGuidelines(guidelinesFromEvent(initialEvent.guestGuidelines));
    setContactName(initialEvent.dayOfContactName || '');
    const phone = parseStoredPhone(initialEvent.dayOfContactPhone);
    setContactCc(phone.countryCode);
    setContactNational(phone.national);
    const payoutPhone = parseStoredPhone(
      initialEvent.payoutAccount?.phone ? `+${initialEvent.payoutAccount.phone.replace(/^\+/, '')}` : null,
    );
    setPayoutCc(payoutPhone.countryCode);
    setPayoutNational(payoutPhone.national);
    setPayoutHolderName(initialEvent.payoutAccount?.holderName || '');

    const dConfig = initialEvent.donations;
    setDonationsEnabled(Boolean(dConfig?.enabled));
    setDonationTargetFc(priceInputFromFc(dConfig?.targetAmountFc, loadedCurrency, loadedRate));
    setDonationMinAmountFc(dConfig?.minAmountFc ? String(dConfig.minAmountFc) : '1000');
    setDonationCause(dConfig?.cause || '');
    setDonationLabel(dConfig?.label || '');
    setDonationSuggestedFc(
      dConfig?.suggestedAmountsFc && dConfig.suggestedAmountsFc.length > 0
        ? dConfig.suggestedAmountsFc.join(', ')
        : '2500, 5000, 10000, 25000, 50000',
    );
    setDonationMinAmountUsd(dConfig?.minAmountUsd ? String(dConfig.minAmountUsd) : '1');
    setDonationSuggestedUsd(
      dConfig?.suggestedAmountsUsd && dConfig.suggestedAmountsUsd.length > 0
        ? dConfig.suggestedAmountsUsd.join(', ')
        : '5, 10, 20, 50, 100',
    );
    setDonorAttendancePass(dConfig?.donorAttendancePass !== false);
  }, [open, initialEvent?.id]);

  useEffect(() => {
    if (!open || !editingId) {
      if (open && !editingId) setFormTemplateId('');
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const invitesData = await api.get(`/events/${editingId}/invitations`);
        if (cancelled) return;
        const first = Array.isArray(invitesData) ? invitesData[0] : null;
        setFormTemplateId(first?.template?.id || '');
      } catch {
        if (!cancelled) setFormTemplateId('');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, editingId]);

  useEffect(() => {
    if (!open || tab !== 'place') {
      mapRef.current = null;
      markerRef.current = null;
      return;
    }

    let mapInstance: any = null;
    let markerInstance: any = null;

    const initMap = () => {
      const L = (window as any).L;
      if (!L) return;
      const initialLat = latitude ? parseFloat(latitude) : -4.3224;
      const initialLng = longitude ? parseFloat(longitude) : 15.307;
      const mapContainer = document.getElementById('event-config-map-picker');
      if (!mapContainer) return;
      mapContainer.innerHTML = '';
      const mapDiv = document.createElement('div');
      mapDiv.style.height = '100%';
      mapDiv.style.width = '100%';
      mapContainer.appendChild(mapDiv);

      try {
        mapInstance = L.map(mapDiv).setView([initialLat, initialLng], 13);
        mapRef.current = mapInstance;
        addLeafletBasemap(L, mapInstance);

        if (latitude && longitude) {
          markerInstance = L.marker([initialLat, initialLng], { draggable: true }).addTo(mapInstance);
          markerRef.current = markerInstance;
        }

        mapInstance.on('click', (e: any) => {
          const { lat, lng } = e.latlng;
          setLatitude(lat.toFixed(6));
          setLongitude(lng.toFixed(6));
          if (markerRef.current) {
            markerRef.current.setLatLng([lat, lng]);
          } else {
            const newMarker = L.marker([lat, lng], { draggable: true }).addTo(mapRef.current);
            markerRef.current = newMarker;
            newMarker.on('dragend', () => {
              const position = newMarker.getLatLng();
              setLatitude(position.lat.toFixed(6));
              setLongitude(position.lng.toFixed(6));
            });
          }
        });

        if (markerInstance) {
          markerInstance.on('dragend', () => {
            const position = markerInstance.getLatLng();
            setLatitude(position.lat.toFixed(6));
            setLongitude(position.lng.toFixed(6));
          });
        }
      } catch (err) {
        console.error('Error initializing Leaflet map:', err);
      }
    };

    if (!(window as any).L) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(link);
      const script = document.createElement('script');
      script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      script.onload = () => initMap();
      document.body.appendChild(script);
      return () => {
        if (mapInstance) {
          try {
            mapInstance.remove();
          } catch {
            /* ignore */
          }
        }
      };
    }

    const timer = setTimeout(initMap, 200);
    return () => {
      clearTimeout(timer);
      if (mapInstance) {
        try {
          mapInstance.remove();
        } catch {
          /* ignore */
        }
      }
    };
  }, [open, tab]);

  const applyKind = (kind: EventKindId | '') => {
    setEventKind(kind);
    // Concert, festival, spectacle, cinéma : billetterie publique et zones prêtes à l'emploi
    // (nouvel événement uniquement, sans écraser des zones déjà saisies).
    if (!editingId && canPublishEvents && onlinePaymentsEnabled && isTicketedEventKind(kind)) {
      if (pricingZones.length === 0) {
        const preset = TICKETING_ZONE_PRESETS.find((p) => p.id === 'preset-concert');
        if (preset) {
          setTicketPricingMode('by_zone');
          setPricingZones(
            preset.zones.map((z, idx) => ({ id: `zone-${preset.id}-${idx}`, name: z.name, priceFc: z.priceFc, color: z.color })),
          );
        }
      }
      if (!ticketing) requestEnableCollection('public-ticketing');
    }
    if (kind === 'WEDDING' && !titleManual) {
      const generated = weddingTitle(partnerFirst, partnerSecond);
      if (generated) setTitle(generated);
    }
  };

  const applyPartner = (first: string, second: string) => {
    setPartnerFirst(first);
    setPartnerSecond(second);
    if (!titleManual) {
      const generated = weddingTitle(first, second);
      if (generated) setTitle(generated);
    }
  };

  const applyPlace = (next: { city: string; commune: string; neighborhood: string }) => {
    const communeChanged = next.commune !== commune;
    const missingGps = !latitude.trim() || !longitude.trim();
    setCity(next.city);
    setCommune(next.commune);
    setNeighborhood(next.neighborhood);
    const communeMeta = findRdcCommune(next.city, next.commune);
    if (communeMeta && (missingGps || communeChanged)) {
      const latText = communeMeta.center.lat.toFixed(6);
      const lngText = communeMeta.center.lng.toFixed(6);
      setLatitude(latText);
      setLongitude(lngText);
      syncMarker(latText, lngText);
    }
  };

  const applyExternalVenue = (venue: ExternalVenueChoice | null) => {
    setExternalVenue(venue);
    if (!venue) return;
    setRoomId('');
    setRoomLayoutId('main');
    setRoomLayoutBlueprint(null);
    const parts = [venue.name, venue.address || venue.city].filter(Boolean);
    if (parts.length > 0) setLocation(parts.join(' — '));
  };

  const applyRoom = (nextRoomId: string) => {
    setExternalVenue(null);
    setRoomId(nextRoomId);
    if (nextRoomId !== roomId) {
      setRoomLayoutId('main');
      setRoomLayoutBlueprint(null);
    }
    if (!nextRoomId) return;
    const room = rooms.find((item) => item.id === nextRoomId);
    if (!room) return;
    const parts = [room.name, room.floor, room.location].filter(Boolean);
    if (parts.length > 0) setLocation(parts.join(' — '));
  };

  const selectedRoom = useMemo(
    () => (roomId ? rooms.find((item) => item.id === roomId) : undefined),
    [rooms, roomId],
  );

  // Dispositions de la salle (principale et enregistrées) proposées à la création de l'événement.
  const roomLayouts = useEventRoomLayouts(roomId || null, null, open && !editingId && Boolean(roomId));
  const showRoomLayoutChoice = !editingId && hasEventLayoutChoice(roomLayouts.options);

  // Disposition retenue : celle cliquée, sinon la principale (ou la première si la salle n'a pas de plan principal).
  const chosenLayoutOption =
    roomLayouts.options.find((o) => o.id === roomLayoutId) ??
    roomLayouts.options.find((o) => o.id === initialEventLayoutId(roomLayouts.options, null)) ??
    null;
  const loadRoomLayoutBlueprint = roomLayouts.loadBlueprint;
  useEffect(() => {
    if (editingId || !chosenLayoutOption || chosenLayoutOption.isMain) return;
    let cancelled = false;
    loadRoomLayoutBlueprint(chosenLayoutOption.id)
      .then((bp) => {
        if (!cancelled) setRoomLayoutBlueprint({ id: chosenLayoutOption.id, blueprint: ensureBlueprintDefaults(bp) });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [editingId, chosenLayoutOption, loadRoomLayoutBlueprint]);

  const selectedRoomMainBlueprint = useMemo((): RoomLayoutBlueprint | null => {
    if (!selectedRoom?.layoutBlueprint || typeof selectedRoom.layoutBlueprint !== 'object') {
      return null;
    }
    return ensureBlueprintDefaults(selectedRoom.layoutBlueprint as RoomLayoutBlueprint);
  }, [selectedRoom]);

  /** Plan de référence : la disposition choisie à la création si ce n'est pas la principale. */
  const selectedRoomBlueprint = useMemo((): RoomLayoutBlueprint | null => {
    if (!editingId && chosenLayoutOption && !chosenLayoutOption.isMain) {
      // Tant que le plan choisi charge, aucun plan : on n’envoie pas les tables de la principale par erreur.
      return roomLayoutBlueprint?.id === chosenLayoutOption.id ? roomLayoutBlueprint.blueprint : null;
    }
    return selectedRoomMainBlueprint;
  }, [editingId, chosenLayoutOption, roomLayoutBlueprint, selectedRoomMainBlueprint]);

  const roomPreviewLighting = useMemo((): Exclude<LightingPreset, 'auto'> => {
    const slot = eventProgram.slots[0];
    if (slot?.lighting) return slot.lighting;
    return 'dusk';
  }, [eventProgram.slots]);

  /** Modification sans changer de salle : le plan de l'événement (déjà importé, places assignées) fait foi. */
  const keepsEventPlan =
    Boolean(editingId) &&
    (externalVenue ? null : roomId || null) === (initialEvent?.roomId ?? null) &&
    (externalVenue?.slug ?? null) === (initialVenueSlug ?? null);
  const eventPlanTables = useMemo((): Array<Record<string, unknown> & { id: string }> => {
    const tPlan = initialEvent?.tablePlan as { tables?: unknown } | null | undefined;
    return Array.isArray(tPlan?.tables)
      ? (tPlan.tables as Array<Record<string, unknown> & { id: string }>).filter((t) => t && typeof t.id === 'string')
      : [];
  }, [initialEvent]);

  /** Les tables proposées viennent du plan de la salle choisie, pas de celui de l'événement. */
  const usesRoomTables =
    !keepsEventPlan && Boolean(selectedRoomBlueprint?.furniture?.some((f) => f.kind === 'table'));

  const availableTables = useMemo((): TablePlanPreviewTable[] => {
    if (usesRoomTables && selectedRoomBlueprint?.furniture) {
      const tableItems = selectedRoomBlueprint.furniture.filter(
        (f): f is Extract<RoomLayoutBlueprint['furniture'][number], { kind: 'table' }> => f.kind === 'table',
      );
      if (tableItems.length > 0) {
        return tableItems.map((t) => ({
          id: t.id,
          name: t.name,
          shape: t.shape,
          capacity: t.capacity,
          x: t.x,
          y: t.y,
          tableColor: t.tableColor,
          chairType: t.chairType,
          pricingZoneId: tableZoneAssignments[t.id] || pricingZones[0]?.id,
        }));
      }
    }
    if (initialEvent?.tablePlan && typeof initialEvent.tablePlan === 'object') {
      const tPlan = initialEvent.tablePlan as any;
      if (Array.isArray(tPlan.tables) && tPlan.tables.length > 0) {
        return tPlan.tables.map((t: any) => ({
          id: t.id,
          name: t.name,
          shape: t.shape || 'round',
          capacity: t.capacity || 8,
          x: t.x,
          y: t.y,
          tableColor: t.tableColor,
          chairType: t.chairType,
          pricingZoneId: tableZoneAssignments[t.id] || t.pricingZoneId || pricingZones[0]?.id,
        }));
      }
    }
    return [];
  }, [usesRoomTables, selectedRoomBlueprint, initialEvent, tableZoneAssignments, pricingZones]);

  const setDatePreset = (preset: 'this_saturday' | 'next_saturday' | 'in_month') => {
    const d = new Date();
    if (preset === 'this_saturday') {
      const day = d.getDay();
      const diff = (6 - day + 7) % 7 || 7;
      d.setDate(d.getDate() + diff);
      d.setHours(18, 0, 0, 0);
    } else if (preset === 'next_saturday') {
      const day = d.getDay();
      const diff = ((6 - day + 7) % 7 || 7) + 7;
      d.setDate(d.getDate() + diff);
      d.setHours(18, 0, 0, 0);
    } else if (preset === 'in_month') {
      d.setMonth(d.getMonth() + 1);
      d.setHours(19, 0, 0, 0);
    }
    setDate(toDateTimeLocalValue(d.toISOString()));
  };

  const setEndsAtPreset = (hoursToAdd: number, orMidnight?: boolean) => {
    if (!date) return;
    const start = new Date(date);
    if (Number.isNaN(start.getTime())) return;
    const end = new Date(start);
    if (orMidnight) {
      end.setHours(23, 59, 0, 0);
    } else {
      end.setHours(end.getHours() + hoursToAdd);
    }
    setEndsAt(toDateTimeLocalValue(end.toISOString()));
  };

  const applyDressPreset = (presetId: DressCodePresetId | '') => {
    if (!presetId) {
      setGuestGuidelines((prev) => ({
        ...prev,
        dressCode: { ...prev.dressCode, enabled: false },
      }));
      return;
    }
    const preset = presetId !== 'custom' ? DRESS_CODE_PRESETS[presetId] : null;
    setGuestGuidelines((prev) => ({
      ...prev,
      dressCode: {
        ...prev.dressCode,
        enabled: true,
        presetId,
        customText: preset?.defaultText ?? prev.dressCode.customText,
        examples: preset?.examples ?? prev.dressCode.examples,
      },
    }));
  };

  const syncMarker = (latText: string, lngText: string) => {
    const lat = parseFloat(latText);
    const lng = parseFloat(lngText);
    const L = (window as any).L;
    if (Number.isNaN(lat) || Number.isNaN(lng) || !L || !mapRef.current) return;
    mapRef.current.setView([lat, lng]);
    if (markerRef.current) {
      markerRef.current.setLatLng([lat, lng]);
    } else {
      markerRef.current = L.marker([lat, lng], { draggable: true }).addTo(mapRef.current);
    }
  };

  const searchLocationOnMap = async () => {
    if (!location.trim()) {
      setSearchError('Saisissez d’abord le lieu, la commune et le quartier.');
      return;
    }
    setSearchingLocation(true);
    setSearchError('');
    try {
      const query = [location.trim(), neighborhood, commune, city, 'RD Congo']
        .filter(Boolean)
        .join(', ');
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}`,
      );
      const data = await res.json();
      if (data && data.length > 0) {
        const lat = parseFloat(data[0].lat);
        const lon = parseFloat(data[0].lon);
        const latText = lat.toFixed(6);
        const lonText = lon.toFixed(6);
        setLatitude(latText);
        setLongitude(lonText);
        const L = (window as any).L;
        if (L && mapRef.current) {
          mapRef.current.setView([lat, lon], 15);
          if (markerRef.current) {
            markerRef.current.setLatLng([lat, lon]);
          } else {
            const newMarker = L.marker([lat, lon], { draggable: true }).addTo(mapRef.current);
            markerRef.current = newMarker;
            newMarker.on('dragend', () => {
              const position = newMarker.getLatLng();
              setLatitude(position.lat.toFixed(6));
              setLongitude(position.lng.toFixed(6));
            });
          }
        }
      } else {
        setSearchError('Lieu non trouvé. Essayez de préciser la ville (ex. Kinshasa).');
      }
    } catch {
      setSearchError('Erreur lors de la recherche du lieu.');
    } finally {
      setSearchingLocation(false);
    }
  };

  /** Change la devise imposée et convertit les montants déjà saisis (billet, objectif de dons, zones gardées en FC). */
  const changeEventCurrency = (next: EventCurrency | null) => {
    if (next === eventCurrency || currencyLocked) return;
    const convert = (value: string) =>
      priceInputFromFc(priceFcFromInput(value, eventCurrency, currencyRate), next, currencyRate);
    setTicketPrice((prev) => convert(prev));
    setDonationTargetFc((prev) => convert(prev));
    setEventCurrency(next);
  };

  const buildPayload = (): EventConfigPayload => {
    const publicEvent = canPublishEvents && (complete ? isPublic : Boolean(initialEvent?.isPublic));
    const paid = complete ? publicEvent && ticketing : Boolean(initialEvent?.ticketingEnabled);

    const neighborSharingPolicy: NeighborSharingPolicy = {
      mode: neighborSharingMode,
      shareSameTable,
      shareSameZone,
    };

    const existingPlan = initialEvent?.tablePlan && typeof initialEvent.tablePlan === 'object'
      ? (initialEvent.tablePlan as Record<string, unknown>)
      : {};

    const planToSave = {
      ...existingPlan,
      pricingZones: complete && paid && ticketPricingMode === 'by_zone' ? pricingZones : pricingZonesFromTablePlan(initialEvent?.tablePlan),
      // Tables de la salle choisie (création ou changement de salle) : le serveur les complète avec le
      // plan importé. Sinon, les tables de l'événement en entier (sièges assignés, rangées, rotation).
      ...(usesRoomTables
        ? {
            tables: availableTables.map((t) => ({
              ...t,
              pricingZoneId: tableZoneAssignments[t.id] ?? t.pricingZoneId ?? pricingZones[0]?.id,
            })),
          }
        : eventPlanTables.length > 0
          ? {
              tables: eventPlanTables.map((t) => ({
                ...t,
                pricingZoneId: tableZoneAssignments[t.id] ?? (t.pricingZoneId as string | undefined) ?? pricingZones[0]?.id,
              })),
            }
          : {}),
      neighborSharingPolicy,
    };

    return {
      title: title.trim(),
      description: description.trim(),
      date,
      location: location.trim(),
      city: city.trim(),
      commune: commune.trim(),
      neighborhood: neighborhood.trim(),
      reminderFrequency,
      latitude: latitude ? parseFloat(latitude) : null,
      longitude: longitude ? parseFloat(longitude) : null,
      roomId: externalVenue ? null : roomId || null,
      // Salle d’une autre organisation : liée en copie côté serveur ; `null` la retire.
      venueSlug: externalVenue ? externalVenue.slug : initialVenueSlug ? null : undefined,
      isPublic: publicEvent,
      ticketingEnabled: paid,
      ticketPriceFc: complete
        ? paid
          ? ticketPricingMode === 'global'
            ? priceFcFromInput(ticketPrice, eventCurrency, currencyRate)
            : 0
          : 0
        : initialEvent?.ticketPriceFc ?? 0,
      ticketPricingMode: complete && paid ? ticketPricingMode : normalizeTicketPricingMode(initialEvent?.ticketPricingMode),
      pricingZones: complete && paid && ticketPricingMode === 'by_zone' ? pricingZones : pricingZonesFromTablePlan(initialEvent?.tablePlan),
      ticketsTotal: complete
        ? publicEvent && ticketsTotal
          ? Number(ticketsTotal)
          : null
        : initialEvent?.ticketsTotal ?? null,
      ticketsPerBuyerLimit: complete
        ? publicEvent && paid && ticketsPerBuyerLimit
          ? Number(ticketsPerBuyerLimit)
          : null
        : initialEvent?.ticketsPerBuyerLimit ?? null,
      seatSelectionEnabled: complete ? publicEvent && seatSelection : Boolean((initialEvent as { seatSelectionEnabled?: boolean } | undefined)?.seatSelectionEnabled),
      neighborSharingPolicy,
      eventProgram,
      notificationSettings,
      photos,
      guestGuidelines,
      formTemplateId,
      openTablePlanAfterSave,
      importRoomLayout: Boolean(roomId) && !externalVenue && !editingId,
      roomLayoutId: roomId && !externalVenue && !editingId ? chosenLayoutOption?.id ?? null : null,
      eventKind: eventKind || null,
      clientName: complete ? clientName.trim() || null : initialEvent?.clientName || null,
      endsAt: complete ? endsAt || null : initialEvent?.endsAt ? toDateTimeLocalValue(initialEvent.endsAt) : null,
      estimatedGuests: complete
        ? estimatedGuests
          ? Number(estimatedGuests) || null
          : null
        : initialEvent?.estimatedGuests ?? null,
      dayOfContactName: complete ? contactName.trim() || null : initialEvent?.dayOfContactName || null,
      dayOfContactPhone: complete
        ? composeE164(contactCc, contactNational) || null
        : initialEvent?.dayOfContactPhone || null,
      themeId: themeId || null,
      tablePlan: planToSave,
      donations: donationsEnabled
        ? {
            enabled: true,
            targetAmountFc: priceFcFromInput(donationTargetFc, eventCurrency, currencyRate) || null,
            minAmountFc: donationMinAmountFc ? Math.round(Number(donationMinAmountFc)) : 1000,
            cause: donationCause.trim() || null,
            label: donationLabel.trim() || null,
            suggestedAmountsFc: donationSuggestedFc
              .split(/[,;\s]+/)
              .map((s) => Math.round(Number(s.trim())))
              .filter((n) => Number.isFinite(n) && n >= (Number(donationMinAmountFc) || 1000)),
            minAmountUsd: Number(donationMinAmountUsd.replace(',', '.')) || 1,
            suggestedAmountsUsd: parseUsdList(donationSuggestedUsd).filter(
              (n) => n >= (Number(donationMinAmountUsd.replace(',', '.')) || 1),
            ),
            donorAttendancePass,
          }
        : {
            enabled: false,
            targetAmountFc: null,
            minAmountFc: Number(donationMinAmountFc) || 1000,
            cause: donationCause.trim() || null,
            label: donationLabel.trim() || null,
            suggestedAmountsFc: [],
            donorAttendancePass: true,
          },
      currency: eventCurrency,
      acceptCollectionTerms: collectionTermsAccepted,
      payoutPhone: composeE164(payoutCc, payoutNational) || null,
      payoutHolderName: payoutHolderName.trim() || null,
    };
  };

  /** Billetterie payante ou dons actifs : un numéro de reversement est obligatoire. */
  const collectsMoney =
    (complete ? isPublic && ticketing : Boolean(initialEvent?.ticketingEnabled)) || donationsEnabled;

  const missingTab = firstInvalidEventConfigTab({ title, date, location, commune, neighborhood });

  const getTicketHolderRisks = () => {
    if (!initialEvent?.ticketsSold || initialEvent.ticketsSold <= 0) return [];
    const risks: Array<{ title: string; risk: string }> = [];

    // 1. Billetterie désactivée
    if (initialEvent.ticketingEnabled && !ticketing) {
      risks.push({
        title: 'Désactivation de la billetterie payante',
        risk: `Vous désactivez la billetterie alors que ${initialEvent.ticketsSold} billet(s) ont déjà été achetés. Les acheteurs ne pourront plus accéder aux fonctions de leurs billets.`,
      });
    }

    // 2. Choix de places désactivé
    if (initialEvent.seatSelectionEnabled && !seatSelection) {
      risks.push({
        title: 'Désactivation du choix des places sur plan',
        risk: 'Des participants ont réservé des sièges précis. La désactivation du choix de place risque de masquer ou dissocier leurs réservations de places.',
      });
    }

    // 3. Changement de salle
    if (
      (initialEvent.roomId && (roomId !== initialEvent.roomId || externalVenue))
      || (initialVenueSlug && externalVenue?.slug !== initialVenueSlug)
    ) {
      risks.push({
        title: 'Changement de salle de réception',
        risk: 'Changer de salle modifie la disposition 2D/3D et entraîne la désynchronisation ou la perte des places déjà attribuées aux acheteurs.',
      });
    }

    // 4. Capacité totale inférieure aux billets vendus
    if (ticketsTotal && Number(ticketsTotal) < initialEvent.ticketsSold) {
      risks.push({
        title: 'Capacité inférieure au nombre de billets vendus',
        risk: `La nouvelle capacité renseignée (${ticketsTotal}) est inférieure au nombre de billets déjà vendus (${initialEvent.ticketsSold}).`,
      });
    }

    // 5. Abandon des zones tarifaires 3D
    if (initialEvent.ticketPricingMode === 'by_zone' && ticketPricingMode !== 'by_zone') {
      risks.push({
        title: 'Suppression du mode zones tarifaires au profit du tarif unique',
        risk: 'Des billets ont été achetés dans des zones tarifaires distinctes (VIP, Standard...). Ce changement réinitialise la structure tarifaire.',
      });
    }

    // 6. Changement de date de l’événement
    if (initialEvent.date && date && new Date(date).getTime() !== new Date(initialEvent.date).getTime()) {
      const oldD = new Date(initialEvent.date).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
      const newD = new Date(date).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
      risks.push({
        title: 'Modification de la date / heure de l’événement',
        risk: `La date passe de ${oldD} à ${newD}. Les billets émis et les confirmations d’achat contiendront une date caduque si aucun avis n'est envoyé.`,
      });
    }

    return risks;
  };

  const collectionModalContext = (
    pending: 'ticketing' | 'donations' | 'public-ticketing' | 'save' | null,
  ): 'ticketing' | 'donations' | 'both' => {
    if (pending === 'donations') return ticketing ? 'both' : 'donations';
    if (pending === 'ticketing' || pending === 'public-ticketing') {
      return donationsEnabled ? 'both' : 'ticketing';
    }
    if (ticketing && donationsEnabled) return 'both';
    if (donationsEnabled) return 'donations';
    return 'ticketing';
  };

  const requestEnableCollection = (
    action: 'ticketing' | 'donations' | 'public-ticketing',
  ) => {
    if (collectionTermsAccepted) {
      if (action === 'public-ticketing') {
        setIsPublic(true);
        setTicketing(true);
        return;
      }
      if (action === 'ticketing') {
        setTicketing(true);
        return;
      }
      setDonationsEnabled(true);
      return;
    }
    setPendingCollectionEnable(action);
    setCollectionTermsModal(collectionModalContext(action));
  };

  const handleAcceptCollectionTerms = async () => {
    setCollectionTermsAccepted(true);
    const pending = pendingCollectionEnable;
    setCollectionTermsModal(null);
    setPendingCollectionEnable(null);
    if (pending === 'public-ticketing') {
      setIsPublic(true);
      setTicketing(true);
      return;
    }
    if (pending === 'ticketing') {
      setTicketing(true);
      return;
    }
    if (pending === 'donations') {
      setDonationsEnabled(true);
      return;
    }
    if (pending === 'save') {
      setFormError('');
      await onSave({
        ...buildPayload(),
        acceptCollectionTerms: true,
      });
    }
  };

  const submit = async () => {
    if (missingTab) {
      setTab(missingTab);
      setFormError(
        missingTab === 'essentials'
          ? 'Indiquez au moins un titre et une date.'
          : 'Indiquez le lieu, la commune et le quartier.',
      );
      return;
    }
    if (complete && isPublic && ticketing && ticketPricingMode === 'global' && !ticketPrice) {
      setTab('access');
      setFormError('Indiquez le prix du billet.');
      return;
    }
    if (complete && isPublic && ticketing && ticketPricingMode === 'by_zone') {
      const validZones = pricingZones.filter((z) => z.name.trim() && z.priceFc > 0);
      if (validZones.length === 0) {
        setTab('access');
        setFormError('Ajoutez au moins une zone tarifaire avec un prix.');
        return;
      }
    }

    const willCollect = collectsMoney;
    if (willCollect && !composeE164(payoutCc, payoutNational)) {
      setTab('access');
      setFormError(
        'Indiquez le numéro Mobile Money sur lequel EventMaster vous reversera l’argent collecté (billetterie ou dons).',
      );
      return;
    }
    if (willCollect && !collectionTermsAccepted) {
      setTab('access');
      setPendingCollectionEnable('save');
      setCollectionTermsModal(collectionModalContext('save'));
      setFormError(
        'Pour activer la billetterie ou les dons, validez les conditions de la plateforme en vigueur.',
      );
      return;
    }

    // Interception de sécurité : Si des billets ont été vendus et que des changements à risque sont détectés
    const ticketRisks = getTicketHolderRisks();
    if (ticketRisks.length > 0 && !ticketRiskConfirmed) {
      setPendingTicketRisks(ticketRisks);
      return;
    }

    setFormError('');
    await onSave(buildPayload());
  };

  const handleConfirmTicketRisks = async () => {
    setTicketRiskConfirmed(true);
    setPendingTicketRisks(null);
    setFormError('');
    await onSave(buildPayload());
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submit();
  };

  // À la création, « Entrée » dans un champ avance d’une étape au lieu de tout valider d’un coup.
  const handleFormKeyDown = (e: React.KeyboardEvent<HTMLFormElement>) => {
    if (e.defaultPrevented || e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
    const target = e.target as HTMLElement;
    if (target.tagName !== 'INPUT') return;
    const type = (target as HTMLInputElement).type;
    if (type === 'checkbox' || type === 'radio' || type === 'file') return;
    if (editingId || !nextEventConfigTab(tab)) return;
    e.preventDefault();
    handleNext();
  };

  const handleSkip = async () => {
    await submit();
  };

  const handlePrev = () => {
    const prev = previousEventConfigTab(tab);
    if (prev) {
      setFormError('');
      setTab(prev);
    }
  };

  const handleNext = () => {
    if (tab === 'essentials' && (!title.trim() || !date)) {
      setFormError('Indiquez au moins un titre et une date pour continuer.');
      return;
    }
    if (tab === 'place' && (!location.trim() || !commune.trim() || !neighborhood.trim())) {
      setFormError('Indiquez le lieu, la commune et le quartier.');
      return;
    }
    const next = nextEventConfigTab(tab);
    if (next) {
      setFormError('');
      setTab(next);
    }
  };

  const tabStatus = useMemo(() => {
    const essentialsDone = Boolean(title.trim() && date);
    const placeDone = Boolean(location.trim() && commune.trim() && neighborhood.trim());
    const accessDone =
      !complete ||
      !isPublic ||
      !ticketing ||
      (ticketPricingMode === 'global'
        ? Boolean(ticketPrice && Number(ticketPrice) > 0)
        : pricingZones.some((zone) => zone.name.trim() && zone.priceFc > 0));
    const allRequiredDone = essentialsDone && placeDone && accessDone;

    return {
      essentialsDone,
      placeDone,
      accessDone,
      allRequiredDone,
    };
  }, [title, date, location, commune, neighborhood, complete, isPublic, ticketing, ticketPricingMode, ticketPrice, pricingZones]);

  const missingRequired = useMemo(() => {
    const missing: string[] = [];
    if (!title.trim()) missing.push('titre');
    if (!date) missing.push('date');
    if (!(location.trim() && commune.trim() && neighborhood.trim())) missing.push('lieu');
    if (!tabStatus.accessDone) missing.push('prix du billet');
    return missing;
  }, [title, date, location, commune, neighborhood, tabStatus.accessDone]);

  const formattedDatePreview = useMemo(() => {
    if (!date) return null;
    const d = new Date(date);
    if (Number.isNaN(d.getTime())) return null;
    // Seul le jour de la semaine est nouveau : la date et l’heure sont déjà dans le champ.
    return d.toLocaleDateString('fr-FR', { weekday: 'long' });
  }, [date]);

  const durationPreview = useMemo(() => {
    if (!date || !endsAt) return null;
    const start = new Date(date);
    const end = new Date(endsAt);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
    const diffMs = end.getTime() - start.getTime();
    if (diffMs <= 0) return { error: true, text: 'L’heure de fin doit être postérieure au début' };
    const diffHours = Math.round((diffMs / (1000 * 60 * 60)) * 10) / 10;
    // Seule la durée est nouvelle : l’heure de fin est déjà dans son champ.
    return {
      error: false,
      text: `${diffHours.toLocaleString('fr-FR')} h`,
    };
  }, [date, endsAt]);

  const activeTheme = useMemo(
    () => INVITATION_COLOR_THEMES.find((t) => t.id === themeId),
    [themeId],
  );

  // Empreinte des champs saisis à la main, pour prévenir avant de fermer sans enregistrer.
  const draftSnapshot = JSON.stringify([
    title, partnerFirst, partnerSecond, description, date, endsAt, location, city, commune, neighborhood,
    eventKind, clientName, estimatedGuests, isPublic, ticketing, ticketPrice, ticketsTotal, photos,
    roomId, externalVenue, initialVenueSlug, contactName, contactNational, donationsEnabled, donationCause, donationLabel, donationTargetFc,
    payoutNational, payoutHolderName, notificationSettings,
  ]);

  // Relevé au rendu qui suit la réinitialisation, une fois les valeurs chargées.
  const [baselineFor, setBaselineFor] = useState(0);
  if (open && baselineFor !== baselineToken) {
    setBaselineFor(baselineToken);
    setBaseline(draftSnapshot);
  }

  const isDirty = open && baseline !== null && baseline !== draftSnapshot;

  const requestClose = () => {
    if (saving) return;
    if (isDirty) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  };

  // Un seul bouton plein : « Créer » dès qu’il est utilisable (ou à la dernière étape), sinon « Suivant ».
  const createIsPrimary =
    Boolean(editingId) || !nextEventConfigTab(tab) || (tabStatus.allRequiredDone && !createDisabled);

  /** Jour J : programme, rappels, notifications, modèle de réponses et contact sur place (publics comme privés). */
  const dayOfFields = (
    <>
      {complete && (
        <div className="space-y-2 p-3.5 rounded-[20px] bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_-14px_rgba(16,24,40,0.18)]">
          <p className="text-xs font-semibold text-foreground">Programme</p>
          {eventProgram.slots.map((slot) => (
            <div key={slot.id} className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end p-2 rounded-xl border border-border bg-surface-muted/40">
              <Input
                label="Titre"
                value={slot.label}
                onChange={(e) => setEventProgram((p) => ({
                  ...p,
                  slots: p.slots.map((s) => (s.id === slot.id ? { ...s, label: e.target.value } : s)),
                }))}
              />
              <Input
                label="Début (HH:mm)"
                value={slot.startsAt}
                onChange={(e) => setEventProgram((p) => ({
                  ...p,
                  slots: p.slots.map((s) => (s.id === slot.id ? { ...s, startsAt: e.target.value } : s)),
                }))}
                placeholder="18:00"
              />
              <label className="text-xs space-y-1 block">
                <span className="text-muted">Ambiance</span>
                <select
                  className="w-full rounded-lg border border-border bg-surface px-2 py-1.5 text-sm"
                  value={slot.lighting ?? 'dusk'}
                  onChange={(e) => setEventProgram((p) => ({
                    ...p,
                    slots: p.slots.map((s) => (s.id === slot.id
                      ? { ...s, lighting: e.target.value as Exclude<LightingPreset, 'auto'> }
                      : s)),
                  }))}
                >
                  {(['day', 'dusk', 'night'] as const).map((k) => (
                    <option key={k} value={k}>{lightingPresetLabels[k]}</option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="text-xs text-rose-600 font-semibold py-2"
                onClick={() => setEventProgram((p) => ({
                  ...p,
                  slots: p.slots.filter((s) => s.id !== slot.id),
                }))}
              >
                Retirer
              </button>
            </div>
          ))}
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => setEventProgram((p) => ({
              ...p,
              slots: [...p.slots, createProgramSlot({
                label: `Créneau ${p.slots.length + 1}`,
                startsAt: p.slots.length === 0 ? '14:00' : '19:00',
                lighting: p.slots.length === 0 ? 'day' : 'night',
              })],
            }))}
          >
            Ajouter un créneau
          </Button>
        </div>
      )}

      <label className="block space-y-1.5">
        <span className="block text-xs font-semibold text-muted">Rappels de réponse</span>
        <select
          value={reminderFrequency}
          onChange={(e) => setReminderFrequency(e.target.value)}
          className={SELECT_CLASS}
        >
          <option value="NONE">Pas de rappel automatique</option>
          <option value="DAILY">Chaque jour</option>
          <option value="EVERY_3_DAYS">Tous les 3 jours</option>
          <option value="EVERY_5_DAYS">Tous les 5 jours</option>
          <option value="WEEKLY">Chaque semaine</option>
        </select>
      </label>

      <EventNotificationSettingsFields
        value={notificationSettings}
        onChange={setNotificationSettings}
        ticketingEnabled={isPublic && ticketing}
        donationsEnabled={donationsEnabled}
      />

      <div className="block space-y-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-muted">
          <LayoutTemplate className="w-3.5 h-3.5" />
          Modèle de réponses d’invitation
        </span>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setFormTemplateId('')}
            className={cn(
              'rounded-xl border p-3 text-left min-h-[7rem] flex flex-col justify-between transition',
              !formTemplateId
                ? 'border-primary bg-primary/10 ring-1 ring-primary/30'
                : 'border-border hover:border-primary/40',
            )}
          >
            <span className="text-xs font-bold text-foreground">Plus tard</span>
            <span className="text-xs text-muted">Je configurerai le formulaire ensuite.</span>
          </button>
          {templates.map((item) => {
            const selected = formTemplateId === item.id;
            const preview = templateContentToLandingPreview({
              id: item.id,
              name: item.name,
              content: item.content,
            });
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setFormTemplateId(item.id)}
                className={cn(
                  'rounded-xl border overflow-hidden text-left transition relative',
                  selected
                    ? 'border-primary ring-2 ring-primary/30'
                    : 'border-border hover:border-primary/40',
                )}
              >
                <div className="pointer-events-none max-h-[140px] overflow-hidden">
                  <LandingInvitationPreview template={preview} compact className="!rounded-none !border-0 !shadow-none !min-h-[120px] !max-h-[140px]" />
                </div>
                <div className="px-2 py-1.5 border-t border-border bg-surface flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold text-foreground truncate">{item.name}</span>
                  {selected ? <Check className="w-3.5 h-3.5 text-primary shrink-0" /> : null}
                </div>
              </button>
            );
          })}
        </div>
        {templates.length === 0 ? (
          <p className="text-xs text-muted">
            Aucun modèle pour l’instant. Créez-en un dans{' '}
            <Link href="/dashboard/templates" className="font-semibold text-primary hover:underline">
              Modèles
            </Link>
            .
          </p>
        ) : null}
      </div>

      {complete && (
        <div className="space-y-3 pt-1 border-t border-border">
          <h4 className="text-xs font-semibold text-muted pt-2">Contact jour J</h4>
          <Input
            label="Nom"
            value={contactName}
            onChange={(e) => setContactName(e.target.value)}
            placeholder="ex. Chef protocole"
          />
          <PhoneInput
            label="Téléphone"
            countryCode={contactCc}
            national={contactNational}
            onCountryCodeChange={setContactCc}
            onNationalChange={setContactNational}
          />
        </div>
      )}
    </>
  );
  /** Réglage des dons : proposé aux événements publics comme privés (les invités donnent depuis leur invitation). */
  const donationsCard = (
      <div className="rounded-2xl border border-border bg-surface p-3.5 sm:p-4 space-y-3.5 shadow-2xs">
        <div className="flex items-start justify-between gap-3">
          <label className={cn('flex items-start gap-3', donationsAllowedByAdmin ? 'cursor-pointer' : 'opacity-70 cursor-not-allowed')}>
            <input
              type="checkbox"
              checked={donationsEnabled}
              disabled={!donationsAllowedByAdmin}
              onChange={(e) => {
                if (e.target.checked) {
                  requestEnableCollection('donations');
                  return;
                }
                setDonationsEnabled(false);
              }}
              className="w-4 h-4 rounded border-border text-primary focus:ring-primary/30 mt-0.5"
            />
            <div>
              <span className="inline-flex items-center gap-1.5 font-bold text-foreground text-sm">
                <Heart className="w-4 h-4 text-rose-500 fill-rose-500/20" />
                Collecte de dons à montant libre
              </span>
              <p className="text-xs text-muted mt-0.5">
                FC ou USD, Mobile Money et carte ·{' '}
                {commissionRates
                  ? `commission de ${commissionRates.donationPercent.toLocaleString('fr-FR')} % sur cet événement`
                  : `commission de ${COLLECTION_COMMISSION_MIN_PERCENT} à ${COLLECTION_COMMISSION_MAX_PERCENT} %`}
              </p>
            </div>
          </label>
          <span
            className={cn(
              'text-xs font-bold px-2 py-0.5 rounded-full shrink-0',
              donationsAllowedByAdmin
                ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10'
                : 'text-amber-700 dark:text-amber-300 bg-amber-500/15',
            )}
          >
            {donationsAllowedByAdmin ? 'Autorisé' : 'Restreint'}
          </span>
        </div>

        {!donationsAllowedByAdmin && (
          <div className="rounded-xl border border-border bg-surface p-3 text-xs text-foreground space-y-1 shadow-2xs">
            <p className="font-semibold flex items-center gap-1.5 text-foreground">
              <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden />
              Dons désactivés pour votre organisation : contactez le support.
            </p>
          </div>
        )}

        {donationsAllowedByAdmin && donationsEnabled && (
          <div className="space-y-3.5 pt-2 border-t border-border">
            <div className="space-y-1.5">
              <Input
                label="Nom affiché aux invités (optionnel)"
                value={donationLabel}
                onChange={(e) => setDonationLabel(e.target.value.slice(0, DONATION_LABEL_MAX_LENGTH))}
                maxLength={DONATION_LABEL_MAX_LENGTH}
                placeholder="Don"
                hint={`Remplace le mot « Don » sur l’invitation, la fiche publique et le reçu (${donationLabel.trim().length}/${DONATION_LABEL_MAX_LENGTH}). Laissez vide pour garder « Don ».`}
              />
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Exemples de noms">
                {DONATION_LABEL_SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => setDonationLabel(suggestion)}
                    aria-pressed={donationLabel.trim() === suggestion}
                    className={cn(
                      'px-2.5 py-1 rounded-full border text-xs font-medium transition-colors min-h-8',
                      donationLabel.trim() === suggestion
                        ? 'border-rose-500/50 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                        : 'border-border text-muted hover:text-foreground hover:border-foreground/30',
                    )}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
              {donationLabel.trim() && (
                <p className="text-xs text-muted">
                  Vos invités verront le bouton « {donationWording(donationLabel).action} ».
                </p>
              )}
            </div>
            <Input
              label="Cause / Motif de la collecte"
              value={donationCause}
              onChange={(e) => setDonationCause(e.target.value)}
              placeholder="ex. Soutien aux orphelinats de Kinshasa, levée de fonds pour bourses scolaires..."
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label={`Objectif cible en ${eventCurrencySymbol(eventCurrency)} (optionnel — affiche une jauge de collecte)`}
                type="number"
                min={0}
                step={eventCurrency === 'USD' ? 0.01 : 1}
                value={donationTargetFc}
                onChange={(e) => setDonationTargetFc(e.target.value)}
                placeholder={eventCurrency === 'USD' ? 'ex. 5000' : 'ex. 10000000'}
              />
              {eventCurrency !== 'USD' && (
              <Input
                label="Montant minimum d'un don (FC)"
                type="number"
                min={100}
                step={1}
                value={donationMinAmountFc}
                onChange={(e) => setDonationMinAmountFc(e.target.value)}
                placeholder="1000"
              />
              )}
            </div>

            {eventCurrency !== 'USD' && (
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted block">
                Suggestions rapides de montants (FC, séparés par virgules)
              </label>
              <Input
                value={donationSuggestedFc}
                onChange={(e) => setDonationSuggestedFc(e.target.value)}
                placeholder="2500, 5000, 10000, 25000, 50000, 100000"
              />
              <div className="flex flex-wrap gap-1 pt-0.5">
                {donationSuggestedFc
                  .split(/[,;\s]+/)
                  .map((s) => Number(s.trim()))
                  .filter((n) => Number.isFinite(n) && n > 0)
                  .map((amt) => (
                    <span key={amt} className="text-xs font-bold px-2 py-0.5 rounded-md bg-surface-muted text-foreground border border-border">
                      {amt.toLocaleString('fr-FR')} FC
                    </span>
                  ))}
              </div>
            </div>
            )}

            {eventCurrency !== 'CDF' && (
            <div className="rounded-xl border border-border bg-surface p-3 space-y-3">
              <div>
                <p className="text-xs font-semibold text-foreground">Dons en dollars (USD)</p>
                <p className="text-xs text-muted">
                  {eventCurrency === 'USD'
                    ? 'Cet événement est en dollars : les dons ne se font qu’en dollars.'
                    : 'Les donateurs choisissent de donner en francs ou en dollars. L’objectif reste en FC : les dons en dollars y sont comptés au taux du jour.'}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Montant minimum d'un don ($)"
                  type="text"
                  inputMode="decimal"
                  value={donationMinAmountUsd}
                  onChange={(e) => setDonationMinAmountUsd(e.target.value.replace(/[^\d.,]/g, ''))}
                  placeholder="1"
                />
                <Input
                  label="Suggestions rapides ($, séparés par virgules)"
                  value={donationSuggestedUsd}
                  onChange={(e) => setDonationSuggestedUsd(e.target.value)}
                  placeholder="5, 10, 20, 50, 100"
                />
              </div>
              <div className="flex flex-wrap gap-1">
                {parseUsdList(donationSuggestedUsd).map((amt) => (
                  <span key={amt} className="text-xs font-bold px-2 py-0.5 rounded-md bg-surface-muted text-foreground border border-border">
                    {formatUsdAmount(amt)}
                  </span>
                ))}
              </div>
            </div>
            )}

            <label className="flex items-start gap-2.5 text-xs text-foreground cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={donorAttendancePass}
                onChange={(e) => setDonorAttendancePass(e.target.checked)}
                className="rounded border-border mt-0.5 w-4 h-4 text-primary focus:ring-primary/30"
              />
              <div>
                <span className="font-semibold">Attribuer un pass invité « Donateur » avec badge QR</span>
                <span className="block text-xs text-muted">
                  Si activé, chaque donateur reçoit automatiquement un pass d’accès confirmé et son QR code pour assister à l’événement.
                </span>
              </div>
            </label>
          </div>
        )}
      </div>
  );

  return (
    <>
      <Modal
      open={open}
      onClose={requestClose}
      title={
        pickingKind
          ? 'Quel événement préparez-vous ?'
          : editingId
            ? `Modifier « ${initialEvent?.title || 'l’événement'} »`
            : 'Nouvel événement'
      }
      size="xl"
      footer={
        pickingKind ? (
          <div className="flex w-full justify-between gap-3">
            {/* Revenir au formulaire si un type est déjà choisi ; sinon, fermer la création. */}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              leftIcon={editingId || eventKind ? <ArrowLeft className="w-4 h-4" /> : undefined}
              onClick={editingId || eventKind ? () => setPickingKind(false) : requestClose}
            >
              {editingId || eventKind ? 'Retour' : 'Annuler'}
            </Button>
          </div>
        ) : (
        <div className="flex w-full flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Button type="button" variant="ghost" size="sm" onClick={requestClose}>
              Annuler
            </Button>
            {!tabStatus.allRequiredDone && missingRequired.length > 0 && (
              <span
                className={cn(
                  'min-w-0 text-xs',
                  formError ? 'font-medium text-amber-600 dark:text-amber-400' : 'text-muted',
                )}
              >
                À compléter : {missingRequired.join(', ')}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {tab !== 'essentials' && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                leftIcon={<ArrowLeft className="w-4 h-4" />}
                onClick={handlePrev}
              >
                Précédent
              </Button>
            )}

            {tab !== 'welcome' && (
              <Button
                type="button"
                variant={createIsPrimary ? 'secondary' : 'primary'}
                size="sm"
                rightIcon={<ArrowRight className="w-4 h-4" />}
                onClick={handleNext}
                className="font-semibold"
              >
                Suivant
              </Button>
            )}

            <Button
              type="submit"
              form="event-config-form"
              variant={createIsPrimary ? 'primary' : 'secondary'}
              size="sm"
              loading={saving}
              disabled={!editingId && (createDisabled || !tabStatus.allRequiredDone)}
              title={
                editingId
                  ? undefined
                  : createDisabledTitle && createDisabled
                    ? createDisabledTitle
                    : !tabStatus.allRequiredDone
                      ? `À compléter : ${missingRequired.join(', ')}`
                      : undefined
              }
              className="font-semibold"
            >
              {editingId ? 'Enregistrer les modifications' : 'Créer l’événement'}
            </Button>
          </div>
        </div>
        )
      }
    >
      {pickingKind ? (
        <EventKindPicker
          kinds={kinds}
          selected={eventKind}
          onPick={(kind) => {
            applyKind(kind);
            setPickingKind(false);
            setTab('essentials');
          }}
        />
      ) : (
      <form id="event-config-form" onSubmit={handleFormSubmit} onKeyDown={handleFormKeyDown} className="space-y-4">
        {/* Étapes et mode */}
        <div className="flex flex-col-reverse gap-3 border-b border-border sm:flex-row sm:items-end sm:justify-between">
          <div className="flex min-w-0 items-center" role="tablist" aria-label="Étapes de configuration">
            {EVENT_CONFIG_TABS.map((item) => {
              const details = EVENT_CONFIG_TAB_DETAILS[item.id];
              const isCurrent = tab === item.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={isCurrent}
                  title={details.subtitle}
                  onClick={() => {
                    setFormError('');
                    setTab(item.id);
                  }}
                  className={cn(
                    'relative inline-flex min-h-11 shrink-0 items-center whitespace-nowrap px-3 text-sm transition-colors touch-manipulation sm:px-4',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40',
                    isCurrent
                      ? 'font-semibold text-foreground after:absolute after:inset-x-3 after:-bottom-px after:h-0.5 after:rounded-full after:bg-primary sm:after:inset-x-4'
                      : 'font-medium text-muted hover:text-foreground',
                  )}
                >
                  {details.label}
                </button>
              );
            })}
          </div>

          {/* Express / Avancé : inutile sur Essentiel (toujours en Avancé), utile sur les onglets chargés. */}
          {tab !== 'essentials' && (
            <div
              role="group"
              aria-label="Mode du formulaire"
              className={cn('inline-flex shrink-0 self-end sm:mb-2', SEGMENTED_TRACK)}
            >
              <button
                type="button"
                aria-pressed={!complete}
                onClick={() => setMode('simple')}
                className={segmentedItem(!complete, 'min-h-9 px-3 text-xs sm:min-h-8')}
                title="Titre, date et lieu"
              >
                Express
              </button>
              <button
                type="button"
                aria-pressed={complete}
                onClick={() => setMode('complete')}
                className={segmentedItem(complete, 'min-h-9 px-3 text-xs sm:min-h-8')}
                title="Billetterie, zones tarifaires, staff et programme"
              >
                Avancé
              </button>
            </div>
          )}
        </div>

        {(formError || saveError) && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-500/20 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-400 font-medium"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
            <span>{formError || saveError}</span>
          </div>
        )}

        {tab === 'essentials' && (
          <section className="em-header-wash -mx-1 space-y-3 rounded-[26px] p-3 sm:mx-0 sm:space-y-4 sm:p-4">
            <KindBanner kind={eventKind} title={title} onChange={() => setPickingKind(true)} />

            <FieldCard className="space-y-4">
            {eventKind === 'WEDDING' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Prénom conjoint(e) 1"
                  value={partnerFirst}
                  onChange={(e) => applyPartner(e.target.value, partnerSecond)}
                  placeholder="Claire"
                />
                <Input
                  label="Prénom conjoint(e) 2"
                  value={partnerSecond}
                  onChange={(e) => applyPartner(partnerFirst, e.target.value)}
                  placeholder="Alexandre"
                />
              </div>
            )}

            <Input
              label="Titre de l’événement"
              value={title}
              onChange={(e) => {
                setTitleManual(true);
                setTitle(e.target.value);
              }}
              placeholder={eventKind === 'WEDDING' ? 'Mariage de Claire & Alexandre' : 'ex. Anniversaire de Léa'}
              required
            />
            </FieldCard>

            <FieldCard className="space-y-2">
              <div className={cn('grid grid-cols-1 gap-x-3 gap-y-5', complete ? 'sm:grid-cols-2' : '')}>
                <div className="space-y-2">
                  <Input
                    label="Date & heure de début"
                    type="datetime-local"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    required
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button type="button" onClick={() => setDatePreset('this_saturday')} className={QUICK_CHIP_CLASS}>
                      Ce samedi (18h)
                    </button>
                    <button type="button" onClick={() => setDatePreset('next_saturday')} className={QUICK_CHIP_CLASS}>
                      Samedi prochain
                    </button>
                    <button type="button" onClick={() => setDatePreset('in_month')} className={QUICK_CHIP_CLASS}>
                      Dans 1 mois
                    </button>
                  </div>
                </div>

                {complete && (
                  <div className="space-y-2">
                    <Input
                      label="Heure de fin (optionnel)"
                      type="datetime-local"
                      value={endsAt}
                      onChange={(e) => setEndsAt(e.target.value)}
                    />
                    {date && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs text-muted">Durée :</span>
                        <button type="button" onClick={() => setEndsAtPreset(2)} className={QUICK_CHIP_CLASS}>
                          +2h
                        </button>
                        <button type="button" onClick={() => setEndsAtPreset(4)} className={QUICK_CHIP_CLASS}>
                          +4h
                        </button>
                        <button type="button" onClick={() => setEndsAtPreset(6, true)} className={QUICK_CHIP_CLASS}>
                          Soirée (minuit)
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Aperçu lisible de la date & durée */}
              {(formattedDatePreview || durationPreview) && (
                <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                  {formattedDatePreview && (
                    <span className="inline-flex items-center gap-1.5 text-muted">
                      <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden />
                      <span className="inline-block first-letter:uppercase">{formattedDatePreview}</span>
                    </span>
                  )}
                  {durationPreview && (
                    <span
                      className={cn(
                        'inline-flex items-center gap-1.5',
                        durationPreview.error ? 'font-medium text-rose-600 dark:text-rose-400' : 'text-muted',
                      )}
                    >
                      {durationPreview.error ? (
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden />
                      ) : (
                        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden />
                      )}
                      <span>{durationPreview.text}</span>
                    </span>
                  )}
                </p>
              )}
            </FieldCard>

            {!complete && (
              <FieldCard className="space-y-3">
                <Input
                  label="Lieu"
                  className={PLACE_FIELD_CLASS}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="ex. Hôtel Fleuve Congo"
                />
                <CityLocationFields
                  inline
                  city={city}
                  commune={commune}
                  neighborhood={neighborhood}
                  onChange={applyPlace}
                  hint=""
                />
              </FieldCard>
            )}

            {complete && (
              <>
                <FieldCard className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label="Client / dossier"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    placeholder="ex. Famille Mbemba"
                  />
                  <Input
                    label="Effectif estimé"
                    type="number"
                    min={1}
                    value={estimatedGuests}
                    onChange={(e) => setEstimatedGuests(e.target.value)}
                    placeholder="ex. 180"
                  />
                </FieldCard>

                <FieldCard>
                <label className="block space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="block text-xs font-semibold text-muted">Description de l’événement</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (!title) return;
                        const hints = [
                          "Préparez-vous à vivre un moment inoubliable avec nous.",
                          "Nous sommes ravis de vous convier à cet événement exceptionnel.",
                          "Rejoignez-nous pour célébrer ensemble dans la joie et la bonne humeur.",
                          "Une journée festive et chaleureuse pleine de surprises vous attend."
                        ];
                        setDescription(`Bienvenue à "${title}". ${hints[Math.floor(Math.random() * hints.length)]}`);
                      }}
                      disabled={!title.trim()}
                      className="inline-flex min-h-8 items-center gap-1 text-xs font-semibold text-primary hover:text-primary-hover disabled:opacity-40 transition-colors touch-manipulation"
                      title="Suggérer un texte d'accueil chaleureux basé sur le titre"
                    >
                      <Sparkles className="w-3 h-3" /> Suggérer un texte
                    </button>
                  </div>
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Optionnel — ambiance, précisions générales…"
                    rows={3}
                    className={TEXTAREA_CLASS}
                  />
                </label>
                </FieldCard>

                <FieldCard className="space-y-2">
                  <span id="event-config-visibility-label" className="block text-xs font-semibold text-muted">
                    Visibilité
                  </span>
                  <div
                    role="group"
                    aria-labelledby="event-config-visibility-label"
                    className={cn('grid grid-cols-2', SEGMENTED_TRACK)}
                  >
                    <button
                      type="button"
                      aria-pressed={!isPublic}
                      onClick={() => {
                        setIsPublic(false);
                        setTicketing(false);
                      }}
                      title="Sur invitation nominative"
                      className={segmentedItem(!isPublic, 'inline-flex items-center justify-center gap-2')}
                    >
                      <GlobeLock className="h-4 w-4 shrink-0" aria-hidden />
                      Privé
                    </button>
                    <button
                      type="button"
                      aria-pressed={isPublic}
                      disabled={!canPublishEvents}
                      onClick={() => {
                        if (!canPublishEvents) return;
                        if (onlinePaymentsEnabled) {
                          requestEnableCollection('public-ticketing');
                          return;
                        }
                        setIsPublic(true);
                      }}
                      title="Fiche marketplace et billetterie"
                      className={segmentedItem(
                        isPublic,
                        'inline-flex items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:text-muted',
                      )}
                    >
                      <Globe className="h-4 w-4 shrink-0" aria-hidden />
                      Public
                    </button>
                  </div>
                  {!canPublishEvents && (
                    <p className="text-xs text-muted">Public : forfaits organisation uniquement.</p>
                  )}
                </FieldCard>
              </>
            )}
          </section>
        )}

        {tab === 'place' && (
          <section className="em-header-wash -mx-1 space-y-3 rounded-[26px] p-3 sm:mx-0 sm:space-y-4 sm:p-4">
            {/* Sous-onglet 1 : Salle & Modèle 3D (ou en mode express si sélectionné) */}
            {(
              <FieldCard className="space-y-4">
                <div className="space-y-2.5">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-muted">
                    <Building2 className="w-3.5 h-3.5" />
                    Où se passe l’événement ?
                  </span>
                  <RoomPicker
                    rooms={rooms}
                    value={externalVenue ? EXTERNAL_VENUE_VALUE : roomId}
                    loading={loadingRooms}
                    onChange={(id) => {
                      applyRoom(id);
                      const picked = rooms.find((room) => room.id === id);
                      if (picked?.layoutBlueprint && typeof picked.layoutBlueprint === 'object') setRoomViewerOpen(true);
                    }}
                  />
                  {showRoomLayoutChoice ? (
                    <div className="space-y-2 pt-1">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-muted">
                        <LayoutGrid className="w-3.5 h-3.5" />
                        Quel agencement importer dans le plan ?
                      </span>
                      <RoomLayoutChoiceList
                        options={roomLayouts.options}
                        value={chosenLayoutOption?.id ?? roomLayoutId}
                        onChange={setRoomLayoutId}
                        blueprints={{
                          main: selectedRoomMainBlueprint,
                          ...(roomLayoutBlueprint ? { [roomLayoutBlueprint.id]: roomLayoutBlueprint.blueprint } : {}),
                        }}
                        loading={roomLayouts.loading}
                      />
                      <p className="text-[11px] text-muted">
                        Les tables, rangées et le décor de cet agencement seront repris dans le plan de l’événement. Vous pourrez en importer un autre plus tard.
                      </p>
                    </div>
                  ) : null}
                  <div className="pt-2">
                    <ExternalVenuePicker value={externalVenue} onChange={applyExternalVenue} />
                  </div>
                  {rooms.length === 0 && !loadingRooms ? (
                    <p className="text-xs text-muted">
                      Créez des salles dans{' '}
                      <Link href="/dashboard/rooms" className="font-semibold text-primary hover:underline">
                        Salles
                      </Link>
                      .
                    </p>
                  ) : null}
                </div>
              </FieldCard>
            )}

            {/* Sous-onglet 2 : Adresse & Coordonnées GPS */}
            {(
              <FieldCard className="space-y-4">
                <Input
                  label="Lieu / salle"
                  className={PLACE_FIELD_CLASS}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="ex. Hôtel Fleuve Congo"
                  required
                />
                <CityLocationFields
                  inline
                  city={city}
                  commune={commune}
                  neighborhood={neighborhood}
                  onChange={applyPlace}
                  hint=""
                />

                <div className="space-y-3 pt-1 border-t border-border">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-semibold text-muted">Localisation GPS</h4>
                      <p className="text-xs text-muted mt-0.5">
                        {latitude && longitude ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Coordonnées actives ({latitude}, {longitude})
                          </span>
                        ) : null}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {latitude && longitude && (
                        <button
                          type="button"
                          onClick={() => {
                            setLatitude('');
                            setLongitude('');
                          }}
                          className="text-xs text-rose-600 font-semibold hover:underline"
                        >
                          Effacer GPS
                        </button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => void searchLocationOnMap()}
                        disabled={searchingLocation}
                        className="!rounded-xl"
                        leftIcon={searchingLocation ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                      >
                        Rechercher sur la carte
                      </Button>
                    </div>
                  </div>
                  {searchError && <p className="text-xs text-rose-600 font-medium">{searchError}</p>}
                  <div
                    id="event-config-map-picker"
                    className="w-full h-48 bg-surface-muted rounded-[var(--radius-card)] border border-border overflow-hidden relative"
                  >
                    <div className="absolute inset-0 flex items-center justify-center text-muted text-xs">
                      Chargement de la carte…
                    </div>
                  </div>
                </div>

              </FieldCard>
            )}
          </section>
        )}

        {tab === 'access' && (
          <section className="em-header-wash -mx-1 space-y-3 rounded-[26px] p-3 sm:mx-0 sm:space-y-4 sm:p-4">
            {complete && isPublic && (
              <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-surface-muted border border-border rounded-2xl mb-2">
                <button
                  type="button"
                  onClick={() => setAccessSubTab('ticketing')}
                  className={cn(
                    'flex-1 min-w-[120px] py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5',
                    accessSubTab === 'ticketing'
                      ? 'bg-surface text-foreground shadow-2xs border border-border/80'
                      : 'text-muted hover:text-foreground'
                  )}
                >
                  <Ticket className="w-3.5 h-3.5 text-primary" />
                  <span>Billetterie &amp; Tarifs</span>
                  {ticketing && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />}
                </button>

                <button
                  type="button"
                  onClick={() => setAccessSubTab('seating')}
                  className={cn(
                    'flex-1 min-w-[120px] py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5',
                    accessSubTab === 'seating'
                      ? 'bg-surface text-foreground shadow-2xs border border-border/80'
                      : 'text-muted hover:text-foreground'
                  )}
                >
                  <Box className="w-3.5 h-3.5 text-primary" />
                  <span>Places &amp; Voisins</span>
                  {seatSelection && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />}
                </button>

                <button
                  type="button"
                  onClick={() => setAccessSubTab('donations')}
                  className={cn(
                    'flex-1 min-w-[120px] py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5',
                    accessSubTab === 'donations'
                      ? 'bg-surface text-foreground shadow-2xs border border-border/80'
                      : 'text-muted hover:text-foreground'
                  )}
                >
                  <Heart className="w-3.5 h-3.5 text-rose-500" />
                  <span>Dons libres</span>
                  {donationsEnabled && <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />}
                </button>
              </div>
            )}

            {collectsMoney && (
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-3.5 sm:p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <Wallet className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-foreground">Numéro de reversement (obligatoire)</p>
                    <p className="text-xs text-muted leading-relaxed">
                      Montant net reversé chaque nuit sur ce numéro (billets et dons, après commission).
                    </p>
                  </div>
                </div>
                <PhoneInput
                  label="Numéro Mobile Money"
                  countryCode={payoutCc}
                  national={payoutNational}
                  onCountryCodeChange={setPayoutCc}
                  onNationalChange={setPayoutNational}
                />
                <Input
                  label="Titulaire du compte (facultatif)"
                  value={payoutHolderName}
                  onChange={(e) => setPayoutHolderName(e.target.value)}
                  placeholder="ex. Association Les Amis"
                />
              </div>
            )}

            {collectsMoney && (
              <div className="rounded-2xl border border-border bg-surface p-3.5 sm:p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <Wallet className="w-4 h-4 text-primary mt-0.5 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-foreground" id="event-currency-label">
                      Devise de l’événement
                    </p>
                    <p className="text-xs text-muted leading-relaxed">
                      Choisissez une devise obligatoire : billets, tarifs, dons et paiements (Mobile Money comme carte) se feront
                      uniquement dans celle-ci.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2" role="radiogroup" aria-labelledby="event-currency-label">
                  {EVENT_CURRENCY_OPTIONS.map((opt) => {
                    const selected = eventCurrency === opt.id;
                    return (
                      <button
                        key={opt.id ?? 'free'}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={currencyLocked && !selected}
                        onClick={() => changeEventCurrency(opt.id)}
                        className={cn(
                          'min-h-11 p-2.5 rounded-xl border text-left transition flex flex-col gap-0.5',
                          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                          'disabled:opacity-50 disabled:cursor-not-allowed',
                          selected
                            ? 'border-primary bg-primary/5 ring-2 ring-primary/30'
                            : 'border-border bg-surface hover:bg-surface-muted',
                        )}
                      >
                        <span className="flex items-center justify-between gap-2 text-xs font-bold text-foreground">
                          {opt.label}
                          {selected && <Check className="w-3.5 h-3.5 text-primary shrink-0" />}
                        </span>
                        <span className="text-xs text-muted">{opt.hint}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-muted">
                  {currencyLocked
                    ? 'Des billets ont déjà été vendus : la devise ne peut plus changer.'
                    : eventCurrency === 'USD'
                      ? `Taux retenu pour cet événement : 1 $ = ${currencyRate.toLocaleString('fr-FR')} FC (figé à l’enregistrement). La devise ne pourra plus changer après le premier paiement.`
                      : 'La devise ne pourra plus changer après le premier paiement.'}
                </p>
              </div>
            )}

            {complete && isPublic ? (
              <>
                {/* SOUS-ONGLET 1 : Billetterie & Tarifs */}
                {accessSubTab === 'ticketing' && (
                  <div className="space-y-4">
                    <div className="rounded-[20px] bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_-14px_rgba(16,24,40,0.18)] p-3.5 sm:p-4 space-y-3.5">
                      <label className={`flex items-start gap-3 text-sm cursor-pointer ${!onlinePaymentsEnabled ? 'opacity-60 cursor-not-allowed' : ''}`}>
                        <input
                          type="checkbox"
                          checked={ticketing}
                          disabled={!onlinePaymentsEnabled}
                          onChange={(e) => {
                            if (e.target.checked) {
                              requestEnableCollection('ticketing');
                              return;
                            }
                            setTicketing(false);
                          }}
                          className="w-4 h-4 rounded border-border text-primary focus:ring-primary/30 mt-0.5"
                        />
                        <div>
                          <span className="inline-flex items-center gap-1.5 font-bold text-foreground">
                            <Ticket className="w-4 h-4 text-primary" />
                            Billetterie en ligne payante
                          </span>
                          <p className="text-xs text-muted mt-0.5">
                            Mobile Money et carte ·{' '}
                            {commissionRates
                              ? `commission de ${commissionRates.ticketPercent.toLocaleString('fr-FR')} % sur cet événement`
                              : `commission de ${COLLECTION_COMMISSION_MIN_PERCENT} à ${COLLECTION_COMMISSION_MAX_PERCENT} %`}
                          </p>
                        </div>
                      </label>

                      {!onlinePaymentsEnabled && (
                        <p className="text-xs text-muted bg-surface-muted border border-border rounded-lg px-3 py-2">
                          Paiements en ligne désactivés : inscription gratuite uniquement.
                        </p>
                      )}

                      {ticketing && (
                        <div className="rounded-2xl border border-primary/20 bg-primary/5 p-3.5 space-y-2">
                          <div className="flex items-center gap-2 font-bold text-xs text-primary">
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span>Validation automatique de présence &amp; Billets partagés</span>
                          </div>
                          <ul className="text-xs text-muted space-y-1 pl-4 list-disc leading-relaxed">
                            <li><strong>Présence validée automatiquement :</strong> Dès qu’un participant paie son billet, son statut passe directement à Présent (réponse validée).</li>
                            <li><strong>Billets partagés personnalisables :</strong> Les bénéficiaires d’un lot de billets peuvent chacun personnaliser leur nom, prénom et téléphone sur leur pass d’accès.</li>
                          </ul>
                        </div>
                      )}

                      {ticketing && (
                        <div className="space-y-3.5 pt-2 border-t border-border">
                          <div>
                            <p className="text-xs font-bold text-foreground mb-1.5">Mode tarifaire</p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <button
                                type="button"
                                onClick={() => setTicketPricingMode('global')}
                                className={cn(
                                  'p-3 rounded-xl border text-left transition relative flex flex-col gap-1 min-h-11',
                                  ticketPricingMode === 'global'
                                    ? 'border-primary bg-primary/5 ring-2 ring-primary/30'
                                    : 'border-border bg-surface hover:bg-surface-muted'
                                )}
                              >
                                <div className="flex items-center justify-between">
                                  <span className="font-bold text-xs text-foreground">Tarif Unique</span>
                                  {ticketPricingMode === 'global' && <Check className="w-3.5 h-3.5 text-primary" />}
                                </div>
                                <span className="text-xs text-muted">Même prix pour tous</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setTicketPricingMode('by_zone');
                                  setTicketPrice('');
                                  if (pricingZones.length === 0) {
                                    setPricingZones([createEmptyPricingZone(0), createEmptyPricingZone(1)]);
                                  }
                                }}
                                className={cn(
                                  'p-3 rounded-xl border text-left transition relative flex flex-col gap-1 min-h-11',
                                  ticketPricingMode === 'by_zone'
                                    ? 'border-primary bg-primary/5 ring-2 ring-primary/30'
                                    : 'border-border bg-surface hover:bg-surface-muted'
                                )}
                              >
                                <div className="flex items-center justify-between">
                                  <span className="font-bold text-xs text-foreground flex items-center gap-1.5">
                                    <Box className="w-3.5 h-3.5 text-primary" />
                                    Zones Tarifaires 3D
                                  </span>
                                  {ticketPricingMode === 'by_zone' && <Check className="w-3.5 h-3.5 text-primary" />}
                                </div>
                                <span className="text-xs text-muted">VIP, Carré d’Or, Standard…</span>
                              </button>
                            </div>
                          </div>

                          {ticketPricingMode === 'global' ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                              <Input
                                label={`Prix du billet (${eventCurrencySymbol(eventCurrency)})`}
                                type="number"
                                min={0}
                                step={eventCurrency === 'USD' ? 0.01 : 1}
                                value={ticketPrice}
                                onChange={(e) => setTicketPrice(e.target.value)}
                                placeholder={eventCurrency === 'USD' ? 'ex. 10' : 'ex. 25000'}
                                required
                              />
                              <Input
                                label="Nombre de places (optionnel)"
                                type="number"
                                min={1}
                                value={ticketsTotal}
                                onChange={(e) => setTicketsTotal(e.target.value)}
                                placeholder="Illimité"
                              />
                            </div>
                          ) : (
                            <div className="space-y-3 pt-1">
                              <PublicEventZoneStudio3D
                                blueprint={selectedRoomBlueprint}
                                pricingZones={pricingZones}
                                onUpdatePricingZones={setPricingZones}
                                tables={availableTables}
                                tableZoneAssignments={tableZoneAssignments}
                                onAssignTableZone={(tableId, zoneId) =>
                                  setTableZoneAssignments((prev) => ({ ...prev, [tableId]: zoneId }))
                                }
                                onBulkAssignTables={(assignments, updatedZones) => {
                                  setTableZoneAssignments((prev) => ({ ...prev, ...assignments }));
                                  if (updatedZones) setPricingZones(updatedZones);
                                }}
                                roomName={selectedRoom?.name}
                                lightingPreset={roomPreviewLighting}
                                onOpenRoomPicker={() => setTab('place')}
                                currency={eventCurrency}
                                usdRate={currencyRate}
                              />

                              <Input
                                label="Nombre de places total (optionnel)"
                                type="number"
                                min={1}
                                value={ticketsTotal}
                                onChange={(e) => setTicketsTotal(e.target.value)}
                                placeholder="Illimité"
                              />
                            </div>
                          )}
                        </div>
                      )}

                      {!ticketing && (
                        <Input
                          label="Capacité (optionnel)"
                          type="number"
                          min={1}
                          value={ticketsTotal}
                          onChange={(e) => setTicketsTotal(e.target.value)}
                          placeholder="Illimité"
                        />
                      )}
                      {ticketing && (
                        <Input
                          label="Limite de billets par personne"
                          type="number"
                          min={1}
                          value={ticketsPerBuyerLimit}
                          onChange={(e) => setTicketsPerBuyerLimit(e.target.value)}
                          placeholder="Illimité"
                        />
                      )}
                      {ticketing && editingId ? <BigEventPassCard eventId={editingId} /> : null}
                    </div>

                    <div className="pt-2 flex justify-end">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setAccessSubTab('seating')}
                        rightIcon={<ChevronRight className="w-4 h-4" />}
                      >
                        Suivant : Places &amp; Voisins
                      </Button>
                    </div>
                  </div>
                )}

                {/* SOUS-ONGLET 2 : Places & Voisins */}
                {accessSubTab === 'seating' && (
                  <div className="space-y-4">
                    <div className="rounded-[20px] bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_-14px_rgba(16,24,40,0.18)] p-3.5 space-y-2">
                      <label className="flex items-start gap-2.5 text-sm cursor-pointer">
                        <input
                          type="checkbox"
                          checked={seatSelection}
                          onChange={(e) => setSeatSelection(e.target.checked)}
                          className="rounded border-border mt-0.5 w-4 h-4 text-primary focus:ring-primary/30"
                        />
                        <div>
                          <span className="font-bold text-foreground">
                            Activer le choix de place sur le plan 2D / 3D à l’achat
                          </span>
                          <span className="block text-xs text-muted mt-0.5 leading-relaxed">
                            1 billet = 1 siège.
                          </span>
                        </div>
                      </label>
                    </div>

                    {/* Confidentialité & Partage entre participants */}
                    <div className="rounded-[20px] bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_-14px_rgba(16,24,40,0.18)] p-3.5 sm:p-4 space-y-3.5 shadow-2xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <ShieldCheck className="w-4 h-4 text-primary" />
                          <span className="font-bold text-xs text-foreground">
                            Ce que les convives voient de leurs voisins
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1" role="radiogroup" aria-label="Mode de visibilité des voisins">
                        <button
                          type="button"
                          role="radio"
                          aria-checked={neighborSharingMode === 'first_name'}
                          onClick={() => setNeighborSharingMode('first_name')}
                          className={cn(
                            'p-2.5 rounded-xl border text-left transition flex flex-col gap-1 min-h-11 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                            neighborSharingMode === 'first_name'
                              ? 'border-primary bg-primary/5 ring-2 ring-primary/30'
                              : 'border-border bg-surface hover:bg-surface-muted'
                          )}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-xs text-foreground">Prénoms seuls</span>
                            {neighborSharingMode === 'first_name' && <Check className="w-3.5 h-3.5 text-primary" />}
                          </div>
                          <span className="text-xs text-muted leading-snug">
                            « Sarah M. »
                          </span>
                        </button>

                        <button
                          type="button"
                          role="radio"
                          aria-checked={neighborSharingMode === 'hidden'}
                          onClick={() => setNeighborSharingMode('hidden')}
                          className={cn(
                            'p-2.5 rounded-xl border text-left transition flex flex-col gap-1 min-h-11 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                            neighborSharingMode === 'hidden'
                              ? 'border-primary bg-primary/5 ring-2 ring-primary/30'
                              : 'border-border bg-surface hover:bg-surface-muted'
                          )}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-xs text-foreground">Anonymat total</span>
                            {neighborSharingMode === 'hidden' && <Check className="w-3.5 h-3.5 text-primary" />}
                          </div>
                          <span className="text-xs text-muted leading-snug">
                            Sièges « Occupés »
                          </span>
                        </button>

                        <button
                          type="button"
                          role="radio"
                          aria-checked={neighborSharingMode === 'full'}
                          onClick={() => setNeighborSharingMode('full')}
                          className={cn(
                            'p-2.5 rounded-xl border text-left transition flex flex-col gap-1 min-h-11 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                            neighborSharingMode === 'full'
                              ? 'border-primary bg-primary/5 ring-2 ring-primary/30'
                              : 'border-border bg-surface hover:bg-surface-muted'
                          )}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-xs text-foreground">Partage complet</span>
                            {neighborSharingMode === 'full' && <Check className="w-3.5 h-3.5 text-primary" />}
                          </div>
                          <span className="text-xs text-muted leading-snug">
                            Prénom et nom
                          </span>
                        </button>
                      </div>

                      <div className="space-y-2 pt-2 border-t border-border">
                        <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={shareSameTable}
                            onChange={(e) => setShareSameTable(e.target.checked)}
                            className="rounded border-border mt-0.5 w-4 h-4 text-primary focus:ring-primary/30"
                          />
                          <div>
                            <span className="font-semibold text-foreground">
                              Voisins de table
                            </span>
                          </div>
                        </label>

                        <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={shareSameZone}
                            onChange={(e) => setShareSameZone(e.target.checked)}
                            className="rounded border-border mt-0.5 w-4 h-4 text-primary focus:ring-primary/30"
                          />
                          <div>
                            <span className="font-semibold text-foreground">
                              Voisins d’allée ou de zone
                            </span>
                          </div>
                        </label>
                      </div>
                    </div>

                    <div className="pt-2 flex items-center justify-between">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setAccessSubTab('ticketing')}
                        leftIcon={<ArrowLeft className="w-4 h-4" />}
                      >
                        Billetterie &amp; Tarifs
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setAccessSubTab('donations')}
                        rightIcon={<ChevronRight className="w-4 h-4" />}
                      >
                        Suivant : Dons libres
                      </Button>
                    </div>
                  </div>
                )}

                {/* SOUS-ONGLET 3 : Dons libres */}
                {accessSubTab === 'donations' && (
                  <div className="space-y-4">
                    {donationsCard}

                    <div className="pt-2 flex items-center justify-between">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setAccessSubTab('seating')}
                        leftIcon={<ArrowLeft className="w-4 h-4" />}
                      >
                        Places &amp; Voisins
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setTab('welcome')}
                        rightIcon={<ChevronRight className="w-4 h-4" />}
                      >
                        Suivant : Jour J
                      </Button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              /* Événement privé ou mode simple */
              <FieldCard className="space-y-4">

                {/* Dons : aussi pour un événement privé, les invités donnent depuis leur page d'invitation. */}
                {donationsCard}
              </FieldCard>
            )}
          </section>
        )}

        {tab === 'welcome' && (
          <section className="em-header-wash -mx-1 space-y-3 rounded-[26px] p-3 sm:mx-0 sm:space-y-4 sm:p-4">
            <FieldCard className="space-y-4">{dayOfFields}</FieldCard>

            {complete ? (
              <FieldCard className="space-y-4">
                <div className="space-y-3">
                  <h4 className="text-xs font-semibold text-muted">Galerie</h4>
                  <MarketplaceMediaField urls={photos} onChange={setPhotos} />
                </div>
                <div className="space-y-3 pt-1 border-t border-border">
                  <h4 className="text-xs font-semibold text-muted pt-3">Infos invités</h4>
                  <EventGuestGuidelinesEditor value={guestGuidelines} onChange={setGuestGuidelines} compact />
                </div>
                <div className="space-y-3 pt-1 border-t border-border">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-semibold text-muted pt-2">Thème visuel</h4>
                      <p className="text-xs text-muted">
                        {activeTheme ? (
                          <>
                            Actif : <strong className="text-foreground">{activeTheme.name}</strong>
                          </>
                        ) : (
                          'Palette par défaut'
                        )}
                      </p>
                    </div>
                    {themeId && (
                      <button
                        type="button"
                        onClick={() => setThemeId(null)}
                        className="text-xs font-semibold text-primary hover:underline"
                      >
                        Réinitialiser
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-4 sm:grid-cols-8 gap-2.5">
                    {INVITATION_COLOR_THEMES.map((theme) => {
                      const isSelected = themeId === theme.id;
                      return (
                        <button
                          key={theme.id}
                          type="button"
                          onClick={() => setThemeId(theme.id)}
                          className={cn(
                            'relative w-11 h-11 rounded-2xl border-2 transition overflow-hidden group touch-manipulation flex items-center justify-center',
                            isSelected
                              ? 'border-primary ring-2 ring-primary/40 shadow-xs scale-105'
                              : 'border-border/80 hover:border-primary/50 hover:scale-105',
                          )}
                          style={{ backgroundColor: theme.palette.background }}
                          title={`${theme.name} (${theme.description})`}
                        >
                          <div
                            className="w-5 h-5 rounded-full shadow-2xs"
                            style={{ backgroundColor: theme.palette.primary }}
                          />
                          <div
                            className="absolute bottom-1 right-1 w-2.5 h-2.5 rounded-full border border-white/50"
                            style={{ backgroundColor: theme.palette.accent }}
                          />
                          {isSelected && (
                            <div className="absolute inset-0 bg-black/20 flex items-center justify-center">
                              <Check className="w-4 h-4 text-white stroke-[3] drop-shadow" />
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-1">
                    <Link href={`/dashboard/templates?previewTheme=${themeId || 'default'}`} target="_blank" className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1">
                      <span>Prévisualiser l'espace invité</span>
                      <ArrowRight className="w-3 h-3" />
                    </Link>
                  </div>
                </div>
              </FieldCard>
            ) : (
              <FieldCard className="space-y-3">
                <h4 className="text-xs font-semibold text-muted">Pour les invités</h4>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyDressPreset('')}
                    className={cn(
                      'inline-flex items-center px-3 py-1.5 rounded-full text-xs font-semibold border transition',
                      !guestGuidelines.dressCode.enabled
                        ? 'bg-foreground text-background border-foreground'
                        : 'bg-surface text-muted border-border hover:text-foreground',
                    )}
                  >
                    Aucune tenue
                  </button>
                  {SIMPLE_DRESS_PRESETS.map((presetId) => (
                    <button
                      key={presetId}
                      type="button"
                      onClick={() => applyDressPreset(presetId)}
                      className={cn(
                        'inline-flex items-center px-3 py-1.5 rounded-full text-xs font-semibold border transition',
                        guestGuidelines.dressCode.enabled && guestGuidelines.dressCode.presetId === presetId
                          ? 'bg-foreground text-background border-foreground'
                          : 'bg-surface text-muted border-border hover:text-foreground',
                      )}
                    >
                      {DRESS_CODE_PRESETS[presetId].label}
                    </button>
                  ))}
                </div>
                <label className="block space-y-1.5">
                  <span className="block text-xs font-semibold text-muted">Note pratique</span>
                  <textarea
                    value={guestGuidelines.additionalNotes || ''}
                    onChange={(e) =>
                      setGuestGuidelines((prev) => ({ ...prev, additionalNotes: e.target.value }))
                    }
                    placeholder="Parking, heure d’arrivée, entrée…"
                    rows={3}
                    className={TEXTAREA_CLASS}
                  />
                </label>
              </FieldCard>
            )}

            <FieldCard>
              {editingId ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leftIcon={<LayoutGrid className="w-3.5 h-3.5" />}
                  onClick={() => onOpenTablePlan?.(editingId)}
                >
                  Ouvrir l’atelier plan de table (2D & 3D)
                </Button>
              ) : (
                <label className="flex items-start gap-2.5 text-sm cursor-pointer p-2.5 rounded-xl border border-border bg-surface-muted/40 hover:bg-surface-muted transition">
                  <input
                    type="checkbox"
                    checked={openTablePlanAfterSave}
                    onChange={(e) => setOpenTablePlanAfterSave(e.target.checked)}
                    className="mt-0.5 rounded border-border text-primary focus:ring-primary/30"
                  />
                  <div>
                    <span className="font-semibold text-foreground">
                      Ouvrir l’atelier 3D complet du plan après création
                    </span>
                    <span className="block text-xs text-muted leading-relaxed">
                      {isPublic && ticketing && ticketPricingMode === 'by_zone'
                        ? 'Permet d’ajuster les tables, les sièges et la disposition des zones tarifaires dans l’atelier 3D.'
                        : 'Permet de dessiner et peaufiner les tables, les sièges et les convives immédiatement.'}
                    </span>
                  </div>
                </label>
              )}
            </FieldCard>
          </section>
        )}
      </form>
      )}
    </Modal>

    <Modal
      open={roomViewerOpen && Boolean(selectedRoomBlueprint)}
      onClose={() => setRoomViewerOpen(false)}
      title={selectedRoom?.name || 'Salle'}
      size="xl"
      footer={
        <div className="flex w-full items-center justify-between gap-3">
          <Link href="/dashboard/rooms" className="text-sm font-semibold text-primary hover:underline">
            Modifier dans Salles
          </Link>
          <Button type="button" size="sm" onClick={() => setRoomViewerOpen(false)}>
            Continuer
          </Button>
        </div>
      }
    >
      {roomViewerOpen && selectedRoomBlueprint ? (
        <RoomLayoutPreview
          blueprint={selectedRoomBlueprint}
          quality="standard"
          lightingPreset={roomPreviewLighting}
          showMeta={false}
          className="[&_.em-floor-canvas]:rounded-xl"
        />
      ) : null}
    </Modal>

    <Modal
      open={pendingTicketRisks !== null && pendingTicketRisks.length > 0}
      onClose={() => {
        setPendingTicketRisks(null);
        setTicketRiskConfirmed(false);
      }}
      title={
        <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <span>Validation requise : Billets déjà vendus</span>
        </div>
      }
      description="Cette modification impacte directement des acheteurs qui possèdent déjà un billet valide pour cet événement."
      size="md"
      footer={
        <div className="flex items-center justify-end gap-2 w-full">
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setPendingTicketRisks(null);
              setTicketRiskConfirmed(false);
            }}
          >
            Annuler
          </Button>
          <Button
            type="button"
            variant="danger"
            disabled={!ticketRiskConfirmed}
            onClick={handleConfirmTicketRisks}
            leftIcon={<AlertTriangle className="w-4 h-4" />}
          >
            Confirmer et appliquer
          </Button>
        </div>
      }
    >
      <div className="space-y-4 py-2">
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50 text-xs text-rose-900 dark:text-rose-200">
          <p className="font-semibold mb-1">
            Attention : {initialEvent?.ticketsSold ?? 'Des'} billet(s) ont déjà été vendu(s) pour cet événement.
          </p>
          <p className="text-rose-700 dark:text-rose-300">
            Les changements détectés peuvent créer des incohérences ou entraîner la perte de droits d’accès et réservations de places :
          </p>
          <ul className="list-disc list-inside mt-2 space-y-1 font-medium">
            {pendingTicketRisks?.map((item, idx) => (
              <li key={idx}>
                <span className="font-semibold text-rose-950 dark:text-rose-100">{item.title} : </span>
                <span>{item.risk}</span>
              </li>
            ))}
          </ul>
        </div>

        <label className="flex items-start gap-2.5 p-3 rounded-xl border border-border bg-surface-muted/40 cursor-pointer text-xs">
          <input
            type="checkbox"
            checked={ticketRiskConfirmed}
            onChange={(e) => setTicketRiskConfirmed(e.target.checked)}
            className="rounded border-border mt-0.5 w-4 h-4 text-rose-600 focus:ring-rose-500/30"
          />
          <span className="text-foreground font-medium leading-relaxed">
            Je confirme avoir pris connaissance de ces risques de perte de données et j’assume expressément la validation de ces changements.
          </span>
        </label>
      </div>
    </Modal>

      <ConfirmDialog
        open={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        onConfirm={() => {
          setConfirmDiscard(false);
          onClose();
        }}
        title={editingId ? 'Abandonner les modifications ?' : 'Abandonner ce nouvel événement ?'}
        description={
          editingId
            ? 'Les changements non enregistrés seront perdus.'
            : 'Les informations saisies seront perdues.'
        }
        cancelLabel="Continuer la saisie"
        confirmLabel="Abandonner"
        tone="danger"
      />

      <CollectionTermsAcceptanceModal
        open={collectionTermsModal !== null}
        context={collectionTermsModal || 'ticketing'}
        onClose={() => {
          setCollectionTermsModal(null);
          setPendingCollectionEnable(null);
        }}
        onAccept={() => {
          void handleAcceptCollectionTerms();
        }}
      />
  </>
);
}
