'use client';
import { ChannelText } from '@/components/ChannelText';

import React, { useEffect, useMemo, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import Link from 'next/link';
import { uploadImageFile, uploadDataUrlImage, isCloudinaryUrl } from '@/lib/cloudinaryUpload';
import { extractPaletteFromSource, type TemplatePalette } from '@/lib/imagePalette';
import { applyPaletteToElements, invitationColorThemes, ORG_BRAND_THEME_ID, buildOrgBrandInvitationTheme } from '@/lib/templateColorThemes';
import { FONT_THEMES, applyFontThemeToElements, getFontTheme } from '@/lib/templateFontThemes';
import { TEMPLATE_IMAGE_STYLES, templateImageStyleClass, templateImageStyleExtra, type TemplateImageStyleId } from '@/lib/templateImageStyle';
import type { TemplateImageEffects } from '@/lib/templateImageEffects';
import { scaleFontSize, snapAngle, templateElementWrapperStyle, type TemplateElementEffects } from '@/lib/templateElementStyle';
import ElementArrangePanel, { type AlignTarget } from '@/components/templateEditor/ElementArrangePanel';
import { TEMPLATE_ILLUSTRATIONS, illustrationDataUri } from '@/lib/templateIllustrations';
import { layerPosition, nextTopZ, reorderLayer, type LayerAction } from '@/lib/templateLayers';
import TemplateImage from '@/components/TemplateImage';
import ImageEffectsPanel from '@/components/templateEditor/ImageEffectsPanel';
import LayerControls from '@/components/templateEditor/LayerControls';
import IllustrationPicker from '@/components/templateEditor/IllustrationPicker';
import { editorialLayoutById, fillEditorialTokens, type EditorialLayoutId } from '@/lib/invitationEditorialLayouts';
import { buildMockupTemplate, applyMockupToEditor, applyMockupTextMode, buildTextElementsFromOcrLines, type MockupImportTextMode } from '@/lib/templateMockupImport';
import { extractTextFromImageSource, mergeOcrIntoMockupElements } from '@/lib/templateOcrImport';
import { composeTemplateWithAi, applyAiComposeToEditor, loadAiTemplateDraft, clearAiTemplateDraft, downloadAiGeneratedImage, COUPLE_FACE_SWAP_DEFAULT_PROMPT, type AiSpeedMode } from '@/lib/templateAiCompose';
import { isStudioJobAccepted, onStudioJob } from '@/lib/studioJobs';
import { useStudioJobs, useStudioLoaderOverlay } from '@/context/StudioJobsContext';
import AiComposeFullscreenLoader from '@/components/AiComposeFullscreenLoader';
import {
 fetchAiTemplateComposeHistoryStudio,
 type AiTemplateComposeHistoryItem,
 extractItemVariants,
} from '@/lib/aiTemplateComposeHistory';
import AiTemplateComposeHistoryList from '@/components/AiTemplateComposeHistoryList';
import { StudioAiTabs, type StudioAiTabId } from '@/components/StudioAiTabs';
import {
 persistInvitationArtStyle,
 readStoredInvitationArtStyle,
 DEFAULT_INVITATION_ART_STYLE,
 type InvitationArtStyleId,
} from '@/config/invitationArtStyles';
import {
 persistInvitationContextSource,
 readStoredInvitationContextSource,
 type InvitationContextSource,
} from '@/lib/invitationContextSource';
import {
 getAiSimulationAllowance,
 createEmptyAiAllowance,
 syncDeviceAiTokensWithBackend,
 canAffordAiAction,
 aiTokenBalanceLabel,
 AI_INVITATION_COMPOSE_TOKEN_COST,
 resolveInvitationComposeTokenCostClient,
 type AiAllowance,
} from '@/lib/aiTokens';
import AiTokenPurchaseModal from '@/components/AiTokenPurchaseModal';
import { 
 Mail, PlusCircle, Trash2, Edit3, ArrowLeft, Save, 
 Sparkles, CheckCircle2, AlertCircle, Type, Image, 
 Columns, Eye, CheckSquare, Loader2, XCircle, X,
 Spline, Triangle, Trash, Layout, Palette, Square,
 ArrowUp, ArrowDown, Crop, Copy, Upload, Globe, Wand2, Coins,
 Undo2, Redo2, BringForward, SendBackward, Lock, Unlock, RotateCw, History, Download, SlidersHorizontal, LayoutTemplate,
 Calendar, MapPin, User, Users, MessageSquare, Layers, Move, Crown, ArrowRight,
 BookOpen, FolderHeart,
 MoreHorizontal,
 PenLine,
 Send,
} from '@/components/icons';
import { usePlatformSite } from '@/context/PlatformSiteContext';
import { StudioMobileDock } from '@/components/StudioMobileDock';
import { PageHero, UnderlineTabs, OverflowMenu, Alert, Button, Input, SkeletonTemplatesView, ViewModeToggle, useViewMode, Pagination, usePaginateItems, usePageSize, Modal, ConfirmDialog } from '@/components/ui';
import InvitationDuplicateModal, { type InvitationDuplicateValues } from '@/components/InvitationDuplicateModal';
import { emptyInvitationStructuredBrief, type InvitationStructuredBrief } from '@/config/invitationStructuredBrief';
import InvitationAiComposeForm, {
  invitationComposeActionLabel,
  invitationComposeBlockedReason,
  invitationComposeIntro,
  type InvitationComposeMode,
} from '@/components/InvitationAiComposeForm';
import {
  invitationModelPhotoFromContent,
  invitationModelPhotosFromItems,
  type InvitationModelPhoto,
} from '@/lib/invitationModelPhoto';
import {
 applyInvitationIdentityToContent,
 hasInvitationIdentity,
 identityFromTemplateContent,
 invitationIdentityForCard,
 resolveInvitationIdentity,
} from '@/lib/invitationIdentity';
import { cn } from '@/lib/cn';
import PlanLimitCallout from '@/components/PlanLimitCallout';
import RsvpFieldTypeEditor from '@/components/RsvpFieldTypeEditor';
import { getFeatureLockMessage, getQuotaActionMessage } from '@/lib/planAccess';
import TemplateCardGrid from '@/components/templates/TemplateCardGrid';
import CatalogueFilterBar, {
 CatalogueChoicePills,
 CatalogueFilterField,
 type CatalogueFilterChip,
} from '@/components/CatalogueFilterBar';
import { normalizeLandingCategory } from '@/config/landingTemplates';
import TemplatePreviewModal from '@/components/templates/TemplatePreviewModal';
import {
 type RsvpField,
 type CanvasSizePreset,
 CANVAS_SIZE_PRESETS,
 createDefaultReportingRsvpFields,
 ensureReportingRsvpFields,
 ensureMandatoryRsvpFields,
 ensureMandatoryRsvpFieldsOnElements,
 validateRsvpFieldsForReporting,
 getStudioPreviewStyle,
} from '@/lib/rsvpFormFields';
import {
 INVITATION_GOOGLE_FONTS_HREF,
 INVITATION_GOOGLE_FONTS_ID,
 useHeadStylesheet,
} from '@/lib/headStylesheet';
import { playAiGenerationCompleteSound, unlockAudioNotifications } from '@/lib/audioNotifications';

const EditorialLayoutPicker = dynamic(() => import('@/components/EditorialLayoutPicker'), { ssr: false });
const PromptModelSelector = dynamic(() => import('@/components/PromptModelSelector'), { ssr: false });

interface TemplateItem {
 id: string;
 name: string;
 content: any;
 createdAt: string;
 tenantId?: string | null;
 showOnLanding?: boolean;
 aiTokenCost?: number;
 isGlobal?: boolean;
 isOwned?: boolean;
 canEdit?: boolean;
 canDelete?: boolean;
 canDuplicate?: boolean;
 /** Brouillon : modifiable, hors quota des modèles utilisables, pas utilisable pour inviter. */
 isDraft?: boolean;
 archivedAt?: string | null;
 tenant?: {
 name: string;
 } | null;
}

/** Refus de forfait renvoyé par l’API (quota, option manquante) avec le forfait conseillé. */
interface TemplatePlanRefusal {
 error: string;
 upgrade?: { planKey: string | null; planName: string; href: string; priceLabel?: string } | null;
 canSaveAsDraft?: boolean;
}

function readPlanRefusal(err: unknown): TemplatePlanRefusal | null {
 const data = (err as { data?: Record<string, unknown> } | null)?.data;
 if (!data || data.code !== 'PLAN_UPGRADE_REQUIRED' || typeof data.error !== 'string') return null;
 return data as unknown as TemplatePlanRefusal;
}

interface CanvasElement extends TemplateImageEffects, TemplateElementEffects {
 id: string;
 type: 'text' | 'image' | 'button' | 'rsvp-block' | 'curve' | 'triangle' | 'divider';
 text: string; // Used for text content, button text, image placeholder, shape labels
 color: string; // Main color (text color, button bg, shape fill, stroke color)
 fontSize: string; // Font size (for text/button) or stroke width/size for shapes
 align: 'left' | 'center' | 'right';
 
 // Advanced properties
 imageUrl?: string;
 imageWidth?: string;
 imageHeight?: string;
 imageObjectFit?: 'cover' | 'contain' | 'fill' | 'none';
 
 // Shape properties
 strokeWidth?: string;
 shapeSize?: string;
 
 // Customizabla réponse à l’invitation fields
 rsvpFields?: RsvpField[];
 /** inline = dans l’invitation ; outside = panneau sous la zone de design */
 rsvpPlacement?: 'inline' | 'outside';

 // New properties for high-end styling
 width?: 'full' | 'half' | 'third';
 fontFamily?: string;
 letterSpacing?: string;
 bold?: boolean;
 italic?: boolean;
 dividerStyle?: 'solid' | 'dashed' | 'ornament-flower' | 'ornament-diamond' | 'ornament-star' | 'ornament-leaves' | 'ornament-lace';
 curveStyle?: 'wave' | 'arc' | 'flourish-1' | 'flourish-2' | 'spiral' | 'infinity';
 imageStyle?: TemplateImageStyleId;
 buttonStyle?: 'filled' | 'outline' | 'pill' | 'gold-glow' | 'double-border' | 'minimalist';
 buttonLink?: string;
 /** Disposition : flux (défaut) ou libre (x/y %) */
 positionMode?: 'flow' | 'absolute';
 xPct?: number;
 yPct?: number;
 wPct?: number;
 zIndex?: number;
 /** Illustration de la bibliothèque (SVG recoloré, stocké en data URI dans imageUrl). */
 illustrationId?: string;
 illustrationColor?: string;
 illustrationColor2?: string;
}

/** Bloque ou rétablit la sélection de texte de la page pendant un glisser. */
function setBodyUserSelect(value: string) {
 document.body.style.userSelect = value;
}

const darkenColor = (hex: string, percent = 30) => {
 if (!hex || !hex.startsWith('#')) return hex || '#000000';
 let r = parseInt(hex.slice(1, 3), 16);
 let g = parseInt(hex.slice(3, 5), 16);
 let b = parseInt(hex.slice(5, 7), 16);
 r = Math.max(0, Math.floor(r * (1 - percent / 100)));
 g = Math.max(0, Math.floor(g * (1 - percent / 100)));
 b = Math.max(0, Math.floor(b * (1 - percent / 100)));
 return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
};

const lightenColor = (hex: string, percent = 30) => {
 if (!hex || !hex.startsWith('#')) return hex || '#ffffff';
 let r = parseInt(hex.slice(1, 3), 16);
 let g = parseInt(hex.slice(3, 5), 16);
 let b = parseInt(hex.slice(5, 7), 16);
 r = Math.min(255, Math.floor(r + (255 - r) * (percent / 100)));
 g = Math.min(255, Math.floor(g + (255 - g) * (percent / 100)));
 b = Math.min(255, Math.floor(b + (255 - b) * (percent / 100)));
 return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
};

function getElementFieldInfo(el: Record<string, unknown>, index: number): {
 label: string;
 iconType: 'user' | 'calendar' | 'map' | 'message' | 'rsvp' | 'type';
 placeholder: string;
} {
 const type = typeof el.type === 'string' ? el.type : 'text';
 const text = typeof el.text === 'string' ? el.text : '';
 const lower = text.toLowerCase();

 if (type === 'rsvp-block') {
 return { label: 'Bouton de confirmation de présence', iconType: 'rsvp', placeholder: 'Ex: Confirmer votre présence' };
 }

 const hasDateWords = /(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre|202[0-9]|\b\d{1,2}h\d{0,2}\b)/i.test(text);
 if (hasDateWords) {
 return { label: 'Date & Heure', iconType: 'calendar', placeholder: 'Ex: Samedi 24 Octobre 2026 à 16h00' };
 }

 const hasPlaceWords = /(h[oô]tel|salle|palais|centre|parc|espace|avenue|boulevard|rue|kinshasa|lubumbashi|goma|gombe|limete|ngaliema)/i.test(lower);
 if (hasPlaceWords) {
 return { label: 'Lieu de réception', iconType: 'map', placeholder: 'Ex: Grand Hôtel de Kinshasa, Salle Virunga' };
 }

 const hasCoupleSymbol = /(&|et|\+|avec)/i.test(text) && text.length < 60;
 if (hasCoupleSymbol || (index <= 1 && text.split(/\s+/).length >= 2 && text.length < 45 && !hasDateWords)) {
 return { label: 'Noms sur l’invitation (Mariés / Hôtes)', iconType: 'user', placeholder: 'Ex: Sarah & Jonathan' };
 }

 if (index === 0 && text.length < 35) {
 return { label: 'En-tête / Titre d’invitation', iconType: 'type', placeholder: 'Ex: Invitation au Mariage' };
 }

 if (text.length > 30) {
 return { label: 'Message / Annonce', iconType: 'message', placeholder: 'Ex: Ont la joie de vous convier à la célébration…' };
 }

 return { label: `Texte personnalisé (${index + 1})`, iconType: 'type', placeholder: 'Texte sur la carte' };
}

const ELEMENT_TYPE_META: Record<CanvasElement['type'], { label: string; icon: typeof Type }> = {
 text: { label: 'Texte', icon: Type },
 button: { label: 'Bouton', icon: Columns },
 image: { label: 'Image', icon: Image },
 divider: { label: 'Séparateur', icon: Palette },
 'rsvp-block': { label: 'Formulaire de réponse', icon: CheckSquare },
 curve: { label: 'Courbe', icon: Spline },
 triangle: { label: 'Triangle', icon: Triangle },
};

export default function TemplatesPage() {
 const { user, planFeatures, planQuota, tenant, planName, refreshPlanFeatures } = useAuth();
 /** Nom commercial du forfait (base) ; l'identifiant brut seulement si le nom n'est pas chargé. */
 const planLabel = planName || tenant?.plan || null;
 const { trackJob } = useStudioJobs();
 const { runningJob: invitationStudioJob, isHidden: invitationLoaderHidden, hideOverlay: hideInvitationLoader, showOverlay: showInvitationLoader } = useStudioLoaderOverlay('invitation');
 const { site } = usePlatformSite();
 const isInviteBlocked = site?.studioVisibility?.invite === false;
 const router = useRouter();
 /** admin = ouvert depuis la console Super Admin (?tab=templates) ; studio = concepteur organisation */
 type StudioOrigin = 'admin' | 'studio';
 type TemplatesListTab = 'mine' | 'library';

/** Filtres de la liste, sur le modèle des catalogues marketplace. */
type TemplateCategoryFilter = 'all' | 'private' | 'corporate' | 'casual';
type TemplateSortMode = 'recent' | 'name' | 'category';
type TemplateScopeFilter = 'all' | 'global' | 'org';
type TemplateLandingFilter = 'all' | 'landing' | 'hidden';

const TEMPLATE_CATEGORY_OPTIONS: Array<{ id: TemplateCategoryFilter; label: string }> = [
 { id: 'all', label: 'Toutes' },
 { id: 'private', label: 'Célébrations' },
 { id: 'corporate', label: 'Professionnel' },
 { id: 'casual', label: 'Soirées' },
];

const TEMPLATE_SORT_OPTIONS: Array<{ id: TemplateSortMode; label: string }> = [
 { id: 'recent', label: 'Plus récents' },
 { id: 'name', label: 'Nom A → Z' },
 { id: 'category', label: 'Par catégorie' },
];

const TEMPLATE_SCOPE_OPTIONS: Array<{ id: TemplateScopeFilter; label: string }> = [
 { id: 'all', label: 'Tous' },
 { id: 'global', label: 'Globaux' },
 { id: 'org', label: 'Organisations' },
];

const TEMPLATE_LANDING_OPTIONS: Array<{ id: TemplateLandingFilter; label: string }> = [
 { id: 'all', label: 'Tous' },
 { id: 'landing', label: 'En vitrine' },
 { id: 'hidden', label: 'Hors vitrine' },
];

function optionLabel<T extends string>(options: Array<{ id: T; label: string }>, id: T) {
 return options.find((o) => o.id === id)?.label ?? id;
}

/** Catégorie d’un modèle, lue comme sur /modeles (content.global.landingCategory). */
function templateCategoryOf(content: unknown): Exclude<TemplateCategoryFilter, 'all'> {
 let parsed: unknown = content;
 if (typeof content === 'string') {
 try {
 parsed = JSON.parse(content);
 } catch {
 parsed = null;
 }
 }
 const global = parsed && typeof parsed === 'object' ? (parsed as { global?: { landingCategory?: string } }).global : undefined;
 return normalizeLandingCategory(global?.landingCategory);
}

const ADMIN_TEMPLATES_HREF = '/dashboard?tab=templates';
 const [studioOrigin, setStudioOrigin] = useState<StudioOrigin>('studio');
 const isPlatformTemplateAdmin = Boolean(
  user && (user.role === 'SUPER_ADMIN' || (user.role === 'COMMERCIAL' && user.commercialPermissions?.canManageTemplates))
 );
 const isSuperAdmin = isPlatformTemplateAdmin;
 const fromAdminConsole = studioOrigin === 'admin' && isPlatformTemplateAdmin;
 const canUseCustomTemplates = isPlatformTemplateAdmin || planFeatures?.customTemplates === true;
 const canUseMockupImport = true;
 const canUseMockupOcr = isPlatformTemplateAdmin || planFeatures?.mockupOcr === true;
 const templatesAtLimit =
  !isPlatformTemplateAdmin &&
 Boolean(
 planQuota &&
 planQuota.limits.maxTemplates < 9999 &&
 planQuota.usage.templates >= planQuota.limits.maxTemplates,
 );
 const templatesQuotaMsg = templatesAtLimit
 ? `Quota de modèles utilisables atteint (${planQuota!.usage.templates}/${planQuota!.limits.maxTemplates}). Enregistrez en brouillon ou passez à un forfait supérieur.`
 : null;
 const maxTemplateDrafts = planQuota?.limits.maxTemplateDrafts ?? 0;
 const usedTemplateDrafts = planQuota?.usage.templateDrafts ?? 0;
 /** Brouillons possibles pour ce forfait (les admins plateforme n’ont pas de limite). */
 const draftsEnabled = isPlatformTemplateAdmin || maxTemplateDrafts > 0;
 const draftsAtLimit =
 !isPlatformTemplateAdmin && maxTemplateDrafts < 9999 && usedTemplateDrafts >= maxTemplateDrafts;
 /** Une copie peut encore partir en brouillon quand le quota des modèles utilisables est plein. */
 const canDuplicateAsDraft = draftsEnabled && !draftsAtLimit;
 const {
 mode: templatesViewMode,
 setViewMode: setTemplatesViewMode,
 columns: templatesColumns,
 setGridColumns: setTemplatesColumns,
 } = useViewMode('em-view-templates', 'grid', 3);
 const [catalogPage, setCatalogPage] = useState(1);
 /** Onglets de la liste : modèles de l’organisation ou bibliothèque EventMaster. */
 const [listTab, setListTab] = useState<TemplatesListTab>('mine');
 const [ownTemplatesPage, setOwnTemplatesPage] = useState(1);
 const [templateSearch, setTemplateSearch] = useState('');
 const [templateCategory, setTemplateCategory] = useState<TemplateCategoryFilter>('all');
 const [templateSort, setTemplateSort] = useState<TemplateSortMode>('recent');
 const [templateScope, setTemplateScope] = useState<TemplateScopeFilter>('all');
 const [templateLanding, setTemplateLanding] = useState<TemplateLandingFilter>('all');
 const [templatesPageSize, setTemplatesPageSize] = usePageSize('templates', 9);
 const [previewTemplate, setPreviewTemplate] = useState<TemplateItem | null>(null);
 const [saveUpgradeModalOpen, setSaveUpgradeModalOpen] = useState(false);
 const [templates, setTemplates] = useState<TemplateItem[]>([]);
 const [loading, setLoading] = useState(true);
 const [editorOpen, setEditorOpen] = useState(false);
 useHeadStylesheet(INVITATION_GOOGLE_FONTS_HREF, INVITATION_GOOGLE_FONTS_ID, editorOpen);
 const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
 /** Le modèle ouvert dans l’éditeur est un brouillon. */
 const [editingIsDraft, setEditingIsDraft] = useState(false);
 /** Dernier refus de forfait à l’enregistrement (affiché dans la fenêtre d’abonnement). */
 const [saveRefusal, setSaveRefusal] = useState<TemplatePlanRefusal | null>(null);
 const [templateName, setTemplateName] = useState('');
 const [invitationHonorees, setInvitationHonorees] = useState('');
 const [invitationDate, setInvitationDate] = useState('');
 const [duplicateTarget, setDuplicateTarget] = useState<TemplateItem | null>(null);
 const [duplicating, setDuplicating] = useState(false);
 const [canvasElements, setCanvasElements] = useState<CanvasElement[]>([]);
 const [selectedElementId, setSelectedElementId] = useState<string | null>(null);

 // Historique des actions du Studio (Undo / Redo / Journal)
 interface StudioActionHistoryEntry {
 id: string;
 label: string;
 time: string;
 elements: CanvasElement[];
 }
 const [studioHistory, setStudioHistory] = useState<StudioActionHistoryEntry[]>([]);
 const [studioHistoryIndex, setStudioHistoryIndex] = useState<number>(-1);
 const [studioHistoryModalOpen, setStudioHistoryModalOpen] = useState(false);

 const recordStudioAction = (label: string, newElements: CanvasElement[]) => {
 const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
 const entry: StudioActionHistoryEntry = {
 id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
 label,
 time,
 elements: JSON.parse(JSON.stringify(newElements)),
 };
 setStudioHistory((prev) => {
 const next = [...prev.slice(0, studioHistoryIndex + 1), entry].slice(-30);
 setStudioHistoryIndex(next.length - 1);
 return next;
 });
 };

 const handleStudioUndo = () => {
 if (studioHistoryIndex > 0) {
 const target = studioHistory[studioHistoryIndex - 1];
 setStudioHistoryIndex((i) => i - 1);
 setCanvasElements(JSON.parse(JSON.stringify(target.elements)));
 }
 };

 const handleStudioRedo = () => {
 if (studioHistoryIndex < studioHistory.length - 1) {
 const target = studioHistory[studioHistoryIndex + 1];
 setStudioHistoryIndex((i) => i + 1);
 setCanvasElements(JSON.parse(JSON.stringify(target.elements)));
 }
 };

 // Super Admin specific states
 const [tenants, setTenants] = useState<{ id: string; name: string }[]>([]);
 const [selectedTenantId, setSelectedTenantId] = useState<string>('');
 
 // Global template properties
 const [bgType, setBgType] = useState<'color' | 'image' | 'pattern'>('pattern');
 const [bgColor, setBgColor] = useState('#faf8f5');
 const [bgImageUrl, setBgImageUrl] = useState('');
  const [bgPattern, setBgPattern] = useState<
    | 'none'
    | 'paper'
    | 'watercolor'
    | 'boho'
    | 'linen'
    | 'marble'
    | 'gold-dust'
    | 'parchment'
    | 'velvet'
    | 'vellum'
    | 'art-deco-geom'
    | 'kuba-weave'
    | 'deckled-cotton'
    | 'celestial'
  >('paper');
  const [frameType, setFrameType] = useState<
    | 'none'
    | 'arch'
    | 'double-border'
    | 'gold-border'
    | 'floral-wreath'
    | 'floral-arch'
    | 'boho-dried'
    | 'gold-leaves-circle'
    | 'minimal-leaves'
    | 'art-deco'
    | 'deckled'
    | 'embossed-arch'
    | 'passport-vip'
    | 'frosted-glass'
  >('double-border');
 const [fontTheme, setFontTheme] = useState('classic');
 const [floralColor, setFloralColor] = useState('#b91c1c');
 const [floralType, setFloralType] = useState<'roses' | 'cherry-blossom' | 'gold-leaves' | 'sunflowers' | 'eucalyptus'>('roses');
 const [floralDensity, setFloralDensity] = useState<number>(40);

 // Landing page metadata (modèles globaux super admin)
 const [landingCategory, setLandingCategory] = useState<'private' | 'corporate' | 'casual'>('private');
 const [landingDescription, setLandingDescription] = useState('');
 const [showOnLanding, setShowOnLanding] = useState(false);
 const [aiTokenCost, setAiTokenCost] = useState(AI_INVITATION_COMPOSE_TOKEN_COST);
 const [canvasSizePreset, setCanvasSizePreset] = useState<CanvasSizePreset>('standard');
 const [canvasWidth, setCanvasWidth] = useState(CANVAS_SIZE_PRESETS.standard.width);
 const [canvasHeight, setCanvasHeight] = useState(CANVAS_SIZE_PRESETS.standard.height);

 // Property editing states for selected element
 const [elText, setElText] = useState('');
 const [elColor, setElColor] = useState('#1e293b');
 const [elFontSize, setElFontSize] = useState('16px');
 const [elAlign, setElAlign] = useState<'left' | 'center' | 'right'>('center');
 const [elImageUrl, setElImageUrl] = useState('');
 const [elImageWidth, setElImageWidth] = useState('100%');
 const [elImageHeight, setElImageHeight] = useState('200px');
 const [elImageObjectFit, setElImageObjectFit] = useState<'cover' | 'contain' | 'fill' | 'none'>('cover');
 const [elStrokeWidth, setElStrokeWidth] = useState('3px');
 const [elShapeSize, setElShapeSize] = useState('60px');
 const [elRsvpFields, setElRsvpFields] = useState<RsvpField[]>([]);
 const [elRsvpPlacement, setElRsvpPlacement] = useState<'inline' | 'outside'>('inline');
 const [elWidth, setElWidth] = useState<'full' | 'half' | 'third'>('full');
 const [elFontFamily, setElFontFamily] = useState('Cormorant Garamond');
 const [elLetterSpacing, setElLetterSpacing] = useState('normal');
 const [elBold, setElBold] = useState(false);
 const [elItalic, setElItalic] = useState(false);
 const [elDividerStyle, setElDividerStyle] = useState<'solid' | 'dashed' | 'ornament-flower' | 'ornament-diamond' | 'ornament-star' | 'ornament-leaves' | 'ornament-lace'>('ornament-flower');
 const [elCurveStyle, setElCurveStyle] = useState<'wave' | 'arc' | 'flourish-1' | 'flourish-2' | 'spiral' | 'infinity'>('wave');
 const [elImageStyle, setElImageStyle] = useState<TemplateImageStyleId>('rounded');
 const [elButtonStyle, setElButtonStyle] = useState<'filled' | 'outline' | 'pill' | 'gold-glow' | 'double-border' | 'minimalist'>('filled');
 const [elButtonLink, setElButtonLink] = useState('');

 // Error/Success state
 const [error, setError] = useState('');
 const [success, setSuccess] = useState('');
 const [saving, setSaving] = useState(false);

 // Cropper States
 const [cropperOpen, setCropperOpen] = useState(false);
 const [cropImageSrc, setCropImageSrc] = useState('');
 const [cropZoom, setCropZoom] = useState(1);
 const [cropPanX, setCropPanX] = useState(0);
 const [cropPanY, setCropPanY] = useState(0);
 const [cropAspectRatio, setCropAspectRatio] = useState<'1:1' | '16:9' | '4:3' | '2:3' | 'free'>('1:1');
 const [cropImageNaturalWidth, setCropImageNaturalWidth] = useState(0);
 const [cropImageNaturalHeight, setCropImageNaturalHeight] = useState(0);
 const [isDraggingCrop, setIsDraggingCrop] = useState(false);
 const [dragStartCrop, setDragStartCrop] = useState({ x: 0, y: 0 });
 const [imageUploading, setImageUploading] = useState(false);
 const [mockupImporting, setMockupImporting] = useState(false);
 const [importedPalette, setImportedPalette] = useState<TemplatePalette | null>(null);
 const [colorThemeId, setColorThemeId] = useState(ORG_BRAND_THEME_ID);
 const [layoutMode, setLayoutMode] = useState<'flow' | 'free'>('flow');
 const [editorialLayoutId, setEditorialLayoutId] = useState<EditorialLayoutId | null>(null);
 const [showGuestPreview, setShowGuestPreview] = useState(false);
 const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
 const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
 const [pendingEditorialLayout, setPendingEditorialLayout] = useState<EditorialLayoutId | null>(null);
 const [deleteTemplateId, setDeleteTemplateId] = useState<string | null>(null);
 const [freeDragId, setFreeDragId] = useState<string | null>(null);
 const freeCanvasRef = useRef<HTMLDivElement>(null);
 /** Repères d’alignement affichés pendant un déplacement libre (en % du canevas). */
 const [freeGuides, setFreeGuides] = useState<{ x: number[]; y: number[] }>({ x: [], y: [] });
 /** Valeur affichée sous l’élément pendant un redimensionnement ou une rotation. */
 const [handleBadge, setHandleBadge] = useState<{ id: string; text: string } | null>(null);
 /** Presse-papiers interne de l’éditeur (Ctrl + C / Ctrl + V). */
 const elementClipboardRef = useRef<CanvasElement | null>(null);
 /** Hauteur mesurée de l’élément sélectionné : ses poignées vivent dans un calque au-dessus de tout. */
 const [selectedBoxH, setSelectedBoxH] = useState(0);
 const canvasElementsRef = useRef(canvasElements);
 useEffect(() => {
 canvasElementsRef.current = canvasElements;
 }, [canvasElements]);
 useEffect(() => {
 const canvas = freeCanvasRef.current;
 const node =
 layoutMode === 'free' && selectedElementId
 ? canvas?.querySelector<HTMLElement>(`[data-free-el="${CSS.escape(selectedElementId)}"]`)
 : null;
 if (!node) {
 setSelectedBoxH(0);
 return;
 }
 const measure = () => setSelectedBoxH(node.offsetHeight);
 measure();
 const observer = new ResizeObserver(measure);
 observer.observe(node);
 return () => observer.disconnect();
 }, [selectedElementId, layoutMode, canvasElements]);
 const selectedFreeEl =
 layoutMode === 'free' && selectedElementId ? canvasElements.find((item) => item.id === selectedElementId) : undefined;
 const selectedOverlay =
 selectedFreeEl && !selectedFreeEl.locked && selectedBoxH > 0 ? { el: selectedFreeEl, h: selectedBoxH } : null;
 const [importedWithOcr, setImportedWithOcr] = useState(false);
 const [generatedByAi, setGeneratedByAi] = useState(false);
 const [quickTextModalOpen, setQuickTextModalOpen] = useState(false);
 const [ocrProgress, setOcrProgress] = useState<number | null>(null);
 const [mockupImportModalOpen, setMockupImportModalOpen] = useState(false);
 const [pendingMockupFile, setPendingMockupFile] = useState<File | null>(null);
 const [pendingMockupOpenEditor, setPendingMockupOpenEditor] = useState(true);
 const [mockupImportMode, setMockupImportMode] = useState<MockupImportTextMode | 'ai'>('placeholders');
 const [pendingMockupPreview, setPendingMockupPreview] = useState('');
 const mockupInputRef = useRef<HTMLInputElement>(null);
 const mockupEditorInputRef = useRef<HTMLInputElement>(null);
 const [aiComposeModalOpen, setAiComposeModalOpen] = useState(false);
 const [aiComposePrompt, setAiComposePrompt] = useState('');
 const [aiComposeStructured, setAiComposeStructured] = useState<InvitationStructuredBrief>(() => emptyInvitationStructuredBrief());
 const [aiComposeModelPhoto, setAiComposeModelPhoto] = useState<InvitationModelPhoto | null>(null);
 const [aiComposeFiles, setAiComposeFiles] = useState<File[]>([]);
 const [aiComposeFileRoles, setAiComposeFileRoles] = useState<Array<'groom' | 'bride' | 'auto'>>([]);
 const [aiComposePreviewUrls, setAiComposePreviewUrls] = useState<string[]>([]);
  const [aiComposeIsAlteration, setAiComposeIsAlteration] = useState(false);
  const [aiComposeCoupleFaceSwap, setAiComposeCoupleFaceSwap] = useState(false);
  const [aiComposeIncomingFile, setAiComposeIncomingFile] = useState<File | null>(null);
  const [aiComposeIncomingPreview, setAiComposeIncomingPreview] = useState('');
  const [aiComposeTitle, setAiComposeTitle] = useState('');
  const [aiComposeHonorees, setAiComposeHonorees] = useState('');
  const [aiComposeDate, setAiComposeDate] = useState('');
  const pendingCoupleIdentityRef = useRef<{ title?: string; honorees?: string; date?: string } | null>(null);
  const [aiComposeBusy, setAiComposeBusy] = useState(false);
  const showInvitationStudioLoader = !invitationLoaderHidden && (aiComposeBusy || Boolean(invitationStudioJob));
 const [aiComposeStage, setAiComposeStage] = useState<string | null>(null);
 const [aiComposeEmbedText, setAiComposeEmbedText] = useState(false);
 const [aiComposeSpeedMode, setAiComposeSpeedMode] = useState<AiSpeedMode>('quality');
 const [aiVariants, setAiVariants] = useState<string[]>([]);
 const [aiSafetyFallbackNotice, setAiSafetyFallbackNotice] = useState(false);
 const [aiComposeArtStyle, setAiComposeArtStyle] = useState<InvitationArtStyleId>(DEFAULT_INVITATION_ART_STYLE);
 const [aiComposeContextSource, setAiComposeContextSource] = useState<InvitationContextSource>('none');
 const [aiImageDownloading, setAiImageDownloading] = useState(false);
 const [aiComposeHistory, setAiComposeHistory] = useState<AiTemplateComposeHistoryItem[]>([]);
 const [aiComposeHistoryId, setAiComposeHistoryId] = useState<string | null>(null);
 const studioQueryAppliedRef = useRef(false);
 const [aiComposeStudioTab, setAiComposeStudioTab] = useState<StudioAiTabId>('create');
 const [aiTokenModalOpen, setAiTokenModalOpen] = useState(false);
 const [aiAllowance, setAiAllowance] = useState<AiAllowance>(() => createEmptyAiAllowance());
 const [studioRail, setStudioRail] = useState<'ai' | 'content' | 'style'>('ai');
 const [mobilePane, setMobilePane] = useState<'canvas' | 'tools' | 'inspect'>('canvas');
 const [showAllThemes, setShowAllThemes] = useState(false);
 const [showDecorTools, setShowDecorTools] = useState(false);
 const [propsAdvanced, setPropsAdvanced] = useState(false);
 const [styleAdvancedOpen, setStyleAdvancedOpen] = useState(false);

 const loadTemplates = async () => {
 try {
 const data = await api.get('/templates');
 setTemplates(data);
 } catch (err: any) {
 setError(err.message || 'Erreur lors du chargement des modèles');
 } finally {
 setLoading(false);
 }
 };

 useEffect(() => {
   if (!success) return;
   const timer = window.setTimeout(() => {
     setSuccess('');
   }, 7000);
   return () => window.clearTimeout(timer);
 }, [success]);

 useEffect(() => {
 try {
 const raw = localStorage.getItem('em-getting-started');
 const flow = raw ? JSON.parse(raw) : {};
 if (!flow.templateDone) {
 localStorage.setItem('em-getting-started', JSON.stringify({ ...flow, templateDone: true }));
 }
 } catch {
 /* ignore */
 }
 }, []);

 useEffect(() => {
 setAiComposeArtStyle(readStoredInvitationArtStyle());
 setAiAllowance(getAiSimulationAllowance());
 }, []);

 useEffect(() => {
 setAiComposeArtStyle(readStoredInvitationArtStyle());
 setAiAllowance(getAiSimulationAllowance());
 }, []);

 useEffect(() => {
 const stored = readStoredInvitationContextSource();
 if (stored === 'org' && !(user && tenant?.id) && !isSuperAdmin) {
 setAiComposeContextSource('none');
 return;
 }
 setAiComposeContextSource(stored);
 }, [user, tenant?.id]);

 const loadTenants = async () => {
 if (isSuperAdmin) {
 try {
 const data = await api.get('/admin/tenants?limit=100&sort=name');
 const rows = Array.isArray(data?.items) ? data.items : [];
 setTenants(rows.map((t: { id: string; name: string }) => ({ id: t.id, name: t.name })));
 } catch (err) {
 console.error('Erreur lors du chargement des organisations:', err);
 }
 }
 };

 useEffect(() => {
 if (user) {
 loadTemplates();
 loadTenants();
 }
 }, [user]);

 const closeEditor = (opts?: { keepSuccess?: boolean }) => {
 setExitConfirmOpen(false);
 setEditorOpen(false);
 setDraftSavedAt(null);
 if (!opts?.keepSuccess) {
 /* leave success banner for studio list if any */
 }
 if (studioOrigin === 'admin' && isSuperAdmin) {
 router.push(ADMIN_TEMPLATES_HREF);
 }
 };

 useEffect(() => {
 if (selectedTenantId) {
 setShowOnLanding(false);
 }
 }, [selectedTenantId]);

 useEffect(() => {
 if (typeof window !== 'undefined' && templates.length > 0) {
 const params = new URLSearchParams(window.location.search);
 const editId = params.get('edit');
 if (editId) {
 const t = templates.find(temp => temp.id === editId);
 if (t) {
 const fromAdmin = params.get('from') === 'admin';
 handleEditTemplateClick(t, fromAdmin ? 'admin' : 'studio');
 window.history.replaceState({}, document.title, window.location.pathname);
 }
 }
 }
 }, [templates]);

 useEffect(() => {
   if (!success) return;
   const timer = setTimeout(() => {
     setSuccess('');
   }, 8000);
   return () => clearTimeout(timer);
 }, [success]);

 const handleCreateTemplateClick = (origin: StudioOrigin = 'studio') => {
 setError('');
 setSuccess('');
 setStudioOrigin(origin);
 setEditingTemplateId(null);
 setEditingIsDraft(false);
 setTemplateName('Nouvelle invitation');
 setInvitationHonorees('');
 setInvitationDate('');
 setSelectedTenantId('');
 const orgTheme = buildOrgBrandInvitationTheme(tenant?.branding);
 setImportedPalette(orgTheme.palette);
 setImportedWithOcr(false);
 setGeneratedByAi(false);
 setColorThemeId(ORG_BRAND_THEME_ID);
 const initialElements: CanvasElement[] = applyPaletteToElements([
 { id: '1', type: 'text', text: 'CÉLÉBRATION UNIQUE', color: orgTheme.palette.accent, fontSize: '12px', align: 'center', width: 'full', fontFamily: 'Montserrat', letterSpacing: '0.2em', bold: true },
 { id: '2', type: 'text', text: '{{title}}', color: orgTheme.palette.primary, fontSize: '32px', align: 'center', width: 'full', fontFamily: 'Great Vibes' },
 { id: '3', type: 'divider', text: '', color: orgTheme.palette.accent, fontSize: '14px', align: 'center', width: 'full', dividerStyle: 'ornament-flower' },
 { id: '4', type: 'text', text: 'Rejoignez-nous pour célébrer le {{date}}.', color: orgTheme.palette.secondary, fontSize: '16px', align: 'center', width: 'full', fontFamily: 'Cormorant Garamond', italic: true },
 { id: '5', type: 'text', text: 'JOUR', color: orgTheme.palette.primary, fontSize: '12px', align: 'center', width: 'third', fontFamily: 'Montserrat', letterSpacing: '0.1em', bold: true },
 { id: '6', type: 'text', text: '{{date}}', color: orgTheme.palette.accent, fontSize: '16px', align: 'center', width: 'third', fontFamily: 'Cormorant Garamond', bold: true },
 { id: '7', type: 'text', text: 'HEURE', color: orgTheme.palette.primary, fontSize: '12px', align: 'center', width: 'third', fontFamily: 'Montserrat', letterSpacing: '0.1em', bold: true },
 { id: '8', type: 'divider', text: '', color: orgTheme.palette.secondary, fontSize: '12px', align: 'center', width: 'full', dividerStyle: 'solid' },
 { 
 id: '9', 
 type: 'rsvp-block', 
 text: 'Confirmer votre présence', 
 color: orgTheme.palette.accent, 
 fontSize: '16px', 
 align: 'center',
 width: 'full',
 rsvpFields: createDefaultReportingRsvpFields(),
 rsvpPlacement: 'outside',
 },
 ], orgTheme.palette) as CanvasElement[];
 setCanvasElements(initialElements);
 setStudioHistory([{
 id: 'init',
 label: 'Nouveau modèle créé',
 time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
 elements: JSON.parse(JSON.stringify(initialElements)),
 }]);
 setStudioHistoryIndex(0);
 
 // Set global styles for paper texture and double border
 setBgType('pattern');
 setBgColor(orgTheme.palette.background);
 setBgImageUrl('');
 setBgPattern('paper');
 setFrameType('double-border');
 setFontTheme('classic');
 setLayoutMode('flow');
 setFloralColor(orgTheme.palette.accent);
 setFloralType('roses');
 setFloralDensity(40);
 setLandingCategory('private');
 setLandingDescription('');
 setShowOnLanding(false);
 setAiTokenCost(AI_INVITATION_COMPOSE_TOKEN_COST);
 setCanvasSizePreset('standard');
 setCanvasWidth(CANVAS_SIZE_PRESETS.standard.width);
 setCanvasHeight(CANVAS_SIZE_PRESETS.standard.height);
 
 setSelectedElementId(null);
 setEditorOpen(true);
 setStudioRail('ai');
 };

 const handleEditTemplateClick = (t: TemplateItem, origin: StudioOrigin = 'studio') => {
 setError('');
 setSuccess('');
 setStudioOrigin(origin);
 setEditingTemplateId(t.id);
 setEditingIsDraft(Boolean(t.isDraft));
 setTemplateName(t.name);
 const identity = identityFromTemplateContent(t.content);
 setInvitationHonorees(identity.honorees || '');
 setInvitationDate(identity.date || '');
 const loadedElements = ensureMandatoryRsvpFieldsOnElements((t.content?.elements || []) as CanvasElement[]);
 setCanvasElements(loadedElements);
 setStudioHistory([{
 id: 'init',
 label: `Modèle chargé : ${t.name}`,
 time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
 elements: JSON.parse(JSON.stringify(loadedElements)),
 }]);
 setStudioHistoryIndex(0);
 setSelectedTenantId(t.tenantId || '');
 
 // Load global styles
 const global = t.content?.global || {};
 setBgType(global.bgType || 'pattern');
 setBgColor(global.bgColor || '#faf8f5');
 setBgImageUrl(global.bgImageUrl || '');
 setBgPattern(global.bgPattern || 'paper');
 setFrameType(global.frameType || 'double-border');
 setFontTheme(global.fontTheme || 'classic');
 setFloralColor(global.floralColor || '#b91c1c');
 setFloralType(global.floralType || 'roses');
 setFloralDensity(global.floralDensity !== undefined ? global.floralDensity : 40);
 setImportedPalette(global.palette || null);
 setColorThemeId(typeof global.colorThemeId === 'string' ? global.colorThemeId : '');
 setLayoutMode(global.layoutMode === 'free' ? 'free' : 'flow');
 setImportedWithOcr(Boolean(global.importedWithOcr));
 setGeneratedByAi(Boolean(global.generatedByAi));
 setLandingCategory(global.landingCategory || 'private');
 setLandingDescription(global.landingDescription || '');
 setShowOnLanding(Boolean(t.showOnLanding));
 setAiTokenCost(
   typeof t.aiTokenCost === 'number' && Number.isFinite(t.aiTokenCost)
     ? Math.min(50, Math.max(1, Math.round(t.aiTokenCost)))
     : AI_INVITATION_COMPOSE_TOKEN_COST,
 );
 setCanvasSizePreset(global.canvasSizePreset || 'standard');
 const dims = global.canvasSizePreset && global.canvasSizePreset !== 'custom'
 ? CANVAS_SIZE_PRESETS[global.canvasSizePreset as Exclude<CanvasSizePreset, 'custom'>]
 : null;
 setCanvasWidth(global.canvasWidth || dims?.width || CANVAS_SIZE_PRESETS.standard.width);
 setCanvasHeight(global.canvasHeight || dims?.height || CANVAS_SIZE_PRESETS.standard.height);
 
 setSelectedElementId(null);
 setEditorOpen(true);
 setStudioRail('content');
 };

 useEffect(() => {
 if (typeof window === 'undefined') return;
 const params = new URLSearchParams(window.location.search);
 if (params.get('new') !== '1') return;
 const fromAdmin = params.get('from') === 'admin';
 handleCreateTemplateClick(fromAdmin ? 'admin' : 'studio');
 window.history.replaceState({}, document.title, window.location.pathname);
 // eslint-disable-next-line react-hooks/exhaustive-deps -- ouverture unique via ?new=1
 }, []);

 useEffect(() => {
 if (typeof window === 'undefined') return;
 const params = new URLSearchParams(window.location.search);
 if (params.get('aiDraft') !== '1') return;
 const draft = loadAiTemplateDraft();
 if (!draft?.content) {
 window.history.replaceState({}, document.title, window.location.pathname);
 return;
 }
 handleCreateTemplateClick('studio');
 applyAiComposeToEditor(draft.content, {
 setCanvasElements,
 setBgType,
 setBgColor,
 setBgImageUrl,
 setBgPattern,
 setFrameType,
 setFontTheme,
 setFloralColor,
 setFloralType,
 setFloralDensity,
 setImportedPalette,
 setColorThemeId,
 setLayoutMode,
 setCanvasSizePreset,
 setCanvasWidth,
 setCanvasHeight,
 setSelectedElementId,
 });
 setGeneratedByAi(true);
 setImportedWithOcr(false);
 const importedIdentity = identityFromTemplateContent(draft.content);
 setTemplateName(importedIdentity.title || 'Invitation IA');
 setInvitationHonorees(importedIdentity.honorees || '');
 setInvitationDate(importedIdentity.date || '');
 if (hasInvitationIdentity(importedIdentity)) {
   const applied = applyInvitationIdentityToContent(draft.content, invitationIdentityForCard(importedIdentity));
   if (Array.isArray(applied.elements)) {
     setCanvasElements(applied.elements as CanvasElement[]);
   }
 }
 setSuccess('Modèle IA importé depuis la page Modèles. Ajustez puis enregistrez.');
 clearAiTemplateDraft();
 window.history.replaceState({}, document.title, window.location.pathname);
 // eslint-disable-next-line react-hooks/exhaustive-deps -- import unique via ?aiDraft=1
 }, []);

 useEffect(() => {
   if (studioQueryAppliedRef.current || loading || !templates.length) return;
   if (typeof window === 'undefined') return;
   const params = new URLSearchParams(window.location.search);
   if (params.get('studio') !== '1') return;
   const templateId = params.get('templateId');
   if (!templateId) return;
   const match = templates.find((item) => item.id === templateId);
   if (!match) return;
   studioQueryAppliedRef.current = true;
   handleEditTemplateClick(match);
   const title = params.get('title')?.trim();
   const date = params.get('date')?.trim();
   const honorees = params.get('honorees')?.trim();
   if (title) setTemplateName(title);
   if (date) setInvitationDate(date);
   if (honorees) setInvitationHonorees(honorees);
   window.history.replaceState({}, document.title, window.location.pathname);
   // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [loading, templates]);

 const handleAddElement = (type: 'text' | 'image' | 'button' | 'rsvp-block' | 'curve' | 'triangle' | 'divider') => {
 const themeFonts = getFontTheme(fontTheme);
 const freeDefaults =
 layoutMode === 'free'
 ? {
 positionMode: 'absolute' as const,
 xPct: type === 'image' ? 16 : 8,
 // Une image arrive dans la partie visible de la carte (elle déborderait sinon en bas).
 yPct: type === 'image' ? 24 : Math.min(80, 8 + canvasElements.length * 12),
 wPct: type === 'image' ? 68 : 84,
 zIndex: nextTopZ(canvasElements),
 }
 : { positionMode: 'flow' as const };
 const newElement: CanvasElement = {
 id: Date.now().toString(),
 type,
 text: type === 'text' ? 'Double-cliquez pour modifier ce texte' :
 type === 'button' ? 'Bouton Action' :
 type === 'image' ? 'Image d\'illustration' :
 type === 'curve' ? 'Ligne courbe décorative' :
 type === 'triangle' ? 'Triangle décoratif' : 
 type === 'divider' ? '' : 'Confirmer ma présence',
 color: type === 'button' ? (importedPalette?.accent || '#31714c') : 
 type === 'curve' || type === 'triangle' || type === 'divider' ? (importedPalette?.accent || '#c5a059') : (importedPalette?.primary || '#1e293b'),
 fontSize: type === 'text' ? '16px' : 
 type === 'curve' ? '3px' : '15px',
 align: 'center',
 width: 'full',
 fontFamily: type === 'text' || type === 'button' ? themeFonts.bodyFont : undefined,
 letterSpacing: 'normal',
 bold: false,
 italic: false,
 imageUrl: type === 'image' ? '' : undefined,
 imageWidth: type === 'image' ? '100%' : undefined,
 imageHeight: type === 'image' ? '200px' : undefined,
 imageObjectFit: type === 'image' ? 'cover' : undefined,
 strokeWidth: type === 'curve' ? '3px' : undefined,
 shapeSize: type === 'triangle' ? '60px' : undefined,
 dividerStyle: type === 'divider' ? 'ornament-flower' : undefined,
 curveStyle: type === 'curve' ? 'wave' : undefined,
 imageStyle: type === 'image' ? 'rounded' : undefined,
 buttonStyle: type === 'button' ? 'filled' : undefined,
 buttonLink: type === 'button' ? '' : undefined,
 rsvpFields: type === 'rsvp-block' ? createDefaultReportingRsvpFields() : undefined,
 rsvpPlacement: type === 'rsvp-block' ? 'inline' as const : undefined,
 ...freeDefaults,
 };
 const nextElements = [...canvasElements, newElement];
 setCanvasElements(nextElements);
 recordStudioAction(`Ajout élément (${type})`, nextElements);
 setSelectedElementId(newElement.id);
 
 // Set local states
 setElText(newElement.text);
 setElColor(newElement.color);
 setElFontSize(newElement.fontSize);
 setElAlign(newElement.align);
 setElWidth('full');
 setElFontFamily(newElement.fontFamily || 'Cormorant Garamond');
 setElLetterSpacing('normal');
 setElBold(false);
 setElItalic(false);
 setElImageUrl('');
 setElImageWidth('100%');
 setElImageHeight('200px');
 setElImageObjectFit('cover');
 setElStrokeWidth('3px');
 setElShapeSize('60px');
 setElDividerStyle('ornament-flower');
 setElCurveStyle('wave');
 setElImageStyle('rounded');
 setElButtonStyle('filled');
 setElButtonLink('');
 setElRsvpFields(newElement.rsvpFields || []);
 setElRsvpPlacement(newElement.rsvpPlacement || 'inline');
 setMobilePane('inspect');
 };

 const handleElementSelect = (id: string, known?: CanvasElement) => {
 setSelectedElementId(id);
 setPropsAdvanced(false);
 setMobilePane('inspect');
 const el = known ?? canvasElements.find(e => e.id === id);
 if (el) {
 setElText(el.text);
 setElColor(el.color);
 setElFontSize(el.fontSize);
 setElAlign(el.align);
 setElWidth(el.width || 'full');
 setElFontFamily(el.fontFamily || 'Cormorant Garamond');
 setElLetterSpacing(el.letterSpacing || 'normal');
 setElBold(el.bold || false);
 setElItalic(el.italic || false);
 setElImageUrl(el.imageUrl || '');
 setElImageWidth(el.imageWidth || '100%');
 setElImageHeight(el.imageHeight || '200px');
 setElImageObjectFit(el.imageObjectFit || 'cover');
 setElStrokeWidth(el.strokeWidth || '3px');
 setElShapeSize(el.shapeSize || '60px');
 setElDividerStyle(el.dividerStyle || 'ornament-flower');
 setElCurveStyle(el.curveStyle || 'wave');
 setElImageStyle(el.imageStyle || 'rounded');
 setElButtonStyle(el.buttonStyle || 'filled');
 setElButtonLink(el.buttonLink || '');
 setElRsvpFields(ensureMandatoryRsvpFields(el.rsvpFields || []));
 setElRsvpPlacement(el.rsvpPlacement || 'inline');
 }
 };

 const handlePropertyChange = (field: keyof CanvasElement, value: any) => {
 if (!selectedElementId) return;
 
 if (field === 'text') setElText(value);
 if (field === 'color') setElColor(value);
 if (field === 'fontSize') setElFontSize(value);
 if (field === 'align') setElAlign(value as any);
 if (field === 'width') setElWidth(value);
 if (field === 'fontFamily') setElFontFamily(value);
 if (field === 'letterSpacing') setElLetterSpacing(value);
 if (field === 'bold') setElBold(value);
 if (field === 'italic') setElItalic(value);
 if (field === 'imageUrl') setElImageUrl(value);
 if (field === 'imageWidth') setElImageWidth(value);
 if (field === 'imageHeight') setElImageHeight(value);
 if (field === 'imageObjectFit') setElImageObjectFit(value);
 if (field === 'strokeWidth') setElStrokeWidth(value);
 if (field === 'shapeSize') setElShapeSize(value);
 if (field === 'dividerStyle') setElDividerStyle(value);
 if (field === 'curveStyle') setElCurveStyle(value);
 if (field === 'imageStyle') setElImageStyle(value as TemplateImageStyleId);
 if (field === 'buttonStyle') setElButtonStyle(value);
 if (field === 'buttonLink') setElButtonLink(value);
 if (field === 'rsvpFields') setElRsvpFields(value);
 if (field === 'rsvpPlacement') setElRsvpPlacement(value);

 setCanvasElements(canvasElements.map(el => {
 if (el.id === selectedElementId) {
 // Une nouvelle image remplace l’illustration : on ne la recolore plus.
 if (field === 'imageUrl') return { ...el, imageUrl: value, illustrationId: undefined };
 return { ...el, [field]: value };
 }
 return el;
 }));
 };

 // Move element up in the list
 /** Met à jour plusieurs champs de l’élément sélectionné ; recolore l’illustration si besoin. */
 const updateSelectedElement = (patch: Partial<CanvasElement>) => {
 if (!selectedElementId) return;
 setCanvasElements((prev) =>
 prev.map((el) => {
 if (el.id !== selectedElementId) return el;
 const next = { ...el, ...patch };
 if (next.illustrationId && ('illustrationColor' in patch || 'illustrationColor2' in patch)) {
 const uri = illustrationDataUri(next.illustrationId, next.illustrationColor, next.illustrationColor2);
 if (uri) {
 next.imageUrl = uri;
 setElImageUrl(uri);
 }
 }
 return next;
 }),
 );
 };

 /** Superposition : premier plan, avancer, reculer, arrière-plan. */
 const handleLayerAction = (action: LayerAction, id = selectedElementId) => {
 if (!id) return;
 const next = reorderLayer(canvasElements, id, action);
 if (next === canvasElements) return;
 setCanvasElements(next);
 const labels: Record<LayerAction, string> = {
 front: 'Premier plan',
 forward: 'Avancer d’un plan',
 backward: 'Reculer d’un plan',
 back: 'Arrière-plan',
 };
 recordStudioAction(labels[action], next);
 };

 /** Pose une illustration de la bibliothèque au premier plan, au centre de la carte. */
 const addIllustration = (illustrationId: string) => {
 const illu = TEMPLATE_ILLUSTRATIONS.find((i) => i.id === illustrationId);
 const color = importedPalette?.accent || '#c5a059';
 const imageUrl = illustrationDataUri(illustrationId, color);
 if (!illu || !imageUrl) return;
 const wPct = illu.aspect > 1.5 ? 56 : 34;
 const newElement: CanvasElement = {
 id: `illu-${Date.now()}`,
 type: 'image',
 text: illu.label,
 color,
 fontSize: '15px',
 align: 'center',
 width: 'full',
 imageUrl,
 imageWidth: '100%',
 imageHeight: 'auto',
 imageObjectFit: 'contain',
 imageStyle: 'plain',
 illustrationId,
 illustrationColor: color,
 ...(layoutMode === 'free'
 ? {
 positionMode: 'absolute' as const,
 xPct: Math.round((100 - wPct) / 2),
 yPct: 30,
 wPct,
 zIndex: nextTopZ(canvasElements),
 }
 : { positionMode: 'flow' as const }),
 };
 const nextElements = [...canvasElements, newElement];
 setCanvasElements(nextElements);
 recordStudioAction(`Illustration : ${illu.label}`, nextElements);
 handleElementSelect(newElement.id, newElement);
 };

 const handleMoveElementUp = (index: number, e: React.MouseEvent) => {
 e.stopPropagation();
 if (index === 0) return; // Already at the top
 
 const updatedElements = [...canvasElements];
 const temp = updatedElements[index];
 updatedElements[index] = updatedElements[index - 1];
 updatedElements[index - 1] = temp;
 
 setCanvasElements(updatedElements);
 recordStudioAction('Déplacement vers le haut', updatedElements);
 };

 // Move element down in the list
 const handleMoveElementDown = (index: number, e: React.MouseEvent) => {
 e.stopPropagation();
 if (index === canvasElements.length - 1) return; // Already at the bottom
 
 const updatedElements = [...canvasElements];
 const temp = updatedElements[index];
 updatedElements[index] = updatedElements[index + 1];
 updatedElements[index + 1] = temp;
 
 setCanvasElements(updatedElements);
 recordStudioAction('Déplacement vers le bas', updatedElements);
 };

 const uploadToCloudinary = async (source: File | string): Promise<string> => {
 if (typeof source === 'string' && (isCloudinaryUrl(source) || source.startsWith('http'))) {
 return source;
 }
 setImageUploading(true);
 try {
 if (source instanceof File) {
 const result = await uploadImageFile(source);
 return result.url;
 }
 if (source.startsWith('data:image/')) {
 const result = await uploadDataUrlImage(source);
 return result.url;
 }
 throw new Error('Format d\'image non supporté.');
 } finally {
 setImageUploading(false);
 }
 };

 const handleMockupImport = async (
 file: File,
 openEditor = true,
 textMode: MockupImportTextMode = 'placeholders',
 ) => {
 setError('');
 if (!canUseMockupImport) return;
 setMockupImporting(true);
 setOcrProgress(null);
 const useOcr = textMode === 'ocr';
 try {
 const palette = await extractPaletteFromSource(file);
 const uploaded = await uploadImageFile(file);
 let mockup = buildMockupTemplate(uploaded.url, palette);

 if (useOcr) {
 if (!canUseMockupOcr) {
 setError(getFeatureLockMessage('mockupOcr', planLabel) + ' Passez à un forfait qui inclut l’OCR pour détecter le texte automatiquement.');
 return;
 }
 setOcrProgress(0);
 const ocr = await extractTextFromImageSource(file, (p) => setOcrProgress(Math.round(p * 100)));
 if (ocr.lines.length > 0) {
 mockup = {
 ...mockup,
 elements: mergeOcrIntoMockupElements(mockup.elements, ocr.lines) as typeof mockup.elements,
 };
 } else {
 mockup = applyMockupTextMode(mockup, 'placeholders');
 }
 setOcrProgress(null);
 } else {
 mockup = applyMockupTextMode(mockup, textMode);
 }

 applyMockupToEditor(mockup, {
 setTemplateName,
 setCanvasElements: (elements) => setCanvasElements(elements),
 setBgType,
 setBgColor,
 setBgImageUrl,
 setBgPattern: (v) => setBgPattern(v),
 setFrameType: (v) => setFrameType(v),
 setFontTheme,
 setFloralColor,
 setFloralType: (v) => setFloralType(v),
 setFloralDensity,
 setSelectedElementId,
 });
 setImportedPalette(palette);
 setImportedWithOcr(useOcr);
 setGeneratedByAi(false);
 setColorThemeId('');
 setEditingTemplateId(null);
 setEditingIsDraft(false);
 if (openEditor) setEditorOpen(true);
 setStudioRail('content');
 setSuccess(
 useOcr
 ? 'Maquette importée — texte de l\'image détecté et appliqué aux emplacements.'
 : textMode === 'image-only'
 ? 'Maquette importée — fond image et palette uniquement. Ajoutez vos éléments.'
 : textMode === 'structure-only'
 ? 'Maquette importée — structure sans blocs texte (Réponse à l’invitation, boutons…).'
 : 'Maquette importée — emplacements texte génériques ajoutés.',
 );
 } catch (err: any) {
 setError(err.message || 'Impossible d\'importer la maquette.');
 } finally {
 setMockupImporting(false);
 setOcrProgress(null);
 }
 };

 const handleMockupFileChange = async (e: React.ChangeEvent<HTMLInputElement>, openEditor = true) => {
 const file = e.target.files?.[0];
 e.target.value = '';
 if (!file) return;
 if (!canUseMockupImport) return;
 if (!file.type.startsWith('image/')) {
 setError('Veuillez sélectionner une image (JPEG, PNG, WebP).');
 return;
 }
 if (pendingMockupPreview) URL.revokeObjectURL(pendingMockupPreview);
 setPendingMockupFile(file);
 setPendingMockupPreview(URL.createObjectURL(file));
 setPendingMockupOpenEditor(openEditor);
 setMockupImportMode('placeholders');
 setMockupImportModalOpen(true);
 };

 const clearPendingMockup = () => {
   if (pendingMockupPreview) URL.revokeObjectURL(pendingMockupPreview);
   setPendingMockupPreview('');
   setPendingMockupFile(null);
 };

 const handleConfirmMockupImport = async () => {
 if (!pendingMockupFile) return;
 setMockupImportModalOpen(false);
 const file = pendingMockupFile;
 const openEditor = pendingMockupOpenEditor;
 const mode = mockupImportMode;
 clearPendingMockup();
 if (mode === 'ai') {
   // Import par l’IA : la photo devient la carte de départ de l’assistant « Transformer une carte ».
   setError('');
   if (!editorOpen) handleCreateTemplateClick('studio');
   await openAiComposeModal(undefined, { isAlteration: true });
   addAiComposeFiles([file]);
   return;
 }
 await handleMockupImport(file, openEditor, mode);
 };

 const renderMockupImportModal = () => {
 if (!mockupImportModalOpen || !pendingMockupFile) return null;

 const aiImportAvailable = canUseCustomTemplates && !isInviteBlocked;
 const modes: Array<{
 id: MockupImportTextMode | 'ai';
 title: string;
 description: string;
 icon: typeof Wand2;
 disabled?: boolean;
 badge?: string;
 }> = [
 ...(aiImportAvailable
   ? [{
       id: 'ai' as const,
       icon: Wand2,
       title: 'Recréer avec l’IA',
       description: `L’IA reprend le style de la photo et refait une carte propre, textes modifiables. Dès ${AI_INVITATION_COMPOSE_TOKEN_COST} jetons.`,
     }]
   : []),
 {
 id: 'placeholders',
 icon: Type,
 title: 'Image + textes à remplir',
 description: 'L’image devient le fond, avec un titre, une date et un lieu prêts à personnaliser.',
 badge: 'Conseillé',
 },
 {
 id: 'ocr',
 icon: Eye,
 title: 'Lire le texte de l’image',
 description: 'Reprend les textes visibles sur la photo et les rend modifiables.',
 disabled: !canUseMockupOcr,
 badge: canUseMockupOcr ? undefined : 'Premium 2 requis',
 },
 {
 id: 'structure-only',
 icon: CheckSquare,
 title: 'Image + boutons, sans texte',
 description: 'Garde le formulaire de réponse, les boutons et séparateurs, sans bloc texte.',
 },
 {
 id: 'image-only',
 icon: Image,
 title: 'Image seule',
 description: 'Reprend l’image et ses couleurs, rien d’autre par-dessus.',
 },
 ];

 return (
 <Modal
   open
   size="lg"
   title="Que faire de cette image ?"
   description="Choisissez comment la carte importée arrive dans l’éditeur."
   onClose={() => {
     setMockupImportModalOpen(false);
     clearPendingMockup();
   }}
   footer={
     <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end w-full">
       <Button
         type="button"
         variant="secondary"
         onClick={() => {
           setMockupImportModalOpen(false);
           clearPendingMockup();
         }}
       >
         Annuler
       </Button>
       <Button
         type="button"
         disabled={mockupImportMode === 'ocr' && !canUseMockupOcr}
         onClick={handleConfirmMockupImport}
         leftIcon={mockupImportMode === 'ai' ? <Wand2 className="w-4 h-4" /> : <Upload className="w-4 h-4" />}
       >
         {mockupImportMode === 'ai' ? 'Continuer avec l’IA' : 'Importer'}
       </Button>
 </div>
   }
 >
 <div className="grid gap-4 sm:grid-cols-[9rem_minmax(0,1fr)] items-start">
 <div className="flex sm:flex-col items-center gap-3 sm:gap-2">
   {pendingMockupPreview ? (
     // eslint-disable-next-line @next/next/no-img-element
     <img
       src={pendingMockupPreview}
       alt="Image importée"
       className="w-20 sm:w-full aspect-[2/3] rounded-[var(--radius-button)] object-cover border border-border bg-surface-muted"
     />
   ) : null}
   <p className="text-xs text-muted break-all sm:text-center">{pendingMockupFile.name}</p>
 </div>
 <div className="space-y-2" role="radiogroup" aria-label="Façon d’importer">
 {modes.map((mode) => {
 const ModeIcon = mode.icon;
 const active = mockupImportMode === mode.id;
 return (
 <label
 key={mode.id}
 className={cn(
 'flex items-start gap-3 p-3 rounded-[var(--radius-button)] border cursor-pointer transition focus-within:ring-2 focus-within:ring-primary/50',
 active ? 'border-primary bg-primary/10' : 'border-border hover:bg-surface-muted',
 mode.disabled && 'opacity-50 cursor-not-allowed',
 )}
 >
 <input
 type="radio"
 name="mockup-import-mode"
 value={mode.id}
 checked={active}
 disabled={mode.disabled}
 onChange={() => setMockupImportMode(mode.id)}
 className="sr-only"
 />
 <span className={cn(
   'w-8 h-8 shrink-0 rounded-lg flex items-center justify-center',
   active ? 'bg-primary-solid text-primary-foreground' : 'bg-surface-muted text-muted',
 )}>
   <ModeIcon className="w-4 h-4" aria-hidden />
 </span>
 <span className="min-w-0">
 <span className="flex items-center gap-2 flex-wrap">
 <span className="text-sm font-bold text-foreground">{mode.title}</span>
 {mode.badge && (
 <span className={cn(
   'text-xs font-semibold px-2 py-0.5 rounded-full',
   mode.badge === 'Conseillé' ? 'bg-primary/10 text-primary' : 'bg-surface-muted text-muted',
 )}>
 {mode.badge}
 </span>
 )}
 </span>
 <span className="block text-xs text-muted mt-0.5 leading-relaxed">{mode.description}</span>
 </span>
 </label>
 );
 })}
 </div>
 </div>
 </Modal>
 );
 };

  const resetAiComposeModal = () => {
    aiComposePreviewUrls.forEach((url) => URL.revokeObjectURL(url));
    if (aiComposeIncomingPreview) URL.revokeObjectURL(aiComposeIncomingPreview);
    setAiComposeFiles([]);
    setAiComposeFileRoles([]);
    setAiComposePreviewUrls([]);
    setAiComposePrompt('');
    setAiComposeStructured(emptyInvitationStructuredBrief());
    setAiComposeModelPhoto(null);
    setAiComposeStage(null);
    setAiComposeBusy(false);
    setAiComposeIsAlteration(false);
    setAiComposeCoupleFaceSwap(false);
    setAiComposeIncomingFile(null);
    setAiComposeIncomingPreview('');
    setAiComposeTitle('');
    setAiComposeHonorees('');
    setAiComposeDate('');
    setAiComposeHistoryId(null);
    setAiComposeStudioTab('create');
  };

  const openAiComposeModal = async (
    presetPrompt?: string,
    options?: { isAlteration?: boolean; coupleFaceSwap?: boolean; modelPhoto?: InvitationModelPhoto | null },
  ) => {
    if (isInviteBlocked) {
      setError("Le studio d'invitations IA est une fonctionnalité à venir et n'est pas disponible actuellement.");
      return;
    }
    setError('');
    const coupleFaceSwap = Boolean(options?.coupleFaceSwap);
    const isAlteration = Boolean(
      coupleFaceSwap ||
      options?.isAlteration ||
      presetPrompt?.toLowerCase().includes('retouche') ||
      presetPrompt?.toLowerCase().includes('altér'),
    );
    setAiComposeCoupleFaceSwap(coupleFaceSwap);
    setAiComposeIsAlteration(isAlteration || Boolean(options?.modelPhoto));
    if (options?.modelPhoto) {
      setAiComposeModelPhoto(options.modelPhoto);
    }
    if (presetPrompt) {
      setAiComposePrompt(presetPrompt);
    } else if (coupleFaceSwap) {
      setAiComposePrompt(COUPLE_FACE_SWAP_DEFAULT_PROMPT);
    }
    setAiComposeTitle(
      templateName.trim() && !/^Nouveau Modèle|^Nouvelle invitation|^Invitation IA$/i.test(templateName)
        ? templateName
        : '',
    );
    setAiComposeHonorees(invitationHonorees === 'Hassan & Ayesha' ? '' : invitationHonorees);
    setAiComposeDate(invitationDate === '2026-06-15' ? '' : invitationDate);
    setAiComposeModalOpen(true);
    void fetchAiTemplateComposeHistoryStudio().then(setAiComposeHistory);
    try {
      const next = await syncDeviceAiTokensWithBackend(api);
      setAiAllowance(next);
    } catch {
      setAiAllowance(getAiSimulationAllowance());
    }
  };

 const applyAiComposeHistoryItem = (
   item: AiTemplateComposeHistoryItem,
   preferredVariantUrl?: string,
 ) => {
   if (aiComposeBusy) return;

   const variants = extractItemVariants(item);
   const chosenBg =
     preferredVariantUrl || (item.content?.global as Record<string, unknown> | undefined)?.bgImageUrl as string || variants[0] || '';

   const contentToApply = {
     ...item.content,
     global: {
       ...(item.content?.global || {}),
       variants,
       aiVariants: variants,
       bgImageUrl: chosenBg,
       bgType: chosenBg ? 'image' : ((item.content?.global as Record<string, unknown> | undefined)?.bgType as string) || 'color',
     },
   };

   applyAiComposeToEditor(
     contentToApply,
     {
       setCanvasElements,
       setBgType,
       setBgColor,
       setBgImageUrl,
       setBgPattern,
       setFrameType,
       setFontTheme,
       setFloralColor,
       setFloralType,
       setFloralDensity,
       setImportedPalette,
       setColorThemeId,
       setLayoutMode,
       setCanvasSizePreset,
       setCanvasWidth,
       setCanvasHeight,
       setSelectedElementId,
       setAiVariants,
       setAiSafetyFallback: setAiSafetyFallbackNotice,
     },
     { preferredVariantUrl: chosenBg },
   );

   setGeneratedByAi(true);
   setImportedWithOcr(false);
   setAiComposeHistoryId(item.id);
   if (item.prompt) setAiComposePrompt(item.prompt);
   setAiComposeModalOpen(false);
   resetAiComposeModal();
   const propMsg = preferredVariantUrl && variants.length > 1
     ? ` (Proposition ${variants.indexOf(preferredVariantUrl) === 1 ? 'B' : 'A'})`
     : '';
   setSuccess(`Génération précédente rouverte dans l’éditeur${propMsg}.`);
 };

 /** Depuis la liste : ouvre le studio puis l’assistant IA. */
 const startAiComposeFromList = async () => {
 setError('');
 if (!editorOpen) {
 handleCreateTemplateClick('studio');
 }
 await openAiComposeModal();
 };

 const startAiComposeFromModel = async (item: { id: string; name: string; content?: unknown }) => {
   const photo = invitationModelPhotoFromContent(item.id, item.name, item.content);
   if (!photo) {
     setError('Ce modèle n’a pas encore de photo de carte à envoyer au studio.');
     return;
   }
   setError('');
   if (!editorOpen) {
     handleCreateTemplateClick('studio');
   }
   await openAiComposeModal(`Reprendre le style de « ${photo.name} », or, ivoire et composition fidèle.`, {
     isAlteration: true,
     modelPhoto: photo,
   });
 };

 const handleStudioStructuredChange = (next: InvitationStructuredBrief) => {
   setAiComposeStructured(next);
   if (next.title !== undefined) setAiComposeTitle(next.title);
   if (next.honorees !== undefined) setAiComposeHonorees(next.honorees);
   if (next.date !== undefined) setAiComposeDate(next.date);
 };

 const addAiComposeFiles = (list: File[]) => {
 if (!list.length) return;
 const maxPhotos = aiComposeCoupleFaceSwap ? 2 : 4;
 const images = list.filter((f) => f.type.startsWith('image/')).slice(0, maxPhotos);
 if (!images.length) {
 setError('Sélectionnez des images (JPEG, PNG, WebP).');
 return;
 }
 aiComposePreviewUrls.forEach((url) => URL.revokeObjectURL(url));
 const merged = [...aiComposeFiles, ...images].slice(0, maxPhotos);
 setAiComposeFiles(merged);
 setAiComposeFileRoles((prev) => {
   const next = [...prev];
   while (next.length < merged.length) {
     const idx = next.length;
     next.push(idx === 0 ? 'groom' : idx === 1 ? 'bride' : 'auto');
   }
   return next.slice(0, merged.length);
 });
 setAiComposePreviewUrls(merged.map((f) => URL.createObjectURL(f)));
 };

 const setAiComposeIncomingFromFile = (file: File | null) => {
 if (aiComposeIncomingPreview) URL.revokeObjectURL(aiComposeIncomingPreview);
 if (!file || !file.type.startsWith('image/')) {
 setAiComposeIncomingFile(null);
 setAiComposeIncomingPreview('');
 return;
 }
 setAiComposeIncomingFile(file);
 setAiComposeIncomingPreview(URL.createObjectURL(file));
 setAiComposeModelPhoto(null);
 setAiComposeIsAlteration(true);
 };

 const toggleAiComposeFileRole = (index: number) => {
   setAiComposeFileRoles((prev) => {
     const next = [...prev];
     const current = next[index] || (index === 0 ? 'groom' : 'bride');
     next[index] = current === 'groom' ? 'bride' : 'groom';
     return next;
   });
 };

 const removeAiComposeFile = (index: number) => {
 setAiComposeFiles((prev) => prev.filter((_, i) => i !== index));
 setAiComposeFileRoles((prev) => prev.filter((_, i) => i !== index));
 setAiComposePreviewUrls((prev) => {
 URL.revokeObjectURL(prev[index]);
 return prev.filter((_, i) => i !== index);
 });
 };

 const commitIdentityToEditor = (raw: { title?: string; honorees?: string; date?: string }) => {
   const identity = invitationIdentityForCard(raw);
   if (!hasInvitationIdentity(raw)) return;
   if (identity.title) setTemplateName(identity.title);
   setInvitationHonorees(String(raw.honorees || '').trim());
   setInvitationDate(String(raw.date || '').trim());
   setCanvasElements((prev) => {
     const applied = applyInvitationIdentityToContent({ elements: prev, global: {} }, identity);
     return Array.isArray(applied.elements) ? applied.elements as CanvasElement[] : prev;
   });
 };

 const handleAiComposeGenerate = async () => {
 if (aiComposeBusy) return;
 const currentCanvasBg =
   bgImageUrl && /^https?:\/\//i.test(bgImageUrl.trim()) ? bgImageUrl.trim() : '';
 const cardIdentity = {
   title: aiComposeTitle,
   honorees: aiComposeHonorees,
   date: aiComposeDate,
   description: aiComposeStructured.description,
 };
 const hasTexts = hasInvitationIdentity(cardIdentity);

 if (aiComposeCoupleFaceSwap) {
   if (aiComposeFiles.length < 1) {
     setError('Ajoutez au moins une photo du couple.');
     return;
   }
   if (!aiComposeIncomingFile && !currentCanvasBg && !aiComposeModelPhoto) {
     setError('Ajoutez l’image d’invitation dont les visages doivent être remplacés.');
     return;
   }
 } else if (!hasTexts && aiComposePrompt.trim().length < 8) {
   setError('Décrivez la fête en quelques mots (au moins 8 caractères), ou renseignez les informations de la carte.');
   return;
 }
 if (!canAffordAiAction(aiAllowance, resolveInvitationComposeTokenCostClient(aiComposeModelPhoto))) {
 setError(
 `La génération d’invitation consomme ${resolveInvitationComposeTokenCostClient(aiComposeModelPhoto)} jetons. Solde actuel : ${aiAllowance.totalRemaining}.`,
 );
 setAiTokenModalOpen(true);
 return;
 }

 setError('');
 unlockAudioNotifications();
 showInvitationLoader();
 setAiComposeBusy(true);
 setAiComposeStage(aiComposeFiles.length ? 'Envoi des images…' : 'Lecture du brief…');
 try {
 const uploadedUrls: string[] = [];
 for (let i = 0; i < aiComposeFiles.length; i += 1) {
 setAiComposeStage(`Upload image ${i + 1}/${aiComposeFiles.length}…`);
 const uploaded = await uploadImageFile(aiComposeFiles[i]);
 uploadedUrls.push(uploaded.url);
 }
 setAiComposeStage(
 aiComposeFiles.length
 ? 'Analyse des visages et du brief…'
 : aiComposeEmbedText
 ? 'Composition de la carte et de la typographie…'
 : 'Composition de la carte à partir du brief…',
 );
    const currentBgUrl =
      bgImageUrl && /^https?:\/\//i.test(bgImageUrl.trim()) ? bgImageUrl.trim() : undefined;
    const modelUrl = aiComposeModelPhoto?.imageUrl;
    let incomingUrl = currentBgUrl || modelUrl;
    if (aiComposeCoupleFaceSwap && aiComposeIncomingFile) {
      setAiComposeStage('Upload de l’image d’invitation…');
      incomingUrl = (await uploadImageFile(aiComposeIncomingFile)).url;
    } else if (aiComposeCoupleFaceSwap && modelUrl) {
      incomingUrl = modelUrl;
    }

    // Le mode choisi dans l’assistant fait foi : « Nouvelle carte » ne doit pas basculer
    // en retouche simplement parce qu’un fond ou une photo d’inspiration est présent.
    const isAlteration = aiComposeCoupleFaceSwap || aiComposeIsAlteration || Boolean(aiComposeModelPhoto);

    const existingTextSummaries = canvasElements
      .filter((el) => typeof el.text === 'string' && el.text.trim().length > 0)
      .map((el) => `${el.type}: "${String(el.text).trim()}"`)
      .join(', ');

    let promptToSend = aiComposePrompt.trim();
    if (!promptToSend || promptToSend === COUPLE_FACE_SWAP_DEFAULT_PROMPT) {
      if (aiComposeCoupleFaceSwap && hasTexts) {
        const textParts = [
          cardIdentity.honorees ? `mariés/célébrés : ${cardIdentity.honorees}` : '',
          cardIdentity.date ? `date : ${cardIdentity.date}` : '',
          cardIdentity.title ? `titre : ${cardIdentity.title}` : '',
          cardIdentity.description ? `lieu : ${cardIdentity.description}` : '',
        ].filter(Boolean).join(', ');
        promptToSend = `Détecter d’abord tous les visages sur le carton, puis remplacer les visages du couple (respecter les genres : marié sur costume, mariée sur robe) et modifier les textes (${textParts}). Conserver la disposition, le style, les ornements et les expressions des visages du carton. Les photos sources prennent ces expressions, pas les leurs.`;
      } else if (aiComposeCoupleFaceSwap) {
        promptToSend = COUPLE_FACE_SWAP_DEFAULT_PROMPT;
      } else if (isAlteration && hasTexts) {
        const textParts = [
          cardIdentity.honorees ? `mariés/célébrés : ${cardIdentity.honorees}` : '',
          cardIdentity.date ? `date : ${cardIdentity.date}` : '',
          cardIdentity.title ? `titre : ${cardIdentity.title}` : '',
          cardIdentity.description ? `lieu : ${cardIdentity.description}` : '',
        ].filter(Boolean).join(', ');
        promptToSend = `Modifier le modèle en appliquant les nouveaux textes (${textParts}). Conserver le style graphique et les ornements.`;
      }
    } else if (!aiComposeCoupleFaceSwap && isAlteration && existingTextSummaries) {
      promptToSend = [
        `Consigne de retouche ciblée : ${aiComposePrompt.trim()}`,
        `Éléments clés actuels du carton à préserver impérativement : ${existingTextSummaries}`,
        `Directive : Conserver la disposition, les textes existants et le style général du carton, en appliquant avec précision la retouche demandée.`,
      ].join('. ');
    }

    let genderDirective: string | undefined;
    if (aiComposeCoupleFaceSwap && aiComposeFileRoles.length >= 2) {
      const parts: string[] = [];
      aiComposeFileRoles.forEach((role, idx) => {
        const imgRef = `Image ${idx + 2}`;
        if (role === 'groom') {
          parts.push(`${imgRef} is the GROOM/MAN (must replace male body/suit).`);
        } else if (role === 'bride') {
          parts.push(`${imgRef} is the BRIDE/WOMAN (must replace female body/gown).`);
        }
      });
      if (parts.length > 0) {
        genderDirective = `EXPLICIT COUPLE ROLES: ${parts.join(' ')} STRICT ZERO GENDER INVERSION.`;
      }
    }

    const composeImageUrls = modelUrl && !aiComposeCoupleFaceSwap && !uploadedUrls.includes(modelUrl)
      ? [modelUrl, ...uploadedUrls]
      : uploadedUrls;
    const resultPromise = composeTemplateWithAi({
      prompt: promptToSend,
      imageUrls: composeImageUrls,
      baseImageUrl: aiComposeCoupleFaceSwap
        ? incomingUrl
        : modelUrl || (isAlteration && uploadedUrls.length === 0 ? currentBgUrl : undefined),
      existingElements: isAlteration ? canvasElements : undefined,
      isAlteration,
      generateBackground: true,
      embedText: aiComposeEmbedText,
      contextSource: aiComposeContextSource,
      artStyle: aiComposeArtStyle,
      variantsCount: 1,
      speedMode: aiComposeSpeedMode,
      coupleFaceSwap: aiComposeCoupleFaceSwap,
      genderMappingDirective: genderDirective,
      structuredBrief: aiComposeStructured,
      sourceTemplateId: aiComposeModelPhoto?.id,
    });
    // Affiche l’étape « création d’image » pendant l’appel API (analyse + génération côté serveur)
    const stageTimer = window.setTimeout(() => {
      setAiComposeStage('Création de la nouvelle image…');
    }, 2500);
    let result;
    try {
      result = await resultPromise;
    } finally {
      window.clearTimeout(stageTimer);
    }
    if (hasTexts) {
      pendingCoupleIdentityRef.current = cardIdentity;
    }
    if (isStudioJobAccepted(result)) {
      trackJob(result.jobId, 'invitation', promptToSend);
      setAiComposeModalOpen(false);
      resetAiComposeModal();
      setSuccess('Génération lancée en arrière-plan. Vous pouvez quitter cette page, la carte arrivera toute seule.');
      return;
    }
    setAiComposeStage('Application du modèle…');
    const isTextChangeRequested =
      hasTexts || /texte|nom|prénom|date|lieu|heure|écrit|adresse|titre|rsvp/i.test(aiComposePrompt);
    const preserveElements =
      isAlteration && !isTextChangeRequested && canvasElements.length > 0 && !aiComposeEmbedText;

    const contentToApply = hasTexts
      ? applyInvitationIdentityToContent(result.content, invitationIdentityForCard(cardIdentity))
      : result.content;

    applyAiComposeToEditor(
      contentToApply,
      {
        setCanvasElements,
        setBgType,
        setBgColor,
        setBgImageUrl,
        setBgPattern,
        setFrameType,
        setFontTheme,
        setFloralColor,
        setFloralType,
        setFloralDensity,
        setImportedPalette,
        setColorThemeId,
        setLayoutMode,
        setCanvasSizePreset,
        setCanvasWidth,
        setCanvasHeight,
        setSelectedElementId,
        setAiVariants,
        setAiSafetyFallback: setAiSafetyFallbackNotice,
      },
      {
        preserveElements,
      },
    );
    setGeneratedByAi(true);
    setImportedWithOcr(false);
    if (result.stage?.variants && result.stage.variants.length > 0) {
      setAiVariants(result.stage.variants);
    }
    if (result.stage?.safetyFallbackTriggered !== undefined) {
      setAiSafetyFallbackNotice(Boolean(result.stage.safetyFallbackTriggered));
    }
    if (result.allowance) {
      setAiAllowance(getAiSimulationAllowance());
    }
    setAiComposeHistoryId(typeof result.historyId === 'string' ? result.historyId : null);
    void fetchAiTemplateComposeHistoryStudio().then(setAiComposeHistory);
    if (hasInvitationIdentity({ title: aiComposeTitle, honorees: aiComposeHonorees, date: aiComposeDate })) {
      commitIdentityToEditor({
        title: aiComposeTitle,
        honorees: aiComposeHonorees,
        date: aiComposeDate,
      });
      pendingCoupleIdentityRef.current = null;
    }
    setAiComposeModalOpen(false);
    resetAiComposeModal();
    playAiGenerationCompleteSound();
    setSuccess(
      aiComposeCoupleFaceSwap
        ? 'Visages du couple appliqués sur l’image. Pose, décor et mise en page ont été conservés.'
        : isAlteration
        ? 'Retouche appliquée avec succès ! Les éléments du carton et textes existants ont été conservés.'
        : result.stage?.backgroundReady
        ? result.stage?.imageMode === 'edit'
          ? 'Nouvelle image créée à partir de vos références + brief. Structure éditable appliquée.'
          : 'Nouvelle image générée selon l’analyse et votre brief. Structure éditable appliquée.'
        : 'Structure générée — la création d’image n’a pas abouti. Réessayez ou ajustez le brief.',
    );
 } catch (err: any) {
 if (err?.status === 402) {
 setAiTokenModalOpen(true);
 setError(err.message || 'Plus de jetons IA. Rechargez pour continuer.');
 } else {
 setError(err?.message || 'Impossible de générer le modèle avec l’IA.');
 }
 } finally {
 setAiComposeBusy(false);
 setAiComposeStage(null);
 }
 };

 const renderAiComposeModal = () => {
 if (!aiComposeModalOpen) return null;
 const hasIncomingCard = Boolean(
   aiComposeIncomingFile ||
   aiComposeModelPhoto ||
   (bgImageUrl && /^https?:\/\//i.test(bgImageUrl)),
 );
 const composeTokenCost = resolveInvitationComposeTokenCostClient(aiComposeModelPhoto);
 const aiComposeCardIdentity = {
   title: aiComposeTitle,
   honorees: aiComposeHonorees,
   date: aiComposeDate,
   description: aiComposeStructured.description,
 };
 const aiComposeHasTexts = hasInvitationIdentity(aiComposeCardIdentity);
 const aiComposeMode: InvitationComposeMode = aiComposeCoupleFaceSwap
   ? 'faces'
   : aiComposeIsAlteration || aiComposeModelPhoto
     ? 'modify'
     : 'create';

 const composeBlockedReason = invitationComposeBlockedReason({
   mode: aiComposeMode,
   hasIncomingCard,
   filesCount: aiComposeFiles.length,
   hasTexts: aiComposeHasTexts,
   prompt: aiComposePrompt,
 });
 const selectAiComposeMode = (mode: InvitationComposeMode) => {
   if (aiComposeBusy || mode === aiComposeMode) return;
   const isDefaultOrRetouchPrompt =
     aiComposePrompt.trim() === COUPLE_FACE_SWAP_DEFAULT_PROMPT ||
     /remplac|substitu|chang|swap|retouch|ajust|refin|altér|réajust|modifier/i.test(aiComposePrompt);
   if (mode === 'create') {
     setAiComposeCoupleFaceSwap(false);
     setAiComposeIsAlteration(false);
     setAiComposeModelPhoto(null);
     setAiComposeIncomingFromFile(null);
     if (isDefaultOrRetouchPrompt) setAiComposePrompt('');
     return;
   }
   if (mode === 'modify') {
     setAiComposeCoupleFaceSwap(false);
     setAiComposeIsAlteration(true);
     if (aiComposePrompt.trim() === COUPLE_FACE_SWAP_DEFAULT_PROMPT) setAiComposePrompt('');
     return;
   }
   setAiComposeCoupleFaceSwap(true);
   setAiComposeIsAlteration(true);
   setAiComposeTitle(
     templateName.trim() && !/^Nouveau Modèle|^Nouvelle invitation|^Invitation IA$/i.test(templateName)
       ? templateName
       : '',
   );
   setAiComposeHonorees(invitationHonorees === 'Hassan & Ayesha' ? '' : invitationHonorees);
   setAiComposeDate(invitationDate === '2026-06-15' ? '' : invitationDate);
   if (aiComposePrompt.trim().length < 8) {
     setAiComposePrompt(COUPLE_FACE_SWAP_DEFAULT_PROMPT);
   }
   if (aiComposeFiles.length > 2) {
     aiComposePreviewUrls.slice(2).forEach((url) => URL.revokeObjectURL(url));
     setAiComposeFiles((prev) => prev.slice(0, 2));
     setAiComposePreviewUrls((prev) => prev.slice(0, 2));
   }
 };
 if (typeof document === 'undefined') return null;
 return createPortal(
 <div
   className="fixed inset-0 z-[11040] flex items-end sm:items-center justify-center bg-foreground/40 p-0 sm:p-4 lg:p-6"
   onClick={() => {
     if (aiComposeBusy) return;
     setAiComposeModalOpen(false);
     resetAiComposeModal();
   }}
 >
 <div
 id="ai-compose-dialog"
 role="dialog"
 aria-modal="true"
 aria-labelledby="ai-compose-title"
 tabIndex={-1}
 onClick={(event) => event.stopPropagation()}
 className="flex w-full max-w-[100vw] sm:max-w-[min(98vw,92rem)] h-[96dvh] sm:h-[min(94dvh,62rem)] flex-col bg-surface rounded-t-2xl sm:rounded-2xl shadow-2xl border border-border overflow-hidden outline-none"
 >
 <div className="shrink-0 px-5 sm:px-8 lg:px-10 pt-5 sm:pt-7 pb-4 border-b border-border-subtle flex items-start justify-between gap-3">
 <div className="min-w-0">
            <h2 id="ai-compose-title" className="text-xl sm:text-2xl font-bold text-foreground flex items-center gap-2.5">
              <Wand2 className="w-6 h-6 text-primary" aria-hidden />
              Créer avec l’IA
            </h2>
            <p className="text-sm sm:text-base text-muted mt-1.5 leading-relaxed max-w-4xl">
              {invitationComposeIntro(aiComposeMode)}
              {' '}
              <span className="whitespace-nowrap font-semibold text-foreground">{composeTokenCost} jetons.</span>
            </p>
 </div>
 <button
 type="button"
 disabled={aiComposeBusy}
 onClick={() => {
 setAiComposeModalOpen(false);
 resetAiComposeModal();
 }}
 className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[var(--radius-button)] text-muted hover:bg-surface-muted disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
 aria-label="Fermer"
 >
 <XCircle className="w-5 h-5" aria-hidden />
 </button>
 </div>

 <div className="shrink-0 px-5 sm:px-8 lg:px-10 pt-4 space-y-3">
 <div className="flex items-center justify-between gap-2 text-xs">
 <span className="inline-flex items-center gap-1.5 font-bold text-muted">
 <Coins className="w-3.5 h-3.5" />
 {aiAllowance.unlimited ? 'Jetons illimités' : `${aiTokenBalanceLabel(aiAllowance)} jeton${aiAllowance.totalRemaining === 1 ? '' : 's'} restant${aiAllowance.totalRemaining === 1 ? '' : 's'}`}
 </span>
 {!canAffordAiAction(aiAllowance, composeTokenCost) && (
 <button
 type="button"
 onClick={() => setAiTokenModalOpen(true)}
 className="min-h-11 px-2 text-primary font-bold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 rounded-[var(--radius-button)]"
 >
 <span className="sm:hidden">Recharger</span>
 <span className="hidden sm:inline">Recharger ({composeTokenCost} jetons / invitation)</span>
 </button>
 )}
 </div>
 <StudioAiTabs
 idPrefix="ai-compose"
 value={aiComposeStudioTab}
 onChange={setAiComposeStudioTab}
 historyCount={aiComposeHistory.length}
 disabled={aiComposeBusy}
 />
 </div>

 <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 sm:px-8 lg:px-10 py-6">
 {aiComposeStudioTab === 'create' ? (
<InvitationAiComposeForm
  hideRepeatedHints
  busyHint="Génération en cours. Vous pouvez fermer : la carte s’ouvrira dans l’éditeur."
  idPrefix="ai-compose"
  mode={aiComposeMode}
  onModeChange={selectAiComposeMode}
  busy={aiComposeBusy}
  stage={aiComposeStage}
  error={error}
  onDismissError={() => setError('')}
  onRetry={handleAiComposeGenerate}
  onRecharge={() => setAiTokenModalOpen(true)}
  currentCardUrl={bgImageUrl && /^https?:\/\//i.test(bgImageUrl) ? bgImageUrl : undefined}
  incomingFile={aiComposeIncomingFile}
  incomingPreview={aiComposeIncomingPreview}
  onIncomingFile={setAiComposeIncomingFromFile}
  modelPhoto={aiComposeModelPhoto}
  models={studioModelPhotos}
  onModelPhotoChange={(photo) => {
    if (photo && aiComposeCoupleFaceSwap) setAiComposeIncomingFromFile(null);
    setAiComposeModelPhoto(photo);
  }}
  files={aiComposeFiles}
  previewUrls={aiComposePreviewUrls}
  fileRoles={aiComposeFileRoles}
  onAddFiles={addAiComposeFiles}
  onRemoveFile={removeAiComposeFile}
  onToggleFileRole={toggleAiComposeFileRole}
  structured={aiComposeStructured}
  onStructuredChange={handleStudioStructuredChange}
  hasTexts={aiComposeHasTexts}
  prompt={aiComposePrompt}
  onPromptChange={setAiComposePrompt}
  embedText={aiComposeEmbedText}
  onEmbedTextChange={setAiComposeEmbedText}
  onShowExamples={() => setAiComposeStudioTab('prompts')}
  artStyle={aiComposeArtStyle}
  onArtStyleChange={(style) => {
    setAiComposeArtStyle(style);
    persistInvitationArtStyle(style);
  }}
  contextSource={aiComposeContextSource}
  onContextSourceChange={(source) => {
    setAiComposeContextSource(source);
    persistInvitationContextSource(source);
  }}
  canUseOrg={Boolean(tenant?.id) || isSuperAdmin}
  speedMode={aiComposeSpeedMode}
  onSpeedModeChange={setAiComposeSpeedMode}
/>
 ) : null}

 {aiComposeStudioTab === 'history' ? (
 <AiTemplateComposeHistoryList
 items={aiComposeHistory}
 activeId={aiComposeHistoryId}
 onOpen={applyAiComposeHistoryItem}
 listClassName="max-h-[min(40rem,68vh)]"
 showEmpty
 emptyAction={(
 <button
 type="button"
 onClick={() => setAiComposeStudioTab('create')}
 className="min-h-11 px-3 text-xs font-semibold text-primary hover:underline"
 >
 Nouvelle création
 </button>
 )}
 />
 ) : null}

 {aiComposeStudioTab === 'prompts' ? (
 <PromptModelSelector
 onSelectPrompt={(selected) => {
 setAiComposePrompt(selected);
 setAiComposeStudioTab('create');
 }}
 selectedPrompt={aiComposePrompt}
 disabled={aiComposeBusy}
 layout="panel"
 defaultCategory="coutumier"
 />
 ) : null}
 </div>

 <div className="px-5 sm:px-8 lg:px-10 py-4 sm:py-5 border-t border-border-subtle flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between bg-surface-muted/40">
 {error && aiComposeStudioTab === 'create' ? (
   <div className="text-xs text-rose-700 dark:text-rose-300 font-semibold flex items-center gap-1.5 sm:max-w-md">
     <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
     <span className="truncate">{error}</span>
   </div>
 ) : composeBlockedReason && aiComposeStudioTab === 'create' ? (
   <p className="text-sm text-muted sm:max-w-sm" role="status">{composeBlockedReason}</p>
 ) : (
   <p className="text-sm text-muted hidden sm:block">La carte s’ouvre dans l’éditeur dès que la génération est prête.</p>
 )}
 <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
 <button
 type="button"
 disabled={aiComposeBusy}
 onClick={() => {
 setAiComposeModalOpen(false);
 resetAiComposeModal();
 }}
 className="min-h-12 px-5 py-3 text-sm font-bold text-muted hover:bg-surface-muted rounded-[var(--radius-button)] transition disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
 >
 Annuler
 </button>
 <button
 type="button"
 disabled={aiComposeBusy || Boolean(composeBlockedReason)}
 onClick={handleAiComposeGenerate}
 className="min-h-12 px-6 py-3 bg-primary-solid hover:bg-primary-solid-hover disabled:opacity-50 text-primary-foreground text-sm font-bold rounded-[var(--radius-button)] transition inline-flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
 >
            {aiComposeBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
            {aiComposeBusy
              ? 'Génération…'
              : invitationComposeActionLabel(aiComposeMode, composeTokenCost)}
 </button>
 </div>
 </div>
 </div>
 </div>
 ,
 document.body,
 );
 };

 // Handle image file upload → Cloudinary
 const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
 const file = e.target.files?.[0];
 e.target.value = '';
 if (!file) return;
 try {
 const url = await uploadToCloudinary(file);
 handlePropertyChange('imageUrl', url);
 } catch (err: any) {
 setError(err.message || 'Échec de l\'upload image.');
 }
 };

 const [cropTarget, setCropTarget] = useState<'element' | 'background'>('element');

 const handleOpenCropper = (target: 'element' | 'background') => {
 const src = target === 'element' ? elImageUrl : bgImageUrl;
 if (!src) return;
 setCropTarget(target);
 setCropImageSrc(src);
 setCropZoom(1);
 setCropPanX(0);
 setCropPanY(0);
 setCropAspectRatio(target === 'background' ? '2:3' : '1:1');
 setCropperOpen(true);
 };

 const handleApplyCrop = () => {
 if (!cropImageSrc) return;

 const img = new window.Image();
 img.crossOrigin = 'anonymous';
 
 img.onload = async () => {
 try {
 const containerWidth = 400;
 const containerHeight = 300;
 const imageRatio = img.naturalWidth / img.naturalHeight;
 const containerRatio = containerWidth / containerHeight;
 
 let displayedWidth = 0;
 let displayedHeight = 0;
 
 if (imageRatio > containerRatio) {
 displayedWidth = containerWidth;
 displayedHeight = containerWidth / imageRatio;
 } else {
 displayedHeight = containerHeight;
 displayedWidth = containerHeight * imageRatio;
 }

 let cropWidth = 200;
 let cropHeight = 200;
 
 if (cropAspectRatio === '1:1') {
 cropWidth = 200;
 cropHeight = 200;
 } else if (cropAspectRatio === '16:9') {
 cropWidth = 280;
 cropHeight = 157.5;
 } else if (cropAspectRatio === '4:3') {
 cropWidth = 240;
 cropHeight = 180;
 } else if (cropAspectRatio === '2:3') {
 cropWidth = 160;
 cropHeight = 240;
 } else {
 cropWidth = 240;
 cropHeight = 180;
 }

 const scale = img.naturalWidth / displayedWidth;
 
 const imgLeft = (containerWidth - displayedWidth * cropZoom) / 2 + cropPanX;
 const imgTop = (containerHeight - displayedHeight * cropZoom) / 2 + cropPanY;
 
 const cropLeft = (containerWidth - cropWidth) / 2;
 const cropTop = (containerHeight - cropHeight) / 2;
 
 const relativeLeft = cropLeft - imgLeft;
 const relativeTop = cropTop - imgTop;
 
 const sourceX = (relativeLeft / cropZoom) * scale;
 const sourceY = (relativeTop / cropZoom) * scale;
 const sourceWidth = (cropWidth / cropZoom) * scale;
 const sourceHeight = (cropHeight / cropZoom) * scale;

 const canvas = document.createElement('canvas');
 canvas.width = sourceWidth;
 canvas.height = sourceHeight;
 const ctx = canvas.getContext('2d');
 
 if (ctx) {
 ctx.drawImage(
 img,
 sourceX,
 sourceY,
 sourceWidth,
 sourceHeight,
 0,
 0,
 sourceWidth,
 sourceHeight
 );
 
 const croppedBase64 = canvas.toDataURL('image/jpeg', 0.92);
 const cloudUrl = await uploadToCloudinary(croppedBase64);
 if (cropTarget === 'element') {
 handlePropertyChange('imageUrl', cloudUrl);
 } else {
 setBgImageUrl(cloudUrl);
 }
 setCropperOpen(false);
 }
 } catch (err: any) {
 console.error('Erreur lors du rognage de l\'image:', err);
 setError(err.message || 'Impossible de rogner l\'image. Veuillez réessayer.');
 }
 };

 img.onerror = (err) => {
 console.error('Erreur de chargement de l\'image pour le rognage:', err);
 setError('Impossible de charger l\'image pour le rognage.');
 };

 img.src = cropImageSrc;
 };

 // Drag handlers for the cropper
 const handleCropMouseDown = (e: React.MouseEvent) => {
 e.preventDefault();
 setIsDraggingCrop(true);
 setDragStartCrop({ x: e.clientX - cropPanX, y: e.clientY - cropPanY });
 };

 const handleCropMouseMove = (e: React.MouseEvent) => {
 if (!isDraggingCrop) return;
 setCropPanX(e.clientX - dragStartCrop.x);
 setCropPanY(e.clientY - dragStartCrop.y);
 };

 const handleCropMouseUp = () => {
 setIsDraggingCrop(false);
 };

 // Touch handlers for mobile devices
 const handleCropTouchStart = (e: React.TouchEvent) => {
 if (e.touches.length !== 1) return;
 setIsDraggingCrop(true);
 setDragStartCrop({ 
 x: e.touches[0].clientX - cropPanX, 
 y: e.touches[0].clientY - cropPanY 
 });
 };

 const handleCropTouchMove = (e: React.TouchEvent) => {
 if (!isDraggingCrop || e.touches.length !== 1) return;
 setCropPanX(e.touches[0].clientX - dragStartCrop.x);
 setCropPanY(e.touches[0].clientY - dragStartCrop.y);
 };

 // Global background image upload → Cloudinary
 const handleGlobalImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
 const file = e.target.files?.[0];
 e.target.value = '';
 if (!file) return;
 try {
 const url = await uploadToCloudinary(file);
 setBgImageUrl(url);
 setBgType('image');
 } catch (err: any) {
 setError(err.message || 'Échec de l\'upload de l\'image de fond.');
 }
 };

 // Customizabla réponse à l’invitation fields management
 const handleEnsureReportingRsvpFields = () => {
 const updatedFields = ensureReportingRsvpFields(elRsvpFields);
 handlePropertyChange('rsvpFields', updatedFields);
 };

 const handleCanvasPresetChange = (preset: CanvasSizePreset) => {
 setCanvasSizePreset(preset);
 if (preset !== 'custom' && CANVAS_SIZE_PRESETS[preset]) {
 setCanvasWidth(CANVAS_SIZE_PRESETS[preset].width);
 setCanvasHeight(CANVAS_SIZE_PRESETS[preset].height);
 }
 };

 const handleDeleteElement = (id: string) => {
 const nextElements = canvasElements.filter(el => el.id !== id);
 setCanvasElements(nextElements);
 recordStudioAction('Suppression d\'élément', nextElements);
 if (selectedElementId === id) {
 setSelectedElementId(null);
 }
 };

 const applyPaletteSlot = (slot: keyof TemplatePalette) => {
 if (!importedPalette || slot === 'isDark') return;
 const color = importedPalette[slot];
 if (typeof color !== 'string') return;
 if (selectedElementId) {
 handlePropertyChange('color', color);
 if (slot === 'background') setBgColor(color);
 } else if (slot === 'background') {
 setBgColor(color);
 setBgType('color');
 } else {
 setElColor(color);
 }
 };

 const applyColorTheme = (themeId: string, recolorElements: boolean) => {
 const theme = invitationColorThemes(tenant?.branding).find((t) => t.id === themeId);
 if (!theme) return;
 setColorThemeId(theme.id);
 setImportedPalette(theme.palette);
 setBgColor(theme.palette.background);
 setBgType('color');
 if (recolorElements) {
 setCanvasElements((prev) => applyPaletteToElements(prev, theme.palette));
 }
 };

 const applyCurrentFontTheme = (applyToAll: boolean) => {
 if (applyToAll) {
 setCanvasElements((prev) => applyFontThemeToElements(prev, fontTheme));
 }
 };

 const convertToFreeLayout = () => {
 setCanvasElements((prev) =>
 prev.map((el, i) => ({
 ...el,
 positionMode: 'absolute' as const,
 xPct: el.xPct ?? 8,
 yPct: el.yPct ?? Math.min(85, 6 + i * 12),
 wPct: el.wPct ?? (el.width === 'half' ? 42 : el.width === 'third' ? 28 : 84),
 zIndex: el.zIndex ?? i + 1,
 })),
 );
 setLayoutMode('free');
 };

 const applyEditorialLayout = (id: EditorialLayoutId) => {
 if (canvasElements.length > 0) {
   setPendingEditorialLayout(id);
   return;
 }
 runEditorialLayout(id);
 };

 const runEditorialLayout = (id: EditorialLayoutId) => {
 const layout = editorialLayoutById(id);
 const stamp = Date.now();
 const resolvedIdentity = resolveInvitationIdentity({
 title: templateName,
 honorees: invitationHonorees,
 date: invitationDate,
 });
 const tokens = {
 title: resolvedIdentity.honorees || templateName,
 date: resolvedIdentity.date || undefined,
 location: undefined,
 };
 const next = layout.elements.map((el, index) => ({
 ...el,
 id: `${el.id}-${stamp}-${index}`,
 text: fillEditorialTokens(el.text, tokens),
 })) as CanvasElement[];
 setLayoutMode('free');
 setBgType(layout.bgType);
 setBgColor(layout.bgColor);
 setBgImageUrl(layout.bgImageUrl || '');
 setFrameType(layout.frameType as typeof frameType);
 setFontTheme(layout.fontTheme);
 setCanvasSizePreset(layout.canvasSizePreset);
 setCanvasWidth(layout.canvasWidth);
 setCanvasHeight(layout.canvasHeight);
 setSelectedElementId(null);
 setAiComposeArtStyle(layout.suggestedArtStyle);
 persistInvitationArtStyle(layout.suggestedArtStyle);
 setEditorialLayoutId(layout.id);
 recordStudioAction(`Mise en page ${layout.name}`, next);
 setCanvasElements(next);
 };

 const convertToFlowLayout = () => {
 setCanvasElements((prev) =>
 prev.map((el) => ({
 ...el,
 positionMode: 'flow' as const,
 })),
 );
 setLayoutMode('flow');
 };

 /** Copie un élément juste à côté de l’original, au premier plan, et la sélectionne. */
 const duplicateElement = (source: CanvasElement, offset = 4) => {
 const isFree = layoutMode === 'free' || source.positionMode === 'absolute';
 const clone: CanvasElement = {
 ...JSON.parse(JSON.stringify(source)),
 id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
 locked: false,
 };
 if (isFree) {
 clone.xPct = Math.min(88, (source.xPct ?? 8) + offset);
 clone.yPct = Math.min(88, (source.yPct ?? 8) + offset);
 clone.zIndex = nextTopZ(canvasElements);
 }
 const next = [...canvasElements, clone];
 setCanvasElements(next);
 recordStudioAction('Duplication d’élément', next);
 handleElementSelect(clone.id, clone);
 };

 const toggleElementLock = (id: string) => {
 const next = canvasElements.map((el) => (el.id === id ? { ...el, locked: !el.locked } : el));
 setCanvasElements(next);
 recordStudioAction(next.find((el) => el.id === id)?.locked ? 'Verrouillage' : 'Déverrouillage', next);
 };

 /** Aligne l’élément sélectionné sur un bord ou le centre de la carte. */
 const alignSelectedElement = (target: AlignTarget) => {
 const canvas = freeCanvasRef.current;
 if (!selectedElementId || !canvas) return;
 const node = canvas.querySelector<HTMLElement>(`[data-free-el="${CSS.escape(selectedElementId)}"]`);
 const rect = canvas.getBoundingClientRect();
 if (!node || !rect.width || !rect.height) return;
 const w = (node.offsetWidth / rect.width) * 100;
 const h = (node.offsetHeight / rect.height) * 100;
 const round = (v: number) => Math.round(Math.max(0, v) * 10) / 10;
 const next = canvasElements.map((el) => {
 if (el.id !== selectedElementId) return el;
 const patch: Partial<CanvasElement> = { positionMode: 'absolute' };
 if (target === 'left') patch.xPct = 0;
 if (target === 'center') patch.xPct = round((100 - w) / 2);
 if (target === 'right') patch.xPct = round(100 - w);
 if (target === 'top') patch.yPct = 0;
 if (target === 'middle') patch.yPct = round((100 - h) / 2);
 if (target === 'bottom') patch.yPct = round(100 - h);
 return { ...el, ...patch };
 });
 setCanvasElements(next);
 recordStudioAction('Alignement', next);
 };

 /**
  * Poignées de l’élément sélectionné : largeur (bord droit), taille proportionnelle
  * (coin : image et police suivent) et rotation (aimantée tous les 45°, Maj = libre).
  */
 const startHandleDrag = (e: React.PointerEvent, elId: string, kind: 'width' | 'scale' | 'rotate') => {
 if (e.button !== 0) return;
 e.stopPropagation();
 e.preventDefault();
 const canvas = freeCanvasRef.current;
 const el = canvasElementsRef.current.find((item) => item.id === elId);
 const node = canvas?.querySelector<HTMLElement>(`[data-free-el="${CSS.escape(elId)}"]`);
 if (!canvas || !el || !node) return;
 const rect = canvas.getBoundingClientRect();
 const box = node.getBoundingClientRect();
 if (!rect.width) return;
 const pointerId = e.pointerId;
 const startX = e.clientX;
 const startY = e.clientY;
 const startW = el.wPct ?? 84;
 const x = el.xPct ?? 8;
 const maxW = Math.max(5, 100 - x);
 const cx = box.left + box.width / 2;
 const cy = box.top + box.height / 2;
 const startAngle = (Math.atan2(startY - cy, startX - cx) * 180) / Math.PI;
 const startRotation = el.rotation ?? 0;
 const startHeightPx = /^(\d+(?:\.\d+)?)px$/.exec(el.imageHeight || '')?.[1];
 let latest: Partial<CanvasElement> = {};
 let frame = 0;
 const previousUserSelect = document.body.style.userSelect;
 setBodyUserSelect('none');

 const apply = () => {
 frame = 0;
 const patch = latest;
 setCanvasElements((prev) => prev.map((item) => (item.id === elId ? { ...item, ...patch } : item)));
 };
 const onMove = (ev: PointerEvent) => {
 if (ev.pointerId !== pointerId) return;
 ev.preventDefault();
 if (kind === 'rotate') {
 const angle = (Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180) / Math.PI;
 const raw = startRotation + angle - startAngle;
 const rotation = ev.shiftKey ? Math.round(((raw + 540) % 360) - 180) : snapAngle(raw);
 latest = { rotation };
 setHandleBadge({ id: elId, text: `${rotation}°` });
 } else {
 // Le déplacement est projeté dans le repère de l’élément pivoté.
 const rad = ((el.rotation ?? 0) * Math.PI) / 180;
 const dx = ev.clientX - startX;
 const dy = ev.clientY - startY;
 const along = dx * Math.cos(rad) + dy * Math.sin(rad);
 const deltaPct = (along / rect.width) * 100;
 const wPct = Math.round(Math.min(maxW, Math.max(5, startW + deltaPct)) * 10) / 10;
 latest = { wPct, positionMode: 'absolute' };
 if (kind === 'scale') {
 const factor = wPct / startW;
 if ((el.type === 'text' || el.type === 'button') && el.fontSize) latest.fontSize = scaleFontSize(el.fontSize, factor);
 if (el.type === 'image' && startHeightPx) latest.imageHeight = `${Math.max(16, Math.round(parseFloat(startHeightPx) * factor))}px`;
 if (el.type === 'triangle' && el.shapeSize) latest.shapeSize = scaleFontSize(el.shapeSize, factor);
 }
 setHandleBadge({ id: elId, text: latest.fontSize ? `${Math.round(wPct)} % · ${latest.fontSize}` : `${Math.round(wPct)} %` });
 }
 if (!frame) frame = window.requestAnimationFrame(apply);
 };
 const onUp = (ev: PointerEvent) => {
 if (ev.pointerId !== pointerId) return;
 window.removeEventListener('pointermove', onMove);
 window.removeEventListener('pointerup', onUp);
 window.removeEventListener('pointercancel', onUp);
 if (frame) window.cancelAnimationFrame(frame);
 setBodyUserSelect(previousUserSelect);
 setHandleBadge(null);
 if (!Object.keys(latest).length) return;
 apply();
 const patch = latest;
 if (patch.fontSize) setElFontSize(patch.fontSize);
 if (patch.imageHeight) setElImageHeight(patch.imageHeight);
 if (patch.shapeSize) setElShapeSize(patch.shapeSize);
 recordStudioAction(
 kind === 'rotate' ? 'Rotation' : 'Redimensionnement',
 canvasElementsRef.current.map((item) => (item.id === elId ? { ...item, ...patch } : item)),
 );
 };
 window.addEventListener('pointermove', onMove, { passive: false });
 window.addEventListener('pointerup', onUp);
 window.addEventListener('pointercancel', onUp);
 };

 /** Déplacement libre : l’élément suit le pointeur depuis l’endroit où on l’a saisi,
  *  reste entièrement dans la carte et s’aimante au centre et aux bords des autres éléments
  *  (maintenir Alt pour un placement sans aimantation). */
 const handleFreePointerDown = (elId: string, e: React.PointerEvent<HTMLDivElement>) => {
 if (layoutMode !== 'free' || e.button !== 0) return;
 const target = e.target as HTMLElement;
 if (target.closest('button, input, textarea, select, label, a, [data-no-drag]')) return;
 const canvas = freeCanvasRef.current;
 const el = canvasElementsRef.current.find((item) => item.id === elId);
 if (!canvas || !el) return;
 e.stopPropagation();
 handleElementSelect(elId);
 if (el.locked) return;

 const rect = canvas.getBoundingClientRect();
 if (rect.width === 0 || rect.height === 0) return;
 const toPct = (r: DOMRect) => ({
 x1: ((r.left - rect.left) / rect.width) * 100,
 y1: ((r.top - rect.top) / rect.height) * 100,
 w: (r.width / rect.width) * 100,
 h: (r.height / rect.height) * 100,
 });
 const own = toPct(e.currentTarget.getBoundingClientRect());
 const others = Array.from(canvas.querySelectorAll<HTMLElement>('[data-free-el]'))
 .filter((node) => node.dataset.freeEl !== elId)
 .map((node) => toPct(node.getBoundingClientRect()));
 const targetsX = [50, ...others.flatMap((o) => [o.x1, o.x1 + o.w / 2, o.x1 + o.w])];
 const targetsY = [50, ...others.flatMap((o) => [o.y1, o.y1 + o.h / 2, o.y1 + o.h])];
 const thresholdX = (6 / rect.width) * 100;
 const thresholdY = (6 / rect.height) * 100;
 const origX = el.xPct ?? 8;
 const origY = el.yPct ?? 8;
 const startX = e.clientX;
 const startY = e.clientY;
 const pointerId = e.pointerId;
 let moved = false;
 let frame = 0;
 let last = { xPct: origX, yPct: origY };
 const previousUserSelect = document.body.style.userSelect;

 const snapAxis = (pos: number, size: number, targets: number[], threshold: number) => {
 let best: { delta: number; line: number } | null = null;
 for (const anchor of [pos, pos + size / 2, pos + size]) {
 for (const t of targets) {
 const delta = t - anchor;
 if (Math.abs(delta) <= threshold && (!best || Math.abs(delta) < Math.abs(best.delta))) {
 best = { delta, line: t };
 }
 }
 }
 return best;
 };

 const apply = () => {
 frame = 0;
 const { xPct, yPct } = last;
 setCanvasElements((prev) =>
 prev.map((item) => (item.id === elId ? { ...item, xPct, yPct, positionMode: 'absolute' } : item)),
 );
 };

 const onMove = (ev: PointerEvent) => {
 if (ev.pointerId !== pointerId) return;
 const dxPx = ev.clientX - startX;
 const dyPx = ev.clientY - startY;
 if (!moved) {
 if (Math.hypot(dxPx, dyPx) < 4) return;
 moved = true;
 setBodyUserSelect('none');
 window.getSelection()?.removeAllRanges();
 setFreeDragId(elId);
 }
 ev.preventDefault();
 const maxX = Math.max(0, 100 - own.w);
 const maxY = Math.max(0, 100 - own.h);
 let x = origX + (dxPx / rect.width) * 100;
 let y = origY + (dyPx / rect.height) * 100;
 const guides: { x: number[]; y: number[] } = { x: [], y: [] };
 if (!ev.altKey) {
 const sx = snapAxis(x, own.w, targetsX, thresholdX);
 if (sx) {
 x += sx.delta;
 guides.x.push(sx.line);
 }
 const sy = snapAxis(y, own.h, targetsY, thresholdY);
 if (sy) {
 y += sy.delta;
 guides.y.push(sy.line);
 }
 }
 x = Math.min(maxX, Math.max(0, x));
 y = Math.min(maxY, Math.max(0, y));
 last = { xPct: Math.round(x * 10) / 10, yPct: Math.round(y * 10) / 10 };
 setFreeGuides(guides);
 if (!frame) frame = window.requestAnimationFrame(apply);
 };

 const onUp = (ev: PointerEvent) => {
 if (ev.pointerId !== pointerId) return;
 window.removeEventListener('pointermove', onMove);
 window.removeEventListener('pointerup', onUp);
 window.removeEventListener('pointercancel', onUp);
 if (frame) window.cancelAnimationFrame(frame);
 if (!moved) return;
 apply();
 setBodyUserSelect(previousUserSelect);
 setFreeDragId(null);
 setFreeGuides({ x: [], y: [] });
 const { xPct, yPct } = last;
 recordStudioAction(
 'Déplacement d’élément',
 canvasElementsRef.current.map((item) =>
 item.id === elId ? { ...item, xPct, yPct, positionMode: 'absolute' as const } : item,
 ),
 );
 };

 window.addEventListener('pointermove', onMove, { passive: false });
 window.addEventListener('pointerup', onUp);
 window.addEventListener('pointercancel', onUp);
 };

 const previewIdentity = resolveInvitationIdentity({
 title: templateName,
 honorees: invitationHonorees,
 date: invitationDate,
 });
 const substitutePreviewVars = (text: string) =>
 text
 .replace(/\{\{firstName\}\}/gi, 'Amina')
 .replace(/\{\{lastName\}\}/gi, 'Kabongo')
 .replace(/\{\{title\}\}/gi, previewIdentity.honorees || previewIdentity.title || 'Mariage Hassan & Ayesha')
 .replace(/\{\{eventTitle\}\}/gi, previewIdentity.title || templateName)
 .replace(/\{\{location\}\}/gi, 'Kinshasa')
 .replace(/\{\{date\}\}/gi, previewIdentity.date || '15 juin 2026');

 /** Texte du canevas : les champs automatiques ({{title}}…) montrent une valeur d’exemple,
  *  soulignée en pointillés hors aperçu invité pour signaler qu’ils changent selon l’invité. */
 const renderCanvasText = (text: string) => {
   if (showGuestPreview || !/\{\{\w+\}\}/.test(text)) return substitutePreviewVars(text);
   return text.split(/(\{\{\w+\}\})/g).map((part, i) =>
     /^\{\{\w+\}\}$/.test(part) ? (
       <span
         key={i}
         className="underline decoration-dotted decoration-1 underline-offset-4"
         title={`Rempli automatiquement : ${part}`}
       >
         {substitutePreviewVars(part)}
       </span>
     ) : (
       part
     ),
   );
 };

 const draftKey = `em-template-draft-${editingTemplateId || 'new'}-${tenant?.id || 'global'}`;

 const requestCloseEditor = () => {
 if (draftSavedAt) {
 setExitConfirmOpen(true);
 return;
 }
 closeEditor();
 };

 const discardAndCloseEditor = () => {
 try {
 localStorage.removeItem(draftKey);
 } catch {
 /* ignore */
 }
 setDraftSavedAt(null);
 closeEditor();
 };

 const rsvpReportingIssues = useMemo(() => {
 const issues: string[] = [];
 for (const block of canvasElements) {
 if (block.type !== 'rsvp-block') continue;
 issues.push(...validateRsvpFieldsForReporting(block.rsvpFields || []));
 }
 return issues;
 }, [canvasElements]);

  useEffect(() => {
    if (!editorOpen || !draftSavedAt) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [editorOpen, draftSavedAt]);

  useEffect(() => {
    return onStudioJob((job) => {
      if (job.kind !== 'invitation' || job.status !== 'done') return;
      const content = job.result?.content;
      if (!content || typeof content !== 'object') return;
      applyAiComposeToEditor(
        content as Parameters<typeof applyAiComposeToEditor>[0],
        {
          setCanvasElements,
          setBgType,
          setBgColor,
          setBgImageUrl,
          setBgPattern,
          setFrameType,
          setFontTheme,
          setFloralColor,
          setFloralType,
          setFloralDensity,
          setImportedPalette,
          setColorThemeId,
          setLayoutMode,
          setCanvasSizePreset,
          setCanvasWidth,
          setCanvasHeight,
          setSelectedElementId,
          setAiVariants,
          setAiSafetyFallback: setAiSafetyFallbackNotice,
        },
        {},
      );
      setGeneratedByAi(true);
      setImportedWithOcr(false);
      if (pendingCoupleIdentityRef.current) {
        commitIdentityToEditor(pendingCoupleIdentityRef.current);
        pendingCoupleIdentityRef.current = null;
      }
      if (typeof job.historyId === 'string') setAiComposeHistoryId(job.historyId);
      void fetchAiTemplateComposeHistoryStudio().then(setAiComposeHistory);
      if (editorOpen) {
        setSuccess('Invitation générée en arrière-plan et appliquée à l’éditeur.');
      }
    });
  }, [editorOpen]);

  useEffect(() => {
    if (!editorOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (aiComposeModalOpen) {
          if (!aiComposeBusy) {
            setAiComposeModalOpen(false);
            resetAiComposeModal();
          }
        } else if (selectedElementId) {
          setSelectedElementId(null);
        } else if (studioHistoryModalOpen) {
          setStudioHistoryModalOpen(false);
        } else if (cropperOpen) {
          setCropperOpen(false);
        }
        return;
      }
      const isInput =
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable);
      // Flèches : déplacer finement l’élément sélectionné en placement libre (Maj = plus grand pas).
      const selectedEl = selectedElementId ? canvasElements.find((item) => item.id === selectedElementId) : undefined;
      if (!isInput && selectedEl && !e.altKey) {
        // Suppr / Retour arrière : supprimer ; Ctrl + D : dupliquer ; Ctrl + C / V : copier / coller.
        if ((e.key === 'Delete' || e.key === 'Backspace') && !e.metaKey && !e.ctrlKey) {
          e.preventDefault();
          handleDeleteElement(selectedEl.id);
          return;
        }
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
          e.preventDefault();
          duplicateElement(selectedEl);
          return;
        }
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c' && !window.getSelection()?.toString()) {
          elementClipboardRef.current = JSON.parse(JSON.stringify(selectedEl));
          return;
        }
      }
      if (!isInput && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'v' && elementClipboardRef.current) {
        e.preventDefault();
        duplicateElement(elementClipboardRef.current, 6);
        return;
      }
      if (
        !isInput &&
        layoutMode === 'free' &&
        selectedElementId &&
        !selectedEl?.locked &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 2 : 0.5;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        const node = freeCanvasRef.current?.querySelector<HTMLElement>(`[data-free-el="${CSS.escape(selectedElementId)}"]`);
        const rect = freeCanvasRef.current?.getBoundingClientRect();
        const box = node?.getBoundingClientRect();
        const maxX = rect && box && rect.width ? Math.max(0, 100 - (box.width / rect.width) * 100) : 100;
        const maxY = rect && box && rect.height ? Math.max(0, 100 - (box.height / rect.height) * 100) : 100;
        setCanvasElements((prev) =>
          prev.map((item) => {
            if (item.id !== selectedElementId) return item;
            const xPct = Math.round(Math.min(maxX, Math.max(0, (item.xPct ?? 8) + dx)) * 10) / 10;
            const yPct = Math.round(Math.min(maxY, Math.max(0, (item.yPct ?? 8) + dy)) * 10) / 10;
            return { ...item, xPct, yPct, positionMode: 'absolute' };
          }),
        );
        return;
      }
      if (!isInput && (e.metaKey || e.ctrlKey)) {
        if (e.key.toLowerCase() === 'z') {
          e.preventDefault();
          if (e.shiftKey) {
            handleStudioRedo();
          } else {
            handleStudioUndo();
          }
        } else if (e.key.toLowerCase() === 'y') {
          e.preventDefault();
          handleStudioRedo();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [editorOpen, selectedElementId, studioHistoryModalOpen, cropperOpen, studioHistoryIndex, studioHistory, aiComposeModalOpen, aiComposeBusy, layoutMode, canvasElements]);

 useEffect(() => {
 if (!editorOpen) return;
 const timer = window.setTimeout(() => {
 try {
 const draft = {
 templateName,
 invitationHonorees,
 invitationDate,
 canvasElements,
 bgType,
 bgColor,
 bgImageUrl,
 bgPattern,
 frameType,
 fontTheme,
 layoutMode,
 importedPalette,
 canvasWidth,
 canvasHeight,
 canvasSizePreset,
 floralColor,
 floralType,
 floralDensity,
 };
 localStorage.setItem(draftKey, JSON.stringify(draft));
 setDraftSavedAt(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }));
 } catch {
 /* ignore */
 }
 }, 800);
 return () => window.clearTimeout(timer);
 }, [
 editorOpen,
 draftKey,
 templateName,
 invitationHonorees,
 invitationDate,
 canvasElements,
 bgType,
 bgColor,
 bgImageUrl,
 bgPattern,
 frameType,
 fontTheme,
 layoutMode,
 importedPalette,
 canvasWidth,
 canvasHeight,
 canvasSizePreset,
 floralColor,
 floralType,
 floralDensity,
 ]);

 const handleSaveTemplate = async (opts: { asDraft?: boolean } = {}) => {
 setError('');
 setSuccess('');
 setSaveRefusal(null);
 // Sans précision : un brouillon reste brouillon, un nouveau modèle est publié.
 const asDraft = opts.asDraft ?? (editingTemplateId ? editingIsDraft : false);
 
 if (!templateName.trim()) {
 setError('Indiquez un nom pour le modèle avant d’enregistrer.');
 return;
 }

 const rsvpBlocks = canvasElements.filter((el) => el.type === 'rsvp-block');
 for (const block of rsvpBlocks) {
 const reportingIssues = validateRsvpFieldsForReporting(block.rsvpFields || []);
 if (reportingIssues.length > 0) {
 setSelectedElementId(block.id);
 setStudioRail('content');
 setPropsAdvanced(false);
 setError(
 `Formulaire de réponse à l’invitation incomplet : ${reportingIssues[0]} Ouvrez le bloc de réponse à droite pour corriger.`,
 );
 return;
 }
 }

 // Restrictions et avertissement approprié au moment de l'enregistrement.
 // Un brouillon n’exige ni l’option « modèles personnalisés » ni de place dans le quota
 // des modèles utilisables : seule la limite de brouillons compte.
 const takesNewDraftSlot = asDraft && !(editingTemplateId && editingIsDraft);
 const takesNewActiveSlot = !asDraft && (!editingTemplateId || editingIsDraft);
 const isBlockedByPlanOrQuota =
 !isSuperAdmin &&
 (asDraft
 ? !draftsEnabled || (takesNewDraftSlot && draftsAtLimit)
 : !canUseCustomTemplates || (takesNewActiveSlot && templatesAtLimit));

 if (isBlockedByPlanOrQuota) {
 try {
 const draft = {
 savedAt: new Date().toISOString(),
 name: templateName,
 invitationHonorees,
 invitationDate,
 elements: canvasElements,
 bgType,
 bgColor,
 bgImageUrl,
 bgPattern,
 frameType,
 fontTheme,
 layoutMode,
 importedPalette,
 canvasWidth,
 canvasHeight,
 canvasSizePreset,
 floralColor,
 floralType,
 floralDensity,
 };
 localStorage.setItem(draftKey, JSON.stringify(draft));
 setDraftSavedAt(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }));
 } catch {
 /* ignore */
 }
 // Copie locale gardée ; on laisse ensuite l’API répondre : son refus nomme le forfait
 // qui lève la limite et indique si le brouillon reste possible.
 }

 setSaving(true);
 try {
 const isGlobalTemplate = isSuperAdmin && !selectedTenantId;
 const payload: Record<string, unknown> = {
 name: templateName,
 content: applyInvitationIdentityToContent({
 global: {
 bgType,
 bgColor,
 bgImageUrl,
 bgPattern,
 frameType,
 fontTheme,
 layoutMode,
 floralColor,
 floralType,
 floralDensity,
 canvasSizePreset,
 canvasWidth,
 canvasHeight,
 colorThemeId: colorThemeId || undefined,
 ...(isGlobalTemplate ? { landingCategory, landingDescription: landingDescription.trim() || undefined } : {}),
 ...(importedPalette ? { palette: importedPalette } : {}),
 ...(importedWithOcr ? { importedFromMockup: true, importedWithOcr } : {}),
 ...(generatedByAi ? { generatedByAi: true } : {}),
 },
 elements: ensureMandatoryRsvpFieldsOnElements(canvasElements), 
 }, {
 title: templateName,
 honorees: invitationHonorees,
 date: invitationDate,
 }),
 targetTenantId: isSuperAdmin ? (selectedTenantId || null) : undefined,
 };
 if (isGlobalTemplate) {
 payload.showOnLanding = showOnLanding;
 payload.aiTokenCost = aiTokenCost;
 }
 payload.isDraft = asDraft;

 if (editingTemplateId) {
 await api.put(`/templates/${editingTemplateId}`, payload);
 setSuccess(
 asDraft
 ? 'Brouillon enregistré. Publiez-le quand il est prêt pour l’utiliser dans vos invitations.'
 : editingIsDraft
 ? 'Modèle publié : il est maintenant utilisable pour vos invitations.'
 : 'Invitation mise à jour.',
 );
 } else {
 await api.post('/templates', payload);
 setSuccess(
 asDraft
 ? 'Brouillon enregistré. Publiez-le quand il est prêt pour l’utiliser dans vos invitations.'
 : 'Invitation enregistrée.',
 );
 }
 setEditingIsDraft(asDraft);
 void refreshPlanFeatures();

 try {
 localStorage.removeItem(draftKey);
 } catch {
 /* ignore */
 }
 setDraftSavedAt(null);
 setExitConfirmOpen(false);
 if (studioOrigin === 'admin' && isSuperAdmin) {
 setEditorOpen(false);
 router.push(`${ADMIN_TEMPLATES_HREF}&saved=1`);
 } else {
 setEditorOpen(false);
 loadTemplates();
 }
 } catch (err: unknown) {
 const refusal = readPlanRefusal(err);
 if (refusal?.canSaveAsDraft) {
 // Le brouillon reste possible : la fenêtre propose les deux issues.
 setSaveRefusal(refusal);
 setSaveUpgradeModalOpen(true);
 return;
 }
 if (refusal) {
 // L’alerte globale de mise à niveau affiche déjà le forfait conseillé.
 setError(refusal.error);
 return;
 }
 const message = err instanceof Error ? err.message : 'Erreur lors de la sauvegarde du modèle.';
 setError(message);
 } finally {
 setSaving(false);
 }
 };

 const handleDeleteTemplate = (id: string) => {
 const target = templates.find((t) => t.id === id);
 if (!canUseCustomTemplates && !isSuperAdmin && !target?.isDraft) return;
 setDeleteTemplateId(id);
 };

 /** Publier un brouillon, ou repasser un modèle utilisable en brouillon, depuis la liste. */
 const handleToggleDraft = async (t: TemplateItem) => {
 setError('');
 setSuccess('');
 try {
 await api.put(`/templates/${t.id}`, { isDraft: !t.isDraft });
 setSuccess(
 t.isDraft
 ? `« ${t.name} » est publié : il est maintenant utilisable pour vos invitations.`
 : `« ${t.name} » est repassé en brouillon : il ne compte plus dans vos modèles utilisables.`,
 );
 await loadTemplates();
 void refreshPlanFeatures();
 } catch (err: unknown) {
 const refusal = readPlanRefusal(err);
 setError(refusal?.error || (err instanceof Error ? err.message : 'Action impossible pour le moment.'));
 }
 };

 const confirmDeleteTemplate = async (id: string) => {
 setDeleteTemplateId(null);
 try {
 await api.delete(`/templates/${id}`);
 setTemplates(templates.filter(t => t.id !== id));
 setSuccess('Modèle supprimé.');
 } catch (err: any) {
 setError('Erreur lors de la suppression.');
 }
 };

 const handleDuplicateTemplate = (t: TemplateItem) => {
 if (templatesAtLimit && !isSuperAdmin && (!draftsEnabled || draftsAtLimit)) {
 setError(templatesQuotaMsg || 'Quota modèles atteint.');
 return;
 }
 setError('');
 setDuplicateTarget(t);
 };

 const confirmDuplicateTemplate = async (values: InvitationDuplicateValues) => {
 if (!duplicateTarget) return;
 try {
 setDuplicating(true);
 // La copie part en brouillon quand le quota des modèles utilisables est plein, ou quand
 // un modèle personnalisé est copié sans l’option « modèles personnalisés ».
 const sourceIsOwn = !(duplicateTarget.isGlobal ?? !duplicateTarget.tenantId);
 const asDraft = !isSuperAdmin && (templatesAtLimit || (sourceIsOwn && !canUseCustomTemplates));
 const response = await api.post(`/templates/${duplicateTarget.id}/duplicate`, {
 name: values.title,
 title: values.title,
 honorees: values.honorees,
 date: values.date,
 isDraft: asDraft,
 });
 setSuccess(response.message || `Invitation « ${values.title} » ajoutée à votre organisation.`);
 const created = response.template as TemplateItem | undefined;
 setDuplicateTarget(null);
 await loadTemplates();
 if (values.openEditor && created) {
 handleEditTemplateClick({
 ...created,
 content: created.content,
 name: created.name || values.title,
 }, 'studio');
 }
 } catch (err: any) {
 setError(readPlanRefusal(err)?.error || err.message || 'Erreur lors de la duplication du modèle.');
 } finally {
 setDuplicating(false);
 void refreshPlanFeatures();
 }
 };

 const writeIdentityToCanvas = (next?: { title?: string; honorees?: string; date?: string }) => {
 setCanvasElements((prev) => {
 const applied = applyInvitationIdentityToContent(
 { elements: prev, global: {} },
 {
 title: next?.title ?? templateName,
 honorees: next?.honorees ?? invitationHonorees,
 date: next?.date ?? invitationDate,
 },
 );
 return Array.isArray(applied.elements) ? applied.elements as CanvasElement[] : prev;
 });
 };

 useEffect(() => {
   if (!editorOpen) return;
   const timer = window.setTimeout(() => {
     writeIdentityToCanvas();
   }, 400);
   return () => window.clearTimeout(timer);
   // Intentionnel : n’écrire que lorsque l’identité change, pas à chaque rendu du canevas.
   // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [editorOpen, templateName, invitationHonorees, invitationDate]);

 useEffect(() => {
   if (!editorOpen || !aiComposeModalOpen) return;
   const timer = window.setTimeout(() => {
     if (aiComposeTitle.trim()) setTemplateName(aiComposeTitle.trim());
     setInvitationHonorees(aiComposeHonorees);
     setInvitationDate(aiComposeDate);
     writeIdentityToCanvas({
       title: aiComposeTitle || templateName,
       honorees: aiComposeHonorees,
       date: aiComposeDate,
     });
   }, 280);
   return () => window.clearTimeout(timer);
   // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [editorOpen, aiComposeModalOpen, aiComposeTitle, aiComposeHonorees, aiComposeDate]);

 useEffect(() => {
   if (!aiComposeModalOpen || !aiComposeModelPhoto?.imageUrl) return;
   setBgType('image');
   setBgImageUrl(aiComposeModelPhoto.imageUrl);
 }, [aiComposeModalOpen, aiComposeModelPhoto?.imageUrl]);

 useEffect(() => {
   if (!aiComposeModalOpen) return;
   const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
   const previousOverflow = document.body.style.overflow;
   document.body.style.overflow = 'hidden';
   const focusable = (panel: HTMLElement) =>
     Array.from(
       panel.querySelectorAll<HTMLElement>(
         'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])',
       ),
     ).filter((el) => el.getClientRects().length > 0);
   const onKeyDown = (e: KeyboardEvent) => {
     const panel = document.getElementById('ai-compose-dialog');
     if (!panel) return;
     if (e.key === 'Escape') {
       e.preventDefault();
       e.stopPropagation();
       if (!aiComposeBusy) {
         setAiComposeModalOpen(false);
         resetAiComposeModal();
       }
       return;
     }
     if (e.key !== 'Tab') return;
     const nodes = focusable(panel);
     if (nodes.length === 0) {
       e.preventDefault();
       panel.focus();
       return;
     }
     const first = nodes[0];
     const last = nodes[nodes.length - 1];
     const active = document.activeElement;
     if (e.shiftKey && (!panel.contains(active) || active === first)) {
       e.preventDefault();
       last.focus();
     } else if (!e.shiftKey && (!panel.contains(active) || active === last)) {
       e.preventDefault();
       first.focus();
     }
   };
   window.addEventListener('keydown', onKeyDown, true);
   const focusTimer = window.setTimeout(() => {
     const panel = document.getElementById('ai-compose-dialog');
     const firstField = panel ? focusable(panel)[0] : null;
     (firstField || panel)?.focus();
   }, 0);
   return () => {
     window.clearTimeout(focusTimer);
     window.removeEventListener('keydown', onKeyDown, true);
     document.body.style.overflow = previousOverflow;
     previous?.focus?.();
   };
 }, [aiComposeModalOpen, aiComposeBusy]);

 const catalogTemplates = templates.filter((t) => t.isGlobal ?? !t.tenantId);
 const ownTemplates = templates.filter((t) => t.isOwned ?? Boolean(t.tenantId));
const studioModelPhotos = useMemo(
  () => invitationModelPhotosFromItems(templates),
  [templates],
);
 const canDuplicateAny = isSuperAdmin || catalogTemplates.length > 0 || canUseCustomTemplates;
 const listTemplates = isSuperAdmin ? templates : ownTemplates;
 const filterTemplates = (items: TemplateItem[]) => {
 const q = templateSearch.trim().toLowerCase();
 const rows = items
 .map((t) => ({ t, category: templateCategoryOf(t.content) }))
 .filter(({ t, category }) => {
 if (templateCategory !== 'all' && category !== templateCategory) return false;
 if (isSuperAdmin) {
 const global = t.isGlobal ?? !t.tenantId;
 if (templateScope === 'global' && !global) return false;
 if (templateScope === 'org' && global) return false;
 if (templateLanding === 'landing' && !t.showOnLanding) return false;
 if (templateLanding === 'hidden' && t.showOnLanding) return false;
 }
 if (!q) return true;
 return [t.name, t.tenant?.name || ''].some((v) => v.toLowerCase().includes(q));
 });
 rows.sort((a, b) => {
 if (templateSort === 'name') return a.t.name.localeCompare(b.t.name, 'fr');
 if (templateSort === 'category') {
 const byCat = optionLabel(TEMPLATE_CATEGORY_OPTIONS, a.category).localeCompare(optionLabel(TEMPLATE_CATEGORY_OPTIONS, b.category), 'fr');
 return byCat || a.t.name.localeCompare(b.t.name, 'fr');
 }
 return (Date.parse(b.t.createdAt || '') || 0) - (Date.parse(a.t.createdAt || '') || 0);
 });
 return rows.map((r) => r.t);
 };
 const filteredCatalog = filterTemplates(catalogTemplates);
 const filteredList = filterTemplates(listTemplates);
 const paginatedCatalog = usePaginateItems(filteredCatalog, catalogPage, templatesPageSize);
 const paginatedOwn = usePaginateItems(filteredList, ownTemplatesPage, templatesPageSize);
 const activeListTab: TemplatesListTab =
 listTab === 'library' && !isSuperAdmin && catalogTemplates.length > 0 ? 'library' : 'mine';
 const resetTemplateFilters = () => {
 setTemplateSearch('');
 setTemplateCategory('all');
 setTemplateSort('recent');
 setTemplateScope('all');
 setTemplateLanding('all');
 setCatalogPage(1);
 setOwnTemplatesPage(1);
 };
 /** Chaque filtre ramène les deux listes en page 1. */
 const withPageReset = <T,>(setter: (v: T) => void) => (v: T) => {
 setter(v);
 setCatalogPage(1);
 setOwnTemplatesPage(1);
 };
 const templateFilterChips: CatalogueFilterChip[] = [
 ...(templateCategory !== 'all'
 ? [{ id: 'category', label: 'Catégorie', value: optionLabel(TEMPLATE_CATEGORY_OPTIONS, templateCategory) }]
 : []),
 ...(templateSort !== 'recent'
 ? [{ id: 'sort', label: 'Tri', value: optionLabel(TEMPLATE_SORT_OPTIONS, templateSort) }]
 : []),
 ...(isSuperAdmin && templateScope !== 'all'
 ? [{ id: 'scope', label: 'Portée', value: optionLabel(TEMPLATE_SCOPE_OPTIONS, templateScope) }]
 : []),
 ...(isSuperAdmin && templateLanding !== 'all'
 ? [{ id: 'landing', label: 'Vitrine', value: optionLabel(TEMPLATE_LANDING_OPTIONS, templateLanding) }]
 : []),
 ];
 const removeTemplateFilterChip = (id: string) => {
 if (id === 'category') withPageReset(setTemplateCategory)('all');
 if (id === 'sort') setTemplateSort('recent');
 if (id === 'scope') withPageReset(setTemplateScope)('all');
 if (id === 'landing') withPageReset(setTemplateLanding)('all');
 };

 // Helper to get background style
 const getBackgroundStyle = (type: string, color: string, url: string, pattern: string) => {
 if (type === 'color') return { backgroundColor: color };
 if (type === 'image' && url) return { backgroundImage: `url(${url})`, backgroundSize: 'cover', backgroundPosition: 'center' };
 if (type === 'pattern') {
 if (pattern === 'paper') {
 return {
 backgroundColor: color || '#faf8f5',
 backgroundImage: 'radial-gradient(rgba(0,0,0,0.03) 1px, transparent 0), radial-gradient(rgba(0,0,0,0.02) 1px, transparent 0)',
 backgroundSize: '8px 8px',
 backgroundPosition: '0 0, 4px 4px',
 };
 }
 if (pattern === 'watercolor') {
 return {
 background: `radial-gradient(circle at 10% 10%, rgba(243, 224, 217, 0.6) 0%, transparent 60%), radial-gradient(circle at 90% 90%, rgba(225, 212, 198, 0.6) 0%, transparent 60%), radial-gradient(circle at 50% 50%, ${color || '#fdfbf7'} 0%, 100%)`,
 };
 }
 if (pattern === 'boho') {
 return { backgroundColor: color || '#faf6f0' };
 }
 if (pattern === 'linen') {
 return {
 backgroundColor: color || '#f4f1ea',
 backgroundImage: `
 linear-gradient(90deg, rgba(180,170,150,0.08) 1px, transparent 1px),
 linear-gradient(rgba(180,170,150,0.08) 1px, transparent 1px)
 `,
 backgroundSize: '4px 4px',
 };
 }
 if (pattern === 'marble') {
 return {
 backgroundColor: color || '#f5f5f5',
 backgroundImage: `
 radial-gradient(circle at 30% 20%, rgba(197,160,89,0.04) 0%, transparent 40%),
 radial-gradient(circle at 80% 70%, rgba(197,160,89,0.04) 0%, transparent 40%),
 linear-gradient(135deg, rgba(0,0,0,0.01) 0%, rgba(0,0,0,0.01) 10%, transparent 10%, transparent 50%, rgba(0,0,0,0.01) 50%, rgba(0,0,0,0.01) 60%, transparent 60%, transparent 100%)
 `,
 backgroundSize: '100% 100%, 100% 100%, 40px 40px',
 };
 }
 if (pattern === 'gold-dust') {
 return {
 backgroundColor: color || '#1e1b18',
 backgroundImage: `
 radial-gradient(circle at 20% 30%, rgba(197,160,89,0.2) 1px, transparent 1px),
 radial-gradient(circle at 75% 40%, rgba(197,160,89,0.2) 2px, transparent 2px),
 radial-gradient(circle at 50% 80%, rgba(197,160,89,0.15) 1.5px, transparent 1.5px),
 radial-gradient(circle at 10% 75%, rgba(197,160,89,0.12) 2.5px, transparent 2.5px),
 radial-gradient(circle at 90% 15%, rgba(197,160,89,0.2) 1px, transparent 1px)
 `,
 backgroundSize: '120px 120px, 150px 150px, 100px 100px, 180px 180px, 140px 140px',
 };
 }
 if (pattern === 'parchment') {
 return {
 background: `radial-gradient(circle, ${color || '#f1e6d2'} 0%, #e4d3b2 100%)`,
 boxShadow: 'inset 0 0 40px rgba(139,90,43,0.15)',
 };
 }
 if (pattern === 'velvet') {
 return {
 background: `radial-gradient(circle at 50% 30%, ${color || '#4a0e17'} 0%, #1a0307 100%)`,
 };
 }
 }
 return { backgroundColor: '#ffffff' };
 };

 const fontFamilies = [
 { id: 'Cormorant Garamond', label: 'Cormorant Garamond (Classique Serif)' },
 { id: 'Playfair Display', label: 'Playfair Display (Élégant Serif)' },
 { id: 'Great Vibes', label: 'Great Vibes (Cursive Calligraphie)' },
 { id: 'Alex Brush', label: 'Alex Brush (Signature Cursive)' },
 { id: 'Montserrat', label: 'Montserrat (Moderne Sans)' },
 { id: 'Cinzel', label: 'Cinzel (Impérial Romain)' },
 { id: 'Dancing Script', label: 'Dancing Script (Manuscrit)' },
 { id: 'Pinyon Script', label: 'Pinyon Script (Cursive de Luxe)' },
 { id: 'Monsieur La Doulaise', label: 'Monsieur La Doulaise (Calligraphie Royale)' },
 { id: 'Italiana', label: 'Italiana (Saphir Minimaliste)' },
 { id: 'Bodoni Moda', label: 'Bodoni Moda (Haute Couture Serif)' },
 { id: 'Allura', label: 'Allura (Romantique Cursive)' },
 { id: 'Parisienne', label: 'Parisienne (Classique Paris)' },
 { id: 'Prata', label: 'Prata (Serif Moderne)' },
 { id: 'Sacramento', label: 'Sacramento (Rétro Chic)' },
 { id: 'Marcellus', label: 'Marcellus (Sleek Romain)' },
 ];

 const letterSpacings = [
 { id: 'normal', label: 'Normal' },
 { id: '0.05em', label: 'Serré (0.05em)' },
 { id: '0.1em', label: 'Espacé (0.1em)' },
 { id: '0.15em', label: 'Très espacé (0.15em)' },
 { id: '0.2em', label: 'Luxury (0.2em)' },
 ];

 const renderQuickTextModal = () => {
 if (!quickTextModalOpen) return null;
 const textElements = canvasElements.filter((el) => ['text', 'button', 'rsvp-block'].includes(el.type));

 return (
 <Modal
 open={quickTextModalOpen}
 onClose={() => setQuickTextModalOpen(false)}
 title="Modifier les textes clés de l’invitation"
 description="Modifiez directement les noms, dates, lieux et textes. Vos modifications s'appliquent en direct sur la carte."
 size="lg"
 footer={
 <div className="flex justify-end w-full">
 <Button type="button" onClick={() => setQuickTextModalOpen(false)}>
 Terminer
 </Button>
 </div>
 }
 >
 <div className="space-y-3 py-2 max-h-[60vh] overflow-y-auto">
 {textElements.length === 0 ? (
 <p className="text-xs text-muted text-center py-6">Aucun texte sur cette carte.</p>
 ) : (
 textElements.map((el, idx) => {
 const fieldInfo = getElementFieldInfo(el as unknown as Record<string, unknown>, idx);
 const textValue = typeof el.text === 'string' ? el.text : '';

 return (
 <div key={el.id} className="p-3 rounded-xl border border-border bg-surface-muted/30 space-y-1.5">
 <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
 {fieldInfo.iconType === 'user' && <User className="w-3.5 h-3.5 text-primary shrink-0" />}
 {fieldInfo.iconType === 'calendar' && <Calendar className="w-3.5 h-3.5 text-primary shrink-0" />}
 {fieldInfo.iconType === 'map' && <MapPin className="w-3.5 h-3.5 text-primary shrink-0" />}
 {fieldInfo.iconType === 'rsvp' && <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" />}
 {fieldInfo.iconType === 'message' && <MessageSquare className="w-3.5 h-3.5 text-primary shrink-0" />}
 {fieldInfo.iconType === 'type' && <Type className="w-3.5 h-3.5 text-primary shrink-0" />}
 <span>{fieldInfo.label}</span>
 </label>
 {textValue.length > 50 ? (
 <textarea
 rows={2}
 value={textValue}
 onChange={(e) => {
 const updated = canvasElements.map((item) =>
 item.id === el.id ? { ...item, text: e.target.value } : item,
 );
 setCanvasElements(updated);
 }}
 placeholder={fieldInfo.placeholder}
 className="w-full text-xs rounded-lg border border-border bg-surface p-2 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 resize-y"
 />
 ) : (
 <input
 type="text"
 value={textValue}
 onChange={(e) => {
 const updated = canvasElements.map((item) =>
 item.id === el.id ? { ...item, text: e.target.value } : item,
 );
 setCanvasElements(updated);
 }}
 placeholder={fieldInfo.placeholder}
 className="w-full text-xs rounded-lg border border-border bg-surface px-2.5 py-1.5 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
 />
 )}
 </div>
 );
 })
 )}
 </div>
 </Modal>
 );
 };


 if (loading) {
 return <SkeletonTemplatesView />;
 }

 if (editorOpen) {
 // z-[10040] : sous les Modal partagés (z 11000+) pour que import, historique et sortie restent visibles.
 const editorTree = (
 <div className="fixed inset-0 z-[10040] bg-background overflow-y-auto overscroll-contain">
 {renderMockupImportModal()}
 {renderAiComposeModal()}
 {renderQuickTextModal()}
 <AiTokenPurchaseModal
 open={aiTokenModalOpen}
 onClose={() => setAiTokenModalOpen(false)}
 onSuccess={() => setAiAllowance(getAiSimulationAllowance())}
 />
 <AiComposeFullscreenLoader
 active={showInvitationStudioLoader}
 embedText={aiComposeEmbedText}
 hasReferences={aiComposeFiles.length > 0}
 title={
 aiComposePrompt.toLowerCase().includes('retouche') || aiComposePrompt.toLowerCase().includes('altér')
 ? 'Retouche de l’invitation IA…'
 : undefined
 }
 stageHint={aiComposeStage || (invitationStudioJob ? 'La génération continue même si vous quittez cet écran.' : null)}
 footnote={
 aiComposePrompt.toLowerCase().includes('retouche') || aiComposePrompt.toLowerCase().includes('altér')
 ? 'Conservation de la base avec ajustement précis par l’IA.'
 : undefined
 }
 onContinueInBackground={hideInvitationLoader}
 />
 <ConfirmDialog
 open={pendingEditorialLayout !== null}
 onClose={() => setPendingEditorialLayout(null)}
 onConfirm={() => {
 const id = pendingEditorialLayout;
 setPendingEditorialLayout(null);
 if (id) runEditorialLayout(id);
 }}
 title={pendingEditorialLayout ? `Remplacer la carte actuelle par « ${editorialLayoutById(pendingEditorialLayout).name} » ?` : 'Remplacer la carte actuelle ?'}
 description="Les textes et photos en place seront perdus."
 confirmLabel="Remplacer"
 tone="danger"
 />
 <Modal
 open={exitConfirmOpen}
 onClose={() => setExitConfirmOpen(false)}
 title="Quitter sans enregistrer ?"
 description="Le modèle ne sera pas enregistré. Une copie reste disponible sur cet appareil."
 size="sm"
 footer={
 <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end w-full">
 <Button type="button" variant="ghost" onClick={() => setExitConfirmOpen(false)}>
 Continuer l&apos;édition
 </Button>
 <Button type="button" variant="secondary" onClick={discardAndCloseEditor}>
 Quitter sans enregistrer
 </Button>
 <Button
 type="button"
 onClick={() => {
 setExitConfirmOpen(false);
 void handleSaveTemplate();
 }}
 disabled={saving}
 >
 {saving ? 'Enregistrement…' : 'Enregistrer et quitter'}
 </Button>
 </div>
 }
 >
 {draftSavedAt ? <p className="text-xs text-muted">Brouillon du {draftSavedAt}</p> : null}
 </Modal>

 <Modal
 open={saveUpgradeModalOpen}
 onClose={() => setSaveUpgradeModalOpen(false)}
 size="md"
 title={
 <div className="flex items-center gap-2.5">
 <div className="p-2 rounded-xl bg-surface-muted text-amber-600 dark:text-amber-400 border border-border">
 <Crown className="w-5 h-5" aria-hidden />
 </div>
 <div>
 <span className="text-base font-semibold text-foreground block">
 Enregistrement de modèle d’invitation
 </span>
 <span className="text-xs text-muted block font-normal">
 Copie gardée sur cet appareil
 </span>
 </div>
 </div>
 }
 >
 <div className="space-y-4 pt-1">
 <div className="p-4 rounded-xl bg-surface-muted/50 border border-border space-y-1.5">
 <p className="text-sm font-semibold text-foreground">
 Votre modèle « {templateName || 'Nouvelle invitation'} » est prêt !
 </p>
 <p className="text-xs text-muted leading-relaxed">
 {saveRefusal?.error
 ?? (!canUseCustomTemplates
 ? 'Enregistrement réservé aux forfaits professionnels.'
 : `Limite de ${planQuota ? `${planQuota.limits.maxTemplates} ` : ''}modèle(s) atteinte${planLabel ? ` (${planLabel})` : ''}.`)}
 </p>
 </div>

 <div className="flex flex-col gap-2.5 pt-2">
 <button
 type="button"
 onClick={() => {
 window.open(saveRefusal?.upgrade?.href || '/dashboard/billing', '_blank');
 }}
 className="inline-flex min-h-11 items-center justify-center gap-2 px-4 py-2.5 bg-primary-solid hover:bg-primary-solid-hover text-primary-foreground font-semibold rounded-xl text-xs transition cursor-pointer"
 >
 <span>{saveRefusal?.upgrade ? `Passer au forfait ${saveRefusal.upgrade.planName}` : 'Voir les formules'}</span>
 </button>
 {saveRefusal?.canSaveAsDraft ? (
 <button
 type="button"
 disabled={saving}
 onClick={() => {
 setSaveUpgradeModalOpen(false);
 void handleSaveTemplate({ asDraft: true });
 }}
 className="inline-flex min-h-11 items-center justify-center gap-2 px-4 py-2.5 border border-primary/40 bg-primary/10 hover:bg-primary/15 text-primary font-semibold rounded-xl text-xs transition cursor-pointer disabled:opacity-50"
 >
 Enregistrer en brouillon
 </button>
 ) : null}
 <div className="flex flex-col sm:flex-row gap-2.5">
 <Link
   href="/dashboard/events"
   className="flex-1 inline-flex min-h-11 items-center justify-center gap-2 px-4 py-2.5 border border-border bg-surface hover:bg-surface-muted text-foreground font-semibold rounded-xl text-xs transition"
 >
   Continuer vers un événement
 </Link>
 <button
 type="button"
 onClick={() => setSaveUpgradeModalOpen(false)}
 className="inline-flex min-h-11 items-center justify-center px-4 py-2.5 border border-border bg-surface hover:bg-surface-muted text-foreground font-semibold rounded-xl text-xs transition cursor-pointer"
 >
 Continuer à peaufiner
 </button>
 </div>
 <p className="text-xs text-muted text-center"><ChannelText text="Depuis l’événement, vous pourrez l’envoyer sur WhatsApp." /></p>
 </div>
 </div>
 </Modal>

 <Modal
 open={studioHistoryModalOpen}
 onClose={() => setStudioHistoryModalOpen(false)}
 title="Historique d'actions du Studio"
 description="Restaurez une étape précédente de votre modèle d'invitation."
 size="md"
 footer={
 <div className="flex justify-end w-full">
 <Button type="button" variant="secondary" onClick={() => setStudioHistoryModalOpen(false)}>
 Fermer
 </Button>
 </div>
 }
 >
 <div className="space-y-2 max-h-80 overflow-y-auto overscroll-contain pr-1">
 {studioHistory.length === 0 ? (
 <p className="text-xs text-muted text-center py-6">Aucune action enregistrée pour le moment.</p>
 ) : (
 studioHistory.map((entry, idx) => {
 const isCurrent = idx === studioHistoryIndex;
 return (
 <div
 key={entry.id}
 className={`flex items-center justify-between p-2.5 rounded-xl border text-xs transition ${
 isCurrent
 ? 'border-primary bg-primary/10 text-foreground font-bold shadow-2xs'
 : 'border-border bg-surface text-muted hover:border-primary/40'
 }`}
 >
 <div className="flex items-center gap-2 min-w-0">
 <span className={`w-2 h-2 rounded-full shrink-0 ${isCurrent ? 'bg-primary' : 'bg-muted/50'}`} />
 <span className="truncate">{entry.label}</span>
 <span className="text-xs text-muted font-mono">{entry.time}</span>
 </div>
 {isCurrent ? (
 <span className="text-xs font-bold text-primary px-2 py-0.5 rounded bg-primary/20">
 Actuel
 </span>
 ) : (
 <button
 type="button"
 onClick={() => {
 setStudioHistoryIndex(idx);
 setCanvasElements(JSON.parse(JSON.stringify(entry.elements)));
 setStudioHistoryModalOpen(false);
 }}
 className="text-primary hover:underline font-semibold text-xs px-2 py-1 rounded hover:bg-primary/10 transition cursor-pointer"
 >
 Rétablir
 </button>
 )}
 </div>
 );
 })
 )}
 </div>
 </Modal>
 <div className="flex flex-col gap-4 min-h-full px-3 sm:px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] lg:px-6 lg:pt-4">
        {(!canUseCustomTemplates || templatesAtLimit) && !isSuperAdmin && (
          <div className="bg-surface border border-border rounded-xl px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-foreground shadow-2xs">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-4 h-4 text-primary shrink-0" aria-hidden />
              <span className="leading-tight text-muted">
                {draftsEnabled && !draftsAtLimit
                  ? !canUseCustomTemplates
                    ? 'Publication : forfait supérieur requis. Vous pouvez garder ce modèle en brouillon.'
                    : 'Modèles utilisables au complet : enregistrez en brouillon ou changez de forfait.'
                  : 'Enregistrement : forfait supérieur requis.'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSaveUpgradeModalOpen(true)}
              className="inline-flex min-h-11 items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium text-foreground bg-surface-muted hover:bg-surface border border-border transition shrink-0 cursor-pointer self-start sm:self-auto touch-manipulation active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              <span>Voir les formules</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden />
            </button>
          </div>
        )}
 {/* Editor Header — one compact row so the card stays above the fold */}
 <header className="shrink-0 space-y-2 border-b border-border pb-3">
 <div className="flex flex-wrap items-center gap-2 sm:gap-3">
   <button
     type="button"
     onClick={() => requestCloseEditor()}
     className="inline-flex h-11 w-11 shrink-0 items-center justify-center hover:bg-surface-muted rounded-[var(--radius-button)] transition text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
     title={fromAdminConsole ? 'Retour au catalogue Super Admin' : 'Retour à mes modèles'}
     aria-label={fromAdminConsole ? 'Retour au catalogue Super Admin' : 'Retour à mes modèles'}
   >
     <ArrowLeft className="w-5 h-5" />
   </button>
   <div className="min-w-0 flex-1 basis-48 flex items-center gap-2">
     <div className="relative min-w-0 flex-1 max-w-md group">
       <input
         type="text"
         value={templateName}
         onChange={(e) => setTemplateName(e.target.value)}
         maxLength={120}
         className="w-full min-w-0 text-lg font-semibold text-foreground bg-transparent border-b border-transparent hover:border-border focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 pr-6 py-1 transition"
         placeholder="Nom de la carte"
         aria-label="Nom de la carte"
       />
       <Edit3 className="w-3.5 h-3.5 text-muted/50 group-hover:text-muted pointer-events-none absolute right-1 top-1/2 -translate-y-1/2 transition-colors" aria-hidden />
     </div>
     {fromAdminConsole ? (
       <span className="hidden sm:inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-primary bg-primary/10 border border-primary/20 px-2 py-0.5 rounded-md" title="L’enregistrement synchronise le catalogue public">
         <Globe className="w-3 h-3" aria-hidden />
         Catalogue
       </span>
     ) : null}
     {draftSavedAt ? (
       <span
         className="shrink-0 inline-flex items-center gap-1.5 text-xs font-semibold text-festive-accent bg-festive-accent/10 border border-festive-accent/20 pl-2 pr-1 py-0.5 rounded-md whitespace-nowrap"
         title={`Brouillon gardé sur cet appareil à ${draftSavedAt}. Les invités ne voient rien avant l’enregistrement.`}
         role="status"
       >
         <span className="w-1.5 h-1.5 rounded-full bg-festive-accent" aria-hidden />
         <span>Non enregistré</span>
         <button
           type="button"
           onClick={() => {
             try {
               localStorage.removeItem(draftKey);
               setDraftSavedAt(null);
             } catch {
               /* ignore */
             }
           }}
           className="ml-0.5 inline-flex h-6 w-6 items-center justify-center rounded hover:bg-festive-accent/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
           aria-label="Effacer le brouillon local"
           title="Effacer le brouillon local"
         >
           <X className="w-3 h-3" aria-hidden />
         </button>
       </span>
     ) : null}
   </div>
   <div className="flex flex-wrap items-center gap-2 ml-auto">
     {rsvpReportingIssues.length > 0 ? (
       <span
         role="status"
         className="hidden md:inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded-lg px-2.5 py-1.5"
         title={rsvpReportingIssues[0]}
       >
         <AlertCircle className="w-3.5 h-3.5" aria-hidden />
         Formulaire à finaliser
       </span>
     ) : canvasElements.some((el) => el.type === 'rsvp-block') ? (
       <span
         role="status"
         className="hidden xl:inline-flex items-center gap-1.5 text-xs font-semibold text-primary bg-primary/10 border border-primary/20 rounded-lg px-2.5 py-1.5"
       >
         <CheckCircle2 className="w-3.5 h-3.5" aria-hidden />
         Formulaire prêt
       </span>
     ) : null}
     <div className="flex items-center gap-0.5 border border-border rounded-[var(--radius-button)] p-0.5 bg-surface">
       <button
         type="button"
         onClick={handleStudioUndo}
         disabled={studioHistoryIndex <= 0}
         className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:text-foreground hover:bg-surface-muted transition disabled:opacity-30 cursor-pointer"
         title="Annuler (Ctrl+Z)"
         aria-label="Annuler la dernière action"
       >
         <Undo2 className="w-4 h-4" />
       </button>
       <button
         type="button"
         onClick={handleStudioRedo}
         disabled={studioHistoryIndex >= studioHistory.length - 1}
         className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:text-foreground hover:bg-surface-muted transition disabled:opacity-30 cursor-pointer"
         title="Rétablir (Ctrl+Y)"
         aria-label="Rétablir la dernière action"
       >
         <Redo2 className="w-4 h-4" />
       </button>
       <button
         type="button"
         onClick={() => setStudioHistoryModalOpen(true)}
         className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:text-foreground hover:bg-surface-muted transition cursor-pointer"
         title="Historique des actions"
         aria-label="Ouvrir l’historique des actions"
       >
         <History className="w-4 h-4" />
       </button>
     </div>
     {bgImageUrl ? (
       <button
         type="button"
         disabled={aiImageDownloading}
         onClick={async () => {
           if (!bgImageUrl || aiImageDownloading) return;
           setAiImageDownloading(true);
           try {
             await downloadAiGeneratedImage(bgImageUrl);
           } finally {
             setAiImageDownloading(false);
           }
         }}
         className="inline-flex h-11 w-11 items-center justify-center border border-border rounded-[var(--radius-button)] text-muted hover:border-primary hover:text-primary transition disabled:opacity-60"
         title="Télécharger l’image de fond"
         aria-label="Télécharger l’image de fond"
       >
         {aiImageDownloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
       </button>
     ) : null}
     <button
       type="button"
       onClick={() => setShowGuestPreview((v) => !v)}
       aria-pressed={showGuestPreview}
       className={`inline-flex min-h-11 items-center justify-center gap-2 px-3.5 border font-semibold rounded-[var(--radius-button)] text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${
         showGuestPreview
           ? 'border-primary bg-primary/10 text-primary'
           : 'border-border text-foreground hover:border-primary hover:text-primary'
       }`}
     >
       <Eye className="w-4 h-4" />
       <span className="hidden sm:inline">{showGuestPreview ? 'Revenir à l’édition' : 'Voir comme un invité'}</span>
       <span className="sm:hidden">{showGuestPreview ? 'Éditer' : 'Aperçu'}</span>
     </button>
     {/* Brouillon : proposé pour un nouveau modèle ou un brouillon en cours (hors quota des modèles utilisables). */}
     {draftsEnabled && (!editingTemplateId || editingIsDraft) ? (
       <button
         type="button"
         onClick={() => void handleSaveTemplate({ asDraft: true })}
         disabled={saving}
         title="Garder ce modèle en brouillon : modifiable, mais pas encore utilisable pour vos invitations."
         className="inline-flex min-h-11 items-center justify-center gap-2 px-3.5 border border-border text-foreground font-semibold rounded-[var(--radius-button)] text-sm transition hover:border-primary hover:text-primary disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
       >
         <PenLine className="w-4 h-4" />
         <span className="hidden sm:inline">{editingIsDraft ? 'Enregistrer le brouillon' : 'Brouillon'}</span>
         <span className="sm:hidden">Brouillon</span>
       </button>
     ) : null}
     <button
       type="button"
       onClick={() => void handleSaveTemplate({ asDraft: false })}
       disabled={saving}
       title={rsvpReportingIssues.length > 0 ? rsvpReportingIssues[0] : undefined}
       className="inline-flex min-h-11 items-center justify-center gap-2 px-5 bg-primary-solid hover:bg-primary-solid-hover text-primary-foreground font-semibold rounded-[var(--radius-button)] text-sm transition disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2"
     >
       {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : editingIsDraft ? <Send className="w-4 h-4" /> : <Save className="w-4 h-4" />}
       {saving ? 'Enregistrement…' : editingIsDraft ? 'Publier' : 'Enregistrer'}
     </button>
   </div>
 </div>
 {isSuperAdmin && (
 <div className="flex flex-wrap items-center gap-2 sm:pl-14">
 <label className="text-xs font-bold text-muted "htmlFor="template-scope">
 Visible pour
 </label>
 <select
 id="template-scope"
 value={selectedTenantId}
 onChange={(e) => setSelectedTenantId(e.target.value)}
 className="text-xs font-bold text-foreground bg-surface-muted border border-border rounded-lg px-2 py-1.5 min-h-[44px] focus:outline-none focus:border-primary"
 title="Global = catalogue EventMaster. Privé = une organisation uniquement."
 >
 <option value="">Toutes les organisations (catalogue)</option>
 {tenants.map((t) => (
 <option key={t.id} value={t.id}>
 Organisation · {t.name}
 </option>
 ))}
 </select>
 {!selectedTenantId && (
 <>
 <label className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-bold text-primary cursor-pointer px-2 rounded-lg hover:bg-primary/5 focus-within:ring-2 focus-within:ring-primary/40">
 <input
 type="checkbox"
 checked={showOnLanding}
 onChange={(e) => setShowOnLanding(e.target.checked)}
 className="rounded text-primary focus:ring-primary"
 />
 Afficher sur la page d&apos;accueil
 </label>
 <label htmlFor="template-ai-token-cost-header" className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-bold text-muted px-2">
 <span>Jetons IA</span>
 <input
 id="template-ai-token-cost-header"
 type="number"
 min={1}
 max={50}
 value={aiTokenCost}
 aria-label="Coût en jetons IA pour utiliser ce modèle comme base"
 onChange={(e) => {
   const next = Math.round(Number(e.target.value));
   setAiTokenCost(Number.isFinite(next) ? Math.min(50, Math.max(1, next)) : AI_INVITATION_COMPOSE_TOKEN_COST);
 }}
 className="w-16 rounded-lg border border-border bg-surface-muted px-2 py-1.5 text-xs font-bold text-foreground focus:outline-none focus:border-primary"
 title="Coût en jetons pour utiliser ce modèle comme base IA"
 />
 </label>
 </>
 )}
 </div>
 )}
 </header>

 {success && (
 <div
 role="status"
 aria-live="polite"
 className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-500/40 text-emerald-900 dark:text-emerald-100 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-sm shadow-md ring-1 ring-emerald-500/20 animate-in fade-in"
 >
 <div className="flex items-start gap-3 min-w-0 flex-1">
   <div className="p-1 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5">
     <CheckCircle2 className="w-5 h-5" />
   </div>
   <p className="min-w-0 text-sm text-foreground leading-relaxed break-words">{success}</p>
 </div>
 <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
   <button
     type="button"
     onClick={() => setSuccess('')}
     className="p-1.5 rounded-lg text-muted hover:text-foreground hover:bg-emerald-500/10 transition-colors"
     aria-label="Fermer la notification"
   >
     <X className="w-4 h-4" />
   </button>
 </div>
 </div>
 )}

 {error && (
 <div
 role="alert"
 aria-live="assertive"
 className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-500/40 text-rose-900 dark:text-rose-100 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-sm shadow-md ring-1 ring-rose-500/20 animate-in fade-in"
 >
 <div className="flex items-start gap-3 min-w-0 flex-1">
   <div className="p-1 rounded-full bg-rose-500/20 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5">
     <AlertCircle className="w-5 h-5" />
   </div>
   <p className="min-w-0 text-sm text-rose-800 dark:text-rose-200 leading-relaxed break-words">{error}</p>
 </div>
 <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
   {error.toLowerCase().includes('jeton') ? (
     <button
       type="button"
       onClick={() => setAiTokenModalOpen(true)}
       className="min-h-9 px-3.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs transition"
     >
       Recharger des jetons
     </button>
   ) : null}
   <button
     type="button"
     onClick={() => setError('')}
     className="p-1.5 rounded-lg text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 transition-colors"
     aria-label="Fermer le message d’erreur"
   >
     <X className="w-4 h-4" />
   </button>
 </div>
 </div>
 )}

 {/* Editor Workspace — canvas leads; denser sticky rails support */}
 <div className="grid grid-cols-1 lg:grid-cols-[minmax(15rem,17rem)_minmax(0,1fr)_minmax(14rem,16rem)] gap-4 lg:gap-5 items-start max-lg:flex-1 max-lg:min-h-0 max-lg:overflow-y-auto">
 {/* Left Toolbox — Contenu | Style */}
 <aside className={cn(
  'order-2 lg:order-1 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-5.5rem)] lg:overflow-y-auto overscroll-contain bg-surface border border-border rounded-[var(--radius-card)] p-4 space-y-4',
  mobilePane === 'tools' ? 'max-lg:block' : 'max-lg:hidden',
 )}>
<div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-surface-muted border border-border" role="tablist" aria-label="Outils du studio">
 {([
   { id: 'ai', label: 'IA', icon: Wand2 },
   { id: 'content', label: 'Ajouter', icon: PlusCircle },
   { id: 'style', label: 'Apparence', icon: Palette },
 ] as const).map((tab) => {
   const TabIcon = tab.icon;
   const active = studioRail === tab.id;
   return (
     <button
       key={tab.id}
       type="button"
       role="tab"
       aria-selected={active}
       onClick={() => {
         setStudioRail(tab.id);
         if (tab.id === 'style') setSelectedElementId(null);
       }}
       className={cn(
         'min-h-11 py-2 rounded-lg text-xs font-bold transition inline-flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 cursor-pointer',
         active ? 'bg-surface text-foreground shadow-sm' : 'text-muted hover:text-foreground',
       )}
     >
       <TabIcon className={cn('w-3.5 h-3.5', active ? 'text-primary' : '')} aria-hidden />
       {tab.label}
     </button>
   );
 })}
 </div>

 {studioRail === 'ai' ? (
 <>
        {canUseCustomTemplates && (
          <div className="rounded-[var(--radius-card)] border border-border bg-surface p-3.5 space-y-2.5">
            <div className="min-w-0">
              <h3 className="text-xs font-bold text-foreground">
                Assistant IA
              </h3>
              <p className="text-xs text-muted leading-relaxed mt-0.5">
                Dès {AI_INVITATION_COMPOSE_TOKEN_COST} jetons.
              </p>
            </div>

            {isInviteBlocked ? (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-center space-y-1">
                <p className="text-xs text-muted leading-tight">
                  Assistant IA désactivé par l&apos;administration.
                </p>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  disabled={mockupImporting || imageUploading || aiComposeBusy}
                  onClick={() => openAiComposeModal()}
                  className="w-full min-h-11 flex items-center justify-center gap-2 p-2.5 rounded-[var(--radius-button)] border border-border bg-surface hover:bg-surface-muted text-foreground font-bold text-xs transition disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 cursor-pointer"
                >
                  {aiComposeBusy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Wand2 className="w-4 h-4" aria-hidden />}
                  {aiComposeBusy ? 'Création en cours…' : 'Créer une carte'}
                </button>

                {canvasElements.length > 0 && (
                  <button
                    type="button"
                    disabled={aiComposeBusy}
                    onClick={() =>
                      openAiComposeModal(
                        'Conserver la base du carton actuel. Retouche demandée : ',
                        { isAlteration: true },
                      )
                    }
                    className="w-full min-h-11 flex items-center justify-center gap-1.5 p-2 rounded-[var(--radius-button)] border border-border bg-surface hover:bg-surface-muted text-foreground font-bold text-xs transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                  >
                    <Sparkles className="w-3.5 h-3.5" aria-hidden />
                    Transformer cette carte
                  </button>
                )}
                <button
                  type="button"
                  disabled={aiComposeBusy}
                  onClick={() => openAiComposeModal(undefined, { coupleFaceSwap: true })}
                  className="w-full min-h-11 flex items-center justify-center gap-1.5 p-2 rounded-[var(--radius-button)] border border-border bg-surface hover:bg-surface-muted text-foreground font-bold text-xs transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                >
                  <Users className="w-3.5 h-3.5" aria-hidden />
                  Mettre les visages du couple
                </button>
              </>
            )}

          </div>
        )}

 {canUseMockupImport && (
 <div className="space-y-2">
 <h3 className="text-xs font-bold text-muted flex items-center gap-1.5">
 <Upload className="w-3.5 h-3.5" aria-hidden />
 Importer une carte existante
 </h3>
 <p className="text-xs text-muted leading-relaxed">
 Une photo ou capture de faire-part : l’IA peut la recréer, ou l’image sert de fond avec ses couleurs
 {canUseMockupOcr ? ' et son texte.' : '.'}
 </p>
 {ocrProgress !== null && (
 <p className="text-xs text-primary font-bold">Détection du texte… {ocrProgress}%</p>
 )}
 <input
 ref={mockupEditorInputRef}
 type="file"
 accept="image/jpeg,image/png,image/webp"
 className="hidden"
 onChange={(e) => handleMockupFileChange(e, false)}
 />
 <button
 type="button"
 disabled={mockupImporting || imageUploading || aiComposeBusy}
 onClick={() => mockupEditorInputRef.current?.click()}
 className="w-full flex items-center justify-center gap-2 p-3 border border-dashed border-border rounded-2xl hover:border-primary/40 hover:bg-surface-muted text-foreground font-bold text-xs transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
 >
 {mockupImporting ? (
 <Loader2 className="w-4 h-4 animate-spin" />
 ) : (
 <Upload className="w-4 h-4" />
 )}
 {mockupImporting ? 'Analyse en cours…' : 'Choisir une image'}
 </button>
 </div>
 )}

 {importedPalette && (
 <div className="space-y-2 pb-4 border-b border-border-subtle">
 <h3 className="text-xs font-bold text-muted ">Couleurs de la maquette</h3>
 <div className="flex flex-wrap gap-1.5">
 {(['primary', 'secondary', 'accent', 'background'] as const).map((key) => {
 const labels = {
 primary: 'Principal',
 secondary: 'Secondaire',
 accent: 'Accent',
 background: 'Fond',
 } as const;
 return (
 <button
 key={key}
 type="button"
 onClick={() => applyPaletteSlot(key)}
 className="inline-flex items-center gap-1 text-xs font-bold text-muted hover:opacity-80 transition"
 title={`Appliquer ${labels[key]} (${importedPalette[key]})`}
 >
 <span
 className="w-5 h-5 rounded-md border border-border shadow-sm"
 style={{ backgroundColor: importedPalette[key] }}
 />
 {labels[key]}
 </button>
 );
 })}
 </div>
 <div className="flex flex-wrap gap-x-3 gap-y-1">
 <button
 type="button"
 onClick={() => {
 if (!importedPalette) return;
 setCanvasElements((prev) =>
 prev.map((el) => {
 if (el.type !== 'text') return el;
 const size = parseInt(String(el.fontSize || '16'), 10);
 if (size >= 24) return { ...el, color: importedPalette.accent };
 return el;
 }),
 );
 }}
 className="text-xs font-bold text-primary hover:underline"
 >
 Appliquer l&apos;accent aux titres
 </button>
 <button
 type="button"
 onClick={() => {
 if (!importedPalette) return;
 setBgColor(importedPalette.background);
 setBgType('color');
 }}
 className="text-xs font-bold text-primary hover:underline"
 >
 Appliquer le fond à la carte
 </button>
 </div>
 </div>
 )}
 </>
 ) : studioRail === 'content' ? (
 <>
        <div className="space-y-2.5">
          <h3 className="text-xs font-bold text-muted">Infos de la carte</h3>
          <Input
            label="Couple, personne ou cérémonie"
            value={invitationHonorees}
            onChange={(e) => setInvitationHonorees(e.target.value)}
            placeholder="ex. Amina & Jean-Marc"
          />
          <Input
            label="Date de la cérémonie"
            type="date"
            value={invitationDate}
            onChange={(e) => setInvitationDate(e.target.value)}
          />
          <p className="text-xs text-muted leading-relaxed">S’affichent tout de suite sur la carte.</p>
          {canvasElements.some((el) => ['text', 'button', 'rsvp-block'].includes(el.type)) && (
            <button
              type="button"
              onClick={() => setQuickTextModalOpen(true)}
              className="w-full min-h-11 flex items-center justify-center gap-1.5 p-2 rounded-[var(--radius-button)] border border-border bg-surface hover:bg-surface-muted text-foreground font-bold text-xs transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              <Edit3 className="w-3.5 h-3.5 text-primary" aria-hidden />
              Modifier tous les textes
            </button>
          )}
        </div>

        <div className="space-y-2.5">
          <h3 className="text-xs font-bold text-muted">Ajouter sur la carte</h3>
          <div className="grid grid-cols-2 gap-2">
 <button 
              type="button"
 onClick={() => handleAddElement('text')}
              className="min-h-11 flex items-center gap-2.5 p-2.5 border border-border rounded-xl hover:border-primary/50 hover:bg-primary/5 text-foreground hover:text-primary font-semibold text-xs transition text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 cursor-pointer"
 >
              <span className="p-1.5 rounded-lg bg-surface-muted text-muted group-hover:bg-primary/10 group-hover:text-primary transition shrink-0">
                <Type className="w-4 h-4" />
              </span>
 <span>Texte</span>
 </button>
 <button 
              type="button"
 onClick={() => handleAddElement('button')}
              className="min-h-11 flex items-center gap-2.5 p-2.5 border border-border rounded-xl hover:border-primary/50 hover:bg-primary/5 text-foreground hover:text-primary font-semibold text-xs transition text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 cursor-pointer"
 >
              <span className="p-1.5 rounded-lg bg-surface-muted text-muted group-hover:bg-primary/10 group-hover:text-primary transition shrink-0">
                <Columns className="w-4 h-4" />
              </span>
 <span>Bouton</span>
 </button>
 <button 
              type="button"
 onClick={() => handleAddElement('image')}
              className="min-h-11 flex items-center gap-2.5 p-2.5 border border-border rounded-xl hover:border-primary/50 hover:bg-primary/5 text-foreground hover:text-primary font-semibold text-xs transition text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 cursor-pointer"
 >
              <span className="p-1.5 rounded-lg bg-surface-muted text-muted group-hover:bg-primary/10 group-hover:text-primary transition shrink-0">
                <Image className="w-4 h-4" />
              </span>
 <span>Image</span>
 </button>
 <button 
              type="button"
 onClick={() => handleAddElement('divider')}
              className="min-h-11 flex items-center gap-2.5 p-2.5 border border-border rounded-xl hover:border-primary/50 hover:bg-primary/5 text-foreground hover:text-primary font-semibold text-xs transition text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 cursor-pointer"
 >
              <span className="p-1.5 rounded-lg bg-surface-muted text-muted group-hover:bg-primary/10 group-hover:text-primary transition shrink-0">
                <Palette className="w-4 h-4" />
              </span>
 <span>Séparateur</span>
 </button>
 <button 
              type="button"
              onClick={() => handleAddElement('rsvp-block')}
              className="flex items-center gap-2.5 p-2.5 border border-border rounded-xl hover:border-primary/50 hover:bg-primary/5 text-foreground hover:text-primary font-semibold text-xs transition text-left group col-span-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 cursor-pointer"
            >
              <span className="p-1.5 rounded-lg bg-primary/10 text-primary transition shrink-0">
                <CheckSquare className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <span className="block font-bold">Formulaire de réponse à l’invitation</span>
                <span className="block text-xs text-muted font-normal">Validation de présence avec repas & accompagnants</span>
              </div>
            </button>
          </div>
          <div className="space-y-2 pt-1">
            <h3 className="text-xs font-bold text-muted">Illustrations</h3>
            <p className="text-[11px] text-muted leading-snug">
              Posez-les sur vos photos : couleur, dégradé, forme et plan se règlent ensuite à droite.
            </p>
            <IllustrationPicker color={importedPalette?.accent || '#c5a059'} onPick={addIllustration} />
          </div>
          <button
            type="button"
            onClick={() => setShowDecorTools((v) => !v)}
            className="w-full text-xs font-bold text-muted hover:text-primary py-1.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 rounded-lg border border-dashed border-border/80 hover:border-primary/40 cursor-pointer"
          >
            {showDecorTools ? 'Masquer les formes décoratives' : '+ Ajouter une courbe ou un triangle'}
          </button>
          {showDecorTools && (
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
 onClick={() => handleAddElement('curve')}
                className="flex items-center gap-2 p-2.5 border border-border rounded-xl hover:border-primary/50 hover:bg-primary/5 text-foreground hover:text-primary font-semibold text-xs transition text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 cursor-pointer"
 >
                <span className="p-1.5 rounded-lg bg-surface-muted text-muted group-hover:bg-primary/10 group-hover:text-primary transition shrink-0">
                  <Spline className="w-4 h-4" />
                </span>
 <span>Courbe</span>
 </button>
 <button 
                type="button"
 onClick={() => handleAddElement('triangle')}
                className="flex items-center gap-2 p-2.5 border border-border rounded-xl hover:border-primary/50 hover:bg-primary/5 text-foreground hover:text-primary font-semibold text-xs transition text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 cursor-pointer"
 >
                <span className="p-1.5 rounded-lg bg-surface-muted text-muted group-hover:bg-primary/10 group-hover:text-primary transition shrink-0">
                  <Triangle className="w-4 h-4" />
                </span>
 <span>Triangle</span>
 </button>
            </div>
          )}
 </div>

 <button
 type="button"
 onClick={() => {
 const themeFonts = getFontTheme(fontTheme);
 const palette = importedPalette || invitationColorThemes(tenant?.branding)[0].palette;
 const baseId = Date.now();
 const presets: CanvasElement[] = [
 {
 id: `${baseId}-t`,
 type: 'text',
 text: '{{title}}',
 color: palette.primary,
 fontSize: '28px',
 align: 'center',
 width: 'full',
 fontFamily: themeFonts.titleFont,
 bold: true,
 ...(layoutMode === 'free'
 ? { positionMode: 'absolute' as const, xPct: 8, yPct: 12, wPct: 84, zIndex: 1 }
 : { positionMode: 'flow' as const }),
 },
 {
 id: `${baseId}-d`,
 type: 'text',
 text: '{{date}} · {{location}}',
 color: palette.secondary,
 fontSize: '14px',
 align: 'center',
 width: 'full',
 fontFamily: themeFonts.bodyFont,
 ...(layoutMode === 'free'
 ? { positionMode: 'absolute' as const, xPct: 8, yPct: 28, wPct: 84, zIndex: 2 }
 : { positionMode: 'flow' as const }),
 },
 {
 id: `${baseId}-b`,
 type: 'button',
 text: 'Confirmer ma présence',
 color: palette.accent,
 fontSize: '15px',
 align: 'center',
 width: 'full',
 fontFamily: themeFonts.accentFont,
 buttonStyle: 'filled',
 buttonLink: '#rsvp-section',
 ...(layoutMode === 'free'
 ? { positionMode: 'absolute' as const, xPct: 20, yPct: 70, wPct: 60, zIndex: 3 }
 : { positionMode: 'flow' as const }),
 },
 ];
 setCanvasElements((prev) => [...prev, ...presets]);
 }}
 className="w-full flex items-center justify-center gap-2 p-2.5 border border-dashed border-primary/30 rounded-xl hover:bg-primary/5 text-primary font-bold text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
 >
 <Sparkles className="w-4 h-4" />
 Titre, date et bouton tout prêts
 </button>

        <div className="space-y-3 pt-3 border-t border-border-subtle">
          <h3 className="text-xs font-bold text-muted">Mise en page</h3>
        <div className="space-y-2">
          <h3 className="text-xs font-bold text-muted">Placement sur la carte</h3>
 <div className="grid grid-cols-1 gap-1.5">
 <button
 type="button"
 onClick={() => convertToFlowLayout()}
              title="Les éléments se placent les uns sous les autres"
              aria-pressed={layoutMode === 'flow'}
              className={`min-h-11 py-2 px-2.5 rounded-[var(--radius-button)] text-xs font-bold border transition flex items-center justify-center gap-1.5 cursor-pointer ${
 layoutMode === 'flow'
                  ? 'border-primary bg-primary/10 text-primary shadow-2xs'
                  : 'border-border text-muted hover:bg-surface-muted hover:text-foreground'
 }`}
 >
              <Layers className="w-3.5 h-3.5" />
              <span>L’un sous l’autre</span>
 </button>
 <button
 type="button"
 onClick={() => (layoutMode === 'free' ? setLayoutMode('free') : convertToFreeLayout())}
              title="Glissez-déposez librement sur la carte"
              aria-pressed={layoutMode === 'free'}
              className={`min-h-11 py-2 px-2.5 rounded-[var(--radius-button)] text-xs font-bold border transition flex items-center justify-center gap-1.5 cursor-pointer ${
 layoutMode === 'free'
                  ? 'border-primary bg-primary/10 text-primary shadow-2xs'
                  : 'border-border text-muted hover:bg-surface-muted hover:text-foreground'
 }`}
 >
              <Move className="w-3.5 h-3.5" />
              <span>Glisser où je veux</span>
 </button>
 </div>
 </div>
        <EditorialLayoutPicker onSelect={applyEditorialLayout} selectedId={editorialLayoutId} />
        </div>
 </>
 ) : (
 <>
 <div className="space-y-3">
 <h3 className="text-xs font-bold text-muted ">Thèmes de couleurs</h3>
 <div className="grid grid-cols-2 gap-2">
 {(showAllThemes
 ? invitationColorThemes(tenant?.branding)
 : invitationColorThemes(tenant?.branding).filter((theme) => theme.id !== 'cyber-neon').slice(0, 4)
 ).map((theme) => (
 <button 
 key={theme.id}
 type="button"
 onClick={() => applyColorTheme(theme.id, true)}
 className={`text-left p-2 rounded-xl border transition ${
 colorThemeId === theme.id
 ? 'border-primary bg-primary/5'
 : 'border-border hover:border-primary hover:bg-primary/5'
 }`}
 title={theme.description}
 >
 <div className="flex gap-0.5 mb-1.5">
 {(['primary', 'secondary', 'accent', 'background'] as const).map((k) => (
 <span
 key={k}
 className="w-3.5 h-3.5 rounded-sm border border-border/80"
 style={{ backgroundColor: theme.palette[k] }}
 />
 ))}
 </div>
 <span className="text-xs font-bold text-foreground block leading-tight">{theme.name}</span>
 </button>
 ))}
 </div>
 {invitationColorThemes(tenant?.branding).length > 4 && (
 <button
 type="button"
 onClick={() => setShowAllThemes((v) => !v)}
 className="w-full min-h-11 text-xs font-bold text-primary hover:underline"
 >
 {showAllThemes ? 'Moins de thèmes' : 'Autres ambiances (soirée, néon)'}
 </button>
 )}
 </div>

 <div className="space-y-2">
 <h3 className="text-xs font-bold text-muted ">Typographie</h3>
 <select
 value={fontTheme}
 onChange={(e) => setFontTheme(e.target.value)}
 className="w-full px-3 py-2 bg-surface-muted border border-border rounded-xl text-xs font-semibold text-foreground focus:outline-none focus:border-primary"
 >
 {FONT_THEMES.map((t) => (
 <option key={t.id} value={t.id}>{t.name}</option>
 ))}
 </select>
 <button
 type="button"
 onClick={() => applyCurrentFontTheme(true)}
 className="w-full text-xs font-bold text-primary hover:bg-primary/5 py-1.5 rounded-lg transition"
 >
 Appliquer aux textes de la carte
 </button>
 </div>

 {/* Canvas dimensions */}
 <div className="space-y-3 p-3 rounded-2xl border border-primary/20 bg-primary/10">
          <h4 className="text-xs font-bold text-primary flex items-center gap-1.5">
 <Layout className="w-3.5 h-3.5" />
 Taille du modèle
 </h4>
 <div className="space-y-1.5">
            <label className="text-xs font-bold text-muted ">Format prédéfini</label>
 <select
 value={canvasSizePreset}
 onChange={(e) => handleCanvasPresetChange(e.target.value as CanvasSizePreset)}
              className="w-full px-3 py-2 bg-surface-muted border border-border rounded-xl text-xs font-semibold text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
 >
 {Object.entries(CANVAS_SIZE_PRESETS).map(([key, preset]) => (
 <option key={key} value={key}>{preset.label}</option>
 ))}
 <option value="custom">Personnalisé</option>
 </select>
 </div>
 <div className="grid grid-cols-2 gap-2">
 <div className="space-y-1">
              <label className="text-xs font-bold text-muted uppercase">Largeur (px)</label>
 <input
 type="number"
 min={280}
 max={1200}
 value={canvasWidth}
 onChange={(e) => {
 setCanvasSizePreset('custom');
 setCanvasWidth(Number(e.target.value) || CANVAS_SIZE_PRESETS.standard.width);
 }}
                className="w-full px-2.5 py-1.5 bg-surface-muted border border-border rounded-lg text-xs text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
 />
 </div>
 <div className="space-y-1">
              <label className="text-xs font-bold text-muted uppercase">Hauteur min. (px)</label>
 <input
 type="number"
 min={400}
 max={1600}
 value={canvasHeight}
 onChange={(e) => {
 setCanvasSizePreset('custom');
 setCanvasHeight(Number(e.target.value) || CANVAS_SIZE_PRESETS.standard.height);
 }}
                className="w-full px-2.5 py-1.5 bg-surface-muted border border-border rounded-lg text-xs text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
 />
 </div>
 </div>
 <p className="text-xs text-muted leading-relaxed">
 Utilisée pour l&apos;aperçu, l&apos;invitation de réponse et les cartes du catalogue.
 </p>
 </div>

 {/* Background Type */}
 <div className="space-y-1.5">
 <label className="text-xs font-bold text-muted ">Type d'arrière-plan</label>
 <div className="grid grid-cols-3 gap-1.5">
 {[
 { id: 'color', label: 'Couleur' },
 { id: 'pattern', label: 'Texture' },
 { id: 'image', label: 'Image' }
 ].map((type) => (
 <button
 key={type.id}
 type="button"
 onClick={() => setBgType(type.id as any)}
 className={`py-1.5 border rounded-lg text-xs font-bold transition ${bgType === type.id ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted hover:bg-surface-muted'}`}
 >
 {type.label}
 </button>
 ))}
 </div>
 </div>

 {/* Background Color Picker (For color and pattern types) */}
 {bgType !== 'image' && (
 <div className="space-y-2">
 <label className="text-xs font-bold text-muted block">Couleur de fond</label>
 <div className="flex gap-2">
 <input 
 type="color" 
 value={bgColor.startsWith('#') ? bgColor : '#faf8f5'}
 onChange={(e) => setBgColor(e.target.value)}
 className="w-8 h-8 rounded-lg border border-border cursor-pointer overflow-hidden p-0"
 />
 <input 
 type="text" 
 value={bgColor}
 onChange={(e) => setBgColor(e.target.value)}
 className="flex-1 px-3 py-1.5 bg-surface-muted border border-border rounded-xl text-xs focus:outline-none focus:border-primary transition font-mono"
 />
 </div>

 {/* Luxury Predefined Background Palette */}
 <button
 type="button"
 onClick={() => setStyleAdvancedOpen((v) => !v)}
 className="text-xs font-bold text-primary hover:underline"
 >
 {styleAdvancedOpen ? 'Masquer les fonds recommandés' : 'Fonds recommandés'}
 </button>
 {styleAdvancedOpen && (
 <div className="flex flex-wrap gap-1.5 pt-1">
 {[
 { hex: '#faf8f5', name: 'Blanc Pur' },
 { hex: '#faf6f0', name: 'Ivoire Doux' },
 { hex: '#f4f1ea', name: 'Lin Naturel' },
 { hex: '#f3e0da', name: 'Rose Poudré' },
 { hex: '#e2e8f0', name: 'Gris Perle' },
 { hex: '#7d8c5c', name: 'Vert Sauge' },
 { hex: '#58111a', name: 'Bourgogne' },
 { hex: '#1d2d44', name: 'Bleu Nuit' },
 { hex: '#1e1b18', name: 'Noir Ébène' },
 ].map((c) => (
 <button
 key={c.hex}
 type="button"
 onClick={() => setBgColor(c.hex)}
 className="w-6 h-6 rounded-full border border-border shadow-sm transition hover:scale-110"
 style={{ backgroundColor: c.hex }}
 title={c.name}
 />
 ))}
 </div>
 )}
 </div>
 )}

 {/* Pattern Selector */}
 {bgType === 'pattern' && (
 <div className="space-y-1.5">
 <label className="text-xs font-bold text-muted ">Style de Texture</label>
 <select 
 value={bgPattern}
 onChange={(e) => setBgPattern(e.target.value as any)}
 className="w-full px-3 py-2 bg-surface-muted border border-border rounded-xl text-xs focus:outline-none focus:border-primary transition"
 >
 <option value="none">Aucune texture</option>
 <option value="paper">Papier grainé de luxe (Hassan Raza)</option>
 <option value="watercolor">Aquarelle artistique (Ananya & Rishabh)</option>
 <option value="boho">Boho Botanique (Feuillage Ornemental)</option>
 <option value="linen">Lin de luxe (Tissu texturé)</option>
 <option value="marble">Marbre blanc (Veines dorées)</option>
 <option value="gold-dust">Poussière d'or (Scintillant)</option>
 <option value="parchment">Parchemin ancien (Kraft)</option>
 <option value="velvet">Velours royal (Sombre)</option>
                    <option value="vellum">Vellum givré / Verre translucide (Tendance 2026)</option>
                    <option value="art-deco-geom">Art Déco Géométrique Doré (Gatsby)</option>
                    <option value="kuba-weave">Tissage Royal Kuba (Afro-Luxe)</option>
                    <option value="deckled-cotton">Papier Coton Artisanal Pressé (Letterpress)</option>
                    <option value="celestial">Nuit Céleste & Étoiles (Cosmique)</option>
 </select>
 </div>
 )}

 {/* Global Image Upload */}
 {bgType === 'image' && (
 <div className="space-y-4">
 <div className="space-y-1.5">
 <label className="text-xs font-bold text-muted ">Image de fond</label>
 <input 
 type="file" 
 accept="image/*"
 onChange={handleGlobalImageUpload}
 className="w-full text-xs text-muted file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-primary/10 file:text-primary hover:file:bg-primary/15 cursor-pointer"
 />
 </div>
 <div className="space-y-1.5">
 <label className="text-xs font-bold text-muted ">Ou URL d'image de fond</label>
 <input 
 type="text" 
 value={bgImageUrl}
 onChange={(e) => setBgImageUrl(e.target.value)}
 placeholder="https://images.unsplash.com/..."
 className="w-full px-3 py-1.5 bg-surface-muted border border-border rounded-xl text-xs focus:outline-none focus:border-primary transition"
 />
 </div>
 {bgImageUrl && (
 <div className="space-y-3">
            {aiSafetyFallbackNotice && (
              <div className="p-3 bg-surface border border-border rounded-xl flex items-start gap-2.5 shadow-2xs">
                <Sparkles className="w-4 h-4 text-primary shrink-0 mt-0.5" aria-hidden />
                <div className="text-xs text-muted">
                  <span className="font-semibold text-foreground block">Décor thématique sans visage appliqué</span>
                  Le filtre de sécurité du modèle d’image a préservé un arrière-plan décoratif de haute qualité. Vous pouvez insérer votre photo directement dans le cadre ou réajuster vos références.
                </div>
              </div>
            )}

 {aiVariants.length > 1 && (
   <div className="space-y-1.5 pt-1">
     <label className="text-xs font-bold text-muted flex items-center justify-between">
       <span>Fidèle ou ample ({aiVariants.length})</span>
       <span className="text-xs text-primary lowercase font-normal">cliquez pour basculer</span>
     </label>
     <div className="grid grid-cols-2 gap-2">
       {aiVariants.map((varUrl, idx) => {
         const isSelected = bgImageUrl === varUrl;
         return (
           <button
             key={varUrl}
             type="button"
             onClick={() => setBgImageUrl(varUrl)}
             className={`relative aspect-[9/16] rounded-xl overflow-hidden border-2 transition group ${isSelected ? 'border-primary shadow-md ring-2 ring-primary/30' : 'border-border hover:border-primary/50'}`}
           >
             <img src={varUrl} alt={idx === 0 ? 'Proposition fidèle' : 'Proposition ample'} className="w-full h-full object-cover" />
             <span className={`absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-md text-xs font-bold ${isSelected ? 'bg-primary-solid text-primary-foreground shadow-xs' : 'bg-foreground/70 text-background'}`}>
               {idx === 0 ? 'Fidèle' : 'Ample'} {isSelected && '✓'}
             </span>
           </button>
         );
       })}
     </div>
   </div>
 )}

 <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
 <button
 type="button"
 onClick={() => handleOpenCropper('background')}
 className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-4 bg-primary/10 hover:bg-primary/15 text-primary font-bold rounded-xl text-xs transition border border-primary/20 shadow-sm"
 >
 <Crop className="w-3.5 h-3.5" />
 Rogner l'image de fond
 </button>
 <button
 type="button"
 disabled={aiImageDownloading}
 onClick={async () => {
 if (!bgImageUrl || aiImageDownloading) return;
 setAiImageDownloading(true);
 try {
 await downloadAiGeneratedImage(bgImageUrl);
 } finally {
 setAiImageDownloading(false);
 }
 }}
 className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-4 bg-primary/10 hover:bg-primary/15 text-primary font-bold rounded-xl text-xs transition border border-primary/20 shadow-sm disabled:opacity-60"
 >
 {aiImageDownloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
 Télécharger l'image
 </button>
 </div>
 </div>
 )}
 </div>
 )}

 {/* Frame Type Selection */}
 <div className="space-y-1.5">
 <label className="text-xs font-bold text-muted ">Style d'Encadrement / Cadre</label>
 <select 
 value={frameType}
 onChange={(e) => setFrameType(e.target.value as any)}
 className="w-full px-3 py-2 bg-surface-muted border border-border rounded-xl text-xs focus:outline-none focus:border-primary transition"
 >
 <option value="none">Aucun cadre (Bords normaux)</option>
 <option value="arch">Arche Royale de Luxe (Ananya / Watercolor)</option>
 <option value="double-border">Double Bordure Fine (Hassan Raza / Boho)</option>
 <option value="gold-border">Bordure Or Lumineuse (Luxury Modern)</option>
                    <option value="art-deco">Art Déco Gatsby Doré (Symétrie & Chevrons)</option>
                    <option value="deckled">Papier Artisanal Bords Frangés (Deckled Edge)</option>
                    <option value="embossed-arch">Arche en Gaufrage à Sec (Quiet Luxury 2026)</option>
                    <option value="passport-vip">Passeport Diplomatique / Billet VIP</option>
                    <option value="frosted-glass">Verre Dépoli & Reflets Translucides</option>
 <option value="floral-wreath">Couronne Florale Dorée (Centre)</option>
 <option value="floral-arch">Arche de Roses Rouges (Haut)</option>
 <option value="boho-dried">Feuillage Séché Boho (Coins)</option>
 <option value="gold-leaves-circle">Cercle de Feuilles d'Or et Perles</option>
 <option value="minimal-leaves">Feuilles Minimalistes (Angles)</option>
 </select>
 </div>

 {/* Floral Customization Panel */}
 {frameType === 'floral-arch' && (
 <div className="space-y-4 border-t border-border-subtle pt-4">
 <div className="space-y-1.5">
 <label className="text-xs font-bold text-muted ">Type de Fleurs</label>
 <select 
 value={floralType}
 onChange={(e) => setFloralType(e.target.value as any)}
 className="w-full px-3 py-2 bg-surface-muted border border-border rounded-xl text-xs focus:outline-none focus:border-primary transition"
 >
 <option value="roses">Roses de Luxe (Mariage Royal)</option>
 <option value="cherry-blossom">Fleurs de Cerisier (Romantique)</option>
 <option value="gold-leaves">Feuillage d'Or & Perles (Prestige)</option>
 <option value="sunflowers">Tournesols Lumineux (Chaleureux)</option>
 <option value="eucalyptus">Eucalyptus & Baies (Boho Chic)</option>
 </select>
 </div>

 <div className="space-y-1.5">
 <label className="text-xs font-bold text-muted block">Couleur des Fleurs</label>
 <div className="flex gap-2">
 <input 
 type="color" 
 value={floralColor.startsWith('#') ? floralColor : '#b91c1c'}
 onChange={(e) => setFloralColor(e.target.value)}
 className="w-8 h-8 rounded-lg border border-border cursor-pointer overflow-hidden p-0"
 />
 <input 
 type="text" 
 value={floralColor}
 onChange={(e) => setFloralColor(e.target.value)}
 className="flex-1 px-3 py-1.5 bg-surface-muted border border-border rounded-xl text-xs focus:outline-none focus:border-primary transition font-mono"
 />
 </div>
 </div>

 <div className="space-y-1.5">
 <label className="text-xs font-bold text-muted flex justify-between">
 <span>Densité de l'Arche</span>
 <span className="text-primary font-extrabold">{floralDensity} fleurs</span>
 </label>
 <input 
 type="range" 
 min="15" 
 max="80" 
 value={floralDensity}
 onChange={(e) => setFloralDensity(parseInt(e.target.value))}
 className="w-full accent-[var(--primary)] cursor-pointer"
 />
 </div>
 </div>
 )}
 </>
 )}
 </aside>

 {/* Center Canvas Preview */}
      <div className={cn(
        'order-1 lg:order-2 min-w-0 space-y-3',
        mobilePane === 'canvas' ? 'max-lg:block' : 'max-lg:hidden',
      )}>
        {/* HUD status bar above canvas */}
        <div className="flex flex-wrap items-center justify-between gap-2 min-h-[52px] px-3.5 py-2 rounded-2xl bg-surface border border-border/80 shadow-2xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-muted text-foreground text-xs font-semibold tabular-nums">
              <Layout className="w-3.5 h-3.5 text-primary" />
              <span>{canvasWidth} × {canvasHeight} px</span>
              <span className="text-muted font-normal hidden sm:inline">
                ({canvasSizePreset !== 'custom' ? (CANVAS_SIZE_PRESETS[canvasSizePreset as Exclude<CanvasSizePreset, 'custom'>]?.label.split(' (')[0] || canvasSizePreset) : 'Personnalisé'})
 </span>
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-primary/10 text-primary">
              {layoutMode === 'free' ? 'Glisser où je veux' : 'L’un sous l’autre'}
            </span>
 </div>
 
          <div className="flex items-center gap-1.5 ml-auto">
            {selectedElementId ? (
              <button
                type="button"
                onClick={() => setSelectedElementId(null)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold text-primary bg-primary/10 hover:bg-primary/20 transition cursor-pointer"
                title="Désélectionner l'élément actuel (Échap)"
              >
                <span>Désélectionner</span>
                <kbd className="hidden sm:inline px-1 py-0.5 text-xs font-mono rounded bg-surface border border-border/80 text-foreground">Échap</kbd>
              </button>
            ) : (
              <span className="text-xs text-muted hidden sm:inline">
                {showGuestPreview ? 'Aperçu invité : les champs automatiques sont remplis.' : 'Cliquez un élément pour le régler'}
              </span>
            )}

          </div>
        </div>

        <p className="lg:hidden text-center text-xs text-muted">
          Touchez un élément pour le régler.
        </p>

        <div className="w-full rounded-3xl bg-surface-muted/30 dark:bg-black/20 border border-border/60 p-4 sm:p-8 min-h-[560px] flex flex-col items-center justify-center relative overflow-hidden">
        <div className="flex flex-col items-center w-full gap-4">
 {/* Main Canvas Card */}
 <div 
 style={{
 ...getBackgroundStyle(bgType, bgColor, bgImageUrl, bgPattern),
 ...getStudioPreviewStyle({ canvasSizePreset, canvasWidth, canvasHeight }),
 }}
 className={`border border-border p-3 sm:p-8 shadow-md relative overflow-hidden transition-all duration-300 ${
 frameType === 'arch' ? 'rounded-t-[240px] border border-amber-200/60' : 'rounded-3xl'
 }`}
 >
 {/* Double Border Frame */}
 {frameType === 'double-border' && (
 <>
 <div className="absolute inset-3 border border-amber-500/20 rounded-2xl pointer-events-none" />
 <div className="absolute inset-4 border border-amber-500/10 rounded-2xl pointer-events-none" />
 </>
 )}

 {/* Gold Border Frame */}
 {frameType === 'gold-border' && (
 <div className="absolute inset-3 border border-amber-500/30 rounded-2xl pointer-events-none shadow-[0_0_15px_rgba(197,160,89,0.05)]" />
 )}

 {/* Floral Wreath Frame */}
 {frameType === 'floral-wreath' && (
 <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-25">
 <svg className="w-80 h-80 text-amber-600" viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="0.5">
 <circle cx="50" cy="50" r="35" strokeDasharray="2 2" />
 {[...Array(16)].map((_, i) => {
 const angle = (i * 22.5 * Math.PI) / 180;
 const x = 50 + 35 * Math.cos(angle);
 const y = 50 + 35 * Math.sin(angle);
 return (
 <g key={i} transform={`translate(${x}, ${y}) rotate(${i * 22.5 + 90})`}>
 <path d="M0,0 C-3,-6 0,-10 3,-6 C6,-3 3,0 0,0" fill="currentColor" fillOpacity="0.3" />
 <path d="M0,0 C3,-6 0,-10 -3,-6 C-6,-3 -3,0 0,0" fill="currentColor" fillOpacity="0.3" />
 </g>
 );
 })}
 </svg>
 </div>
 )}

 {/* Floral Arch Frame */}
 {frameType === 'floral-arch' && (
 <div className="absolute inset-0 pointer-events-none z-0">
 <svg className="w-full h-full" viewBox="0 0 400 600" fill="none" xmlns="http://www.w3.org/2000/svg">
 <defs>
 <radialGradient id={`floral-arch-grad-${floralColor.replace('#', '')}`} cx="50%" cy="50%" r="50%">
 <stop offset="0%" stopColor={lightenColor(floralColor, 40)} />
 <stop offset="60%" stopColor={floralColor} />
 <stop offset="100%" stopColor={darkenColor(floralColor, 40)} />
 </radialGradient>
 </defs>

 {/* Main Arch branches */}
 <path 
 d="M15,500 Q15,80 200,30 T385,500" 
 stroke={floralType === 'gold-leaves' ? '#d4af37' : '#3f492a'} 
 strokeWidth="3" 
 fill="none" 
 opacity="0.4"
 />
 <path 
 d="M30,500 Q30,100 200,50 T370,500" 
 stroke={floralType === 'gold-leaves' ? '#b59410' : '#2d361e'} 
 strokeWidth="2" 
 fill="none" 
 opacity="0.3"
 />

 {/* Generate dense flowers and leaves along the arch */}
 {[...Array(floralDensity)].map((_, i) => {
 const t = i / (floralDensity - 1);
 // Parabolic arch formula:
 // x goes from 15 to 385
 const x = 15 + t * 370;
 // y is a parabola: high in the middle (y=30), low at the ends (y=480)
 const y = 30 + 4 * (480 - 30) * Math.pow(t - 0.5, 2);

 // Deterministic pseudo-random offsets for organic look
 const seed1 = Math.sin(i * 123.45);
 const seed2 = Math.cos(i * 678.90);
 const offsetX = seed1 * 15;
 const offsetY = seed2 * 15;
 const scale = 0.7 + Math.abs(seed1) * 0.6; // Scale between 0.7 and 1.3
 const rotation = seed2 * 180; // Random rotation

 const px = x + offsetX;
 const py = y + offsetY;

 // Skip some flowers near the bottom to make it cascade naturally (thinner at the bottom)
 const isNearBottom = t < 0.1 || t > 0.9;
 const skipFlower = isNearBottom && (i % 3 === 0);

 return (
 <g key={i} transform={`translate(${px}, ${py}) scale(${scale}) rotate(${rotation})`}>
 {/* Leaves (always render leaves behind flowers) */}
 {floralType !== 'gold-leaves' && (
 <>
 {/* Leaf 1 */}
 <path 
 d="M0,0 C-10,-15 -25,-10 -20,5 C-15,10 -5,5 0,0" 
 fill={floralType === 'eucalyptus' ? '#7d8c5c' : '#4d7c0f'} 
 opacity="0.85" 
 />
 {/* Leaf 2 */}
 <path 
 d="M0,0 C10,-15 25,-10 20,5 C15,10 5,5 0,0" 
 fill={floralType === 'eucalyptus' ? '#92a173' : '#3f6212'} 
 opacity="0.85" 
 />
 </>
 )}

 {/* Specific Flower Types */}
 {!skipFlower && (
 <>
 {floralType === 'roses' && (
 <>
 {/* Red Rose Petals */}
 <circle cx="0" cy="0" r="10" fill={`url(#floral-arch-grad-${floralColor.replace('#', '')})`} />
 <path d="M-6,-4 C-10,-10 -2,-12 -4,-6" fill={darkenColor(floralColor, 15)} opacity="0.9" />
 <path d="M6,-4 C10,-10 2,-12 4,-6" fill={darkenColor(floralColor, 15)} opacity="0.9" />
 <path d="M-6,4 C-10,10 -2,12 -4,6" fill={darkenColor(floralColor, 10)} opacity="0.9" />
 <path d="M6,4 C10,10 2,12 4,6" fill={darkenColor(floralColor, 10)} opacity="0.9" />
 {/* Rose Center */}
 <circle cx="0" cy="0" r="4" fill={darkenColor(floralColor, 30)} />
 <circle cx="0" cy="0" r="2" fill="#fef08a" opacity="0.8" />
 </>
 )}

 {floralType === 'cherry-blossom' && (
 <>
 {/* 5 Blossoms petals */}
 {[...Array(5)].map((_, j) => {
 const angle = (j * 72 * Math.PI) / 180;
 const rx = 8 * Math.cos(angle);
 const ry = 8 * Math.sin(angle);
 return (
 <path 
 key={j}
 d={`M0,0 C${rx * 1.5},${ry * 0.5} ${rx * 1.5},${ry * 1.5} 0,0`} 
 fill={floralColor} 
 stroke={darkenColor(floralColor, 20)}
 strokeWidth="0.5"
 />
 );
 })}
 <circle cx="0" cy="0" r="3" fill="#fef08a" />
 <circle cx="0" cy="0" r="1" fill="#ca8a04" />
 </>
 )}

 {floralType === 'gold-leaves' && (
 <>
 {/* Gold Leaf 1 */}
 <path 
 d="M0,0 C-8,-12 -18,-8 -15,4 C-12,8 -4,4 0,0" 
 fill={floralColor} 
 stroke={darkenColor(floralColor, 20)}
 strokeWidth="0.5"
 />
 {/* Gold Leaf 2 */}
 <path 
 d="M0,0 C8,-12 18,-8 15,4 C12,8 4,4 0,0" 
 fill={lightenColor(floralColor, 20)} 
 stroke={darkenColor(floralColor, 10)}
 strokeWidth="0.5"
 />
 {/* Gold Berries */}
 <circle cx="-2" cy="-6" r="2" fill="#ffffff" stroke={floralColor} strokeWidth="0.5" />
 <circle cx="2" cy="-6" r="1.5" fill="#fef3c7" stroke={floralColor} strokeWidth="0.5" />
 </>
 )}

 {floralType === 'sunflowers' && (
 <>
 {/* Sunflower Petals */}
 {[...Array(12)].map((_, j) => {
 const rot = j * 30;
 return (
 <ellipse 
 key={j}
 cx="0"
 cy="-8"
 rx="3"
 ry="7"
 fill={floralColor}
 transform={`rotate(${rot})`}
 />
 );
 })}
 {/* Center seed head */}
 <circle cx="0" cy="0" r="5" fill="#451a03" />
 <circle cx="0" cy="0" r="4" fill="#1c1917" stroke="#78350f" strokeWidth="0.5" />
 </>
 )}

 {floralType === 'eucalyptus' && (
 <>
 {/* Eucalyptus round leaves */}
 <circle cx="-5" cy="-5" r="8" fill={floralColor} opacity="0.9" />
 <circle cx="5" cy="5" r="7" fill={lightenColor(floralColor, 15)} opacity="0.9" />
 <circle cx="-2" cy="6" r="6" fill={darkenColor(floralColor, 15)} opacity="0.8" />
 {/* White berries */}
 <circle cx="4" cy="-4" r="2" fill="#ffffff" stroke="#cbd5e1" strokeWidth="0.5" />
 <circle cx="7" cy="-2" r="1.5" fill="#f1f5f9" stroke="#cbd5e1" strokeWidth="0.5" />
 </>
 )}
 </>
 )}
 </g>
 );
 })}
 </svg>
 </div>
 )}

 {/* Boho Dried Frame */}
 {frameType === 'boho-dried' && (
 <>
 <div className="absolute top-0 left-0 w-32 h-32 pointer-events-none opacity-25 text-amber-800">
 <svg className="w-full h-full" viewBox="0 0 100 100" fill="currentColor">
 <path d="M0,0 C20,10 40,30 50,50 C40,45 25,35 0,30 Z" />
 <path d="M0,0 C10,20 30,40 50,50 C45,40 35,25 30,0 Z" />
 <path d="M0,0 C15,15 35,35 50,50 Z" stroke="currentColor" strokeWidth="1" />
 </svg>
 </div>
 <div className="absolute bottom-0 right-0 w-32 h-32 pointer-events-none opacity-25 text-amber-800 transform rotate-180">
 <svg className="w-full h-full" viewBox="0 0 100 100" fill="currentColor">
 <path d="M0,0 C20,10 40,30 50,50 C40,45 25,35 0,30 Z" />
 <path d="M0,0 C10,20 30,40 50,50 C45,40 35,25 30,0 Z" />
 <path d="M0,0 C15,15 35,35 50,50 Z" stroke="currentColor" strokeWidth="1" />
 </svg>
 </div>
 </>
 )}

 {/* Gold Leaves Circle Frame */}
 {frameType === 'gold-leaves-circle' && (
 <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
 <svg className="w-80 h-80 text-amber-500" viewBox="0 0 100 100" fill="none">
 <circle cx="50" cy="50" r="38" stroke="currentColor" strokeWidth="0.5" />
 {[...Array(20)].map((_, i) => {
 const angle = (i * 18 * Math.PI) / 180;
 const x = 50 + 38 * Math.cos(angle);
 const y = 50 + 38 * Math.sin(angle);
 return (
 <g key={i} transform={`translate(${x}, ${y}) rotate(${i * 18 + 45})`}>
 <path d="M0,0 C2,-5 6,-7 8,-2 C6,3 2,3 0,0" fill="currentColor" fillOpacity="0.6" />
 <circle cx="-2" cy="-2" r="1" fill="#fef3c7" stroke="currentColor" strokeWidth="0.1" />
 </g>
 );
 })}
 </svg>
 </div>
 )}

 {/* Minimal Leaves Frame */}
 {frameType === 'minimal-leaves' && (
 <>
 <div className="absolute top-4 right-4 w-24 h-24 pointer-events-none opacity-30 text-emerald-800">
 <svg className="w-full h-full" viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="1">
 <path d="M10,90 Q50,50 90,10" />
 <path d="M50,50 Q60,30 75,25 Q65,45 50,50" fill="currentColor" fillOpacity="0.2" />
 <path d="M30,70 Q40,50 55,45 Q45,65 30,70" fill="currentColor" fillOpacity="0.2" />
 <path d="M70,30 Q80,10 95,5 Q85,25 70,30" fill="currentColor" fillOpacity="0.2" />
 </svg>
 </div>
 <div className="absolute bottom-4 left-4 w-24 h-24 pointer-events-none opacity-30 text-emerald-800 transform rotate-180">
 <svg className="w-full h-full" viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="1">
 <path d="M10,90 Q50,50 90,10" />
 <path d="M50,50 Q60,30 75,25 Q65,45 50,50" fill="currentColor" fillOpacity="0.2" />
 <path d="M30,70 Q40,50 55,45 Q45,65 30,70" fill="currentColor" fillOpacity="0.2" />
 <path d="M70,30 Q80,10 95,5 Q85,25 70,30" fill="currentColor" fillOpacity="0.2" />
 </svg>
 </div>
 </>
 )}

                {/* Art Déco Gatsby Frame */}
                {frameType === 'art-deco' && (
                  <div className="absolute inset-0 pointer-events-none z-0">
                    <svg className="w-full h-full text-amber-500" viewBox="0 0 400 600" fill="none" preserveAspectRatio="none">
                      <path d="M20,50 L20,20 L50,20 M350,20 L380,20 L380,50 M380,550 L380,580 L350,580 M50,580 L20,580 L20,550" stroke="currentColor" strokeWidth="2.5" opacity="0.8" />
                      <rect x="26" y="26" width="348" height="548" stroke="currentColor" strokeWidth="0.8" strokeDasharray="6 3" opacity="0.4" />
                      <rect x="32" y="32" width="336" height="536" stroke="currentColor" strokeWidth="1.2" opacity="0.6" />
                      <g transform="translate(200, 32)">
                        <path d="M-30,0 L0,-16 L30,0 L0,16 Z" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1" />
                        <line x1="-80" y1="0" x2="-35" y2="0" stroke="currentColor" strokeWidth="1" opacity="0.6" />
                        <line x1="35" y1="0" x2="80" y2="0" stroke="currentColor" strokeWidth="1" opacity="0.6" />
                        <circle cx="0" cy="0" r="3" fill="currentColor" />
                      </g>
                      <g transform="translate(200, 568)">
                        <path d="M-30,0 L0,-16 L30,0 L0,16 Z" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1" />
                        <line x1="-80" y1="0" x2="-35" y2="0" stroke="currentColor" strokeWidth="1" opacity="0.6" />
                        <line x1="35" y1="0" x2="80" y2="0" stroke="currentColor" strokeWidth="1" opacity="0.6" />
                        <circle cx="0" cy="0" r="3" fill="currentColor" />
                      </g>
                      <path d="M20,20 L45,45 M380,20 L355,45 M20,580 L45,555 M380,580 L355,555" stroke="currentColor" strokeWidth="1" opacity="0.5" />
                    </svg>
                  </div>
                )}

                {/* Deckled Edge Frame (Papier artisanal à bords frangés) */}
                {frameType === 'deckled' && (
                  <div className="absolute inset-2 border-2 border-dashed border-amber-600/35 rounded-2xl pointer-events-none shadow-[inset_0_0_24px_rgba(197,160,89,0.12)]">
                    <div className="absolute inset-1.5 border border-amber-500/25 rounded-xl" />
                  </div>
                )}

                {/* Embossed Arch Frame (Gaufrage à sec architectural) */}
                {frameType === 'embossed-arch' && (
                  <div className="absolute inset-3 rounded-t-[min(200px,36vw)] rounded-b-2xl pointer-events-none border border-black/5 dark:border-white/10 shadow-[inset_0_2px_5px_rgba(255,255,255,0.7),inset_0_-2px_5px_rgba(0,0,0,0.08),0_1px_3px_rgba(0,0,0,0.06)]">
                    <div className="absolute inset-2 rounded-t-[min(190px,34vw)] rounded-b-xl border border-black/5 dark:border-white/5 opacity-60" />
                  </div>
                )}

                {/* Passport VIP Frame */}
                {frameType === 'passport-vip' && (
                  <div className="absolute inset-0 pointer-events-none z-0">
                    <div className="absolute inset-3 border-2 border-amber-500/40 rounded-xl" />
                    <div className="absolute inset-4 border border-amber-500/25 rounded-lg border-dashed" />
                    <div className="absolute top-5 left-1/2 -translate-x-1/2 flex items-center gap-2 text-amber-500/70 text-[9px] font-black uppercase tracking-[0.25em] whitespace-nowrap">
                      <span>★</span>
                      <span>PASS OFFICIEL VIP</span>
                      <span>★</span>
                    </div>
                    <div className="absolute bottom-5 left-1/2 -translate-x-1/2 flex items-center gap-2 text-amber-500/50 text-[8px] font-mono tracking-widest whitespace-nowrap">
                      <span>№ 2026-VIP-OFFICIAL</span>
                    </div>
                  </div>
                )}

                {/* Frosted Glass Frame */}
                {frameType === 'frosted-glass' && (
                  <div className="absolute inset-2 rounded-2xl border border-white/60 dark:border-white/20 bg-white/20 dark:bg-white/5 shadow-[0_8px_32px_rgba(0,0,0,0.1),inset_0_1px_0_rgba(255,255,255,0.8)] pointer-events-none" />
 )}

 {/* Boho Botanical Corners */}
 {bgPattern === 'boho' && (
 <>
 {/* Top-Left Branch */}
 <svg className="absolute top-2 left-2 w-20 h-24 text-amber-800/15 pointer-events-none" viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
 <path d="M10,10 C30,15 60,35 70,70" />
 <path d="M25,14 C22,22 18,28 12,30 C18,26 24,22 28,15" fill="currentColor" fillOpacity="0.1" />
 <path d="M40,22 C38,32 32,40 24,44 C32,38 38,30 42,24" fill="currentColor" fillOpacity="0.1" />
 <path d="M55,35 C52,45 45,52 36,56 C45,50 52,42 56,36" fill="currentColor" fillOpacity="0.1" />
 <path d="M65,52 C62,62 55,68 46,72 C55,66 62,58 66,53" fill="currentColor" fillOpacity="0.1" />
 </svg>
 {/* Bottom-Right Branch */}
 <svg className="absolute bottom-2 right-2 w-20 h-24 text-amber-800/15 pointer-events-none transform rotate-180" viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
 <path d="M10,10 C30,15 60,35 70,70" />
 <path d="M25,14 C22,22 18,28 12,30 C18,26 24,22 28,15" fill="currentColor" fillOpacity="0.1" />
 <path d="M40,22 C38,32 32,40 24,44 C32,38 38,30 42,24" fill="currentColor" fillOpacity="0.1" />
 <path d="M55,35 C52,45 45,52 36,56 C45,50 52,42 56,36" fill="currentColor" fillOpacity="0.1" />
 <path d="M65,52 C62,62 55,68 46,72 C55,66 62,58 66,53" fill="currentColor" fillOpacity="0.1" />
 </svg>
 </>
 )}

 {/* Elements Grid Container */}
 <div
 ref={freeCanvasRef}
 className={
 layoutMode === 'free'
 ? 'absolute inset-0 z-10 w-full h-full'
 : 'relative z-10 flex flex-wrap gap-y-4 -mx-2'
 }
 >
 {layoutMode === 'free' && freeDragId && (
 <div className="pointer-events-none absolute inset-0 z-[60]" aria-hidden>
 {freeGuides.x.map((x) => (
 <div key={`gx-${x}`} className="absolute top-0 bottom-0 w-px bg-rose-500/80" style={{ left: `${x}%` }} />
 ))}
 {freeGuides.y.map((y) => (
 <div key={`gy-${y}`} className="absolute left-0 right-0 h-px bg-rose-500/80" style={{ top: `${y}%` }} />
 ))}
 </div>
 )}
 {selectedOverlay && (() => {
 const el = selectedOverlay.el;
 return (
 <div
 data-no-drag
 className="absolute pointer-events-none z-[70]"
 style={{
 left: `${el.xPct ?? 8}%`,
 top: `${el.yPct ?? 8}%`,
 width: `${el.wPct ?? 84}%`,
 height: selectedOverlay.h,
 transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
 }}
 >
 <span
 data-no-drag
 onPointerDown={(e) => startHandleDrag(e, el.id, 'width')}
 className="absolute top-1/2 -right-2 -translate-y-1/2 w-3 h-8 rounded-full bg-surface border-2 border-primary shadow cursor-ew-resize z-30 touch-none pointer-events-auto"
 title="Élargir ou rétrécir"
 aria-hidden
 />
 <span
 data-no-drag
 onPointerDown={(e) => startHandleDrag(e, el.id, 'scale')}
 className="absolute -bottom-2 -right-2 w-4 h-4 rounded-full bg-primary border-2 border-white shadow cursor-nwse-resize z-30 touch-none pointer-events-auto"
 title={el.type === 'text' || el.type === 'button' ? 'Agrandir (texte compris)' : 'Agrandir en gardant les proportions'}
 aria-hidden
 />
 <span
 data-no-drag
 onPointerDown={(e) => startHandleDrag(e, el.id, 'rotate')}
 className="absolute left-1/2 -bottom-9 -translate-x-1/2 w-6 h-6 rounded-full bg-surface border-2 border-primary text-primary shadow flex items-center justify-center cursor-grab z-30 touch-none pointer-events-auto"
 title="Faire pivoter (aimanté tous les 45°)"
 aria-hidden
 >
 <RotateCw className="w-3 h-3" />
 </span>
 {handleBadge && handleBadge.id === el.id && (
 <span className="absolute left-1/2 -bottom-16 -translate-x-1/2 px-2 py-0.5 rounded-md bg-foreground text-background text-[11px] font-bold tabular-nums whitespace-nowrap z-30 pointer-events-none">
 {handleBadge.text}
 </span>
 )}
 </div>
 );
 })()}
 {canvasElements.length === 0 ? (
            <div className="w-full text-center py-16 px-6 rounded-2xl border border-dashed border-border/80 bg-surface flex flex-col items-center justify-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shadow-2xs">
                <Sparkles className="w-6 h-6" />
              </div>
              <div className="space-y-1 text-center max-w-sm">
                <p className="text-sm font-bold text-foreground">La carte est vide</p>
                <p className="text-xs text-muted leading-relaxed">
                  Ajoutez un texte, ou créez avec l’IA depuis le panneau de gauche.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {canUseCustomTemplates && (
                  <button
                    type="button"
                    onClick={() => openAiComposeModal()}
                    className="inline-flex min-h-11 items-center gap-1.5 px-3 py-2 rounded-[var(--radius-button)] bg-primary-solid hover:bg-primary-solid-hover text-primary-foreground text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 cursor-pointer"
                  >
                    <Wand2 className="w-3.5 h-3.5" aria-hidden />
                    Créer avec l’IA
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleAddElement('text')}
                  className="inline-flex min-h-11 items-center gap-1.5 px-3 py-2 rounded-[var(--radius-button)] border border-border bg-surface hover:bg-surface-muted text-foreground text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 cursor-pointer"
                >
                  <PlusCircle className="w-3.5 h-3.5" aria-hidden />
                  Ajouter un texte
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const themeFonts = getFontTheme(fontTheme);
                    const palette = importedPalette || invitationColorThemes(tenant?.branding)[0].palette;
                    const baseId = Date.now();
                    const presets: CanvasElement[] = [
                      {
                        id: `${baseId}-t`,
                        type: 'text',
                        text: '{{title}}',
                        color: palette.primary,
                        fontSize: '28px',
                        align: 'center',
                        width: 'full',
                        fontFamily: themeFonts.titleFont,
                        bold: true,
                        ...(layoutMode === 'free'
                          ? { positionMode: 'absolute' as const, xPct: 8, yPct: 14, wPct: 84, zIndex: 1 }
                          : { positionMode: 'flow' as const }),
                      },
                      {
                        id: `${baseId}-d`,
                        type: 'text',
                        text: '{{date}} · {{location}}',
                        color: palette.secondary,
                        fontSize: '14px',
                        align: 'center',
                        width: 'full',
                        fontFamily: themeFonts.bodyFont,
                        ...(layoutMode === 'free'
                          ? { positionMode: 'absolute' as const, xPct: 8, yPct: 32, wPct: 84, zIndex: 2 }
                          : { positionMode: 'flow' as const }),
                      },
                      {
                        id: `${baseId}-b`,
                        type: 'button',
                        text: 'Confirmer ma présence',
                        color: palette.accent,
                        fontSize: '14px',
                        align: 'center',
                        width: 'full',
                        buttonStyle: 'filled',
                        buttonLink: '#rsvp-section',
                        ...(layoutMode === 'free'
                          ? { positionMode: 'absolute' as const, xPct: 20, yPct: 68, wPct: 60, zIndex: 3 }
                          : { positionMode: 'flow' as const }),
                      },
                    ];
                    setCanvasElements((prev) => [...prev, ...presets]);
                  }}
                  className="inline-flex min-h-11 items-center gap-1.5 px-3 py-2 rounded-[var(--radius-button)] border border-border bg-surface hover:bg-surface-muted text-foreground text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-primary" aria-hidden />
                  Modèle tout prêt
                </button>
              </div>
 </div>
 ) : (
 canvasElements
 .filter((el) => !(el.type === 'rsvp-block' && el.rsvpPlacement === 'outside'))
 .map((el, index) => {
 const isSelected = selectedElementId === el.id;
 const isFree = layoutMode === 'free' || el.positionMode === 'absolute';
 const widthClass = isFree
 ? ''
 : el.width === 'half'
 ? 'w-1/2 px-2'
 : el.width === 'third'
 ? 'w-1/3 px-2'
 : 'w-full px-2';
 
 return (
 <div 
 key={el.id}
 onClick={(e) => { e.stopPropagation(); handleElementSelect(el.id); }}
 onPointerDown={(e) => isFree && handleFreePointerDown(el.id, e)}
 data-free-el={isFree ? el.id : undefined}
 className={`${widthClass} group transition relative ${isFree ? 'touch-none select-none' : ''} ${isFree && layoutMode === 'free' && !el.locked ? (freeDragId === el.id ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-pointer'}`}
 style={{
 ...(isFree
 ? {
 position: 'absolute' as const,
 left: `${el.xPct ?? 8}%`,
 top: `${el.yPct ?? 8}%`,
 width: `${el.wPct ?? 84}%`,
 zIndex: el.zIndex ?? index + 1,
 }
 : {}),
 ...templateElementWrapperStyle(el, isFree),
 }}
 >
                    <div className={`${el.type === 'image' && isFree && !isSelected ? 'p-0' : 'p-2.5'} rounded-xl border transition ${isSelected ? 'border-primary bg-primary/5 shadow-xs ring-2 ring-primary/20' : 'border-dashed border-transparent hover:border-border/60'}`}>
 {/* Element Controls (Delete & Reorder) */}
                      <div className={`absolute -top-3.5 right-2 flex items-center gap-1 z-20 transition-opacity ${
                        isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}>
 {/* Move Up */}
 {(layoutMode === 'free' ? isFree : index > 0) && (
 <button 
                            type="button"
 onClick={(e) => {
 if (layoutMode === 'free') {
 e.stopPropagation();
 handleLayerAction('forward', el.id);
 } else handleMoveElementUp(index, e);
 }}
                            className="bg-surface text-foreground hover:bg-primary hover:text-white dark:bg-surface-elevated border border-border shadow-xs p-1.5 rounded-lg transition cursor-pointer"
 title={layoutMode === 'free' ? 'Avancer d’un plan (passer devant)' : 'Déplacer vers le haut'}
 >
                            {layoutMode === 'free' ? <BringForward className="w-3.5 h-3.5" /> : <ArrowUp className="w-3.5 h-3.5" />}
 </button>
 )}
 {/* Move Down */}
 {(layoutMode === 'free' ? isFree : index < canvasElements.length - 1) && (
 <button 
                            type="button"
 onClick={(e) => {
 if (layoutMode === 'free') {
 e.stopPropagation();
 handleLayerAction('backward', el.id);
 } else handleMoveElementDown(index, e);
 }}
                            className="bg-surface text-foreground hover:bg-primary hover:text-white dark:bg-surface-elevated border border-border shadow-xs p-1.5 rounded-lg transition cursor-pointer"
 title={layoutMode === 'free' ? 'Reculer d’un plan (passer derrière)' : 'Déplacer vers le bas'}
 >
                            {layoutMode === 'free' ? <SendBackward className="w-3.5 h-3.5" /> : <ArrowDown className="w-3.5 h-3.5" />}
 </button>
 )}
 <button
                          type="button"
 onClick={(e) => {
 e.stopPropagation();
 duplicateElement(el);
 }}
                          className="bg-surface text-foreground hover:bg-primary hover:text-white dark:bg-surface-elevated border border-border shadow-xs p-1.5 rounded-lg transition cursor-pointer"
 title="Dupliquer (Ctrl + D)"
 >
                          <Copy className="w-3.5 h-3.5" />
 </button>
 {isFree && layoutMode === 'free' && (
 <button
 type="button"
 onClick={(e) => {
 e.stopPropagation();
 toggleElementLock(el.id);
 }}
 className={`border border-border shadow-xs p-1.5 rounded-lg transition cursor-pointer ${el.locked ? 'bg-amber-100 text-amber-800 hover:bg-amber-200' : 'bg-surface text-foreground hover:bg-primary hover:text-white dark:bg-surface-elevated'}`}
 title={el.locked ? 'Déverrouiller (l’élément pourra bouger)' : 'Verrouiller (l’élément ne bougera plus)'}
 aria-pressed={Boolean(el.locked)}
 >
 {el.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
 </button>
 )}
 {/* Delete */}
 <button 
                          type="button"
 onClick={(e) => {
 e.stopPropagation();
                            handleDeleteElement(el.id);
 }}
                          className="bg-rose-500 hover:bg-rose-600 text-white p-1.5 rounded-lg shadow-xs transition cursor-pointer"
 title="Supprimer cet élément"
 >
                          <Trash2 className="w-3.5 h-3.5" />
 </button>
 </div>
 {isFree && el.locked && layoutMode === 'free' && (
 <span className="absolute -top-2.5 -left-2.5 w-5 h-5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 flex items-center justify-center z-30 pointer-events-none" title="Verrouillé">
 <Lock className="w-3 h-3" />
 </span>
 )}

 {el.type === 'text' && (
 <div 
 style={{ 
 color: el.color, 
 fontSize: el.fontSize, 
 textAlign: el.align,
 fontFamily: el.fontFamily || 'Cormorant Garamond',
 letterSpacing: el.letterSpacing || 'normal',
 fontWeight: el.bold ? 'bold' : 'normal',
 fontStyle: el.italic ? 'italic' : 'normal'
 }}
 className="leading-relaxed break-words whitespace-pre-line"
 >
 {renderCanvasText(el.text)}
 </div>
 )}

 {el.type === 'button' && (
 <div className={`flex justify-${el.align === 'left' ? 'start' : el.align === 'right' ? 'end' : 'center'}`}>
 <button 
 style={{ 
 backgroundColor: el.buttonStyle === 'outline' || el.buttonStyle === 'minimalist' ? 'transparent' : el.color, 
 color: el.buttonStyle === 'outline' || el.buttonStyle === 'minimalist' ? el.color : '#ffffff',
 borderColor: el.buttonStyle === 'outline' || el.buttonStyle === 'double-border' || el.buttonStyle === 'minimalist' ? el.color : 'transparent',
 fontSize: el.fontSize,
 fontFamily: el.fontFamily || 'Cormorant Garamond',
 letterSpacing: el.letterSpacing || 'normal',
 fontWeight: el.bold ? 'bold' : 'normal',
 fontStyle: el.italic ? 'italic' : 'normal'
 }}
 className={`pointer-events-none transition-all flex items-center gap-1.5 ${
 el.buttonStyle === 'outline' ? 'px-6 py-2.5 rounded-xl border-2' :
 el.buttonStyle === 'pill' ? 'px-6 py-2.5 rounded-full shadow-md' :
 el.buttonStyle === 'gold-glow' ? 'px-6 py-2.5 rounded-xl shadow-[0_0_15px_rgba(197,160,89,0.4)]' :
 el.buttonStyle === 'double-border' ? 'px-6 py-2 rounded-xl border-4 border-double' :
 el.buttonStyle === 'minimalist' ? 'px-2 py-1 border-b-2 rounded-none' :
 'px-6 py-2.5 rounded-xl shadow-md'
 }`}
 >
 {renderCanvasText(el.text)}
 {el.buttonLink && (
 <span className="text-xs opacity-80" title={`Lien : ${el.buttonLink}`}>🔗</span>
 )}
 </button>
 </div>
 )}

 {el.type === 'image' && (
 <div className={`flex justify-${el.align === 'left' ? 'start' : el.align === 'right' ? 'end' : 'center'}`}>
 {el.imageUrl ? (
 <TemplateImage el={el} draggable={false} />
 ) : (
 <label 
 style={{ width: el.imageWidth || '100%', height: el.imageHeight || '150px', ...templateImageStyleExtra(el.imageStyle) }}
 className={`bg-surface-muted flex flex-col items-center justify-center text-muted gap-2 p-4 cursor-pointer hover:bg-surface-muted/50 transition ${templateImageStyleClass(el.imageStyle)}`}
 >
 <input 
 type="file" 
 accept="image/*"
 disabled={imageUploading}
 onChange={async (e) => {
 e.stopPropagation();
 const file = e.target.files?.[0];
 e.target.value = '';
 if (!file) return;
 try {
 const url = await uploadToCloudinary(file);
 setCanvasElements(canvasElements.map(item => {
 if (item.id === el.id) {
 return { ...item, imageUrl: url };
 }
 return item;
 }));
 handleElementSelect(el.id);
 setElImageUrl(url);
 } catch (err: any) {
 setError(err.message || 'Échec upload image.');
 }
 }}
 className="hidden"
 />
 {imageUploading ? (
 <Loader2 className="w-8 h-8 text-primary animate-spin" />
 ) : (
 <Image className="w-8 h-8 text-muted" />
 )}
 <span className="text-xs font-semibold">{el.text}</span>
 <span className="text-xs text-primary font-bold">Cliquez pour importer</span>
 </label>
 )}
 </div>
 )}

 {el.type === 'divider' && (
 <div className={`flex items-center justify-center gap-3 py-2 text-${el.align}`}>
 {el.dividerStyle === 'solid' && (
 <div className="w-full border-t" style={{ borderColor: el.color }} />
 )}
 {el.dividerStyle === 'dashed' && (
 <div className="w-full border-t border-dashed" style={{ borderColor: el.color }} />
 )}
 {el.dividerStyle === 'ornament-flower' && (
 <>
 <div className="flex-1 border-t" style={{ borderColor: el.color }} />
 <span style={{ color: el.color }} className="text-sm select-none">❀</span>
 <div className="flex-1 border-t" style={{ borderColor: el.color }} />
 </>
 )}
 {el.dividerStyle === 'ornament-diamond' && (
 <>
 <div className="flex-1 border-t" style={{ borderColor: el.color }} />
 <span style={{ color: el.color }} className="text-xs tracking-widest select-none">✦ ❖ ✦</span>
 <div className="flex-1 border-t" style={{ borderColor: el.color }} />
 </>
 )}
 {el.dividerStyle === 'ornament-star' && (
 <>
 <div className="flex-1 border-t" style={{ borderColor: el.color }} />
 <span style={{ color: el.color }} className="text-sm select-none">✦</span>
 <div className="flex-1 border-t" style={{ borderColor: el.color }} />
 </>
 )}
 {el.dividerStyle === 'ornament-leaves' && (
 <>
 <div className="flex-1 border-t" style={{ borderColor: el.color }} />
 <span style={{ color: el.color }} className="text-sm select-none">🌿 ❀ 🌿</span>
 <div className="flex-1 border-t" style={{ borderColor: el.color }} />
 </>
 )}
 {el.dividerStyle === 'ornament-lace' && (
 <>
 <div className="flex-1 border-t" style={{ borderColor: el.color }} />
 <span style={{ color: el.color }} className="text-xs tracking-widest select-none">⚜ ⚜ ⚜</span>
 <div className="flex-1 border-t" style={{ borderColor: el.color }} />
 </>
 )}
 </div>
 )}

 {el.type === 'curve' && (
 <div className={`flex justify-${el.align === 'left' ? 'start' : el.align === 'right' ? 'end' : 'center'} py-1`}>
 <svg className="w-full max-w-[300px]" height="30" viewBox="0 0 300 30" fill="none" xmlns="http://www.w3.org/2000/svg">
 <path 
 d={
 el.curveStyle === 'arc' ? "M10,25 Q 150,2, 290,25" :
 el.curveStyle === 'flourish-1' ? "M30,15 C70,5 110,25 150,15 C190,5 230,25 270,15 M30,15 C20,15 15,10 20,5 C25,0 35,10 30,15 M270,15 C280,15 285,10 280,5 C275,0 265,10 270,15" :
 el.curveStyle === 'flourish-2' ? "M10,15 L110,15 C120,15 125,5 135,5 C145,5 145,25 150,25 C155,25 155,5 165,5 C175,5 180,15 190,15 L290,15" :
 el.curveStyle === 'spiral' ? "M150,15 C120,15 100,25 80,25 C60,25 50,15 60,10 C70,5 80,20 70,22 C65,23 60,15 65,13 M150,15 C180,15 200,25 220,25 C240,25 250,15 240,10 C230,5 220,20 230,22 C235,23 240,15 235,13" :
 el.curveStyle === 'infinity' ? "M110,15 C110,25 130,25 150,15 C170,5 190,5 190,15 C190,25 170,25 150,15 C130,5 110,5 110,15 Z" :
 "M0 15 Q 75 0, 150 15 T 300 15"
 } 
 stroke={el.color || '#cbd5e1'} 
 strokeWidth={el.strokeWidth || '3px'} 
 fill="none" 
 />
 </svg>
 </div>
 )}

 {el.type === 'triangle' && (
 <div className={`flex justify-${el.align === 'left' ? 'start' : el.align === 'right' ? 'end' : 'center'} py-1`}>
 <svg 
 width={el.shapeSize || '60px'} 
 height={el.shapeSize || '60px'} 
 viewBox="0 0 100 100" 
 xmlns="http://www.w3.org/2000/svg"
 >
 <polygon points="50,15 90,85 10,85" fill={el.color || '#cbd5e1'} />
 </svg>
 </div>
 )}

 {el.type === 'rsvp-block' && (
              <div className="bg-surface/85 border border-border rounded-2xl p-5 space-y-4 pointer-events-none shadow-sm">
 <div className="font-bold text-foreground text-center text-sm">{el.text}</div>
 
 {/* Render customizable fields preview */}
 {el.rsvpFields && el.rsvpFields.length > 0 && (
 <div className="space-y-3 border-t border-b border-border/60 py-3 text-left">
 {el.rsvpFields.map((field) => (
 <div key={field.id} className="space-y-1">
                        <label className="text-xs font-bold text-muted ">
 {field.label} {field.required && <span className="text-rose-500">*</span>}
 </label>
 {field.type === 'text' && (
                          <div className="w-full px-3 py-1.5 bg-surface border border-border rounded-lg text-xs text-muted">
 Zone de texte
 </div>
 )}
 {field.type === 'select' && (
                          <div className="w-full px-3 py-1.5 bg-surface border border-border rounded-lg text-xs text-muted flex justify-between items-center">
 <span>{field.options ? field.options.split(',')[0].trim() : 'Option 1'}</span>
                            <span className="text-xs text-muted">▼</span>
 </div>
 )}
 {field.type === 'checkbox' && (
 <div className="flex items-center gap-2">
                            <div className="w-4 h-4 border border-border bg-surface rounded" />
 <span className="text-xs text-muted font-medium">{field.label}</span>
 </div>
 )}
 </div>
 ))}
 </div>
 )}

 <div className="flex gap-2 justify-center">
                  <div className="px-4 py-2 bg-surface border border-border rounded-lg text-xs font-bold text-muted">Je serai présent</div>
                  <div className="px-4 py-2 bg-surface border border-border rounded-lg text-xs font-bold text-muted">Je serai absent</div>
 </div>
 </div>
 )}
 </div>
 </div>
 );
 })
 )}
 </div>
 </div>

 {canvasElements.some((el) => el.type === 'rsvp-block' && el.rsvpPlacement === 'outside') && (
          <div className="w-full space-y-3" style={{ maxWidth: 'min(100%, 42rem)' }}>
            <p className="text-center text-xs font-bold text-primary">
              Formulaire de réponse à l’invitation sous la carte
 </p>
 {canvasElements
 .filter((el) => el.type === 'rsvp-block' && el.rsvpPlacement === 'outside')
 .map((el) => (
 <div
 key={el.id}
 onClick={(e) => { e.stopPropagation(); handleElementSelect(el.id); }}
 className={`rounded-2xl border-2 border-dashed p-5 cursor-pointer transition ${
 selectedElementId === el.id
 ? 'border-primary bg-primary/10 shadow-md'
                      : 'border-primary/30 bg-surface hover:border-primary/50'
 }`}
                  style={{ width: '100%' }}
 >
 <div className="text-xs font-bold text-primary text-center mb-3">{el.text || 'Confirmer votre présence'}</div>
 <div className="grid grid-cols-2 gap-2 mb-3">
                    <div className="py-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-xs font-bold text-emerald-700 dark:text-emerald-400 text-center">Oui</div>
                    <div className="py-2 rounded-xl border border-border bg-surface-muted text-xs font-bold text-muted text-center">Non</div>
 </div>
 {el.rsvpFields && el.rsvpFields.length > 0 && (
                    <p className="text-xs text-muted text-center">
 {el.rsvpFields.length} champ{el.rsvpFields.length > 1 ? 's' : ''} personnalisé{el.rsvpFields.length > 1 ? 's' : ''}
 </p>
 )}
 </div>
 ))}
 </div>
 )}
        </div>
        </div>
 </div>

 {/* Right Properties Panel */}
 <aside className={cn(
  'order-3 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-5.5rem)] lg:overflow-y-auto overscroll-contain bg-surface border border-border rounded-[var(--radius-card)] p-4 space-y-4',
  mobilePane === 'inspect' ? 'max-lg:block' : 'max-lg:hidden',
 )}>
 {selectedElementId ? (
 // Element Properties Panel
        <div className="space-y-4">
          {(() => {
            const activeEl = canvasElements.find((e) => e.id === selectedElementId);
            const typeLabel = 
              activeEl?.type === 'text' ? 'Texte' :
              activeEl?.type === 'button' ? 'Bouton' :
              activeEl?.type === 'image' ? 'Image' :
              activeEl?.type === 'divider' ? 'Séparateur' :
              activeEl?.type === 'rsvp-block' ? 'Formulaire de réponse à l’invitation' :
              activeEl?.type === 'curve' ? 'Courbe décorative' :
              activeEl?.type === 'triangle' ? 'Triangle' : 'Élément';
            
            return (
              <div className="flex items-center justify-between gap-2 border-b border-border/80 pb-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="p-1.5 rounded-lg bg-primary/10 text-primary shrink-0">
                    {activeEl?.type === 'text' && <Type className="w-4 h-4" />}
                    {activeEl?.type === 'button' && <Columns className="w-4 h-4" />}
                    {activeEl?.type === 'image' && <Image className="w-4 h-4" />}
                    {activeEl?.type === 'divider' && <Palette className="w-4 h-4" />}
                    {activeEl?.type === 'rsvp-block' && <CheckSquare className="w-4 h-4" />}
                    {activeEl?.type === 'curve' && <Spline className="w-4 h-4" />}
                    {activeEl?.type === 'triangle' && <Triangle className="w-4 h-4" />}
                  </span>
                  <div className="min-w-0">
                    <span className="block text-xs font-bold text-foreground truncate">{typeLabel}</span>
                    <span className="block text-xs text-muted">Réglages de cet élément</span>
                  </div>
                </div>
 <button 
                  type="button"
                  onClick={() => {
                    setSelectedElementId(null);
                    setStudioRail('style');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:text-primary bg-primary/10 hover:bg-primary/20 px-2.5 py-1.5 rounded-lg transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 cursor-pointer shrink-0"
                  title="Revenir aux réglages de la carte"
                >
                  <span>Carte</span>
                  <span aria-hidden="true">&rarr;</span>
                </button>
              </div>
            );
          })()}

 <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-surface-muted border border-border" role="tablist" aria-label="Profondeur des propriétés">
 <button
 type="button"
 role="tab"
 aria-selected={!propsAdvanced}
 onClick={() => setPropsAdvanced(false)}
 className={`py-1.5 rounded-lg text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${
 !propsAdvanced ? 'bg-surface text-foreground shadow-sm' : 'text-muted'
 }`}
 >
 Essentiel
 </button>
 <button
 type="button"
 role="tab"
 aria-selected={propsAdvanced}
 onClick={() => setPropsAdvanced(true)}
 className={`py-1.5 rounded-lg text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${
 propsAdvanced ? 'bg-surface text-foreground shadow-sm' : 'text-muted'
 }`}
 >
 Options avancées
 </button>
 </div>

 {/* Text input */}
 {['text', 'button', 'image', 'rsvp-block'].includes(canvasElements.find(e => e.id === selectedElementId)?.type || '') && (
 <div className="space-y-1.5">
 <div className="flex justify-between items-center">
 <label className="text-xs font-bold text-muted ">
 {canvasElements.find(e => e.id === selectedElementId)?.type === 'image' ? "Texte alternatif" :
 canvasElements.find(e => e.id === selectedElementId)?.type === 'rsvp-block' ? "Titre de réponse" :
 "Texte"}
 </label>
 {canvasElements.find(e => e.id === selectedElementId)?.type === 'text' && (
 <span className="text-xs text-primary font-bold ">
 {'{{firstName}}'}
 </span>
 )}
 </div>
 <textarea 
 value={elText}
 onChange={(e) => handlePropertyChange('text', e.target.value)}
 className="w-full px-3 py-2 bg-surface-muted border border-border rounded-xl text-xs focus:outline-none focus:border-primary transition h-20 resize-none"
 placeholder={canvasElements.find(e => e.id === selectedElementId)?.type === 'text' ? "Ex: Vous êtes invité au {{title}}…" : ""}
 />
 </div>
 )}

 {/* Color + size + align — essential */}
 <div className="space-y-2">
 <label className="text-xs font-bold text-muted block">
 {canvasElements.find(e => e.id === selectedElementId)?.type === 'button' ? "Couleur du bouton" :
 canvasElements.find(e => e.id === selectedElementId)?.type === 'curve' ? "Couleur du trait" :
 canvasElements.find(e => e.id === selectedElementId)?.type === 'triangle' ? "Couleur de remplissage" :
 "Couleur"}
 </label>
 <div className="flex gap-2">
 <input
 type="color"
 value={elColor.startsWith('#') ? elColor : '#31714c'}
 onChange={(e) => handlePropertyChange('color', e.target.value)}
 className="w-8 h-8 rounded-lg border border-border cursor-pointer overflow-hidden p-0"
 />
 <input
 type="text"
 value={elColor}
 onChange={(e) => handlePropertyChange('color', e.target.value)}
 className="flex-1 px-3 py-1.5 bg-surface-muted border border-border rounded-xl text-xs focus:outline-none focus:border-primary transition font-mono"
 />
 </div>
 </div>

 {['text', 'button'].includes(canvasElements.find(e => e.id === selectedElementId)?.type || '') && (
 <div className="space-y-1.5">
 <label className="text-xs font-bold text-muted ">Taille</label>
 <select 
 value={elFontSize}
 onChange={(e) => handlePropertyChange('fontSize', e.target.value)}
 className="w-full px-3 py-2 bg-surface-muted border border-border rounded-xl text-xs focus:outline-none focus:border-primary transition"
 >
 <option value="12px">Petite (12px)</option>
 <option value="14px">Normale (14px)</option>
 <option value="16px">Moyenne (16px)</option>
 <option value="20px">Grande (20px)</option>
 <option value="24px">Titre 3 (24px)</option>
 <option value="28px">Titre 2 (28px)</option>
 <option value="32px">Titre 1 (32px)</option>
 <option value="36px">Titre XL (36px)</option>
 </select>
 </div>
 )}

 {['text', 'button'].includes(canvasElements.find(e => e.id === selectedElementId)?.type || '') && (
 <div className="flex gap-4">
 <label className="flex items-center gap-2 cursor-pointer text-xs text-muted font-semibold select-none">
 <input 
 type="checkbox" 
 checked={elBold}
 onChange={(e) => handlePropertyChange('bold', e.target.checked)}
 className="rounded text-primary focus:ring-primary"
 />
 Gras
 </label>
 <label className="flex items-center gap-2 cursor-pointer text-xs text-muted font-semibold select-none">
 <input 
 type="checkbox" 
 checked={elItalic}
 onChange={(e) => handlePropertyChange('italic', e.target.checked)}
 className="rounded text-primary focus:ring-primary"
 />
 Italique
 </label>
 </div>
 )}

 <div className="space-y-1.5">
 <label className="text-xs font-bold text-muted ">Alignement</label>
 <div className="grid grid-cols-3 gap-2">
 {['left', 'center', 'right'].map((align) => (
 <button
 key={align}
 type="button"
 onClick={() => handlePropertyChange('align', align)}
 className={`py-1.5 border rounded-lg text-xs font-bold capitalize transition ${elAlign === align ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted hover:bg-surface-muted'}`}
 >
 {align === 'left' ? 'gauche' : align === 'right' ? 'droite' : 'centré'}
 </button>
 ))}
 </div>
 </div>

 {/* Button essentials */}
 {canvasElements.find(e => e.id === selectedElementId)?.type === 'button' && (
 <div className="space-y-1.5">
 <label className="text-xs font-bold text-muted ">Style de bouton</label>
 <select 
 value={elButtonStyle}
 onChange={(e) => handlePropertyChange('buttonStyle', e.target.value)}
 className="w-full px-3 py-2 bg-surface-muted border border-border rounded-xl text-xs focus:outline-none focus:border-primary transition"
 >
 <option value="filled">Plein</option>
 <option value="outline">Contour</option>
 <option value="pill">Pilule</option>
 <option value="gold-glow">Or lumineux</option>
 <option value="double-border">Double bordure</option>
 <option value="minimalist">Minimaliste</option>
 </select>
 </div>
 )}

 {canvasElements.find(e => e.id === selectedElementId)?.type === 'divider' && (
 <div className="space-y-1.5">
 <label className="text-xs font-bold text-muted ">Style du séparateur</label>
 <select
 value={elDividerStyle}
 onChange={(e) => handlePropertyChange('dividerStyle', e.target.value)}
 className="w-full px-3 py-2 bg-surface-muted border border-border rounded-xl text-xs focus:outline-none focus:border-primary transition"
 >
 <option value="solid">Ligne continue</option>
 <option value="dashed">Ligne pointillée</option>
 <option value="ornament-flower">Ornement Fleur</option>
 <option value="ornament-diamond">Ornement Losange</option>
 <option value="ornament-star">Ornement Étoile</option>
 <option value="ornament-leaves">Ornement Feuillage</option>
 <option value="ornament-lace">Ornement Dentelle</option>
 </select>
 </div>
 )}

 {canvasElements.find(e => e.id === selectedElementId)?.type === 'image' && (
 <div className="space-y-3">
 <div className="space-y-1.5">
 <label className="text-xs font-bold text-muted ">Importer une image</label>
 <input
 type="file"
 accept="image/*"
 onChange={handleImageUpload}
 className="w-full text-xs text-muted file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-primary/10 file:text-primary hover:file:bg-primary/15 cursor-pointer"
 />
 </div>
 <div className="space-y-1.5">
 <label className="text-xs font-bold text-muted ">URL</label>
 <input 
 type="text"
 value={elImageUrl.startsWith('data:') ? '' : elImageUrl}
 onChange={(e) => handlePropertyChange('imageUrl', e.target.value)}
 placeholder={elImageUrl.startsWith('data:') ? 'Image intégrée à la carte' : 'https://…'}
 className="w-full px-3 py-1.5 bg-surface-muted border border-border rounded-xl text-xs focus:outline-none focus:border-primary transition"
 />
 </div>
 {elImageUrl && !elImageUrl.startsWith('data:image/svg') && (
 <button
 type="button"
 onClick={() => handleOpenCropper('element')}
 className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-4 bg-primary/10 hover:bg-primary/15 text-primary font-bold rounded-xl text-xs transition border border-primary/20"
 >
 <Crop className="w-3.5 h-3.5" />
 Couper l’image d’origine
 </button>
 )}
 </div>
 )}

 {(() => {
 const activeEl = canvasElements.find((e) => e.id === selectedElementId);
 if (!activeEl || (activeEl.type === 'rsvp-block' && activeEl.rsvpPlacement === 'outside')) return null;
 const { position, total } = layerPosition(canvasElements, activeEl.id);
 return (
 <>
 {activeEl.type === 'image' && activeEl.imageUrl && (
 <ImageEffectsPanel el={activeEl} onChange={updateSelectedElement} />
 )}
 <LayerControls
 position={position}
 total={total}
 freeLayout={layoutMode === 'free'}
 onAction={(action) => handleLayerAction(action)}
 onEnableFreeLayout={convertToFreeLayout}
 />
 <ElementArrangePanel
 el={activeEl}
 freeLayout={layoutMode === 'free'}
 onChange={updateSelectedElement}
 onAlign={alignSelectedElement}
 onToggleLock={() => toggleElementLock(activeEl.id)}
 />
 </>
 );
 })()}

 {canvasElements.find(e => e.id === selectedElementId)?.type === 'rsvp-block' && (
 <div className="space-y-2">
 <label className="text-xs font-bold text-muted ">Emplacement</label>
 <div className="grid grid-cols-2 gap-2">
 {[
 { id: 'inline' as const, label: 'Dans la carte' },
 { id: 'outside' as const, label: 'Sous la carte' },
 ].map((opt) => (
 <button
 key={opt.id}
 type="button"
 onClick={() => handlePropertyChange('rsvpPlacement', opt.id)}
 className={`py-2 px-2 border rounded-xl text-xs font-bold transition ${
 elRsvpPlacement === opt.id
 ? 'border-primary bg-primary/10 text-primary'
 : 'border-border text-muted hover:bg-surface-muted'
 }`}
 >
 {opt.label}
 </button>
 ))}
 </div>
 </div>
 )}

 {canvasElements.find(e => e.id === selectedElementId)?.type === 'rsvp-block' && (
 <div className="space-y-3 border-t border-border pt-3">
 <div className="flex items-center justify-between gap-2">
 <label className="text-xs font-bold text-muted ">Formulaire</label>
 <button
 type="button"
 onClick={handleEnsureReportingRsvpFields}
 className="text-xs font-bold text-primary bg-primary/10 px-2 py-1 rounded-lg transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
 title="Ajoute les champs menu, accompagnant et nombre de personnes s’ils manquent"
 >
 Compléter stats
 </button>
 </div>
 <div className="max-h-[28rem] overflow-y-auto overscroll-contain pr-1">
 <RsvpFieldTypeEditor
 fields={elRsvpFields}
 onChange={(next) => handlePropertyChange('rsvpFields', next)}
 />
 </div>
 </div>
 )}

 {canvasElements.find(e => e.id === selectedElementId)?.type === 'curve' && (
 <div className="space-y-1.5">
 <label className="text-xs font-bold text-muted ">Style de courbe</label>
 <select 
 value={elCurveStyle}
 onChange={(e) => handlePropertyChange('curveStyle', e.target.value)}
 className="w-full px-3 py-2 bg-surface-muted border border-border rounded-xl text-xs focus:outline-none focus:border-primary transition"
 >
 <option value="wave">Vague douce</option>
 <option value="arc">Arche fine</option>
 <option value="flourish-1">Volute florale</option>
 <option value="flourish-2">Ornement baroque</option>
 <option value="spiral">Spirale</option>
 <option value="infinity">Nœud infini</option>
 </select>
 </div>
 )}

 {/* Advanced element props */}
 {propsAdvanced && (
 <div className="space-y-4 border-t border-border-subtle pt-4">
 <div className="space-y-1.5">
 <label className="text-xs font-bold text-muted ">Largeur</label>
 <select 
 value={elWidth}
 onChange={(e) => handlePropertyChange('width', e.target.value)}
 className="w-full px-3 py-2 bg-surface-muted border border-border rounded-xl text-xs focus:outline-none focus:border-primary transition"
 >
 <option value="full">Pleine (100%)</option>
 <option value="half">Demi (50%)</option>
 <option value="third">Tiers (33%)</option>
 </select>
 </div>

 {['text', 'button'].includes(canvasElements.find(e => e.id === selectedElementId)?.type || '') && (
 <>
 <div className="space-y-1.5">
 <label className="text-xs font-bold text-muted ">Police</label>
 <select
 value={elFontFamily}
 onChange={(e) => handlePropertyChange('fontFamily', e.target.value)}
 className="w-full px-3 py-2 bg-surface-muted border border-border rounded-xl text-xs focus:outline-none focus:border-primary transition"
 >
 {fontFamilies.map(font => (
 <option key={font.id} value={font.id}>{font.label}</option>
 ))}
 </select>
 </div>
 <div className="space-y-1.5">
 <label className="text-xs font-bold text-muted ">Espacement lettres</label>
 <select
 value={elLetterSpacing}
 onChange={(e) => handlePropertyChange('letterSpacing', e.target.value)}
 className="w-full px-3 py-2 bg-surface-muted border border-border rounded-xl text-xs focus:outline-none focus:border-primary transition"
 >
 {letterSpacings.map(spacing => (
 <option key={spacing.id} value={spacing.id}>{spacing.label}</option>
 ))}
 </select>
 </div>
 </>
 )}

 {canvasElements.find(e => e.id === selectedElementId)?.type === 'button' && (
 <div className="space-y-1.5">
 <label className="text-xs font-bold text-muted ">Lien (URL)</label>
 <input 
 type="text" 
 value={elButtonLink}
 onChange={(e) => handlePropertyChange('buttonLink', e.target.value)}
 placeholder="https://… ou {{rsvpLink}}"
 className="w-full px-3 py-2 bg-surface-muted border border-border rounded-xl text-xs focus:outline-none focus:border-primary transition"
 />
 </div>
 )}

 {canvasElements.find(e => e.id === selectedElementId)?.type === 'image' && (
 <>
 <div className="space-y-1.5">
 <label className="text-xs font-bold text-muted ">Style d'image</label>
 <select
 value={elImageStyle}
 onChange={(e) => handlePropertyChange('imageStyle', e.target.value)}
 className="w-full px-3 py-2 bg-surface-muted border border-border rounded-xl text-xs focus:outline-none focus:border-primary transition"
 >
 {TEMPLATE_IMAGE_STYLES.map((style) => (
 <option key={style.id} value={style.id}>{style.label}</option>
 ))}
 </select>
 </div>
 <div className="grid grid-cols-2 gap-2">
 <div className="space-y-1.5">
 <label className="text-xs font-bold text-muted ">Largeur</label>
 <input 
 type="text" 
 value={elImageWidth}
 onChange={(e) => handlePropertyChange('imageWidth', e.target.value)}
 placeholder="100%"
 className="w-full px-3 py-1.5 bg-surface-muted border border-border rounded-xl text-xs focus:outline-none focus:border-primary transition"
 />
 </div>
 <div className="space-y-1.5">
 <label className="text-xs font-bold text-muted ">Hauteur</label>
 <input 
 type="text" 
 value={elImageHeight}
 onChange={(e) => handlePropertyChange('imageHeight', e.target.value)}
 placeholder="200px"
 className="w-full px-3 py-1.5 bg-surface-muted border border-border rounded-xl text-xs focus:outline-none focus:border-primary transition"
 />
 </div>
 </div>
 <div className="space-y-1.5">
 <label className="text-xs font-bold text-muted ">Mode d'affichage</label>
 <select 
 value={elImageObjectFit}
 onChange={(e) => handlePropertyChange('imageObjectFit', e.target.value)}
 className="w-full px-3 py-2 bg-surface-muted border border-border rounded-xl text-xs focus:outline-none focus:border-primary transition"
 >
 <option value="cover">Cover</option>
 <option value="contain">Contain</option>
 <option value="fill">Fill</option>
 <option value="none">None</option>
 </select>
 </div>
 </>
 )}

 {canvasElements.find(e => e.id === selectedElementId)?.type === 'curve' && (
 <div className="space-y-1.5">
 <label className="text-xs font-bold text-muted ">Épaisseur</label>
 <select 
 value={elStrokeWidth}
 onChange={(e) => handlePropertyChange('strokeWidth', e.target.value)}
 className="w-full px-3 py-2 bg-surface-muted border border-border rounded-xl text-xs focus:outline-none focus:border-primary transition"
 >
 <option value="1px">Fin (1px)</option>
 <option value="2px">Normal (2px)</option>
 <option value="3px">Moyen (3px)</option>
 <option value="5px">Épais (5px)</option>
 <option value="8px">Très épais (8px)</option>
 </select>
 </div>
 )}

 {canvasElements.find(e => e.id === selectedElementId)?.type === 'triangle' && (
 <div className="space-y-1.5">
 <label className="text-xs font-bold text-muted ">Taille</label>
 <select 
 value={elShapeSize}
 onChange={(e) => handlePropertyChange('shapeSize', e.target.value)}
 className="w-full px-3 py-2 bg-surface-muted border border-border rounded-xl text-xs focus:outline-none focus:border-primary transition"
 >
 <option value="30px">Petit</option>
 <option value="45px">Moyen</option>
 <option value="60px">Grand</option>
 <option value="80px">Très grand</option>
 <option value="120px">Géant</option>
 </select>
 </div>
 )}

 <div className="space-y-1">
 <span className="text-xs font-bold text-muted ">Palette rapide</span>
 <div className="flex flex-wrap gap-1.5">
 {[
 { hex: '#c5a059', name: 'Or' },
 { hex: '#7d8c5c', name: 'Sauge' },
 { hex: '#6b1d2f', name: 'Bourgogne' },
 { hex: '#1d2d44', name: 'Nuit' },
 { hex: '#e8c5c8', name: 'Rose' },
 { hex: '#b05a47', name: 'Terracotta' },
 { hex: '#1e293b', name: 'Ardoise' },
 { hex: '#faf6f0', name: 'Ivoire' },
 ].map((c) => (
 <button
 key={c.hex}
 type="button"
 onClick={() => handlePropertyChange('color', c.hex)}
 className="w-6 h-6 rounded-full border border-border shadow-sm transition hover:scale-110"
 style={{ backgroundColor: c.hex }}
 title={c.name}
 />
 ))}
 </div>
 </div>
 </div>
 )}
 </div>
 ) : (
 // Global Style Panel
 <div className="space-y-5">
 <div className="space-y-3">
   <div>
     <h3 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
       <Layers className="w-4 h-4 text-primary" aria-hidden /> Éléments de la carte
     </h3>
   </div>
   {canvasElements.length === 0 ? (
     <p className="text-xs text-muted rounded-[var(--radius-button)] border border-dashed border-border px-3 py-4 text-center leading-relaxed">
       Aucun élément
     </p>
   ) : (
     <ul className="space-y-1" aria-label="Éléments de la carte">
       {canvasElements.map((el) => {
         const meta = ELEMENT_TYPE_META[el.type] || ELEMENT_TYPE_META.text;
         const MetaIcon = meta.icon;
         const preview = el.type === 'text' || el.type === 'button'
           ? substitutePreviewVars(String(el.text || '')).replace(/\s+/g, ' ').trim()
           : el.type === 'rsvp-block'
             ? (el.rsvpPlacement === 'outside' ? 'Sous la carte' : 'Dans la carte')
             : '';
         return (
           <li key={el.id}>
             <button
               type="button"
               onClick={() => handleElementSelect(el.id)}
               className="w-full min-h-11 flex items-center gap-2.5 px-2 py-1.5 rounded-[var(--radius-button)] text-left hover:bg-surface-muted transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 cursor-pointer"
             >
               <span className="w-7 h-7 shrink-0 rounded-lg bg-surface-muted text-muted flex items-center justify-center">
                 <MetaIcon className="w-3.5 h-3.5" aria-hidden />
               </span>
               <span className="min-w-0">
                 <span className="block text-xs font-semibold text-foreground">{meta.label}</span>
                 {preview ? <span className="block text-xs text-muted truncate">{preview}</span> : null}
               </span>
             </button>
           </li>
         );
       })}
     </ul>
   )}
   <button
     type="button"
     onClick={() => {
       setStudioRail('style');
       setMobilePane('tools');
     }}
     className="w-full min-h-11 inline-flex items-center justify-center gap-1.5 px-3 rounded-[var(--radius-button)] border border-border text-xs font-semibold text-foreground hover:bg-surface-muted transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 cursor-pointer"
   >
     <Palette className="w-3.5 h-3.5 text-primary" aria-hidden />
     Fond, format et cadre
   </button>
 </div>

 {isSuperAdmin && !selectedTenantId && (
 <div className="space-y-3 p-3 rounded-2xl border border-primary/20 bg-primary/5">
 <h4 className="text-xs font-bold text-primary flex items-center gap-1.5">
 <Globe className="w-3.5 h-3.5" />
 Page d&apos;accueil publique
 </h4>
 <label className="flex items-center justify-between gap-3 cursor-pointer">
 <span className="text-xs font-semibold text-foreground">Afficher ce modèle sur la page d&apos;accueil du site</span>
 <button
 type="button"
 role="switch"
 aria-checked={showOnLanding}
 aria-label="Afficher sur la page d'accueil du site"
 onClick={() => setShowOnLanding((v) => !v)}
 className={`relative inline-flex h-6 w-11 flex-shrink-0 rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${showOnLanding ? 'bg-primary' : 'bg-surface-muted'}`}
 >
 <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${showOnLanding ? 'translate-x-5' : 'translate-x-0'}`} />
 </button>
 </label>
 <div className="space-y-1.5">
 <label htmlFor="template-ai-token-cost"className="text-xs font-bold text-muted ">
 Coût IA (jetons)
 </label>
 <input
 id="template-ai-token-cost"
 type="number"
 min={1}
 max={50}
 value={aiTokenCost}
 onChange={(e) => {
   const next = Math.round(Number(e.target.value));
   setAiTokenCost(Number.isFinite(next) ? Math.min(50, Math.max(1, next)) : AI_INVITATION_COMPOSE_TOKEN_COST);
 }}
 className="w-full px-3 py-2 bg-surface-muted border border-border rounded-xl text-xs font-semibold text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
 />
 <p className="text-xs text-muted">Prix facturé quand ce modèle sert de base dans le studio (défaut {AI_INVITATION_COMPOSE_TOKEN_COST}).</p>
 </div>
 <div className="space-y-1.5">
              <label className="text-xs font-bold text-muted ">Catégorie sur la page d&apos;accueil</label>
 <select
 value={landingCategory}
 onChange={(e) => setLandingCategory(e.target.value as 'private' | 'corporate' | 'casual')}
                className="w-full px-3 py-2 bg-surface-muted border border-border rounded-xl text-xs font-semibold text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
 >
 <option value="private">Privé & Célébrations</option>
 <option value="corporate">Professionnel & Gala</option>
 <option value="casual">Moderne & Cocktail</option>
 </select>
 </div>
 <div className="space-y-1.5">
              <label className="text-xs font-bold text-muted ">Accroche (visiteurs)</label>
 <textarea
 value={landingDescription}
 onChange={(e) => setLandingDescription(e.target.value)}
 rows={3}
 maxLength={220}
                placeholder="Ex. : Tons pastel et typographie élégante pour un mariage."
                className="w-full px-3 py-2 bg-surface-muted border border-border rounded-xl text-xs text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 resize-none leading-relaxed"
 />
              <p className="text-xs text-muted text-right">{landingDescription.length}/220</p>
 </div>
 </div>
 )}

 </div>
 )}
 </aside>
 </div>

 <StudioMobileDock
  className="lg:hidden -mx-3"
  value={mobilePane}
  onChange={setMobilePane}
  panes={[
    { id: 'canvas', label: 'Carte', icon: LayoutTemplate, hint: 'Voir la carte' },
    { id: 'tools', label: 'Outils', icon: PlusCircle, hint: 'IA, ajouts et apparence' },
    { id: 'inspect', label: 'Régler', icon: SlidersHorizontal, hint: 'Régler l’élément ou la carte' },
  ]}
 />

 {/* Image Cropper Modal */}
 {cropperOpen && (
 <div className="fixed inset-0 bg-foreground/40 z-[11050] flex items-end sm:items-center justify-center p-0 sm:p-4" role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cropper-title"
        className="bg-surface rounded-t-2xl sm:rounded-[var(--radius-card)] border border-border max-w-lg w-full overflow-hidden flex flex-col"
      >
 {/* Modal Header */}
 <div className="p-5 sm:p-6 border-b border-border-subtle flex items-center justify-between gap-3">
 <div className="flex items-center gap-2 min-w-0">
 <div className="bg-primary/10 text-primary p-2 rounded-[var(--radius-button)]">
 <Crop className="w-5 h-5" />
 </div>
 <div className="min-w-0">
 <h3 id="cropper-title" className="text-base font-bold text-foreground">Recadrer l’image</h3>
 <p className="text-xs text-muted font-medium">Zoomez et déplacez pour cadrer</p>
 </div>
 </div>
 <button 
 type="button"
 onClick={() => setCropperOpen(false)}
 aria-label="Fermer le recadrage"
 className="inline-flex min-h-11 min-w-11 items-center justify-center hover:bg-surface-muted rounded-[var(--radius-button)] transition text-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
 >
 <XCircle className="w-5 h-5" />
 </button>
 </div>

 {/* Modal Body */}
 <div className="p-6 space-y-6 flex-1 flex flex-col items-center">
 {error && (
 <div className="w-full p-3 bg-danger/10 border border-danger/20 text-danger rounded-xl flex items-center gap-2 text-xs">
 <AlertCircle className="w-4 h-4 shrink-0" />
 <span>{error}</span>
 </div>
 )}

 {/* Aspect Ratio Selector */}
 <div className="w-full space-y-2">
 <label className="text-xs font-bold text-muted block text-center">Format de recadrage</label>
 <div className="flex flex-wrap justify-center gap-2">
 {[
 { id: '1:1', label: '1:1 (Carré)' },
 { id: '16:9', label: '16:9 (Paysage)' },
 { id: '4:3', label: '4:3 (Standard)' },
 { id: '2:3', label: '2:3 (Portrait)' },
 { id: 'free', label: 'Libre' }
 ].map((ratio) => (
 <button
 key={ratio.id}
 type="button"
 onClick={() => {
 setCropAspectRatio(ratio.id as any);
 setCropPanX(0);
 setCropPanY(0);
 setCropZoom(1);
 }}
 className={`min-h-11 px-3 rounded-xl text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${cropAspectRatio === ratio.id ? 'bg-primary-solid text-primary-foreground' : 'bg-surface-muted border border-border text-muted hover:bg-surface'}`}
 >
 {ratio.label}
 </button>
 ))}
 </div>
 </div>

 {/* Cropping Viewport Container */}
 <div 
 className="w-[400px] max-w-full h-[300px] mx-auto bg-background rounded-2xl relative overflow-hidden flex items-center justify-center select-none border border-border"
 onMouseDown={handleCropMouseDown}
 onMouseMove={handleCropMouseMove}
 onMouseUp={handleCropMouseUp}
 onMouseLeave={handleCropMouseUp}
 onTouchStart={handleCropTouchStart}
 onTouchMove={handleCropTouchMove}
 onTouchEnd={handleCropMouseUp}
 >
 {/* Image being cropped */}
 {cropImageSrc && (
 <img 
 src={cropImageSrc} 
 alt="To Crop" 
 onLoad={(e) => {
 setCropImageNaturalWidth(e.currentTarget.naturalWidth);
 setCropImageNaturalHeight(e.currentTarget.naturalHeight);
 }}
 style={{
 width: (cropImageNaturalWidth && cropImageNaturalHeight) ? (
 (cropImageNaturalWidth / cropImageNaturalHeight > 400 / 300) ? 400 : 300 * (cropImageNaturalWidth / cropImageNaturalHeight)
 ) : 'auto',
 height: (cropImageNaturalWidth && cropImageNaturalHeight) ? (
 (cropImageNaturalWidth / cropImageNaturalHeight > 400 / 300) ? 400 / (cropImageNaturalWidth / cropImageNaturalHeight) : 300
 ) : 'auto',
 transform: `translate(${cropPanX}px, ${cropPanY}px) scale(${cropZoom})`,
 transformOrigin: 'center',
 transition: isDraggingCrop ? 'none' : 'transform 0.1s ease-out',
 pointerEvents: 'none',
 maxWidth: 'none',
 maxHeight: 'none'
 }}
 className="absolute"
 />
 )}

 {/* Cropping Frame Overlay */}
 <div 
 style={{
 width: cropAspectRatio === '1:1' ? 200 :
 cropAspectRatio === '16:9' ? 280 :
 cropAspectRatio === '4:3' ? 240 :
 cropAspectRatio === '2:3' ? 160 : 240,
 height: cropAspectRatio === '1:1' ? 200 :
 cropAspectRatio === '16:9' ? 157.5 :
 cropAspectRatio === '4:3' ? 180 :
 cropAspectRatio === '2:3' ? 240 : 180,
 }}
 className="border-2 border-dashed border-amber-400 absolute pointer-events-none z-10 shadow-[0_0_0_9999px_rgba(15,23,42,0.65)] rounded-lg"
 >
 {/* Corner markers */}
 <div className="absolute -top-1.5 -left-1.5 w-3 h-3 border-t-2 border-l-2 border-amber-400" />
 <div className="absolute -top-1.5 -right-1.5 w-3 h-3 border-t-2 border-r-2 border-amber-400" />
 <div className="absolute -bottom-1.5 -left-1.5 w-3 h-3 border-b-2 border-l-2 border-amber-400" />
 <div className="absolute -bottom-1.5 -right-1.5 w-3 h-3 border-b-2 border-r-2 border-amber-400" />
 </div>
 </div>

 {/* Zoom Slider */}
 <div className="w-full space-y-2">
 <div className="flex justify-between text-xs font-bold text-muted ">
 <span>Zoom</span>
 <span className="font-mono text-primary">{Math.round(cropZoom * 100)}%</span>
 </div>
 <input 
 type="range" 
 min="1" 
 max="4" 
 step="0.01"
 value={cropZoom}
 onChange={(e) => setCropZoom(parseFloat(e.target.value))}
 className="w-full accent-[var(--primary)] h-1.5 bg-surface-muted rounded-lg appearance-none cursor-pointer"
 />
 </div>

 {/* Reset button */}
 <button
 type="button"
 onClick={() => {
 setCropPanX(0);
 setCropPanY(0);
 setCropZoom(1);
 }}
 className="text-xs font-bold text-muted hover:text-primary transition"
 >
 Réinitialiser la position et le zoom
 </button>
 </div>

 {/* Modal Footer */}
 <div className="p-6 border-t border-border-subtle bg-surface-muted flex gap-3">
 <button 
 type="button"
 onClick={() => setCropperOpen(false)}
 className="flex-1 py-2.5 border border-border text-muted font-bold rounded-xl text-xs hover:bg-surface-muted transition"
 >
 Annuler
 </button>
 <button 
 type="button"
 onClick={handleApplyCrop}
 className="flex-1 py-2.5 bg-primary hover:bg-primary-hover text-white font-bold rounded-xl text-xs transition shadow-md shadow-primary/10"
 >
 Valider le rognage
 </button>
 </div>
 </div>
 </div>
 )}
 </div>
 </div>
 );
 return typeof document === 'undefined' ? editorTree : createPortal(editorTree, document.body);
 }

 return (
 <>
 <ConfirmDialog
 open={deleteTemplateId !== null}
 onClose={() => setDeleteTemplateId(null)}
 onConfirm={() => {
 if (deleteTemplateId) void confirmDeleteTemplate(deleteTemplateId);
 }}
 title={`Supprimer « ${templates.find((t) => t.id === deleteTemplateId)?.name ?? 'ce modèle'} » ?`}
 description="Cette action est définitive."
 confirmLabel="Supprimer"
 tone="danger"
 />
 {renderMockupImportModal()}
      {renderAiComposeModal()}
      <AiTokenPurchaseModal
        open={aiTokenModalOpen}
        onClose={() => setAiTokenModalOpen(false)}
        onSuccess={() => setAiAllowance(getAiSimulationAllowance())}
      />
      <AiComposeFullscreenLoader
        active={showInvitationStudioLoader}
        embedText={aiComposeEmbedText}
        hasReferences={aiComposeFiles.length > 0}
        title={
          aiComposePrompt.toLowerCase().includes('retouche') || aiComposePrompt.toLowerCase().includes('altér')
            ? 'Retouche de l’invitation IA…'
            : undefined
        }
        stageHint={aiComposeStage || (invitationStudioJob ? 'La génération continue même si vous quittez cet écran.' : null)}
        onContinueInBackground={hideInvitationLoader}
      />
 <div className="space-y-6">
 <PageHero
 eyebrow="Invitations"
 title="Modèles"
 subtitle="Choisissez un modèle d’invitation ou créez le vôtre avec l’IA."
 image="/images/pages/modeles.jpg"
 />
 {user?.role === 'USER' && templatesAtLimit ? (
 <PlanLimitCallout kind="templates" planQuota={planQuota} planName={planLabel} />
 ) : null}

 {error && <Alert variant="error">{error}</Alert>}

 {success && (
 <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-500/40 text-emerald-900 dark:text-emerald-100 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm shadow-sm ring-1 ring-emerald-500/20 animate-in fade-in">
 <div className="flex items-start gap-3 min-w-0 flex-1">
 <div className="p-1 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5">
   <CheckCircle2 className="w-5 h-5" />
 </div>
 <p className="min-w-0 text-sm text-foreground break-words">{success}</p>
 </div>
 <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
 <Link
   href="/dashboard/events"
   className="min-h-10 inline-flex items-center justify-center px-3 rounded-xl text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 hover:bg-emerald-500/25 transition shrink-0"
 >
   Lier à un événement
 </Link>
 <button
   type="button"
   onClick={() => setSuccess('')}
   className="p-1.5 rounded-lg text-muted hover:text-foreground hover:bg-emerald-500/10 transition-colors"
   aria-label="Fermer la notification"
 >
   <X className="w-4 h-4" />
 </button>
 </div>
 </div>
 )}

 {(() => {
 const showLibraryTab = !isSuperAdmin && catalogTemplates.length > 0;
 const tabs: Array<{ id: TemplatesListTab; label: string; icon: typeof BookOpen; count: number }> = [
 { id: 'mine', label: isSuperAdmin ? 'Tous les modèles' : 'Mes modèles', icon: FolderHeart, count: listTemplates.length },
 ...(showLibraryTab
 ? [{ id: 'library' as const, label: 'Bibliothèque', icon: BookOpen, count: catalogTemplates.length }]
 : []),
 ];
 return (
 <UnderlineTabs
 value={activeListTab}
 onChange={setListTab}
 ariaLabel="Sections des modèles"
 idPrefix="templates-tab"
 tabs={tabs}
 action={
 <>

 {isSuperAdmin && (
 <Link
 href={ADMIN_TEMPLATES_HREF}
 className="inline-flex items-center gap-2 px-4 py-2.5 border border-border text-foreground font-semibold rounded-[var(--radius-button)] text-xs transition hover:bg-surface-muted"
 >
 <ArrowLeft className="w-4 h-4" />
 Catalogue Super Admin
 </Link>
 )}
 <Button
 onClick={startAiComposeFromList}
 disabled={aiComposeBusy}
 title={`Décrire la fête et laisser l’IA créer la carte (dès ${AI_INVITATION_COMPOSE_TOKEN_COST} jetons)`}
 leftIcon={aiComposeBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
 >
 Créer avec l’IA
 </Button>
 <input
 ref={mockupInputRef}
 type="file"
 accept="image/jpeg,image/png,image/webp"
 className="hidden"
 onChange={(e) => handleMockupFileChange(e, true)}
 />
 <OverflowMenu
 align="right"
 triggerLabel="Autres façons de créer un modèle"
 triggerClassName="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-button)] text-muted hover:bg-surface-muted hover:text-foreground transition touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
 trigger={<MoreHorizontal className="w-5 h-5" aria-hidden />}
 items={[
 {
 id: 'import',
 label: mockupImporting ? (ocrProgress !== null ? `Texte ${ocrProgress}%` : 'Import…') : 'Importer une carte',
 icon: Upload,
 disabled: mockupImporting,
 onSelect: () => mockupInputRef.current?.click(),
 },
 { id: 'scratch', label: 'Partir de zéro', icon: PlusCircle, onSelect: () => handleCreateTemplateClick('studio') },
 ]}
 />
 </>
 }
 />
 );
 })()}

 {(() => {
 const shownCount = activeListTab === 'library' ? filteredCatalog.length : filteredList.length;
 const categoryPills = (
 <CatalogueChoicePills
 ariaLabel="Catégorie de modèle"
 options={TEMPLATE_CATEGORY_OPTIONS}
 value={templateCategory}
 onChange={(id) => withPageReset(setTemplateCategory)((id || 'all') as TemplateCategoryFilter)}
 />
 );
 return (
 <CatalogueFilterBar
 search={templateSearch}
 onSearchChange={withPageReset(setTemplateSearch)}
 searchPlaceholder={isSuperAdmin ? 'Nom du modèle, organisation…' : 'Rechercher un modèle…'}
 searchLabel="Rechercher un modèle"
 hideViewToggle
 hideMap
 hideShare
 chips={templateFilterChips}
 onRemoveChip={removeTemplateFilterChip}
 onClearChips={resetTemplateFilters}
 resultLabel={`${shownCount} modèle${shownCount > 1 ? 's' : ''}`}
 modalTitle="Filtrer les modèles"
 modalDescription="Choisissez une catégorie et un tri. Cliquez une seconde fois sur un choix pour le retirer."
 actions={
 <ViewModeToggle
 storageKey="em-view-templates"
 value={templatesViewMode}
 onChange={setTemplatesViewMode}
 columns={templatesColumns}
 onColumnsChange={setTemplatesColumns}
 defaultMode="grid"
 />
 }
 filters={
 <div className="space-y-5">
 <CatalogueFilterField label="Catégorie">{categoryPills}</CatalogueFilterField>
 <CatalogueFilterField label="Tri">
 <CatalogueChoicePills
 options={TEMPLATE_SORT_OPTIONS}
 value={templateSort}
 onChange={(id) => setTemplateSort((id || 'recent') as TemplateSortMode)}
 />
 </CatalogueFilterField>
 {isSuperAdmin ? (
 <>
 <CatalogueFilterField label="Portée">
 <CatalogueChoicePills
 options={TEMPLATE_SCOPE_OPTIONS}
 value={templateScope}
 onChange={(id) => withPageReset(setTemplateScope)((id || 'all') as TemplateScopeFilter)}
 />
 </CatalogueFilterField>
 <CatalogueFilterField label="Vitrine landing">
 <CatalogueChoicePills
 options={TEMPLATE_LANDING_OPTIONS}
 value={templateLanding}
 onChange={(id) => withPageReset(setTemplateLanding)((id || 'all') as TemplateLandingFilter)}
 />
 </CatalogueFilterField>
 </>
 ) : null}
 </div>
 }
 />
 );
 })()}

 {activeListTab === 'library' && (
 <section
 id="templates-panel-library"
 role="tabpanel"
 aria-labelledby="templates-tab-library"
 className="space-y-4"
 >
 <TemplateCardGrid
 templates={paginatedCatalog}
 isSuperAdmin={false}
 emptyMessage="Aucun modèle de la bibliothèque ne correspond à ces filtres."
 emptyAction={
 <Button type="button" variant="secondary" onClick={resetTemplateFilters}>
 Réinitialiser les filtres
 </Button>
 }
 layout={templatesViewMode}
 columns={templatesColumns}
 onViewDetails={(t) => setPreviewTemplate(t as TemplateItem)}
 onUseInStudio={(t) => void startAiComposeFromModel(t)}
 onDuplicate={
 canDuplicateAny && (!templatesAtLimit || canDuplicateAsDraft)
 ? (t) => handleDuplicateTemplate(t as TemplateItem)
 : undefined
 }
 />
 <Pagination
 page={catalogPage}
 pageSize={templatesPageSize}
 total={filteredCatalog.length}
 onPageChange={setCatalogPage}
 onPageSizeChange={setTemplatesPageSize}
 itemLabel="modèles"
 />
 </section>
 )}

 {activeListTab === 'mine' && (
 <section
 id="templates-panel-mine"
 role="tabpanel"
 aria-labelledby="templates-tab-mine"
 className="space-y-4"
 >
 <TemplateCardGrid
 templates={
 isSuperAdmin || canUseCustomTemplates
 ? paginatedOwn
 : paginatedOwn.map((t) => (t.isDraft ? t : { ...t, canDelete: false }))
 }
 isSuperAdmin={isSuperAdmin}
 layout={templatesViewMode}
 columns={templatesColumns}
 onViewDetails={(t) => setPreviewTemplate(t as TemplateItem)}
 onUseInStudio={(t) => void startAiComposeFromModel(t)}
 emptyMessage={
 listTemplates.length > 0
 ? 'Aucun modèle ne correspond à ces filtres.'
 : isSuperAdmin
 ? "Aucun modèle. Créez un modèle global ou pour une organisation."
 : 'Aucun modèle.'
 }
 emptyAction={
 listTemplates.length > 0 ? (
 <Button type="button" variant="secondary" onClick={resetTemplateFilters}>
 Réinitialiser les filtres
 </Button>
 ) : (
 <div className="flex flex-col gap-3 items-center">
 <button
 type="button"
 onClick={startAiComposeFromList}
 disabled={aiComposeBusy}
 className="inline-flex min-h-11 items-center gap-2 px-5 py-2.5 border border-border text-foreground font-semibold rounded-[var(--radius-button)] text-sm transition hover:bg-surface-muted cursor-pointer"
 >
 {aiComposeBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
 Créer mon carton
 </button>
 <details className="text-center">
   <summary className="min-h-11 inline-flex items-center text-sm font-semibold text-muted cursor-pointer hover:text-foreground">
     Autre départ
   </summary>
   <div className="mt-2 flex flex-col sm:flex-row gap-2 justify-center">
 {canUseMockupImport && (
 <button
 type="button"
 onClick={() => mockupInputRef.current?.click()}
 disabled={mockupImporting}
 className="inline-flex min-h-11 items-center gap-2 px-4 py-2 border border-border text-foreground font-semibold rounded-[var(--radius-button)] text-sm transition hover:bg-surface-muted disabled:opacity-50 cursor-pointer"
 >
 {mockupImporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
 Importer une image
 </button>
 )}
 <button
 type="button"
 onClick={() => handleCreateTemplateClick('studio')}
 className="inline-flex min-h-11 items-center gap-2 px-4 py-2 border border-border text-foreground font-semibold rounded-[var(--radius-button)] text-sm transition hover:bg-surface-muted cursor-pointer"
 >
 <PlusCircle className="w-4 h-4" />
 Éditeur vide
 </button>
 </div>
 </details>
 </div>
 )
 }
 onEdit={(t) => handleEditTemplateClick(t as TemplateItem)}
 onDuplicate={
 isSuperAdmin || (canUseCustomTemplates && !templatesAtLimit) || canDuplicateAsDraft
 ? (t) => handleDuplicateTemplate(t as TemplateItem)
 : undefined
 }
 onDelete={(id) => handleDeleteTemplate(id)}
 onToggleDraft={draftsEnabled || isSuperAdmin ? (t) => void handleToggleDraft(t as TemplateItem) : undefined}
 />
 <Pagination
 page={ownTemplatesPage}
 pageSize={templatesPageSize}
 total={filteredList.length}
 onPageChange={setOwnTemplatesPage}
 onPageSizeChange={setTemplatesPageSize}
 itemLabel="modèles"
 />
 </section>
 )}
 </div>

 <InvitationDuplicateModal
 open={Boolean(duplicateTarget)}
 sourceName={duplicateTarget?.name || ''}
 loading={duplicating}
 onClose={() => {
 if (duplicating) return;
 setDuplicateTarget(null);
 }}
 onConfirm={confirmDuplicateTemplate}
 />

 <TemplatePreviewModal
 open={Boolean(previewTemplate)}
 onClose={() => setPreviewTemplate(null)}
 template={previewTemplate ? {
 id: previewTemplate.id,
 name: previewTemplate.name,
 content: previewTemplate.content,
 createdAt: previewTemplate.createdAt || '',
 tenantId: previewTemplate.tenantId,
 tenantName: previewTemplate.tenant?.name,
 tenant: previewTemplate.tenant,
 showOnLanding: previewTemplate.showOnLanding,
 isGlobal: previewTemplate.isGlobal,
 } : null}
 canEdit={true}
 canDuplicate={canDuplicateAny && !templatesAtLimit}
 onEdit={(t) => {
 setPreviewTemplate(null);
 handleEditTemplateClick(t as TemplateItem);
 }}
 onDuplicate={(t) => {
 setPreviewTemplate(null);
 handleDuplicateTemplate(t as TemplateItem);
 }}
 onUseInStudio={(t) => {
 setPreviewTemplate(null);
 void startAiComposeFromModel(t);
 }}
 />

 <Modal
 open={saveUpgradeModalOpen}
 onClose={() => setSaveUpgradeModalOpen(false)}
 size="md"
 title={
 <div className="flex items-center gap-2.5">
 <div className="p-2 rounded-xl bg-surface-muted text-amber-600 dark:text-amber-400 border border-border">
 <Crown className="w-5 h-5" aria-hidden />
 </div>
 <div>
 <span className="text-base font-semibold text-foreground block">
 Enregistrement de modèle d’invitation
 </span>
 <span className="text-xs text-muted block font-normal">
 Copie gardée sur cet appareil
 </span>
 </div>
 </div>
 }
 >
 <div className="space-y-4 pt-1">
 <div className="p-4 rounded-xl bg-surface-muted/50 border border-border space-y-1.5">
 <p className="text-sm font-semibold text-foreground">
 Votre modèle « {templateName || 'Nouvelle invitation'} » est prêt !
 </p>
 <p className="text-xs text-muted leading-relaxed">
 {saveRefusal?.error
 ?? (!canUseCustomTemplates
 ? 'Enregistrement réservé aux forfaits professionnels.'
 : `Limite de ${planQuota ? `${planQuota.limits.maxTemplates} ` : ''}modèle(s) atteinte${planLabel ? ` (${planLabel})` : ''}.`)}
 </p>
 </div>

 <div className="flex flex-col gap-2.5 pt-2">
 <button
 type="button"
 onClick={() => {
 window.open(saveRefusal?.upgrade?.href || '/dashboard/billing', '_blank');
 }}
 className="inline-flex min-h-11 items-center justify-center gap-2 px-4 py-2.5 bg-primary-solid hover:bg-primary-solid-hover text-primary-foreground font-semibold rounded-xl text-xs transition cursor-pointer"
 >
 <span>{saveRefusal?.upgrade ? `Passer au forfait ${saveRefusal.upgrade.planName}` : 'Voir les formules'}</span>
 </button>
 {saveRefusal?.canSaveAsDraft ? (
 <button
 type="button"
 disabled={saving}
 onClick={() => {
 setSaveUpgradeModalOpen(false);
 void handleSaveTemplate({ asDraft: true });
 }}
 className="inline-flex min-h-11 items-center justify-center gap-2 px-4 py-2.5 border border-primary/40 bg-primary/10 hover:bg-primary/15 text-primary font-semibold rounded-xl text-xs transition cursor-pointer disabled:opacity-50"
 >
 Enregistrer en brouillon
 </button>
 ) : null}
 <div className="flex flex-col sm:flex-row gap-2.5">
 <Link
   href="/dashboard/events"
   className="flex-1 inline-flex min-h-11 items-center justify-center gap-2 px-4 py-2.5 border border-border bg-surface hover:bg-surface-muted text-foreground font-semibold rounded-xl text-xs transition"
 >
   Continuer vers un événement
 </Link>
 <button
 type="button"
 onClick={() => setSaveUpgradeModalOpen(false)}
 className="inline-flex min-h-11 items-center justify-center px-4 py-2.5 border border-border bg-surface hover:bg-surface-muted text-foreground font-semibold rounded-xl text-xs transition cursor-pointer"
 >
 Continuer à peaufiner
 </button>
 </div>
 <p className="text-xs text-muted text-center"><ChannelText text="Depuis l’événement, vous pourrez l’envoyer sur WhatsApp." /></p>
 </div>
 </div>
 </Modal>
 </>
 );
}
