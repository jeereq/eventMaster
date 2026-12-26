'use client';

import React, { Suspense, useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useRealtimeRefresh } from '@/context/RealtimeContext';
import { isEventChange } from '@/lib/realtimeStream';
import EventDateTile from '@/components/events/EventDateTile';
import StatFilters from '@/components/events/StatFilters';
import { KpiCard } from '@/components/dashboard/KpiCard';
import GuestRow from '@/components/events/GuestRow';
import { useAuth } from '@/context/AuthContext';
import {
  Calendar, MapPin, Users, PlusCircle, Trash2, Edit3,
  ChevronRight, ArrowLeft, Check, Upload, Mail, Send,
  Sparkles, CheckCircle2, XCircle, AlertCircle, Loader2,
  Copy, Share2, Search, RefreshCw, SlidersHorizontal,
  ClipboardList, Utensils, FileSpreadsheet, Download, LayoutGrid,
  Building2, ScanLine, Shirt, MoreHorizontal, ExternalLink, WhatsAppIcon, XBrandIcon, InstagramIcon, FacebookIcon, Clock,
} from '@/components/icons';
import dynamic from 'next/dynamic';
import EventGuestGuidelinesEditor from '@/components/EventGuestGuidelinesEditor';
import EventWorkflowPanel from '@/components/EventWorkflowPanel';
import EventOverview from '@/components/EventOverview';
import {
  computeEventWorkflowState,
  countAssignedGuests,
  type EventWorkflowTab,
} from '@/lib/eventWorkflow';
import { normalizeEventProgram } from '@/lib/eventProgram';
import type { RoomLayoutBlueprint } from '@/lib/roomLayoutUtils';
import {
  type GuestGuidelines,
  defaultGuestGuidelines,
  normalizeGuestGuidelines,
  applyInvitationGuidelineVariables,
  formatGuestGuidelinesBlock,
} from '@/lib/guestGuidelines';
import { Button, TicketButton, StatusPill, ViewModeToggle, useViewMode, listStackClass, SkeletonEventsView, SkeletonEventDetail, SkeletonEventDetailBody, OverflowMenu, Modal, Input, Pagination, usePaginateItems, PhoneInput, usePageSize, coverFromPhotos, EmptyState, Alert, ConfirmDialog, UnderlineTabs } from '@/components/ui';
import EventCard from '@/components/events/EventCard';
import { EventsHero } from '@/components/events/EventsHeader';
import { isOpenEventTask, type EventTaskItem } from '@/lib/eventTasks';
import CatalogueFilterBar, { CatalogueChoicePills, CatalogueFilterField, type CatalogueFilterChip } from '@/components/CatalogueFilterBar';
import { EVENT_ENTRY_OPTIONS } from '@/lib/catalogueEntityFilters';
import { cn } from '@/lib/cn';
import Illustration from '@/components/illustrations/Illustration';
import { DEFAULT_PHONE_COUNTRY_CODE, composeE164 } from '@/lib/phone';
import { parseStoredPhone } from '@/components/ui/PhoneInput';
import { canonicalShareUrl, guestRsvpUrl } from '@/lib/share';
import {
  getFeatureLockMessage,
  getQuotaActionMessage,
  getQuotaLockMessage,
  isAtQuota,
  isPlanFeatureLocked,
} from '@/lib/planAccess';
import PlanLimitCallout from '@/components/PlanLimitCallout';
import { eventDashboardHref, eventsListHref, isEventWorkspaceTab, type EventWorkspaceTab } from '@/lib/eventRoutes';
import { isB2cPlanId, formatFc } from '@/config/landingPricing';
import { formatEventPlace } from '@/lib/eventPlace';
import { EVENT_KIND_LABELS, type EventConfigPayload, type EventKindId } from '@/lib/eventConfig';
import { eventPrepSummary, hasEventPrepShortlist, parseEventPrep, readEventVenuePlan } from '@/lib/eventPrep';
import {
  displayGuestEmail,
  isPlaceholderGuestEmail,
  isRealGuestEmail,
  resolveGuestFormEmail,
} from '@/lib/guestContact';
import InvitationMessagePreview from '@/components/InvitationMessagePreview';
import InvitationEditorModal, { type InvitationFormData } from '@/components/InvitationEditorModal';
import { resolveWhatsAppInvitationBody, toWhatsAppTone } from '@/lib/whatsappTone';
import { useMessagingChannels } from '@/hooks/useMessagingChannels';
import {
  clampInvitationChannel,
  defaultInvitationChannel,
  visibleInvitationChannelPresets,
} from '@/lib/invitationChannels';
import {
  extractRsvpFieldsFromTemplateContent,
  supplementFieldsFromGuestPreferences,
  getCustomFieldValue,
  isBooleanFieldType,
  listGuestCustomFieldDetails,
  SPECIAL_MEAL_OPTIONS,
  specialMealLabel,
  parseEventRsvpForm,
  createMandatoryRsvpFields,
  type RsvpField,
} from '@/lib/rsvpFormFields';
import RsvpFieldTypeEditor from '@/components/RsvpFieldTypeEditor';
import EventDeleteDialog from '@/components/EventDeleteDialog';
import RoomLayoutImportDialog, { type RoomLayoutImportChoice } from '@/components/RoomLayoutImportDialog';
import { eventLayoutSourceId } from '@/lib/eventRoomLayoutChoice';
import FilmSessionsCard from '@/components/events/FilmSessionsCard';
import { EVENT_DATE_FILTER_LABELS, groupFilmSessions, isEventDateFilter, matchesEventDateFilter, type EventDateFilter } from '@/lib/eventGroups';
import { cinemaFilmHref } from '@/lib/cinema';

const EventConfigForm = dynamic(() => import('@/components/EventConfigForm'), { ssr: false });
const TablePlanner = dynamic(() => import('./TablePlanner'), { ssr: false });
const EventStaffPanel = dynamic(() => import('./EventStaffPanel'), { ssr: false });
const EventFeedManager = dynamic(() => import('./EventFeedManager'), { ssr: false });
const GuestProtocolPanel = dynamic(() => import('./GuestProtocolPanel'), { ssr: false });
const EventTaskPanel = dynamic(() => import('@/components/EventTaskPanel'), { ssr: false });
const ProtocolTasksPanel = dynamic(() => import('@/components/ProtocolTasksPanel'), { ssr: false });
const ProtocolTasksInbox = dynamic(() => import('@/components/ProtocolTasksInbox'), { ssr: false });
const SharedProtocolEventsStrip = dynamic(() => import('@/components/SharedProtocolEventsStrip'), { ssr: false });
const EventPrepPanel = dynamic(() => import('@/components/EventPrepPanel'), { ssr: false });
const OrgTicketingView = dynamic(() => import('@/components/OrgTicketingView'), { ssr: false });
const EventDonationsReportView = dynamic(() => import('@/components/EventDonationsReportView'), { ssr: false });

/** Repère temporel court pour les cartes : « Aujourd’hui », « Dans 12 j », « Terminé »… */
function eventTimingLabel(dateValue: string): string {
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return '';
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOfDay(d) - startOfDay(new Date())) / 86_400_000);
  if (days === 0) return 'Aujourd’hui';
  if (days === 1) return 'Demain';
  if (days > 1) return days < 60 ? `Dans ${days} j` : `Dans ${Math.round(days / 30)} mois`;
  return 'Terminé';
}

/** À venir d’abord (le plus proche en tête), puis les passés (le plus récent en tête). */
function compareEventsByDate(a: { date: string }, b: { date: string }): number {
  const now = Date.now();
  const ta = new Date(a.date).getTime();
  const tb = new Date(b.date).getTime();
  const aUpcoming = ta >= now;
  const bUpcoming = tb >= now;
  if (aUpcoming !== bUpcoming) return aUpcoming ? -1 : 1;
  return aUpcoming ? ta - tb : tb - ta;
}

function compareEventsFarthest(a: { date: string }, b: { date: string }): number {
  return new Date(b.date).getTime() - new Date(a.date).getTime();
}

function compareEventsByTitle(a: { title: string }, b: { title: string }): number {
  return a.title.localeCompare(b.title, 'fr');
}

const EVENT_SORT_LABELS = { nearest: 'Date (proche)', farthest: 'Date (lointaine)', name: 'Nom (A–Z)' } as const;

function EventsFixedOverlay({ children }: { children: React.ReactNode }) {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-[11100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-foreground/60">
      {children}
    </div>,
    document.body,
  );
}

const GUEST_FILTER_CONTROL =
  'w-full min-h-[44px] px-3 py-2 bg-surface-muted border border-border rounded-[var(--radius-button)] text-xs font-semibold text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:border-primary';

const GUEST_DATA_TABS = new Set(['overview', 'guests', 'invitations', 'tablePlan', 'protocol']);

type PendingDestructive =
  | { type: 'event'; id: string }
  | { type: 'guest'; id: string }
  | { type: 'invitation'; id: string }
  | { type: 'layout'; mode: 'replace' | 'update' | 'exists' };

interface EventItem {
  id: string;
  title: string;
  description: string;
  date: string;
  endsAt?: string | null;
  location: string;
  city?: string | null;
  commune?: string | null;
  neighborhood?: string | null;
  placeLabel?: string | null;
  eventKind?: string | null;
  /** Séance de cinéma : film dont elle fait partie. */
  filmId?: string | null;
  clientName?: string | null;
  estimatedGuests?: number | null;
  dayOfContactName?: string | null;
  dayOfContactPhone?: string | null;
  reminderFrequency?: string;
  latitude?: number;
  longitude?: number;
  roomId?: string | null;
  isPublic?: boolean;
  slug?: string | null;
  publishedAt?: string | null;
  ticketingEnabled?: boolean;
  ticketPriceFc?: number;
  ticketPricingMode?: string;
  ticketsTotal?: number | null;
  ticketsPerBuyerLimit?: number | null;
  ticketsSold?: number;
  photos?: string[] | null;
  room?: {
    id: string;
    name: string;
    roomType?: string;
    layoutBlueprint?: unknown;
    location?: string | null;
    floor?: string | null;
  } | null;
  tablePlan?: any;
  eventProgram?: unknown;
  guestGuidelines?: GuestGuidelines | null;
  rsvpForm?: { fields?: unknown } | unknown[] | null;
  eventPrep?: unknown;
  feedPostCount?: number;
  tenant?: { name: string };
  tenantId?: string | null;
  donations?: import('@/lib/donationsAccess').EventDonationsConfig | null;
  collectionTerms?: import('@/lib/collectionTerms').CollectionTermsAcceptance | null;
  payoutAccount?: { phone: string; holderName: string | null } | null;
  assignmentNotifications?: {
    notified?: number;
    skipped?: number;
    skippedReason?: string;
    queued?: boolean;
    pendingCount?: number;
  };
}

interface OrgRoomOption {
  id: string;
  name: string;
  location: string | null;
  floor: string | null;
  capacity: number | null;
  roomType?: string;
  layoutBlueprint?: unknown;
}

interface GuestItem {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  phoneCountryCode?: string | null;
  category: string;
  rsvp: 'PENDING' | 'ACCEPTED' | 'DECLINED';
  preferences: any;
  seatingInvitationPdfUrl?: string | null;
  checkedInAt?: string | null;
}

interface TemplateItem {
  id: string;
  name: string;
  content?: any;
}

interface InvitationItem {
  id: string;
  subject: string;
  body: string;
  whatsappBody?: string | null;
  channel: string;
  template?: { id: string; name: string } | null;
}

interface BroadcastChannelResult {
  channel: string;
  success: boolean;
  simulated: boolean;
  error?: string | null;
}

interface BroadcastResultItem {
  guestId: string;
  guestName: string;
  email: string;
  phone?: string | null;
  phoneCountryCode?: string | null;
  rsvpLink: string;
  subject?: string;
  body?: string;
  whatsappBody?: string;
  channel: string;
  status: 'SENT' | 'SENT_SIMULATED' | 'FAILED' | string;
  simulated?: boolean;
  error?: string | null;
  channelResults?: BroadcastChannelResult[];
}

interface BroadcastSummary {
  total: number;
  sent: number;
  simulated: number;
  failed: number;
  allSimulated: boolean;
  failureReasons?: {
    noPhone?: number;
    noEmail?: number;
    provider?: number;
  };
}

function getBroadcastStatusMeta(status: string) {
  switch (status) {
    case 'SENT':
      return { label: 'Envoyé', classes: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    case 'SENT_SIMULATED':
      return { label: 'Simulé', classes: 'bg-amber-50 text-amber-700 border-amber-200' };
    case 'FAILED':
      return { label: 'Échec', classes: 'bg-rose-50 text-rose-700 border-rose-200' };
    default:
      return { label: status, classes: 'bg-surface-muted text-muted border-border' };
  }
}

function getChannelLabel(channel: string) {
  switch (channel) {
    case 'EMAIL':
      return 'E-mail';
    case 'WHATSAPP':
      return 'WhatsApp';
    case 'SMS':
      return 'SMS';
    case 'EMAIL_AND_WHATSAPP':
      return 'E-mail et WhatsApp';
    case 'EMAIL_AND_SMS':
      return 'E-mail et SMS';
    case 'WHATSAPP_AND_SMS':
      return 'WhatsApp et SMS';
    case 'ALL_CHANNELS':
      return 'Tous les canaux (E-mail, WhatsApp, SMS)';
    default:
      return channel;
  }
}

function guestHasValidEmail(guest: GuestItem): boolean {
  return isRealGuestEmail(guest.email);
}

function guestHasPhone(guest: GuestItem): boolean {
  const stored = guest.phone
    || (guest.preferences && typeof guest.preferences === 'object'
      ? guest.preferences.phone || guest.preferences.telephone
      : '')
    || '';
  if (String(stored).replace(/\D/g, '').length >= 7) return true;
  return /^\+?[0-9\s\-()]{7,20}$/.test(String(guest.email || '').trim()) && !isPlaceholderGuestEmail(guest.email);
}

function channelNeedsEmail(channel: string): boolean {
  return channel === 'EMAIL' || channel === 'EMAIL_AND_WHATSAPP' || channel === 'EMAIL_AND_SMS' || channel === 'ALL_CHANNELS';
}

function channelNeedsWhatsApp(channel: string): boolean {
  return channel === 'WHATSAPP' || channel === 'EMAIL_AND_WHATSAPP' || channel === 'WHATSAPP_AND_SMS' || channel === 'ALL_CHANNELS';
}

function channelNeedsSms(channel: string): boolean {
  return channel === 'SMS' || channel === 'EMAIL_AND_SMS' || channel === 'WHATSAPP_AND_SMS' || channel === 'ALL_CHANNELS';
}

function summarizeSendAudience(guestList: GuestItem[], channel: string) {
  const needEmail = channelNeedsEmail(channel);
  const needWhatsApp = channelNeedsWhatsApp(channel);
  const needSms = channelNeedsSms(channel);
  const needPhone = needWhatsApp || needSms;
  let alreadySent = 0;
  let missingEmail = 0;
  let missingPhone = 0;
  let reachable = 0;

  for (const guest of guestList) {
    if (guest.preferences?.invitationSentAt) alreadySent += 1;
    const okEmail = !needEmail || guestHasValidEmail(guest);
    const okPhone = !needPhone || guestHasPhone(guest);
    if (needEmail && !guestHasValidEmail(guest)) missingEmail += 1;
    if (needPhone && !guestHasPhone(guest)) missingPhone += 1;
    if (okEmail && okPhone) reachable += 1;
    else if (needEmail && needPhone && (guestHasValidEmail(guest) || guestHasPhone(guest))) {
      reachable += 1;
    }
  }

  return {
    total: guestList.length,
    alreadySent,
    missingEmail,
    missingPhone,
    reachable,
  };
}

function SendAudienceStats({
  stats,
  missingPhoneLabel = 'Sans téléphone',
}: {
  stats: ReturnType<typeof summarizeSendAudience>;
  missingPhoneLabel?: string;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 text-xs">
      <div className="rounded-xl border border-border bg-surface-muted/60 px-3 py-2">
        <p className="text-xs font-semibold text-muted">Destinataires</p>
        <p className="text-sm font-bold text-foreground mt-0.5">{stats.total}</p>
      </div>
      <div className="rounded-xl border border-emerald-100 bg-emerald-50 px-3 py-2">
        <p className="text-xs font-semibold text-emerald-700">Prêts à recevoir</p>
        <p className="text-sm font-bold text-emerald-800 mt-0.5">{stats.reachable}</p>
      </div>
      {stats.alreadySent > 0 && (
        <div className="rounded-xl border border-border bg-surface-muted px-3 py-2">
          <p className="text-xs font-semibold text-muted">Déjà invités</p>
          <p className="text-sm font-bold text-foreground mt-0.5">{stats.alreadySent} — seront renvoyés</p>
        </div>
      )}
      {stats.missingEmail > 0 && (
        <div className="rounded-xl border border-rose-100 bg-rose-50 px-3 py-2">
          <p className="text-xs font-semibold text-rose-700">Sans e-mail</p>
          <p className="text-sm font-bold text-rose-800 mt-0.5">{stats.missingEmail}</p>
        </div>
      )}
      {stats.missingPhone > 0 && (
        <div className="rounded-xl border border-rose-100 bg-rose-50 px-3 py-2">
          <p className="text-xs font-semibold text-rose-700">{missingPhoneLabel}</p>
          <p className="text-sm font-bold text-rose-800 mt-0.5">{stats.missingPhone}</p>
        </div>
      )}
    </div>
  );
}

function fillInvitationPreviewVars(
  body: string,
  event: { title: string; description?: string | null; location: string; date: string; guestGuidelines?: GuestGuidelines | null },
  orgName: string,
): string {
  const parsedDate = new Date(event.date);
  const formattedDate = Number.isNaN(parsedDate.getTime())
    ? (event.date || '')
    : parsedDate.toLocaleDateString('fr-FR', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  const vars: Record<string, string> = {
    firstName: 'Marie',
    lastName: 'Kabeya',
    rsvpLink: 'https://eventmaster.cd/rsvp/exemple',
    title: event.title || '',
    description: event.description || '',
    location: formatEventPlace(event) || event.location || '',
    date: formattedDate,
    orgName,
  };
  const text = (body || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => (
    Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : `{{${key}}}`
  ));
  return applyInvitationGuidelineVariables(text, event.guestGuidelines ?? null);
}

const BROADCAST_WIZARD_STEPS = [
  { id: 1, label: 'Destinataires' },
  { id: 2, label: 'Aperçu' },
  { id: 3, label: 'Envoi' },
] as const;

const MESSAGE_TEMPLATES = [
  {
    id: 'wedding',
    name: '💍 Mariage',
    subject: 'Invitation officielle à notre mariage : {{title}}',
    body: `Cher(e) {{firstName}} {{lastName}},

Nous avons l'immense joie de vous inviter à célébrer notre mariage : {{title}}.

L'événement aura lieu le {{date}} à {{location}}.

Votre présence est précieuse pour nous. Veuillez confirmer votre venue en cliquant sur le lien ci-dessous :

{{rsvpLink}}

Avec toute notre affection.`,
    content: `Cher(e) {{firstName}} {{lastName}},

Nous avons l'immense joie de vous inviter à célébrer notre mariage : {{title}}.

L'événement aura lieu le {{date}} à {{location}}.

Votre présence est précieuse pour nous. Veuillez confirmer votre venue en cliquant sur le lien ci-dessous :

{{rsvpLink}}

Avec toute notre affection.`,
    whatsappBody: `✨ *Mariage : {{title}}* ✨

Bonjour {{firstName}} ! Nous avons l'immense joie de vous convier à la célébration de notre mariage.

📅 *Date :* {{date}}
📍 *Lieu :* {{location}}

Votre présence est précieuse pour nous. Merci de confirmer votre présence via ce lien :
👉 {{rsvpLink}}

Avec toute notre affection ! 🥂💍`,
  },
  {
    id: 'birthday',
    name: '🎉 Anniversaire',
    subject: 'Invitation : Célébrons ensemble mon anniversaire !',
    body: `Salut {{firstName}},

Une année de plus, ça se fête ! Je t'invite chaleureusement à mon anniversaire : {{title}}.

On se retrouve le {{date}} à l'adresse suivante : {{location}}.

Merci de me confirmer si tu seras des nôtres en cliquant sur ce lien :

{{rsvpLink}}

Hâte de faire la fête avec toi !`,
    content: `Salut {{firstName}},

Une année de plus, ça se fête ! Je t'invite chaleureusement à mon anniversaire : {{title}}.

On se retrouve le {{date}} à l'adresse suivante : {{location}}.

Merci de me confirmer si tu seras des nôtres en cliquant sur ce lien :

{{rsvpLink}}

Hâte de faire la fête avec toi !`,
    whatsappBody: `🎉 *Anniversaire : {{title}}* 🎂

Salut {{firstName}} ! Une année de plus, ça se fête dignement avec les personnes qui comptent !

📅 *Date :* {{date}}
📍 *Lieu :* {{location}}

Confirme-moi vite si tu seras de la fête en cliquant sur ce lien :
👉 {{rsvpLink}}

Hâte de célébrer ce moment avec toi ! ✨`,
  },
  {
    id: 'corporate',
    name: '💼 Gala / Professionnel',
    subject: 'Invitation officielle : {{title}}',
    body: `Cher(e) {{firstName}} {{lastName}},

Nous avons l'honneur de vous convier à l'événement : {{title}}.

Cette rencontre prestigieuse se déroulera le {{date}} à {{location}}.

Nous vous prions de bien vouloir confirmer votre participation en complétant le formulaire d'inscription en ligne via le lien suivant :

{{rsvpLink}}

En espérant vous compter parmi nos honorables invités.

Cordialement,
L'équipe organisatrice.`,
    content: `Cher(e) {{firstName}} {{lastName}},

Nous avons l'honneur de vous convier à l'événement : {{title}}.

Cette rencontre prestigieuse se déroulera le {{date}} à {{location}}.

Nous vous prions de bien vouloir confirmer votre participation en complétant le formulaire d'inscription en ligne via le lien suivant :

{{rsvpLink}}

En espérant vous compter parmi nos honorables invités.

Cordialement,
L'équipe organisatrice.`,
    whatsappBody: `💼 *Invitation officielle : {{title}}*

Bonjour {{firstName}} {{lastName}},

Nous avons le plaisir de vous convier à notre événement : *{{title}}*.

📅 *Date :* {{date}}
📍 *Lieu :* {{location}}

Merci de bien vouloir valider votre accréditation et confirmer votre participation via ce lien :
👉 {{rsvpLink}}

Au plaisir de vous compter parmi nos invités.
_L'équipe organisatrice_`,
  },
  {
    id: 'family',
    name: '🏡 Fête de Famille',
    subject: 'Invitation : Retrouvailles familiales - {{title}}',
    body: `Cher(e) {{firstName}},

C'est le moment de se réunir ! Tu es invité(e) à notre fête de famille : {{title}}.

Nous nous rassemblerons le {{date}} à {{location}}.

Pour nous aider à organiser le repas et l'accueil, merci de confirmer ta présence ici :

{{rsvpLink}}

À très vite !`,
    content: `Cher(e) {{firstName}},

C'est le moment de se réunir ! Tu es invité(e) à notre fête de famille : {{title}}.

Nous nous rassemblerons le {{date}} à {{location}}.

Pour nous aider à organiser le repas et l'accueil, merci de confirmer ta présence ici :

{{rsvpLink}}

À très vite !`,
    whatsappBody: `🏡 *Retrouvailles familiales : {{title}}* ❤️

Coucou {{firstName}} ! C'est le moment de nous réunir tous ensemble !

📅 *Date :* {{date}}
📍 *Lieu :* {{location}}

Merci de nous indiquer si tu seras avec nous pour peaufiner l'organisation :
👉 {{rsvpLink}}

Grosses bises et à très vite ! ✨`,
  },
  {
    id: 'casual',
    name: '🍹 Soirée & Cocktail',
    subject: 'Invitation : Soirée {{title}}',
    body: `Hello {{firstName}},

Tu es cordialement invité(e) à notre soirée : {{title}} !

Rendez-vous le {{date}} à {{location}}.

Merci de confirmer ta présence sur ce lien pour nous aider dans l'organisation :

{{rsvpLink}}

On compte sur toi !`,
    content: `Hello {{firstName}},

Tu es cordialement invité(e) à notre soirée : {{title}} !

Rendez-vous le {{date}} à {{location}}.

Merci de confirmer ta présence sur ce lien pour nous aider dans l'organisation :

{{rsvpLink}}

On compte sur toi !`,
    whatsappBody: `🍹 *Soirée & Cocktail : {{title}}* ✨

Hello {{firstName}} ! Prêt(e) à passer une excellente soirée avec nous ?

📅 *Date :* {{date}}
📍 *Lieu :* {{location}}

Confirme ta présence en un clic sur le lien ci-dessous :
👉 {{rsvpLink}}

On a hâte de te retrouver ! 🍸🎶`,
  },
  {
    id: 'thanksgiving',
    name: '🙏 Action de Grâce',
    subject: 'Invitation : Célébration d’action de grâce - {{title}}',
    body: `Cher(e) {{firstName}} {{lastName}},

Nous serions très honorés de vous compter parmi nous pour célébrer notre moment d'action de grâce : {{title}}.

La cérémonie aura lieu le {{date}} à {{location}}.

Afin de faciliter notre accueil, merci de confirmer votre présence via ce lien :

{{rsvpLink}}

Que la joie et la paix soient avec vous.`,
    content: `Cher(e) {{firstName}} {{lastName}},

Nous serions très honorés de vous compter parmi nous pour célébrer notre moment d'action de grâce : {{title}}.

La cérémonie aura lieu le {{date}} à {{location}}.

Afin de faciliter notre accueil, merci de confirmer votre présence via ce lien :

{{rsvpLink}}

Que la joie et la paix soient avec vous.`,
    whatsappBody: `🙏 *Action de Grâce : {{title}}* ✨

Bonjour {{firstName}}, nous vous convions chaleureusement à vous joindre à nous pour ce moment de réjouissance et de reconnaissance.

📅 *Date :* {{date}}
📍 *Lieu :* {{location}}

Merci de bien vouloir confirmer votre présence en suivant ce lien :
👉 {{rsvpLink}}

Soyez les bienvenus ! 🕊️`,
  },
];

function EventsPageFallback() {
  const params = useParams();
  const eventId = typeof params?.eventId === 'string' ? params.eventId : null;
  if (eventId) return <SkeletonEventDetail />;
  return <SkeletonEventsView mode="grid" />;
}

/** Le Super Admin n’a pas d’événements propres : il supervise ceux de toutes les organisations. */
function SuperAdminEventsRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/dashboard/admin/events');
  }, [router]);
  return (
    <div className="flex justify-center py-16">
      <Loader2 className="w-6 h-6 animate-spin text-muted" aria-label="Redirection vers la supervision des événements" />
    </div>
  );
}

export default function EventsPage() {
  return (
    <Suspense fallback={<EventsPageFallback />}>
      <EventsPageInner />
    </Suspense>
  );
}

function EventsPageInner() {
  const { user, access, planFeatures, planQuota, tenant, planName } = useAuth();
  const messaging = useMessagingChannels();
  const allowedInviteMethods = messaging.channels;
  /** Canal effectivement utilisé : les canaux désactivés par le superadmin sont retirés. */
  const effectiveInviteChannel = (channel: string | null | undefined) =>
    clampInvitationChannel(channel, allowedInviteMethods) || defaultInvitationChannel(allowedInviteMethods) || 'EMAIL';
  const missingPhoneLabel = messaging.whatsapp ? 'Sans WhatsApp' : 'Sans téléphone';
  const guestPhoneLabel = messaging.whatsapp ? 'Téléphone (WhatsApp)' : 'Téléphone';
  const guestContactRule = messaging.phone
    ? `E-mail ou ${messaging.whatsapp ? 'WhatsApp' : 'téléphone'} : au moins un des deux.`
    : 'E-mail ou téléphone : au moins un des deux.';
  /** Nom commercial du forfait (base) ; l'identifiant brut seulement si le nom n'est pas chargé. */
  const planLabel = planName || tenant?.plan || null;
  const router = useRouter();
  const params = useParams();
  const searchParams = useSearchParams();
  const eventIdFromRoute = typeof params?.eventId === 'string' ? params.eventId : null;
  const modeParam = searchParams.get('mode');
  const viewParam = searchParams.get('view');
  const tabParam = searchParams.get('tab');
  const { mode: eventsViewMode, setViewMode: setEventsViewMode, columns: eventsColumns, setGridColumns: setEventsColumns, gridClassName: eventsGridClass } = useViewMode('em-view-events', 'grid', 4);
  const [eventsListPage, setEventsListPage] = useState(1);
  const [guestsListPage, setGuestsListPage] = useState(1);
  const [eventsPageSize, setEventsPageSize] = usePageSize('org-events', 8);
  const [guestsPageSize, setGuestsPageSize] = usePageSize('org-guests', 8);
  const isProtocolOnly = access?.isProtocolOnly ?? false;
  const protocolDesk = isProtocolOnly || modeParam === 'protocol';
  const canManageEvents = access?.canManageAllEvents ?? false;
  const eventsAtLimit = isAtQuota(planQuota?.usage.events, planQuota?.limits.maxEvents);
  const guestsAtLimit = isAtQuota(planQuota?.usage.guests, planQuota?.limits.maxGuests);
  const protocolLocked = isPlanFeatureLocked(planFeatures, 'protocolQr');
  const seatNotificationsLocked = isPlanFeatureLocked(planFeatures, 'seatNotifications');
  const eventsQuotaMsg = getQuotaLockMessage('events', planQuota);
  const guestsQuotaMsg = getQuotaLockMessage('guests', planQuota);
  const protocolLockMsg = getFeatureLockMessage('protocolQr', planLabel);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingEventDetail, setLoadingEventDetail] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<EventItem | null>(null);
  const [pendingDestructive, setPendingDestructive] = useState<PendingDestructive | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [eventSearch, setEventSearch] = useState('');
  const [eventWhen, setEventWhen] = useState<EventDateFilter>('');
  const [eventFrom, setEventFrom] = useState('');
  const [eventTo, setEventTo] = useState('');
  const [eventVisibility, setEventVisibility] = useState<'all' | 'public' | 'private'>('all');
  const [eventEntry, setEventEntry] = useState<'' | 'paid' | 'free'>('');
  const [eventSort, setEventSort] = useState<keyof typeof EVENT_SORT_LABELS>('nearest');
  const [openTasksCount, setOpenTasksCount] = useState<number | null>(null);

  // Tabs
  const [activeTab, setActiveTab] = useState<EventWorkspaceTab>(
    isProtocolOnly ? 'protocol' : 'overview',
  );

  // Event form
  const [showEventModal, setShowEventModal] = useState(false);
  const [eventFormTarget, setEventFormTarget] = useState<EventItem | null>(null);
  const [orgRooms, setOrgRooms] = useState<OrgRoomOption[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [savingEvent, setSavingEvent] = useState(false);
  const [eventFormError, setEventFormError] = useState('');
  const [importingLayout, setImportingLayout] = useState(false);
  /** Fenêtre de choix de la disposition de la salle à importer dans le plan. */
  const [layoutPickerOpen, setLayoutPickerOpen] = useState(false);
  /** Dernière disposition choisie, reprise si le serveur demande une confirmation. */
  const [chosenLayout, setChosenLayout] = useState<{ id: string; name: string } | null>(null);
  const [guestGuidelines, setGuestGuidelines] = useState<GuestGuidelines>(defaultGuestGuidelines());
  const [savingGuidelines, setSavingGuidelines] = useState(false);
  const [eventRsvpFields, setEventRsvpFields] = useState<RsvpField[]>(() => createMandatoryRsvpFields());
  const [savingRsvpForm, setSavingRsvpForm] = useState(false);

  // Guest form
  const [showGuestModal, setShowGuestModal] = useState(false);
  const [guestModalError, setGuestModalError] = useState('');
  const [guestFirstName, setGuestFirstName] = useState('');
  const [guestLastName, setGuestLastName] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [guestPhoneCountryCode, setGuestPhoneCountryCode] = useState(DEFAULT_PHONE_COUNTRY_CODE);
  const [guestPhoneNational, setGuestPhoneNational] = useState('');
  const [guestCategory, setGuestCategory] = useState('Famille');
  const [guestPrefs, setGuestPreferences] = useState('');
  const [guestAllergies, setGuestAllergies] = useState('');
  const [guestSpecialMeal, setGuestSpecialMeal] = useState('none');
  const [guestRsvp, setGuestRsvp] = useState<'PENDING' | 'ACCEPTED' | 'DECLINED'>('PENDING');
  const [guests, setGuests] = useState<GuestItem[]>([]);
  const [editingGuestId, setEditingGuestId] = useState<string | null>(null);
  const [savingGuest, setSavingGuest] = useState(false);

  // Guest filtering states
  const [searchQuery, setSearchQuery] = useState('');
  const [rsvpFilter, setRsvpFilter] = useState<'ALL' | 'ACCEPTED' | 'DECLINED' | 'PENDING'>(() => {
    // Lien profond depuis le tableau de bord, ex. ?tab=guests&rsvp=PENDING pour relancer les sans-réponse.
    const rsvp = searchParams.get('rsvp');
    return rsvp === 'ACCEPTED' || rsvp === 'DECLINED' || rsvp === 'PENDING' ? rsvp : 'ALL';
  });
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [dietFilter, setDietFilter] = useState<string>('ALL');
  const [checkinFilter, setCheckinFilter] = useState<'ALL' | 'in' | 'out'>('ALL');
  const [customFilters, setCustomFilters] = useState<Record<string, string>>({});
  const [guestFiltersOpen, setGuestFiltersOpen] = useState(false);
  const [guestSort, setGuestSort] = useState<'name' | 'lastName' | 'rsvp' | 'category'>('name');
  const [selectedGuestDetails, setSelectedGuestDetails] = useState<GuestItem | null>(null);

  // Import guests
  const [showImportModal, setShowImportModal] = useState(false);
  const [importText, setImportText] = useState('');
  const [importingFile, setImportingFile] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [parsedPreview, setParsedPreview] = useState<any[] | null>(null);
  const [importMethod, setImportImportMethod] = useState<'excel' | 'csv' | 'text'>('excel');

  // Invitation form
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [invitations, setInvitations] = useState<InvitationItem[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [inviteSubject, setInviteSubject] = useState('');
  const [inviteBody, setInviteBody] = useState('');
  const [inviteWhatsAppBody, setInviteWhatsAppBody] = useState('');
  const [inviteChannel, setInviteChannel] = useState('EMAIL');
  const [editingInviteId, setEditingInviteId] = useState<string | null>(null);
  const [savingInvite, setSavingInvite] = useState(false);

  // Broadcast results
  const [broadcastResults, setBroadcastResults] = useState<BroadcastResultItem[] | null>(null);
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [broadcastSummary, setBroadcastSummary] = useState<BroadcastSummary | null>(null);
  const [showBroadcastModal, setShowBroadcastModal] = useState(false);
  const [lastBroadcastInviteId, setLastBroadcastInviteId] = useState<string | null>(null);
  const [broadcastingInviteId, setBroadcastingInviteId] = useState<string | null>(null);
  const [broadcastConfirmInviteId, setBroadcastConfirmInviteId] = useState<string | null>(null);
  const [broadcastWizardStep, setBroadcastWizardStep] = useState<1 | 2 | 3>(1);
  const [copiedGuestId, setCopiedGuestId] = useState<string | null>(null);
  const [sharingGuest, setSharingGuest] = useState<GuestItem | null>(null);
  const [isBulkSending, setIsBulkSending] = useState(false);

  // Bulk guest selection & sending
  const [selectedGuestIds, setSelectedGuestIds] = useState<string[]>([]);
  const [showBulkInviteModal, setShowBulkInviteModal] = useState(false);
  const [bulkSelectedInviteId, setBulkSelectedInviteId] = useState('');
  const [bulkSelectedChannel, setBulkSelectedChannel] = useState('EMAIL');

  // Error/Success state
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Guest filtering
  const uniqueCategories = Array.from(new Set(guests.map(g => g.category || 'Général')));

  const getCustomRsvpFields = () => {
    const fields = invitations.flatMap((invite) => {
      const templateId = invite.template?.id || (invite as { templateId?: string }).templateId;
      const template = templates.find((t) => t.id === templateId);
      if (!template?.content) return [];
      return extractRsvpFieldsFromTemplateContent(template.content);
    });

    return supplementFieldsFromGuestPreferences(fields, guests);
  };

  const filteredGuests = guests.filter(g => {
    const searchLower = searchQuery.toLowerCase();
    const matchesSearch =
      `${g.firstName} ${g.lastName}`.toLowerCase().includes(searchLower) ||
      g.email.toLowerCase().includes(searchLower) ||
      (g.preferences?.phone && g.preferences.phone.toLowerCase().includes(searchLower)) ||
      (g.preferences?.telephone && g.preferences.telephone.toLowerCase().includes(searchLower)) ||
      (g.category && g.category.toLowerCase().includes(searchLower)) ||
      (g.preferences?.allergies && g.preferences.allergies.toLowerCase().includes(searchLower)) ||
      (g.preferences?.notes && g.preferences.notes.toLowerCase().includes(searchLower)) ||
      (g.preferences?.specialMeal && g.preferences.specialMeal.toLowerCase().includes(searchLower)) ||
      (g.preferences?.customFields && Object.entries(g.preferences.customFields).some(([key, val]) =>
        key.toLowerCase().includes(searchLower) ||
        (val !== undefined && val !== null && val.toString().toLowerCase().includes(searchLower))
      ));

    const matchesRsvp = rsvpFilter === 'ALL' || g.rsvp === rsvpFilter;
    const matchesCategory = categoryFilter === 'ALL' || (g.category || 'Général') === categoryFilter;
    const matchesDiet = dietFilter === 'ALL' || (g.preferences?.specialMeal || 'none') === dietFilter;
    const matchesCheckin = checkinFilter === 'ALL'
      || (checkinFilter === 'in' && Boolean(g.checkedInAt))
      || (checkinFilter === 'out' && !g.checkedInAt);

    let matchesCustom = true;
    Object.entries(customFilters).forEach(([label, value]) => {
      if (value && value !== 'ALL' && value.trim() !== '') {
        const fieldDef = getCustomRsvpFields().find((f) => f.label === label);
        const guestVal = fieldDef
          ? getCustomFieldValue(g.preferences, fieldDef)
          : g.preferences?.customFields?.[label];

        if (value === 'Oui') {
          if (guestVal !== true) matchesCustom = false;
        } else if (value === 'Non') {
          if (guestVal === true) matchesCustom = false; // undefined, null, false are all considered "Non"
        } else {
          // Text or select filter
          if (guestVal === undefined || guestVal === null) {
            matchesCustom = false;
          } else if (!guestVal.toString().toLowerCase().includes(value.toLowerCase())) {
            matchesCustom = false;
          }
        }
      }
    });

    return matchesSearch && matchesRsvp && matchesCategory && matchesDiet && matchesCustom && matchesCheckin;
  });

  const activeGuestFilterCount =
    (categoryFilter !== 'ALL' ? 1 : 0)
    + (dietFilter !== 'ALL' ? 1 : 0)
    + (checkinFilter !== 'ALL' ? 1 : 0)
    + Object.values(customFilters).filter((v) => v && v !== 'ALL' && v.trim() !== '').length;

  const resetGuestFilters = () => {
    setSearchQuery('');
    setRsvpFilter('ALL');
    setCategoryFilter('ALL');
    setDietFilter('ALL');
    setCheckinFilter('ALL');
    setCustomFilters({});
  };

  useEffect(() => {
    setGuestsListPage(1);
  }, [searchQuery, rsvpFilter, categoryFilter, dietFilter, checkinFilter, customFilters, guestSort]);

  useEffect(() => {
    setEventsListPage(1);
  }, [events.length]);

  // Compte protocole : toujours en desk (URL canonique avec mode=protocol)
  useEffect(() => {
    if (!isProtocolOnly) return;
    if (modeParam === 'protocol') return;
    if (eventIdFromRoute) {
      router.replace(eventDashboardHref(eventIdFromRoute, {
        tab: tabParam === 'tasks' ? 'tasks' : tabParam === 'ticketing' ? 'ticketing' : 'protocol',
        protocol: true,
      }), { scroll: false });
      return;
    }
    const view = viewParam === 'tasks' ? 'tasks' : 'events';
    router.replace(eventsListHref(true, view), { scroll: false });
  }, [isProtocolOnly, modeParam, viewParam, tabParam, eventIdFromRoute, router]);

  const listView: 'events' | 'tasks' = viewParam === 'tasks' ? 'tasks' : 'events';

  const setListView = useCallback(
    (view: 'events' | 'tasks') => {
      router.replace(eventsListHref(protocolDesk, view), { scroll: false });
    },
    [protocolDesk, router],
  );

  useEffect(() => {
    if (!protocolDesk || !selectedEvent) return;
    setActiveTab(tabParam === 'tasks' ? 'tasks' : tabParam === 'ticketing' ? 'ticketing' : 'protocol');
  }, [protocolDesk, selectedEvent?.id, tabParam]);

  // Fermeture des modales à la touche Échap pour l'accessibilité
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedGuestDetails) setSelectedGuestDetails(null);
        else if (sharingGuest) setSharingGuest(null);
        else if (showBroadcastModal) {
          setShowBroadcastModal(false);
          setBroadcastResults(null);
          setBroadcastMessage('');
          setBroadcastSummary(null);
        } else if (showBulkInviteModal) setShowBulkInviteModal(false);
        else if (showImportModal) {
          setShowImportModal(false);
          setParsedPreview(null);
          setImportText('');
        } else if (showGuestModal) {
          setShowGuestModal(false);
          setEditingGuestId(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedGuestDetails, sharingGuest, showBroadcastModal, showBulkInviteModal, showImportModal, showGuestModal]);

  useEffect(() => {
    if (protocolDesk) return;
    let cancelled = false;
    api
      .get('/events/tasks/inbox')
      .then((data: unknown) => {
        if (cancelled) return;
        const rows = (data as { tasks?: EventTaskItem[] })?.tasks;
        setOpenTasksCount(Array.isArray(rows) ? rows.filter((t) => isOpenEventTask(t.status)).length : 0);
      })
      .catch(() => {
        if (!cancelled) setOpenTasksCount(null);
      });
    return () => {
      cancelled = true;
    };
  }, [protocolDesk]);


  const fmtDay = (key: string) => new Date(`${key}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  const eventDateChipValue = eventWhen === 'custom'
    ? eventFrom && eventTo ? `${fmtDay(eventFrom)} → ${fmtDay(eventTo)}` : eventFrom ? `Dès le ${fmtDay(eventFrom)}` : eventTo ? `Jusqu'au ${fmtDay(eventTo)}` : 'Période'
    : eventWhen ? EVENT_DATE_FILTER_LABELS[eventWhen] : '';
  const filteredEventsList = events.filter((event) => {
    const q = eventSearch.trim().toLowerCase();
    const matchesSearch = !q
      || event.title.toLowerCase().includes(q)
      || (event.location || '').toLowerCase().includes(q)
      || (event.commune || '').toLowerCase().includes(q)
      || (event.neighborhood || '').toLowerCase().includes(q)
      || (event.city || '').toLowerCase().includes(q)
      || (event.room?.name || '').toLowerCase().includes(q);
    const matchesWhen = matchesEventDateFilter(event.date, eventWhen, { from: eventFrom, to: eventTo });
    const matchesVisibility = eventVisibility === 'all'
      || (eventVisibility === 'public' && Boolean(event.isPublic))
      || (eventVisibility === 'private' && !event.isPublic);
    const paid = Boolean(event.ticketingEnabled && event.ticketPriceFc != null && event.ticketPriceFc > 0);
    const matchesEntry = !eventEntry
      || (eventEntry === 'paid' && paid)
      || (eventEntry === 'free' && !paid);
    return matchesSearch && matchesWhen && matchesVisibility && matchesEntry;
  }).sort(eventSort === 'name' ? compareEventsByTitle : eventSort === 'farthest' ? compareEventsFarthest : compareEventsByDate);
  // Cinéma : une carte par film, ses séances en boutons d'heure, au lieu d'une carte par séance.
  const groupedEventsList = useMemo(() => groupFilmSessions(filteredEventsList), [filteredEventsList]);
  // Compteur de l'onglet : une carte par film, comme dans la liste.
  const eventCardsCount = useMemo(() => groupFilmSessions(events).length, [events]);
  const filmSessionsShown = filteredEventsList.filter((e) => e.filmId).length;
  const paginatedEventsList = usePaginateItems(groupedEventsList, eventsListPage, eventsPageSize);
  const sortedFilteredGuests = useMemo(() => {
    const rsvpOrder: Record<string, number> = { PENDING: 0, ACCEPTED: 1, DECLINED: 2 };
    const byName = (a: GuestItem, b: GuestItem) =>
      `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`, 'fr', { sensitivity: 'base' });
    const list = [...filteredGuests];
    list.sort((a, b) => {
      if (guestSort === 'lastName') {
        return `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`, 'fr', { sensitivity: 'base' });
      }
      if (guestSort === 'rsvp') return (rsvpOrder[a.rsvp] ?? 0) - (rsvpOrder[b.rsvp] ?? 0) || byName(a, b);
      if (guestSort === 'category') {
        return (a.category || 'Général').localeCompare(b.category || 'Général', 'fr', { sensitivity: 'base' }) || byName(a, b);
      }
      return byName(a, b);
    });
    return list;
  }, [filteredGuests, guestSort]);
  const paginatedGuestsList = usePaginateItems(sortedFilteredGuests, guestsListPage, guestsPageSize);

  const isAllFilteredSelected = filteredGuests.length > 0 && filteredGuests.every(g => selectedGuestIds.includes(g.id));

  const eventWorkflow = useMemo(
    () =>
      computeEventWorkflowState({
        guests,
        invitations,
        tablePlan: selectedEvent?.tablePlan,
        eventDate: selectedEvent?.date,
        isProtocolOnly,
        protocolDesk,
        guestGuidelines: selectedEvent?.guestGuidelines ?? guestGuidelines,
        feedPostCount: selectedEvent?.feedPostCount ?? 0,
        hasPrepShortlist: hasEventPrepShortlist(parseEventPrep(selectedEvent?.eventPrep)),
        prepSummary: eventPrepSummary(parseEventPrep(selectedEvent?.eventPrep)),
      }),
    [guests, invitations, selectedEvent?.tablePlan, selectedEvent?.date, selectedEvent?.guestGuidelines, selectedEvent?.feedPostCount, selectedEvent?.eventPrep, guestGuidelines, isProtocolOnly, protocolDesk],
  );

  /** En desk protocole, Accueil / Billetterie / Tâches sont valides. */
  const deskTab: EventWorkspaceTab =
    protocolDesk && selectedEvent
      ? activeTab === 'tasks'
        ? 'tasks'
        : activeTab === 'ticketing'
          ? 'ticketing'
          : 'protocol'
      : activeTab;

  const broadcastConfirmInvite = invitations.find((invite) => invite.id === broadcastConfirmInviteId) || null;
  const broadcastAudience = useMemo(
    () => (broadcastConfirmInvite ? summarizeSendAudience(guests, effectiveInviteChannel(broadcastConfirmInvite.channel)) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [broadcastConfirmInvite, guests, allowedInviteMethods],
  );
  const bulkAudience = useMemo(
    () => summarizeSendAudience(
      guests.filter((guest) => selectedGuestIds.includes(guest.id)),
      effectiveInviteChannel(bulkSelectedChannel),
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [guests, selectedGuestIds, bulkSelectedChannel, allowedInviteMethods],
  );

  const handleWorkflowNavigate = useCallback((tab: EventWorkflowTab) => {
    if (!isEventWorkspaceTab(tab)) return;
    if (protocolDesk && tab !== 'protocol' && tab !== 'tasks' && tab !== 'ticketing') return;
    setActiveTab(tab);
    if (eventIdFromRoute) {
      router.replace(eventDashboardHref(eventIdFromRoute, { tab, protocol: protocolDesk }), { scroll: false });
    }
  }, [eventIdFromRoute, protocolDesk, router]);

  /** Particulier (B2C) : événements privés uniquement, donc jamais de billetterie. */
  const isPersonalOrganizer =
    isB2cPlanId(tenant?.plan || '') || isB2cPlanId(tenant?.pendingPlan || '') || planFeatures?.audience === 'B2C';
  const ticketingRelevant = Boolean(
    !isPersonalOrganizer && (selectedEvent?.isPublic || selectedEvent?.ticketingEnabled),
  );

  /** Compteurs affichés dans les onglets de l’événement (seul endroit où ces chiffres apparaissent en en-tête). */
  const eventTabBadges = useMemo(() => {
    if (!selectedEvent) return {};
    const badges: Partial<Record<EventWorkflowTab, string | number>> = {};
    if (guests.length > 0) {
      badges.guests = guests.length;
      const seatable = guests.filter((g) => g.rsvp !== 'DECLINED').length;
      badges.tablePlan = `${countAssignedGuests(selectedEvent.tablePlan, guests)}/${seatable}`;
    }
    if (ticketingRelevant && selectedEvent.ticketingEnabled) {
      badges.ticketing = `${selectedEvent.ticketsSold ?? 0}${selectedEvent.ticketsTotal ? `/${selectedEvent.ticketsTotal}` : ''}`;
    }
    return badges;
  }, [selectedEvent, guests, ticketingRelevant]);

  /** Onglets sans objet pour cet événement. */
  const eventHiddenTabs = useMemo(() => {
    const hidden: EventWorkflowTab[] = [];
    if (!ticketingRelevant) hidden.push('ticketing');
    // Le rapport des dons (noms, montants) est réservé aux gestionnaires, pas à l'accueil.
    if (!selectedEvent?.donations?.enabled || protocolDesk) hidden.push('donations');
    return hidden;
  }, [ticketingRelevant, selectedEvent?.donations?.enabled, protocolDesk]);

  /** Sans onglet demandé dans l’URL, l’événement s’ouvre sur la vue d’ensemble. */
  const autoTabEventIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (protocolDesk || isProtocolOnly || tabParam || !selectedEvent) return;
    if (autoTabEventIdRef.current === selectedEvent.id) return;
    autoTabEventIdRef.current = selectedEvent.id;
    setActiveTab('overview');
  }, [protocolDesk, isProtocolOnly, tabParam, selectedEvent]);

  const handleWorkflowAction = useCallback((stepId: string) => {
    switch (stepId) {
      case 'event':
        if (selectedEvent) {
          setEventFormTarget(selectedEvent);
          setShowEventModal(true);
        }
        break;
      case 'guests':
        if (guests.length === 0) setShowGuestModal(true);
        break;
      case 'invitation':
        if (invitations.length === 0) {
          setEditingInviteId(null);
          setInviteSubject('');
          setInviteBody('');
          setInviteWhatsAppBody('');
          setSelectedTemplateId('');
          setInviteChannel('EMAIL');
          setShowInviteModal(true);
        }
        break;
      default:
        break;
    }
  }, [guests.length, invitations.length, selectedEvent]);

  useEffect(() => {
    if (guests.length === 0) return;
    try {
      const raw = localStorage.getItem('em-getting-started');
      const flow = raw ? JSON.parse(raw) : {};
      if (!flow.guestsDone) {
        localStorage.setItem('em-getting-started', JSON.stringify({ ...flow, guestsDone: true }));
      }
    } catch {
      /* ignore */
    }
  }, [guests.length]);

  useEffect(() => {
    const sent = guests.some((g) => g.preferences?.invitationSentAt);
    if (!sent) return;
    try {
      const raw = localStorage.getItem('em-getting-started');
      const flow = raw ? JSON.parse(raw) : {};
      if (!flow.inviteDone) {
        localStorage.setItem('em-getting-started', JSON.stringify({ ...flow, inviteDone: true }));
      }
    } catch {
      /* ignore */
    }
  }, [guests]);

  const refreshGuests = useCallback(async () => {
    if (!selectedEvent) return;
    try {
      const guestsData = await api.get(`/events/${selectedEvent.id}/guests`);
      setGuests(guestsData);
    } catch {
      /* ignore refresh errors */
    }
  }, [selectedEvent]);

  // Temps réel : réponses à l'invitation, billets vendus, arrivées validées à l'accueil
  // ou invités ajoutés par un collègue apparaissent sans recharger la page.
  useRealtimeRefresh(
    (message) => isEventChange(message, selectedEvent?.id, ['guests', 'protocol', 'tickets', 'donations']),
    refreshGuests,
    { eventId: selectedEvent?.id ?? null, debounceMs: 1_000 },
  );

  const loadEvents = async () => {
    try {
      if (user?.role === 'SUPER_ADMIN') {
        setEvents([]);
      } else {
        // scope=all : toutes les séances de cinéma, pas seulement celles d'aujourd'hui et demain.
        const data = await api.get('/events?scope=all');
        setEvents(Array.isArray(data) ? data : data.events || []);
      }
    } catch (err: any) {
      setError(err.message || 'Erreur lors du chargement des événements');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) {
      loadEvents();
    }
  }, [user]);

  // Fiche créée, modifiée ou supprimée par un collègue : la liste des événements suit.
  useRealtimeRefresh(
    (message) => message.type === 'event.changed' && message.data.kind === 'event',
    () => loadEvents(),
    { enabled: Boolean(user) && user?.role !== 'SUPER_ADMIN', debounceMs: 1_000 },
  );

  const resetEventForm = () => {
    setEventFormTarget(null);
  };

  const openCreateEventModal = () => {
    if (eventsAtLimit) {
      setError(getQuotaActionMessage('events', planQuota, planLabel));
      return;
    }
    setEventFormTarget(null);
    setEventFormError('');
    setShowEventModal(true);
  };

  useEffect(() => {
    if (searchParams.get('create') !== '1') return;
    openCreateEventModal();
    const next = new URLSearchParams(searchParams.toString());
    next.delete('create');
    const qs = next.toString();
    router.replace(qs ? `/dashboard/events?${qs}` : '/dashboard/events', { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const defaultRsvpInviteBody = (title: string) =>
    `Bonjour {{firstName}},

Vous êtes invité(e) à ${title}.

Rendez-vous le {{date}} à {{location}}.

Merci de confirmer votre présence :
{{rsvpLink}}`;

  const syncEventRsvpForm = async (eventId: string, templateId: string, title: string) => {
    if (!templateId) return;
    const invites = await api.get(`/events/${eventId}/invitations`);
    const list = Array.isArray(invites) ? invites : [];
    const first = list[0] as InvitationItem | undefined;
    const payload = {
      templateId,
      subject: first?.subject || `Invitation : ${title}`,
      body: first?.body || defaultRsvpInviteBody(title),
      channel: first?.channel || 'EMAIL',
      whatsappBody: first?.whatsappBody || undefined,
    };
    if (first?.id) {
      await api.put(`/events/${eventId}/invitations/${first.id}`, payload);
    } else {
      await api.post(`/events/${eventId}/invitations`, payload);
    }
  };

  const openEventTablePlan = async (event: EventItem) => {
    setShowEventModal(false);
    router.push(eventDashboardHref(event.id, { tab: 'tablePlan', protocol: protocolDesk }));
  };

  useEffect(() => {
    if (!showEventModal && activeTab !== 'invitations') return;
    let cancelled = false;
    (async () => {
      try {
        const templatesData = await api.get('/templates');
        // Un brouillon n’est pas utilisable pour une invitation tant qu’il n’est pas publié.
        if (!cancelled) {
          setTemplates(
            Array.isArray(templatesData)
              ? templatesData.filter((t: { isDraft?: boolean }) => !t.isDraft)
              : [],
          );
        }
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [showEventModal, activeTab]);

  const openAddGuestModal = () => {
    if (guestsAtLimit && !editingGuestId) {
      setError(getQuotaActionMessage('guests', planQuota, planLabel));
      return;
    }
    setEditingGuestId(null);
    setGuestFirstName('');
    setGuestLastName('');
    setGuestEmail('');
    setGuestPhoneCountryCode(DEFAULT_PHONE_COUNTRY_CODE);
    setGuestPhoneNational('');
    setGuestPreferences('');
    setGuestAllergies('');
    setGuestSpecialMeal('none');
    setGuestRsvp('PENDING');
    setGuestCategory('Famille');
    setGuestModalError('');
    setShowGuestModal(true);
  };

  useEffect(() => {
    if (!showEventModal || user?.role !== 'USER') return;

    async function loadRooms() {
      setLoadingRooms(true);
      try {
        const data = await api.get('/rooms');
        setOrgRooms(data.rooms || []);
      } catch {
        setOrgRooms([]);
      } finally {
        setLoadingRooms(false);
      }
    }

    loadRooms();
  }, [showEventModal, user?.role]);

  const handleCreateOrUpdateEvent = async (form: EventConfigPayload) => {
    setError('');
    setSuccess('');
    setEventFormError('');

    setSavingEvent(true);
    try {
      const editingEventId = eventFormTarget?.id ?? null;
      const payload = {
        title: form.title,
        description: form.description,
        date: form.date,
        location: form.location,
        city: form.city,
        commune: form.commune,
        neighborhood: form.neighborhood,
        reminderFrequency: form.reminderFrequency,
        latitude: form.latitude,
        longitude: form.longitude,
        roomId: form.roomId,
        venueSlug: form.venueSlug,
        isPublic: form.isPublic,
        ticketingEnabled: form.ticketingEnabled,
        ticketPriceFc: form.ticketPriceFc,
        ticketPricingMode: form.ticketPricingMode,
        pricingZones: form.pricingZones,
        ticketsTotal: form.ticketsTotal,
        ticketsPerBuyerLimit: form.ticketsPerBuyerLimit,
        seatSelectionEnabled: form.seatSelectionEnabled,
        tablePlan: form.tablePlan,
        eventProgram: form.eventProgram,
        photos: form.photos,
        guestGuidelines: form.guestGuidelines,
        eventKind: form.eventKind,
        clientName: form.clientName,
        endsAt: form.endsAt,
        estimatedGuests: form.estimatedGuests,
        dayOfContactName: form.dayOfContactName,
        dayOfContactPhone: form.dayOfContactPhone,
        donations: form.donations,
        // Devise imposée (CDF, USD ou libre) : sans elle, le choix du formulaire n'était jamais enregistré.
        currency: form.currency,
        acceptCollectionTerms: form.acceptCollectionTerms,
        payoutPhone: form.payoutPhone,
        payoutHolderName: form.payoutHolderName,
        notificationSettings: form.notificationSettings,
      };

      if (editingEventId) {
        const savedEvent: EventItem = await api.put(`/events/${editingEventId}`, payload);
        if (form.formTemplateId) {
          await syncEventRsvpForm(savedEvent.id, form.formTemplateId, form.title);
        }
        setSuccess('Événement mis à jour avec succès !');
        if (selectedEvent?.id === editingEventId) {
          setSelectedEvent((prev) => (prev ? { ...prev, ...savedEvent } : prev));
          setGuestGuidelines(normalizeGuestGuidelines(savedEvent.guestGuidelines));
        }
        if (form.openTablePlanAfterSave) {
          setShowEventModal(false);
          resetEventForm();
          loadEvents();
          await openEventTablePlan(savedEvent);
          return;
        }
      } else {
        const savedEvent: EventItem = await api.post('/events', {
          ...payload,
          importRoomLayout: form.importRoomLayout,
          ...(form.roomLayoutId ? { roomLayoutId: form.roomLayoutId } : {}),
        });
        if (form.formTemplateId) {
          await syncEventRsvpForm(savedEvent.id, form.formTemplateId, form.title);
        }
        const importedPlan = savedEvent.tablePlan?.tables?.length;
        setSuccess(
          importedPlan
            ? 'Événement créé et plan de table importé depuis la salle.'
            : form.formTemplateId
              ? 'Événement créé avec le formulaire de réponse.'
              : 'Événement créé avec succès !'
        );
        if (form.openTablePlanAfterSave) {
          setShowEventModal(false);
          resetEventForm();
          loadEvents();
          await openEventTablePlan(savedEvent);
          return;
        }
        resetEventForm();
        setShowEventModal(false);
        loadEvents();
        router.push(eventDashboardHref(savedEvent.id, { tab: protocolDesk ? 'protocol' : undefined, protocol: protocolDesk }));
        return;
      }

      resetEventForm();
      setShowEventModal(false);
      loadEvents();
    } catch (err: any) {
      // Le formulaire reste ouvert : l’erreur doit s’afficher dedans, pas derrière la fenêtre.
      setEventFormError(err.message || "Erreur d'enregistrement de l'événement");
    } finally {
      setSavingEvent(false);
    }
  };

  const handleEditEventClick = (event: EventItem) => {
    setEventFormTarget(event);
    setEventFormError('');
    setShowEventModal(true);
    void api.get(`/events/${event.id}`).then((detail: EventItem) => {
      setEventFormTarget(detail);
    }).catch(() => {
      /* le formulaire s’ouvre déjà avec la fiche liste */
    });
  };

  const handleDeleteEvent = async (id: string) => {
    try {
      await api.delete(`/events/${id}`);
      setEvents(events.filter(e => e.id !== id));
      if (selectedEvent?.id === id) {
        router.push(eventsListHref(protocolDesk));
      }
      setSuccess('Événement supprimé.');
    } catch (err: any) {
      setError(err.message || 'Erreur de suppression');
    }
  };

  const requestDeleteEvent = (id: string) => {
    setPendingDestructive({ type: 'event', id });
  };

  const handleSaveTablePlan = async (newTablePlan: any) => {
    if (!selectedEvent) return;
    try {
      const updatedEvent = await api.put(`/events/${selectedEvent.id}`, {
        tablePlan: newTablePlan,
      });
      setSelectedEvent(updatedEvent);
      setEvents(events.map(e => e.id === selectedEvent.id ? updatedEvent : e));
      const notified = updatedEvent.assignmentNotifications?.notified ?? 0;
      const skippedReason = updatedEvent.assignmentNotifications?.skippedReason as string | undefined;

      if (skippedReason === 'forfait') {
        setSuccess(
          'Plan de table enregistré. Les notifications de placement ne sont pas incluses dans votre forfait actuel.',
        );
      } else if (updatedEvent.assignmentNotifications?.queued) {
        const pending = updatedEvent.assignmentNotifications?.pendingCount ?? 0;
        setSuccess(
          pending > 0
            ? `Plan enregistré. ${pending} notification${pending > 1 ? 's' : ''} de placement partent en arrière-plan.`
            : 'Plan enregistré. Les notifications de placement partent en arrière-plan.',
        );
      } else if (notified > 0) {
        if (planFeatures?.seatNotifications) {
          setSuccess(
            `Plan enregistré. ${notified} invité${notified > 1 ? 's' : ''} notifié${notified > 1 ? 's' : ''} (table, siège et voisins). Les invités déjà confirmés reçoivent aussi le PDF et le GPS.`,
          );
        } else {
          setSuccess(
            `Plan enregistré. ${notified} invité${notified > 1 ? 's' : ''} notifié${notified > 1 ? 's' : ''} (table, siège et voisins).`,
          );
        }
      } else {
        setSuccess('Plan de table enregistré.');
      }
    } catch (err: any) {
      console.error('Erreur lors de la sauvegarde du plan de table:', err);
      throw err;
    }
  };

  const runImportRoomLayout = async (
    replaceExisting: boolean,
    preserveAssignments = true,
    layout: { id: string; name: string } | null = chosenLayout,
  ): Promise<boolean> => {
    if (!selectedEvent) return false;
    // Salle d'une autre organisation (reprise depuis le catalogue) : son plan public se recharge par sa fiche.
    const venuePlan = selectedEvent.roomId ? null : readEventVenuePlan(selectedEvent.eventPrep);
    if (!selectedEvent.roomId && !venuePlan) {
      setError('Aucune salle n’est liée à cet événement. Choisissez-en une dans Modifier › Lieu pour importer son plan.');
      return false;
    }
    setImportingLayout(true);
    setError('');
    try {
      const updatedEvent = venuePlan
        ? await api.post(`/events/${selectedEvent.id}/import-venue-layout`, {
            slug: venuePlan.slug,
            layoutId: venuePlan.layoutId,
            replaceExisting: replaceExisting || preserveAssignments,
            preserveAssignments,
          })
        : await api.post(`/events/${selectedEvent.id}/import-room-layout`, {
            replaceExisting: replaceExisting || preserveAssignments,
            preserveAssignments,
            ...(layout ? { layoutId: layout.id } : {}),
          });
      setSelectedEvent(updatedEvent);
      setEvents(events.map((e) => (e.id === selectedEvent.id ? updatedEvent : e)));
      const what = venuePlan
        ? `Plan de « ${venuePlan.name} » importé`
        : layout
          ? `Disposition « ${layout.name} » importée`
          : 'Plan importé depuis la salle';
      setSuccess(preserveAssignments ? `${what} (places conservées).` : `${what}.`);
      return true;
    } catch (err: any) {
      if (err.message?.includes('existe déjà') || err.hasExistingPlan) {
        setPendingDestructive({ type: 'layout', mode: 'exists' });
      } else {
        setError(err.message || 'Impossible d\'importer le plan de la salle.');
      }
      return false;
    } finally {
      setImportingLayout(false);
    }
  };

  const handleImportRoomLayout = async (replaceExisting: boolean, preserveAssignments = true) => {
    if (!selectedEvent) return;
    // L'organisateur choisit d'abord la disposition de la salle à importer (principale ou enregistrée).
    if (selectedEvent.roomId) {
      setLayoutPickerOpen(true);
      return;
    }
    if (replaceExisting && !preserveAssignments) {
      setPendingDestructive({ type: 'layout', mode: 'replace' });
      return;
    }
    if (replaceExisting && preserveAssignments) {
      setPendingDestructive({ type: 'layout', mode: 'update' });
      return;
    }
    await runImportRoomLayout(replaceExisting, preserveAssignments);
  };

  const selectedRoomHasLayout = Boolean(
    selectedEvent?.room?.layoutBlueprint &&
    typeof selectedEvent.room.layoutBlueprint === 'object' &&
    (selectedEvent.room.layoutBlueprint as { furniture?: unknown[] }).furniture?.length
  );

  // Manage Event Details
  const handleManageEvent = async (event: EventItem) => {
    setSelectedEvent(event);
    setGuestGuidelines(normalizeGuestGuidelines(event.guestGuidelines));
    setEventRsvpFields(parseEventRsvpForm(event.rsvpForm).length ? parseEventRsvpForm(event.rsvpForm) : createMandatoryRsvpFields());
    setLoadingEventDetail(true);
    setError('');
    setSuccess('');
    try {
      const [detail, guestsData, invitesData] = await Promise.all([
        api.get(`/events/${event.id}`) as Promise<EventItem>,
        api.get(`/events/${event.id}/guests`),
        api.get(`/events/${event.id}/invitations`).catch(() => []),
      ]);
      setSelectedEvent(detail);
      setGuestGuidelines(normalizeGuestGuidelines(detail.guestGuidelines));
      setEventRsvpFields(
        parseEventRsvpForm(detail.rsvpForm).length
          ? parseEventRsvpForm(detail.rsvpForm)
          : createMandatoryRsvpFields(),
      );
      setGuests(Array.isArray(guestsData) ? guestsData : []);
      setInvitations(Array.isArray(invitesData) ? invitesData : []);
    } catch (err: any) {
      setError('Erreur lors du chargement des invités.');
    } finally {
      setLoadingEventDetail(false);
    }
  };

  useEffect(() => {
    const tab = tabParam;
    if (!isEventWorkspaceTab(tab)) return;
    if (protocolDesk && tab !== 'protocol' && tab !== 'tasks' && tab !== 'ticketing') {
      setActiveTab('protocol');
      return;
    }
    setActiveTab(tab);
  }, [tabParam, protocolDesk]);

  useEffect(() => {
    if (!eventIdFromRoute) {
      setSelectedEvent(null);
      return;
    }
    if (selectedEvent?.id === eventIdFromRoute) return;

    const found = events.find((item) => item.id === eventIdFromRoute);
    if (found) {
      void handleManageEvent(found);
      return;
    }
    if (loading && events.length === 0) return;

    let cancelled = false;
    (async () => {
      try {
        const ev = (await api.get(`/events/${eventIdFromRoute}`)) as EventItem;
        if (cancelled) return;
        setEvents((prev) => (prev.some((item) => item.id === ev.id) ? prev : [ev, ...prev]));
        await handleManageEvent(ev);
      } catch {
        if (!cancelled) {
          setError('Événement introuvable.');
          router.replace(eventsListHref(protocolDesk));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [eventIdFromRoute, events, loading]);

  const handleSaveGuestGuidelines = async () => {
    if (!selectedEvent) return;
    setSavingGuidelines(true);
    setError('');
    try {
      const updatedEvent = await api.put(`/events/${selectedEvent.id}`, {
        guestGuidelines,
      });
      setSelectedEvent((prev) => (prev ? { ...prev, ...updatedEvent } : prev));
      setEvents((prev) => prev.map((e) => (e.id === selectedEvent.id ? { ...e, ...updatedEvent } : e)));
      setSuccess('Infos invités enregistrées.');
    } catch (err: any) {
      setError(err.message || 'Erreur lors de l\'enregistrement des infos invités.');
    } finally {
      setSavingGuidelines(false);
    }
  };

  const handleSaveEventRsvpForm = async () => {
    if (!selectedEvent) return;
    setSavingRsvpForm(true);
    setError('');
    try {
      const fields = parseEventRsvpForm(eventRsvpFields);
      const updatedEvent = await api.put(`/events/${selectedEvent.id}`, {
        rsvpForm: { fields },
      });
      setSelectedEvent((prev) => (prev ? { ...prev, ...updatedEvent } : prev));
      setEvents((prev) => prev.map((e) => (e.id === selectedEvent.id ? { ...e, ...updatedEvent } : e)));
      setEventRsvpFields(fields);
      setSuccess('Formulaire de réponse enregistré.');
    } catch (err: any) {
      setError(err.message || 'Erreur lors de l\'enregistrement du formulaire de réponse.');
    } finally {
      setSavingRsvpForm(false);
    }
  };

  // Create or Update Guest
  const handleAddGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent) return;
    setError('');
    setGuestModalError('');
    setSavingGuest(true);

    try {
      const e164 = composeE164(guestPhoneCountryCode, guestPhoneNational) || undefined;
      const resolvedEmail = resolveGuestFormEmail(guestEmail, e164);
      if (!resolvedEmail) {
        setGuestModalError(guestEmail.trim()
          ? `Adresse e-mail invalide. Laissez vide si vous n’avez que le ${messaging.whatsapp ? 'WhatsApp' : 'téléphone'}.`
          : `Indiquez un e-mail ou un numéro ${messaging.whatsapp ? 'WhatsApp' : 'de téléphone'}.`);
        setSavingGuest(false);
        return;
      }
      const payload = {
        firstName: guestFirstName,
        lastName: guestLastName,
        email: isRealGuestEmail(guestEmail) ? guestEmail.trim() : '',
        category: guestCategory,
        rsvp: guestRsvp,
        phone: e164,
        phoneCountryCode: guestPhoneCountryCode,
        nationalNumber: guestPhoneNational,
        preferences: {
          notes: guestPrefs.trim() || undefined,
          allergies: guestAllergies.trim() || undefined,
          specialMeal: guestSpecialMeal || 'none',
          phone: e164,
        },
      };

      if (editingGuestId) {
        const updatedGuest = await api.put(`/events/${selectedEvent.id}/guests/${editingGuestId}`, payload);
        setGuests(guests.map(g => g.id === editingGuestId ? updatedGuest : g));
        setSuccess('Invité mis à jour avec succès !');
      } else {
        const newGuest = await api.post(`/events/${selectedEvent.id}/guests`, payload);
        setGuests([...guests, newGuest]);
        setSuccess('Invité ajouté avec succès !');
      }

      setGuestFirstName('');
      setGuestLastName('');
      setGuestEmail('');
      setGuestPhoneCountryCode(DEFAULT_PHONE_COUNTRY_CODE);
      setGuestPhoneNational('');
      setGuestPreferences('');
      setGuestAllergies('');
      setGuestSpecialMeal('none');
      setGuestRsvp('PENDING');
      setEditingGuestId(null);
      setShowGuestModal(false);
    } catch (err: any) {
      setGuestModalError(err.message || "Erreur lors de l'enregistrement de l'invité");
    } finally {
      setSavingGuest(false);
    }
  };

  const handleEditGuestClick = (guest: GuestItem) => {
    setGuestModalError('');
    setEditingGuestId(guest.id);
    setGuestFirstName(guest.firstName);
    setGuestLastName(guest.lastName);
    setGuestEmail(isPlaceholderGuestEmail(guest.email) ? '' : guest.email);
    setGuestCategory(guest.category || 'Famille');

    let notes = '';
    let allergies = '';
    let specialMeal = 'none';
    if (guest.preferences && typeof guest.preferences === 'object') {
      const prefs = guest.preferences as { notes?: string; phone?: string; allergies?: string; specialMeal?: string };
      notes = prefs.notes || '';
      allergies = prefs.allergies || '';
      specialMeal = prefs.specialMeal || 'none';
    }
    const parts = parseStoredPhone(
      guest.phone || (guest.preferences as { phone?: string } | undefined)?.phone,
      guest.phoneCountryCode,
    );
    setGuestPhoneCountryCode(parts.countryCode);
    setGuestPhoneNational(parts.national);
    setGuestPreferences(notes);
    setGuestAllergies(allergies);
    setGuestSpecialMeal(specialMeal);
    setGuestRsvp((guest.rsvp as 'PENDING' | 'ACCEPTED' | 'DECLINED') || 'PENDING');
    setShowGuestModal(true);
  };

  // Delete Guest
  const handleDeleteGuest = async (guestId: string) => {
    if (!selectedEvent) return;
    try {
      await api.delete(`/events/${selectedEvent.id}/guests/${guestId}`);
      setGuests(guests.filter(g => g.id !== guestId));
      setSuccess('Invité supprimé.');
    } catch (err: any) {
      setError('Erreur de suppression.');
    }
  };

  const requestDeleteGuest = (guestId: string) => {
    setPendingDestructive({ type: 'guest', id: guestId });
  };

  // Export Guests to CSV
  const handleExportGuests = () => {
    if (guests.length === 0) {
      setError('Aucun invité à exporter.');
      return;
    }

    const headers = ["Prénom", "Nom", "Email", "Téléphone", "Catégorie", "Réponse", "Régime", "Allergies", "Notes"];
    const rows = guests.map(g => {
      const phone = g.phone || g.preferences?.phone || g.preferences?.telephone || "";
      const notes = g.preferences?.notes || "";
      const allergies = g.preferences?.allergies || "";
      const meal = specialMealLabel(g.preferences?.specialMeal);
      return [
        g.firstName,
        g.lastName,
        displayGuestEmail(g.email),
        phone,
        g.category || "Général",
        g.rsvp === "ACCEPTED" ? "Accepté" : g.rsvp === "DECLINED" ? "Décliné" : "En attente",
        meal,
        allergies,
        notes
      ];
    });

    const csvContent = [
      headers.join(","),
      ...rows.map(row => row.map(val => `"${String(val).replace(/"/g, '""')}"`).join(","))
    ].join("\n");

    const blob = new Blob([new Uint8Array([0xEF, 0xBB, 0xBF]), csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `invites_${selectedEvent?.title.replace(/\s+/g, '_') || 'evenement'}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Bulk Import Guests (CSV & Excel)
  const handleBulkImport = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedEvent) return;
    setError('');
    setSuccess('');
    setImportingFile(true);

    try {
      let guestsToImport: any[] = [];

      if (importMethod === 'text') {
        if (!importText.trim()) {
          setError('Veuillez saisir du texte CSV valide.');
          setImportingFile(false);
          return;
        }
        // Parse CSV text manually
        const lines = importText.split('\n');
        lines.forEach((line, index) => {
          if (index === 0 && (line.toLowerCase().includes('prénom') || line.toLowerCase().includes('prenom') || line.toLowerCase().includes('email'))) {
            // Skip header
            return;
          }
          const cols = line.split(',').map(c => c.trim());
          const phone = cols[4] || '';
          const email = cols[2] || '';
          if (cols[0] && cols[1] && (email.includes('@') || phone.replace(/\D/g, '').length >= 7)) {
            guestsToImport.push({
              firstName: cols[0],
              lastName: cols[1],
              email: email.includes('@') ? email : '',
              category: cols[3] || 'Général',
              phone,
              specialMeal: cols[5] || 'none',
              allergies: cols[6] || '',
              notes: cols[7] || '',
            });
          }
        });
      } else {
        if (!parsedPreview || parsedPreview.length === 0) {
          setError('Aucune donnée valide à importer.');
          setImportingFile(false);
          return;
        }
        guestsToImport = parsedPreview;
      }

      if (guestsToImport.length === 0) {
        setError('Aucun invité valide trouvé dans le fichier ou le texte.');
        setImportingFile(false);
        return;
      }

      const response = await api.post(`/events/${selectedEvent.id}/guests/import`, { guests: guestsToImport });

      // Refresh guest list
      const updatedGuests = await api.get(`/events/${selectedEvent.id}/guests`);
      setGuests(updatedGuests);

      setImportText('');
      setParsedPreview(null);
      setShowImportModal(false);
      setSuccess(response.message || `${guestsToImport.length} invités importés avec succès !`);
    } catch (err: any) {
      setError(err.message || "Erreur lors de l'importation.");
    } finally {
      setImportingFile(false);
    }
  };

  // Handle Excel or CSV File Selection
  const handleFileChange = (file: File) => {
    if (!file) return;
    setError('');
    setSuccess('');
    setImportingFile(true);

    const reader = new FileReader();
    reader.onload = async (e: ProgressEvent<FileReader>) => {
      try {
        const XLSX = await import('xlsx');
        const data = e.target?.result;
        const workbook = XLSX.read(data, { type: 'binary' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];

        // Convert sheet to JSON array
        const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1 }) as any[][];

        if (jsonData.length < 2) {
          setError("Le fichier semble vide ou ne contient pas d'en-tête.");
          setImportingFile(false);
          return;
        }

        // Find column indices based on header mapping
        const headers = jsonData[0].map(h => h?.toString().toLowerCase().trim() || '');

        const firstNameIdx = headers.findIndex(h => h.includes('prénom') || h.includes('prenom') || h.includes('first') || h.includes('nom1') || h === 'pnom');
        const lastNameIdx = headers.findIndex(h => h.includes('nom') && !h.includes('prénom') && !h.includes('prenom') || h.includes('last') || h === 'name' || h === 'nom2');
        const emailIdx = headers.findIndex(h => h.includes('mail') || h.includes('courriel') || h === 'email');
        const categoryIdx = headers.findIndex(h => h.includes('cat') || h.includes('groupe') || h.includes('type'));
        const phoneIdx = headers.findIndex(h => h.includes('tel') || h.includes('tél') || h.includes('phone') || h.includes('whatsapp') || h.includes('mobile'));
        const notesIdx = headers.findIndex(h => h.includes('note') || h.includes('pref') || h.includes('remarque') || h.includes('commentaire'));
        const allergiesIdx = headers.findIndex(h => h.includes('allerg'));
        const mealIdx = headers.findIndex(h => h.includes('régime') || h.includes('regime') || h.includes('repas') || h.includes('meal') || h.includes('diet'));

        // Fallback to default indices if not found
        const finalFirstNameIdx = firstNameIdx !== -1 ? firstNameIdx : 0;
        const finalLastNameIdx = lastNameIdx !== -1 ? lastNameIdx : 1;
        const finalEmailIdx = emailIdx !== -1 ? emailIdx : 2;
        const finalCategoryIdx = categoryIdx !== -1 ? categoryIdx : 3;
        const finalPhoneIdx = phoneIdx !== -1 ? phoneIdx : 4;
        const finalMealIdx = mealIdx !== -1 ? mealIdx : 5;
        const finalAllergiesIdx = allergiesIdx !== -1 ? allergiesIdx : 6;
        const finalNotesIdx = notesIdx !== -1 ? notesIdx : 7;

        const normalizeMeal = (raw: string) => {
          const v = raw.toLowerCase().trim();
          if (!v || v === 'standard' || v === 'aucun' || v === 'none') return 'none';
          if (v.includes('vegan') || v.includes('végétal')) return 'vegan';
          if (v.includes('végét') || v.includes('veget')) return 'vegetarian';
          if (v.includes('halal')) return 'halal';
          if (v.includes('casher') || v.includes('kosher')) return 'kosher';
          if (['none', 'vegetarian', 'vegan', 'halal', 'kosher'].includes(v)) return v;
          return 'none';
        };

        const guestsList: any[] = [];
        for (let i = 1; i < jsonData.length; i++) {
          const row = jsonData[i];
          if (!row || row.length === 0) continue;

          const email = row[finalEmailIdx]?.toString().trim() || '';
          const firstName = row[finalFirstNameIdx]?.toString().trim() || '';
          const lastName = row[finalLastNameIdx]?.toString().trim() || '';
          const phone = row[finalPhoneIdx]?.toString().trim() || '';

          if (!firstName || !lastName) continue;
          if (!email.includes('@') && phone.replace(/\D/g, '').length < 7) continue;

          guestsList.push({
            firstName,
            lastName,
            email: email.includes('@') ? email : '',
            category: row[finalCategoryIdx]?.toString().trim() || 'Général',
            phone,
            specialMeal: normalizeMeal(row[finalMealIdx]?.toString() || ''),
            allergies: row[finalAllergiesIdx]?.toString().trim() || '',
            notes: row[finalNotesIdx]?.toString().trim() || '',
          });
        }

        if (guestsList.length === 0) {
          setError("Aucun invité valide n'a pu être extrait du fichier.");
        } else {
          setParsedPreview(guestsList);
          setSuccess(`${guestsList.length} invités détectés avec succès. Veuillez vérifier l'aperçu ci-dessous puis valider.`);
        }
      } catch (err: any) {
        setError("Erreur lors de la lecture du fichier : " + err.message);
      } finally {
        setImportingFile(false);
      }
    };

    reader.onerror = () => {
      setError("Erreur lors du chargement du fichier.");
      setImportingFile(false);
    };

    reader.readAsBinaryString(file);
  };

  // Drag & Drop handlers
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      const isExcel = file.name.endsWith('.xlsx') || file.name.endsWith('.xls');
      const isCsv = file.name.endsWith('.csv');

      if (isExcel) {
        setImportImportMethod('excel');
        handleFileChange(file);
      } else if (isCsv) {
        setImportImportMethod('csv');
        handleFileChange(file);
      } else {
        setError("Format de fichier non supporté. Veuillez déposer un fichier .xlsx, .xls ou .csv.");
      }
    }
  };

  // Download Sample Template File
  const downloadSampleTemplate = (type: 'excel' | 'csv') => {
    const headers = ['Prénom', 'Nom', 'Email', 'Catégorie', 'Téléphone', 'Régime', 'Allergies', 'Notes'];
    const sampleRows = [
      ['Jean', 'Kabeya', 'jean.kabeya@gmail.com', 'VIP', '+243812345678', 'halal', '', 'Besoin de transport'],
      ['Sarah', 'Mwamba', 'sarah.m@outlook.com', 'Ami', '+243998765432', 'none', 'Arachides', ''],
      ['Christian', 'Tshilombo', 'c.tshilombo@gmail.com', 'Famille', '', 'vegetarian', 'Gluten', 'Vient avec un accompagnateur'],
    ];

    if (type === 'excel') {
      void (async () => {
        const XLSX = await import('xlsx');
        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.aoa_to_sheet([headers, ...sampleRows]);
        XLSX.utils.book_append_sheet(wb, ws, 'Modèle Invités');
        XLSX.writeFile(wb, 'modele_invites_eventmaster.xlsx');
      })();
    } else {
      const csvContent = [headers.join(','), ...sampleRows.map(row => row.map(val => `"${String(val).replace(/"/g, '""')}"`).join(','))].join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', 'modele_invites_eventmaster.csv');
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  // Create or Update Invitation
  const handleSaveInvitation = async (data: InvitationFormData) => {
    if (!selectedEvent) return;

    const payload = {
      templateId: data.templateId || null,
      subject: data.subject,
      body: channelNeedsEmail(data.channel) ? data.body : (data.body.trim() || data.whatsappBody),
      whatsappBody: channelNeedsWhatsApp(data.channel) ? (data.whatsappBody.trim() || null) : null,
      channel: data.channel,
    };

    if (editingInviteId) {
      const updatedInvite = await api.put(`/events/${selectedEvent.id}/invitations/${editingInviteId}`, payload);
      setInvitations(invitations.map(i => i.id === editingInviteId ? updatedInvite : i));
      setSuccess('Invitation mise à jour avec succès !');
    } else {
      const newInvite = await api.post(`/events/${selectedEvent.id}/invitations`, payload);
      setInvitations([...invitations, newInvite]);
      setSuccess('Invitation configurée avec succès !');
    }

    setEditingInviteId(null);
    setShowInviteModal(false);
  };

  const handleEditInvitationClick = (invite: InvitationItem) => {
    setEditingInviteId(invite.id);
    setInviteSubject(invite.subject);
    setInviteBody(invite.body);
    setInviteWhatsAppBody(invite.whatsappBody || '');
    setSelectedTemplateId(invite.template?.id || '');
    setInviteChannel(invite.channel || 'EMAIL');
    setShowInviteModal(true);
  };

  const openNewInvitationModal = () => {
    setEditingInviteId(null);
    setInviteSubject(selectedEvent?.title ? `Invitation : ${selectedEvent.title}` : '');
    setInviteBody('');
    setInviteWhatsAppBody('');
    setSelectedTemplateId('');
    setInviteChannel(defaultInvitationChannel(allowedInviteMethods) || 'EMAIL');
    setShowInviteModal(true);
  };

  // Delete Invitation
  const handleDeleteInvitation = async (inviteId: string) => {
    if (!selectedEvent) return;
    try {
      await api.delete(`/events/${selectedEvent.id}/invitations/${inviteId}`);
      setInvitations(invitations.filter(i => i.id !== inviteId));
      setSuccess('Invitation supprimée.');
    } catch (err: any) {
      setError('Erreur de suppression.');
    }
  };

  const requestDeleteInvitation = (inviteId: string) => {
    setPendingDestructive({ type: 'invitation', id: inviteId });
  };

  // Simulate Broadcast
  const handleSimulateBroadcast = async (inviteId: string) => {
    if (!selectedEvent) return;
    setError('');
    setSuccess('');
    setBroadcastingInviteId(inviteId);

    try {
      const response = await api.post(`/events/${selectedEvent.id}/invitations/${inviteId}/broadcast`);
      setBroadcastResults(response.results || []);
      setBroadcastMessage(response.message || '');
      setBroadcastSummary(response.summary || null);
      setLastBroadcastInviteId(inviteId);
      setShowBroadcastModal(true);
      await refreshGuests();
    } catch (err: any) {
      setError(err.message || 'Erreur lors de la diffusion.');
    } finally {
      setBroadcastingInviteId(null);
    }
  };

  const handleRetryFailedBroadcast = async () => {
    if (!selectedEvent || !lastBroadcastInviteId || !broadcastResults) return;
    const failedIds = broadcastResults
      .filter((r) => r.status === 'FAILED')
      .map((r) => r.guestId)
      .filter(Boolean);
    if (failedIds.length === 0) return;

    setError('');
    setBroadcastingInviteId(lastBroadcastInviteId);
    try {
      const response = await api.post(
        `/events/${selectedEvent.id}/invitations/${lastBroadcastInviteId}/broadcast`,
        { guestIds: failedIds },
      );
      setBroadcastResults(response.results || []);
      setBroadcastMessage(response.message || '');
      setBroadcastSummary(response.summary || null);
      await refreshGuests();
    } catch (err: any) {
      setError(err.message || 'Erreur lors de la relance des échecs.');
    } finally {
      setBroadcastingInviteId(null);
    }
  };

  // Bulk Send Invitation
  const handleBulkSendInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent || !bulkSelectedInviteId) {
      setError('Veuillez sélectionner une invitation à envoyer.');
      return;
    }
    setError('');
    setSuccess('');
    setIsBulkSending(true);

    try {
      const response = await api.post(`/events/${selectedEvent.id}/invitations/${bulkSelectedInviteId}/broadcast`, {
        guestIds: selectedGuestIds,
        channel: effectiveInviteChannel(bulkSelectedChannel),
      });
      setBroadcastResults(response.results || []);
      setBroadcastMessage(response.message || '');
      setBroadcastSummary(response.summary || null);
      setLastBroadcastInviteId(bulkSelectedInviteId);
      setShowBulkInviteModal(false);
      setShowBroadcastModal(true);
      setSelectedGuestIds([]);
      await refreshGuests();
    } catch (err: any) {
      setError(err.message || "Erreur lors de l'envoi groupé.");
    } finally {
      setIsBulkSending(false);
    }
  };

  const handleCopyLink = (guestId: string, link: string) => {
    navigator.clipboard.writeText(link);
    setCopiedGuestId(guestId);
    setTimeout(() => setCopiedGuestId(null), 2000);
  };

  const getRenderedInvitationBody = (guest: GuestItem, forWhatsApp = false) => {
    if (!invitations || invitations.length === 0) return null;
    const invitation = invitations[0];
    const source = forWhatsApp
      ? resolveWhatsAppInvitationBody(invitation.body || '', invitation.whatsappBody)
      : (invitation.body || '');
    const rsvpLink = guestRsvpUrl(guest.id);

    let body = source;
    body = body.replaceAll('{{firstName}}', guest.firstName || '');
    body = body.replaceAll('{{lastName}}', guest.lastName || '');
    body = body.replaceAll('{{rsvpLink}}', rsvpLink);

    if (selectedEvent) {
      body = body.replaceAll('{{title}}', selectedEvent.title || '');
      body = body.replaceAll('{{description}}', selectedEvent.description || '');
      body = body.replaceAll('{{location}}', selectedEvent.placeLabel || formatEventPlace(selectedEvent) || selectedEvent.location || '');
      const formattedDate = new Date(selectedEvent.date).toLocaleDateString('fr-FR', {
        weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit'
      });
      body = body.replaceAll('{{date}}', formattedDate);
      body = applyInvitationGuidelineVariables(body, selectedEvent.guestGuidelines);
    }
    return body;
  };

  const getWhatsAppShareUrl = (guestName: string, rsvpLink: string, phone?: string | null, customBody?: string | null) => {
    const text = customBody || `Bonjour ${guestName}, vous êtes chaleureusement invité(e) ! Veuillez confirmer votre présence en ouvrant votre invitation personnalisée ici : ${rsvpLink}`;
    if (phone) {
      const cleanPhone = phone.replace(/\D/g, '');
      return `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodeURIComponent(text)}`;
    }
    return `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
  };

  const getXShareUrl = (guestName: string, rsvpLink: string, customBody?: string | null) => {
    const text = customBody || `Bonjour ${guestName}, vous êtes invité(e) ! Confirmez votre présence ici : ${rsvpLink}`;
    return `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
  };

  const getFacebookShareUrl = (rsvpLink: string) => {
    return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(rsvpLink)}`;
  };

  const getGuestRsvpLink = (guestId: string) => guestRsvpUrl(guestId);

  const publicRsvpLink = (link?: string | null, guestId?: string) => {
    if (link) return canonicalShareUrl(link);
    if (guestId) return guestRsvpUrl(guestId);
    return canonicalShareUrl();
  };

  if (user?.role === 'SUPER_ADMIN') {
    return <SuperAdminEventsRedirect />;
  }

  if (loading && eventIdFromRoute && !selectedEvent) {
    return <SkeletonEventDetail />;
  }

  if (loading) {
    return <SkeletonEventsView mode={eventsViewMode} />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      {!selectedEvent ? (
        <>
          <EventsHero
            eyebrow="Gestion d’événements"
            title="Événements"
            subtitle="Planifiez, organisez et suivez tous vos événements en un seul endroit."
          />

          <UnderlineTabs
            value={listView}
            onChange={setListView}
            tabs={[
              { id: 'events', label: 'Événements', icon: Calendar, count: eventCardsCount > 0 ? eventCardsCount : null },
              { id: 'tasks', label: 'Tâches', icon: ClipboardList, count: openTasksCount },
            ]}
            action={
              protocolDesk && !isProtocolOnly ? (
                <Button type="button" size="sm" variant="secondary" onClick={() => router.push('/dashboard/events')}>
                  Quitter le desk
                </Button>
              ) : access?.canCreateEvents && listView === 'events' ? (
                <TicketButton
                  onClick={openCreateEventModal}
                  disabled={eventsAtLimit}
                  title={eventsQuotaMsg || undefined}
                >
                  Nouvel événement
                </TicketButton>
              ) : null
            }
          />
          {eventsAtLimit && listView === 'events' && (
            <PlanLimitCallout kind="events" planQuota={planQuota} planName={planLabel} />
          )}

          {listView === 'tasks' ? (
            <div id="protocol-tasks-inbox">
              {protocolDesk ? <ProtocolTasksInbox protocol /> : <ProtocolTasksInbox protocol={false} />}
            </div>
          ) : (
            <>
              {protocolDesk ? <SharedProtocolEventsStrip /> : null}
              {events.length > 0 && (
                <CatalogueFilterBar
                  search={eventSearch}
                  onSearchChange={(value) => { setEventSearch(value); setEventsListPage(1); }}
                  searchPlaceholder="Rechercher un événement, un lieu, une salle…"
                  view={eventsViewMode}
                  onViewChange={(mode) => {
                    if (mode === 'grid' || mode === 'list') setEventsViewMode(mode);
                  }}
                  hideViewToggle
                  hideShare
                  actions={
                    <>
                      {/* Dates et tri vivent dans « Filtres » : la barre garde la recherche, Filtres et la vue. */}
                      <ViewModeToggle
                        storageKey="em-view-events"
                        value={eventsViewMode}
                        onChange={setEventsViewMode}
                        columns={eventsColumns}
                        onColumnsChange={setEventsColumns}
                      />
                    </>
                  }
                  chips={[
                    ...(eventWhen ? [{ id: 'when', label: 'Dates', value: eventDateChipValue }] : []),
                    ...(eventVisibility !== 'all' ? [{ id: 'visibility', label: 'Visibilité', value: eventVisibility === 'public' ? 'Publics' : 'Privés' }] : []),
                    ...(eventEntry ? [{ id: 'entry', label: 'Entrée', value: eventEntry === 'paid' ? 'Payant' : 'Libre' }] : []),
                    ...(eventSort !== 'nearest' ? [{ id: 'sort', label: 'Tri', value: EVENT_SORT_LABELS[eventSort] }] : []),
                  ] as CatalogueFilterChip[]}
                  onRemoveChip={(id) => {
                    if (id === 'when') { setEventWhen(''); setEventFrom(''); setEventTo(''); }
                    if (id === 'visibility') setEventVisibility('all');
                    if (id === 'entry') setEventEntry('');
                    if (id === 'sort') setEventSort('nearest');
                    setEventsListPage(1);
                  }}
                  onClearChips={() => {
                    setEventSearch('');
                    setEventWhen('');
                    setEventFrom('');
                    setEventTo('');
                    setEventVisibility('all');
                    setEventEntry('');
                    setEventSort('nearest');
                    setEventsListPage(1);
                  }}
                  resultLabel={`${groupedEventsList.length} carte${groupedEventsList.length > 1 ? 's' : ''}${filmSessionsShown > 0 ? ` · dont ${filmSessionsShown} séance${filmSessionsShown > 1 ? 's' : ''} de cinéma` : ''}`}
                  modalTitle="Filtrer les événements"
                  filters={
                    <>
                      <CatalogueFilterField label="Dates" hint="Les séances de cinéma sont filtrées une à une : la carte du film ne garde que celles de la période.">
                        <CatalogueChoicePills
                          options={[
                            { id: '', label: 'Toutes' },
                            ...(Object.keys(EVENT_DATE_FILTER_LABELS) as Array<keyof typeof EVENT_DATE_FILTER_LABELS>).map((id) => ({ id, label: EVENT_DATE_FILTER_LABELS[id] })),
                          ]}
                          value={eventWhen}
                          onChange={(id) => { setEventWhen(isEventDateFilter(id) ? id : ''); setEventsListPage(1); }}
                        />
                        {eventWhen === 'custom' && (
                          <div className="mt-2 grid grid-cols-2 gap-2">
                            <Input
                              type="date"
                              label="Du"
                              value={eventFrom}
                              max={eventTo || undefined}
                              onChange={(e) => { setEventFrom(e.target.value); setEventsListPage(1); }}
                            />
                            <Input
                              type="date"
                              label="Au"
                              value={eventTo}
                              min={eventFrom || undefined}
                              onChange={(e) => { setEventTo(e.target.value); setEventsListPage(1); }}
                            />
                          </div>
                        )}
                      </CatalogueFilterField>
                      <CatalogueFilterField label="Visibilité">
                        <CatalogueChoicePills
                          options={[
                            { id: 'all', label: 'Tous' },
                            { id: 'public', label: 'Publics' },
                            { id: 'private', label: 'Privés' },
                          ]}
                          value={eventVisibility}
                          onChange={(id) => { setEventVisibility((id as 'all' | 'public' | 'private') || 'all'); setEventsListPage(1); }}
                        />
                      </CatalogueFilterField>
                      <CatalogueFilterField label="Trier par">
                        <CatalogueChoicePills
                          options={(Object.keys(EVENT_SORT_LABELS) as Array<keyof typeof EVENT_SORT_LABELS>).map((id) => ({ id, label: EVENT_SORT_LABELS[id] }))}
                          value={eventSort}
                          onChange={(id) => { setEventSort(id in EVENT_SORT_LABELS ? (id as keyof typeof EVENT_SORT_LABELS) : 'nearest'); setEventsListPage(1); }}
                        />
                      </CatalogueFilterField>
                      <CatalogueFilterField label="Entrée" hint="Événements avec billetterie payante, ou entrée libre / inscription.">
                        <CatalogueChoicePills
                          options={EVENT_ENTRY_OPTIONS}
                          value={eventEntry}
                          onChange={(id) => { setEventEntry(id === 'paid' || id === 'free' ? id : ''); setEventsListPage(1); }}
                        />
                      </CatalogueFilterField>
                    </>
                  }
                />
              )}
            </>
          )}
        </>
      ) : (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => router.push(eventsListHref(protocolDesk))}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-foreground transition min-h-11 -ml-1 pl-1 pr-2 touch-manipulation rounded-[var(--radius-button)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden />
            {protocolDesk ? 'Tous les accueils' : 'Tous les événements'}
          </button>
          {/* Un seul bloc : la date en pastille, le titre et le lieu, puis les actions. */}
          <div className="flex flex-col gap-4 rounded-[26px] bg-surface p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_-14px_rgba(16,24,40,0.18)] sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="flex min-w-0 flex-1 items-center gap-4">
              <EventDateTile
                key={selectedEvent.id}
                date={selectedEvent.date}
                photos={selectedEvent.photos}
                kind={selectedEvent.eventKind}
              />
              <div className="min-w-0 flex-1 space-y-1">
                <h1 className="text-xl sm:text-2xl font-semibold text-foreground tracking-tight line-clamp-2 break-words">
                  {selectedEvent.title}
                </h1>
                <p className="flex items-center gap-1.5 text-sm text-foreground/80">
                  <Clock className="w-4 h-4 text-primary shrink-0" aria-hidden />
                  <span className="truncate first-letter:uppercase">
                    {new Date(selectedEvent.date).toLocaleDateString('fr-FR', {
                      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
                    })}
                    {' à '}
                    {new Date(selectedEvent.date).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </p>
                <p className="flex items-center gap-1.5 text-sm text-muted">
                  <MapPin className="w-4 h-4 text-primary shrink-0" aria-hidden />
                  <span className="truncate">{selectedEvent.placeLabel || formatEventPlace(selectedEvent) || selectedEvent.location}</span>
                </p>
                {selectedEvent.room && (
                  <StatusPill tone="slate" className="gap-1.5 max-w-[16rem] truncate">
                    <Building2 className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden />
                    <span className="truncate">{selectedEvent.room.name}</span>
                  </StatusPill>
                )}
              </div>
            </div>
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0 w-full sm:w-auto">
              {protocolDesk && !isProtocolOnly ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => router.push(eventDashboardHref(selectedEvent.id, { tab: 'prep' }))}
                  className="flex-1 sm:flex-initial"
                >
                  Vue complète
                </Button>
              ) : null}
              {!protocolDesk && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => handleEditEventClick(selectedEvent)}
                  leftIcon={<Edit3 className="w-4 h-4" />}
                  className="flex-1 rounded-full px-5 sm:flex-initial"
                >
                  Modifier
                </Button>
              )}
              <OverflowMenu
                align="right"
                triggerLabel="Autres actions"
                triggerClassName="inline-flex items-center justify-center min-h-11 min-w-11 rounded-full border border-border bg-surface text-foreground hover:bg-surface-muted transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                trigger={<MoreHorizontal className="w-5 h-5" aria-hidden />}
                items={[
                  ...(selectedEvent.isPublic && selectedEvent.slug
                    ? [
                        {
                          id: 'public-page',
                          label: 'Page publique',
                          icon: ExternalLink,
                          onSelect: () => {
                            if (typeof window !== 'undefined' && selectedEvent.slug) {
                              window.open(`/marketplace/evenements/${selectedEvent.slug}`, '_blank', 'noreferrer');
                            }
                          },
                        },
                        {
                          id: 'copy-public-link',
                          label: 'Copier le lien',
                          icon: Copy,
                          onSelect: () => {
                            if (typeof window !== 'undefined' && selectedEvent.slug) {
                              const url = `${window.location.origin}/marketplace/evenements/${selectedEvent.slug}`;
                              void navigator.clipboard.writeText(url);
                              setSuccess('Lien de la page publique copié dans le presse-papiers');
                            }
                          },
                        },
                      ]
                    : []),
                  {
                    id: 'refresh',
                    label: 'Actualiser',
                    icon: RefreshCw,
                    disabled: loadingEventDetail,
                    onSelect: () => handleManageEvent(selectedEvent),
                  },
                  ...(!protocolDesk && canManageEvents
                    ? [{
                        id: 'delete',
                        label: 'Supprimer l’événement',
                        icon: Trash2,
                        danger: true,
                        onSelect: () => requestDeleteEvent(selectedEvent.id),
                      }]
                    : []),
                ]}
              />
            </div>
          </div>
        </div>
      )}

      {error && (
        <Alert variant="error">{error}</Alert>
      )}

      {success && (
        <Alert variant="success">{success}</Alert>
      )}

      {/* Event List View */}
      {!selectedEvent && listView === 'events' && (
        <div
          className={
            eventsViewMode === 'grid'
              ? eventsGridClass
              : listStackClass
          }
        >
          {events.length === 0 ? (
            <div className="col-span-full text-center py-14 px-6 bg-surface border border-border rounded-[var(--radius-card)]">
              {protocolDesk ? (
                <>
                  <ScanLine className="w-12 h-12 text-muted mx-auto mb-4 opacity-50" />
                  <h3 className="text-lg font-semibold text-foreground">Aucun événement à accueillir</h3>
                  <p className="text-sm text-muted mt-2 max-w-md mx-auto leading-relaxed">
                    L’organisateur doit d’abord créer un événement et vous y affecter. Revenez ensuite pour scanner les badges.
                  </p>
                </>
              ) : (
                <>
                  <Calendar className="w-12 h-12 text-muted mx-auto mb-4 opacity-50" />
                  <h3 className="text-lg font-semibold text-foreground">Aucun événement</h3>
                  {access?.canCreateEvents && (
                    <div className="mt-6 flex justify-center">
                      <TicketButton
                        onClick={openCreateEventModal}
                        disabled={eventsAtLimit}
                        title={eventsQuotaMsg || undefined}
                      >
                        Créer un événement
                      </TicketButton>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : filteredEventsList.length === 0 ? (
            <div className="col-span-full text-center py-14 px-6 bg-surface border border-border rounded-[var(--radius-card)]">
              <Illustration name="search" className="mx-auto mb-2 w-44" />
              <h3 className="font-semibold text-foreground">Aucun événement ne correspond</h3>
              <p className="text-sm text-muted mt-1">Modifiez la recherche ou les filtres.</p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="mt-4"
                onClick={() => {
                  setEventSearch('');
                  setEventWhen('');
                  setEventFrom('');
                  setEventTo('');
                  setEventVisibility('all');
                  setEventEntry('');
                  setEventsListPage(1);
                }}
              >
                Réinitialiser les filtres
              </Button>
            </div>
          ) : (
            paginatedEventsList.map((item) => {
              if (item.kind === 'film') {
                const first = item.sessions[0];
                return (
                  <FilmSessionsCard
                    key={item.key}
                    title={item.title}
                    coverUrl={coverFromPhotos(first.photos)}
                    sessions={item.sessions}
                    layout={eventsViewMode}
                    onOpenFilm={protocolDesk ? undefined : () => router.push(cinemaFilmHref(item.filmId))}
                    onOpenSession={(id) => router.push(eventDashboardHref(id, { tab: protocolDesk ? 'protocol' : undefined, protocol: protocolDesk }))}
                  />
                );
              }
              const event = item.event;
              const dateLabel = new Date(event.date).toLocaleDateString('fr-FR', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              });
              const timing = eventTimingLabel(event.date);
              const place = event.placeLabel || formatEventPlace(event) || event.location;
              const actions = (
                <>
                  {!protocolDesk && canManageEvents && (
                    <OverflowMenu
                      align="right"
                      triggerLabel={`Autres actions pour ${event.title}`}
                      triggerClassName="min-h-11 min-w-11 inline-flex items-center justify-center rounded-[var(--radius-button)] text-muted hover:text-foreground hover:bg-surface-muted transition touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                      trigger={<MoreHorizontal className="w-5 h-5" aria-hidden />}
                      items={[
                        { id: 'edit', label: 'Modifier', icon: Edit3, onSelect: () => handleEditEventClick(event) },
                        { id: 'delete', label: 'Supprimer', icon: Trash2, danger: true, onSelect: () => requestDeleteEvent(event.id) },
                      ]}
                    />
                  )}
                </>
              );

              return (
                <EventCard
                  key={event.id}
                  title={event.title}
                  layout={eventsViewMode}
                  coverUrl={coverFromPhotos(event.photos)}
                  location={place}
                  roomName={event.room?.name}
                  kindLabel={event.eventKind && event.eventKind in EVENT_KIND_LABELS ? EVENT_KIND_LABELS[event.eventKind as EventKindId] : null}
                  guests={event.estimatedGuests}
                  isPublic={Boolean(event.isPublic)}
                  dateLabel={dateLabel}
                  timing={timing}
                  past={timing === 'Terminé'}
                  onOpen={() => router.push(eventDashboardHref(event.id, { tab: protocolDesk ? 'protocol' : undefined, protocol: protocolDesk }))}
                  actions={actions}
                />
              );
            })
          )}
        </div>
      )}

      {!selectedEvent && listView === 'events' && (
        <Pagination
          page={eventsListPage}
          pageSize={eventsPageSize}
          total={groupedEventsList.length}
          onPageChange={setEventsListPage}
          onPageSizeChange={setEventsPageSize}
          itemLabel="événements"
        />
      )}

      {/* Event Management View (Tabs) */}
      {selectedEvent && (
        <div className="space-y-5">
          <EventWorkflowPanel
            workflow={eventWorkflow}
            activeTab={deskTab}
            onNavigateTab={handleWorkflowNavigate}
            protocolDesk={protocolDesk}
            personal={isPersonalOrganizer}
            badges={eventTabBadges}
            hiddenTabs={eventHiddenTabs}
          />

          {loadingEventDetail && GUEST_DATA_TABS.has(deskTab) ? (
            <SkeletonEventDetailBody />
          ) : (
            <>
              {deskTab === 'protocol' && (
                <>
                  {protocolLocked ? (
                    <PlanLimitCallout feature="protocolQr" planName={planLabel} />
                  ) : (
                    <GuestProtocolPanel eventId={selectedEvent.id} />
                  )}
                </>
              )}

              {deskTab === 'ticketing' && selectedEvent && (
                <OrgTicketingView
                  eventId={selectedEvent.id}
                  eventTitle={selectedEvent.title}
                  protocolMode={protocolDesk}
                />
              )}

              {deskTab === 'donations' && selectedEvent && (
                <EventDonationsReportView
                  eventId={selectedEvent.id}
                  eventTitle={selectedEvent.title}
                />
              )}

              {deskTab === 'overview' && !protocolDesk && (
                <EventOverview
                  workflow={eventWorkflow}
                  guests={guests}
                  tablePlan={selectedEvent.tablePlan}
                  onNavigateTab={handleWorkflowNavigate}
                  onAction={handleWorkflowAction}
                />
              )}

              {deskTab === 'prep' && !protocolDesk && (
                <EventPrepPanel
                  key={selectedEvent.id}
                  eventId={selectedEvent.id}
                  value={selectedEvent.eventPrep}
                  eventLocation={selectedEvent.placeLabel || formatEventPlace(selectedEvent) || selectedEvent.location}
                  eventDate={selectedEvent.date}
                  eventTitle={selectedEvent.title}
                  guestCount={guests.length}
                  orgRooms={orgRooms}
                  currentRoomId={selectedEvent.roomId}
                  eventKind={selectedEvent.eventKind}
                  eventCommune={selectedEvent.commune}
                  eventNeighborhood={selectedEvent.neighborhood}
                  estimatedGuests={selectedEvent.estimatedGuests}
                  onSaved={(updated) => {
                    setSelectedEvent((prev) => (prev ? { ...prev, ...updated } : prev));
                    setEvents((prev) => prev.map((e) => (e.id === selectedEvent.id ? { ...e, ...updated } : e)));
                  }}
                />
              )}

              {/* Tab Content: Guests */}
              {deskTab === 'guests' && !protocolDesk && (
                <div className="space-y-4">
                  {guestsAtLimit && (
                    <PlanLimitCallout kind="guests" planQuota={planQuota} planName={planLabel} />
                  )}

                  {guests.length > 0 && (
                    <StatFilters
                      label="Filtrer par réponse"
                      value={rsvpFilter}
                      onChange={setRsvpFilter}
                      options={[
                        { id: 'ALL', label: 'Invités', count: guests.length },
                        { id: 'ACCEPTED', label: 'Confirmés', count: guests.filter((g) => g.rsvp === 'ACCEPTED').length },
                        { id: 'PENDING', label: 'Sans réponse', count: guests.filter((g) => g.rsvp === 'PENDING').length },
                        { id: 'DECLINED', label: 'Déclinés', count: guests.filter((g) => g.rsvp === 'DECLINED').length },
                      ]}
                    />
                  )}

                  <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
                    <div className="min-w-0 flex-1">
                      {guests.length > 0 ? (
                        <Input
                          aria-label="Rechercher un invité"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Nom, e-mail ou téléphone"
                          leftIcon={<Search className="w-4 h-4" />}
                        />
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {guests.length > 0 ? (
                        <>
                          <select
                            id="guest-sort"
                            aria-label="Trier les invités"
                            value={guestSort}
                            onChange={(e) => setGuestSort(e.target.value as typeof guestSort)}
                            className="min-h-11 rounded-full border border-border bg-surface pl-4 pr-9 text-sm font-semibold"
                          >
                            <option value="name">Prénom (A → Z)</option>
                            <option value="lastName">Nom (A → Z)</option>
                            <option value="rsvp">Sans réponse d’abord</option>
                            <option value="category">Catégorie</option>
                          </select>
                          <button
                            type="button"
                            aria-expanded={guestFiltersOpen}
                            aria-controls="guest-filters"
                            onClick={() => setGuestFiltersOpen((open) => !open)}
                            className={cn(
                              'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition',
                              guestFiltersOpen || activeGuestFilterCount > 0
                                ? 'border-primary/40 bg-primary/5 text-primary'
                                : 'border-border bg-surface hover:border-primary/40',
                            )}
                          >
                            <SlidersHorizontal className="w-4 h-4" />
                            Filtres
                            {activeGuestFilterCount > 0 ? <span className="tabular-nums">· {activeGuestFilterCount}</span> : null}
                          </button>
                        </>
                      ) : null}
                      {selectedGuestIds.length > 0 && (
                        <Button
                          onClick={() => {
                            if (invitations.length === 0) {
                              setError("Configurez d'abord une invitation dans l'onglet Invitations.");
                              return;
                            }
                            setBulkSelectedInviteId(invitations[0]?.id || '');
                            setBulkSelectedChannel(invitations[0]?.channel || 'EMAIL');
                            setShowBulkInviteModal(true);
                          }}
                          variant="secondary"
                          leftIcon={<Send className="w-4 h-4" />}
                          className="rounded-full px-5"
                        >
                          Inviter ({selectedGuestIds.length})
                        </Button>
                      )}
                      <Button
                        onClick={openAddGuestModal}
                        disabled={guestsAtLimit}
                        title={guestsQuotaMsg || undefined}
                        leftIcon={<PlusCircle className="w-4 h-4" />}
                        className="rounded-full px-5"
                      >
                        Ajouter
                      </Button>
                      <OverflowMenu
                        align="right"
                        triggerLabel="Autres actions sur la liste"
                        triggerClassName="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-border bg-surface text-foreground transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                        trigger={<MoreHorizontal className="w-5 h-5" aria-hidden />}
                        items={[
                          {
                            id: 'import',
                            label: 'Importer un fichier',
                            icon: FileSpreadsheet,
                            disabled: guestsAtLimit,
                            onSelect: () => {
                              if (guestsAtLimit) {
                                setError(getQuotaActionMessage('guests', planQuota, planLabel));
                                return;
                              }
                              setShowImportModal(true);
                            },
                          },
                          ...(guests.length > 0
                            ? [{ id: 'export', label: 'Exporter en CSV', icon: Download, onSelect: handleExportGuests }]
                            : []),
                        ]}
                      />
                    </div>
                  </div>

                  {guests.length > 0 && guestFiltersOpen && (
                    <div id="guest-filters" className="space-y-2 rounded-[20px] bg-surface p-3 sm:p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_-14px_rgba(16,24,40,0.18)]">
                      <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
                          <div className="space-y-1">
                            <label htmlFor="guest-filter-category" className="text-xs font-semibold text-muted">Catégorie</label>
                            <select
                              id="guest-filter-category"
                              value={categoryFilter}
                              onChange={(e) => setCategoryFilter(e.target.value)}
                              className={GUEST_FILTER_CONTROL}
                            >
                              <option value="ALL">Toutes les catégories</option>
                              {uniqueCategories.map(cat => (
                                <option key={cat} value={cat}>{cat}</option>
                              ))}
                            </select>
                          </div>

                          <div className="space-y-1">
                            <label htmlFor="guest-filter-checkin" className="text-xs font-semibold text-muted">Arrivée le jour J</label>
                            <select
                              id="guest-filter-checkin"
                              value={checkinFilter}
                              onChange={(e) => setCheckinFilter(e.target.value as 'ALL' | 'in' | 'out')}
                              className={GUEST_FILTER_CONTROL}
                            >
                              <option value="ALL">Tous</option>
                              <option value="in">Arrivés</option>
                              <option value="out">Pas encore arrivés</option>
                            </select>
                          </div>

                          <div className="space-y-1">
                            <label className="text-xs font-semibold text-muted ">Régime alimentaire</label>
                            <select
                              value={dietFilter}
                              onChange={(e) => setDietFilter(e.target.value)}
                              className={GUEST_FILTER_CONTROL}
                            >
                              <option value="ALL">Tous les régimes</option>
                              <option value="none">Standard</option>
                              <option value="vegetarian">Végétarien</option>
                              <option value="vegan">Végétalien (Vegan)</option>
                              <option value="halal">Halal</option>
                              <option value="kosher">Casher</option>
                            </select>
                          </div>

                          {getCustomRsvpFields().map(field => {
                            const currentValue = customFilters[field.label] || 'ALL';
                            return (
                              <div key={field.id} className="space-y-1">
                                <label className="text-xs font-semibold text-muted truncate block max-w-full"title={field.label}>
                                  {field.label}
                                </label>
                                {isBooleanFieldType(field.type) ? (
                                  <select
                                    value={currentValue}
                                    onChange={(e) => setCustomFilters({ ...customFilters, [field.label]: e.target.value })}
                                    className={GUEST_FILTER_CONTROL}
                                  >
                                    <option value="ALL">Tous</option>
                                    <option value="Oui">Coché (Oui)</option>
                                    <option value="Non">Non coché (Non)</option>
                                  </select>
                                ) : (field.type === 'select' || field.type === 'radio') && field.options ? (
                                  <select
                                    value={currentValue}
                                    onChange={(e) => setCustomFilters({ ...customFilters, [field.label]: e.target.value })}
                                    className={GUEST_FILTER_CONTROL}
                                  >
                                    <option value="ALL">Tous</option>
                                    {field.options.map(opt => (
                                      <option key={opt} value={opt}>{opt}</option>
                                    ))}
                                  </select>
                                ) : (
                                  <input
                                    type="text"
                                    value={currentValue === 'ALL' ? '' : currentValue}
                                    onChange={(e) => setCustomFilters({ ...customFilters, [field.label]: e.target.value || 'ALL' })}
                                    placeholder="Filtrer par réponse..."
                                    className={GUEST_FILTER_CONTROL}
                                  />
                                )}
                              </div>
                            );
                          })}
                      </div>
                      {activeGuestFilterCount > 0 && (
                        <button
                          type="button"
                          onClick={resetGuestFilters}
                          className="inline-flex min-h-9 items-center text-sm font-semibold text-primary hover:underline underline-offset-2"
                        >
                          Réinitialiser
                        </button>
                      )}
                    </div>
                  )}

                  {/* Guests cards */}
                  {guests.length === 0 ? (
                    <div className="rounded-[var(--radius-card)] border border-border bg-surface text-center py-14 px-6">
                      <Users className="w-12 h-12 text-muted mx-auto mb-4 opacity-60" />
                      <h3 className="font-semibold text-foreground">Étape suivante : ajouter des invités</h3>
                      <p className="text-sm text-muted mt-1 max-w-sm mx-auto leading-relaxed">
                        Importez un fichier CSV ou ajoutez-les un par un. Vous pourrez ensuite envoyer les invitations.
                      </p>
                      <div className="mt-5 flex flex-wrap justify-center gap-2">
                        <Button
                          onClick={openAddGuestModal}
                          disabled={guestsAtLimit}
                          title={guestsQuotaMsg || undefined}
                          leftIcon={<PlusCircle className="w-4 h-4" />}
                        >
                          Ajouter un invité
                        </Button>
                        <Button
                          variant="secondary"
                          onClick={() => {
                            if (guestsAtLimit) {
                              setError(getQuotaActionMessage('guests', planQuota, planLabel));
                              return;
                            }
                            setShowImportModal(true);
                          }}
                          disabled={guestsAtLimit}
                          title={guestsQuotaMsg || undefined}
                        >
                          Importer CSV
                        </Button>
                      </div>
                      {guestsAtLimit && (
                        <PlanLimitCallout kind="guests" planQuota={planQuota} planName={planLabel} className="mt-3" />
                      )}
                    </div>
                  ) : filteredGuests.length === 0 ? (
                    <div className="rounded-[var(--radius-card)] border border-border bg-surface text-center py-16 px-6">
                      <Search className="w-12 h-12 text-muted mx-auto mb-4" />
                      <h3 className="font-semibold text-foreground">Aucun résultat</h3>
                      <p className="text-sm text-muted mt-1 max-w-xs mx-auto">Aucun invité ne correspond à la recherche ou aux filtres choisis.</p>
                      <button
                        type="button"
                        onClick={resetGuestFilters}
                        className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:text-primary transition bg-primary/10 hover:bg-primary/15 px-3 py-2 rounded-[var(--radius-button)]"
                      >
                        Effacer les filtres
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-3 px-0.5">
                        <label className="inline-flex items-center gap-2 text-xs font-semibold text-muted cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={isAllFilteredSelected}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedGuestIds(filteredGuests.map(g => g.id));
                              } else {
                                setSelectedGuestIds([]);
                              }
                            }}
                            className="rounded border-border text-primary focus:ring-primary h-4 w-4"
                          />
                          Tout sélectionner
                          {selectedGuestIds.length > 0 && (
                            <span className="text-primary font-medium">({selectedGuestIds.length})</span>
                          )}
                        </label>
                        <p className="text-xs text-muted tabular-nums">
                          {filteredGuests.length === guests.length
                            ? `${guests.length} invité${guests.length > 1 ? 's' : ''}`
                            : `${filteredGuests.length} sur ${guests.length} invités`}
                        </p>
                      </div>

                      <div
                        className={'overflow-hidden rounded-[20px] bg-surface py-1 shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_-14px_rgba(16,24,40,0.18)]'}
                      >
                        {paginatedGuestsList.map((g) => {
                          const isSelected = selectedGuestIds.includes(g.id);
                          const name = `${g.firstName} ${g.lastName}`;
                          const rsvpTone = (g.rsvp === 'ACCEPTED' ? 'emerald' : g.rsvp === 'DECLINED' ? 'rose' : 'amber') as 'emerald' | 'rose' | 'amber';
                          const rsvpLabel = g.rsvp === 'ACCEPTED' ? 'Confirmé' : g.rsvp === 'DECLINED' ? 'Décliné' : 'Sans réponse';
                          const contact = displayGuestEmail(g.email) || g.preferences?.phone || g.preferences?.telephone || (g as { phone?: string }).phone;
                          // Une seule remarque par ligne : d’abord ce qui bloque, puis ce qui informe.
                          const note =
                            g.preferences?.invitationLastStatus === 'FAILED' ? (
                              <span className="text-rose-600 dark:text-rose-400" title={g.preferences?.invitationLastError || 'Échec d’envoi'}>
                                Envoi échoué
                              </span>
                            ) : !contact ? (
                              <span className="text-amber-700 dark:text-amber-300">Sans contact</span>
                            ) : g.preferences ? (
                              [
                                g.preferences.diet && `Régime : ${g.preferences.diet}`,
                                g.preferences.allergies && !/^(aucune?s?|non|néant)\.?$/i.test(String(g.preferences.allergies).trim()) && `Allergies : ${g.preferences.allergies}`,
                                g.preferences.plusOne ? 'Accompagné' : null,
                                g.preferences.notes,
                              ].filter(Boolean).join(' · ')
                              || (g.preferences.invitationLastStatus === 'SENT' && g.preferences.invitationSentAt ? 'Invitation envoyée' : null)
                            ) : null;

                          return (
                            <GuestRow
                              key={g.id}
                              name={name}
                              category={g.category || 'Général'}
                              status={<StatusPill tone={rsvpTone}>{rsvpLabel}</StatusPill>}
                              note={note}
                              layout="list"
                              selected={isSelected}
                              onSelect={(checked) => {
                                setSelectedGuestIds(
                                  checked ? [...selectedGuestIds, g.id] : selectedGuestIds.filter((id) => id !== g.id),
                                );
                              }}
                              onOpen={() => setSelectedGuestDetails(g)}
                              menu={
                                <OverflowMenu
                                  align="right"
                                  triggerLabel={`Actions pour ${name}`}
                                  triggerClassName="min-h-11 min-w-11 shrink-0 inline-flex items-center justify-center rounded-full text-muted hover:text-foreground hover:bg-surface-muted transition touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                                  trigger={<MoreHorizontal className="w-5 h-5" aria-hidden />}
                                  items={[
                                    { id: 'edit', label: 'Modifier', icon: Edit3, onSelect: () => handleEditGuestClick(g) },
                                    { id: 'share', label: 'Partager l’invitation', icon: Share2, onSelect: () => setSharingGuest(g) },
                                    { id: 'delete', label: 'Supprimer', icon: Trash2, danger: true, separatorBefore: true, onSelect: () => requestDeleteGuest(g.id) },
                                  ]}
                                />
                              }
                            />
                          );
                        })}
                      </div>

                      <Pagination
                        page={guestsListPage}
                        pageSize={guestsPageSize}
                        total={filteredGuests.length}
                        onPageChange={setGuestsListPage}
                        onPageSizeChange={setGuestsPageSize}
                        itemLabel="invités"
                      />
                    </div>
                  )}
                </div>
              )}


              {/* Tab Content: Invitations */}
              {deskTab === 'invitations' && !protocolDesk && (
                <div className="space-y-4 animate-fade-in">
                  {invitations.length === 0 ? (
                    <EmptyState illustration="inbox"
                      icon={<Mail className="w-5 h-5" />}
                      title="Invitations à configurer"
                      description="Faire-part et confirmations de présence."
                      action={
                        <Button onClick={openNewInvitationModal} leftIcon={<PlusCircle className="w-4 h-4" />}>
                          Configurer une invitation
                        </Button>
                      }
                    />
                  ) : (
                    <>
                      {/* Où en sont les envois. */}
                      <section aria-label="Suivi des envois" className="em-header-wash rounded-[26px] p-3 sm:p-5">
                        <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
                          <KpiCard
                            icon={<Send className="w-[18px] h-[18px]" />}
                            label="Envoyées"
                            value={`${guests.filter((g) => g.preferences?.invitationSentAt).length} / ${guests.length}`}
                          />
                          <KpiCard
                            icon={<Mail className="w-[18px] h-[18px]" />}
                            label="Échecs"
                            value={String(guests.filter((g) => g.preferences?.invitationLastStatus === 'FAILED').length)}
                            tone={guests.some((g) => g.preferences?.invitationLastStatus === 'FAILED') ? 'danger' : 'default'}
                          />
                          <KpiCard
                            icon={<Users className="w-[18px] h-[18px]" />}
                            label="Réponses"
                            value={`${guests.filter((g) => g.rsvp !== 'PENDING').length} / ${guests.length}`}
                          />
                        </div>
                      </section>

                      <div className="flex justify-end">
                        <Button variant="secondary" onClick={openNewInvitationModal} leftIcon={<PlusCircle className="w-4 h-4" />} className="px-5">
                          Nouvelle invitation
                        </Button>
                      </div>

                      <div className={cn('grid grid-cols-1 gap-4', invitations.length > 1 && 'lg:grid-cols-2')}>
                        {invitations.map((invite) => (
                          <article key={invite.id} className="flex min-w-0 flex-col gap-4 rounded-[20px] bg-surface p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_-14px_rgba(16,24,40,0.18)] sm:p-5">
                            <div className="space-y-3">
                              <div className="flex items-center justify-between gap-2">
                                <StatusPill
                                  tone={
                                    invite.channel === 'WHATSAPP' || invite.channel === 'SMS'
                                      ? 'emerald'
                                      : invite.channel === 'EMAIL_AND_WHATSAPP' || invite.channel === 'EMAIL_AND_SMS' || invite.channel === 'ALL_CHANNELS'
                                        ? 'sky'
                                        : 'primary'
                                  }
                                >
                                  {getChannelLabel(effectiveInviteChannel(invite.channel))}
                                </StatusPill>
                                <span className="text-[13px] text-muted truncate">
                                  {invite.template?.name || 'Sans modèle'}
                                </span>
                              </div>
                              <h3 className="text-[17px] font-semibold text-foreground tracking-tight line-clamp-2">{invite.subject}</h3>
                              <p className="text-sm text-muted line-clamp-4 leading-relaxed whitespace-pre-line">
                                {invite.body || invite.whatsappBody || 'Aucun message rédigé.'}
                              </p>
                            </div>
                            <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-border pt-3">
                              <Button
                                disabled={broadcastingInviteId !== null}
                                loading={broadcastingInviteId === invite.id}
                                leftIcon={broadcastingInviteId === invite.id ? undefined : <Send className="w-4 h-4" />}
                                className="flex-1 rounded-full px-5 sm:flex-none"
                                onClick={() => {
                                  setBroadcastWizardStep(1);
                                  setBroadcastConfirmInviteId(invite.id);
                                }}
                              >
                                {broadcastingInviteId === invite.id ? 'Envoi en cours…' : 'Envoyer'}
                              </Button>
                              <Button
                                variant="secondary"
                                onClick={() => handleEditInvitationClick(invite)}
                                disabled={broadcastingInviteId !== null}
                                leftIcon={<Edit3 className="w-4 h-4" />}
                                className="rounded-full px-4"
                              >
                                Modifier
                              </Button>
                              <div className="ml-auto">
                                <OverflowMenu
                                  align="right"
                                  triggerLabel="Autres actions sur l’invitation"
                                  triggerClassName="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-muted transition hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                                  trigger={<MoreHorizontal className="w-5 h-5" aria-hidden />}
                                  items={[
                                    { id: 'delete', label: 'Supprimer', icon: Trash2, danger: true, disabled: broadcastingInviteId !== null, onSelect: () => requestDeleteInvitation(invite.id) },
                                  ]}
                                />
                              </div>
                            </div>
                          </article>
                        ))}
                      </div>
                    </>
                  )}

                  <details className="group rounded-[20px] bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_-14px_rgba(16,24,40,0.18)]">
                    <summary className="min-h-14 px-4 py-3 sm:px-5 flex items-center justify-between gap-3 cursor-pointer list-none rounded-[20px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 [&::-webkit-details-marker]:hidden">
                      <span className="min-w-0">
                        <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
                          <ClipboardList className="w-4 h-4 text-primary shrink-0" aria-hidden />
                          Formulaire de réponse
                        </span>
                        <span className="block truncate text-[13px] text-muted mt-0.5">
                          {eventRsvpFields.map((field) => field.label).filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <ChevronRight className="w-4 h-4 text-muted shrink-0 transition-transform group-open:rotate-90" aria-hidden />
                    </summary>
                    <div className="px-4 sm:px-5 pb-4 sm:pb-5 space-y-4">
                      <RsvpFieldTypeEditor fields={eventRsvpFields} onChange={setEventRsvpFields} />
                      <div className="flex justify-end">
                        <Button size="sm" variant="secondary" onClick={handleSaveEventRsvpForm} loading={savingRsvpForm} disabled={savingRsvpForm}>
                          Enregistrer le formulaire
                        </Button>
                      </div>
                    </div>
                  </details>
                </div>
              )}

              {/* Tab Content: Table Plan */}
              {deskTab === 'guestInfo' && selectedEvent && !protocolDesk && (
                <div className="space-y-4 animate-fade-in">
                  <EventGuestGuidelinesEditor
                    value={guestGuidelines}
                    onChange={setGuestGuidelines}
                    onSave={handleSaveGuestGuidelines}
                    saving={savingGuidelines}
                  />
                </div>
              )}

              {deskTab === 'tablePlan' && !protocolDesk && (
                <div className="space-y-4">
                  {seatNotificationsLocked && (
                    <PlanLimitCallout feature="seatNotifications" planName={planLabel} compact />
                  )}
                  <TablePlanner
                    key={`${selectedEvent.id}_${selectedEvent.tablePlan?.importedAt ?? 'empty'}`}
                    eventId={selectedEvent.id}
                    guests={guests}
                    initialTablePlan={selectedEvent.tablePlan}
                    onSave={handleSaveTablePlan}
                    roomName={selectedEvent.room?.name ?? readEventVenuePlan(selectedEvent.eventPrep)?.name}
                    roomLayoutBlueprint={
                      (selectedEvent.room?.layoutBlueprint as RoomLayoutBlueprint | undefined)
                      ?? (orgRooms.find((r) => r.id === selectedEvent.roomId)?.layoutBlueprint as RoomLayoutBlueprint | undefined)
                      // Plan repris d’une salle du catalogue (autre organisation) depuis les préparatifs.
                      ?? (selectedEvent.roomId ? undefined : readEventVenuePlan(selectedEvent.eventPrep)?.blueprint as RoomLayoutBlueprint | undefined)
                      ?? null
                    }
                    previewLightingPreset={normalizeEventProgram(selectedEvent.eventProgram).slots[0]?.lighting}
                    canImportRoomLayout={
                      selectedRoomHasLayout
                      || Boolean(selectedEvent.roomId && orgRooms.find((r) => r.id === selectedEvent.roomId)?.layoutBlueprint)
                      || Boolean(!selectedEvent.roomId && readEventVenuePlan(selectedEvent.eventPrep)?.blueprint)
                    }
                    editorLevel={planFeatures?.roomEditorLevel}
                    onImportRoomLayout={handleImportRoomLayout}
                    importingLayout={importingLayout}
                    ticketPricingMode={(selectedEvent.ticketPricingMode as 'global' | 'by_zone' | undefined) ?? 'global'}
                    isPublic={selectedEvent.isPublic}
                  />
                </div>
              )}

              {/* Tab Content: Feed & Shares */}
              {deskTab === 'staff' && selectedEvent && !protocolDesk && (
                <EventStaffPanel eventId={selectedEvent.id} />
              )}

              {deskTab === 'tasks' && selectedEvent && (
                protocolDesk ? (
                  <ProtocolTasksPanel eventId={selectedEvent.id} eventTitle={selectedEvent.title} />
                ) : (
                  <EventTaskPanel eventId={selectedEvent.id} />
                )
              )}

              {deskTab === 'feed' && !protocolDesk && (
                <EventFeedManager
                  key={`feed_${selectedEvent.id}`}
                  eventId={selectedEvent.id}
                  canPublishOnListing={Boolean(selectedEvent.isPublic)}
                  onPostsChange={(count) => {
                    setSelectedEvent((prev) => (prev ? { ...prev, feedPostCount: count } : prev));
                    setEvents((prev) => prev.map((e) => (e.id === selectedEvent.id ? { ...e, feedPostCount: count } : e)));
                  }}
                />
              )}
            </>
          )}
        </div>
      )}

      {/* MODALS */}

      <EventDeleteDialog
        target={
          (() => {
            if (pendingDestructive?.type !== 'event') return null;
            const evId = pendingDestructive.id;
            const ev = events.find((e) => e.id === evId) || (selectedEvent?.id === evId ? selectedEvent : undefined);
            return {
              id: evId,
              title: ev?.title || 'Cet événement',
              date: ev?.date,
              placeLabel: ev ? ev.placeLabel || formatEventPlace(ev) || ev.location : null,
              ticketsSold: ev?.ticketsSold ?? 0,
              guestCount: selectedEvent?.id === evId ? guests.length : null,
            };
          })()
        }
        loading={confirmBusy}
        onClose={() => !confirmBusy && setPendingDestructive(null)}
        onConfirm={async () => {
          if (pendingDestructive?.type !== 'event') return;
          setConfirmBusy(true);
          try {
            await handleDeleteEvent(pendingDestructive.id);
            setPendingDestructive(null);
          } finally {
            setConfirmBusy(false);
          }
        }}
      />
      <ConfirmDialog
        open={pendingDestructive?.type === 'guest'}
        onClose={() => !confirmBusy && setPendingDestructive(null)}
        title={
          (() => {
            const gId = pendingDestructive?.type === 'guest' ? pendingDestructive.id : '';
            const g = guests.find((item) => item.id === gId);
            const isTicket = Boolean(g?.preferences?.ticketOrderId || g?.category === 'Billet');
            return isTicket
              ? `Supprimer cet acheteur de billet (${g?.firstName} ${g?.lastName}) ?`
              : 'Supprimer cet invité ?';
          })()
        }
        description={
          (() => {
            const gId = pendingDestructive?.type === 'guest' ? pendingDestructive.id : '';
            const g = guests.find((item) => item.id === gId);
            const isTicket = Boolean(g?.preferences?.ticketOrderId || g?.category === 'Billet');
            return isTicket
              ? `⚠️ ATTENTION : Cet invité est lié à un billet acheté (${g?.firstName} ${g?.lastName}). Sa suppression annulera son pass d'accès payé, son QR code et sa place attribuée.`
              : 'L’invité sera retiré de la liste. Sa réponse et sa place seront perdues.';
          })()
        }
        confirmLabel="Supprimer"
        tone="danger"
        loading={confirmBusy}
        onConfirm={async () => {
          if (pendingDestructive?.type !== 'guest') return;
          setConfirmBusy(true);
          try {
            await handleDeleteGuest(pendingDestructive.id);
            setPendingDestructive(null);
          } finally {
            setConfirmBusy(false);
          }
        }}
      />
      <ConfirmDialog
        open={pendingDestructive?.type === 'invitation'}
        onClose={() => !confirmBusy && setPendingDestructive(null)}
        title="Supprimer cette invitation ?"
        description="Le modèle d’invitation sera retiré. Les envois déjà partis restent valides."
        confirmLabel="Supprimer"
        tone="danger"
        loading={confirmBusy}
        onConfirm={async () => {
          if (pendingDestructive?.type !== 'invitation') return;
          setConfirmBusy(true);
          try {
            await handleDeleteInvitation(pendingDestructive.id);
            setPendingDestructive(null);
          } finally {
            setConfirmBusy(false);
          }
        }}
      />
      <ConfirmDialog
        open={pendingDestructive?.type === 'layout' && pendingDestructive.mode === 'replace'}
        onClose={() => !confirmBusy && setPendingDestructive(null)}
        title="Remplacer le plan de table ?"
        description="Le plan de la salle remplacera le plan actuel. Les assignations de sièges seront perdues."
        confirmLabel="Remplacer"
        tone="danger"
        loading={confirmBusy}
        onConfirm={async () => {
          setConfirmBusy(true);
          try {
            setPendingDestructive(null);
            await runImportRoomLayout(true, false);
          } finally {
            setConfirmBusy(false);
          }
        }}
      />
      <ConfirmDialog
        open={pendingDestructive?.type === 'layout' && pendingDestructive.mode === 'update'}
        onClose={() => !confirmBusy && setPendingDestructive(null)}
        title="Mettre à jour le plan ?"
        description="Le plan sera aligné sur la salle. Les places déjà assignées sont conservées."
        confirmLabel="Mettre à jour"
        loading={confirmBusy}
        onConfirm={async () => {
          setConfirmBusy(true);
          try {
            setPendingDestructive(null);
            await runImportRoomLayout(true, true);
          } finally {
            setConfirmBusy(false);
          }
        }}
      />
      <ConfirmDialog
        open={pendingDestructive?.type === 'layout' && pendingDestructive.mode === 'exists'}
        onClose={() => !confirmBusy && setPendingDestructive(null)}
        title="Un plan existe déjà"
        description="Mettre à jour en gardant les places déjà assignées ? Pour tout remplacer sans conserver les places, annulez puis relancez un import sans conservation."
        confirmLabel="Garder les places"
        loading={confirmBusy}
        onConfirm={async () => {
          setConfirmBusy(true);
          try {
            setPendingDestructive(null);
            await runImportRoomLayout(true, true);
          } finally {
            setConfirmBusy(false);
          }
        }}
      />

      {layoutPickerOpen && selectedEvent?.roomId ? (
      <RoomLayoutImportDialog
        open
        onClose={() => setLayoutPickerOpen(false)}
        roomId={selectedEvent?.roomId ?? null}
        eventId={selectedEvent?.id ?? null}
        roomName={selectedEvent?.room?.name}
        currentLayoutId={eventLayoutSourceId(selectedEvent?.tablePlan)}
        hasTables={Boolean((selectedEvent?.tablePlan as { tables?: unknown[] } | null | undefined)?.tables?.length)}
        importing={importingLayout}
        onConfirm={async (choice: RoomLayoutImportChoice) => {
          const layout = { id: choice.layoutId, name: choice.layoutName };
          setChosenLayout(layout);
          const done = await runImportRoomLayout(true, choice.preserveAssignments, layout);
          if (done) setLayoutPickerOpen(false);
        }}
      />
      ) : null}

      {/* Event Modal */}
      <EventConfigForm
        open={showEventModal}
        onClose={() => setShowEventModal(false)}
        initialEvent={eventFormTarget}
        defaultMode="complete"
        rooms={orgRooms}
        loadingRooms={loadingRooms}
        templates={templates}
        saving={savingEvent}
        saveError={eventFormError}
        createDisabled={eventsAtLimit}
        createDisabledTitle={eventsQuotaMsg || undefined}
        onSave={handleCreateOrUpdateEvent}
        onOpenTablePlan={(eventId) => {
          const event = events.find((item) => item.id === eventId) || eventFormTarget;
          if (event) void openEventTablePlan(event);
        }}
      />

      <Modal
        open={showGuestModal}
        onClose={() => {
          if (savingGuest) return;
          setShowGuestModal(false);
          setEditingGuestId(null);
          setGuestModalError('');
        }}
        title={editingGuestId ? "Modifier l'invité" : 'Ajouter un invité'}
        size="md"
        footer={
          <div className="flex w-full gap-2">
            <Button
              type="button"
              variant="secondary"
              className="flex-1"
              disabled={savingGuest}
              onClick={() => {
                setShowGuestModal(false);
                setEditingGuestId(null);
                setGuestModalError('');
              }}
            >
              Annuler
            </Button>
            <Button
              type="submit"
              form="guest-form"
              className="flex-1"
              loading={savingGuest}
              disabled={savingGuest || (!editingGuestId && guestsAtLimit)}
              title={!editingGuestId && guestsQuotaMsg ? guestsQuotaMsg : undefined}
            >
              {editingGuestId ? 'Enregistrer' : 'Ajouter'}
            </Button>
          </div>
        }
      >
        <form id="guest-form" onSubmit={handleAddGuest} className="space-y-4">
          {guestModalError ? <Alert variant="error">{guestModalError}</Alert> : null}
          <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-muted ">Prénom</label>
              <input
                type="text"
                value={guestFirstName}
                onChange={(e) => setGuestFirstName(e.target.value)}
                placeholder="ex. Jean"
                autoComplete="given-name"
                data-modal-initial-focus
                className="w-full min-h-11 px-4 py-2.5 bg-surface-muted border border-border rounded-xl text-sm focus:outline-none focus:border-primary transition"
                required
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-muted ">Nom de famille</label>
              <input
                type="text"
                value={guestLastName}
                onChange={(e) => setGuestLastName(e.target.value)}
                placeholder="ex. Kabeya"
                autoComplete="family-name"
                className="w-full min-h-11 px-4 py-2.5 bg-surface-muted border border-border rounded-xl text-sm focus:outline-none focus:border-primary transition"
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-muted ">Email (optionnel)</label>
              <input
                type="email"
                inputMode="email"
                value={guestEmail}
                onChange={(e) => setGuestEmail(e.target.value)}
                placeholder="ex. jean.kabeya@gmail.com"
                autoComplete="email"
                className="w-full min-h-11 px-4 py-2.5 bg-surface-muted border border-border rounded-xl text-sm focus:outline-none focus:border-primary transition"
              />
              <p className="text-xs text-muted">{guestContactRule}</p>
            </div>
            <PhoneInput
              label={guestPhoneLabel}
              countryCode={guestPhoneCountryCode}
              national={guestPhoneNational}
              onCountryCodeChange={setGuestPhoneCountryCode}
              onNationalChange={setGuestPhoneNational}
              hint="Indicatif + numéro national (sans le 0)."
            />
          </div>
          <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-muted ">Catégorie</label>
              <select
                value={guestCategory}
                onChange={(e) => setGuestCategory(e.target.value)}
                className="w-full min-h-11 px-4 py-2.5 bg-surface-muted border border-border rounded-xl text-sm focus:outline-none focus:border-primary transition"
              >
                <option value="Famille">Famille</option>
                <option value="Ami">Ami</option>
                <option value="Collègue">Collègue</option>
                <option value="VIP">VIP</option>
                <option value="Général">Général</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-muted ">Réponse</label>
              <select
                value={guestRsvp}
                onChange={(e) => setGuestRsvp(e.target.value as 'PENDING' | 'ACCEPTED' | 'DECLINED')}
                className="w-full min-h-11 px-4 py-2.5 bg-surface-muted border border-border rounded-xl text-sm focus:outline-none focus:border-primary transition"
              >
                <option value="PENDING">En attente</option>
                <option value="ACCEPTED">Confirmé</option>
                <option value="DECLINED">Décliné</option>
              </select>
            </div>
          </div>

          <div className="rounded-[var(--radius-card)] border border-border bg-surface-muted/50 p-3 space-y-3">
            <p className="text-xs font-semibold text-muted">
              Reporting restauration
            </p>
            <div className="grid grid-cols-1 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted">Régime alimentaire</label>
                <select
                  value={guestSpecialMeal}
                  onChange={(e) => setGuestSpecialMeal(e.target.value)}
                  className="w-full min-h-11 px-3 py-2.5 bg-surface border border-border rounded-xl text-sm focus:outline-none focus:border-primary transition"
                >
                  {SPECIAL_MEAL_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted">Allergies</label>
                <input
                  type="text"
                  value={guestAllergies}
                  onChange={(e) => setGuestAllergies(e.target.value)}
                  placeholder="ex. Arachides, gluten"
                  className="w-full min-h-11 px-3 py-2.5 bg-surface border border-border rounded-xl text-sm focus:outline-none focus:border-primary transition"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted">Notes (optionnel)</label>
                <input
                  type="text"
                  value={guestPrefs}
                  onChange={(e) => setGuestPreferences(e.target.value)}
                  placeholder="ex. Table d'honneur, mobilité réduite"
                  className="w-full min-h-11 px-3 py-2.5 bg-surface border border-border rounded-xl text-sm focus:outline-none focus:border-primary transition"
                />
              </div>
            </div>
          </div>
        </form>
      </Modal>

      {/* CSV & Excel Import Modal */}
      {showImportModal && (
        <EventsFixedOverlay>
          <div role="dialog" aria-modal="true" aria-labelledby="import-modal-title" className="bg-surface rounded-3xl border border-border shadow-2xl w-full max-w-2xl p-6 space-y-6 overflow-y-auto max-h-[90vh]">
            <div className="flex items-center justify-between border-b border-border pb-4">
              <div className="flex items-center gap-2">
                <div className="bg-primary/10 text-primary p-1.5 rounded-lg">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <h3 id="import-modal-title" className="text-lg font-bold text-foreground">Importer des invités en bloc</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowImportModal(false);
                  setParsedPreview(null);
                  setImportText('');
                }}
                className="text-muted hover:text-foreground transition min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg hover:bg-surface-muted"
                aria-label="Fermer la fenêtre"
              >
                <XCircle className="w-6 h-6" />
              </button>
            </div>

            {/* Import Methods Selector */}
            <div className="flex bg-surface-muted p-1 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setImportImportMethod('excel');
                  setParsedPreview(null);
                }}
                className={`flex-1 py-2 text-xs font-bold rounded-lg transition ${importMethod === 'excel' ? 'bg-surface text-primary shadow-sm' : 'text-muted hover:text-foreground'
                  }`}
              >
                Fichier Excel (.xlsx, .xls)
              </button>
              <button
                type="button"
                onClick={() => {
                  setImportImportMethod('csv');
                  setParsedPreview(null);
                }}
                className={`flex-1 py-2 text-xs font-bold rounded-lg transition ${importMethod === 'csv' ? 'bg-surface text-primary shadow-sm' : 'text-muted hover:text-foreground'
                  }`}
              >
                Fichier CSV (.csv)
              </button>
              <button
                type="button"
                onClick={() => {
                  setImportImportMethod('text');
                  setParsedPreview(null);
                }}
                className={`flex-1 py-2 text-xs font-bold rounded-lg transition ${importMethod === 'text' ? 'bg-surface text-primary shadow-sm' : 'text-muted hover:text-foreground'
                  }`}
              >
                Copier-Coller Texte CSV
              </button>
            </div>

            <form onSubmit={handleBulkImport} className="space-y-4">
              {/* Excel / CSV File Upload Drag & Drop */}
              {(importMethod === 'excel' || importMethod === 'csv') && (
                <div className="space-y-4">
                  {/* Download Templates */}
                  <div className="flex items-center justify-between bg-primary/10 border border-primary/20 rounded-2xl p-4">
                    <div className="space-y-1">
                      <div className="text-xs font-bold text-primary flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-primary" />
                        Modèle de document requis
                      </div>
                      <p className="text-xs text-primary/80">
                        Colonnes : Prénom, Nom, Email, Catégorie, Téléphone, Régime, Allergies, Notes.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => downloadSampleTemplate(importMethod)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary-solid hover:bg-primary-solid-hover text-primary-foreground text-xs font-bold rounded-lg transition shadow-sm"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Télécharger le modèle
                    </button>
                  </div>

                  {/* Drag and Drop Zone */}
                  <div
                    onDragEnter={handleDrag}
                    onDragOver={handleDrag}
                    onDragLeave={handleDrag}
                    onDrop={handleDrop}
                    className={`relative border-2 border-dashed rounded-2xl p-8 text-center transition flex flex-col items-center justify-center gap-3 ${dragActive
                      ? 'border-primary bg-primary/10'
                      : 'border-border bg-surface-muted/50 hover:bg-surface-muted'
                      }`}
                  >
                    <input
                      type="file"
                      id="file-upload"
                      accept={importMethod === 'excel' ? '.xlsx, .xls' : '.csv'}
                      onChange={(e) => e.target.files?.[0] && handleFileChange(e.target.files[0])}
                      className="hidden"
                    />
                    <div className="bg-surface p-3 rounded-2xl border border-border shadow-sm text-muted">
                      <Upload className="w-6 h-6" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-foreground">
                        Glissez et déposez votre fichier ici, ou{' '}
                        <label htmlFor="file-upload" className="text-primary hover:text-primary cursor-pointer underline">
                          parcourez vos fichiers
                        </label>
                      </p>
                      <p className="text-xs text-muted">
                        Formats acceptés : {importMethod === 'excel' ? '.xlsx, .xls' : '.csv'} (Taille max 10 Mo)
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Text Area CSV Copy Paste */}
              {importMethod === 'text' && (
                <div className="space-y-4">
                  <div className="p-4 bg-primary/10 border border-primary/20 rounded-2xl text-xs text-primary space-y-2 leading-relaxed">
                    <div className="font-bold flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-primary" /> Format CSV requis :
                    </div>
                    <p>Copiez et collez vos lignes d'invités en respectant l'ordre des colonnes séparées par des virgules :</p>
                    <pre className="bg-surface p-2.5 rounded-xl border border-primary/20 font-mono text-xs text-foreground overflow-x-auto">
                      Prénom, Nom, Email, Catégorie, Téléphone, Régime, Allergies, Notes{'\n'}
                      Jean, Kabeya, jean.kabeya@gmail.com, VIP, +243812345678, halal, , Table d&apos;honneur{'\n'}
                      Sarah, Mwamba, sarah.m@outlook.com, Ami, +243998765432, none, Arachides,
                    </pre>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-muted ">Données CSV</label>
                    <textarea
                      value={importText}
                      onChange={(e) => setImportText(e.target.value)}
                      placeholder="Prénom, Nom, Email, Catégorie, Téléphone, Régime, Allergies, Notes..."
                      className="w-full px-4 py-2.5 bg-surface-muted border border-border rounded-xl text-sm font-mono focus:outline-none focus:border-primary transition h-40 resize-none"
                      required
                    />
                  </div>
                </div>
              )}

              {/* Preview Section */}
              {parsedPreview && parsedPreview.length > 0 && (
                <div className="space-y-2 border-t border-border pt-4">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-muted ">
                      Aperçu des données ({parsedPreview.length} invités détectés)
                    </label>
                    <button
                      type="button"
                      onClick={() => setParsedPreview(null)}
                      className="text-xs font-bold text-rose-600 hover:text-rose-700 transition"
                    >
                      Effacer
                    </button>
                  </div>
                  <div className="em-data-table-wrap max-h-48 overflow-y-auto">
                    <table className="em-data-table">
                      <thead>
                        <tr>
                          <th>Prénom</th>
                          <th>Nom</th>
                          <th>Email</th>
                          <th>Catégorie</th>
                          <th>Téléphone</th>
                          <th>Notes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border text-xs text-foreground">
                        {parsedPreview.slice(0, 5).map((p, idx) => (
                          <tr key={idx} className="hover:bg-surface-muted/50">
                            <td className="py-2 px-3 font-semibold">{p.firstName}</td>
                            <td className="py-2 px-3">{p.lastName}</td>
                            <td className="py-2 px-3 font-mono text-xs text-muted">{p.email}</td>
                            <td className="py-2 px-3">
                              <span className="px-2 py-0.5 bg-surface-muted text-muted rounded-full text-xs font-bold">
                                {p.category}
                              </span>
                            </td>
                            <td className="py-2 px-3 font-mono text-xs">{p.phone || '-'}</td>
                            <td className="py-2 px-3 truncate max-w-[120px]" title={p.notes}>{p.notes || '-'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {parsedPreview.length > 5 && (
                      <div className="bg-surface-muted text-center py-2 text-xs font-bold text-muted border-t border-border">
                        Et {parsedPreview.length - 5} autres lignes...
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="pt-4 flex gap-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => {
                    setShowImportModal(false);
                    setParsedPreview(null);
                    setImportText('');
                  }}
                  className="flex-1 py-2.5 border border-border text-muted font-semibold rounded-xl text-sm hover:bg-surface-muted transition"
                  disabled={importingFile}
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={importingFile || (importMethod !== 'text' && (!parsedPreview || parsedPreview.length === 0))}
                  className="flex-1 py-2.5 bg-primary-solid hover:bg-primary-solid-hover text-primary-foreground font-semibold rounded-xl text-sm transition shadow-md shadow-primary-solid/10 flex items-center justify-center gap-2"
                >
                  {importingFile ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Traitement...
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      Lancer l'importation
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </EventsFixedOverlay>
      )}

      {/* Bulk Invitation Sending Modal */}
      {showBulkInviteModal && (
        <EventsFixedOverlay>
          <div role="dialog" aria-modal="true" aria-labelledby="bulk-invite-modal-title" className="bg-surface rounded-3xl border border-border shadow-2xl w-full max-w-lg p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-border pb-4">
              <div className="flex items-center gap-2">
                <div className="bg-primary/10 text-primary p-1.5 rounded-lg">
                  <Send className="w-5 h-5" />
                </div>
                <h3 id="bulk-invite-modal-title" className="text-lg font-bold text-foreground">Envoyer une invitation groupée</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowBulkInviteModal(false)}
                className="text-muted hover:text-foreground transition min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg hover:bg-surface-muted"
                aria-label="Fermer la fenêtre"
              >
                <XCircle className="w-6 h-6" />
              </button>
            </div>
            <form onSubmit={handleBulkSendInvitation} className="space-y-4">
              <div className="p-4 bg-primary/10 border border-primary/20 rounded-2xl">
                <p className="text-xs text-primary font-semibold leading-relaxed">
                  Envoi à <strong className="text-primary font-extrabold">{selectedGuestIds.length} invité{selectedGuestIds.length > 1 ? 's' : ''}</strong> — lien de réponse uniquement, pas le PDF de table.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-muted ">Sélectionner l'invitation précise</label>
                <select
                  value={bulkSelectedInviteId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setBulkSelectedInviteId(id);
                    const invite = invitations.find((item) => item.id === id);
                    if (invite?.channel) setBulkSelectedChannel(effectiveInviteChannel(invite.channel));
                  }}
                  className="w-full px-4 py-2.5 bg-surface-muted border border-border rounded-xl text-sm focus:outline-none focus:border-primary transition"
                  required
                >
                  <option value="">-- Choisir une invitation --</option>
                  {invitations.map(i => (
                    <option key={i.id} value={i.id}>{i.subject} (Modèle: {i.template?.name || 'Aucun'})</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-muted ">Moyen de diffusion (Canal)</label>
                <select
                  value={effectiveInviteChannel(bulkSelectedChannel)}
                  onChange={(e) => setBulkSelectedChannel(e.target.value)}
                  className="w-full px-4 py-2.5 bg-surface-muted border border-border rounded-xl text-sm focus:outline-none focus:border-primary transition"
                >
                  {visibleInvitationChannelPresets(allowedInviteMethods).map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {getChannelLabel(preset.id)}
                    </option>
                  ))}
                </select>
              </div>

              <SendAudienceStats stats={bulkAudience} missingPhoneLabel={missingPhoneLabel} />
              {bulkAudience.reachable === 0 && (
                <p className="text-xs text-rose-600 font-medium">
                  Aucun invité n’a le contact nécessaire pour ce canal.
                </p>
              )}

              <div className="pt-4 flex gap-3 border-t border-border">
                <button
                  type="button"
                  disabled={isBulkSending}
                  onClick={() => setShowBulkInviteModal(false)}
                  className="flex-1 py-2.5 border border-border text-muted font-semibold rounded-xl text-sm hover:bg-surface-muted transition disabled:opacity-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isBulkSending || bulkAudience.reachable === 0}
                  className="flex-1 py-2.5 bg-primary-solid hover:bg-primary-solid-hover text-primary-foreground font-semibold rounded-xl text-sm transition shadow-md shadow-primary-solid/10 flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isBulkSending ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Envoi en cours...
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      Envoyer
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </EventsFixedOverlay>
      )}

      <Modal
        open={Boolean(broadcastConfirmInviteId)}
        onClose={() => {
          setBroadcastConfirmInviteId(null);
          setBroadcastWizardStep(1);
        }}
        title={
          broadcastWizardStep === 1
            ? 'Qui va recevoir ?'
            : broadcastWizardStep === 2
              ? 'Aperçu du message'
              : 'Envoyer les invitations ?'
        }
        description={
          broadcastWizardStep === 1
            ? 'Vérifiez les contacts avant d’envoyer. Le PDF de table part après confirmation, pas maintenant.'
            : broadcastWizardStep === 2
              ? 'Voici ce que Marie Kabeya verrait. Rien n’est encore parti.'
              : 'Dernière étape : le lien de réponse part à tous les destinataires prêts.'
        }
        size="md"
        footer={
          <div className="flex w-full justify-between gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                if (broadcastWizardStep === 1) {
                  setBroadcastConfirmInviteId(null);
                  setBroadcastWizardStep(1);
                  return;
                }
                setBroadcastWizardStep((step) => (step === 3 ? 2 : 1));
              }}
            >
              {broadcastWizardStep === 1 ? 'Annuler' : 'Retour'}
            </Button>
            {broadcastWizardStep < 3 ? (
              <Button
                type="button"
                size="sm"
                disabled={broadcastWizardStep === 1 && (!broadcastAudience || broadcastAudience.reachable === 0)}
                onClick={() => setBroadcastWizardStep((step) => (step === 1 ? 2 : 3))}
              >
                Suivant
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                disabled={!broadcastAudience || broadcastAudience.reachable === 0 || broadcastingInviteId !== null}
                loading={broadcastingInviteId === broadcastConfirmInviteId}
                onClick={() => {
                  const inviteId = broadcastConfirmInviteId;
                  if (!inviteId) return;
                  setBroadcastConfirmInviteId(null);
                  setBroadcastWizardStep(1);
                  void handleSimulateBroadcast(inviteId);
                }}
              >
                Envoyer à tous
              </Button>
            )}
          </div>
        }
      >
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            {BROADCAST_WIZARD_STEPS.map((step) => (
              <div key={step.id} className="flex-1 space-y-1">
                <div className={cn('h-1 rounded-full', broadcastWizardStep >= step.id ? 'bg-primary' : 'bg-surface-muted')} />
                <p className={cn('text-xs font-semibold ', broadcastWizardStep === step.id ? 'text-primary': 'text-muted')}>
                  {step.id}. {step.label}
                </p>
              </div>
            ))}
          </div>

          {broadcastWizardStep === 1 ? (
            <div className="space-y-3">
              <p className="text-sm text-muted">
                Canal : <span className="font-semibold text-foreground">{getChannelLabel(effectiveInviteChannel(broadcastConfirmInvite?.channel))}</span>
                {broadcastConfirmInvite?.subject ? ` · ${broadcastConfirmInvite.subject}` : ''}
              </p>
              {broadcastAudience ? <SendAudienceStats stats={broadcastAudience} missingPhoneLabel={missingPhoneLabel} /> : null}
              {broadcastAudience && broadcastAudience.reachable === 0 ? (
                <p className="text-xs text-rose-600 font-medium">
                  {broadcastAudience.total === 0
                    ? 'Ajoutez des invités avant d’envoyer.'
                    : 'Aucun invité n’a le contact nécessaire pour ce canal.'}
                </p>
              ) : null}
              {broadcastAudience && broadcastAudience.alreadySent > 0 ? (
                <p className="text-xs text-muted">
                  Les personnes déjà invitées recevront le message à nouveau.
                </p>
              ) : null}
            </div>
          ) : null}

          {broadcastWizardStep === 2 && selectedEvent && broadcastConfirmInvite ? (
            <InvitationMessagePreview
              eventTitle={selectedEvent.title}
              subject={broadcastConfirmInvite.subject.replaceAll('{{title}}', selectedEvent.title)}
              body={fillInvitationPreviewVars(
                broadcastConfirmInvite.body,
                selectedEvent,
                tenant?.name || 'Organisation',
              )}
              whatsappBody={fillInvitationPreviewVars(
                resolveWhatsAppInvitationBody(broadcastConfirmInvite.body, broadcastConfirmInvite.whatsappBody),
                selectedEvent,
                tenant?.name || 'Organisation',
              )}
              channel={broadcastConfirmInvite.channel || 'EMAIL'}
              orgName={tenant?.name || 'Organisation'}
              primary={tenant?.branding?.primary}
              accent={tenant?.branding?.accent}
              guidelinesBlock={formatGuestGuidelinesBlock(normalizeGuestGuidelines(selectedEvent.guestGuidelines))}
            />
          ) : null}

          {broadcastWizardStep === 3 ? (
            <div className="space-y-2 rounded-xl border border-border bg-surface-muted/50 px-4 py-3">
              <p className="text-sm text-foreground">
                <span className="font-semibold">{broadcastAudience?.reachable ?? 0}</span> destinataire{(broadcastAudience?.reachable ?? 0) > 1 ? 's' : ''} prêt{(broadcastAudience?.reachable ?? 0) > 1 ? 's' : ''} · {getChannelLabel(effectiveInviteChannel(broadcastConfirmInvite?.channel))}
              </p>
              <p className="text-xs text-muted">
                Lien de réponse seulement. Le PDF de table part après confirmation, si une place est attribuée.
              </p>
            </div>
          ) : null}
        </div>
      </Modal>

      {/* Invitation Configuration Modal */}
      <InvitationEditorModal
        open={showInviteModal}
        onClose={() => { setShowInviteModal(false); setEditingInviteId(null); }}
        editingId={editingInviteId}
        initialData={{
          templateId: selectedTemplateId,
          channel: inviteChannel,
          subject: inviteSubject,
          body: inviteBody,
          whatsappBody: inviteWhatsAppBody,
        }}
        templates={templates}
        messageTemplates={MESSAGE_TEMPLATES}
        eventTitle={selectedEvent?.title || 'Événement'}
        eventDate={selectedEvent?.date}
        orgName={tenant?.name || 'Organisation'}
        guestGuidelines={selectedEvent?.guestGuidelines || undefined}
        onSave={handleSaveInvitation}
        onOpenStudio={(template) => {
          const params = new URLSearchParams({
            studio: '1',
            templateId: template.id,
          });
          if (selectedEvent?.title) params.set('title', selectedEvent.title);
          if (selectedEvent?.date) params.set('date', selectedEvent.date);
          setShowInviteModal(false);
          router.push(`/dashboard/templates?${params.toString()}`);
        }}
      />

      {/* Broadcast Results Modal */}
      {showBroadcastModal && broadcastResults && (
        <EventsFixedOverlay>
          <div role="dialog" aria-modal="true" aria-labelledby="broadcast-results-title" className="bg-surface rounded-3xl border border-border shadow-2xl w-full max-w-4xl p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-border-subtle pb-4">
              <div className="flex items-center gap-2">
                <div className={`p-1.5 rounded-lg ${broadcastSummary?.failed === broadcastSummary?.total
                  ? 'bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400'
                  : broadcastSummary?.allSimulated
                    ? 'bg-amber-50 dark:bg-amber-950/30 text-amber-600 dark:text-amber-400'
                    : (broadcastSummary?.failed || 0) > 0 || (broadcastSummary?.simulated || 0) > 0
                      ? 'bg-amber-50 dark:bg-amber-950/30 text-amber-600 dark:text-amber-400'
                      : 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400'
                  }`}>
                  {broadcastSummary?.failed === broadcastSummary?.total ? (
                    <AlertCircle className="w-5 h-5" />
                  ) : broadcastSummary?.allSimulated || (broadcastSummary?.failed || 0) > 0 ? (
                    <AlertCircle className="w-5 h-5" />
                  ) : (
                    <Check className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <h3 id="broadcast-results-title" className="text-lg font-bold text-foreground">
                    {broadcastSummary?.failed === broadcastSummary?.total
                      ? 'Échec de l\'envoi'
                      : broadcastSummary?.allSimulated
                        ? 'Envoi simulé'
                        : (broadcastSummary?.failed || 0) > 0
                          ? 'Envoi partiel'
                          : 'Envoi des invitations effectué !'}
                  </h3>
                  {broadcastMessage && (
                    <p className="text-sm text-muted mt-0.5">{broadcastMessage}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowBroadcastModal(false);
                  setBroadcastResults(null);
                  setBroadcastMessage('');
                  setBroadcastSummary(null);
                }}
                className="text-muted hover:text-foreground transition min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg hover:bg-surface-muted"
                aria-label="Fermer la fenêtre"
              >
                <XCircle className="w-6 h-6" />
              </button>
            </div>

            {broadcastSummary && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-surface-muted border border-border rounded-xl p-3 text-center">
                    <div className="text-xl font-black text-foreground">{broadcastSummary.total}</div>
                    <div className="text-xs font-bold text-muted ">Total</div>
                  </div>
                  <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/40 rounded-xl p-3 text-center">
                    <div className="text-xl font-black text-emerald-700 dark:text-emerald-300">{broadcastSummary.sent}</div>
                    <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400 ">Envoyés</div>
                  </div>
                  <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900/40 rounded-xl p-3 text-center">
                    <div className="text-xl font-black text-amber-700 dark:text-amber-300">{broadcastSummary.simulated}</div>
                    <div className="text-xs font-bold text-amber-600 dark:text-amber-400 ">Simulés</div>
                  </div>
                  <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-900/40 rounded-xl p-3 text-center">
                    <div className="text-xl font-black text-rose-700 dark:text-rose-300">{broadcastSummary.failed}</div>
                    <div className="text-xs font-bold text-rose-600 dark:text-rose-400 ">Échecs</div>
                  </div>
                </div>
                {broadcastSummary.failed > 0 && broadcastSummary.failureReasons && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {(broadcastSummary.failureReasons.noPhone || 0) > 0 && (
                      <span className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-900/40 text-rose-700 dark:text-rose-300 font-semibold">
                        {broadcastSummary.failureReasons.noPhone} {missingPhoneLabel.toLowerCase()}
                      </span>
                    )}
                    {(broadcastSummary.failureReasons.noEmail || 0) > 0 && (
                      <span className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-900/40 text-rose-700 dark:text-rose-300 font-semibold">
                        {broadcastSummary.failureReasons.noEmail} e-mail invalide
                      </span>
                    )}
                    {(broadcastSummary.failureReasons.provider || 0) > 0 && (
                      <span className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-900/40 text-rose-700 dark:text-rose-300 font-semibold">
                        {broadcastSummary.failureReasons.provider} erreur fournisseur
                      </span>
                    )}
                    {lastBroadcastInviteId && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={handleRetryFailedBroadcast}
                        disabled={broadcastingInviteId !== null}
                        loading={broadcastingInviteId === lastBroadcastInviteId}
                      >
                        Relancer les échecs
                      </Button>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-4">
              <p className="text-sm text-muted leading-relaxed">
                Détail par invité ci-dessous.
                {messaging.any
                  ? ` Les envois réels passent par ${[
                      messaging.email ? 'SendGrid (e-mail)' : '',
                      messaging.whatsapp ? 'UltraMsg (WhatsApp)' : '',
                      messaging.sms ? 'la passerelle SMS' : '',
                    ]
                      .filter(Boolean)
                      .join(', ')
                      .replace(/, ([^,]*)$/, ' et $1')}, configurables dans le panneau Super Admin ou via les variables d’environnement du serveur.`
                  : ''}
              </p>
              <div className="p-4 bg-surface-muted border border-border rounded-2xl space-y-3 max-h-96 overflow-y-auto">
                <div className="text-xs font-bold text-muted border-b border-border pb-2 mb-2">
                  Résultats d&apos;envoi et options de partage manuel :
                </div>
                {broadcastResults.map((res, index) => {
                  const statusMeta = getBroadcastStatusMeta(res.status);
                  return (
                    <div key={res.guestId || index} className="flex flex-col gap-3 py-3 border-b border-border-subtle/80 last:border-0 pb-3 last:pb-0">
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                        <div className="space-y-1 min-w-[200px]">
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="font-bold text-foreground text-sm">{res.guestName}</div>
                            <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-bold border ${statusMeta.classes}`}>
                              {statusMeta.label}
                            </span>
                            {res.channel && (
                              <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-bold bg-surface-muted text-muted border border-border">
                                {res.channel.split(',').map(c => getChannelLabel(c.trim())).join(' + ')}
                              </span>
                            )}
                          </div>
                          <div className="text-muted text-xs truncate max-w-xs">{res.email}</div>
                          {res.phone && (
                            <div className="text-muted text-xs font-mono">{res.phone}</div>
                          )}
                          {res.error && (
                            <div className="text-rose-600 text-xs font-medium bg-rose-50 border border-rose-100 rounded-lg px-2 py-1 mt-1">
                              {res.error}
                            </div>
                          )}
                          {res.channelResults && res.channelResults.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 mt-1">
                              {res.channelResults.map((cr, crIdx) => (
                                <span
                                  key={crIdx}
                                  title={cr.error || undefined}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-bold border ${cr.success && !cr.simulated
                                    ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                    : cr.simulated
                                      ? 'bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                                      : 'bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                                    }`}
                                >
                                  {getChannelLabel(cr.channel)}
                                  {cr.success ? (cr.simulated ? '(simulé)' : '✓') : '✗'}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {/* Open Link */}
                        <a
                          href={publicRsvpLink(res.rsvpLink, res.guestId)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-primary hover:text-primary font-bold transition hover:underline text-xs mr-2"
                        >
                          Ouvrir
                          <ChevronRight className="w-3.5 h-3.5" />
                        </a>

                        {/* Copy Link */}
                        <button
                          type="button"
                          onClick={() => handleCopyLink(res.guestId || index.toString(), publicRsvpLink(res.rsvpLink, res.guestId))}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition ${copiedGuestId === (res.guestId || index.toString())
                            ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                            : 'bg-surface border-border text-muted hover:bg-surface-muted'
                            }`}
                          title="Copier le lien d'invitation"
                        >
                          {copiedGuestId === (res.guestId || index.toString()) ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              Copié !
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copier
                            </>
                          )}
                        </button>

                        {/* WhatsApp */}
                        {messaging.whatsapp && (
                        <a
                          href={getWhatsAppShareUrl(res.guestName, publicRsvpLink(res.rsvpLink, res.guestId), res.phone, res.whatsappBody || res.body)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl text-xs font-bold transition shadow-sm"
                          title="Partager sur WhatsApp"
                        >
                          <WhatsAppIcon tone="current" className="w-3.5 h-3.5" />
                          WhatsApp
                        </a>
                        )}

                        {/* X (Twitter) */}
                        <a
                          href={getXShareUrl(res.guestName, publicRsvpLink(res.rsvpLink, res.guestId), res.body)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-black hover:bg-neutral-800 text-white rounded-xl text-xs font-bold transition shadow-sm"
                          title="Partager sur X"
                        >
                          <XBrandIcon tone="current" className="w-3.5 h-3.5" />
                          X
                        </a>

                        {/* Instagram */}
                        <button
                          type="button"
                          onClick={() => handleCopyLink(res.guestId || index.toString(), publicRsvpLink(res.rsvpLink, res.guestId))}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-foreground hover:opacity-90 text-background rounded-xl text-xs font-bold transition shadow-sm"
                          title="Copier pour Instagram DM"
                        >
                          <InstagramIcon tone="current" className="w-3.5 h-3.5" />
                          Instagram
                        </button>

                        {/* Facebook */}
                        <a
                          href={getFacebookShareUrl(publicRsvpLink(res.rsvpLink, res.guestId))}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-sm"
                          title="Partager sur Facebook"
                        >
                          <FacebookIcon tone="current" className="w-3.5 h-3.5" />
                          Facebook
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="pt-4 border-t border-border-subtle flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setShowBroadcastModal(false);
                  setBroadcastResults(null);
                  setBroadcastMessage('');
                  setBroadcastSummary(null);
                }}
                className="px-6 py-2.5 bg-surface-muted hover:bg-surface text-foreground font-semibold rounded-xl text-sm transition border border-border"
              >
                Fermer
              </button>
            </div>
          </div>
        </EventsFixedOverlay>
      )}

      {/* Individual Guest Sharing Modal */}
      {sharingGuest && (
        <EventsFixedOverlay>
          <div role="dialog" aria-modal="true" aria-labelledby="share-guest-title" className="bg-surface rounded-3xl border border-border shadow-2xl w-full max-w-lg p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-border-subtle pb-4">
              <div className="flex items-center gap-2">
                <div className="bg-primary/10 text-primary p-1.5 rounded-lg">
                  <Share2 className="w-5 h-5" />
                </div>
                <h3 id="share-guest-title" className="text-lg font-bold text-foreground">Partager l'invitation</h3>
              </div>
              <button
                type="button"
                onClick={() => setSharingGuest(null)}
                className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-muted hover:text-foreground transition"
                aria-label="Fermer la fenêtre"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-4">
              <div className="p-4 bg-surface-muted border border-border rounded-2xl space-y-1">
                <div className="text-xs font-bold text-muted ">Destinataire :</div>
                <div className="font-bold text-foreground text-sm">{sharingGuest.firstName} {sharingGuest.lastName}</div>
                <div className="text-muted text-xs">{sharingGuest.email}</div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-muted ">Options de partage direct :</div>
                <div className="grid grid-cols-2 gap-3">
                  {/* Copy Link */}
                  <button
                    type="button"
                    onClick={() => handleCopyLink(sharingGuest.id, getGuestRsvpLink(sharingGuest.id))}
                    className={`flex items-center justify-center gap-2 p-3 rounded-xl border text-sm font-bold transition ${copiedGuestId === sharingGuest.id
                      ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                      : 'bg-surface border-border text-foreground hover:bg-surface-muted'
                      }`}
                  >
                    {copiedGuestId === sharingGuest.id ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-600" />
                        Lien Copié !
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        Copier le lien
                      </>
                    )}
                  </button>

                  {/* WhatsApp */}
                  {messaging.whatsapp && (
                  <a
                    href={getWhatsAppShareUrl(`${sharingGuest.firstName} ${sharingGuest.lastName}`, getGuestRsvpLink(sharingGuest.id), sharingGuest.preferences && typeof sharingGuest.preferences === 'object' ? (sharingGuest.preferences as any).phone : null, getRenderedInvitationBody(sharingGuest, true))}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-2 p-3 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl text-sm font-bold transition shadow-sm"
                  >
                    <WhatsAppIcon tone="current" className="w-4 h-4" />
                    WhatsApp
                  </a>
                  )}

                  {/* X (Twitter) */}
                  <a
                    href={getXShareUrl(`${sharingGuest.firstName} ${sharingGuest.lastName}`, getGuestRsvpLink(sharingGuest.id), getRenderedInvitationBody(sharingGuest))}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-2 p-3 bg-black hover:bg-neutral-800 text-white rounded-xl text-sm font-bold transition shadow-sm"
                  >
                    <XBrandIcon tone="current" className="w-4 h-4" />
                    X
                  </a>

                  {/* Instagram */}
                  <button
                    type="button"
                    onClick={() => handleCopyLink(sharingGuest.id, getGuestRsvpLink(sharingGuest.id))}
                    className="flex items-center justify-center gap-2 p-3 bg-foreground hover:opacity-90 text-background rounded-xl text-sm font-bold transition shadow-sm"
                  >
                    <InstagramIcon tone="current" className="w-4 h-4" />
                    Instagram (Copier)
                  </button>

                  {/* Facebook */}
                  <a
                    href={getFacebookShareUrl(getGuestRsvpLink(sharingGuest.id))}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-2 p-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-bold transition shadow-sm"
                  >
                    <FacebookIcon tone="current" className="w-4 h-4" />
                    Facebook
                  </a>
                </div>
              </div>
            </div>
            <div className="pt-4 border-t border-border-subtle flex justify-end">
              <button
                type="button"
                onClick={() => setSharingGuest(null)}
                className="px-6 py-2.5 bg-surface-muted hover:bg-surface text-foreground font-semibold rounded-xl text-sm transition border border-border"
              >
                Fermer
              </button>
            </div>
          </div>
        </EventsFixedOverlay>
      )}

      <Modal
        open={Boolean(selectedGuestDetails)}
        onClose={() => setSelectedGuestDetails(null)}
        title="Fiche invité"
        description={
          selectedGuestDetails
            ? `${selectedGuestDetails.firstName} ${selectedGuestDetails.lastName}`
            : undefined
        }
        size="md"
        footer={
          <div className="flex w-full gap-2">
            <Button
              type="button"
              variant="secondary"
              className="flex-1"
              onClick={() => setSelectedGuestDetails(null)}
            >
              Fermer
            </Button>
            {selectedGuestDetails ? (
              <Button
                type="button"
                className="flex-1"
                onClick={() => {
                  const guest = selectedGuestDetails;
                  setSelectedGuestDetails(null);
                  handleEditGuestClick(guest);
                }}
              >
                Modifier
              </Button>
            ) : null}
          </div>
        }
      >
        {selectedGuestDetails ? (() => {
          const customFieldDetails = listGuestCustomFieldDetails(
            selectedGuestDetails.preferences,
            getCustomRsvpFields(),
          );
          const guestPhone =
            selectedGuestDetails.phone
            || selectedGuestDetails.preferences?.phone
            || selectedGuestDetails.preferences?.telephone
            || null;
          const guestEmail = displayGuestEmail(selectedGuestDetails.email);
          const invitationSent = selectedGuestDetails.preferences?.invitationLastStatus === 'SENT';
          const invitationFailed = selectedGuestDetails.preferences?.invitationLastStatus === 'FAILED';

          return (
            <div className="space-y-4">
              <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3 rounded-[var(--radius-card)] border border-border bg-surface-muted p-3.5">
                <div>
                  <p className="text-xs font-semibold text-muted ">Nom</p>
                  <p className="font-semibold text-foreground text-sm mt-0.5 break-words">
                    {selectedGuestDetails.firstName} {selectedGuestDetails.lastName}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-muted ">Catégorie</p>
                  <p className="font-semibold text-foreground text-sm mt-0.5">
                    {selectedGuestDetails.category || 'Général'}
                  </p>
                </div>
                <div className="min-[420px]:col-span-2">
                  <p className="text-xs font-semibold text-muted ">E-mail</p>
                  <p className="font-semibold text-foreground text-sm mt-0.5 break-all">
                    {guestEmail || <span className="italic text-muted font-medium">Non renseigné</span>}
                  </p>
                </div>
                <div className="min-[420px]:col-span-2">
                  <p className="text-xs font-semibold text-muted ">{messaging.whatsapp ? 'WhatsApp / téléphone': 'Téléphone'}</p>
                  <p className="font-semibold text-foreground text-sm mt-0.5 break-all">
                    {guestPhone || <span className="italic text-muted font-medium">Non renseigné</span>}
                  </p>
                </div>
              </div>

              <div className="flex flex-col min-[420px]:flex-row min-[420px]:items-center min-[420px]:justify-between gap-2 p-3.5 bg-surface border border-border rounded-[var(--radius-card)]">
                <span className="text-xs font-semibold text-muted ">
                  Réponse
                </span>
                <StatusPill
                  tone={
                    selectedGuestDetails.rsvp === 'ACCEPTED'
                      ? 'emerald'
                      : selectedGuestDetails.rsvp === 'DECLINED'
                        ? 'rose'
                        : 'amber'
                  }
                >
                  {selectedGuestDetails.rsvp === 'ACCEPTED'
                    ? 'Confirmé'
                    : selectedGuestDetails.rsvp === 'DECLINED'
                      ? 'Décliné'
                      : 'Sans réponse'}
                </StatusPill>
              </div>

              <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3">
                <div className="p-3.5 border border-border rounded-[var(--radius-card)]">
                  <p className="text-xs font-semibold text-muted ">Invitation</p>
                  <p className="text-sm font-medium mt-1">
                    {invitationFailed ? (
                      <span className="text-rose-600 dark:text-rose-400">Envoi échoué</span>
                    ) : invitationSent ? (
                      <span className="text-primary">Envoyée</span>
                    ) : (
                      <span className="text-muted">Pas encore envoyée</span>
                    )}
                  </p>
                </div>
                <div className="p-3.5 border border-border rounded-[var(--radius-card)]">
                  <p className="text-xs font-semibold text-muted ">Entrée</p>
                  <p className="text-sm font-medium mt-1">
                    {selectedGuestDetails.checkedInAt
                      ? `Entré le ${new Date(selectedGuestDetails.checkedInAt).toLocaleString('fr-FR')}`
                      : 'Pas encore entré'}
                  </p>
                </div>
              </div>

              <div className="p-3.5 border border-border rounded-[var(--radius-card)] space-y-3 bg-surface">
                <div className="text-xs font-semibold text-muted border-b border-border pb-2 flex items-center gap-1.5">
                  <Utensils className="w-3.5 h-3.5 text-primary" />
                  <span>Repas et notes</span>
                </div>
                <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3">
                  <div>
                    <p className="text-xs font-semibold text-muted ">Menu</p>
                    <p className="font-medium text-foreground text-sm mt-1">
                      {specialMealLabel(selectedGuestDetails.preferences?.specialMeal)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-muted ">Allergies</p>
                    <p className="font-medium text-foreground text-sm mt-1 break-words">
                      {selectedGuestDetails.preferences?.allergies || (
                        <span className="italic text-muted">Aucune</span>
                      )}
                    </p>
                  </div>
                  <div className="min-[420px]:col-span-2">
                    <p className="text-xs font-semibold text-muted ">Notes</p>
                    <p className="font-medium text-foreground text-sm mt-1 break-words">
                      {selectedGuestDetails.preferences?.notes || (
                        <span className="italic text-muted">Aucune note</span>
                      )}
                    </p>
                  </div>
                </div>
              </div>

              {selectedGuestDetails.seatingInvitationPdfUrl ? (
                <a
                  href={selectedGuestDetails.seatingInvitationPdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block text-sm font-semibold text-primary hover:underline"
                >
                  Ouvrir le PDF de placement
                </a>
              ) : null}

              <div className="p-3.5 border border-border rounded-[var(--radius-card)] space-y-3 bg-surface">
                <div className="text-xs font-semibold text-muted border-b border-border pb-2 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-primary" />
                  <span>Champs personnalisés</span>
                  {customFieldDetails.length > 0 && (
                    <span className="ml-auto normal-case tracking-normal text-xs font-medium text-muted">
                      {customFieldDetails.filter((f) => f.answered).length}/{customFieldDetails.length} renseigné
                      {customFieldDetails.filter((f) => f.answered).length > 1 ? 's' : ''}
                    </span>
                  )}
                </div>
                {customFieldDetails.length === 0 ? (
                  <p className="text-xs text-muted italic py-1">
                    Aucun champ personnalisé sur le modèle d&apos;invitation.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {customFieldDetails.map((field) => (
                      <div
                        key={field.key}
                        className="rounded-[var(--radius-button)] border border-border bg-surface-muted/60 px-3 py-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-semibold text-foreground leading-snug">
                            {field.label}
                          </p>
                          {field.typeLabel && (
                            <span className="shrink-0 text-xs font-semibold text-muted px-1.5 py-0.5 rounded bg-surface border border-border">
                              {field.typeLabel}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-sm font-medium text-foreground break-words">
                          {field.answered ? (
                            field.displayValue
                          ) : (
                            <span className="italic text-muted text-xs">Non renseigné</span>
                          )}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })() : null}
      </Modal>
    </div>
  );
}
