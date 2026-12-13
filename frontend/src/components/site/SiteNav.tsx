'use client';

import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { AUDIENCES, PRODUCT_LINKS, audienceUrl, productUrl } from '@/content/site/site';
import SiteIcon from './SiteIcon';
import { DuotoneDefs, DuotoneImg } from './Duotone';
import SiteBrand from './SiteBrand';

type MenuKey = 'products' | 'audiences' | 'company';

const DESKTOP_QUERY = '(min-width: 981px)';

function subscribeScroll(onChange: () => void) {
  window.addEventListener('scroll', onChange, { passive: true });
  return () => window.removeEventListener('scroll', onChange);
}

function subscribeDesktop(onChange: () => void) {
  const query = window.matchMedia(DESKTOP_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** Relit le compte juste après le montage : pendant l'hydratation, l'en-tête reste celui du serveur (déconnecté). */
function subscribeAfterMount(onChange: () => void) {
  const timer = window.setTimeout(onChange, 0);
  return () => window.clearTimeout(timer);
}

const COMPANY_LINKS = [
  { href: '/a-propos', icon: 'heart-handshake', name: 'À propos', short: 'Pourquoi EventMaster existe' },
  { href: '/contact', icon: 'phone', name: 'Contact', short: 'WhatsApp, téléphone et e-mail' },
  { href: '/faq', icon: 'message-square', name: 'Questions fréquentes', short: 'Invitations, paiements, forfaits' },
];

/**
 * En-tête du site public : capsule blanche flottante, trois menus (fonctionnalités, publics, entreprise),
 * menu plein écran sur téléphone. Le compte connecté remplace « Se connecter » par « Mon espace ».
 */
export default function SiteNav() {
  const pathname = usePathname() ?? '/';
  const { user: storedUser } = useAuth();
  const hydrated = useSyncExternalStore(subscribeAfterMount, () => true, () => false);
  const user = hydrated ? storedUser : null;
  const scrolled = useSyncExternalStore(subscribeScroll, () => window.scrollY > 12, () => false);
  const desktop = useSyncExternalStore(subscribeDesktop, () => window.matchMedia(DESKTOP_QUERY).matches, () => true);

  // Menus mémorisés avec la page où ils ont été ouverts : ils se referment seuls à la navigation.
  const [menuState, setMenuState] = useState<{ path: string; key: MenuKey | null; desktop: boolean }>({
    path: '',
    key: null,
    desktop: true,
  });
  const openMenu = menuState.path === pathname && menuState.desktop === desktop ? menuState.key : null;
  const setMenu = (key: MenuKey | null) => setMenuState({ path: pathname, key, desktop });

  const [mobilePath, setMobilePath] = useState<string | null>(null);
  const mobileOpen = mobilePath === pathname;

  const closeTimer = useRef(0);
  const hoverOpenedAt = useRef(0);

  useEffect(() => {
    if (!openMenu) return;
    const onClick = (event: MouseEvent) => {
      if (!(event.target as HTMLElement).closest('.nav__item')) setMenuState((s) => ({ ...s, key: null }));
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setMenuState((s) => ({ ...s, key: null }));
      document.querySelector<HTMLButtonElement>(`.site-header [data-menu="${openMenu}"]`)?.focus();
    };
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [openMenu]);

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  const itemProps = (key: MenuKey) => ({
    className: `nav__item${openMenu === key ? ' is-open' : ''}`,
    onPointerEnter: (event: React.PointerEvent) => {
      if (!desktop || event.pointerType !== 'mouse') return;
      window.clearTimeout(closeTimer.current);
      if (openMenu !== key) hoverOpenedAt.current = performance.now();
      setMenu(key);
    },
    onPointerLeave: (event: React.PointerEvent) => {
      if (!desktop || event.pointerType !== 'mouse') return;
      closeTimer.current = window.setTimeout(() => setMenuState((s) => ({ ...s, key: null })), 140);
    },
  });

  const triggerProps = (key: MenuKey, current: boolean) => ({
    'data-menu': key,
    type: 'button' as const,
    className: `nav__trigger${current ? ' is-current' : ''}`,
    'aria-expanded': openMenu === key,
    onClick: () => {
      // Le survol vient d'ouvrir ce menu : le clic qui suit le garde ouvert au lieu de le refermer.
      const justHovered = performance.now() - hoverOpenedAt.current < 500;
      setMenu(openMenu === key && !justHovered ? null : key);
    },
  });

  const current = (href: string) => (pathname === href ? ('page' as const) : undefined);
  const closeMobile = (event: React.MouseEvent) => {
    if ((event.target as HTMLElement).closest('a')) setMobilePath(null);
  };

  const accountHref = user ? '/dashboard' : '/login';
  const accountLabel = user ? 'Mon espace' : 'Se connecter';
  const createHref = user ? '/dashboard/events?create=1' : '/register';

  return (
    <header
      className={`site-header${scrolled ? ' is-scrolled' : ''}${openMenu && desktop ? ' has-menu' : ''}`}
    >
      <DuotoneDefs />
      <nav className="nav" aria-label="Navigation principale">
        <SiteBrand />
        <ul className={`nav__links${mobileOpen ? ' is-open' : ''}`} onClick={closeMobile}>
          <li {...itemProps('products')}>
            <button {...triggerProps('products', pathname.startsWith('/fonctionnalites/'))}>
              Fonctionnalités <SiteIcon name="chevron-down" />
            </button>
            <div className="menu menu--products">
              <div className="menu__list">
                {PRODUCT_LINKS.map((p) => (
                  <Link key={p.slug} className="menu-link" href={productUrl(p.slug)} aria-current={current(productUrl(p.slug))}>
                    <span className="menu-link__icon"><SiteIcon name={p.icon} /></span>
                    <span><strong>{p.name}</strong><small>{p.short}</small></span>
                  </Link>
                ))}
              </div>
              <div className="menu__side">
                <p className="menu__title">Ressources</p>
                <Link href="/marketplace/evenements">Agenda des événements</Link>
                <Link href="/simulateur">Simulateur de budget</Link>
                <Link href="/plans-3d">Plans et modèles 3D</Link>
                <Link href="/modeles">Modèles d&apos;invitation</Link>
                <Link href="/marketplace">Parcourir le marketplace</Link>
              </div>
            </div>
          </li>
          <li {...itemProps('audiences')}>
            <button {...triggerProps('audiences', pathname.startsWith('/pour-qui/'))}>
              Pour qui <SiteIcon name="chevron-down" />
            </button>
            <div className="menu menu--audiences">
              <div className="menu__grid">
                {AUDIENCES.map((a) => (
                  <Link key={a.slug} className="menu-aud" href={audienceUrl(a.slug)} aria-current={current(audienceUrl(a.slug))}>
                    <DuotoneImg className="menu-aud__img aud__img" tile={a.tile} src={a.image} />
                    <span><strong>{a.name}</strong><small>{a.short}</small></span>
                  </Link>
                ))}
              </div>
              <div className="menu__side">
                <p className="menu__title">Forfaits</p>
                <Link href="/tarifs#particulier">Particuliers</Link>
                <Link href="/tarifs#organisation">Organisations</Link>
                <Link href="/tarifs#pro">Salles et prestataires</Link>
                <p className="menu__title">Invités</p>
                <Link href="/guide/invite">Aide invité</Link>
              </div>
            </div>
          </li>
          <li {...itemProps('company')}>
            <button {...triggerProps('company', ['/a-propos', '/contact', '/faq'].includes(pathname))}>
              Entreprise <SiteIcon name="chevron-down" />
            </button>
            <div className="menu menu--small">
              <div className="menu__list">
                {COMPANY_LINKS.map((l) => (
                  <Link key={l.href} className="menu-link" href={l.href} aria-current={current(l.href)}>
                    <span className="menu-link__icon"><SiteIcon name={l.icon} /></span>
                    <span><strong>{l.name}</strong><small>{l.short}</small></span>
                  </Link>
                ))}
              </div>
            </div>
          </li>
          <li className="nav__extra">
            <Link className="nav__plain" href="/marketplace/salles" aria-current={pathname.startsWith('/marketplace/salles') ? 'page' : undefined}>
              Salles
            </Link>
          </li>
          <li className="nav__extra">
            <Link className="nav__plain" href="/marketplace/evenements" aria-current={pathname.startsWith('/marketplace/evenements') ? 'page' : undefined}>
              Événements
            </Link>
          </li>
          <li><Link className="nav__plain" href="/tarifs"aria-current={current('/tarifs')}>Tarifs</Link></li>
          <li>
            <Link className="nav__plain nav__accent" href="/entreprise" aria-current={current('/entreprise')}>
              Parler à l&apos;équipe
            </Link>
          </li>
          <li className="nav__mobile-only"><Link className="nav__plain" href={accountHref}>{accountLabel}</Link></li>
          <li className="nav__mobile-only"><Link className="btn btn--orange" href={createHref}>Créer un événement</Link></li>
        </ul>
        <div className="nav__actions">
          <Link className="nav__login" href={accountHref}>{accountLabel}</Link>
          <Link className="btn btn--orange btn--sm" href={createHref}>Créer un événement</Link>
          <button
            className="nav__toggle"
            type="button"
            aria-label={mobileOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
            aria-expanded={mobileOpen}
            onClick={() => {
              setMobilePath(mobileOpen ? null : pathname);
              if (mobileOpen) setMenu(null);
            }}
          >
            <SiteIcon name={mobileOpen ? 'x' : 'menu'} />
          </button>
        </div>
      </nav>
    </header>
  );
}
