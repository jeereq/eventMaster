'use client';

import React, { useState, useMemo, useEffect } from 'react';
import dynamic from 'next/dynamic';
import StudioLoadingPanel from '@/components/StudioLoadingPanel';
import PublicPageShell, { PublicPageHero } from '@/components/PublicPageShell';
import PublicCtaBand from '@/components/PublicCtaBand';
import {
  type RoomLayoutBlueprint,
} from '@/lib/roomLayoutUtils';
import { useAuth } from '@/context/AuthContext';
import { usePlatformSite } from '@/context/PlatformSiteContext';
import {
  Sparkles,
  LayoutGrid,
  Eye,
  ArrowRight,
  Users,
  Building2,
  ScanLine,
  ShieldCheck,
  Pencil,
  SlidersHorizontal,
  Clock,
  ChevronLeft,
  ChevronRight,
  Ruler,
} from '@/components/icons';
import { Button, Modal } from '@/components/ui';
import { cn } from '@/lib/cn';
import LandingRoomPlanAiStudio from '@/components/landing/LandingRoomPlanAiStudio';
import PlanViewModeToggle from '@/components/PlanViewModeToggle';
import { api } from '@/lib/api';
import type { ShowcasePlanData } from '@/components/showcase/ShowcasePlanEditorModal';
import ShowcasePlanPicker from '@/components/showcase/ShowcasePlanPicker';
import {
  filterShowcasePlans,
  showcaseCategoryLabel,
  showcasePlanFacts,
  sortShowcasePlans,
  type CapacityBucket,
} from '@/lib/showcasePlanCatalog';
import CrowdSimulationControls from '@/components/room/CrowdSimulationControls';
import { buildGuestSimulation, type GuestDressCodeSetting, type GuestSimulationSettings } from '@/lib/roomGuestSimulation';

const ShowcasePlanEditorModal = dynamic(
  () => import('@/components/showcase/ShowcasePlanEditorModal'),
  { ssr: false },
);


const RoomLayoutPreview = dynamic(() => import('@/components/RoomLayoutPreview'), {
  loading: () => (
    <StudioLoadingPanel
      compact
      className="w-full min-h-0 aspect-[16/10] sm:aspect-[16/9] max-h-[560px] rounded-2xl"
      label="Chargement du plan 2D / 3D"
    />
  ),
  ssr: false,
});

/**
 * Seuls les modèles enregistrés en base (avec leur plan 2D/3D) sont affichés :
 * aucun modèle intégré au code ne sert de secours.
 */
function hasStoredBlueprint(plan?: ShowcasePlanData | null): boolean {
  return Boolean(plan?.blueprint && typeof plan.blueprint === 'object');
}


function resolvePlanBlueprint(
  plan?: ShowcasePlanData | null,
): RoomLayoutBlueprint | null {
  return hasStoredBlueprint(plan) ? (plan!.blueprint as RoomLayoutBlueprint) : null;
}

export default function Plans3DPage() {
  const { user, access } = useAuth();
  const { site } = usePlatformSite();
  const isRoomBlocked = site?.studioVisibility?.room === false;
  const protocolLocked = Boolean(access?.isProtocolOnly);

  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const isAuthorizedCommercial = Boolean(
    user?.role === 'COMMERCIAL' && user.commercialPermissions?.canManageShowcasePlans,
  );
  const canManageShowcase = isSuperAdmin || isAuthorizedCommercial;

  const [showcasePlans, setShowcasePlans] = useState<ShowcasePlanData[]>([]);
  /** `true` tant que la base n'a pas répondu : on n'affiche aucun modèle d'ici là. */
  const [plansLoading, setPlansLoading] = useState(true);
  const [selectedPlanId, setSelectedPlanId] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [capacity, setCapacity] = useState<CapacityBucket>('all');
  const [force2d, setForce2d] = useState(true);
  /** « Salle remplie » : le visiteur voit le modèle occupé par des invités simulés (2D et 3D). */
  const [crowd, setCrowd] = useState<GuestSimulationSettings | null>(null);
  const [dressCode, setDressCode] = useState<GuestDressCodeSetting | null>(null);
  const [studioBlueprint, setStudioBlueprint] = useState<RoomLayoutBlueprint | null>(null);
  const [previewReady, setPreviewReady] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);

  // États des modales d'administration Super Admin / Commercial
  const [editorModalOpen, setEditorModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<ShowcasePlanData | null>(null);

  const openRoomPlanStudio = () => {
    setStudioOpen(true);
    if (typeof window !== 'undefined') {
      const nextHash = '#studio-ia';
      if (window.location.hash !== nextHash) {
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${nextHash}`);
      }
    }
  };

  const closeRoomPlanStudio = () => {
    setStudioOpen(false);
    if (typeof window !== 'undefined' && window.location.hash === '#studio-ia') {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncFromHash = () => {
      if (window.location.hash === '#studio-ia') setStudioOpen(true);
    };
    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, []);

  useEffect(() => {
    setPreviewReady(true);
  }, []);

  // Chargement des plans configurés depuis l'API backend
  useEffect(() => {
    let isMounted = true;
    api
      .get('/public/showcase-plans')
      .then((data: any) => {
        if (!isMounted) return;
        const stored: ShowcasePlanData[] = Array.isArray(data?.plans) ? data.plans : [];
        setShowcasePlans(stored.filter(hasStoredBlueprint));
        // Modèle demandé par un lien direct (accueil, partage) : /plans-3d?plan=…
        const requested = new URLSearchParams(window.location.search).get('plan');
        if (requested) setSelectedPlanId(requested);
      })
      .catch((err) => {
        // Aucun modèle de secours : sans réponse de la base, la vitrine reste vide.
        console.warn('[Plans3D] Modèles indisponibles :', err);
        if (isMounted) setShowcasePlans([]);
      })
      .finally(() => {
        if (isMounted) setPlansLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Modèles visibles : les visiteurs ne voient que les modèles publiés.
  const visiblePlans = useMemo(
    () => sortShowcasePlans(showcasePlans.filter((p) => canManageShowcase || p.isPublished !== false)),
    [showcasePlans, canManageShowcase],
  );

  const filteredPlans = useMemo(
    () => filterShowcasePlans(visiblePlans, { query, category: selectedCategory, capacity }),
    [visiblePlans, query, selectedCategory, capacity],
  );

  // Plan actuellement actif
  const activePlan = useMemo(() => {
    const found = visiblePlans.find((p) => p.id === selectedPlanId);
    if (found) return found;
    return filteredPlans[0] ?? visiblePlans[0] ?? null;
  }, [visiblePlans, filteredPlans, selectedPlanId]);

  /** Précédent / suivant parcourent les résultats affichés, ou tous les modèles si l'actif en est sorti. */
  const navPlans = useMemo(
    () => (activePlan && filteredPlans.some((p) => p.id === activePlan.id) ? filteredPlans : visiblePlans),
    [activePlan, filteredPlans, visiblePlans],
  );
  const activeIndex = activePlan ? navPlans.findIndex((p) => p.id === activePlan.id) : -1;
  const activeFacts = useMemo(() => (activePlan ? showcasePlanFacts(activePlan) : null), [activePlan]);

  const selectPlan = (plan: ShowcasePlanData) => {
    setStudioBlueprint(null);
    if (plan.id) setSelectedPlanId(plan.id);
    // Sur téléphone, la galerie est sous le plan : on remonte pour voir le modèle chargé.
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      const viewer = document.getElementById('plan-viewer');
      if (viewer && viewer.getBoundingClientRect().top < 0) {
        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        viewer.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' });
      }
    }
  };

  const stepPlan = (direction: -1 | 1) => {
    if (navPlans.length === 0) return;
    const from = activeIndex < 0 ? 0 : activeIndex;
    const next = navPlans[(from + direction + navPlans.length) % navPlans.length];
    if (next?.id) {
      setStudioBlueprint(null);
      setSelectedPlanId(next.id);
    }
  };

  const templateBlueprint = useMemo<RoomLayoutBlueprint | null>(() => {
    return resolvePlanBlueprint(activePlan);
  }, [activePlan]);

  const baseBlueprint = studioBlueprint ?? templateBlueprint;
  // Salle remplie : thème choisi par le visiteur ; les photos de personnes du modèle restent privées.
  const activeBlueprint = useMemo<RoomLayoutBlueprint | null>(() => {
    if (!baseBlueprint || !crowd) return baseBlueprint;
    return {
      ...baseBlueprint,
      metadata: {
        ...baseBlueprint.metadata,
        guestPortraits: undefined,
        guestDressCode: dressCode ?? baseBlueprint.metadata?.guestDressCode,
      },
    };
  }, [baseBlueprint, crowd, dressCode]);

  const publishedCount = useMemo(() => {
    return showcasePlans.filter((p) => p.isPublished !== false).length;
  }, [showcasePlans]);

  const editorUrl = protocolLocked
    ? '/dashboard/protocol'
    : user
      ? '/dashboard/rooms'
      : '/register?kind=ORGANIZER&intent=personal&action=room_editor';

  // Statistiques du blueprint actif
  const stats = useMemo(() => {
    if (!activeBlueprint) return { seats: 0, tables: 0, fixtures: 0, guests: 0, dancers: 0 };
    let seats = 0;
    let tables = 0;
    for (const f of activeBlueprint.furniture || []) {
      if (f.kind === 'table') {
        tables += 1;
        seats += f.capacity || 0;
      }
    }
    const fixtures = activeBlueprint.fixtures?.length || 0;
    const sim = crowd ? buildGuestSimulation(activeBlueprint, crowd) : null;
    return { seats, tables, fixtures, guests: sim ? sim.guests.length : 0, dancers: sim?.dancing ?? 0 };
  }, [activeBlueprint, crowd]);

  // Callback après enregistrement dans l'éditeur de modèle
  const handlePlanSaved = (savedPlan: ShowcasePlanData) => {
    setShowcasePlans((current) => {
      const idx = current.findIndex((p) => p.id === savedPlan.id);
      if (idx >= 0) {
        const copy = [...current];
        copy[idx] = savedPlan;
        return copy;
      }
      return [...current, savedPlan];
    });
    if (savedPlan.id) {
      setSelectedPlanId(savedPlan.id);
    }
    setStudioBlueprint(null);
  };

  return (
    <PublicPageShell faqHref="/faq" mobileFooterPad>
      {/* ─── Hero épuré ─── */}
      <PublicPageHero
        title="Modèles de salles 2D & 3D interactifs"
        description={
          isRoomBlocked
            ? "Configurations témoins en 2D / 3D. Le studio d'agencement par IA arrive prochainement."
            : "Configurations témoins en 2D / 3D ou composition sur mesure avec l'IA."
        }
        compact
      >
        <div className="pt-1 flex flex-wrap items-center gap-2.5">
          <Button href="#plan-viewer" size="sm" className="max-xl:hidden">
            Voir le plan 2D / 3D
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={openRoomPlanStudio}
            leftIcon={isRoomBlocked ? <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" /> : <Sparkles className="w-3.5 h-3.5" />}
            className={isRoomBlocked ? 'border-amber-500/30 text-amber-800 dark:text-amber-300 bg-amber-500/10' : undefined}
          >
            {isRoomBlocked ? 'Studio IA (À venir)' : 'Composer avec l’IA'}
          </Button>
          <Button href="/marketplace/salles" size="sm" variant="ghost" leftIcon={<Building2 className="w-3.5 h-3.5" />}>
            Salles en RDC
          </Button>
        </div>
      </PublicPageHero>

      <div className="page-container py-6 sm:py-10 space-y-12">
        {/* ─── Accès Super Admin / Commercial habilité : la gestion se fait dans le tableau de bord ─── */}
        {canManageShowcase && (
          <aside
            aria-label="Gestion des modèles de salles"
            className="rounded-2xl border border-primary/30 bg-primary/5 dark:bg-primary/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <ShieldCheck className="w-5 h-5 text-primary shrink-0" aria-hidden />
              <p className="text-xs sm:text-sm text-foreground">
                <span className="font-semibold">{publishedCount} modèle{publishedCount > 1 ? 's' : ''} public{publishedCount > 1 ? 's' : ''}</span>
                <span className="text-muted"> sur {showcasePlans.length}. Les modèles masqués n’apparaissent qu’à vous.</span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {activePlan ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setEditingPlan(activePlan);
                    setEditorModalOpen(true);
                  }}
                  leftIcon={<Pencil className="w-3.5 h-3.5" />}
                >
                  Éditer ce modèle
                </Button>
              ) : null}
              <Button size="sm" href="/dashboard/admin/modeles-salles" leftIcon={<SlidersHorizontal className="w-3.5 h-3.5" />}>
                Gérer les modèles
              </Button>
            </div>
          </aside>
        )}

        <section
          id="plan-viewer"
          className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px] items-start scroll-mt-20"
        >
          {/* Téléphone et tablette : le plan d’abord, la description et les chiffres ensuite. */}
          <div className="min-w-0 flex flex-col gap-4">
            <div className="max-xl:contents xl:space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs max-xl:-mb-2">
                {studioBlueprint ? (
                  <span className="font-semibold px-2 py-0.5 rounded-full bg-primary/10 text-primary">Studio IA</span>
                ) : activePlan ? (
                  <>
                    <span className="font-semibold px-2 py-0.5 rounded-full bg-surface-muted border border-border text-foreground">
                      {showcaseCategoryLabel(activePlan.category, true)}
                    </span>
                    {activeIndex >= 0 ? (
                      <span className="text-muted tabular-nums">
                        Modèle {activeIndex + 1} sur {navPlans.length}
                      </span>
                    ) : null}
                    {canManageShowcase && activePlan.isPublished === false && (
                      <span className="font-bold px-2 py-0.5 rounded-full bg-surface-muted text-muted border border-border">
                        Masqué au public
                      </span>
                    )}
                  </>
                ) : null}
              </div>
              <h2 className="text-lg sm:text-xl font-semibold text-foreground">
                {studioBlueprint ? 'Plan généré par l’IA' : activePlan?.name ?? 'Modèles de salles'}
              </h2>
              <p className="text-xs sm:text-sm text-muted leading-relaxed max-w-3xl max-xl:order-1">
                {studioBlueprint
                  ? 'Le studio IA a posé ce plan. Basculez 2D / 3D, puis ouvrez l’éditeur pour le peaufiner.'
                  : activePlan
                    ? activePlan.description || 'Basculez entre le plan 2D et la vue 3D, puis remplissez la salle pour la voir occupée.'
                    : plansLoading
                      ? 'Chargement des modèles…'
                      : 'Aucun modèle n’est encore enregistré. Ils s’afficheront ici dès qu’un modèle sera ajouté.'}
              </p>
              {!studioBlueprint && activeFacts ? (
                <ul className="flex flex-wrap gap-2 pt-1 text-xs max-xl:order-1" aria-label="Caractéristiques du modèle">
                  {activeFacts.seats > 0 ? (
                    <li className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 font-semibold text-foreground tabular-nums">
                      <Users className="w-3.5 h-3.5 text-primary" aria-hidden /> {activeFacts.seats} places
                    </li>
                  ) : null}
                  {activeFacts.tables > 0 ? (
                    <li className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-foreground tabular-nums">
                      <LayoutGrid className="w-3.5 h-3.5 text-primary" aria-hidden /> {activeFacts.tables} table{activeFacts.tables > 1 ? 's' : ''}
                    </li>
                  ) : null}
                  {activeFacts.rows > 0 ? (
                    <li className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-foreground tabular-nums">
                      <LayoutGrid className="w-3.5 h-3.5 text-primary" aria-hidden /> {activeFacts.rows} rangée{activeFacts.rows > 1 ? 's' : ''}
                    </li>
                  ) : null}
                  {activeFacts.widthM > 0 ? (
                    <li className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-foreground tabular-nums">
                      <Ruler className="w-3.5 h-3.5 text-primary" aria-hidden /> {activeFacts.widthM} × {activeFacts.heightM} m · {activeFacts.areaM2} m²
                    </li>
                  ) : null}
                  <li className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-foreground">
                    <Building2 className="w-3.5 h-3.5 text-primary" aria-hidden /> Salle {activeFacts.shapeLabel.toLowerCase()}
                  </li>
                </ul>
              ) : null}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <PlanViewModeToggle force2d={force2d} onChange={setForce2d} />
                <CrowdSimulationControls
                  crowd={crowd}
                  onCrowdChange={(next) => {
                    setCrowd(next);
                    // Les invités se voient mieux en 3D : on y bascule à l'activation.
                    if (next && !crowd) setForce2d(false);
                  }}
                  dressCode={dressCode ?? baseBlueprint?.metadata?.guestDressCode ?? null}
                  onDressCodeChange={setDressCode}
                  seeded={baseBlueprint?.metadata?.guestSimulation}
                />
              </div>
              <Button href={editorUrl} size="sm" rightIcon={<ArrowRight className="w-3.5 h-3.5" />}>
                {protocolLocked ? 'Desk protocole' : 'Personnaliser dans l’éditeur'}
              </Button>
            </div>

            {/* Visualiseur WebGL / 2D interactif */}
            <div className="rounded-2xl sm:rounded-3xl border border-primary/25 bg-stage overflow-hidden shadow-xl relative">
              <div className="w-full aspect-[16/10] sm:aspect-[16/9] max-h-[580px] min-h-[300px] max-xl:landscape:max-h-[62dvh] max-xl:landscape:min-h-[260px]">
                {previewReady && activeBlueprint ? (
                  <RoomLayoutPreview
                    blueprint={activeBlueprint}
                    quality="showcase"
                    guestSimulation={crowd}
                    force2d={force2d}
                    onForce2dChange={setForce2d}
                    showDepthControls={false}
                    showMeta={false}
                    allowExpand
                    expandWhen3d
                    className="w-full h-full"
                  />
                ) : (
                  <div
                    className={cn(
                      'w-full h-full flex items-center justify-center text-muted text-xs',
                      (activeBlueprint || plansLoading) && 'animate-pulse motion-reduce:animate-none',
                    )}
                    role="status"
                  >
                    {activeBlueprint
                      ? 'Chargement du rendu spatial 2D / 3D…'
                      : plansLoading
                        ? 'Chargement des modèles…'
                        : 'Aucun modèle à afficher.'}
                  </div>
                )}
              </div>

              {/* Sous le plan : chiffres et passage au modèle précédent / suivant. */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-4 border-t border-stage-foreground/10 text-stage-foreground text-xs">
                <div className="flex items-center gap-3 min-h-9">
                  {stats.seats > 0 && (
                    <span className="flex items-center gap-1 font-semibold tabular-nums">
                      <Users className="w-3.5 h-3.5 text-festive-on-stage" />
                      <span>~{stats.seats} convives</span>
                    </span>
                  )}
                  {crowd ? (
                    <span className="flex items-center gap-1 font-semibold text-festive-on-stage tabular-nums" aria-live="polite">
                      {stats.guests} invités simulés{stats.dancers > 0 ? ` · ${stats.dancers} sur la piste` : ''}
                    </span>
                  ) : (
                    <span className="hidden sm:inline text-stage-foreground/80">
                      {force2d ? 'Plan coté vu du dessus' : 'Glissez pour tourner à 360°'}
                    </span>
                  )}
                </div>
                {navPlans.length > 1 && !studioBlueprint ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => stepPlan(-1)}
                      className="min-h-9 px-2.5 rounded-lg inline-flex items-center gap-1 font-semibold hover:bg-stage-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stage-foreground/40"
                      aria-label="Modèle précédent"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" aria-hidden />
                      <span className="hidden sm:inline">Précédent</span>
                    </button>
                    <span className="tabular-nums text-stage-foreground/80 px-1">
                      {Math.max(1, activeIndex + 1)} / {navPlans.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => stepPlan(1)}
                      className="min-h-9 px-2.5 rounded-lg inline-flex items-center gap-1 font-semibold hover:bg-stage-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stage-foreground/40"
                      aria-label="Modèle suivant"
                    >
                      <span className="hidden sm:inline">Suivant</span>
                      <ChevronRight className="w-3.5 h-3.5" aria-hidden />
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          <ShowcasePlanPicker
            plans={visiblePlans}
            results={filteredPlans}
            activeId={studioBlueprint ? undefined : activePlan?.id}
            onSelect={selectPlan}
            query={query}
            onQueryChange={setQuery}
            category={selectedCategory}
            onCategoryChange={setSelectedCategory}
            capacity={capacity}
            onCapacityChange={setCapacity}
            loading={plansLoading}
            showHiddenBadge={canManageShowcase}
            className="lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)]"
          />
        </section>

        <Modal
          open={studioOpen}
          onClose={closeRoomPlanStudio}
          title="Composer un plan de salle"
          size="full"
          contentClassName="p-0 sm:p-0"
        >
          <LandingRoomPlanAiStudio
            lockExpanded
            onBlueprintChange={setStudioBlueprint}
            className="border-0 shadow-none rounded-none"
          />
        </Modal>

        <section className="space-y-4">
          <div className="max-w-2xl space-y-1.5">
            <h2 className="em-landing-heading text-lg sm:text-2xl text-foreground">
              Du plan coté à l’accueil jour J
            </h2>
            <p className="text-sm text-muted leading-relaxed">
              Même fichier : millimètres en 2D, visite 3D, places nominatives, QR à l’entrée.
            </p>
          </div>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <li className="flex gap-3">
              <LayoutGrid className="w-5 h-5 text-primary shrink-0 mt-0.5" aria-hidden />
              <div className="space-y-0.5 min-w-0">
                <p className="text-sm font-semibold text-foreground">Plan 2D au millimètre</p>
                <p className="text-xs text-muted leading-relaxed">Cotations, allées de sécurité, ouverture des portes.</p>
              </div>
            </li>
            <li className="flex gap-3">
              <Eye className="w-5 h-5 text-primary shrink-0 mt-0.5" aria-hidden />
              <div className="space-y-0.5 min-w-0">
                <p className="text-sm font-semibold text-foreground">Visite 3D</p>
                <p className="text-xs text-muted leading-relaxed">Tournez la salle dans le navigateur, sans plugin.</p>
              </div>
            </li>
            <li className="flex gap-3">
              <Users className="w-5 h-5 text-primary shrink-0 mt-0.5" aria-hidden />
              <div className="space-y-0.5 min-w-0">
                <p className="text-sm font-semibold text-foreground">Placement des invités</p>
                <p className="text-xs text-muted leading-relaxed">Sièges nominatifs liés à la liste et à la réponse à l’invitation.</p>
              </div>
            </li>
            <li className="flex gap-3">
              <ScanLine className="w-5 h-5 text-primary shrink-0 mt-0.5" aria-hidden />
              <div className="space-y-0.5 min-w-0">
                <p className="text-sm font-semibold text-foreground">Accueil QR</p>
                <p className="text-xs text-muted leading-relaxed">Table et siège sur l’invitation, scan à l’entrée.</p>
              </div>
            </li>
          </ul>
        </section>

      </div>

      <PublicCtaBand
        title="Prêt à concevoir le plan de votre événement ?"
        description="Plan 2D coté, visite 3D interactive et placement nominatif sur table."
        highlights={[
          { icon: LayoutGrid, label: 'Plan 2D coté' },
          { icon: Eye, label: 'Visite 3D 360°' },
          { icon: Users, label: 'Placement VIP' },
          { icon: ScanLine, label: 'Accueil QR' },
        ]}
        primaryHref={editorUrl}
        primaryLabel={protocolLocked ? 'Retour au desk protocole' : 'Lancer l’éditeur maintenant'}
        secondaryHref="/tarifs"
        secondaryLabel="Voir les forfaits"
      />

      {/* ─── Modales d'administration Vitrine (chargées à la demande) ─── */}
      {editorModalOpen && (
        <ShowcasePlanEditorModal
          isOpen={editorModalOpen}
          initialPlan={editingPlan}
          fallbackBlueprint={activeBlueprint}
          onClose={() => setEditorModalOpen(false)}
          onSaved={handlePlanSaved}
        />
      )}

    </PublicPageShell>
  );
}
