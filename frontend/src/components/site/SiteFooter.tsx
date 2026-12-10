'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import type * as MatterTypes from 'matter-js';
import { usePlatformSite } from '@/context/PlatformSiteContext';
import { WhatsAppIcon } from '@/components/icons';
import { AUDIENCES, PRODUCT_LINKS, audienceUrl, productUrl } from '@/content/site/site';
import SiteIcon from './SiteIcon';
import SiteBrand from './SiteBrand';
import { renderStickers } from './stickers';
import { whatsappUrl } from './contact';

const STICKERS_HTML = renderStickers();

/**
 * Pied de page vert profond. Les autocollants tombent quand on arrive en bas de page, s'empilent sur
 * le sol, se laissent bousculer par la souris et sautent au clic (moteur chargé à la demande).
 * Si l'utilisateur limite les animations, ils restent posés dans leur position de repos.
 */
export default function SiteFooter() {
  const { site } = usePlatformSite();
  const stageRef = useRef<HTMLElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const groundRef = useRef<HTMLDivElement>(null);
  useFallingStickers(stageRef, layerRef, groundRef);

  const whatsapp = whatsappUrl(site.supportPhone);
  const year = new Date().getFullYear();

  return (
    <footer className="footer" ref={stageRef}>
      <div className="footer__panel">
        <div className="footer__top">
          <SiteBrand light />
          <div className="footer__contact">
            <h2 className="footer__heading">Une question ?</h2>
            <div className="footer__bar">
              <a className="footer__bar-phone" href={site.supportPhoneHref}>{site.supportPhone}</a>
              <a className="btn btn--whatsapp btn--sm" href={whatsapp} target="_blank" rel="noopener noreferrer">
                <WhatsAppIcon tone="current" className="brand-icon brand-icon--whatsapp" /> Écrire sur WhatsApp
              </a>
            </div>
            <p className="footer__hours">{site.supportHours}</p>
          </div>
        </div>
        <nav className="footer__cols" aria-label="Pied de page">
          <div>
            <h3>Fonctionnalités</h3>
            {PRODUCT_LINKS.map((p) => <Link key={p.slug} href={productUrl(p.slug)}>{p.name}</Link>)}
          </div>
          <div>
            <h3>Pour qui</h3>
            {AUDIENCES.map((a) => <Link key={a.slug} href={audienceUrl(a.slug)}>{a.name}</Link>)}
          </div>
          <div>
            <h3>Forfaits</h3>
            <Link href="/tarifs#particulier">Particulier</Link>
            <Link href="/tarifs#organisation">Organisation</Link>
            <Link href="/tarifs#pro">Salle ou prestataire</Link>
            <Link href="/tarifs#pass">Pass Grand événement</Link>
            <Link href="/entreprise">Agences et cinémas</Link>
          </div>
          <div>
            <h3>Ressources</h3>
            <Link href="/faq">Questions fréquentes</Link>
            <Link href="/guide/invite">Aide invité</Link>
            <Link href="/marketplace/evenements">Agenda des événements</Link>
            <Link href="/simulateur">Simulateur de budget</Link>
            <Link href="/plans-3d">Plans 3D</Link>
            <Link href="/modeles">Modèles d&apos;invitation</Link>
            <Link href="/marketplace">Marketplace</Link>
            <Link href="/activite">Réalisations</Link>
          </div>
          <div>
            <h3>Entreprise</h3>
            <Link href="/a-propos">À propos</Link>
            <Link href="/contact">Contact</Link>
            <Link href="/entreprise">Parler à l&apos;équipe</Link>
            <Link href="/login">Se connecter</Link>
            <Link href="/register">Créer un compte</Link>
          </div>
        </nav>
        <div className="footer__bottom">
          <div className="footer__reach">
            <a href={`mailto:${site.supportEmail}`}>{site.supportEmail}</a>
            <a className="footer__icon" href={whatsapp} target="_blank" rel="noopener noreferrer" aria-label="WhatsApp">
              <WhatsAppIcon tone="current" className="brand-icon brand-icon--whatsapp" />
            </a>
            <a className="footer__icon" href={site.supportPhoneHref} aria-label={`Appeler le ${site.supportPhone}`}>
              <SiteIcon name="phone" />
            </a>
          </div>
          <p className="footer__address"><SiteIcon name="map-pin" /> {site.addressShort}</p>
        </div>
        <div className="footer__legal">
          <p>© {year} EventMaster. Tous droits réservés.</p>
          <p className="footer__legal-links">
            <Link href="/terms">Conditions d&apos;utilisation</Link>
            <Link href="/privacy">Confidentialité</Link>
            <Link href="/refund">Remboursement</Link>
          </p>
        </div>
      </div>
      <div className="footer__ground" ref={groundRef} />
      <div
        className="footer__stickers"
        aria-hidden="true"
        ref={layerRef}
        // Dessins SVG fixes (stickers.ts), sans donnée saisie par un utilisateur.
        dangerouslySetInnerHTML={{ __html: STICKERS_HTML }}
      />
      <a className="footer__up" href="#main-content" aria-label="Revenir en haut de la page">
        <SiteIcon name="arrow-up" />
      </a>
    </footer>
  );
}

type MatterApi = typeof MatterTypes;

function useFallingStickers(
  stageRef: React.RefObject<HTMLElement | null>,
  layerRef: React.RefObject<HTMLDivElement | null>,
  groundRef: React.RefObject<HTMLDivElement | null>,
) {
  useEffect(() => {
    const stage = stageRef.current;
    const layer = layerRef.current;
    const ground = groundRef.current;
    if (!stage || !layer || !ground) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let stop: (() => void) | null = null;
    let cancelled = false;
    let started = false;
    layer.dataset.state = 'waiting';
    const start = () => {
      if (started) return;
      started = true;
      observer.disconnect();
      earlyObserver.disconnect();
      import('matter-js')
        .then((mod) => {
          if (cancelled) return;
          const Matter = ((mod as unknown as { default?: MatterApi }).default ?? mod) as MatterApi;
          stop = dropStickers(Matter, stage, layer, ground);
        })
        .catch(() => {
          delete layer.dataset.state;
        });
    };
    const onEntries = (entries: IntersectionObserverEntry[]) => {
      if (entries.some((entry) => entry.isIntersecting)) start();
    };
    // Une section marquée data-stickers-trigger (accueil : « En quoi EventMaster est différent ? »)
    // lance la chute dès qu'elle apparaît ; sinon le sol du pied de page s'en charge.
    const earlyObserver = new IntersectionObserver(onEntries, { rootMargin: '0px 0px -25% 0px' });
    document.querySelectorAll('[data-stickers-trigger]').forEach((el) => earlyObserver.observe(el));
    const observer = new IntersectionObserver(onEntries, { rootMargin: '0px 0px -12% 0px' });
    observer.observe(ground);
    return () => {
      cancelled = true;
      observer.disconnect();
      earlyObserver.disconnect();
      stop?.();
    };
  }, [stageRef, layerRef, groundRef]);
}

/** Lance la chute ; renvoie la fonction qui arrête le moteur et retire les écouteurs. */
function dropStickers(Matter: MatterApi, stage: HTMLElement, layer: HTMLElement, ground: HTMLElement): () => void {
  const { Engine, Bodies, Body, Composite, Query, Sleeping } = Matter;
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  const engine = Engine.create({ enableSleeping: true });
  engine.gravity.y = 1;

  let width = stage.clientWidth;
  let height = stage.clientHeight;
  const wall = 400;
  const floor = Bodies.rectangle(width / 2, height + wall / 2, 8000, wall, { isStatic: true, friction: 0.8 });
  const left = Bodies.rectangle(-wall / 2, 0, wall, height * 6, { isStatic: true });
  const right = Bodies.rectangle(width + wall / 2, 0, wall, height * 6, { isStatic: true });
  Composite.add(engine.world, [floor, left, right]);

  type Item = { el: HTMLElement; body: MatterTypes.Body; w: number; h: number; upright: boolean };
  const MAX_TILT = 1.2;
  // Un autocollant avec du texte qui bascule trop est renvoyé vers l'horizontale : il reste lisible.
  const keepReadable = (item: Item) => {
    if (!item.upright) return;
    const { body } = item;
    const tilt = Math.atan2(Math.sin(body.angle), Math.cos(body.angle));
    if (Math.abs(tilt) <= MAX_TILT) return;
    Sleeping.set(body, false);
    Body.setAngle(body, body.angle - tilt + Math.sign(tilt) * MAX_TILT);
    Body.setAngularVelocity(body, -Math.sign(tilt) * 0.012);
  };
  const live: Item[] = [];
  const elements = [...layer.querySelectorAll<HTMLElement>('.sticker')];
  const groundTop = ground.offsetTop;
  const timers: number[] = [];

  const place = (item: Item) => {
    const { x, y } = item.body.position;
    item.el.style.transform = `translate3d(${x - item.w / 2}px, ${y - item.h / 2}px, 0) rotate(${item.body.angle}rad)`;
  };

  let frame = 0;
  let previous = 0;
  let pending = 0;
  let quiet = 0;
  const step = 1000 / 60;
  const tick = (time: number) => {
    pending += previous ? Math.min(time - previous, 50) : step;
    previous = time;
    let steps = 0;
    while (pending >= step && steps < 3) {
      Engine.update(engine, step);
      live.forEach(keepReadable);
      pending -= step;
      steps += 1;
    }
    live.forEach(place);
    const resting = live.length === elements.length && live.every((item) => item.body.isSleeping || item.body.speed < 0.08);
    quiet = resting ? quiet + 1 : 0;
    if (quiet > 45) {
      frame = 0;
      previous = 0;
      return;
    }
    frame = requestAnimationFrame(tick);
  };
  const wake = () => {
    quiet = 0;
    if (!frame) frame = requestAnimationFrame(tick);
  };

  layer.dataset.state = 'live';
  elements.forEach((el, index) => {
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const style = getComputedStyle(el);
    const startX = clamp((parseFloat(style.getPropertyValue('--x')) / 100) * width, w / 2, width - w / 2);
    const angle = (parseFloat(style.getPropertyValue('--angle')) * Math.PI) / 180;
    const options = { angle, restitution: 0.2, friction: 0.7, frictionStatic: 1, frictionAir: 0.016, density: 0.0016 };
    // Les ronds sont des polygones à 10 côtés : ils roulent un peu puis s'arrêtent au lieu de filer au bord.
    const body =
      el.dataset.shape === 'circle'
        ? Bodies.polygon(startX, 0, 10, (Math.min(w, h) / 2) * 0.95, options)
        : Bodies.rectangle(startX, 0, w * 0.94, h * 0.84, { ...options, chamfer: { radius: Math.min(w, h) * 0.22 } });
    // Rotation plus lente qu'un objet plein, encore plus pour les autocollants avec du texte.
    const upright = el.hasAttribute('data-text');
    Body.setInertia(body, body.inertia * (upright ? 8 : 4));
    const item: Item = { el, body, w, h, upright };
    el.style.transform = 'translate3d(-9999px, 0, 0)';
    timers.push(
      window.setTimeout(() => {
        Body.setPosition(body, { x: startX, y: groundTop - 160 - h / 2 - (index % 3) * 60 });
        Body.setVelocity(body, { x: (Math.random() - 0.5) * 2, y: 2 });
        Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.02);
        Composite.add(engine.world, body);
        live.push(item);
        place(item);
        wake();
      }, index * 120),
    );
  });

  const bodies = () => live.map((item) => item.body);
  let pointer: { x: number; y: number } | null = null;
  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType === 'touch' || !live.length) return;
    const box = stage.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    if (pointer) {
      const dx = x - pointer.x;
      const dy = y - pointer.y;
      const hits = Query.point(bodies(), { x, y });
      hits.forEach((body) => {
        Sleeping.set(body, false);
        Body.setVelocity(body, {
          x: clamp(body.velocity.x + dx * 0.25, -16, 16),
          y: clamp(body.velocity.y + dy * 0.25 - 0.8, -16, 16),
        });
        Body.setAngularVelocity(body, clamp(body.angularVelocity + dx * 0.0015, -0.12, 0.12));
      });
      if (hits.length) wake();
    }
    pointer = { x, y };
  };
  const onPointerLeave = () => {
    pointer = null;
  };
  const onClick = (event: MouseEvent) => {
    const el = (event.target as Element).closest<HTMLElement>('.sticker');
    const item = live.find((candidate) => candidate.el === el);
    if (!item) return;
    Sleeping.set(item.body, false);
    Body.setVelocity(item.body, { x: (Math.random() - 0.5) * 6, y: -11 - Math.random() * 4 });
    Body.setAngularVelocity(item.body, (Math.random() - 0.5) * 0.12);
    wake();
  };

  let resizeTimer = 0;
  const onResize = () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      width = stage.clientWidth;
      height = stage.clientHeight;
      Body.setPosition(floor, { x: width / 2, y: height + wall / 2 });
      Body.setPosition(right, { x: width + wall / 2, y: 0 });
      live.forEach((item) => {
        const w = item.el.offsetWidth;
        if (Math.abs(w - item.w) > 1) {
          const factor = w / item.w;
          Body.scale(item.body, factor, factor);
          item.w = w;
          item.h = item.el.offsetHeight;
        }
        Body.setPosition(item.body, {
          x: clamp(item.body.position.x, item.w / 2, width - item.w / 2),
          y: Math.min(item.body.position.y, height - item.h / 2),
        });
        Sleeping.set(item.body, false);
      });
      wake();
    }, 150);
  };

  stage.addEventListener('pointermove', onPointerMove);
  stage.addEventListener('pointerleave', onPointerLeave);
  layer.addEventListener('click', onClick);
  window.addEventListener('resize', onResize);

  return () => {
    timers.forEach((t) => window.clearTimeout(t));
    window.clearTimeout(resizeTimer);
    if (frame) cancelAnimationFrame(frame);
    stage.removeEventListener('pointermove', onPointerMove);
    stage.removeEventListener('pointerleave', onPointerLeave);
    layer.removeEventListener('click', onClick);
    window.removeEventListener('resize', onResize);
    Engine.clear(engine);
  };
}
