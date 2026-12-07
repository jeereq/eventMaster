import type { GuestGuidelines } from '@/lib/guestGuidelines';

export interface GuestTicketPlacement {
  hasTicket: boolean;
  isAssigned: boolean;
  orderId?: string | null;
  pricingZoneId?: string | null;
  zoneName?: string | null;
  zoneColor?: string | null;
  tableId?: string | null;
  tableName?: string | null;
  seatIndex?: number | null;
  seatNumber?: number | null;
}

export interface GuestDonationsConfig {
  enabled: boolean;
  cause: string | null;
  /** Nom choisi par l'organisateur à la place de « Don » (ex. « Cadeau des mariés »). */
  label?: string | null;
  targetAmountFc: number | null;
  minAmountFc: number;
  suggestedAmountsFc: number[];
  minAmountUsd?: number;
  suggestedAmountsUsd?: number[];
  usdExchangeRateCdf?: number;
  /** Devise imposée par l'organisateur (null = au choix du donateur). */
  currency?: 'CDF' | 'USD' | null;
  collectedAmountFc: number;
  collectedByCurrency?: import('@/lib/donationCurrency').DonationCurrencyTotals;
  donorsCount: number;
  progressPercent: number | null;
}

export interface GuestOrderPass {
  guestId: string;
  ticketNumber: number;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  isCurrentGuest: boolean;
  rsvpUrl: string;
  qrImageUrl?: string;
  tableName?: string | null;
  seatIndex?: number | null;
  seatNumber?: number | null;
  zoneName?: string | null;
}

export interface GuestOrderPasses {
  orderId: string;
  totalCount: number;
  passes: GuestOrderPass[];
}

export interface GuestRsvpData {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  phoneCountryCode?: string | null;
  ticketOrderId?: string | null;
  category?: string | null;
  rsvp: 'PENDING' | 'ACCEPTED' | 'DECLINED';
  preferences: any;
  seatingInvitationPdfUrl?: string | null;
  placementAccessible?: boolean;
  tableDetails?: {
    tableName: string;
    shape: 'round' | 'rectangular' | 'square' | 'oval';
    capacity: number;
    seatIndex?: number;
    chairType?: string;
    chairImageUrl?: string;
    pricingZoneId?: string | null;
    zoneName?: string | null;
    zoneColor?: string | null;
    privacyPolicy?: {
      mode: 'full' | 'first_name' | 'hidden';
      shareSameTable: boolean;
      shareSameZone: boolean;
      isPublic?: boolean;
    };
    neighbors: Array<{ id: string; firstName: string; lastName: string; seatIndex?: number; anonymous?: boolean }>;
    zoneNeighborsCount?: number;
    zoneNeighbors?: Array<{ id: string; firstName: string; lastName: string; tableName: string; anonymous?: boolean }>;
  } | null;
  tablePlanOverview?: Array<{
    id: string;
    name: string;
    shape: 'round' | 'rectangular' | 'square' | 'oval';
    capacity: number;
    x: number;
    y: number;
    occupiedCount: number;
    isGuestTable: boolean;
    guestSeatIndex?: number;
    pricingZoneId?: string;
    chairType?: string;
    chairImageUrl?: string;
    tableColor?: string;
    tableImageUrl?: string;
  }> | null;
  pricingZones?: any[] | null;
  planFixtures?: Array<{
    id: string;
    kind: string;
    x: number;
    y: number;
    w: number;
    h: number;
    label?: string;
    color?: string;
    columnShape?: string;
    rotation?: number;
  }> | null;
  roomOutline?: {
    shape: string;
    x: number;
    y: number;
    w: number;
    h: number;
    fill?: string;
    stroke?: string;
    strokeWidth?: number;
  } | null;
  roomThemeId?: string | null;
  floorType?: string | null;
  floorImageUrl?: string | null;
  depthAmount?: number | null;
  depthView?: boolean | null;
  roomLayoutPreview?: unknown;
  sourceRoomType?: string | null;
  previewLightingPreset?: string | null;
  eventPassed?: boolean;
  rsvpLocked?: boolean;
  /** Abonnement de l’invité aux nouvelles de l’événement. */
  notificationPrefs?: import('@/lib/eventNotifications').GuestNotificationPrefs | null;
  /** L’organisateur laisse les invités s’abonner aux nouvelles de cet événement. */
  eventUpdatesAvailable?: boolean;
  event: {
    id: string;
    title: string;
    description: string;
    date: string;
    location: string;
    latitude?: number;
    longitude?: number;
    guestGuidelines?: GuestGuidelines | null;
    rsvpForm?: unknown;
    /** Palette choisie dans la fiche de l’événement. */
    themeId?: string | null;
    invitations?: Array<{
      template?: {
        id: string;
        name: string;
        content: any;
      } | null;
    }>;
  };
  branding?: {
    primary?: string;
    accent?: string;
    sidebar?: string;
  } | null;
  organizationName?: string;
  ticketPlacement?: GuestTicketPlacement | null;
  orderPasses?: GuestOrderPasses | null;
  donations?: GuestDonationsConfig | null;
}
