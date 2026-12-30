'use client';

import React, { useEffect, useCallback, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/cn';
import { X } from '@/components/icons';
import { useSoberUi } from './SoberUi';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  className?: string;
  containerClassName?: string;
  /** Classes du conteneur scrollable du contenu */
  contentClassName?: string;
  dismissible?: boolean;
  /** Masquer le header (titre/fermer) pour un contenu custom */
  hideHeader?: boolean;
  /**
   * `right` : panneau latéral pleine hauteur qui glisse depuis la droite (édition rapide d'un
   * élément d'une liste, la liste reste visible). `center` (défaut) : fenêtre centrée.
   */
  placement?: 'center' | 'right';
}

const sizeMap = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
  full: 'max-w-[100vw] sm:max-w-[min(98vw,90rem)]',
};

let openModalCount = 0;
const stackListeners = new Set<() => void>();

function emitModalStackChange() {
  stackListeners.forEach((listener) => listener());
}

/** Base des couches superposées (fenêtres, plein écran) : au-dessus du header, de la barre latérale et des menus. */
export const OVERLAY_Z_BASE = 11000;

/**
 * Inscrit une couche plein écran dans la même pile que les fenêtres : ouverte depuis une fenêtre,
 * elle passe au-dessus ; une fenêtre ouverte depuis le plein écran passe au-dessus d'elle.
 * Retourne le z-index à appliquer à la couche.
 */
export function useOverlayLayer(active: boolean): number {
  const [depth, setDepth] = useState(1);
  useEffect(() => {
    if (!active) return;
    openModalCount += 1;
    // La profondeur dépend de la pile globale au moment de l'ouverture (même logique que Modal).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDepth(openModalCount);
    emitModalStackChange();
    return () => {
      openModalCount = Math.max(0, openModalCount - 1);
      emitModalStackChange();
    };
  }, [active]);
  return OVERLAY_Z_BASE + depth;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function focusableIn(panel: HTMLElement): HTMLElement[] {
  return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((el) => {
    if (el.getAttribute('aria-hidden') === 'true') return false;
    const style = window.getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none') return false;
    return el.getClientRects().length > 0;
  });
}

/** Classes partagées pour overlays ad-hoc (même look que Modal). */
export const modalBackdropClass =
  'absolute inset-0 bg-black/40 animate-fade-in motion-reduce:animate-none';

export const modalPanelClass =
  'relative w-full bg-surface border border-border shadow-2xl rounded-t-[26px] sm:rounded-[26px] max-h-[92vh] flex flex-col animate-slide-up sm:animate-fade-in motion-reduce:animate-none';

export default function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  className,
  containerClassName,
  contentClassName,
  dismissible = true,
  hideHeader = false,
  placement = 'center',
}: ModalProps) {
  const titleId = useId();
  const descId = useId();
  const [mounted, setMounted] = useState(false);
  const [stackDepth, setStackDepth] = useState(1);
  const [stackTop, setStackTop] = useState(0);
  const openedAtRef = useRef(0);

  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [viewportMaxHeight, setViewportMaxHeight] = useState<number | null>(null);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const requestClose = useCallback(() => {
    // Le tap/clic qui ouvre la fenêtre retombe parfois sur le fond (iOS / Focus / carte).
    if (Date.now() - openedAtRef.current < 450) return;
    onCloseRef.current();
  }, []);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const viewport = window.visualViewport;
    const sync = () => {
      const height = viewport?.height ?? window.innerHeight;
      setViewportMaxHeight(Math.round(height * 0.96));
    };
    sync();
    viewport?.addEventListener('resize', sync);
    viewport?.addEventListener('scroll', sync);
    window.addEventListener('resize', sync);
    return () => {
      viewport?.removeEventListener('resize', sync);
      viewport?.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
    };
  }, [open]);

  useEffect(() => {
    const sync = () => setStackTop(openModalCount);
    stackListeners.add(sync);
    sync();
    return () => {
      stackListeners.delete(sync);
    };
  }, []);

  useEffect(() => {
    if (!open || !mounted) return;
    openModalCount += 1;
    const myDepth = openModalCount;
    setStackDepth(myDepth);
    emitModalStackChange();
    openedAtRef.current = Date.now();
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const onKeyDown = (e: KeyboardEvent) => {
      if (openModalCount !== myDepth) return;
      if (dismissible && e.key === 'Escape') {
        requestClose();
        return;
      }
      if (e.key !== 'Tab' || !panelRef.current) return;
      const nodes = focusableIn(panelRef.current);
      if (nodes.length === 0) {
        e.preventDefault();
        panelRef.current.focus();
        return;
      }
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const active = document.activeElement;
      const inside = panelRef.current.contains(active);
      if (e.shiftKey && (!inside || active === first)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (!inside || active === last)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const alreadyInside = panel.contains(document.activeElement);
      if (alreadyInside) return;
      const preferred = panel.querySelector<HTMLElement>('[data-modal-initial-focus]');
      const firstField = focusableIn(panel).find((el) => {
        if (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
        return el.tagName === 'INPUT' && (el as HTMLInputElement).type !== 'hidden';
      });
      const closeBtn = panel.querySelector<HTMLElement>('[data-modal-close]');
      (preferred || firstField || closeBtn || panel).focus();
    }, 0);
    return () => {
      openModalCount = Math.max(0, openModalCount - 1);
      emitModalStackChange();
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocusRef.current?.focus?.();
    };
  }, [open, mounted, dismissible, requestClose]);

  // Présentation sobre (Marketplace, Organisation) : en-tête sans trait, pied sans bande grise.
  const sober = useSoberUi();

  if (!open || !mounted) return null;

  const showHeader = !hideHeader && (title || description || dismissible);
  const isTop = stackDepth === stackTop;

  return createPortal(
    <div
      className={cn('fixed inset-0', containerClassName)}
      style={{ zIndex: OVERLAY_Z_BASE + stackDepth }}
      inert={!isTop ? true : undefined}
      aria-hidden={!isTop || undefined}
    >
      {dismissible ? (
        <button
          type="button"
          aria-label="Fermer"
          className={cn(modalBackdropClass, 'z-0', stackDepth > 1 && 'bg-black/15')}
          onClick={requestClose}
        />
      ) : (
        <div className={cn(modalBackdropClass, 'z-0', stackDepth > 1 && 'bg-black/15')} aria-hidden />
      )}
      <div
        className={cn(
          'absolute inset-0 z-10 flex pointer-events-none',
          placement === 'right' ? 'items-stretch justify-end' : 'items-end sm:items-center justify-center p-0 sm:p-4',
        )}
      >
        <div
          ref={panelRef}
          data-ui={sober ? 'sober' : undefined}
          role="dialog"
          aria-modal="true"
          tabIndex={-1}
          aria-labelledby={title ? titleId : undefined}
          aria-describedby={description ? descId : undefined}
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className={cn(
            modalPanelClass,
            'pointer-events-auto outline-none',
            placement === 'right'
              ? 'h-full max-h-none max-w-[28rem] rounded-none sm:rounded-none border-y-0 border-r-0 animate-slide-in-right sm:animate-slide-in-right'
              : sizeMap[size],
            className,
          )}
          style={viewportMaxHeight && placement !== 'right' ? { maxHeight: viewportMaxHeight } : undefined}
        >
          {showHeader && (
            <div className={cn('flex justify-between gap-4 shrink-0', description ? 'items-start' : 'items-center', sober ? 'px-5 pt-5 pb-1 sm:px-6 sm:pt-6' : 'p-5 sm:p-6 border-b border-border')}>
              <div className="min-w-0">
                {title && (
                  <h2 id={titleId} className="text-lg font-bold text-foreground tracking-tight break-words">
                    {title}
                  </h2>
                )}
                {description && (
                  <p id={descId} className="text-sm text-muted mt-1 break-words line-clamp-3 sm:line-clamp-none">
                    {description}
                  </p>
                )}
              </div>
              {dismissible && (
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-[var(--radius-button)] text-muted hover:text-foreground hover:bg-surface-muted transition shrink-0"
                  aria-label="Fermer la fenêtre"
                  data-modal-close
                >
                  <X className="w-5 h-5" aria-hidden />
                </button>
              )}
            </div>
          )}
          <div className={cn('overflow-y-auto overscroll-contain flex-1 p-5 sm:p-6 touch-pan-y', contentClassName)}>
            {children}
          </div>
          {footer && (
            <div className={cn('rounded-b-[inherit] border-t border-border p-4 sm:p-5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-5 shrink-0 flex flex-wrap gap-2 justify-end', !sober && 'bg-surface-muted/40')}>
              {footer}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
