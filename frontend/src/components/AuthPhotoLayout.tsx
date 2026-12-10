'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowLeft, Sun, Moon } from '@/components/icons';
import { useTheme } from '@/context/ThemeContext';
import SiteBrandMark from '@/components/SiteBrandMark';
import LandingLoopVideo from '@/components/landing/LandingLoopVideo';
import { cn } from '@/lib/cn';
import { useMessagingChannels } from '@/hooks/useMessagingChannels';
import { BRAND_LOGO_MINT } from '@/lib/brandLogo';
import { STICKERS } from '@/components/site/stickers';

/** Menthe du logo : premier ruban de la photo. */
const MINT = BRAND_LOGO_MINT;

/** Couleurs du site vitrine. */
const SITE = {
  yellow: '#ffe680',
  pink: '#f3c0fa',
  blue: '#b3d6f6',
  green: '#2c5a45',
  ink: '#012b24',
} as const;

/** Fond pastel de l’en-tête de carte, une teinte par page. */
export type AuthTone = 'yellow' | 'pink' | 'blue';

interface AuthPhotoLayoutProps {
  /** Titre sur la photo ; son dernier mot passe en italique jaune. */
  title: string;
  description: string;
  /** Titre et ligne d’action de l’en-tête de carte. */
  cardTitle: string;
  /** Teinte pastel de l’en-tête de carte (jaune par défaut). */
  tone?: AuthTone;
  cardSubtitle?: React.ReactNode;
  cardWidthClassName?: string;
  photo?: string;
  /** Boucle muette à la place de la photo ; son image fixe (`poster`) s’affiche d’abord. */
  video?: { src: string; poster: string };
  backHref?: string;
  backLabel?: string;
  /** Pastille d’action posée sur la photo (grand écran). */
  photoAction?: React.ReactNode;
  children: React.ReactNode;
}

/** Rubans menthe et rose qui balaient la photo, tracés au chargement. */
function Ribbons() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 1440 900"
      preserveAspectRatio="xMidYMid slice"
      className="em-ribbons pointer-events-none absolute inset-0 h-full w-full hidden lg:block"
      fill="none"
    >
      <path
        d="M -120 560 C 120 760, 420 930, 700 820 C 960 720, 1080 470, 960 360 C 860 270, 700 360, 760 500 C 800 590, 920 600, 1010 540"
        stroke={MINT}
        strokeWidth="88"
        strokeLinecap="round"
        opacity="0.9"
        pathLength={1}
      />
      <path
        d="M 1180 -80 C 1420 120, 1480 420, 1300 620 C 1220 710, 1120 720, 1060 680"
        stroke={SITE.pink}
        strokeWidth="56"
        strokeLinecap="round"
        opacity="0.85"
        pathLength={1}
      />
    </svg>
  );
}

/** Version mobile : un seul ruban qui traverse le bandeau photo. */
function RibbonsMobile() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 400 400"
      preserveAspectRatio="xMaxYMid slice"
      className="em-ribbons pointer-events-none absolute inset-0 h-full w-full lg:hidden"
      fill="none"
    >
      <path
        d="M 470 40 C 330 60, 250 150, 300 230 C 340 290, 420 270, 410 210"
        stroke={MINT}
        strokeWidth="34"
        strokeLinecap="round"
        opacity="0.85"
        pathLength={1}
      />
    </svg>
  );
}

/** Grain sableux : bruit SVG (feTurbulence) en motif répété. */
const GRAIN =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='g'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1.4 -0.45'/></filter><rect width='100%' height='100%' filter='url(%23g)'/></svg>\")";

/** Petite boucle verte, même tracé que les rubans de la photo (bouts arrondis, boucle en « e »). */
function CardRibbon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 120 100"
      className="pointer-events-none absolute bottom-0 right-5 h-14 w-auto sm:right-8 sm:h-16"
      fill="none"
    >
      <path
        d="M 8 112 C 18 70, 52 34, 86 42 C 112 48, 112 82, 88 84 C 70 85, 66 66, 80 60"
        stroke={SITE.green}
        strokeWidth="12"
        strokeLinecap="round"
        opacity="0.9"
      />
    </svg>
  );
}

/** Autocollants du pied de page du site, posés autour de la carte sur grand écran. */
const CARD_STICKERS = ['mbote', 'ticket', 'stamp'].map((id) => ({
  id,
  svg: STICKERS.find((sticker) => sticker.id === id)?.svg ?? '',
}));

/** Sépare le dernier mot (avec une ponctuation détachée « ? », « ! ») du reste du titre. */
function splitTitle(title: string) {
  const m = title.trim().match(/^(.*?)\s*(\S+(?:\s[?!:;])?)$/);
  return m ? { lead: m[1], last: m[2] } : { lead: '', last: title };
}

export function AuthPhotoLayout({
  title,
  description,
  cardTitle,
  cardSubtitle,
  tone = 'yellow',
  cardWidthClassName = 'lg:max-w-[460px]',
  photo = '/images/landing/hero-reception-soiree.webp',
  video,
  backHref = '/',
  backLabel = 'Retour au site',
  photoAction,
  children,
}: AuthPhotoLayoutProps) {
  const { theme, toggleTheme } = useTheme();
  const messaging = useMessagingChannels();
  const { lead, last } = splitTitle(messaging.adapt(title));

  const roundBtn =
    // em-light-island : le mode sombre ne repeint pas ce fond blanc (sinon flèche invisible).
    'em-light-island inline-flex items-center justify-center gap-2 min-h-11 min-w-11 px-3 rounded-2xl bg-white text-[#10291c] text-sm font-semibold shadow-lg hover:bg-[#effbf6] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6ee6b6] focus-visible:ring-offset-2 focus-visible:ring-offset-black/40';

  const shades = (
    <>
      <span aria-hidden className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/45 to-black/20" />
      <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/30 lg:hidden" />
    </>
  );

  return (
    <div className="relative min-h-screen bg-background text-foreground lg:bg-[#0d1a12]">
      {/* Photo : bandeau en haut sur mobile, plein écran sur grand écran */}
      <div className="relative h-[46vh] min-h-[320px] overflow-hidden lg:fixed lg:inset-0 lg:h-auto">
        {video ? (
          <LandingLoopVideo
            src={video.src}
            poster={video.poster}
            alt=""
            sizes="100vw"
            priority
            overlay={shades}
            pauseClassName="top-4 right-4 sm:top-6 sm:right-6 lg:top-auto lg:right-auto lg:bottom-6 lg:left-14 xl:left-20"
          />
        ) : (
          <>
            <Image src={photo} alt="" fill priority sizes="100vw" className="object-cover" />
            {shades}
          </>
        )}
        <Ribbons />
        <RibbonsMobile />

        <div className="absolute top-4 left-4 right-4 sm:top-6 sm:left-6 sm:right-6 flex items-center gap-2 z-10 lg:right-auto">
          {backHref ? (
            <Link href={backHref} aria-label={backLabel} className={roundBtn}>
              <ArrowLeft className="w-5 h-5 shrink-0" aria-hidden />
            </Link>
          ) : null}
          <SiteBrandMark href="/" tone="onDark" className="ml-1" />
          <button
            type="button"
            onClick={toggleTheme}
            className={cn(roundBtn, 'ml-2 px-0')}
            aria-label={theme === 'light' ? 'Passer en thème sombre' : 'Passer en thème clair'}
          >
            {theme === 'light' ? <Moon className="w-5 h-5" aria-hidden /> : <Sun className="w-5 h-5" aria-hidden />}
          </button>
        </div>

        <div className="absolute inset-x-5 bottom-8 sm:inset-x-8 lg:left-14 lg:right-auto lg:top-1/2 lg:bottom-auto lg:-translate-y-1/2 lg:max-w-xl xl:left-20 z-10">
          <h1
            className={cn(
              'font-display font-normal text-white tracking-[-0.035em] [hyphens:none] text-balance',
              title.length > 30 ? 'text-[clamp(2.2rem,4.4vw,4.3rem)]' : 'text-[clamp(2.6rem,6.2vw,6rem)]',
              'leading-[1.04]',
            )}
          >
            {/* Un mot à trait d'union (« voulez-vous ») reste sur une seule ligne. */}
            {lead.split(' ').filter(Boolean).map((word, i) => (
              <React.Fragment key={i}>
                {word.includes('-') ? <span className="whitespace-nowrap">{word}</span> : word}{' '}
              </React.Fragment>
            ))}
            {/* Dernier mot en italique fin et jaune, comme les titres des bandeaux sombres du site. */}
            <em className="font-light italic" style={{ color: SITE.yellow, fontFamily: 'var(--font-serif), Georgia, serif' }}>
              {last}
            </em>
          </h1>
          <p className="mt-5 max-w-md text-white/90 text-[clamp(1.05rem,1.5vw,1.4rem)] leading-snug">
            {messaging.adapt(description)}
          </p>
        </div>

        {photoAction ? (
          <div className="hidden lg:flex absolute bottom-8 left-14 xl:left-20 z-10">{photoAction}</div>
        ) : null}
      </div>

      {/* Formulaire */}
      {/* Sur grand écran ce conteneur couvre la photo : il laisse passer les clics (retour, logo, pause). */}
      <div className="relative z-10 -mt-6 lg:mt-0 lg:min-h-screen lg:flex lg:items-center lg:justify-end lg:px-14 xl:px-20 lg:py-10 lg:pointer-events-none">
        <main
          id="main-content"
          className={cn(
            'em-auth-card relative w-full rounded-t-[20px] lg:rounded-[20px] bg-surface lg:pointer-events-auto lg:shadow-[0_0_0_8px_rgba(255,255,255,0.12),0_30px_80px_-20px_rgba(0,0,0,0.6)]',
            cardWidthClassName,
          )}
        >
          {CARD_STICKERS.map(({ id, svg }) => (
            <span
              key={id}
              aria-hidden
              className={`em-auth-sticker em-auth-sticker--${id}`}
              // Dessins SVG fixes (stickers.ts), sans donnée saisie par un utilisateur.
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          ))}
          <div
            className="em-auth-head relative overflow-hidden rounded-t-[20px] px-5 pt-6 pb-6 sm:px-9 sm:pt-7"
            style={{ background: SITE[tone] }}
          >
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 opacity-[0.14] mix-blend-overlay"
              style={{ backgroundImage: GRAIN, backgroundSize: '90px 90px' }}
            />
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 opacity-[0.06]"
              style={{ backgroundImage: GRAIN, backgroundSize: '90px 90px' }}
            />
            <CardRibbon />
            <div className="relative pr-16">
              <div className="min-w-0">
                <h2 className="font-display text-3xl sm:text-[2.1rem] font-normal leading-tight tracking-[-0.03em]" style={{ color: SITE.ink }}>
                  {messaging.adapt(cardTitle)}
                </h2>
                {cardSubtitle ? <div className="mt-1.5 text-sm text-[#2b3a36]">{cardSubtitle}</div> : null}
              </div>
            </div>
          </div>
          <div className="px-5 pt-6 pb-10 sm:px-9 sm:pb-8">
            {children}
          </div>
        </main>
      </div>

      <style>{`
        .em-ribbons path { stroke-dasharray: 1; stroke-dashoffset: 0; animation: em-ribbon-draw 1.6s cubic-bezier(.65,0,.35,1) both; }
        .em-ribbons path + path { animation-delay: .35s; }
        @keyframes em-ribbon-draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
        @media (prefers-reduced-motion: reduce) { .em-ribbons path { animation: none; } }
        .em-auth-sticker {
          display: none; position: absolute; line-height: 0; pointer-events: none; user-select: none;
          transform: rotate(var(--angle)); filter: drop-shadow(0 10px 14px rgba(0, 0, 0, 0.32));
          animation: em-sticker-in .55s cubic-bezier(.34, 1.56, .64, 1) var(--delay) both;
        }
        .em-auth-sticker svg { display: block; width: 100%; height: auto; }
        .em-auth-sticker--mbote { --angle: -10deg; --delay: .5s; z-index: 2; width: 140px; top: -34px; left: -118px; }
        .em-auth-sticker--ticket { --angle: 9deg; --delay: .65s; z-index: -1; width: 190px; bottom: -58px; right: -44px; }
        .em-auth-sticker--stamp { --angle: -12deg; --delay: .8s; z-index: -1; width: 124px; bottom: -44px; left: -84px; }
        @media (min-width: 1024px) { .em-auth-sticker { display: block; } }
        @keyframes em-sticker-in { from { opacity: 0; transform: rotate(var(--angle)) scale(.6); } to { opacity: 1; transform: rotate(var(--angle)) scale(1); } }
        @media (prefers-reduced-motion: reduce) { .em-auth-sticker { animation: none; } }
        .em-auth-head a { color: #012b24; text-decoration: underline; text-decoration-thickness: 1.5px; text-underline-offset: 3px; }
        /* Bouton principal : vert du site avec sa pastille foncée et sa flèche menthe. */
        .em-auth-card button[type="submit"] {
          position: relative; min-height: 50px; padding: 6px 56px; background: #2c5a45; color: #fff;
          font-weight: 600; font-size: 16px; border-radius: 6px;
        }
        .em-auth-card button[type="submit"]::after {
          content: ""; position: absolute; right: 6px; top: 50%; width: 38px; height: 38px; margin-top: -19px;
          border-radius: 5px; background: #012b24 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%236ee6b6' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12h14M13 6l6 6-6 6'/%3E%3C/svg%3E") center / 20px no-repeat;
          transition: transform .25s cubic-bezier(.2,.7,.2,1);
        }
        .em-auth-card button[type="submit"]:hover:not(:disabled) { background: #23493a; }
        .em-auth-card button[type="submit"]:hover:not(:disabled)::after { transform: translateX(3px); }
        .em-auth-card button[type="submit"]:focus-visible { outline: 2px solid #6ee6b6; outline-offset: 2px; }
        /* Astérisque des champs obligatoires dans le vert de la carte (le rouge reste pour les erreurs). */
        .em-auth-card label > .text-danger { color: #2c5a45; }
        .dark .em-auth-card label > .text-danger { color: #6ee6b6; }
        .em-auth-card [role="radio"][aria-checked="true"] { background: var(--primary-solid); color: var(--primary-foreground); }
        .em-auth-card input[type="checkbox"] { accent-color: var(--primary-solid); }
        .em-auth-card input:not([type="checkbox"]):not([type="radio"]), .em-auth-card select, .em-auth-card [aria-haspopup="listbox"] { min-height: 48px; font-size: 16px; background: var(--background); border: 1.5px solid var(--border); border-radius: var(--radius-button); }
        .em-auth-card label.block, .em-auth-card #identifier-mode-label { font-size: 14px; color: var(--foreground); }
        .em-auth-card input:not([type="checkbox"]):not([type="radio"]):focus-visible, .em-auth-card select:focus-visible, .em-auth-card [aria-haspopup="listbox"]:focus-visible { border-color: var(--primary); box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary) 18%, transparent); }
      `}</style>
    </div>
  );
}

export const AUTH_MINT = MINT;
