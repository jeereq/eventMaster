'use client';

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import StudioLoadingPanel from '@/components/StudioLoadingPanel';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { usePlatformSite } from '@/context/PlatformSiteContext';
import { enabledMarketplaceCities } from '@/lib/platformCities';
import {
  Building2, Trash2, Users, UserPlus, Check, CheckCircle2,
  ChevronLeft, ChevronRight, LayoutGrid, Theater, Tent, Presentation, Edit3, Sparkles, Ruler,
  Globe, GlobeLock, Lock, Eye, AlertTriangle, AlertCircle, ExternalLink, Accessibility, Maximize2, Armchair, X, MoreHorizontal,
} from '@/components/icons';
import {
  ProjectCard, TicketButton, StatusPill, ViewModeToggle, useViewMode, listStackClass, SkeletonRoomsView,
  Button, Modal, EmptyState, Alert, Input, Pagination, usePaginateItems, usePageSize, OverflowMenu,
} from '@/components/ui';
import CatalogueFilterBar, { CatalogueChoicePills, CatalogueFilterField, type CatalogueFilterChip } from '@/components/CatalogueFilterBar';
import { ROOM_TYPE_FILTER_OPTIONS } from '@/lib/catalogueEntityFilters';
import { cn } from '@/lib/cn';
import {
  ChairType,
  LayoutParams,
  RoomLayoutBlueprint,
  RoomType,
  applyRoomAmbiencePreset,
  captureRoomAmbienceFromBlueprint,
  chairTypeLabels,
  generateRoomBlueprint,
  refreshBlueprintMetadata,
  roomTypeDescriptions,
  roomTypeLabels,
} from '@/lib/roomLayoutUtils';
import {
  applyRoomTheme,
  groupThemesByCategory,
  listAvailableThemes,
  roomThemeCategoryLabels,
  type RoomThemeId,
} from '@/lib/roomThemeUtils';
import {
  applyBuildingStoryPreset,
  BUILDING_STORY_PRESETS,
  resolveBuildingPresetId,
} from '@/lib/roomBuildingUtils';
import { PRICE_UNIT_OPTIONS, bookingDateKeys, missingPublishLocation, parseBlockedDates, type VenuePriceUnit } from '@/lib/marketplace';
import { EMPTY_LISTING_DETAILS, parseListingDetails, type ListingDetails } from '@/lib/listingDetails';
import ListingDetailsFields from '@/components/ListingDetailsFields';
import { formatFc } from '@/config/landingPricing';
import BlockedDatesField from '@/components/BlockedDatesField';
import MarketplaceMediaField from '@/components/MarketplaceMediaField';
import MarketplaceFormTabs, { type MarketplaceFormTab } from '@/components/MarketplaceFormTabs';
import LocationPickerMap from '@/components/LocationPickerMap';
import CityLocationFields from '@/components/CityLocationFields';
import { getQuotaLockMessage, getQuotaActionMessage, getRoomTypeLockMessage, ROOM_TYPE_MIN_LEVEL, canPublishVenueCatalog } from '@/lib/planAccess';
import {
  clearRoomLayoutDraft,
  readRoomLayoutDraft,
  writeRoomLayoutDraft,
  WIZARD_DRAFT_KEY,
} from '@/lib/roomLayoutDraft';
import { prependLayoutAction, sanitizeLayoutActions } from '@/lib/layoutActionLog';
import PlanCreationPath from '@/components/PlanCreationPath';
import RoomLayoutsPanel, { type LayoutEditTarget } from '@/components/room/RoomLayoutsPanel';
import LayoutThumbnailCapture from '@/components/room/LayoutThumbnailCapture';
import { useRoomCardThumbs } from '@/components/room/useRoomCardThumbs';
import { uploadDataUrlImage } from '@/lib/cloudinaryUpload';
import { MAIN_LAYOUT_ID, MAIN_LAYOUT_NAME, venueLayoutsApi, type MakeMainResult, type RoomLayoutRecord } from '@/lib/venueLayoutsApi';
import { LockedSectionCard } from '@/components/room/EditorLocks';
import GuestDressCodePicker from '@/components/room/GuestDressCodePicker';
import { DEFAULT_GUEST_SIMULATION, GUEST_FILL_CHOICES } from '@/lib/roomGuestSimulation';
import RoomPublicPublicationForm, { type RoomPublicationDraft } from '@/components/room/RoomPublicPublicationForm';
import { calculateBlueprintCapacity } from '@/lib/roomLayoutUtils';
import { roomEditorCapabilities } from '@/lib/roomEditorAccess';
import {
  applyRoomPlanVisionDraft,
  clearRoomPlanAiDraft,
  emptyRoomPlanSeed,
  loadRoomPlanAiDraft,
} from '@/lib/roomPlanAi';

const RoomLayoutPreview = dynamic(() => import('@/components/RoomLayoutPreview'), {
  ssr: false,
  loading: () => (
    <div className="h-full min-h-24 w-full bg-surface-muted" role="status" aria-label="Chargement du plan" />
  ),
});

const RoomLayoutEditor = dynamic(() => import('@/components/RoomLayoutEditor'), {
  ssr: false,
  loading: () => (
    <StudioLoadingPanel
      label="Chargement de l’éditeur de salle"
      hint="Plan 2D et vue 3D arrivent dans un instant."
    />
  ),
});

const iconActionClass =
  'inline-flex items-center justify-center min-h-11 min-w-11 p-2 text-muted hover:text-foreground hover:bg-surface-muted rounded-[var(--radius-button)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';

/** Chiffres clés d’une salle, lus depuis le plan (repli sur la capacité saisie). */
function getRoomFacts(room: RoomItem) {
  const blueprint = room.layoutBlueprint;
  const widthM = blueprint?.canvas?.widthM;
  const heightM = blueprint?.canvas?.heightM;
  const pmrSeats = blueprint?.metadata?.totalPmrSeats ?? 0;
  return {
    seats: blueprint?.metadata?.totalSeats || room.capacity || 0,
    surface: widthM && heightM ? Math.round(widthM * heightM) : null,
    dims: widthM && heightM ? `${widthM}×${heightM} m` : null,
    tables: blueprint?.furniture?.filter((f) => f.kind === 'table').length ?? 0,
    pmr: Boolean(blueprint?.metadata?.hasPmrAccess) || pmrSeats > 0,
    pmrSeats,
  };
}

/** Chiffres clés de la fiche d’une salle : les valeurs inconnues ne sont pas affichées. */
function RoomDetailFacts({ room }: { room: RoomItem }) {
  const facts = getRoomFacts(room);
  const items = [
    facts.seats ? { label: 'Capacité', value: `${facts.seats} places` } : null,
    facts.dims ? { label: 'Dimensions', value: facts.dims } : null,
    facts.surface ? { label: 'Surface', value: `${facts.surface} m²` } : null,
    facts.pmr ? { label: 'Accès PMR', value: facts.pmrSeats > 0 ? `${facts.pmrSeats} places` : 'Oui' } : null,
  ].filter((item): item is { label: string; value: string } => item !== null);
  if (items.length === 0) return null;
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-3">
      {items.map((item) => (
        <div key={item.label}>
          <dt className="text-xs text-muted">{item.label}</dt>
          <dd className="mt-0.5 text-sm font-semibold text-foreground tabular-nums">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Réponse 409 du serveur : la salle a été enregistrée ailleurs depuis notre dernière lecture. */
function isRoomConflictError(err: unknown): err is { message?: string; status: number; data?: { room?: RoomItem | null } } {
  const e = err as { status?: number; data?: { code?: string } } | null;
  return e?.status === 409 && e?.data?.code === 'ROOM_CONFLICT';
}

interface RoomStaffItem {
  id: string;
  staffRole: 'MANAGER' | 'PROTOCOL';
  user: { id: string; name: string | null; email: string; orgRole: string | null };
}

interface RoomItem {
  id: string;
  name: string;
  description: string | null;
  capacity: number | null;
  floor: string | null;
  location: string | null;
  roomType: RoomType;
  layoutBlueprint: RoomLayoutBlueprint | null;
  /** Nom donné à la disposition principale (le plan de la salle). */
  layoutName?: string | null;
  /** Date de dernière modification côté serveur (contrôle de version). */
  updatedAt?: string;
  staff: RoomStaffItem[];
  venueListing?: {
    id: string;
    slug: string;
    isPublic: boolean;
    headline: string | null;
    city: string | null;
    commune?: string | null;
    neighborhood?: string | null;
    address: string | null;
    priceFromFc: number | null;
    priceUnit: VenuePriceUnit;
    quotaMin?: number | null;
    quotaMax?: number | null;
    photos: string[] | null;
    blockedDates?: unknown;
    bookings?: Array<{ eventDate: string; eventEndDate?: string | null }>;
    latitude: number | null;
    longitude: number | null;
    details?: unknown;
  } | null;
  _count?: { events: number };
}

interface TeamMemberOption {
  id: string;
  name: string | null;
  email: string;
  isOwner?: boolean;
}

const roleLabels: Record<string, string> = {
  MANAGER: 'Manager de salle',
  PROTOCOL: 'Protocole de salle',
};

const roomTypeIcons: Record<RoomType, React.ReactNode> = {
  SIMPLE: <Building2 className="w-5 h-5" />,
  BANQUET: <LayoutGrid className="w-5 h-5" />,
  CONFERENCE: <Presentation className="w-5 h-5" />,
  AMPHITHEATER: <Theater className="w-5 h-5" />,
  TENT: <Tent className="w-5 h-5" />,
  CUSTOM: <Sparkles className="w-5 h-5" />,
};

const selectableRoomTypes: RoomType[] = ['SIMPLE', 'BANQUET', 'CONFERENCE', 'AMPHITHEATER', 'TENT', 'CUSTOM'];

/** Groupes ergonomiques pour le choix du type (création). */
const ROOM_TYPE_THEME_GROUPS: Array<{
  id: string;
  label: string;
  hint: string;
  types: RoomType[];
}> = [
  {
    id: 'reception',
    label: 'Réception & cérémonie',
    hint: 'Mariages, galas, dîners assis',
    types: ['BANQUET', 'SIMPLE'],
  },
  {
    id: 'pro',
    label: 'Conférence & spectacle',
    hint: 'Séminaires, amphithéâtre, plateaux',
    types: ['CONFERENCE', 'AMPHITHEATER'],
  },
  {
    id: 'outdoor',
    label: 'Extérieur',
    hint: 'Tentes et espaces ouverts',
    types: ['TENT'],
  },
  {
    id: 'custom',
    label: 'Sur mesure',
    hint: 'Plan libre ou importé',
    types: ['CUSTOM'],
  },
];

const defaultParams: Record<RoomType, LayoutParams> = {
  SIMPLE: {},
  BANQUET: { tableCount: 8, tableShape: 'round', seatsPerTable: 8, chairType: 'BANQUET', totalSeats: 64 },
  CONFERENCE: { rowCount: 6, seatsPerRow: 10, chairType: 'THEATER' },
  AMPHITHEATER: { tierCount: 3, rowsPerTier: 2, seatsPerRow: 12, chairType: 'THEATER' },
  TENT: { tentWidthM: 15, tentLengthM: 20, tableCount: 6, seatsPerTable: 8, chairType: 'BANQUET' },
  CUSTOM: {},
};

const WIZARD_STEPS_BASE = [
  { id: 1, label: 'Identité', shortLabel: 'Identité' },
  { id: 2, label: 'Type', shortLabel: 'Type' },
  { id: 3, label: 'Structure', shortLabel: 'Structure' },
] as const;

const WIZARD_STEPS_WITH_PUBLISH = [
  { id: 1, label: 'Identité', shortLabel: 'Identité' },
  { id: 2, label: 'Type', shortLabel: 'Type' },
  { id: 3, label: 'Structure', shortLabel: 'Structure' },
  { id: 4, label: 'Publication', shortLabel: 'Publication' },
] as const;

function createDefaultListingDraft(initialName = '', initialLocation = ''): RoomPublicationDraft {
  return {
    isPublic: false,
    headline: initialName,
    city: '',
    commune: '',
    neighborhood: '',
    address: initialLocation,
    priceFromFc: '',
    priceUnit: 'EVENT' as VenuePriceUnit,
    quotaMin: '',
    quotaMax: '',
    photos: [],
    blockedDates: [],
    bookedDates: [],
    latitude: '',
    longitude: '',
    details: { ...EMPTY_LISTING_DETAILS },
  };
}

function createListingDraftFromRoom(room: RoomItem): RoomPublicationDraft {
  const listing = room.venueListing;
  const photos = Array.isArray(listing?.photos) ? listing.photos.filter(Boolean) : [];
  return {
    isPublic: Boolean(listing?.isPublic),
    headline: listing?.headline || room.name,
    city: listing?.city || '',
    commune: listing?.commune || '',
    neighborhood: listing?.neighborhood || '',
    address: listing?.address || room.location || '',
    priceFromFc: listing?.priceFromFc != null ? String(listing.priceFromFc) : '',
    priceUnit: (listing?.priceUnit as VenuePriceUnit) || 'EVENT',
    quotaMin: listing?.quotaMin != null ? String(listing.quotaMin) : '',
    quotaMax: listing?.quotaMax != null ? String(listing.quotaMax) : '',
    photos,
    blockedDates: parseBlockedDates(listing?.blockedDates),
    bookedDates: parseBlockedDates((listing?.bookings || []).flatMap((b) => bookingDateKeys(b))),
    latitude: listing?.latitude != null ? String(listing.latitude) : '',
    longitude: listing?.longitude != null ? String(listing.longitude) : '',
    details: parseListingDetails(listing?.details),
  };
}

type WizardPlanTab = 'structure' | 'capacite' | 'ambiance' | 'editeur';

const CANVAS_PARAM_KEYS = new Set<keyof LayoutParams>([
  'canvasWidthM',
  'canvasHeightM',
  'tentWidthM',
  'tentLengthM',
]);

function buildWizardBlueprint(
  type: RoomType,
  params: LayoutParams,
  prev: RoomLayoutBlueprint | null,
  fallbackPreset: string | null = 'duplex',
): RoomLayoutBlueprint {
  let next = refreshBlueprintMetadata(generateRoomBlueprint(type, params));
  const presetId = resolveBuildingPresetId(prev) ?? fallbackPreset;
  if (presetId) {
    next = applyBuildingStoryPreset(next, presetId);
  }
  if (prev?.metadata.roomThemeId) {
    next = applyRoomTheme(next, prev.metadata.roomThemeId as RoomThemeId, { keepFloor: false });
  }
  return next;
}

const fieldClass =
  'w-full min-h-11 px-3 py-2 rounded-[var(--radius-button)] border border-border bg-surface-muted text-base sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary';

const labelClass = 'block text-xs font-semibold text-foreground mb-1.5';

function ParamSelect({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="block min-w-0">
      <span className={labelClass}>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={fieldClass}>
        {children}
      </select>
    </label>
  );
}

function ParamNumber({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  return (
    <Input
      type="number"
      inputMode="numeric"
      label={label}
      min={min}
      max={max}
      value={Number.isFinite(value) ? value : ''}
      onChange={(e) => onChange(parseInt(e.target.value, 10))}
      className="text-base sm:text-sm min-h-11"
    />
  );
}

export default function RoomsManagement({ headerAction }: { headerAction?: React.ReactNode } = {}) {
  const aiDraftConsumed = useRef(false);
  const { planFeatures, planQuota, tenant, planName, refreshProfile, refreshPlanFeatures } = useAuth();
  /** Nom commercial du forfait (base) ; l'identifiant brut seulement si le nom n'est pas chargé. */
  const planLabel = planName || tenant?.plan || null;
  const { site } = usePlatformSite();
  const marketplaceCities = enabledMarketplaceCities(site);
  const canCatalogPublish = canPublishVenueCatalog(planFeatures, planQuota, tenant?.plan);
  const wizardSteps = canCatalogPublish ? WIZARD_STEPS_WITH_PUBLISH : WIZARD_STEPS_BASE;
  const maxWizardStep = wizardSteps.length;
  const { mode: roomsViewMode, setViewMode: setRoomsViewMode, columns: roomsColumns, setGridColumns: setRoomsColumns, gridClassName: roomsGridClass } = useViewMode('em-view-rooms', 'grid', 3);
  const [roomsPage, setRoomsPage] = useState(1);
  const [roomsPageSize, setRoomsPageSize] = usePageSize('org-rooms', 9);
  const [roomQuery, setRoomQuery] = useState('');
  const [filterRoomType, setFilterRoomType] = useState('');
  const [filterVisibility, setFilterVisibility] = useState<'all' | 'public' | 'hidden'>('all');
  const [filterCity, setFilterCity] = useState('');
  const [rooms, setRooms] = useState<RoomItem[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [teamMembers, setTeamMembers] = useState<TeamMemberOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showWizard, setShowWizard] = useState(false);
  const [wizardStep, setWizardStep] = useState(1);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [floor, setFloor] = useState('');
  const [location, setLocation] = useState('');
  const [hasPmrAccess, setHasPmrAccess] = useState(false);
  const [roomType, setRoomType] = useState<RoomType>('BANQUET');
  const [layoutParams, setLayoutParams] = useState<LayoutParams>(defaultParams.BANQUET);
  const [blueprintDraft, setBlueprintDraft] = useState<RoomLayoutBlueprint | null>(null);
  const [wizardPlanTab, setWizardPlanTab] = useState<WizardPlanTab>('structure');
  const [focusPlanImport, setFocusPlanImport] = useState(false);
  const [pendingPlanPhoto, setPendingPlanPhoto] = useState<File | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [farthestStep, setFarthestStep] = useState(1);
  const [nameAttempted, setNameAttempted] = useState(false);
  const [editNameAttempted, setEditNameAttempted] = useState(false);
  const [roomToDelete, setRoomToDelete] = useState<RoomItem | null>(null);
  const [deletingRoom, setDeletingRoom] = useState(false);
  const notesFieldId = useId();
  const editNotesFieldId = useId();
  const [editingRoom, setEditingRoom] = useState<RoomItem | null>(null);
  const [viewingRoom, setViewingRoom] = useState<RoomItem | null>(null);
  const [editBlueprint, setEditBlueprint] = useState<RoomLayoutBlueprint | null>(null);
  const [editMeta, setEditMeta] = useState({ name: '', floor: '', location: '', description: '', hasPmrAccess: false });
  const [editPane, setEditPane] = useState<'identite' | 'elements' | 'layouts' | 'publication'>('identite');
  const [editElementsReady, setEditElementsReady] = useState(false);
  const [savingLayout, setSavingLayout] = useState(false);
  /** Disposition ouverte dans l'éditeur : la principale (plan de la salle) ou une disposition enregistrée. */
  const [editTarget, setEditTarget] = useState<LayoutEditTarget>({ id: MAIN_LAYOUT_ID, name: MAIN_LAYOUT_NAME });
  const editTargetRef = useRef<LayoutEditTarget>({ id: MAIN_LAYOUT_ID, name: MAIN_LAYOUT_NAME });
  /** Dispositions enregistrées, pour le sélecteur de l'éditeur. */
  const [editLayoutChoices, setEditLayoutChoices] = useState<RoomLayoutRecord[]>([]);
  const [switchingTarget, setSwitchingTarget] = useState(false);
  /** Vignette à recalculer après modification d'une disposition enregistrée. */
  const [thumbJob, setThumbJob] = useState<{ roomId: string; layoutId: string; blueprint: RoomLayoutBlueprint } | null>(null);
  /** La disposition ouverte a été modifiée depuis son ouverture (sa vignette est à refaire). */
  const targetTouchedRef = useRef(false);
  const [wizardDraftSavedAt, setWizardDraftSavedAt] = useState<string | null>(null);
  const [wizardDraftRestored, setWizardDraftRestored] = useState(false);
  const [editSaveStatus, setEditSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error' | 'conflict'>('idle');
  /** Plan modifié ailleurs pendant l’édition : version serveur en attente de décision. */
  const [editConflict, setEditConflict] = useState<{ message: string; room: RoomItem | null } | null>(null);
  const editConflictRef = useRef(false);
  /** Version serveur sur laquelle repose le plan en cours d’édition. */
  const serverUpdatedAtRef = useRef<string | null>(null);
  /** Les sauvegardes partent l’une après l’autre : jamais de faux conflit avec soi-même. */
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());
  const [editSavedAt, setEditSavedAt] = useState<string | null>(null);
  const editDirtyRef = useRef(false);
  const editSessionRef = useRef(0);
  const editGenRef = useRef(0);
  const editSnapshotRef = useRef<{
    room: RoomItem | null;
    blueprint: RoomLayoutBlueprint | null;
    meta: { name: string; floor: string; location: string; description: string };
  }>({ room: null, blueprint: null, meta: { name: '', floor: '', location: '', description: '' } });

  const formatDraftClock = (iso: string | null) => {
    if (!iso) return '';
    return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  };

  const [assignRoomId, setAssignRoomId] = useState<string | null>(null);
  const [assignUserId, setAssignUserId] = useState('');
  const [assignRole, setAssignRole] = useState<'MANAGER' | 'PROTOCOL'>('PROTOCOL');
  const [staffToRemove, setStaffToRemove] = useState<string | null>(null);
  const [staffBusy, setStaffBusy] = useState(false);
  const [staffError, setStaffError] = useState('');
  const [listingRoom, setListingRoom] = useState<RoomItem | null>(null);
  const [wizardListingDraft, setWizardListingDraft] = useState<RoomPublicationDraft>(() => createDefaultListingDraft());
  const [editListingDraft, setEditListingDraft] = useState<RoomPublicationDraft>(() => createDefaultListingDraft());
  const [listingDraft, setListingDraft] = useState<RoomPublicationDraft>(() => createDefaultListingDraft());
  const [savingListing, setSavingListing] = useState(false);
  const [listingTab, setListingTab] = useState<MarketplaceFormTab>('details');

  const allowedRoomTypes = useMemo(() => {
    if (!planFeatures) return selectableRoomTypes;
    const allowed = planFeatures.allowedRoomTypes?.length
      ? planFeatures.allowedRoomTypes
      : ['SIMPLE'];
    return selectableRoomTypes.filter((t) => allowed.includes(t));
  }, [planFeatures]);

  const roomsQuotaMsg = getQuotaLockMessage('rooms', planQuota);

  const roomsAtLimit = Boolean(
    planQuota &&
    planQuota.limits.maxRooms < 9999 &&
    planQuota.usage.rooms >= planQuota.limits.maxRooms,
  );

  const filteredRooms = useMemo(() => {
    const q = roomQuery.trim().toLowerCase();
    return rooms.filter((room) => {
      const listing = room.venueListing;
      const hay = [
        room.name,
        room.description,
        room.floor,
        room.location,
        listing?.headline,
        listing?.city,
        listing?.commune,
        listing?.neighborhood,
      ].filter(Boolean).join(' ').toLowerCase();
      const matchesSearch = !q || hay.includes(q);
      const matchesType = !filterRoomType || room.roomType === filterRoomType;
      const isPublic = Boolean(listing?.isPublic);
      const matchesVisibility = filterVisibility === 'all'
        || (filterVisibility === 'public' && isPublic)
        || (filterVisibility === 'hidden' && !isPublic);
      const matchesCity = !filterCity || (listing?.city || '').toLowerCase() === filterCity.toLowerCase();
      return matchesSearch && matchesType && matchesVisibility && matchesCity;
    });
  }, [rooms, roomQuery, filterRoomType, filterVisibility, filterCity]);
  const pagedRooms = usePaginateItems(filteredRooms, roomsPage, roomsPageSize);
  // Cartes en grille : une vue 3D de chaque salle, rendue une fois puis gardée dans le navigateur.
  const roomThumbs = useRoomCardThumbs(roomsViewMode === 'grid' ? (pagedRooms as RoomItem[]) : []);

  useEffect(() => {
    setRoomsPage(1);
  }, [roomQuery, filterRoomType, filterVisibility, filterCity, roomsPageSize]);

  const stampLayoutAction = (blueprint: RoomLayoutBlueprint, message: string) => ({
    ...blueprint,
    metadata: {
      ...blueprint.metadata,
      layoutActions: prependLayoutAction(
        sanitizeLayoutActions(blueprint.metadata.layoutActions),
        message,
        'template',
      ),
    },
  });

  const regenerateBlueprint = () => {
    setBlueprintDraft((prev) => stampLayoutAction(
      buildWizardBlueprint(roomType, layoutParams, prev),
      'Plan régénéré depuis les paramètres',
    ));
  };

  const resetWizard = () => {
    setWizardStep(1);
    setName('');
    setDescription('');
    setFloor('');
    setLocation('');
    setHasPmrAccess(false);
    const initialType = allowedRoomTypes.includes('BANQUET') ? 'BANQUET' : allowedRoomTypes[0] || 'SIMPLE';
    setRoomType(initialType);
    setLayoutParams(defaultParams[initialType]);
    setBlueprintDraft(null);
    setWizardPlanTab('structure');
    setFocusPlanImport(false);
    setConfirmDiscard(false);
    setFarthestStep(1);
    setNameAttempted(false);
    setWizardDraftRestored(false);
    setWizardDraftSavedAt(null);
    setWizardListingDraft(createDefaultListingDraft());
  };

  const closeWizard = () => {
    setShowWizard(false);
    resetWizard();
  };

  const defaultInitialRoomType = allowedRoomTypes.includes('BANQUET') ? 'BANQUET' : allowedRoomTypes[0] || 'SIMPLE';
  const wizardIsDirty = Boolean(
    name.trim() || description.trim() || floor.trim() || location.trim() || farthestStep > 1 || roomType !== defaultInitialRoomType,
  );

  const requestCloseWizard = () => {
    if (saving) return;
    if (wizardIsDirty) {
      setConfirmDiscard(true);
      return;
    }
    closeWizard();
  };

  const startFreshWizard = () => {
    resetWizard();
    const initialType = allowedRoomTypes.includes('BANQUET') ? 'BANQUET' : allowedRoomTypes[0] || 'SIMPLE';
    setBlueprintDraft(buildWizardBlueprint(initialType, defaultParams[initialType], null));
  };

  const openWizard = () => {
    if (roomsAtLimit) {
      setError(getQuotaActionMessage('rooms', planQuota, planLabel));
      return;
    }
    setError('');
    void (async () => {
      const draft = await readRoomLayoutDraft(tenant?.id, WIZARD_DRAFT_KEY);
      if (draft?.blueprint) {
        const w = draft.wizard;
        setName(w?.name ?? '');
        setDescription(w?.description ?? '');
        setFloor(w?.floor ?? '');
        setLocation(w?.location ?? '');
        if (w?.roomType) setRoomType(w.roomType);
        if (w?.layoutParams) setLayoutParams(w.layoutParams);
        setWizardStep(w?.wizardStep && w.wizardStep >= 1 && w.wizardStep <= 3 ? w.wizardStep : 1);
        setWizardPlanTab(w?.wizardPlanTab ?? 'structure');
        setFarthestStep(w?.farthestStep ?? w?.wizardStep ?? 1);
        setNameAttempted(false);
        setConfirmDiscard(false);
        setBlueprintDraft(refreshBlueprintMetadata(draft.blueprint));
        setWizardDraftRestored(true);
        setWizardDraftSavedAt(draft.savedAt);
        setShowWizard(true);
        return;
      }
      startFreshWizard();
      setShowWizard(true);
    })();
  };

  useEffect(() => {
    if (aiDraftConsumed.current) return;
    if (typeof window === 'undefined' || new URLSearchParams(window.location.search).get('aiDraft') !== '1') return;
    if (!planFeatures) return;
    if (roomsAtLimit) {
      setError(getQuotaActionMessage('rooms', planQuota, planLabel));
      return;
    }
    const stored = loadRoomPlanAiDraft();
    if (!stored?.draft) return;
    aiDraftConsumed.current = true;
    const type = (
      stored.roomType && allowedRoomTypes.includes(stored.roomType as RoomType)
        ? stored.roomType
        : allowedRoomTypes.includes('BANQUET') ? 'BANQUET' : allowedRoomTypes[0] || 'SIMPLE'
    ) as RoomType;
    const caps = roomEditorCapabilities(
      planFeatures.roomEditorLevel,
      planFeatures.roomThemesFixtures === true,
    );
    const applied = applyRoomPlanVisionDraft(
      emptyRoomPlanSeed(type, stored.widthM ?? 20, stored.heightM ?? 16),
      stored.draft,
      caps,
      { imageUrl: stored.imageUrl },
    );
    const importedCount = applied.selection.length;
    resetWizard();
    setRoomType(type);
    setLayoutParams(defaultParams[type]);
    // Thème de la soirée et invités avec photo choisis dans le simulateur (photos selon le forfait).
    const importedPortraits = planFeatures.guestPhotoAvatars === true ? stored.guestPortraits : undefined;
    const withGuests = {
      ...applied.blueprint,
      metadata: {
        ...applied.blueprint.metadata,
        ...(stored.guestDressCode ? { guestDressCode: stored.guestDressCode } : {}),
        ...(importedPortraits?.length ? { guestPortraits: importedPortraits } : {}),
        ...(stored.guestSimulation && planFeatures.guestAvatars !== false ? { guestSimulation: stored.guestSimulation } : {}),
      },
    };
    setBlueprintDraft(stampLayoutAction(
      refreshBlueprintMetadata(withGuests),
      importedCount > 0
        ? `Plan IA importé (${importedCount} éléments)`
        : 'Plan IA importé — aucun mobilier déduit',
    ));
    setWizardStep(3);
    setWizardPlanTab('editeur');
    setFarthestStep(3);
    setShowWizard(true);
    setSuccess(
      importedCount > 0
        ? `Plan IA chargé : ${importedCount} éléments. Nommez la salle, puis créez-la.`
        : 'Plan IA chargé sans mobilier. Placez les tables avant de créer la salle.',
    );
    clearRoomPlanAiDraft();
    window.history.replaceState({}, '', '/dashboard/rooms');
  }, [allowedRoomTypes, roomsAtLimit, planFeatures, planQuota, planLabel]);

  const goToStep = (step: number) => {
    if (step > 1 && !name.trim()) {
      setNameAttempted(true);
      setWizardStep(1);
      return;
    }
    if (step === 3 && (wizardStep < 3 || wizardPlanTab === 'editeur')) {
      setWizardPlanTab('structure');
    }
    if (step === 4) {
      const blueprintCapacity = blueprintDraft ? calculateBlueprintCapacity(blueprintDraft) : 0;
      setWizardListingDraft((prev) => ({
        ...prev,
        headline: prev.headline.trim() ? prev.headline : name.trim(),
        address: prev.address.trim() ? prev.address : location.trim(),
        quotaMax: prev.quotaMax.trim() ? prev.quotaMax : (blueprintCapacity > 0 ? String(blueprintCapacity) : ''),
        details: {
          ...prev.details,
          description: prev.details?.description?.trim() ? prev.details.description : description.trim(),
        },
      }));
    }
    setWizardStep(step);
    setFarthestStep((current) => Math.max(current, step));
  };

  const nameError = nameAttempted && !name.trim()
    ? 'Indiquez le nom de la salle pour continuer.'
    : undefined;

  const load = async () => {
    setLoading(true);
    try {
      const [roomsData, teamData] = await Promise.all([
        api.get('/rooms'),
        api.get('/team'),
      ]);
      setRooms(roomsData.rooms || []);
      setCanManage(Boolean(roomsData.canManage));
      setTeamMembers((teamData.members || []).filter((m: TeamMemberOption) => !m.isOwner));
    } catch (err: any) {
      setError(err.message || 'Impossible de charger les salles.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  editSnapshotRef.current = { room: editingRoom, blueprint: editBlueprint, meta: editMeta };

  useEffect(() => {
    if (!showWizard || !blueprintDraft || !tenant?.id) return;
    const timer = window.setTimeout(() => {
      void writeRoomLayoutDraft({
        tenantId: tenant.id,
        roomKey: WIZARD_DRAFT_KEY,
        blueprint: blueprintDraft,
        wizard: {
          name,
          description,
          floor,
          location,
          roomType,
          layoutParams,
          wizardStep,
          wizardPlanTab,
          farthestStep,
        },
      }).then((draft) => setWizardDraftSavedAt(draft.savedAt));
    }, 400);
    return () => window.clearTimeout(timer);
  }, [
    showWizard,
    blueprintDraft,
    name,
    description,
    floor,
    location,
    roomType,
    layoutParams,
    wizardStep,
    wizardPlanTab,
    farthestStep,
    tenant?.id,
  ]);

  const mergeServerRoom = useCallback((roomId: string, updated: RoomItem) => {
    if (updated.updatedAt) serverUpdatedAtRef.current = updated.updatedAt;
    const merge = (item: RoomItem): RoomItem => ({
      ...item,
      ...updated,
      venueListing: updated.venueListing ?? item.venueListing,
      staff: updated.staff ?? item.staff,
    });
    setRooms((prev) => prev.map((item) => (item.id === roomId ? merge(item) : item)));
    setEditingRoom((current) => (current && current.id === roomId ? merge(current) : current));
  }, []);

  const openEditConflict = useCallback((err: { message?: string; data?: { room?: RoomItem | null } }) => {
    editConflictRef.current = true;
    setEditConflict({
      message: err.message || 'Ce plan a été modifié ailleurs.',
      room: err.data?.room ?? null,
    });
    setEditSaveStatus('conflict');
  }, []);

  /** Envoie le plan courant au serveur, à la suite des sauvegardes déjà en cours. */
  const queueServerSave = useCallback((roomId: string, tenantId: string) => {
    const run = async () => {
      const snap = editSnapshotRef.current;
      if (!snap.blueprint || !snap.room || snap.room.id !== roomId) return;
      if (editConflictRef.current || !editDirtyRef.current) return;
      const gen = editGenRef.current;
      setEditSaveStatus('saving');
      const target = editTargetRef.current;
      if (target.id !== MAIN_LAYOUT_ID) {
        // Disposition enregistrée : son plan va dans la disposition, l'identité reste sur la salle.
        try {
          await venueLayoutsApi.update(roomId, target.id, { blueprint: snap.blueprint });
          const updated: RoomItem = await api.put(`/rooms/${roomId}`, {
            name: snap.meta.name.trim() || snap.room.name,
            description: snap.meta.description.trim() || undefined,
            floor: snap.meta.floor.trim() || undefined,
            location: snap.meta.location.trim() || undefined,
            expectedUpdatedAt: serverUpdatedAtRef.current ?? undefined,
          });
          if (editGenRef.current === gen) editDirtyRef.current = false;
          setEditSaveStatus(editGenRef.current === gen ? 'saved' : 'saving');
          setEditSavedAt(new Date().toISOString());
          mergeServerRoom(roomId, updated);
        } catch (err) {
          if (isRoomConflictError(err)) {
            openEditConflict(err);
            return;
          }
          setEditSaveStatus('error');
          setError((err as { message?: string }).message || 'Le dernier changement n’a pas pu être enregistré sur le serveur.');
        }
        return;
      }
      try {
        const updated: RoomItem = await api.put(`/rooms/${roomId}`, {
          name: snap.meta.name.trim() || snap.room.name,
          description: snap.meta.description.trim() || undefined,
          floor: snap.meta.floor.trim() || undefined,
          location: snap.meta.location.trim() || undefined,
          layoutBlueprint: snap.blueprint,
          roomType: snap.blueprint.roomType,
          expectedUpdatedAt: serverUpdatedAtRef.current ?? undefined,
        });
        if (editGenRef.current === gen) editDirtyRef.current = false;
        setEditSaveStatus(editGenRef.current === gen ? 'saved' : 'saving');
        setEditSavedAt(new Date().toISOString());
        mergeServerRoom(roomId, updated);
        await writeRoomLayoutDraft({
          tenantId,
          roomKey: roomId,
          blueprint: snap.blueprint,
          editMeta: snap.meta,
          pendingServerSync: editDirtyRef.current,
          serverUpdatedAt: serverUpdatedAtRef.current,
        });
      } catch (err) {
        if (isRoomConflictError(err)) {
          openEditConflict(err);
          return;
        }
        setEditSaveStatus('error');
        setError((err as { message?: string }).message || 'Le dernier changement n’a pas pu être enregistré sur le serveur.');
      }
    };
    const next = saveChainRef.current.then(run, run);
    saveChainRef.current = next;
    return next;
  }, [mergeServerRoom, openEditConflict]);

  useEffect(() => {
    if (!editingRoom || !editBlueprint || !tenant?.id || !editDirtyRef.current) return;
    const roomId = editingRoom.id;
    const tenantId = tenant.id;
    const localTimer = window.setTimeout(() => {
      const snap = editSnapshotRef.current;
      if (!snap.blueprint || !snap.room) return;
      // Le brouillon local ne couvre que le plan de la salle : une disposition enregistrée
      // est sauvegardée directement sur le serveur.
      if (editTargetRef.current.id !== MAIN_LAYOUT_ID) return;
      void writeRoomLayoutDraft({
        tenantId,
        roomKey: roomId,
        blueprint: snap.blueprint,
        editMeta: snap.meta,
        pendingServerSync: true,
        serverUpdatedAt: serverUpdatedAtRef.current,
      });
    }, 350);
    const serverTimer = window.setTimeout(() => {
      if (editConflictRef.current) return;
      void queueServerSave(roomId, tenantId);
    }, 1400);
    return () => {
      window.clearTimeout(localTimer);
      window.clearTimeout(serverTimer);
    };
  }, [editingRoom, editBlueprint, editMeta, tenant?.id, queueServerSave]);

  /** Conflit : on abandonne ses changements et on repart de la version du serveur. */
  const resolveConflictWithServer = () => {
    const room = editConflict?.room;
    editConflictRef.current = false;
    setEditConflict(null);
    if (!room) {
      closeEditLayout();
      void load();
      return;
    }
    mergeServerRoom(room.id, room);
    const bp = room.layoutBlueprint as RoomLayoutBlueprint | null;
    setEditMeta({
      name: room.name,
      floor: room.floor || '',
      location: room.location || '',
      description: room.description || '',
      hasPmrAccess: bp?.metadata?.hasPmrAccess ?? false,
    });
    setEditBlueprint(bp
      ? refreshBlueprintMetadata({ ...bp })
      : refreshBlueprintMetadata(generateRoomBlueprint(room.roomType || 'SIMPLE')));
    editGenRef.current += 1;
    editDirtyRef.current = false;
    setEditSaveStatus('idle');
    setEditSavedAt(null);
    void clearRoomLayoutDraft(tenant?.id, room.id);
  };

  /** Conflit : on garde sa version et elle remplace celle du serveur. */
  const resolveConflictWithMine = () => {
    const room = editConflict?.room;
    serverUpdatedAtRef.current = room?.updatedAt ?? null;
    editConflictRef.current = false;
    setEditConflict(null);
    if (!editingRoom || !tenant?.id) return;
    editGenRef.current += 1;
    editDirtyRef.current = true;
    void queueServerSave(editingRoom.id, tenant.id);
  };

  const markEditDirty = () => {
    editGenRef.current += 1;
    editDirtyRef.current = true;
    targetTouchedRef.current = true;
  };

  const applyEditTarget = (target: LayoutEditTarget) => {
    editTargetRef.current = target;
    setEditTarget(target);
    targetTouchedRef.current = false;
  };

  /** Si la disposition enregistrée ouverte a changé, sa vignette est recalculée en arrière-plan. */
  const queueTargetThumbnail = (roomId: string) => {
    const target = editTargetRef.current;
    const blueprint = editSnapshotRef.current.blueprint;
    if (target.id === MAIN_LAYOUT_ID || !targetTouchedRef.current || !blueprint) return;
    setThumbJob({ roomId, layoutId: target.id, blueprint });
  };

  /** Termine les sauvegardes en attente ; `false` si un conflit bloque. */
  const flushEditSave = async (): Promise<boolean> => {
    const room = editSnapshotRef.current.room;
    if (room && tenant?.id && editDirtyRef.current && !editConflictRef.current) {
      void queueServerSave(room.id, tenant.id);
    }
    await saveChainRef.current;
    return !editConflictRef.current;
  };

  const refreshEditLayoutChoices = useCallback(async (roomId: string) => {
    try {
      const res = await venueLayoutsApi.list(roomId);
      if (editSnapshotRef.current.room?.id !== roomId) return;
      setEditLayoutChoices(res.layouts);
      if (editTargetRef.current.id === MAIN_LAYOUT_ID) {
        const next = { id: MAIN_LAYOUT_ID, name: res.main.name };
        editTargetRef.current = next;
        setEditTarget(next);
      }
    } catch {
      // Forfait sans dispositions ou réseau : le sélecteur reste sur la principale.
    }
  }, []);

  // Les dispositions ont pu être créées, renommées ou supprimées dans l'onglet Dispositions.
  const editingRoomId = editingRoom?.id;
  useEffect(() => {
    if (editPane !== 'elements' || !editingRoomId || !canCatalogPublish) return;
    let cancelled = false;
    venueLayoutsApi
      .list(editingRoomId)
      .then((res) => {
        if (cancelled || editSnapshotRef.current.room?.id !== editingRoomId) return;
        setEditLayoutChoices(res.layouts);
        if (editTargetRef.current.id === MAIN_LAYOUT_ID) {
          const next = { id: MAIN_LAYOUT_ID, name: res.main.name };
          editTargetRef.current = next;
          setEditTarget(next);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [editPane, editingRoomId, canCatalogPublish]);

  /** Ouvre une disposition (principale ou enregistrée) dans l'éditeur. */
  const switchEditTarget = async (target: LayoutEditTarget) => {
    const room = editSnapshotRef.current.room;
    if (!room) return;
    if (target.id === editTargetRef.current.id) {
      setEditElementsReady(true);
      setEditPane('elements');
      return;
    }
    setSwitchingTarget(true);
    setError('');
    try {
      if (!(await flushEditSave())) {
        throw new Error('Ce plan a été modifié ailleurs : choisissez la version à garder avant de changer de disposition.');
      }
      queueTargetThumbnail(room.id);
      let blueprint: RoomLayoutBlueprint | null;
      if (target.id === MAIN_LAYOUT_ID) {
        blueprint = editSnapshotRef.current.room?.layoutBlueprint ?? null;
      } else {
        blueprint = (await venueLayoutsApi.get(room.id, target.id)).blueprint;
      }
      if (editSnapshotRef.current.room?.id !== room.id) return;
      setEditBlueprint(blueprint
        ? refreshBlueprintMetadata({ ...blueprint })
        : refreshBlueprintMetadata(generateRoomBlueprint(room.roomType || 'SIMPLE')));
      editGenRef.current += 1;
      editDirtyRef.current = false;
      applyEditTarget(target);
      setEditSaveStatus('idle');
      setEditSavedAt(null);
      setEditElementsReady(true);
      setEditPane('elements');
    } finally {
      setSwitchingTarget(false);
    }
  };

  /** La disposition principale a changé depuis l'onglet Dispositions. */
  const handleMainLayoutChanged = (result: MakeMainResult, chosenLayoutId: string) => {
    const room = editSnapshotRef.current.room;
    if (!room) return;
    serverUpdatedAtRef.current = result.room.updatedAt;
    mergeServerRoom(room.id, result.room as unknown as RoomItem);
    const current = editTargetRef.current.id;
    if (current === MAIN_LAYOUT_ID || current === chosenLayoutId) {
      // L'éditeur suit la nouvelle principale (c'est le plan qu'on vient de choisir, ou celui qui l'a remplacé).
      const bp = result.room.layoutBlueprint;
      setEditBlueprint(bp
        ? refreshBlueprintMetadata({ ...bp })
        : refreshBlueprintMetadata(generateRoomBlueprint(room.roomType || 'SIMPLE')));
      editGenRef.current += 1;
      editDirtyRef.current = false;
      applyEditTarget({ id: MAIN_LAYOUT_ID, name: result.main.name });
    }
    void refreshEditLayoutChoices(room.id);
  };

  const handleThumbCaptured = async (dataUrl: string) => {
    const job = thumbJob;
    setThumbJob(null);
    if (!job) return;
    try {
      const uploaded = await uploadDataUrlImage(dataUrl);
      await venueLayoutsApi.update(job.roomId, job.layoutId, { thumbnailUrl: uploaded.url });
    } catch {
      // La vignette n'est qu'un aperçu : la disposition elle-même est enregistrée.
    }
  };

  const closeEditLayout = () => {
    // Une disposition enregistrée n'a pas de brouillon local : on envoie tout de suite
    // les derniers changements que la sauvegarde automatique n'a pas encore emportés.
    const closingTarget = editTargetRef.current;
    const closingSnap = editSnapshotRef.current;
    if (closingTarget.id !== MAIN_LAYOUT_ID && closingSnap.room && closingSnap.blueprint) {
      if (editDirtyRef.current && !editConflictRef.current) {
        void venueLayoutsApi.update(closingSnap.room.id, closingTarget.id, { blueprint: closingSnap.blueprint }).catch(() => {});
      }
      queueTargetThumbnail(closingSnap.room.id);
    }
    editSessionRef.current += 1;
    editConflictRef.current = false;
    setEditConflict(null);
    setEditingRoom(null);
    setEditBlueprint(null);
    setEditNameAttempted(false);
    setEditPane('identite');
    setEditElementsReady(false);
    setEditSaveStatus('idle');
    setEditListingDraft(createDefaultListingDraft());
    setEditLayoutChoices([]);
    applyEditTarget({ id: MAIN_LAYOUT_ID, name: MAIN_LAYOUT_NAME });
  };

  const updateParam = <K extends keyof LayoutParams>(key: K, value: LayoutParams[K]) => {
    setLayoutParams((prev) => ({ ...prev, [key]: value }));
    if (CANVAS_PARAM_KEYS.has(key) && typeof value === 'number' && Number.isFinite(value) && value > 0) {
      setBlueprintDraft((draft) => {
        if (!draft) return draft;
        const widthM = key === 'canvasWidthM' || key === 'tentWidthM' ? value : draft.canvas.widthM;
        const heightM = key === 'canvasHeightM' || key === 'tentLengthM' ? value : draft.canvas.heightM;
        return { ...draft, canvas: { widthM, heightM } };
      });
    }
  };

  const handleCreate = async () => {
    setError('');
    if (roomsAtLimit) {
      setError(roomsQuotaMsg || 'Quota de salles atteint.');
      return;
    }
    if (!allowedRoomTypes.includes(roomType)) {
      setError(getRoomTypeLockMessage(roomType, planLabel));
      return;
    }
    if (canCatalogPublish && wizardListingDraft.isPublic) {
      const missing = missingPublishLocation(wizardListingDraft);
      if (missing === 'city') {
        goToStep(4);
        setError('Choisissez une ville active, puis la commune et le quartier pour la publication publique.');
        return;
      }
      if (missing === 'map') {
        goToStep(4);
        setError('Ville, commune, quartier et position GPS sur la carte sont obligatoires pour publier.');
        return;
      }
      if (missing) {
        goToStep(4);
        setError('Ville, commune et quartier sont obligatoires pour publier.');
        return;
      }
    }
    setSaving(true);
    try {
      const finalBlueprint = blueprintDraft
        ? {
            ...blueprintDraft,
            metadata: {
              ...blueprintDraft.metadata,
              hasPmrAccess: hasPmrAccess || undefined,
            },
          }
        : undefined;

      const res = await api.post('/rooms', {
        name,
        description: description || undefined,
        floor: floor || undefined,
        location: location || undefined,
        roomType,
        layoutBlueprint: finalBlueprint ?? undefined,
      });

      const newRoomId = res?.room?.id || res?.id;
      if (newRoomId && canCatalogPublish && (wizardListingDraft.isPublic || wizardListingDraft.headline.trim() || wizardListingDraft.city.trim() || wizardListingDraft.photos.length > 0)) {
        try {
          await api.put(`/rooms/${newRoomId}/listing`, {
            isPublic: wizardListingDraft.isPublic,
            headline: wizardListingDraft.headline.trim() || name.trim(),
            city: wizardListingDraft.city,
            commune: wizardListingDraft.commune,
            neighborhood: wizardListingDraft.neighborhood,
            address: wizardListingDraft.address.trim() || location.trim() || undefined,
            priceFromFc: wizardListingDraft.priceFromFc ? Number(wizardListingDraft.priceFromFc) : null,
            priceUnit: wizardListingDraft.priceUnit,
            quotaMin: wizardListingDraft.quotaMin ? Number(wizardListingDraft.quotaMin) : null,
            quotaMax: wizardListingDraft.quotaMax ? Number(wizardListingDraft.quotaMax) : null,
            photos: wizardListingDraft.photos,
            blockedDates: wizardListingDraft.blockedDates,
            latitude: wizardListingDraft.latitude || null,
            longitude: wizardListingDraft.longitude || null,
            details: wizardListingDraft.details,
          });
        } catch (listingErr: any) {
          console.error('Erreur lors de la configuration de publication:', listingErr);
        }
      }

      setSuccess(
        canCatalogPublish && wizardListingDraft.isPublic
          ? 'Salle créée et publiée sur le marketplace !'
          : 'Salle créée avec son plan.'
      );
      await clearRoomLayoutDraft(tenant?.id, WIZARD_DRAFT_KEY);
      closeWizard();
      await load();
      await refreshPlanFeatures();
    } catch (err: any) {
      setError(err.message || 'Erreur lors de la création.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (room: RoomItem) => {
    setDeletingRoom(true);
    setError('');
    try {
      await api.delete(`/rooms/${room.id}`);
      await clearRoomLayoutDraft(tenant?.id, room.id);
      setSuccess(`« ${room.name} » a été supprimée.`);
      setRoomToDelete(null);
      await load();
      await refreshPlanFeatures();
    } catch (err: any) {
      setError(err.message || 'Impossible de supprimer la salle. Réessayez.');
    } finally {
      setDeletingRoom(false);
    }
  };

  const handleSaveRoomLayout = async () => {
    if (!editingRoom || !editBlueprint) return;
    if (!editMeta.name.trim()) {
      setEditNameAttempted(true);
      setEditPane('identite');
      return;
    }
    if (canCatalogPublish && editListingDraft.isPublic) {
      const missing = missingPublishLocation(editListingDraft);
      if (missing === 'city') {
        setEditPane('publication');
        setError('Choisissez une ville active, puis la commune et le quartier pour la publication publique.');
        return;
      }
      if (missing === 'map') {
        setEditPane('publication');
        setError('Ville, commune, quartier et position GPS sur la carte sont obligatoires pour publier.');
        return;
      }
      if (missing) {
        setEditPane('publication');
        setError('Ville, commune et quartier sont obligatoires pour publier.');
        return;
      }
    }
    setSavingLayout(true);
    setError('');
    try {
      const updatedBlueprint: RoomLayoutBlueprint = {
        ...editBlueprint,
        metadata: {
          ...editBlueprint.metadata,
          hasPmrAccess: editMeta.hasPmrAccess,
        },
      };

      // Attendre la sauvegarde automatique en cours : sa réponse porte la version à jour.
      await saveChainRef.current;
      if (editConflictRef.current) {
        setError('Ce plan a été modifié ailleurs : choisissez la version à garder avant d’enregistrer.');
        return;
      }
      const target = editTargetRef.current;
      const editingSavedLayout = target.id !== MAIN_LAYOUT_ID;
      try {
        if (editingSavedLayout) {
          await venueLayoutsApi.update(editingRoom.id, target.id, { blueprint: updatedBlueprint });
          queueTargetThumbnail(editingRoom.id);
        }
        const updated: RoomItem = await api.put(`/rooms/${editingRoom.id}`, {
          name: editMeta.name.trim() || editingRoom.name,
          description: editMeta.description.trim() || undefined,
          floor: editMeta.floor.trim() || undefined,
          location: editMeta.location.trim() || undefined,
          // Une disposition enregistrée ne touche pas au plan de la salle.
          ...(editingSavedLayout ? {} : { layoutBlueprint: updatedBlueprint, roomType: editBlueprint.roomType }),
          expectedUpdatedAt: serverUpdatedAtRef.current ?? undefined,
        });
        if (updated?.updatedAt) serverUpdatedAtRef.current = updated.updatedAt;
      } catch (err) {
        if (isRoomConflictError(err)) {
          openEditConflict(err);
          return;
        }
        throw err;
      }

      if (canCatalogPublish) {
        try {
          await api.put(`/rooms/${editingRoom.id}/listing`, {
            isPublic: editListingDraft.isPublic,
            headline: editListingDraft.headline.trim() || editMeta.name.trim() || editingRoom.name,
            city: editListingDraft.city,
            commune: editListingDraft.commune,
            neighborhood: editListingDraft.neighborhood,
            address: editListingDraft.address.trim() || editMeta.location.trim() || undefined,
            priceFromFc: editListingDraft.priceFromFc ? Number(editListingDraft.priceFromFc) : null,
            priceUnit: editListingDraft.priceUnit,
            quotaMin: editListingDraft.quotaMin ? Number(editListingDraft.quotaMin) : null,
            quotaMax: editListingDraft.quotaMax ? Number(editListingDraft.quotaMax) : null,
            photos: editListingDraft.photos,
            blockedDates: editListingDraft.blockedDates,
            latitude: editListingDraft.latitude || null,
            longitude: editListingDraft.longitude || null,
            details: editListingDraft.details,
          });
        } catch (listingErr: any) {
          console.error('Erreur lors de la sauvegarde de la publication:', listingErr);
        }
      }

      setSuccess(
        editingSavedLayout
          ? `Disposition « ${target.name} » et salle enregistrées avec succès.`
          : 'Salle et configuration enregistrées avec succès.',
      );
      await clearRoomLayoutDraft(tenant?.id, editingRoom.id);
      editDirtyRef.current = false;
      setEditSaveStatus('saved');
      closeEditLayout();
      await load();
    } catch (err: any) {
      setError(err.message || 'Erreur lors de la sauvegarde.');
    } finally {
      setSavingLayout(false);
    }
  };

  const openListing = (room: RoomItem) => {
    setListingRoom(room);
    setListingDraft(createListingDraftFromRoom(room));
    setError('');
  };

  const handleSaveListing = async (publish: boolean) => {
    if (!listingRoom) return;
    const toSave: RoomPublicationDraft = { ...listingDraft, isPublic: publish };
    if (publish) {
      const missing = missingPublishLocation(toSave);
      if (missing === 'city') {
        setError('Choisissez une ville active, puis la commune et le quartier.');
        return;
      }
      if (missing === 'map') {
        setError('Ville, commune, quartier et position GPS sont obligatoires pour publier.');
        return;
      }
      if (missing) {
        setError('Ville, commune et quartier sont obligatoires pour publier.');
        return;
      }
    }
    setSavingListing(true);
    setError('');
    try {
      await api.put(`/rooms/${listingRoom.id}/listing`, {
        isPublic: publish,
        headline: toSave.headline.trim() || listingRoom.name,
        city: toSave.city,
        commune: toSave.commune,
        neighborhood: toSave.neighborhood,
        address: toSave.address,
        priceFromFc: toSave.priceFromFc ? Number(toSave.priceFromFc) : null,
        priceUnit: toSave.priceUnit,
        quotaMin: toSave.quotaMin ? Number(toSave.quotaMin) : null,
        quotaMax: toSave.quotaMax ? Number(toSave.quotaMax) : null,
        photos: toSave.photos,
        blockedDates: toSave.blockedDates,
        latitude: toSave.latitude || null,
        longitude: toSave.longitude || null,
        details: toSave.details,
      });
      setSuccess(publish ? 'Salle publiée sur le marketplace.' : 'Publication enregistrée (non visible).');
      setListingRoom(null);
      await load();
      await refreshProfile?.();
    } catch (err: any) {
      setError(err.message || 'Impossible d’enregistrer la fiche.');
    } finally {
      setSavingListing(false);
    }
  };

  const openEditLayout = (room: RoomItem) => {
    const bp = room.layoutBlueprint as RoomLayoutBlueprint | null;
    setEditNameAttempted(false);
    setEditPane('identite');
    setEditElementsReady(false);
    setEditingRoom(room);
    editSnapshotRef.current = { ...editSnapshotRef.current, room };
    applyEditTarget({ id: MAIN_LAYOUT_ID, name: room.layoutName?.trim() || MAIN_LAYOUT_NAME });
    setEditLayoutChoices([]);
    if (canCatalogPublish) void refreshEditLayoutChoices(room.id);
    setEditListingDraft(createListingDraftFromRoom(room));
    setEditMeta({
      name: room.name,
      floor: room.floor || '',
      location: room.location || '',
      description: room.description || '',
      hasPmrAccess: bp?.metadata?.hasPmrAccess ?? false,
    });
    const serverBlueprint = bp
      ? refreshBlueprintMetadata({ ...bp })
      : refreshBlueprintMetadata(generateRoomBlueprint(room.roomType || 'SIMPLE'));
    setEditBlueprint(serverBlueprint);
    editDirtyRef.current = false;
    editConflictRef.current = false;
    setEditConflict(null);
    serverUpdatedAtRef.current = room.updatedAt ?? null;
    setEditSaveStatus('idle');
    setEditSavedAt(null);
    const session = ++editSessionRef.current;
    void (async () => {
      const draft = await readRoomLayoutDraft(tenant?.id, room.id);
      if (editSessionRef.current !== session) return;
      if (!draft?.pendingServerSync || !draft.blueprint) return;
      setEditMeta({
        name: draft.editMeta?.name ?? room.name,
        floor: draft.editMeta?.floor ?? room.floor ?? '',
        location: draft.editMeta?.location ?? room.location ?? '',
        description: draft.editMeta?.description ?? room.description ?? '',
        hasPmrAccess: draft.editMeta?.hasPmrAccess ?? Boolean(room.layoutBlueprint?.metadata?.hasPmrAccess),
      });
      setEditBlueprint(refreshBlueprintMetadata(draft.blueprint));
      // Le brouillon repose sur la version du serveur qu’il a connue : si la
      // salle a changé depuis, la prochaine sauvegarde signalera le conflit.
      if (draft.serverUpdatedAt) serverUpdatedAtRef.current = draft.serverUpdatedAt;
      editDirtyRef.current = true;
      setEditSaveStatus('error');
      setEditSavedAt(draft.savedAt);
    })();
  };

  const openStaffManager = (room: RoomItem) => {
    setAssignRoomId(room.id);
    setAssignUserId('');
    setAssignRole('PROTOCOL');
    setStaffToRemove(null);
    setStaffError('');
  };

  const closeStaffManager = () => {
    if (staffBusy) return;
    setAssignRoomId(null);
    setStaffToRemove(null);
    setStaffError('');
  };

  const handleAssignStaff = async (roomId: string) => {
    if (!assignUserId) return;
    setStaffBusy(true);
    setStaffError('');
    try {
      await api.post(`/rooms/${roomId}/staff`, {
        userId: assignUserId,
        staffRole: assignRole,
      });
      setAssignUserId('');
      await load();
    } catch (err: any) {
      setStaffError(err.message || 'Impossible d’assigner ce membre. Réessayez.');
    } finally {
      setStaffBusy(false);
    }
  };

  const handleRemoveStaff = async (roomId: string, userId: string) => {
    setStaffBusy(true);
    setStaffError('');
    try {
      await api.delete(`/rooms/${roomId}/staff/${userId}`);
      setStaffToRemove(null);
      await load();
    } catch (err: any) {
      setStaffError(err.message || 'Impossible de retirer ce membre. Réessayez.');
    } finally {
      setStaffBusy(false);
    }
  };

  const renderCanvasDims = (widthKey: 'canvasWidthM' | 'tentWidthM' = 'canvasWidthM', heightKey: 'canvasHeightM' | 'tentLengthM' = 'canvasHeightM') => (
    <div className="grid grid-cols-2 gap-3">
      <Input
        type="number"
        inputMode="numeric"
        label="Largeur (m)"
        min={5}
        max={80}
        value={layoutParams[widthKey] ?? (widthKey === 'tentWidthM' ? 15 : 20)}
        onChange={(e) => updateParam(widthKey, parseInt(e.target.value, 10))}
        className="text-base sm:text-sm min-h-11"
      />
      <Input
        type="number"
        inputMode="numeric"
        label="Longueur (m)"
        min={5}
        max={80}
        value={layoutParams[heightKey] ?? (heightKey === 'tentLengthM' ? 20 : 15)}
        onChange={(e) => updateParam(heightKey, parseInt(e.target.value, 10))}
        className="text-base sm:text-sm min-h-11"
      />
    </div>
  );

  const renderChairAndShape = (chairDefault: ChairType, withShape = true) => (
    <>
      {withShape && (
        <ParamSelect
          label="Forme des tables"
          value={layoutParams.tableShape ?? 'round'}
          onChange={(v) => updateParam('tableShape', v as LayoutParams['tableShape'])}
        >
          <option value="round">Ronde</option>
          <option value="rectangular">Rectangulaire</option>
          <option value="square">Carrée</option>
          <option value="oval">Ovale</option>
        </ParamSelect>
      )}
      <ParamSelect
        label="Type de chaise"
        value={layoutParams.chairType ?? chairDefault}
        onChange={(v) => updateParam('chairType', v as ChairType)}
      >
        {Object.entries(chairTypeLabels).map(([k, v]) => (
          <option key={k} value={k}>{v}</option>
        ))}
      </ParamSelect>
    </>
  );

  const renderTypeParams = () => {
    switch (roomType) {
      case 'BANQUET':
        return (
          <div className="space-y-4">
            {renderCanvasDims()}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <ParamNumber
                label="Places au total"
                min={2}
                max={400}
                value={layoutParams.totalSeats ?? (layoutParams.tableCount ?? 8) * (layoutParams.seatsPerTable ?? 8)}
                onChange={(totalSeats) => {
                  const seats = Number.isFinite(totalSeats) ? totalSeats : 8;
                  const per = layoutParams.seatsPerTable ?? 8;
                  setLayoutParams((prev) => ({
                    ...prev,
                    totalSeats: seats,
                    tableCount: Math.max(1, Math.ceil(seats / per)),
                  }));
                }}
              />
              <ParamNumber
                label="Nombre de tables"
                min={1}
                max={80}
                value={layoutParams.tableCount ?? 8}
                onChange={(n) => updateParam('tableCount', n)}
              />
              <ParamNumber
                label="Places / table"
                min={2}
                max={24}
                value={layoutParams.seatsPerTable ?? 8}
                onChange={(n) => updateParam('seatsPerTable', n)}
              />
              {renderChairAndShape('BANQUET')}
            </div>
          </div>
        );
      case 'CONFERENCE':
        return (
          <div className="space-y-4">
            {renderCanvasDims()}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <ParamNumber
                label="Places au total"
                min={2}
                max={400}
                value={layoutParams.totalSeats ?? (layoutParams.rowCount ?? 6) * (layoutParams.seatsPerRow ?? 10)}
                onChange={(totalSeats) => {
                  const seats = Number.isFinite(totalSeats) ? totalSeats : 10;
                  const per = layoutParams.seatsPerRow ?? 10;
                  setLayoutParams((prev) => ({
                    ...prev,
                    totalSeats: seats,
                    rowCount: Math.max(1, Math.ceil(seats / per)),
                  }));
                }}
              />
              <ParamNumber
                label="Nombre de rangées"
                min={1}
                max={30}
                value={layoutParams.rowCount ?? 6}
                onChange={(n) => updateParam('rowCount', n)}
              />
              <ParamNumber
                label="Places / rangée"
                min={2}
                max={40}
                value={layoutParams.seatsPerRow ?? 10}
                onChange={(n) => updateParam('seatsPerRow', n)}
              />
              {renderChairAndShape('THEATER', false)}
            </div>
          </div>
        );
      case 'AMPHITHEATER':
        return (
          <div className="space-y-4">
            {renderCanvasDims()}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <ParamNumber
                label="Places au total"
                min={2}
                max={400}
                value={layoutParams.totalSeats ?? (layoutParams.tierCount ?? 3) * (layoutParams.rowsPerTier ?? 2) * (layoutParams.seatsPerRow ?? 12)}
                onChange={(totalSeats) => {
                  const seats = Number.isFinite(totalSeats) ? totalSeats : 12;
                  const seatsPerRow = layoutParams.seatsPerRow ?? 12;
                  const rows = Math.max(1, Math.ceil(seats / seatsPerRow));
                  const tierCount = Math.min(6, Math.max(2, Math.ceil(Math.sqrt(rows))));
                  setLayoutParams((prev) => ({
                    ...prev,
                    totalSeats: seats,
                    tierCount,
                    rowsPerTier: Math.max(1, Math.ceil(rows / tierCount)),
                  }));
                }}
              />
              <ParamNumber
                label="Gradins"
                min={1}
                max={10}
                value={layoutParams.tierCount ?? 3}
                onChange={(n) => updateParam('tierCount', n)}
              />
              <ParamNumber
                label="Rangées / gradin"
                min={1}
                max={10}
                value={layoutParams.rowsPerTier ?? 2}
                onChange={(n) => updateParam('rowsPerTier', n)}
              />
              <ParamNumber
                label="Places / rangée"
                min={2}
                max={40}
                value={layoutParams.seatsPerRow ?? 12}
                onChange={(n) => updateParam('seatsPerRow', n)}
              />
              {renderChairAndShape('THEATER', false)}
            </div>
          </div>
        );
      case 'TENT':
        return (
          <div className="space-y-4">
            {renderCanvasDims('tentWidthM', 'tentLengthM')}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <ParamNumber
                label="Places au total"
                min={0}
                max={400}
                value={layoutParams.totalSeats ?? (layoutParams.tableCount ?? 0) * (layoutParams.seatsPerTable ?? 8)}
                onChange={(totalSeats) => {
                  const seats = Number.isFinite(totalSeats) ? totalSeats : 0;
                  const per = layoutParams.seatsPerTable ?? 8;
                  setLayoutParams((prev) => ({
                    ...prev,
                    totalSeats: seats || undefined,
                    tableCount: seats > 0 ? Math.max(1, Math.ceil(seats / per)) : 0,
                  }));
                }}
              />
              <ParamNumber
                label="Tables intérieures"
                min={0}
                max={40}
                value={layoutParams.tableCount ?? 0}
                onChange={(n) => updateParam('tableCount', n)}
              />
              <ParamNumber
                label="Places / table"
                min={2}
                max={24}
                value={layoutParams.seatsPerTable ?? 8}
                onChange={(n) => updateParam('seatsPerTable', n)}
              />
              {renderChairAndShape('BANQUET')}
            </div>
          </div>
        );
      default:
        return (
          <div className="space-y-3">
            {renderCanvasDims()}
            <p className="text-sm text-muted">
              Canvas vide : ajoutez tables, rangées, scène et décorations directement sur le plan.
            </p>
          </div>
        );
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          {planQuota && planQuota.limits.maxRooms < 9999 ? (
            <span className="text-sm tabular-nums text-muted">
              {planQuota.usage.rooms} / {planQuota.limits.maxRooms} salle{planQuota.limits.maxRooms > 1 ? 's' : ''}
              {roomsAtLimit ? (
                <>
                  {' · '}
                  <Link href="/dashboard/billing" className="font-semibold text-primary hover:underline">Changer de forfait</Link>
                </>
              ) : null}
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {headerAction}
          {canManage && (
<TicketButton
              onClick={openWizard}
              disabled={roomsAtLimit}
              title={roomsAtLimit ? 'Toutes les salles de votre forfait sont utilisées.' : undefined}
            >
              Nouvelle salle
            </TicketButton>
          )}
        </div>
      </div>

      {error && !showWizard && !viewingRoom && !editingRoom && !listingRoom && !roomToDelete && (
        <Alert variant="error">{error}</Alert>
      )}
      {success && !showWizard && !viewingRoom && !editingRoom && !listingRoom && !roomToDelete && (
        <Alert variant="success">{success}</Alert>
      )}

      {rooms.length > 0 && (() => {
        const chips: CatalogueFilterChip[] = [
          ...(filterRoomType ? [{ id: 'roomType', label: 'Type', value: roomTypeLabels[filterRoomType as RoomType] || filterRoomType }] : []),
          ...(filterVisibility !== 'all' ? [{ id: 'visibility', label: 'Visibilité', value: filterVisibility === 'public' ? 'Publiées' : 'Non publiées' }] : []),
          ...(filterCity ? [{ id: 'city', label: 'Ville', value: filterCity }] : []),
        ];
        return (
          <CatalogueFilterBar
            search={roomQuery}
            onSearchChange={setRoomQuery}
            searchPlaceholder="Nom, emplacement, commune…"
            view={roomsViewMode}
            onViewChange={(mode) => {
              if (mode === 'grid' || mode === 'list') setRoomsViewMode(mode);
            }}
            hideViewToggle
            hideShare
            actions={
              <ViewModeToggle
                storageKey="em-view-rooms"
                value={roomsViewMode}
                onChange={setRoomsViewMode}
                columns={roomsColumns}
                onColumnsChange={setRoomsColumns}
              />
            }
            chips={chips}
            onRemoveChip={(id) => {
              if (id === 'roomType') setFilterRoomType('');
              if (id === 'visibility') setFilterVisibility('all');
              if (id === 'city') setFilterCity('');
            }}
            onClearChips={() => {
              setRoomQuery('');
              setFilterRoomType('');
              setFilterVisibility('all');
              setFilterCity('');
            }}
            resultLabel={`${filteredRooms.length} salle${filteredRooms.length > 1 ? 's' : ''}`}
            modalTitle="Filtrer les salles"
            filters={
              <>
                <CatalogueFilterField label="Type de salle">
                  <CatalogueChoicePills
                    options={ROOM_TYPE_FILTER_OPTIONS}
                    value={filterRoomType}
                    onChange={setFilterRoomType}
                  />
                </CatalogueFilterField>
                {canCatalogPublish ? (
                  <CatalogueFilterField label="Publication marketplace">
                    <CatalogueChoicePills
                      options={[
                        { id: 'all', label: 'Toutes' },
                        { id: 'public', label: 'Publiées' },
                        { id: 'hidden', label: 'Non publiées' },
                      ]}
                      value={filterVisibility}
                      onChange={(id) => setFilterVisibility((id as 'all' | 'public' | 'hidden') || 'all')}
                    />
                  </CatalogueFilterField>
                ) : null}
                <CatalogueFilterField label="Ville de la fiche">
                  <CatalogueChoicePills
                    options={marketplaceCities.map((name) => ({ id: name, label: name }))}
                    value={filterCity}
                    onChange={setFilterCity}
                  />
                </CatalogueFilterField>
              </>
            }
          />
        );
      })()}

      <Modal
        open={showWizard && canManage}
        onClose={requestCloseWizard}
        title="Nouvelle salle"
        description={
          wizardStep === 4
            ? 'Rendez votre salle visible sur le catalogue public avec ses tarifs, équipements et position GPS.'
            : wizardStep === 3
              ? wizardPlanTab === 'editeur'
                ? focusPlanImport
                  ? 'Importez une photo : l’IA reprend ce qui est visible, puis créez la salle.'
                  : 'Placez le mobilier avec les outils, puis créez la salle.'
                : 'Créez le plan à la main ou depuis une photo.'
              : undefined
        }
        size={
          wizardStep === 3 && wizardPlanTab === 'editeur'
            ? 'full'
            : wizardStep === 4
              ? 'xl'
              : 'lg'
        }
        className={wizardStep === 3 && wizardPlanTab === 'editeur' ? 'h-[100dvh] sm:h-auto sm:max-h-[96vh] rounded-none sm:rounded-2xl' : undefined}
        footer={
          <div className="flex w-full justify-between gap-2 items-center">
            <p className="text-xs text-muted min-w-0 truncate" role="status">
              {wizardDraftSavedAt
                ? `Brouillon enregistré · ${formatDraftClock(wizardDraftSavedAt)}`
                : 'Chaque action est enregistrée sur cet appareil.'}
            </p>
            <div className="flex gap-2 shrink-0">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={wizardStep === 1 && wizardPlanTab !== 'editeur'}
              onClick={() => {
                if (wizardStep === 3 && wizardPlanTab === 'editeur') {
                  setFocusPlanImport(false);
                  setWizardPlanTab('capacite');
                  return;
                }
                goToStep(wizardStep - 1);
              }}
              leftIcon={<ChevronLeft className="w-4 h-4" />}
            >
              Précédent
            </Button>
            {wizardStep < maxWizardStep ? (
              <Button
                type="button"
                size="sm"
                onClick={() => goToStep(wizardStep + 1)}
                rightIcon={<ChevronRight className="w-4 h-4" />}
              >
                Suivant
              </Button>
            ) : (
              <Button
                type="button"
                variant="success"
                size="sm"
                loading={saving}
                onClick={() => {
                  if (!name.trim()) {
                    setNameAttempted(true);
                    setWizardStep(1);
                    return;
                  }
                  void handleCreate();
                }}
                leftIcon={<CheckCircle2 className="w-4 h-4" />}
              >
                {canCatalogPublish && wizardListingDraft.isPublic ? 'Créer et publier' : 'Créer la salle'}
              </Button>
            )}
            </div>
          </div>
        }
      >
        {error && showWizard && (
          <Alert variant="error" className="mb-4">
            {error}
          </Alert>
        )}
        {wizardDraftRestored && showWizard && (
          <Alert variant="info" title="Brouillon restauré" className="mb-4">
            <div className="flex flex-wrap gap-2 mt-1">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  void clearRoomLayoutDraft(tenant?.id, WIZARD_DRAFT_KEY).then(() => {
                    startFreshWizard();
                  });
                }}
              >
                Recommencer à zéro
              </Button>
            </div>
          </Alert>
        )}

        <nav aria-label="Étapes de création" className="mb-5 overflow-x-auto">
          <ol className="flex items-center gap-1 sm:gap-2 m-0 p-0 list-none">
            {wizardSteps.map((step, idx) => {
              const active = wizardStep === step.id;
              const done = wizardStep > step.id;
              const canReach = step.id <= Math.max(wizardStep, farthestStep) || step.id === wizardStep + 1;
              return (
                <li key={step.id} className="flex items-center gap-1 sm:gap-2 min-w-0 flex-1 last:flex-none">
                  {idx > 0 && (
                    <div className={cn('h-px flex-1 min-w-2', done ? 'bg-primary' : 'bg-border')} aria-hidden />
                  )}
                  <button
                    type="button"
                    aria-current={active ? 'step' : undefined}
                    aria-disabled={!canReach}
                    disabled={!canReach}
                    onClick={() => goToStep(step.id)}
                    className={cn(
                      'inline-flex items-center gap-2 min-h-11 px-2.5 sm:px-3 rounded-[var(--radius-button)] text-sm font-medium transition-colors shrink-0',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                      active && 'bg-primary/10 text-primary',
                      done && !active && 'text-primary',
                      !active && !done && 'text-muted',
                      !canReach && 'opacity-50 cursor-not-allowed',
                    )}
                  >
                    <span
                      className={cn(
                        'w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold border',
                        active && 'bg-primary text-primary-foreground border-primary',
                        done && !active && 'bg-primary/15 text-primary border-primary/30',
                        !active && !done && 'border-border bg-surface',
                      )}
                      aria-hidden
                    >
                      {done && !active ? <Check className="w-3.5 h-3.5" /> : step.id}
                    </span>
                    <span className="sm:hidden">{step.shortLabel}</span>
                    <span className="hidden sm:inline">{step.label}</span>
                  </button>
                </li>
              );
            })}
            {!canCatalogPublish ? (
              <li className="flex items-center gap-1 sm:gap-2 min-w-0 flex-none">
                <div className="h-px w-3 sm:w-6 bg-border" aria-hidden />
                <Link
                  href="/dashboard/billing"
                  aria-disabled="true"
                  title="Publication sur le catalogue — non incluse dans votre forfait. Voir les forfaits"
                  className="inline-flex items-center gap-2 min-h-11 px-2.5 sm:px-3 rounded-[var(--radius-button)] text-sm font-medium text-muted opacity-60 hover:opacity-100 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  <span className="w-6 h-6 rounded-full flex items-center justify-center border border-border bg-surface" aria-hidden>
                    <Lock className="w-3 h-3" />
                  </span>
                  <span>Publication</span>
                </Link>
              </li>
            ) : null}
          </ol>
        </nav>

        {wizardStep === 1 && (
          <div
            className="space-y-5"
            onKeyDown={(e) => {
              // Entrée dans un champ texte = étape suivante (pas dans la description multi-lignes).
              if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
              if (!(e.target instanceof HTMLInputElement) || e.target.type === 'checkbox') return;
              e.preventDefault();
              goToStep(2);
            }}
          >
            <div>
              <h3 className="text-sm font-semibold text-foreground">Identité</h3>
              <p className="text-xs text-muted mt-1 mb-3">Nom et emplacement visibles pour l’équipe et le catalogue.</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Nom de la salle"
                  required
                  value={name}
                  error={nameError}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (e.target.value.trim()) setNameAttempted(false);
                  }}
                  placeholder="Ex. Grand salon"
                  className="text-base sm:text-sm min-h-11"
                  data-modal-initial-focus
                />
                <Input
                  label="Étage / Aile"
                  value={floor}
                  onChange={(e) => setFloor(e.target.value)}
                  placeholder="Ex. RDC, 1er étage"
                  className="text-base sm:text-sm min-h-11"
                />
                <div className="sm:col-span-2">
                  <Input
                    label="Emplacement"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Ex. Bâtiment A, jardin"
                    className="text-base sm:text-sm min-h-11"
                  />
                </div>
              </div>
            </div>
            {/* Option d'accessibilité PMR */}
            <div className="p-3.5 rounded-xl border border-border bg-surface-muted/40 flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <span className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                  <Accessibility className="w-4 h-4 text-primary" aria-hidden /> Accès PMR & mobilité réduite
                </span>
                <p className="text-xs text-muted">
                  La salle dispose d’accès plain-pied, d’ascenseurs ou de rampes adaptés.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={hasPmrAccess}
                  onChange={(e) => setHasPmrAccess(e.target.checked)}
                  className="sr-only peer"
                  aria-label="Salle accessible aux personnes à mobilité réduite"
                />
                <div className="w-11 h-6 bg-border peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-primary/40 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-border after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary-solid"></div>
              </label>
            </div>
            <div className="space-y-2">
              <label htmlFor={notesFieldId} className="block text-sm font-semibold text-foreground">
                Description
              </label>
              <textarea
                id={notesFieldId}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                placeholder="Ambiance, contraintes, notes protocole…"
                className={fieldClass}
                aria-describedby={`${notesFieldId}-hint`}
              />
              <p id={`${notesFieldId}-hint`} className="text-xs text-muted">
                À l’étape Structure : étages, capacité, éventuellement le plan.
              </p>
            </div>
          </div>
        )}

        {wizardStep === 2 && (
          <div className="space-y-5">
            <p className="text-sm text-muted">
              Choisissez le type selon l’usage. Disponibles selon votre forfait
              {planFeatures?.roomEditorLevel ? ` (éditeur ${planFeatures.roomEditorLevel})` : ''}.
            </p>
            <div role="radiogroup" aria-label="Type de salle" className="space-y-5">
            {ROOM_TYPE_THEME_GROUPS.map((group) => (
              <section key={group.id} className="space-y-2">
                <div className="flex items-baseline justify-between gap-2 px-0.5">
                  <h3 className="text-sm font-semibold text-foreground">{group.label}</h3>
                  <span className="text-xs text-muted">{group.hint}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {group.types.map((type) => {
                    const locked = Boolean(planFeatures) && !allowedRoomTypes.includes(type);
                    const minLevel = ROOM_TYPE_MIN_LEVEL[type];
                    const selected = !locked && roomType === type;
                    return (
                      <button
                        key={type}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        aria-disabled={locked || undefined}
                        disabled={locked}
                        onClick={() => {
                          if (locked) return;
                          if (roomType === type) return;
                          setRoomType(type);
                          setLayoutParams(defaultParams[type]);
                          setBlueprintDraft((prev) => {
                            const hasImportedLayout = Boolean(
                              prev
                              && (
                                (prev.furniture?.length ?? 0) > 0
                                || (prev.fixtures?.length ?? 0) > 0
                              ),
                            );
                            if (hasImportedLayout && prev) {
                              return refreshBlueprintMetadata({ ...prev, roomType: type });
                            }
                            return buildWizardBlueprint(type, defaultParams[type], prev);
                          });
                        }}
                        className={cn(
                          'text-left p-3.5 min-h-11 rounded-[var(--radius-card)] border transition-colors',
                          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                          locked && 'opacity-55 cursor-not-allowed bg-surface-muted',
                          selected
                            ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                            : !locked
                              ? 'border-border bg-surface hover:bg-surface-muted'
                              : 'border-border',
                        )}
                      >
                        <div className={cn('mb-2 flex items-center justify-between', selected ? 'text-primary' : 'text-muted')}>
                          <span aria-hidden>{roomTypeIcons[type]}</span>
                          {locked ? <Lock className="w-3.5 h-3.5" aria-hidden /> : selected ? (
                            <span className="text-xs font-bold text-primary">Sélectionné</span>
                          ) : null}
                        </div>
                        <p className="font-semibold text-sm text-foreground">{roomTypeLabels[type]}</p>
                        <p className="text-xs text-muted mt-1 leading-relaxed">{roomTypeDescriptions[type]}</p>
                        {locked && (
                          <p className="text-xs font-semibold text-foreground mt-2">
                            {minLevel === 'standard' ? 'Business+' : minLevel === 'advanced' ? 'Premium+' : 'Enterprise 1+'}
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
            </div>
            {planFeatures && allowedRoomTypes.length < selectableRoomTypes.length && (
              <p className="text-sm text-muted">
                <Link
                  href="/dashboard/billing"
                  className="inline-flex items-center min-h-11 font-semibold text-primary underline-offset-2 hover:underline rounded-[var(--radius-button)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  Changer de forfait
                </Link>
                {' '}pour débloquer d’autres types de salle.
              </p>
            )}
          </div>
        )}

        {wizardStep === 3 && blueprintDraft && (() => {
          const wizardPlanTabs: Array<{ id: WizardPlanTab; label: string }> = [
            { id: 'structure', label: 'Structure' },
            { id: 'capacite', label: 'Capacité' },
            ...(planFeatures?.roomThemesFixtures === true
              ? [{ id: 'ambiance' as const, label: 'Ambiance' }]
              : []),
          ];
          const openManualPlan = () => {
            setPendingPlanPhoto(null);
            setFocusPlanImport(false);
            setWizardPlanTab('editeur');
          };
          const openAiPlan = () => {
            setFocusPlanImport(true);
            setWizardPlanTab('editeur');
          };
          const movePlanTab = (dir: 1 | -1) => {
            const i = wizardPlanTabs.findIndex((tab) => tab.id === wizardPlanTab);
            const next = wizardPlanTabs[(i + dir + wizardPlanTabs.length) % wizardPlanTabs.length];
            if (!next) return;
            setWizardPlanTab(next.id);
            window.requestAnimationFrame(() => {
              document.getElementById(`wizard-tab-${next.id}`)?.focus();
            });
          };
          return (
            <div className="space-y-4">
              {wizardPlanTab !== 'editeur' ? (
                <PlanCreationPath
                  value={focusPlanImport ? 'photo' : 'manual'}
                  photoLocked={!roomEditorCapabilities(
                    planFeatures?.roomEditorLevel,
                    planFeatures?.roomThemesFixtures === true,
                  ).canPlanFromPhoto}
                  onPhotoFile={(file) => setPendingPlanPhoto(file)}
                  onChange={(next) => {
                    if (next === 'photo') {
                      openAiPlan();
                      return;
                    }
                    openManualPlan();
                  }}
                />
              ) : null}
              {wizardPlanTab === 'editeur' ? (
                <button
                  type="button"
                  onClick={() => {
                    setFocusPlanImport(false);
                    setWizardPlanTab('capacite');
                  }}
                  className="inline-flex items-center gap-1.5 min-h-11 text-sm font-medium text-primary-solid underline-offset-2 hover:underline rounded-[var(--radius-button)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden />
                  Retour à la capacité
                </button>
              ) : (
              <div
                role="tablist"
                aria-label="Structure et capacité"
                className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1"
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    movePlanTab(1);
                  } else if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    movePlanTab(-1);
                  }
                }}
              >
                {wizardPlanTabs.map((tab) => {
                  const selected = wizardPlanTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      id={`wizard-tab-${tab.id}`}
                      aria-selected={selected}
                      aria-controls={`wizard-panel-${tab.id}`}
                      tabIndex={selected ? 0 : -1}
                      onClick={() => setWizardPlanTab(tab.id)}
                      className={cn(
                        'shrink-0 min-h-11 px-4 rounded-full text-sm font-medium border transition-colors',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                        selected
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-surface border-border text-muted hover:bg-surface-muted',
                      )}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
              )}

              <div
                role="tabpanel"
                id="wizard-panel-structure"
                aria-labelledby="wizard-tab-structure"
                hidden={wizardPlanTab !== 'structure'}
              >
                <section className="space-y-3">
                  <div>
                    <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-primary" aria-hidden />
                      Modèle d’étages
                    </h3>
                    <p className="text-xs text-muted mt-1">
                      Un clic crée les niveaux, l’escalier et éventuellement les balcons.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                    {BUILDING_STORY_PRESETS.map((preset) => {
                      const active = resolveBuildingPresetId(blueprintDraft) === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            setBlueprintDraft(applyBuildingStoryPreset(blueprintDraft, preset.id));
                          }}
                          className={cn(
                            'text-left p-3 rounded-[var(--radius-card)] border transition min-h-11',
                            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                            active
                              ? 'border-primary bg-primary/5 ring-1 ring-primary/25'
                              : 'border-border bg-surface-muted/40 hover:bg-surface-muted',
                          )}
                        >
                          <p className={cn('text-sm font-bold', active ? 'text-primary' : 'text-foreground')}>
                            {preset.label}
                          </p>
                          <p className="text-xs text-muted mt-1 leading-snug">{preset.hint}</p>
                          {active ? (
                            <span className="inline-block mt-2 text-xs font-bold text-primary">
                              Sélectionné
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 pt-1">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setWizardPlanTab('capacite')}
                      rightIcon={<ChevronRight className="w-4 h-4" />}
                    >
                      Suivant : capacité
                    </Button>
                    <Button type="button" size="sm" variant="secondary" onClick={openManualPlan}>
                      Éditer à la main
                    </Button>
                  </div>
                </section>
              </div>

              <div
                role="tabpanel"
                id="wizard-panel-capacite"
                aria-labelledby="wizard-tab-capacite"
                hidden={wizardPlanTab !== 'capacite'}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                      <Ruler className="w-4 h-4 text-primary" aria-hidden />
                      Capacité — {roomTypeLabels[roomType]}
                    </h3>
                    <p className="text-sm font-medium text-foreground tabular-nums">
                      {blueprintDraft.metadata.totalSeats} places · {blueprintDraft.canvas.widthM}×{blueprintDraft.canvas.heightM} m
                    </p>
                  </div>
                  <div>{renderTypeParams()}</div>
                  {roomType !== 'SIMPLE' && roomType !== 'CUSTOM' && (
                    <div className="pt-1 space-y-2">
                      <Button type="button" size="sm" variant="secondary" onClick={regenerateBlueprint}>
                        Recalculer les tables et rangées
                      </Button>
                      <p className="text-xs text-muted">
                        Remplace le mobilier. Les dimensions s’appliquent tout de suite ; les étages sont conservés.
                      </p>
                    </div>
                  )}
                  <Button type="button" size="sm" variant="secondary" onClick={openManualPlan}>
                    Éditer à la main
                  </Button>
                  {planFeatures?.guestAvatars !== false ? (
                    <section className="space-y-2.5 rounded-[var(--radius-card)] border border-border bg-surface p-3" aria-labelledby="wizard-guests-title">
                      <h3 id="wizard-guests-title" className="text-sm font-semibold text-foreground flex items-center gap-2">
                        <Users className="w-4 h-4 text-primary" aria-hidden />
                        Invités simulés (avatars)
                      </h3>
                      <label className="flex items-start gap-2.5 min-h-11 cursor-pointer">
                        <input
                          type="checkbox"
                          className="mt-1 h-4 w-4 accent-[var(--color-primary)]"
                          checked={Boolean(blueprintDraft.metadata.guestSimulation)}
                          onChange={(e) => {
                            const on = e.target.checked;
                            setBlueprintDraft({
                              ...blueprintDraft,
                              metadata: {
                                ...blueprintDraft.metadata,
                                guestSimulation: on ? DEFAULT_GUEST_SIMULATION : undefined,
                              },
                            });
                          }}
                        />
                        <span className="text-sm text-foreground">
                          Remplir la salle d’invités en 3D
                          <span className="block text-xs text-muted">
                            Des avatars s’assoient aux tables et dansent sur la piste, dans l’éditeur seulement : les visiteurs et la billetterie ne les voient pas.
                          </span>
                        </span>
                      </label>
                      {blueprintDraft.metadata.guestSimulation ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <label className="inline-flex min-h-11 items-center gap-1 rounded-[var(--radius-button)] border border-border bg-surface-muted px-3 text-xs font-bold text-muted">
                            <span>Remplissage</span>
                            <select
                              value={String(blueprintDraft.metadata.guestSimulation.fill)}
                              onChange={(e) => {
                                const sim = blueprintDraft.metadata.guestSimulation ?? DEFAULT_GUEST_SIMULATION;
                                setBlueprintDraft({
                                  ...blueprintDraft,
                                  metadata: { ...blueprintDraft.metadata, guestSimulation: { ...sim, fill: Number(e.target.value) } },
                                });
                              }}
                              className="bg-transparent text-xs font-bold text-foreground outline-none"
                              aria-label="Remplissage de la salle"
                            >
                              {GUEST_FILL_CHOICES.map((f) => (
                                <option key={f} value={String(f)}>{Math.round(f * 100)} %</option>
                              ))}
                            </select>
                          </label>
                          <GuestDressCodePicker
                            value={blueprintDraft.metadata.guestDressCode ?? { id: 'mixte' }}
                            onChange={(next) => setBlueprintDraft({
                              ...blueprintDraft,
                              metadata: { ...blueprintDraft.metadata, guestDressCode: next.id === 'mixte' ? undefined : next },
                            })}
                          />
                        </div>
                      ) : null}
                    </section>
                  ) : (
                    <LockedSectionCard
                      title="Invités simulés (avatars)"
                      description="Non incluse dans votre forfait actuel."
                      planLabel="Business"
                    />
                  )}
                </div>
              </div>

              {planFeatures?.roomThemesFixtures === true ? (
                <div
                  role="tabpanel"
                  id="wizard-panel-ambiance"
                  aria-labelledby="wizard-tab-ambiance"
                  hidden={wizardPlanTab !== 'ambiance'}
                >
                  <section className="space-y-3">
                    <div>
                      <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-primary" aria-hidden />
                        Ambiance visuelle
                      </h3>
                      <p className="text-xs text-muted mt-1">
                        Thèmes groupés — sol, couleurs, atmosphère.
                      </p>
                    </div>
                    <div className="space-y-3 max-h-[min(52vh,28rem)] overflow-y-auto pr-1">
                      {groupThemesByCategory(listAvailableThemes(blueprintDraft)).map(({ category, label, themes }) => (
                        <div key={category} className="space-y-2">
                          <p className="text-xs font-semibold text-muted">
                            {label || roomThemeCategoryLabels[category]}
                          </p>
                          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                            {themes.map((theme) => {
                              const active =
                                blueprintDraft.metadata.roomThemeId === theme.id
                                || (!blueprintDraft.metadata.roomThemeId && theme.id === 'classic');
                              return (
                                <button
                                  key={theme.id}
                                  type="button"
                                  aria-pressed={active}
                                  onClick={() => {
                                    setBlueprintDraft(applyRoomTheme(blueprintDraft, theme.id as RoomThemeId, { keepFloor: false }));
                                  }}
                                  className={cn(
                                    'text-left min-h-11 py-2.5 px-2.5 rounded-[var(--radius-button)] border text-sm font-medium transition-colors overflow-hidden',
                                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                                    active
                                      ? 'bg-primary/10 border-primary/50 text-primary ring-1 ring-primary/20'
                                      : 'border-border text-muted hover:bg-surface-muted',
                                  )}
                                >
                                  <span
                                    className="block h-9 rounded-[var(--radius-button)] mb-1.5 border border-border"
                                    aria-hidden
                                    style={{
                                      background: `${theme.canvasPattern ? `${theme.canvasPattern}, ` : ''}${theme.canvasBackground}`,
                                    }}
                                  />
                                  {theme.name}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                    <Button type="button" size="sm" variant="secondary" onClick={openManualPlan}>
                      Éditer à la main
                    </Button>
                  </section>
                </div>
              ) : null}

              <div
                role="tabpanel"
                id="wizard-panel-editeur"
                aria-label="Plan"
                hidden={wizardPlanTab !== 'editeur'}
              >
                {wizardPlanTab === 'editeur' ? (
                  <RoomLayoutEditor
                    blueprint={blueprintDraft}
                    onChange={setBlueprintDraft}
                    onRegenerate={regenerateBlueprint}
                    allowThemesFixtures={planFeatures?.roomThemesFixtures === true}
                    allowGuestPhotos={planFeatures?.guestPhotoAvatars === true}
                    allowGuestAvatars={planFeatures?.guestAvatars !== false}
                    editorLevel={planFeatures?.roomEditorLevel}
                    focusPlanImport={focusPlanImport}
                    seedPlanPhoto={pendingPlanPhoto}
                    onSeedPlanPhotoConsumed={() => setPendingPlanPhoto(null)}
                  />
                ) : null}
              </div>
            </div>
          );
        })()}
        {wizardStep === 3 && !blueprintDraft && (
          <p role="status" className="text-sm text-muted">Préparation du plan…</p>
        )}
        {wizardStep === 4 && canCatalogPublish && (
          <div className="space-y-4 pt-1">
            <RoomPublicPublicationForm
              draft={wizardListingDraft}
              onChange={setWizardListingDraft}
              calculatedCapacity={blueprintDraft ? calculateBlueprintCapacity(blueprintDraft) : undefined}
            />
          </div>
        )}
      </Modal>

      <Modal
        open={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        size="md"
        title={
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 shrink-0">
              <AlertTriangle className="w-5 h-5" aria-hidden />
            </div>
            <span className="text-base font-semibold text-foreground block">
              Fermer la création de la salle ?
            </span>
          </div>
        }
        footer={
          <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end w-full">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setConfirmDiscard(false)}
              className="touch-manipulation"
            >
              Continuer la création
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={closeWizard}
              className="touch-manipulation"
            >
              Fermer
            </Button>
          </div>
        }
      >
        <p className="text-sm text-muted">Le brouillon reste sur cet appareil.</p>
      </Modal>

      <Modal
        open={Boolean(roomToDelete)}
        onClose={() => {
          if (deletingRoom) return;
          setRoomToDelete(null);
        }}
        title={roomToDelete ? `Supprimer « ${roomToDelete.name} » ?` : 'Supprimer la salle'}
        description="La salle sera retirée de l’organisation. Cette action ne peut pas être annulée."
        size="sm"
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={deletingRoom}
              onClick={() => setRoomToDelete(null)}
            >
              Garder la salle
            </Button>
            <Button
              type="button"
              variant="danger"
              size="sm"
              loading={deletingRoom}
              disabled={!roomToDelete}
              onClick={() => {
                if (roomToDelete) void handleDelete(roomToDelete);
              }}
            >
              Supprimer la salle
            </Button>
          </div>
        }
      >
        {roomToDelete && (() => {
          const facts = getRoomFacts(roomToDelete);
          const eventsCount = roomToDelete._count?.events ?? 0;
          const planBits = [
            facts.seats ? `${facts.seats} places` : null,
            facts.tables ? `${facts.tables} table${facts.tables > 1 ? 's' : ''}` : null,
          ].filter(Boolean).join(', ');
          const impacts = [
            `Le plan${planBits ? ` (${planBits})` : ''} sera effacé.`,
            roomToDelete.staff.length > 0
              ? `${roomToDelete.staff.length} membre${roomToDelete.staff.length > 1 ? 's' : ''} du staff perdr${roomToDelete.staff.length > 1 ? 'ont' : 'a'} l’accès à cette salle.`
              : null,
            eventsCount > 0
              ? `${eventsCount} événement${eventsCount > 1 ? 's' : ''} ne ser${eventsCount > 1 ? 'ont' : 'a'} plus rattaché${eventsCount > 1 ? 's' : ''} à une salle.`
              : null,
            canCatalogPublish && roomToDelete.venueListing?.isPublic
              ? 'La fiche publique disparaîtra du marketplace.'
              : null,
          ].filter(Boolean) as string[];
          return (
            <div className="space-y-3">
              {error ? <Alert variant="error">{error}</Alert> : null}
              <ul className="space-y-1.5 text-sm text-foreground">
                {impacts.map((line) => (
                  <li key={line} className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-danger shrink-0 mt-0.5" aria-hidden />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })()}
      </Modal>

      {(() => {
        const staffRoom = assignRoomId ? rooms.find((r) => r.id === assignRoomId) ?? null : null;
        const assignedIds = new Set(staffRoom?.staff.map((s) => s.user.id) ?? []);
        const availableMembers = teamMembers.filter((m) => !assignedIds.has(m.id));
        return (
          <Modal
            open={Boolean(staffRoom) && canManage}
            onClose={closeStaffManager}
            title={staffRoom ? `Staff · ${staffRoom.name}` : 'Staff de la salle'}
            description="Les managers gèrent la salle ; le protocole accueille et place les invités le jour J."
            size="md"
            footer={
              <div className="flex w-full justify-end">
                <Button type="button" variant="secondary" size="sm" onClick={closeStaffManager} disabled={staffBusy}>
                  Terminé
                </Button>
              </div>
            }
          >
            {staffRoom && (
              <div className="space-y-5">
                {staffError ? <Alert variant="error">{staffError}</Alert> : null}

                <section className="space-y-2">
                  <h3 className="text-sm font-semibold text-foreground">
                    Membres assignés ({staffRoom.staff.length})
                  </h3>
                  {staffRoom.staff.length === 0 ? (
                    <p className="text-sm text-muted rounded-[var(--radius-card)] border border-dashed border-border px-3 py-4 text-center">
                      Personne n’est encore assigné à cette salle.
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {staffRoom.staff.map((s) => {
                        const label = s.user.name || s.user.email;
                        const confirming = staffToRemove === s.user.id;
                        return (
                          <li
                            key={s.id}
                            className={cn(
                              'flex items-center gap-3 rounded-[var(--radius-button)] border px-3 py-2',
                              confirming ? 'border-danger/30 bg-danger/5' : 'border-border bg-surface',
                            )}
                          >
                            <span
                              className="w-8 h-8 shrink-0 rounded-full bg-primary/10 text-primary text-xs font-semibold flex items-center justify-center"
                              aria-hidden
                            >
                              {label.charAt(0).toUpperCase()}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium text-foreground truncate">{label}</p>
                              <p className="text-xs text-muted">{roleLabels[s.staffRole]}</p>
                            </div>
                            {confirming ? (
                              <div className="flex items-center gap-1.5 shrink-0">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="danger"
                                  loading={staffBusy}
                                  onClick={() => void handleRemoveStaff(staffRoom.id, s.user.id)}
                                >
                                  Retirer
                                </Button>
                                <button
                                  type="button"
                                  onClick={() => setStaffToRemove(null)}
                                  disabled={staffBusy}
                                  className={iconActionClass}
                                  aria-label="Annuler le retrait"
                                >
                                  <X className="w-4 h-4" aria-hidden />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setStaffToRemove(s.user.id)}
                                disabled={staffBusy}
                                className={cn(iconActionClass, 'shrink-0 hover:text-danger hover:bg-danger/10')}
                                aria-label={`Retirer ${label} de ${staffRoom.name}`}
                                title="Retirer de la salle"
                              >
                                <Trash2 className="w-4 h-4" aria-hidden />
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>

                <section className="space-y-3 pt-4 border-t border-border">
                  <h3 className="text-sm font-semibold text-foreground">Ajouter un membre</h3>
                  {availableMembers.length === 0 ? (
                    <p className="text-sm text-muted">
                      Tous les membres de l’équipe sont déjà assignés.{' '}
                      <Link href="/dashboard/team" className="font-semibold text-primary underline-offset-2 hover:underline">
                        Inviter quelqu’un
                      </Link>
                    </p>
                  ) : (
                    <>
                      <label className="block">
                        <span className={labelClass}>Membre de l’équipe</span>
                        <select
                          value={assignUserId}
                          onChange={(e) => setAssignUserId(e.target.value)}
                          className={fieldClass}
                        >
                          <option value="">Choisir un membre</option>
                          {availableMembers.map((m) => (
                            <option key={m.id} value={m.id}>{m.name || m.email}</option>
                          ))}
                        </select>
                      </label>
                      <div role="radiogroup" aria-label="Rôle dans la salle" className="grid grid-cols-2 gap-2">
                        {([
                          { id: 'PROTOCOL', label: 'Protocole', hint: 'Accueil et placement' },
                          { id: 'MANAGER', label: 'Manager', hint: 'Gère plan et staff' },
                        ] as const).map((opt) => {
                          const selected = assignRole === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="radio"
                              aria-checked={selected}
                              onClick={() => setAssignRole(opt.id)}
                              className={cn(
                                'text-left min-h-11 px-3 py-2 rounded-[var(--radius-button)] border transition-colors',
                                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                                selected ? 'border-primary bg-primary/5' : 'border-border bg-surface hover:bg-surface-muted',
                              )}
                            >
                              <span className={cn('block text-sm font-semibold', selected ? 'text-primary' : 'text-foreground')}>
                                {opt.label}
                              </span>
                              <span className="block text-xs text-muted">{opt.hint}</span>
                            </button>
                          );
                        })}
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        className="w-full"
                        disabled={!assignUserId}
                        loading={staffBusy && !staffToRemove}
                        onClick={() => void handleAssignStaff(staffRoom.id)}
                        leftIcon={<UserPlus className="w-4 h-4" />}
                      >
                        Assigner à la salle
                      </Button>
                    </>
                  )}
                </section>
              </div>
            )}
          </Modal>
        );
      })()}

      {loading ? (
        <SkeletonRoomsView mode={roomsViewMode} />
      ) : rooms.length === 0 ? (
        <EmptyState illustration="rooms"
          icon={<Building2 className="w-5 h-5" />}
          title="Aucune salle configurée"
          description="Créez votre première salle pour le plan de table et le staff."
          action={
            canManage && !roomsAtLimit ? (
              <TicketButton onClick={openWizard}>Créer une salle</TicketButton>
            ) : undefined
          }
        />
      ) : filteredRooms.length === 0 ? (
        <EmptyState illustration="search"
          icon={<Building2 className="w-5 h-5" />}
          title="Aucune salle pour ces filtres"
          description="Élargissez le type, la ville ou la visibilité, ou créez une nouvelle salle."
          action={
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                setRoomQuery('');
                setFilterRoomType('');
                setFilterVisibility('all');
                setFilterCity('');
              }}
            >
              Réinitialiser les filtres
            </Button>
          }
        />
      ) : (
        <div
          className={
            roomsViewMode === 'grid'
              ? roomsGridClass
              : listStackClass
          }
        >
          {pagedRooms.map((room) => {
            const facts = getRoomFacts(room);
            const typeLabel = roomTypeLabels[room.roomType || 'SIMPLE'];
            const isPublished = canCatalogPublish && Boolean(room.venueListing?.isPublic);
            const placeLine = [room.floor, room.location].filter(Boolean).join(' · ');
            const listMeta = [typeLabel, placeLine || null, `${room.staff.length} staff`].filter(Boolean).join(' · ');
            const isList = roomsViewMode === 'list';

            const secondaryActions = canManage ? (
              <OverflowMenu
                align="right"
                triggerLabel={`Autres actions pour ${room.name}`}
                triggerClassName={iconActionClass}
                trigger={<MoreHorizontal className="w-5 h-5" aria-hidden />}
                items={[
                  ...(canCatalogPublish
                    ? [{
                        id: 'listing',
                        label: isPublished ? 'Fiche marketplace' : 'Publier',
                        icon: isPublished ? Globe : GlobeLock,
                        onSelect: () => openListing(room),
                      }]
                    : []),
                  { id: 'staff', label: 'Staff', icon: UserPlus, onSelect: () => openStaffManager(room) },
                  { id: 'delete', label: 'Supprimer', icon: Trash2, danger: true, onSelect: () => setRoomToDelete(room) },
                ]}
              />
            ) : null;

            const actions = isList ? (
              <>
                {canManage && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => openEditLayout(room)}
                    leftIcon={<Edit3 className="w-4 h-4" />}
                    aria-label={`Modifier ${room.name}`}
                  >
                    Modifier
                  </Button>
                )}
                {secondaryActions}
              </>
            ) : (
              <div className="flex w-full items-center gap-1.5">
                {canManage ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="flex-1"
                    onClick={() => openEditLayout(room)}
                    leftIcon={<Edit3 className="w-4 h-4" />}
                    aria-label={`Modifier ${room.name}`}
                  >
                    Modifier
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="flex-1"
                    onClick={() => setViewingRoom(room)}
                    leftIcon={<Eye className="w-4 h-4" />}
                  >
                    Voir la salle
                  </Button>
                )}
                {secondaryActions}
              </div>
            );

            if (!isList) {
              // Grille : le plan de la salle remplit la carte ; nom, type et chiffres sur un dégradé en bas,
              // comme les cartes d'événements. Un clic ouvre la salle, le menu « ⋯ » porte les actions.
              const stats = [
                typeLabel,
                facts.surface ? `${facts.surface} m²` : null,
                facts.seats ? `${facts.seats} places` : null,
              ].filter(Boolean).join(' · ');
              return (
                <article
                  key={room.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setViewingRoom(room)}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setViewingRoom(room);
                    }
                  }}
                  aria-label={`Ouvrir ${room.name}`}
                  className="group relative aspect-[4/3] cursor-pointer overflow-hidden rounded-[var(--radius-card)] border border-border bg-[#1b1b1d] text-white transition hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  {roomThumbs.thumbs[room.id] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={roomThumbs.thumbs[room.id]}
                      alt=""
                      className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transition-none"
                    />
                  ) : room.layoutBlueprint ? (
                    <div className="absolute inset-0 transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transition-none">
                      <RoomLayoutPreview
                        blueprint={room.layoutBlueprint as RoomLayoutBlueprint}
                        quality="thumb"
                        showMeta={false}
                        className="!space-y-0 h-full w-full [&>div]:!aspect-auto [&>div]:h-full [&>div]:!rounded-none [&>div]:!border-0 [&_.em-floor-canvas]:rounded-none [&_.em-floor-canvas]:border-0 [&_.em-floor-canvas]:h-full"
                      />
                    </div>
                  ) : (
                    <span className="absolute inset-0 flex items-center justify-center text-white/50">
                      <Building2 className="h-8 w-8" aria-hidden />
                    </span>
                  )}
                  <span aria-hidden className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black via-black/70 to-transparent" />
                  {isPublished ? (
                    <span className="absolute left-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-xs font-semibold text-white">Publiée</span>
                  ) : null}
                  {secondaryActions || canManage ? (
                    <div
                      className="absolute right-2 top-2 rounded-[var(--radius-button)] bg-black/55 text-white [&_button]:text-white"
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      {canManage ? (
                        <OverflowMenu
                          align="right"
                          triggerLabel={`Actions pour ${room.name}`}
                          triggerClassName={iconActionClass}
                          trigger={<MoreHorizontal className="w-5 h-5" aria-hidden />}
                          items={[
                            { id: 'edit', label: 'Modifier le plan', icon: Edit3, onSelect: () => openEditLayout(room) },
                            ...(canCatalogPublish
                              ? [{
                                  id: 'listing',
                                  label: isPublished ? 'Fiche marketplace' : 'Publier',
                                  icon: isPublished ? Globe : GlobeLock,
                                  onSelect: () => openListing(room),
                                }]
                              : []),
                            { id: 'staff', label: 'Staff', icon: UserPlus, onSelect: () => openStaffManager(room) },
                            { id: 'delete', label: 'Supprimer', icon: Trash2, danger: true, separatorBefore: true, onSelect: () => setRoomToDelete(room) },
                          ]}
                        />
                      ) : null}
                    </div>
                  ) : null}
                  <div className="absolute inset-x-0 bottom-0 p-4">
                    <h3 className="truncate text-base font-bold leading-tight">{room.name}</h3>
                    {stats ? <p className="mt-1 truncate text-sm tabular-nums text-white/85">{stats}</p> : null}
                    {placeLine ? <p className="truncate text-xs text-white/65">{placeLine}</p> : null}
                  </div>
                </article>
              );
            }

            return (
              <ProjectCard
                key={room.id}
                id={room.id}
                title={room.name}
                layout={roomsViewMode}
                icon={<Building2 className="w-4 h-4" />}
                overlayMeta={isList ? [typeLabel, facts.seats ? `${facts.seats} places` : null].filter(Boolean).join(' · ') : typeLabel}
                hideCta
                onClick={() => setViewingRoom(room)}
                cover={
                  room.layoutBlueprint ? (
                    <RoomLayoutPreview
                      blueprint={room.layoutBlueprint as RoomLayoutBlueprint}
                      quality="thumb"
                      showMeta={false}
                      className="!space-y-0 h-full w-full [&_.em-floor-canvas]:rounded-none [&_.em-floor-canvas]:border-0 [&_.em-floor-canvas]:h-full"
                    />
                  ) : undefined
                }
                meta={isList ? <span>{listMeta}</span> : placeLine ? <p className="truncate">{placeLine}</p> : undefined}
                value={isList ? (facts.seats ? `${facts.seats} pl.` : '—') : undefined}
                valueMeta={isList && facts.surface ? `${facts.surface} m²` : undefined}
                status={
                  isPublished ? (
                    <StatusPill tone="emerald">Publiée</StatusPill>
                  ) : isList && canCatalogPublish ? (
                    <StatusPill tone="slate">Brouillon</StatusPill>
                  ) : undefined
                }
                description={isList ? undefined : room.description}
                actions={actions}
              >
                {isList ? null : (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted tabular-nums [&_svg]:w-3.5 [&_svg]:h-3.5 [&_svg]:shrink-0">
                    {facts.seats ? (
                      <span className="inline-flex items-center gap-1"><Armchair aria-hidden />{facts.seats} places</span>
                    ) : null}
                    {facts.surface ? (
                      <span className="inline-flex items-center gap-1"><Maximize2 aria-hidden />{facts.surface} m²</span>
                    ) : null}
                    {facts.tables > 0 ? (
                      <span className="inline-flex items-center gap-1"><LayoutGrid aria-hidden />{facts.tables}</span>
                    ) : null}
                    {facts.pmr ? (
                      <span className="inline-flex items-center gap-1 text-primary"><Accessibility aria-hidden />PMR</span>
                    ) : null}
                    {room.staff.length > 0 ? (
                      <span className="inline-flex items-center gap-1"><Users aria-hidden />{room.staff.length}</span>
                    ) : null}
                  </div>
                )}
              </ProjectCard>
            );
          })}
        </div>
      )}
      {filteredRooms.length > 0 && (
        <Pagination
          page={roomsPage}
          pageSize={roomsPageSize}
          total={filteredRooms.length}
          onPageChange={setRoomsPage}
          onPageSizeChange={setRoomsPageSize}
          itemLabel="salles"
        />
      )}

      <Modal
        open={Boolean(viewingRoom)}
        onClose={() => setViewingRoom(null)}
        title={viewingRoom ? viewingRoom.name : 'Détails de la salle'}
        description={viewingRoom ? [roomTypeLabels[viewingRoom.roomType || 'SIMPLE'], viewingRoom.floor, viewingRoom.location].filter(Boolean).join(' · ') : undefined}
        size="xl"
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {canManage && viewingRoom && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-danger hover:text-danger hover:bg-danger/10"
                  leftIcon={<Trash2 className="w-4 h-4" />}
                  onClick={() => {
                    const room = viewingRoom;
                    setViewingRoom(null);
                    setRoomToDelete(room);
                  }}
                >
                  Supprimer
                </Button>
              )}
              {canCatalogPublish && viewingRoom?.venueListing?.isPublic && viewingRoom.venueListing.slug && (
                <Link
                  href={`/marketplace/salles/${viewingRoom.venueListing.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-11 px-3 rounded-[var(--radius-button)] text-xs font-semibold text-muted hover:text-foreground hover:bg-surface-muted transition inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  <span>Fiche publique</span>
                  <ExternalLink className="w-3 h-3" aria-hidden />
                </Link>
              )}
            </div>
            <div className="ml-auto flex items-center gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setViewingRoom(null)}>
                Fermer
              </Button>
              {canManage && viewingRoom && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    const room = viewingRoom;
                    setViewingRoom(null);
                    openEditLayout(room);
                  }}
                  leftIcon={<Edit3 className="w-4 h-4" />}
                >
                  Modifier la salle
                </Button>
              )}
            </div>
          </div>
        }
      >
        {viewingRoom && (
          <div className="space-y-6">
            <RoomDetailFacts room={viewingRoom} />
            {viewingRoom.description && (
              <p className="text-sm text-muted leading-relaxed">{viewingRoom.description}</p>
            )}
            <section aria-label="Plan de la salle">
              {/* Cadre dimensionné ici + `fill` : la scène remplit le cadre, sans consigne sous l’aperçu. */}
              <div className="relative w-full overflow-hidden rounded-2xl aspect-[16/10] min-h-[280px] max-h-[min(70dvh,560px)] sm:min-h-[360px] sm:max-h-none">
                <div className="absolute inset-0">
                  <RoomLayoutPreview
                    blueprint={viewingRoom.layoutBlueprint}
                    quality="showcase"
                    showMeta={false}
                    showDepthControls
                    fill
                    showViewToggle
                    className="h-full w-full"
                  />
                </div>
              </div>
            </section>
            {(viewingRoom.staff.length > 0 || canManage) && (
              <section className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-foreground">Staff</h3>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => {
                        const room = viewingRoom;
                        setViewingRoom(null);
                        openStaffManager(room);
                      }}
                      className="-mr-2 inline-flex items-center min-h-11 px-2 text-xs font-semibold text-primary rounded-[var(--radius-button)] hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    >
                      Gérer le staff
                    </button>
                  )}
                </div>
                {viewingRoom.staff.length === 0 ? (
                  <p className="text-sm text-muted">Aucun membre assigné</p>
                ) : (
                  <ul className="divide-y divide-border/60 border-y border-border/60">
                    {viewingRoom.staff.map((s) => (
                      <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                        <span className="min-w-0 break-words font-medium text-foreground">{s.user.name || s.user.email}</span>
                        <span className="shrink-0 text-xs text-muted">{roleLabels[s.staffRole]}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </div>
        )}
      </Modal>

      {roomThumbs.pending ? (
        <LayoutThumbnailCapture
          key={`card-${roomThumbs.pending.id}`}
          blueprint={roomThumbs.pending.layoutBlueprint}
          view="perspective"
          onCaptured={(url) => {
            const room = roomThumbs.pending;
            if (room) void roomThumbs.onCaptured(room, url);
          }}
          onFailed={() => {
            const room = roomThumbs.pending;
            if (room) roomThumbs.onFailed(room);
          }}
        />
      ) : null}

      {thumbJob ? (
        <LayoutThumbnailCapture
          key={thumbJob.layoutId}
          blueprint={thumbJob.blueprint}
          onCaptured={(url) => void handleThumbCaptured(url)}
          onFailed={() => setThumbJob(null)}
        />
      ) : null}

      <Modal
        open={Boolean(editingRoom && editBlueprint)}
        onClose={closeEditLayout}
        title={editingRoom ? `Salle — ${editingRoom.name}` : 'Plan'}
        description="Identité d’abord, plan 2D, puis publication sur le catalogue public."
        size={editPane === 'elements' ? 'full' : editPane === 'publication' || editPane === 'layouts' ? 'xl' : 'lg'}
        className={
          editPane === 'elements'
            ? 'h-[100dvh] max-h-[100dvh] sm:h-auto sm:max-h-[96vh] rounded-none sm:rounded-2xl'
            : undefined
        }
        footer={
          <div className="flex justify-between items-center gap-2 w-full">
            <p className="text-xs text-muted min-w-0 truncate" role="status">
              {editSaveStatus === 'saving'
                ? 'Enregistrement en cours…'
                : editSaveStatus === 'conflict'
                  ? 'Plan modifié ailleurs — sauvegarde en pause.'
                  : editSaveStatus === 'error'
                  ? 'Brouillon conservé — nouvel essai automatique.'
                  : editSavedAt
                    ? `Enregistré · ${formatDraftClock(editSavedAt)}`
                    : 'Chaque action est enregistrée automatiquement.'}
            </p>
            <div className="flex gap-2 shrink-0">
            <Button type="button" variant="secondary" size="sm" onClick={closeEditLayout}>
              Fermer
            </Button>
            <Button
              type="button"
              variant="success"
              size="sm"
              loading={savingLayout}
              onClick={handleSaveRoomLayout}
              leftIcon={<CheckCircle2 className="w-4 h-4" />}
            >
              Enregistrer
            </Button>
            </div>
          </div>
        }
      >
        {editBlueprint && (
          <div className="space-y-4">
            {error && editingRoom && (
              <Alert variant="error">{error}</Alert>
            )}
            {editConflict && (
              <div
                role="alert"
                className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-700 p-3 flex flex-col sm:flex-row sm:items-center gap-3"
              >
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" aria-hidden />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-amber-900 dark:text-amber-100">{editConflict.message}</p>
                    <p className="text-xs text-amber-800 dark:text-amber-200">
                      La sauvegarde automatique est en pause. Vos changements restent dans ce brouillon tant que vous n’avez pas choisi.
                    </p>
                  </div>
                </div>
                <div className="flex gap-2 shrink-0">
                  <Button type="button" variant="secondary" size="sm" onClick={resolveConflictWithServer}>
                    Charger la version du serveur
                  </Button>
                  <Button type="button" variant="primary" size="sm" onClick={resolveConflictWithMine}>
                    Garder ma version
                  </Button>
                </div>
              </div>
            )}
            <div
              role="tablist"
              aria-label="Édition de la salle"
              className="flex gap-1.5 overflow-x-auto pb-1"
              onKeyDown={(e) => {
                if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
                e.preventDefault();
                const tabs = ['identite', 'elements', 'layouts', 'publication'] as const;
                const i = tabs.indexOf(editPane as any);
                const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
                setEditPane(next);
                if (next === 'elements') setEditElementsReady(true);
                window.requestAnimationFrame(() => {
                  document.getElementById(`edit-tab-${next}`)?.focus();
                });
              }}
            >
              {([
                { id: 'identite' as const, label: 'Identité' },
                { id: 'elements' as const, label: 'Plan & Mobilier' },
                {
                  id: 'layouts' as const,
                  label: canCatalogPublish ? 'Dispositions' : (
                    <span className="inline-flex items-center gap-1.5">
                      <span>Dispositions</span>
                      <Lock className="w-3 h-3" aria-hidden />
                    </span>
                  ),
                },
                {
                  id: 'publication' as const,
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <span>Publication</span>
                      {canCatalogPublish ? (
                        <span
                          className={cn(
                            'w-2 h-2 rounded-full',
                            editListingDraft.isPublic ? 'bg-emerald-500' : 'bg-muted/50',
                          )}
                          aria-hidden
                        />
                      ) : (
                        <Lock className="w-3 h-3" aria-hidden />
                      )}
                    </span>
                  ),
                },
              ]).map((tab) => {
                const selected = editPane === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={`edit-tab-${tab.id}`}
                    aria-selected={selected}
                    aria-controls={`edit-panel-${tab.id}`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => {
                      setEditPane(tab.id as any);
                      if (tab.id === 'elements') setEditElementsReady(true);
                    }}
                    className={cn(
                      'shrink-0 min-h-11 px-4 rounded-full text-sm font-medium border transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                      selected
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-surface border-border text-muted hover:bg-surface-muted',
                    )}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
            <div
              role="tabpanel"
              id="edit-panel-identite"
              aria-labelledby="edit-tab-identite"
              hidden={editPane !== 'identite'}
              className="space-y-3"
            >
            <p className="text-sm text-muted">Nom et emplacement visibles pour l’équipe et le catalogue.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Nom de la salle"
                required
                value={editMeta.name}
                error={editNameAttempted && !editMeta.name.trim() ? 'Indiquez le nom de la salle pour enregistrer.' : undefined}
                onChange={(e) => {
                  markEditDirty();
                  setEditMeta((m) => ({ ...m, name: e.target.value }));
                  if (e.target.value.trim()) setEditNameAttempted(false);
                }}
                className="text-base sm:text-sm min-h-11"
              />
              <Input
                label="Étage / Aile"
                value={editMeta.floor}
                onChange={(e) => {
                  markEditDirty();
                  setEditMeta((m) => ({ ...m, floor: e.target.value }));
                }}
                className="text-base sm:text-sm min-h-11"
              />
              <div className="sm:col-span-2">
                <Input
                  label="Emplacement"
                  value={editMeta.location}
                  onChange={(e) => {
                    markEditDirty();
                    setEditMeta((m) => ({ ...m, location: e.target.value }));
                  }}
                  className="text-base sm:text-sm min-h-11"
                />
              </div>
              <div className="sm:col-span-2">
                <div className="p-3.5 rounded-xl border border-border bg-surface-muted/40 flex items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <span className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                      <Accessibility className="w-4 h-4 text-primary" aria-hidden /> Accès PMR & mobilité réduite
                    </span>
                    <p className="text-xs text-muted">
                      La salle dispose d’aménagements pour personnes à mobilité réduite.
                    </p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={editMeta.hasPmrAccess}
                      onChange={(e) => {
                        markEditDirty();
                        setEditMeta((m) => ({ ...m, hasPmrAccess: e.target.checked }));
                      }}
                      className="sr-only peer"
                      aria-label="Salle accessible aux personnes à mobilité réduite"
                    />
                    <div className="w-11 h-6 bg-border peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-primary/40 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-border after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary-solid"></div>
                  </label>
                </div>
              </div>
              <div className="sm:col-span-2 space-y-1.5">
                <label htmlFor={editNotesFieldId} className={labelClass}>
                  Description
                </label>
                <textarea
                  id={editNotesFieldId}
                  value={editMeta.description}
                  onChange={(e) => {
                    markEditDirty();
                    setEditMeta((m) => ({ ...m, description: e.target.value }));
                  }}
                  rows={3}
                  className={fieldClass}
                />
              </div>
            </div>
            </div>
            <div
              role="tabpanel"
              id="edit-panel-elements"
              aria-labelledby="edit-tab-elements"
              hidden={editPane !== 'elements'}
              className="space-y-3"
            >
            <p className="text-sm text-muted">Tables, murs, étages et décor — sans changer le nom de la salle.</p>
            {canCatalogPublish && editLayoutChoices.length > 0 ? (
              <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface-muted/40 p-3 sm:flex-row sm:items-end">
                <div className="min-w-0 flex-1">
                  <ParamSelect
                    label="Disposition à modifier"
                    value={editTarget.id}
                    onChange={(id) => {
                      if (switchingTarget) return;
                      const name = id === MAIN_LAYOUT_ID
                        ? (editingRoom?.layoutName?.trim() || MAIN_LAYOUT_NAME)
                        : editLayoutChoices.find((layout) => layout.id === id)?.name;
                      if (!name) return;
                      void switchEditTarget({ id, name }).catch((err: unknown) => {
                        setError((err as { message?: string })?.message || 'Impossible d’ouvrir la disposition.');
                      });
                    }}
                  >
                    <option value={MAIN_LAYOUT_ID}>
                      ★ {editingRoom?.layoutName?.trim() || MAIN_LAYOUT_NAME} (principale)
                    </option>
                    {editLayoutChoices.map((layout) => (
                      <option key={layout.id} value={layout.id}>{layout.name}</option>
                    ))}
                  </ParamSelect>
                </div>
                <p className="text-xs text-muted sm:max-w-[45%] sm:pb-2" aria-live="polite">
                  {switchingTarget
                    ? 'Ouverture de la disposition…'
                    : editTarget.id === MAIN_LAYOUT_ID
                      ? 'Vous modifiez le plan principal de la salle.'
                      : `Vous modifiez « ${editTarget.name} ». Le plan principal de la salle n’est pas touché.`}
                </p>
              </div>
            ) : null}
            {rooms.filter((room) => room.id !== editingRoom?.id && room.layoutBlueprint).length > 0 ? (
              <ParamSelect
                label="Copier le style depuis une autre salle"
                value=""
                onChange={(roomId) => {
                  if (!roomId || !editBlueprint) return;
                  const source = rooms.find((room) => room.id === roomId);
                  if (!source?.layoutBlueprint) return;
                  const preset = captureRoomAmbienceFromBlueprint(
                    source.layoutBlueprint as RoomLayoutBlueprint,
                    `copy-${source.id}`,
                    source.name,
                  );
                  markEditDirty();
                  setEditBlueprint(applyRoomAmbiencePreset(editBlueprint, preset));
                }}
              >
                <option value="">Choisir une salle…</option>
                {rooms
                  .filter((room) => room.id !== editingRoom?.id && room.layoutBlueprint)
                  .map((room) => (
                    <option key={room.id} value={room.id}>{room.name}</option>
                  ))}
              </ParamSelect>
            ) : null}
            {editElementsReady ? (
            <RoomLayoutEditor
              blueprint={editBlueprint}
              onChange={(next) => {
                markEditDirty();
                setEditBlueprint(next);
              }}
              allowThemesFixtures={planFeatures?.roomThemesFixtures === true}
              allowGuestPhotos={planFeatures?.guestPhotoAvatars === true}
              allowGuestAvatars={planFeatures?.guestAvatars !== false}
              editorLevel={planFeatures?.roomEditorLevel}
              paused={editPane !== 'elements'}
              onRegenerate={() => {
                markEditDirty();
                setEditBlueprint(stampLayoutAction(
                  refreshBlueprintMetadata(generateRoomBlueprint(editBlueprint.roomType)),
                  'Plan régénéré depuis les paramètres',
                ));
              }}
            />
            ) : null}
            </div>
            {editingRoom && editBlueprint && (
              <div
                role="tabpanel"
                id="edit-panel-layouts"
                aria-labelledby="edit-tab-layouts"
                hidden={editPane !== 'layouts'}
                className="pt-1"
              >
                {!canCatalogPublish ? (
                  <LockedSectionCard
                    title="Dispositions de la salle"
                    description="Liée à la publication sur le catalogue, non incluse dans votre forfait actuel."
                  />
                ) : editPane === 'layouts' ? (
                  <RoomLayoutsPanel
                    roomId={editingRoom.id}
                    currentBlueprint={editBlueprint}
                    editingLayoutId={editTarget.id}
                    onEditLayout={switchEditTarget}
                    onBeforeMainChange={async () => {
                      if (!(await flushEditSave())) {
                        throw new Error('Ce plan a été modifié ailleurs : choisissez la version à garder avant de changer la disposition principale.');
                      }
                    }}
                    onMainChanged={handleMainLayoutChanged}
                    onMainRenamed={(name, roomUpdatedAt) => {
                      serverUpdatedAtRef.current = roomUpdatedAt;
                      setEditingRoom((current) => (current ? { ...current, layoutName: name, updatedAt: roomUpdatedAt } : current));
                      if (editTargetRef.current.id === MAIN_LAYOUT_ID) applyEditTarget({ id: MAIN_LAYOUT_ID, name });
                    }}
                  />
                ) : null}
              </div>
            )}
            <div
                role="tabpanel"
                id="edit-panel-publication"
                aria-labelledby="edit-tab-publication"
                hidden={editPane !== 'publication'}
                className="space-y-4 pt-1"
              >
                {canCatalogPublish ? (
                  <RoomPublicPublicationForm
                    draft={editListingDraft}
                    onChange={setEditListingDraft}
                    calculatedCapacity={editBlueprint ? calculateBlueprintCapacity(editBlueprint) : undefined}
                    publicSlug={editingRoom?.venueListing?.isPublic ? editingRoom.venueListing.slug : undefined}
                  />
                ) : (
                  <LockedSectionCard
                    title="Publication sur le catalogue"
                    description="Non incluse dans votre forfait actuel."
                  />
                )}
              </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(listingRoom)}
        onClose={() => setListingRoom(null)}
        title={listingRoom ? `Publication Marketplace — ${listingRoom.name}` : 'Publication Marketplace'}
        description="Visibilité, tarifs, vitrine."
        size="xl"
        footer={
          <div className="flex w-full justify-between gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setListingRoom(null)}>
              Annuler
            </Button>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={savingListing}
                onClick={() => handleSaveListing(false)}
                leftIcon={<GlobeLock className="w-4 h-4" />}
              >
                Garder en brouillon
              </Button>
              <Button
                type="button"
                variant="success"
                size="sm"
                loading={savingListing}
                onClick={() => handleSaveListing(true)}
                leftIcon={<Globe className="w-4 h-4" />}
              >
                Publier sur le catalogue
              </Button>
            </div>
          </div>
        }
      >
        {listingRoom && (
          <div className="space-y-4">
            {error && <Alert variant="error">{error}</Alert>}
            <RoomPublicPublicationForm
              draft={listingDraft}
              onChange={setListingDraft}
              hideVisibilityToggle
              calculatedCapacity={
                listingRoom.layoutBlueprint
                  ? calculateBlueprintCapacity(listingRoom.layoutBlueprint as RoomLayoutBlueprint)
                  : undefined
              }
              publicSlug={listingRoom.venueListing?.isPublic ? listingRoom.venueListing.slug : undefined}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
