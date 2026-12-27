'use client';

import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import {
  Box,
  Check,
  ChevronDown,
  Compass,
  Footprints,
  LayoutGrid,
  LayoutList,
  Maximize2,
  SlidersHorizontal,
  type LucideIcon,
} from '@/components/icons';
import { cn } from '@/lib/cn';
import { sceneBarLayout, type SceneBarLayout } from '@/lib/sceneCommandLayout';

/** Une commande de la scène : un point de vue, une façon de visiter ou un réglage d'affichage. */
export interface SceneCommand {
  id: string;
  label: string;
  /** Ce que fait la commande, en quelques mots (affiché dans le menu). */
  hint?: string;
  icon: LucideIcon;
  /** Point de vue en cours, panneau ouvert ou réglage allumé. */
  active?: boolean;
  /** Réglage allumé / éteint : interrupteur, et le menu reste ouvert pour en changer plusieurs. */
  isSwitch?: boolean;
  onSelect: () => void;
}

type MenuId = 'views' | 'visits' | 'options';

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-stage-foreground/80';
const IDLE = 'text-stage-foreground/90 hover:bg-stage-foreground/10 hover:text-stage-foreground';
const ACTIVE = 'bg-primary-solid text-primary-foreground';
const MENU_WIDTH = 288;

/** Aspect d'une barre posée sur la scène : le même en thème clair et sombre, car la scène ne change pas. */
export const SCENE_BAR_SURFACE = 'border border-stage-foreground/20 bg-stage/90 text-stage-foreground shadow-lg';

/** Bouton de la barre : icône au-dessus du nom quand la place manque, à côté sinon. Le nom reste toujours visible. */
export function sceneCellClass(stacked: boolean, active = false): string {
  return cn(
    'inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-xl text-xs font-semibold transition-colors touch-manipulation',
    stacked ? 'h-[48px] min-w-[52px] flex-col gap-0.5 px-1' : 'min-h-[44px] gap-1.5 px-3',
    FOCUS,
    active ? ACTIVE : IDLE,
  );
}

function CommandRow({ command, onDone }: { command: SceneCommand; onDone: () => void }) {
  const Icon = command.icon;
  return (
    <button
      type="button"
      role={command.isSwitch ? 'switch' : undefined}
      aria-checked={command.isSwitch ? Boolean(command.active) : undefined}
      aria-pressed={command.isSwitch ? undefined : Boolean(command.active)}
      data-scene-row=""
      onClick={() => {
        command.onSelect();
        if (!command.isSwitch) onDone();
      }}
      className={cn('flex min-h-[48px] w-full items-center gap-3 rounded-xl px-2.5 py-1.5 text-left transition-colors touch-manipulation', FOCUS, IDLE)}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold leading-5">{command.label}</span>
        {command.hint ? <span className="block text-xs leading-4 text-stage-foreground/75">{command.hint}</span> : null}
      </span>
      {command.isSwitch ? (
        <span
          aria-hidden
          className={cn(
            'inline-flex h-6 w-10 shrink-0 items-center rounded-full border p-0.5 transition-colors',
            command.active ? 'justify-end border-transparent bg-primary-solid' : 'justify-start border-stage-foreground/50',
          )}
        >
          <span className="h-4 w-4 rounded-full bg-stage-foreground" />
        </span>
      ) : command.active ? (
        <Check className="h-4 w-4 shrink-0" aria-hidden />
      ) : null}
    </button>
  );
}

/**
 * Commandes de la vue 3D, rangées par intention : d'où regarder (Vues), comment visiter (Visiter),
 * où aller (Espaces) et quoi afficher (Options). Tout tient sans défilement, du téléphone au grand écran.
 */
export default function SceneCommandBar({
  placement,
  views: allViews = [],
  visits = [],
  options = [],
  spaces,
  viewToggle,
  fullscreen,
  onMenuOpen,
}: {
  /** « top » dans l'éditeur (le bas porte les actions de la sélection), « bottom » pour les visiteurs. */
  placement: 'top' | 'bottom';
  views?: SceneCommand[];
  visits?: SceneCommand[];
  options?: SceneCommand[];
  spaces?: { count: number; open: boolean; onToggle: () => void } | null;
  viewToggle?: { is2d: boolean; onChange: (is2d: boolean) => void } | null;
  /** Ouvre la scène en plein écran. */
  fullscreen?: () => void;
  /** Un menu s'ouvre : l'hôte referme ses panneaux. */
  onMenuOpen?: () => void;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuId = useId();
  const [menu, setMenu] = useState<{ id: MenuId; left: number; maxHeight: number } | null>(null);
  // L'éditeur a déjà son bouton « Recentrer la vue » dans la barre voisine.
  const [hasAside, setHasAside] = useState(false);
  const views = hasAside ? allViews.filter((view) => view.id !== 'recenter') : allViews;
  const soloOption = options.length === 1 ? options[0] : null;
  const cells =
    (viewToggle ? 1 : 0) + (views.length ? 1 : 0) + (visits.length ? 1 : 0) + (spaces ? 1 : 0) + (options.length ? 1 : 0) + (fullscreen ? 1 : 0);
  const hasViews = allViews.length > 0;
  const [layout, setLayout] = useState<SceneBarLayout>({ mode: 'stacked', full: true, maxWidth: null });

  useLayoutEffect(() => {
    const host = wrapperRef.current?.parentElement;
    if (!host) return undefined;
    // Barre de l'éditeur posée en haut à droite de la scène : on s'arrête avant elle.
    const aside = placement === 'top' ? host.parentElement?.querySelector<HTMLElement>(':scope > [data-scene-aside]') : null;
    const measure = () => {
      const next = sceneBarLayout({ width: host.clientWidth, asideWidth: aside?.offsetWidth ?? 0, cells, hasViews });
      setHasAside(Boolean(aside?.offsetWidth));
      setLayout((prev) => (prev.mode === next.mode && prev.full === next.full && prev.maxWidth === next.maxWidth ? prev : next));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    if (aside) observer.observe(aside);
    return () => observer.disconnect();
  }, [placement, cells, hasViews]);

  const closeMenu = (refocus: boolean) => {
    setMenu(null);
    if (refocus) triggerRef.current?.focus();
  };

  const menuOpen = menu !== null;
  useEffect(() => {
    if (!menuOpen) return undefined;
    // Phase de capture : la vue 3D arrête la propagation de ses propres gestes.
    const onPointerDown = (event: PointerEvent) => {
      if (!barRef.current?.contains(event.target as Node)) setMenu(null);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    barRef.current?.querySelector<HTMLElement>('[data-scene-row]')?.focus({ preventScroll: true });
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [menuOpen, menu?.id]);

  const toggleMenu = (id: MenuId, trigger: HTMLButtonElement) => {
    if (menu?.id === id) {
      setMenu(null);
      return;
    }
    const host = wrapperRef.current?.parentElement;
    const barWidth = barRef.current?.offsetWidth ?? MENU_WIDTH;
    triggerRef.current = trigger;
    onMenuOpen?.();
    setMenu({
      id,
      left: Math.max(0, Math.min(trigger.offsetLeft, barWidth - MENU_WIDTH)),
      maxHeight: Math.max(150, (host?.clientHeight ?? 400) - (barRef.current?.offsetHeight ?? 56) - 32),
    });
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape' && menu) {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
      return;
    }
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    // Les flèches ne doivent pas aussi tourner la caméra ou déplacer un objet.
    event.stopPropagation();
    const rows = Array.from(barRef.current?.querySelectorAll<HTMLElement>('[data-scene-row]') ?? []);
    const index = rows.indexOf(document.activeElement as HTMLElement);
    if (index < 0) return;
    event.preventDefault();
    const target =
      event.key === 'Home' ? 0
        : event.key === 'End' ? rows.length - 1
          : event.key === 'ArrowDown' || event.key === 'ArrowRight' ? (index + 1) % rows.length
            : (index - 1 + rows.length) % rows.length;
    rows[target]?.focus();
  };

  const stacked = layout.mode === 'stacked';
  const wide = layout.mode === 'wide';
  const cell = (active = false) => cn(sceneCellClass(stacked, active), stacked && layout.full && 'min-w-0 flex-auto');
  const iconClass = 'h-4 w-4 shrink-0';
  const separator = stacked ? null : <span aria-hidden className="mx-0.5 h-6 w-px shrink-0 bg-stage-foreground/20" />;

  const menuTrigger = (id: MenuId, label: string, Icon: LucideIcon, lit: boolean) => (
    <button
      type="button"
      aria-expanded={menu?.id === id}
      aria-controls={menu?.id === id ? menuId : undefined}
      data-tour={`scene-${id}`}
      onClick={(event) => toggleMenu(id, event.currentTarget)}
      className={cn(cell(menu?.id === id), 'relative')}
    >
      <span className="relative inline-flex">
        <Icon className={iconClass} aria-hidden />
        {lit && menu?.id !== id ? <span aria-hidden className="absolute -right-1.5 -top-1 h-2 w-2 rounded-full bg-brand-accent" /> : null}
      </span>
      <span>{label}</span>
      {stacked ? null : <ChevronDown className={cn('h-3.5 w-3.5 opacity-70 transition-transform', menu?.id === id && 'rotate-180')} aria-hidden />}
    </button>
  );

  const menuContent = menu?.id === 'views' ? views : menu?.id === 'visits' ? visits : menu?.id === 'options' ? options : [];
  const menuTitle = menu?.id === 'views' ? 'Choisir un point de vue' : menu?.id === 'visits' ? 'Visiter la salle' : 'Options d’affichage';

  return (
    <div
      ref={wrapperRef}
      className={cn(
        'pointer-events-none absolute left-2.5 right-2.5 flex',
        menu ? 'z-40' : 'z-20',
        placement === 'bottom' ? 'bottom-[calc(0.625rem+var(--scene-safe-bottom,0px))] justify-center' : 'top-2.5 justify-start',
      )}
      onKeyDown={onKeyDown}
    >
      <div
        ref={barRef}
        data-scene-bar=""
        className={cn('pointer-events-auto relative rounded-2xl p-1', SCENE_BAR_SURFACE, layout.full && 'w-full')}
        style={layout.maxWidth ? { maxWidth: layout.maxWidth } : undefined}
      >
        <div role="toolbar" aria-label="Commandes de la vue 3D" className="flex items-center gap-0.5">
          {viewToggle ? (
            stacked ? (
              <button type="button" onClick={() => viewToggle.onChange(!viewToggle.is2d)} title={viewToggle.is2d ? 'Passer en vue 3D' : 'Passer au plan 2D'} className={cell()}>
                {viewToggle.is2d ? <Box className={iconClass} aria-hidden /> : <LayoutGrid className={iconClass} aria-hidden />}
                <span>{viewToggle.is2d ? 'Vue 3D' : 'Plan 2D'}</span>
              </button>
            ) : (
              <div role="group" aria-label="Mode d’affichage du plan" className="flex items-center gap-0.5">
                <button type="button" aria-pressed={!viewToggle.is2d} title="Vue 3D" onClick={() => viewToggle.onChange(false)} className={cell(!viewToggle.is2d)}>
                  <Box className={iconClass} aria-hidden /> 3D
                </button>
                <button type="button" aria-pressed={viewToggle.is2d} title="Plan 2D" onClick={() => viewToggle.onChange(true)} className={cell(viewToggle.is2d)}>
                  <LayoutGrid className={iconClass} aria-hidden /> 2D
                </button>
              </div>
            )
          ) : null}
          {viewToggle && cells > 1 ? separator : null}
          {views.length > 0
            ? wide
              ? (
                <>
                  {views.map((view) => {
                    const Icon = view.icon;
                    return (
                      <button key={view.id} type="button" aria-pressed={Boolean(view.active)} title={view.hint} onClick={view.onSelect} className={cell(view.active)}>
                        <Icon className={iconClass} aria-hidden />
                        {view.label}
                      </button>
                    );
                  })}
                  {separator}
                </>
              )
              : menuTrigger('views', 'Vues', Compass, false)
            : null}
          {visits.length > 0 ? menuTrigger('visits', 'Visiter', Footprints, false) : null}
          {spaces ? (
            <button
              type="button"
              aria-expanded={spaces.open}
              title="Explorer les espaces de la salle"
              onClick={() => {
                setMenu(null);
                spaces.onToggle();
              }}
              className={cell(spaces.open)}
            >
              <LayoutList className={iconClass} aria-hidden />
              <span>Espaces</span>
              {stacked ? null : (
                <span className={cn('rounded-full px-1.5 text-xs font-bold leading-4', spaces.open ? 'bg-primary-foreground/20' : 'bg-stage-foreground/15')}>{spaces.count}</span>
              )}
            </button>
          ) : null}
          {soloOption ? (
            <button
              type="button"
              aria-pressed={Boolean(soloOption.active)}
              title={soloOption.hint}
              onClick={soloOption.onSelect}
              className={cell(soloOption.active)}
            >
              <soloOption.icon className={iconClass} aria-hidden />
              <span>{soloOption.label}</span>
            </button>
          ) : options.length > 0 ? (
            menuTrigger('options', 'Options', SlidersHorizontal, options.some((option) => option.id === 'music' && option.active))
          ) : null}
          {fullscreen ? (
            <>
              {separator}
              <button type="button" onClick={fullscreen} title="Afficher en plein écran" className={cell()}>
                <Maximize2 className={iconClass} aria-hidden />
                <span>Agrandir</span>
              </button>
            </>
          ) : null}
        </div>

        {menu ? (
          <div
            id={menuId}
            role="group"
            aria-label={menuTitle}
            style={{ maxHeight: menu.maxHeight, ...(layout.full ? null : { left: menu.left, width: MENU_WIDTH }) }}
            className={cn(
              'absolute overflow-y-auto overscroll-contain rounded-2xl border border-stage-foreground/20 bg-stage p-1.5 text-stage-foreground shadow-xl',
              layout.full && 'inset-x-0',
              placement === 'bottom' ? 'bottom-full mb-2' : 'top-full mt-2',
            )}
          >
            <p className="px-2.5 pb-1 pt-1.5 text-xs font-semibold text-stage-foreground/75">{menuTitle}</p>
            {menuContent.map((command) => (
              <CommandRow key={command.id} command={command} onDone={() => closeMenu(true)} />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
