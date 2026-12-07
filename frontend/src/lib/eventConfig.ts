import { normalizeGuestGuidelines, type GuestGuidelines } from '@/lib/guestGuidelines';
import type { PricingZone, TicketPricingMode } from '@/lib/ticketPricing';

export const EVENT_KIND_IDS = [
  'WEDDING',
  'BIRTHDAY',
  'BAPTISM',
  'CORPORATE',
  'CONFERENCE',
  'GALA',
  'CONCERT',
  'FESTIVAL',
  'SHOW',
  'CINEMA',
  'OTHER',
] as const;

export type EventKindId = (typeof EVENT_KIND_IDS)[number];

export const EVENT_KIND_LABELS: Record<EventKindId, string> = {
  WEDDING: 'Mariage',
  BIRTHDAY: 'Anniversaire',
  BAPTISM: 'Baptême',
  CORPORATE: 'Corporate',
  CONFERENCE: 'Conférence',
  GALA: 'Gala',
  CONCERT: 'Concert',
  FESTIVAL: 'Festival',
  SHOW: 'Spectacle / Sport',
  CINEMA: 'Cinéma',
  OTHER: 'Autre',
};

/** Photo de chaque type (Unsplash, licence libre ; identifiants vérifiés sur unsplash.com). */
const KIND_PHOTOS: Record<EventKindId, string> = {
  WEDDING: '1608009232260-9b527a5bb9bd',
  BIRTHDAY: '1530103862676-de8c9debad1d',
  BAPTISM: '1566516171511-1c411a59c8ba',
  CORPORATE: '1542744173-8e7e53415bb0',
  CONFERENCE: '1587825140708-dfaf72ae4b04',
  GALA: '1536392706976-e486e2ba97af',
  CONCERT: '1533174072545-7a4b6ad7a6c3',
  FESTIVAL: '1501386761578-eac5c94b800a',
  SHOW: '1461896836934-ffe607ba8211',
  CINEMA: '1489599849927-2ee91cede3ba',
  OTHER: '1492684223066-81342ee5ff30',
};
export const kindPhotoUrl = (kind: EventKindId) =>
  `https://images.unsplash.com/photo-${KIND_PHOTOS[kind]}?auto=format&fit=crop&w=640&h=420&q=75`;

/** Types vendus au billet (concert, festival, spectacle / sport, cinéma) : billetterie par zones par défaut. */
export const TICKETED_EVENT_KINDS: readonly EventKindId[] = ['CONCERT', 'FESTIVAL', 'SHOW', 'CINEMA'];
export const isTicketedEventKind = (kind: string | null | undefined): boolean =>
  Boolean(kind) && (TICKETED_EVENT_KINDS as readonly string[]).includes(kind as string);

/**
 * Images d’un événement : ses photos (quatre au plus, sans les vidéos), sinon la photo de son type.
 */
export function eventImages(photos: unknown, kind?: string | null): string[] {
  const own = (Array.isArray(photos) ? photos : [])
    .map((item) => {
      if (typeof item === 'string') return item.trim();
      return item && typeof item === 'object' && 'url' in item ? String((item as { url?: unknown }).url || '').trim() : '';
    })
    .filter((url) => url && !/\.(mp4|webm|mov)(\?|$)/i.test(url));
  if (own.length > 0) return [...new Set(own)].slice(0, 4);
  const known = (EVENT_KIND_IDS as readonly string[]).includes(kind ?? '') ? (kind as EventKindId) : 'OTHER';
  return [kindPhotoUrl(known)];
}

export const EVENT_KINDS_SIMPLE: EventKindId[] = ['WEDDING', 'BIRTHDAY', 'BAPTISM', 'OTHER'];
export const EVENT_KINDS_PRO: EventKindId[] = [...EVENT_KIND_IDS];

export type EventConfigTab = 'essentials' | 'place' | 'access' | 'welcome';

export const EVENT_CONFIG_TAB_DETAILS: Record<EventConfigTab, { label: string; subtitle: string }> = {
  essentials: { label: 'Événement', subtitle: 'Titre, date & visibilité' },
  place: { label: 'Lieu', subtitle: 'Salle & adresse' },
  access: { label: 'Billets & places', subtitle: 'Billetterie, sièges & dons' },
  welcome: { label: 'Jour J', subtitle: 'Programme, contact, rappels & thème' },
};

export const EVENT_CONFIG_TABS: Array<{ id: EventConfigTab; label: string }> = [
  { id: 'essentials', label: 'Événement' },
  { id: 'place', label: 'Lieu' },
  { id: 'access', label: 'Billets & places' },
  { id: 'welcome', label: 'Jour J' },
];

export type EventConfigMode = 'simple' | 'complete';

export type EventConfigSource = {
  id: string;
  title: string;
  description?: string | null;
  date: string;
  endsAt?: string | null;
  location: string;
  city?: string | null;
  commune?: string | null;
  neighborhood?: string | null;
  reminderFrequency?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  roomId?: string | null;
  isPublic?: boolean;
  ticketingEnabled?: boolean;
  ticketPriceFc?: number | null;
  /** Devise imposée (CDF | USD) ; null = au choix du payeur. */
  currency?: string | null;
  /** Taux figé (FC pour 1 $) si l'événement est en dollars. */
  currencyRateCdf?: number | null;
  ticketPricingMode?: TicketPricingMode | string | null;
  tablePlan?: { pricingZones?: PricingZone[] } | null;
  ticketsTotal?: number | null;
  ticketsPerBuyerLimit?: number | null;
  ticketsSold?: number | null;
  seatSelectionEnabled?: boolean | null;
  photos?: string[] | null;
  guestGuidelines?: GuestGuidelines | null;
  eventKind?: string | null;
  clientName?: string | null;
  estimatedGuests?: number | null;
  dayOfContactName?: string | null;
  dayOfContactPhone?: string | null;
  room?: { id: string } | null;
  themeId?: string | null;
  tenantId?: string | null;
  donations?: import('@/lib/donationsAccess').EventDonationsConfig | null;
  collectionTerms?: import('@/lib/collectionTerms').CollectionTermsAcceptance | null;
  payoutAccount?: { phone: string; holderName: string | null } | null;
  notificationSettings?: unknown;
};

export type EventConfigPayload = {
  title: string;
  description: string;
  date: string;
  location: string;
  city: string;
  commune: string;
  neighborhood: string;
  reminderFrequency: string;
  latitude: number | null;
  longitude: number | null;
  roomId: string | null;
  /** Salle du catalogue (y compris d’une autre organisation) ; `null` retire celle déjà liée. */
  venueSlug?: string | null;
  isPublic: boolean;
  ticketingEnabled: boolean;
  ticketPriceFc: number;
  ticketPricingMode?: TicketPricingMode;
  pricingZones?: PricingZone[];
  ticketsTotal: number | null;
  ticketsPerBuyerLimit: number | null;
  photos: string[];
  guestGuidelines: GuestGuidelines;
  formTemplateId: string;
  openTablePlanAfterSave: boolean;
  importRoomLayout: boolean;
  /** Disposition de la salle à importer à la création (`main` = la principale). */
  roomLayoutId?: string | null;
  eventKind: EventKindId | null;
  clientName: string | null;
  endsAt: string | null;
  estimatedGuests: number | null;
  dayOfContactName: string | null;
  dayOfContactPhone: string | null;
  themeId: string | null;
  seatSelectionEnabled?: boolean;
  eventProgram?: import('@/lib/eventProgram').EventProgram | null;
  neighborSharingPolicy?: NeighborSharingPolicy;
  tablePlan?: unknown;
  donations?: import('@/lib/donationsAccess').EventDonationsConfig | null;
  /** Devise imposée pour billets et dons (null = au choix du payeur). */
  currency?: 'CDF' | 'USD' | null;
  acceptCollectionTerms?: boolean;
  /** Numéro Mobile Money de reversement (obligatoire si billetterie payante ou dons). */
  payoutPhone?: string | null;
  payoutHolderName?: string | null;
  /** Alertes propres à cet événement (réponses, billets, dons, nouvelles aux invités). */
  notificationSettings?: import('@/lib/eventNotifications').EventNotificationSettings;
};

export type NeighborSharingMode = 'full' | 'first_name' | 'hidden';

export interface NeighborSharingPolicy {
  mode: NeighborSharingMode;
  shareSameTable: boolean;
  shareSameZone: boolean;
}

export const DEFAULT_PUBLIC_SHARING_POLICY: NeighborSharingPolicy = {
  mode: 'first_name',
  shareSameTable: true,
  shareSameZone: false,
};

export const DEFAULT_PRIVATE_SHARING_POLICY: NeighborSharingPolicy = {
  mode: 'full',
  shareSameTable: true,
  shareSameZone: false,
};

export function isEventKindId(value: string | null | undefined): value is EventKindId {
  return Boolean(value && (EVENT_KIND_IDS as readonly string[]).includes(value));
}

export function weddingTitle(first: string, second: string): string {
  const a = first.trim();
  const b = second.trim();
  if (a && b) return `Mariage de ${a} & ${b}`;
  if (a) return `Mariage de ${a}`;
  if (b) return `Mariage de ${b}`;
  return '';
}

export function parseWeddingNames(title: string): { first: string; second: string } | null {
  const match = title.trim().match(/^Mariage de\s+(.+?)\s*&\s*(.+)$/i);
  if (!match) return null;
  return { first: match[1].trim(), second: match[2].trim() };
}

export function toDateTimeLocalValue(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function nextEventConfigTab(tab: EventConfigTab): EventConfigTab | null {
  const index = EVENT_CONFIG_TABS.findIndex((item) => item.id === tab);
  return EVENT_CONFIG_TABS[index + 1]?.id ?? null;
}

export function previousEventConfigTab(tab: EventConfigTab): EventConfigTab | null {
  const index = EVENT_CONFIG_TABS.findIndex((item) => item.id === tab);
  return index > 0 ? EVENT_CONFIG_TABS[index - 1]?.id ?? null : null;
}

export function firstInvalidEventConfigTab(input: {
  title: string;
  date: string;
  location: string;
  commune?: string;
  neighborhood?: string;
}): EventConfigTab | null {
  if (!input.title.trim() || !input.date) return 'essentials';
  if (!input.location.trim() || !String(input.commune || '').trim() || !String(input.neighborhood || '').trim()) {
    return 'place';
  }
  return null;
}

export function photosFromEvent(photos?: unknown): string[] {
  if (!Array.isArray(photos)) return [];
  const urls: string[] = [];
  for (const item of photos) {
    const url = typeof item === 'string'
      ? item.trim()
      : item && typeof item === 'object' && 'url' in item
        ? String((item as { url?: unknown }).url || '').trim()
        : '';
    if (url) urls.push(url);
  }
  return urls;
}

export function kindFromEvent(value?: string | null): EventKindId | '' {
  return isEventKindId(value) ? value : '';
}

export function guidelinesFromEvent(value?: GuestGuidelines | null): GuestGuidelines {
  return normalizeGuestGuidelines(value);
}
