'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Jauge des cartes : remplit l'arc puis fait défiler le pourcentage. */
function animateGauge(gauge: HTMLElement): void {
  const value = Number(gauge.dataset.gauge ?? 0);
  const valuePath = gauge.querySelector<SVGPathElement>('.gauge__value');
  const restPath = gauge.querySelector<SVGPathElement>('.gauge__rest');
  const counter = gauge.querySelector<HTMLElement>('[data-count]');
  const gap = 3;
  valuePath?.style.setProperty('stroke-dasharray', `${value - gap} 100`);
  restPath?.style.setProperty('stroke-dasharray', `0 ${value + gap} ${100 - value - gap * 2} 100`);
  if (!counter) return;
  const target = Number(counter.dataset.count ?? 0);
  if (reduceMotion()) {
    counter.textContent = String(target);
    return;
  }
  const start = performance.now();
  const duration = 1400;
  const tick = (now: number) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    counter.textContent = String(Math.round(target * eased));
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/**
 * Fait apparaître les blocs `.reveal` et les jauges `[data-gauge]` du site public quand ils entrent
 * à l'écran, y compris ceux affichés plus tard (contenu chargé après coup).
 */
export default function SiteReveal() {
  const pathname = usePathname();

  useEffect(() => {
    const seen = new WeakSet<Element>();
    const instant = reduceMotion() || !('IntersectionObserver' in window);

    const observer = instant
      ? null
      : new IntersectionObserver(
          (entries) => {
            entries.forEach((entry) => {
              if (!entry.isIntersecting) return;
              const el = entry.target as HTMLElement;
              if (el.matches('[data-gauge]')) {
                animateGauge(el);
              } else {
                const siblings = el.parentElement
                  ? Array.from(el.parentElement.querySelectorAll<HTMLElement>(':scope > .reveal'))
                  : [];
                el.style.transitionDelay = `${Math.max(0, siblings.indexOf(el)) * 70}ms`;
                el.classList.add('is-visible');
              }
              observer?.unobserve(el);
            });
          },
          { threshold: 0.18, rootMargin: '0px 0px -40px 0px' },
        );

    const scan = () => {
      document.querySelectorAll<HTMLElement>('.em-site .reveal, .em-site [data-gauge]').forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        if (observer) observer.observe(el);
        else if (el.matches('[data-gauge]')) animateGauge(el);
        else el.classList.add('is-visible');
      });
    };

    scan();
    const mutations = new MutationObserver(scan);
    mutations.observe(document.body, { childList: true, subtree: true });
    return () => {
      mutations.disconnect();
      observer?.disconnect();
    };
  }, [pathname]);

  return null;
}
