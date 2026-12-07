'use client';

import React, { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  LayoutGrid,
  MoreHorizontal,
  Pencil,
  Plus,
  Ruler,
  Search,
  Trash2,
  Users,
  X,
} from '@/components/icons';
import { Alert, Button, ConfirmDialog, EmptyState, OverflowMenu, PageHeader } from '@/components/ui';
import ShowcasePlanThumb from '@/components/showcase/ShowcasePlanThumb';
import type { ShowcasePlanData } from '@/components/showcase/ShowcasePlanEditorModal';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import {
  CAPACITY_BUCKETS,
  SHOWCASE_CATEGORIES,
  copyName,
  countByCategory,
  filterShowcasePlans,
  moveShowcasePlan,
  showcaseCategoryLabel,
  showcasePlanFacts,
  sortShowcasePlans,
  type CapacityBucket,
  type PublicationFilter,
} from '@/lib/showcasePlanCatalog';

const ShowcasePlanEditorModal = dynamic(() => import('@/components/showcase/ShowcasePlanEditorModal'), { ssr: false });

type AdminPlan = ShowcasePlanData & { updatedAt?: string; updatedBy?: string };

const selectClass =
  'min-h-11 rounded-xl border border-border bg-surface px-3 text-sm font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary';

const PUBLICATION_FILTERS: { id: PublicationFilter; label: string }[] = [
  { id: 'all', label: 'Tous' },
  { id: 'published', label: 'Publiés' },
  { id: 'hidden', label: 'Masqués' },
];

function formatDate(value?: string): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}

function errorText(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

/**
 * Tableau de bord Super Admin (et Commercial habilité) : les modèles de salles
 * proposés sur /plans-3d. Créer, éditer en 2D / 3D, dupliquer, publier ou masquer,
 * réordonner et supprimer.
 */
export default function AdminRoomModelsPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const canManage =
    user?.role === 'SUPER_ADMIN' ||
    Boolean(user?.role === 'COMMERCIAL' && user.commercialPermissions?.canManageShowcasePlans);

  const [plans, setPlans] = useState<AdminPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [capacity, setCapacity] = useState<CapacityBucket>('all');
  const [publication, setPublication] = useState<PublicationFilter>('all');

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<AdminPlan | null>(null);
  const [toDelete, setToDelete] = useState<AdminPlan | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (authLoading || !user) return;
    if (!canManage) router.replace('/dashboard');
  }, [authLoading, user, canManage, router]);

  useEffect(() => {
    if (!canManage) return;
    let alive = true;
    api
      .get('/admin/showcase-plans')
      .then((data: { plans?: AdminPlan[] }) => {
        if (alive) setPlans(sortShowcasePlans(Array.isArray(data?.plans) ? data.plans : []));
      })
      .catch((err: unknown) => {
        if (alive) setError(errorText(err, 'Impossible de charger les modèles de salles.'));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [canManage]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(''), 4000);
    return () => window.clearTimeout(t);
  }, [notice]);

  const counts = useMemo(() => countByCategory(plans), [plans]);
  const published = plans.filter((p) => p.isPublished !== false).length;
  const filtered = useMemo(
    () => filterShowcasePlans(plans, { query, category, capacity, publication }),
    [plans, query, category, capacity, publication],
  );
  const filtersOn = query.trim() !== '' || category !== 'all' || capacity !== 'all' || publication !== 'all';

  const openEditor = (plan: AdminPlan | null) => {
    setEditingPlan(plan);
    setEditorOpen(true);
  };

  const onSaved = (saved: ShowcasePlanData) => {
    setPlans((current) => {
      const exists = current.some((p) => p.id === saved.id);
      return sortShowcasePlans(exists ? current.map((p) => (p.id === saved.id ? { ...p, ...saved } : p)) : [...current, saved]);
    });
    setNotice(`Modèle « ${saved.name} » enregistré.`);
  };

  const togglePublish = async (plan: AdminPlan) => {
    if (!plan.id) return;
    const next = plan.isPublished === false;
    setBusyId(plan.id);
    setError('');
    try {
      await api.put(`/admin/showcase-plans/${plan.id}`, { isPublished: next });
      setPlans((current) => current.map((p) => (p.id === plan.id ? { ...p, isPublished: next } : p)));
      setNotice(next ? `« ${plan.name} » est visible sur la vitrine.` : `« ${plan.name} » est masqué au public.`);
    } catch (err) {
      setError(errorText(err, 'Impossible de changer la visibilité.'));
    } finally {
      setBusyId(null);
    }
  };

  const duplicate = async (plan: AdminPlan) => {
    if (!plan.id) return;
    setBusyId(plan.id);
    setError('');
    try {
      const name = copyName(plan.name, plans.map((p) => p.name));
      const res = (await api.post('/admin/showcase-plans', {
        name,
        label: name,
        category: plan.category,
        description: plan.description,
        outlineShape: plan.outlineShape,
        blueprint: plan.blueprint,
        // Une copie reste masquée tant qu'elle n'a pas été retouchée.
        isPublished: false,
      })) as { plan: AdminPlan };
      setPlans((current) => sortShowcasePlans([...current, res.plan]));
      setNotice(`Copie « ${name} » créée, masquée au public.`);
    } catch (err) {
      setError(errorText(err, 'Impossible de dupliquer le modèle.'));
    } finally {
      setBusyId(null);
    }
  };

  const move = async (plan: AdminPlan, direction: -1 | 1) => {
    if (!plan.id) return;
    const previous = plans;
    const next = moveShowcasePlan(plans, plan.id, direction);
    setPlans(next);
    setBusyId(plan.id);
    setError('');
    try {
      await api.put('/admin/showcase-plans/selection', {
        items: next.map((p) => ({ id: p.id, order: p.order, isPublished: p.isPublished !== false })),
      });
    } catch (err) {
      setPlans(previous);
      setError(errorText(err, 'Impossible d’enregistrer le nouvel ordre.'));
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!toDelete?.id) return;
    setDeleting(true);
    setError('');
    try {
      await api.delete(`/admin/showcase-plans/${toDelete.id}`);
      setPlans((current) => current.filter((p) => p.id !== toDelete.id));
      setNotice(`Modèle « ${toDelete.name} » supprimé.`);
      setToDelete(null);
    } catch (err) {
      setError(errorText(err, 'Impossible de supprimer le modèle.'));
    } finally {
      setDeleting(false);
    }
  };

  const resetFilters = () => {
    setQuery('');
    setCategory('all');
    setCapacity('all');
    setPublication('all');
  };

  if (!canManage) return null;

  return (
    <div className="space-y-5 w-full">
      <PageHeader
        note="Les modèles proposés aux visiteurs sur la page Modèles 2D / 3D. L’ordre ici est celui de la vitrine."
        action={
          <>
            <Button href="/plans-3d" variant="secondary" size="sm" leftIcon={<ExternalLink className="w-3.5 h-3.5" />}>
              Voir la vitrine
            </Button>
            <Button size="sm" onClick={() => openEditor(null)} leftIcon={<Plus className="w-3.5 h-3.5" />}>
              Nouveau modèle
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-3 gap-3">
        {[
          { label: 'Modèles', value: plans.length },
          { label: 'Publiés', value: published },
          { label: 'Masqués', value: plans.length - published },
        ].map((s) => (
          <div key={s.label} className="rounded-[var(--radius-card)] border border-border bg-surface px-4 py-3">
            <p className="text-xs text-muted">{s.label}</p>
            <p className="text-xl font-bold text-foreground tabular-nums">{loading ? '–' : s.value}</p>
          </div>
        ))}
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}
      {notice ? <Alert variant="success">{notice}</Alert> : null}

      <div className="rounded-[var(--radius-card)] border border-border bg-surface p-3 sm:p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <label className="relative flex-1 min-w-0">
            <span className="sr-only">Rechercher un modèle</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher par nom, description ou catégorie"
              className="w-full min-h-11 rounded-xl border border-border bg-surface-muted/60 pl-9 pr-3 text-sm text-foreground placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <select aria-label="Taille" value={capacity} onChange={(e) => setCapacity(e.target.value as CapacityBucket)} className={selectClass}>
              {CAPACITY_BUCKETS.map((b) => (
                <option key={b.id} value={b.id}>{b.label}</option>
              ))}
            </select>
            <div className="inline-flex rounded-xl border border-border bg-surface-muted/60 p-1" role="group" aria-label="Visibilité">
              {PUBLICATION_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={publication === f.id}
                  onClick={() => setPublication(f.id)}
                  className={cn(
                    'px-3 min-h-9 rounded-lg text-xs font-semibold transition',
                    publication === f.id ? 'bg-surface text-foreground shadow-2xs' : 'text-muted hover:text-foreground',
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]" role="group" aria-label="Catégories">
          {[{ id: 'all', label: 'Toutes' }, ...SHOWCASE_CATEGORIES].map((cat) => {
            const on = category === cat.id;
            const n = counts[cat.id] ?? 0;
            if (cat.id !== 'all' && n === 0) return null;
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={on}
                onClick={() => setCategory(cat.id)}
                className={cn(
                  'shrink-0 inline-flex items-center gap-1.5 px-3 min-h-9 rounded-full text-xs font-semibold border transition',
                  on ? 'bg-primary text-primary-foreground border-primary' : 'bg-surface border-border text-muted hover:text-foreground hover:bg-surface-muted',
                )}
              >
                {cat.label}
                <span className="tabular-nums opacity-80">{n}</span>
              </button>
            );
          })}
          {filtersOn ? (
            <button type="button" onClick={resetFilters} className="shrink-0 inline-flex items-center gap-1 px-3 min-h-9 text-xs font-semibold text-primary hover:underline">
              <X className="w-3 h-3" aria-hidden /> Effacer
            </button>
          ) : null}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-80 rounded-[var(--radius-card)] bg-surface-muted animate-pulse motion-reduce:animate-none" />
          ))}
        </div>
      ) : plans.length === 0 ? (
        <EmptyState
          icon={<LayoutGrid className="w-6 h-6" />}
          title="Aucun modèle de salle"
          description="Créez un premier modèle : il apparaîtra sur la page Modèles 2D / 3D."
          action={<Button size="sm" onClick={() => openEditor(null)} leftIcon={<Plus className="w-3.5 h-3.5" />}>Nouveau modèle</Button>}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Search className="w-6 h-6" />}
          title="Aucun modèle ne correspond"
          description="Changez la recherche ou les filtres."
          action={<Button size="sm" variant="secondary" onClick={resetFilters}>Effacer les filtres</Button>}
        />
      ) : (
        <>
          {filtersOn ? (
            <p className="text-xs text-muted">Effacez les filtres pour changer l’ordre de la vitrine.</p>
          ) : null}
          <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {filtered.map((plan) => {
              const facts = showcasePlanFacts(plan);
              const isPub = plan.isPublished !== false;
              const position = plans.findIndex((p) => p.id === plan.id);
              const busy = busyId === plan.id;
              return (
                <li
                  key={plan.id}
                  className={cn(
                    'rounded-[var(--radius-card)] border bg-surface overflow-hidden flex flex-col',
                    isPub ? 'border-border' : 'border-dashed border-border',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => openEditor(plan)}
                    className="relative block text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                    aria-label={`Éditer le modèle ${plan.name}`}
                  >
                    <ShowcasePlanThumb blueprint={plan.blueprint} frameRatio={16 / 10} className={cn('w-full', !isPub && 'opacity-70')} />
                    <span className="absolute top-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-bold text-white tabular-nums">
                      #{position + 1}
                    </span>
                    <span
                      className={cn(
                        'absolute top-2 right-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold',
                        isPub ? 'bg-emerald-600 text-white' : 'bg-surface text-muted border border-border',
                      )}
                    >
                      {isPub ? <Eye className="w-3 h-3" aria-hidden /> : <EyeOff className="w-3 h-3" aria-hidden />}
                      {isPub ? 'Publié' : 'Masqué'}
                    </span>
                  </button>

                  <div className="p-3.5 flex-1 flex flex-col gap-2">
                    <p className="text-[11px] font-semibold text-muted">{showcaseCategoryLabel(plan.category, true)}</p>
                    <h3 className="text-sm font-bold text-foreground leading-snug line-clamp-1">{plan.name}</h3>
                    {plan.description ? <p className="text-xs text-muted line-clamp-2">{plan.description}</p> : null}
                    <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted tabular-nums">
                      <span className="inline-flex items-center gap-1"><Users className="w-3 h-3" aria-hidden /> {facts.seats} places</span>
                      <span className="inline-flex items-center gap-1"><Ruler className="w-3 h-3" aria-hidden /> {facts.widthM} × {facts.heightM} m</span>
                      <span>{facts.shapeLabel}</span>
                    </p>
                    {plan.updatedAt ? (
                      <p className="text-[11px] text-muted mt-auto">
                        Modifié le {formatDate(plan.updatedAt)}{plan.updatedBy ? ` · ${plan.updatedBy}` : ''}
                      </p>
                    ) : null}
                  </div>

                  <div className="px-3 pb-3 flex items-center gap-1.5 flex-wrap">
                    <Button size="sm" onClick={() => openEditor(plan)} leftIcon={<Pencil className="w-3.5 h-3.5" />} className="flex-1 min-w-0">
                      Éditer
                    </Button>
                    <button
                      type="button"
                      onClick={() => void togglePublish(plan)}
                      disabled={busy}
                      title={isPub ? 'Masquer du public' : 'Publier sur la vitrine'}
                      aria-label={isPub ? `Masquer ${plan.name}` : `Publier ${plan.name}`}
                      className="min-h-11 min-w-11 rounded-xl border border-border inline-flex items-center justify-center text-muted hover:text-foreground hover:bg-surface-muted disabled:opacity-50"
                    >
                      {isPub ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => void move(plan, -1)}
                      disabled={busy || filtersOn || position <= 0}
                      title="Monter dans la vitrine"
                      aria-label={`Monter ${plan.name}`}
                      className="min-h-11 min-w-11 rounded-xl border border-border inline-flex items-center justify-center text-muted hover:text-foreground hover:bg-surface-muted disabled:opacity-40"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void move(plan, 1)}
                      disabled={busy || filtersOn || position >= plans.length - 1}
                      title="Descendre dans la vitrine"
                      aria-label={`Descendre ${plan.name}`}
                      className="min-h-11 min-w-11 rounded-xl border border-border inline-flex items-center justify-center text-muted hover:text-foreground hover:bg-surface-muted disabled:opacity-40"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                    <OverflowMenu
                      align="right"
                      triggerLabel={`Autres actions pour ${plan.name}`}
                      triggerClassName="min-h-11 min-w-11 rounded-xl border border-border inline-flex items-center justify-center text-muted hover:text-foreground hover:bg-surface-muted"
                      trigger={<MoreHorizontal className="w-4 h-4" aria-hidden />}
                      items={[
                        { id: 'duplicate', label: 'Dupliquer', icon: Copy, onSelect: () => void duplicate(plan), disabled: busy },
                        { id: 'delete', label: 'Supprimer', icon: Trash2, onSelect: () => setToDelete(plan), danger: true, disabled: busy, separatorBefore: true },
                      ]}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {/* Éditeur plein écran rendu hors du tableau de bord, au-dessus du menu latéral. */}
      {editorOpen
        ? createPortal(
            <ShowcasePlanEditorModal
              isOpen={editorOpen}
              initialPlan={editingPlan}
              onClose={() => setEditorOpen(false)}
              onSaved={onSaved}
            />,
            document.body,
          )
        : null}

      <ConfirmDialog
        open={Boolean(toDelete)}
        onClose={() => setToDelete(null)}
        onConfirm={confirmDelete}
        title="Supprimer ce modèle ?"
        description={toDelete ? `« ${toDelete.name} » disparaîtra de la vitrine et de cette liste. Pour le garder sans l’afficher, masquez-le plutôt.` : ''}
        confirmLabel="Supprimer"
        tone="danger"
        loading={deleting}
      />
    </div>
  );
}
