'use client';

import type React from 'react';
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { screenImageWindow } from '@/lib/roomScreenImage';
import { trailerScreenSource, type TrailerSource } from '@/lib/screenTrailer';

/**
 * Vidéo lue sur les écrans de la salle : bande-annonce d'une séance (billetterie) ou clip
 * de la musique qui joue dans la salle. La page pose le contexte, les écrans désignés
 * (`targetFixtureIds`) la passent à la place de leur image.
 */
export type ScreenTrailerState = {
  url: string;
  muted: boolean;
  playing: boolean;
  targetFixtureIds: readonly string[];
  /** Lecteur YouTube / Vimeo : reprendre à cette seconde (clip de la musique en cours). */
  startSec?: number;
  /** En boucle (bande-annonce) ; non pour la musique, qui avance au morceau suivant. */
  loop?: boolean;
  /** Fichier vidéo local (adresse blob:) : lu tel quel, sans contrôle du lien. */
  localFile?: boolean;
  /** Élément qui porte le son : la vidéo de l'écran se cale sur sa lecture. */
  master?: React.RefObject<HTMLMediaElement | null>;
  /** Change à chaque « Recommencer » : la vidéo repart du début. */
  restartKey?: number;
  /** Lumières de la salle baissées pendant la vidéo, comme au cinéma (oui par défaut). */
  dimHouseLights?: boolean;
  /** Part de lumière gardée quand elles sont baissées (0 = noir, 1 = rien ne change). */
  dimLevel?: number;
};

/** Part de l'exposition gardée quand on baisse les lumières de la salle. */
export const HOUSE_LIGHTS_DIMMED = 0.2;

/** Salle de cinéma pendant le film : presque noire, seuls l'écran et les balisages éclairent. */
export const CINEMA_DARK_LEVEL = 0.03;

export const ScreenTrailerContext = createContext<ScreenTrailerState | null>(null);

/** Posé autour de l'écran désigné uniquement. */
export const ActiveScreenTrailerContext = createContext<ScreenTrailerState | null>(null);

/** Source à lire sur cet écran, ou null s'il n'est pas l'écran de la bande-annonce. */
export function useActiveTrailerSource(powered: boolean): TrailerSource | null {
  const trailer = useContext(ActiveScreenTrailerContext);
  const url = trailer && trailer.playing && powered ? trailer.url : null;
  const muted = trailer?.muted ?? true;
  const startSec = trailer?.startSec;
  const loop = trailer?.loop;
  const localFile = trailer?.localFile ?? false;
  return useMemo<TrailerSource | null>(() => {
    if (url && localFile) return url.startsWith('blob:') ? { kind: 'file', url } : null;
    return trailerScreenSource(url, muted, { startSec, loop });
  }, [url, muted, startSec, loop, localFile]);
}

/**
 * Fichier vidéo de la bande-annonce en texture, recadré au format de la toile sans
 * déformation. Le son suit le bouton de la page.
 */
export function useTrailerVideoTexture(source: TrailerSource | null, screenAspect: number): THREE.VideoTexture | null {
  const trailer = useContext(ActiveScreenTrailerContext);
  const url = source?.kind === 'file' ? source.url : null;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const trailerRef = useRef(trailer);
  useEffect(() => {
    trailerRef.current = trailer;
  }, [trailer]);
  const texRef = useRef<THREE.VideoTexture | null>(null);
  const maxAniso = useThree((st) => st.gl.capabilities.getMaxAnisotropy());
  const [state, setState] = useState<{ url: string; tex: THREE.VideoTexture } | null>(null);

  useEffect(() => {
    if (!url || typeof document === 'undefined') return undefined;
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.loop = !trailerRef.current?.master;
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    videoRef.current = video;
    let tex: THREE.VideoTexture | null = null;
    const onReady = () => {
      if (tex) return;
      tex = new THREE.VideoTexture(video);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      // Netteté : pas de mipmaps flous, filtrage linéaire et anisotrope (écran vu de biais).
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = maxAniso;
      texRef.current = tex;
      setState({ url, tex });
    };
    video.addEventListener('loadeddata', onReady);
    video.src = url;
    void video.play().catch(() => {
      /* lecture bloquée : l'image de l'écran reste affichée */
    });
    return () => {
      video.removeEventListener('loadeddata', onReady);
      video.pause();
      tex?.dispose();
      video.removeAttribute('src');
      video.load();
      if (videoRef.current === video) videoRef.current = null;
      if (tex && texRef.current === tex) texRef.current = null;
    };
  }, [url, maxAniso]);

  // Son porté par un autre lecteur (musique) : l'écran reste muet et suit sa position.
  const master = trailer?.master;
  useEffect(() => {
    if (!master || !url) return undefined;
    const id = window.setInterval(() => {
      const video = videoRef.current;
      const src = master.current;
      if (!video || !src) return;
      if (src.paused) {
        if (!video.paused) video.pause();
        return;
      }
      if (Math.abs(video.currentTime - src.currentTime) > 0.25) video.currentTime = src.currentTime;
      if (video.paused) void video.play().catch(() => undefined);
    }, 250);
    return () => window.clearInterval(id);
  }, [master, url]);

  const muted = master ? true : (trailer?.muted ?? true);
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = muted;
    if (master) return;
    void video.play().catch(() => {
      // Son refusé sans geste de l'acheteur : on repart en muet pour garder l'image.
      video.muted = true;
      void video.play().catch(() => undefined);
    });
  }, [muted, master, state]);

  // « Recommencer » : la vidéo repart du début (sauf si un autre lecteur porte le son).
  const restartKey = trailer?.restartKey ?? 0;
  useEffect(() => {
    const video = videoRef.current;
    if (!video || master || restartKey === 0) return;
    video.currentTime = 0;
    void video.play().catch(() => undefined);
  }, [restartKey, master]);

  const tex = url && state?.url === url ? state.tex : null;
  useEffect(() => {
    // Recadrage « cover » au format de la toile, une fois les dimensions de la vidéo connues.
    const t = texRef.current;
    if (!t) return;
    const video = t.image as HTMLVideoElement;
    const win = screenImageWindow({ width: video.videoWidth || 16, height: video.videoHeight || 9 }, undefined, screenAspect);
    t.repeat.set(win.repeatX, win.repeatY);
    t.offset.set(win.offsetX, win.offsetY);
    t.needsUpdate = true;
  }, [state, screenAspect]);
  return tex;
}

/**
 * Lecteur YouTube / Vimeo posé à plat sur la toile (largeur × hauteur en mètres, centré).
 * Il ne capte pas les clics : on garde la main sur la caméra. Masqué vu de dos.
 */
export function TrailerEmbedSurface({ source, width, height }: { source: TrailerSource | null; width: number; height: number }) {
  const trailer = useContext(ActiveScreenTrailerContext);
  const restartKey = trailer?.restartKey ?? 0;
  const groupRef = useRef<THREE.Group>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const local = useMemo(() => new THREE.Vector3(), []);
  // Lecteur en 1920 px de large : YouTube choisit alors la HD, l'image reste nette de près.
  const pxW = 1920;
  const pxH = Math.max(90, Math.round((pxW * height) / Math.max(0.1, width)));
  const distanceFactor = (400 * width) / pxW;

  useFrame(({ camera }) => {
    const g = groupRef.current;
    const box = boxRef.current;
    if (!g || !box) return;
    local.copy(camera.position);
    g.worldToLocal(local);
    const visible = local.z > 0.05;
    const next = visible ? 'visible' : 'hidden';
    if (box.style.visibility !== next) box.style.visibility = next;
  });

  if (!source || source.kind !== 'embed') return null;
  return (
    <group ref={groupRef}>
      <Html transform distanceFactor={distanceFactor} zIndexRange={[10, 0]} pointerEvents="none">
        <div ref={boxRef} style={{ width: pxW, height: pxH, background: '#000', overflow: 'hidden' }}>
          <iframe
            key={`${source.url}#${restartKey}`}
            src={source.url}
            title="Bande-annonce sur l’écran de la salle"
            allow="autoplay; encrypted-media; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
            tabIndex={-1}
            style={{ width: '100%', height: '100%', border: 0, pointerEvents: 'none', display: 'block' }}
          />
        </div>
      </Html>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Lumière de l'image : la salle est éclairée par ce qui passe à l'écran */
/* ------------------------------------------------------------------ */

/** Couleur moyenne et luminosité (0–1) de l'image en cours, mises à jour à chaque image. */
export type ScreenLive = { color: THREE.Color; lum: number };

let rectAreaReady = false;
function ensureRectAreaLights() {
  if (rectAreaReady) return;
  RectAreaLightUniformsLib.init();
  rectAreaReady = true;
}

const SAMPLE = 8;

/**
 * Lit la couleur de l'image affichée : moyenne d'une vignette 8 × 8 de la vidéo pour un
 * fichier ; pour un lecteur YouTube / Vimeo (image inaccessible), une lueur douce qui
 * varie lentement entre tons froids et chauds, comme un film.
 */
export function useScreenLive(source: TrailerSource | null, video: THREE.VideoTexture | null): React.RefObject<ScreenLive> | null {
  const live = useRef<ScreenLive>({ color: new THREE.Color('#c7d2fe'), lum: 0.6 });
  const canvas = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = SAMPLE;
    c.height = SAMPLE;
    return c;
  }, []);
  const target = useMemo(() => new THREE.Color(), []);
  const acc = useRef({ t: 0, lum: 0.6, tainted: false });
  const active = Boolean(source);

  useFrame((state, delta) => {
    if (!active) return;
    const a = acc.current;
    a.t += delta;
    const el = video?.image as HTMLVideoElement | undefined;
    if (el && canvas && !a.tainted && el.readyState >= 2) {
      if (a.t > 0.12) {
        a.t = 0;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        try {
          if (ctx) {
            ctx.drawImage(el, 0, 0, SAMPLE, SAMPLE);
            const d = ctx.getImageData(0, 0, SAMPLE, SAMPLE).data;
            let r = 0;
            let g = 0;
            let b = 0;
            for (let i = 0; i < d.length; i += 4) {
              r += d[i];
              g += d[i + 1];
              b += d[i + 2];
            }
            const n = (d.length / 4) * 255;
            target.setRGB(r / n, g / n, b / n, THREE.SRGBColorSpace);
            a.lum = 0.2126 * (r / n) + 0.7152 * (g / n) + 0.0722 * (b / n);
          }
        } catch {
          // Vidéo d'un autre site sans autorisation : on passe à la lueur simulée.
          a.tainted = true;
        }
      }
    } else {
      // Lueur simulée : teinte qui dérive lentement, petites variations de lumière.
      const t = state.clock.elapsedTime;
      target.setHSL(0.58 + 0.09 * Math.sin(t * 0.13), 0.35, 0.62, THREE.SRGBColorSpace);
      a.lum = 0.62 + 0.14 * Math.sin(t * 1.7) * Math.sin(t * 0.37);
    }
    const k = Math.min(1, delta * 6);
    live.current.color.lerp(target, k);
    live.current.lum += (a.lum - live.current.lum) * k;
  });
  return active ? live : null;
}

/**
 * Lumière émise par l'image vers la salle : un panneau lumineux de la taille de l'écran,
 * teinté par ce qui passe. Posé à l'endroit de l'image, il éclaire vers le public (+Z).
 */
export function ScreenSpill({ width, height, live, strength = 1 }: { width: number; height: number; live: React.RefObject<ScreenLive> | null; strength?: number }) {
  ensureRectAreaLights();
  const light = useRef<THREE.RectAreaLight>(null);
  useFrame(() => {
    const l = light.current;
    const v = live?.current;
    if (!l || !v) return;
    l.color.copy(v.color);
    // Image sombre = salle sombre ; scène claire = la salle s'illumine.
    l.intensity = strength * (0.4 + 3.2 * v.lum);
  });
  if (!live) return null;
  return (
    // La lumière d'un panneau part vers son -Z : on le retourne vers le public.
    <rectAreaLight ref={light} args={['#c7d2fe', 2, width, height]} userData={SCREEN_LIGHT} position={[0, 0, 0.06]} rotation={[0, Math.PI, 0]} />
  );
}

/** Lumière qui appartient à un écran : elle ne baisse pas avec la salle. */
export const SCREEN_LIGHT = { screenLight: true };

type DimmableLight = THREE.Light & { userData: { dimBase?: number; dimLast?: number; screenLight?: boolean } };

/**
 * Lumières de la salle : pendant une vidéo, toutes les lumières de la scène (soleil, ambiance,
 * lustres, spots…) baissent en fondu (≈ 2 s), sauf celles des écrans ; l'éclairage
 * d'environnement aussi. L'image, la signalétique et les faisceaux restent vifs.
 */
export function HouseLightsExposure({ exposure }: { exposure: number }) {
  const get = useThree((st) => st.get);
  const invalidate = useThree((st) => st.invalidate);
  const video = useContext(ScreenTrailerContext);
  const dim = Boolean(video?.playing && video.dimHouseLights !== false);
  const target = dim ? Math.max(0, Math.min(1, video?.dimLevel ?? HOUSE_LIGHTS_DIMMED)) : 1;
  const level = useRef(1);
  const lights = useRef<DimmableLight[]>([]);
  const scan = useRef(10);
  const envBase = useRef<number | null>(null);
  const bgBase = useRef<THREE.Color | null>(null);

  useEffect(() => {
    get().gl.toneMappingExposure = exposure;
    invalidate();
  }, [get, exposure, invalidate]);
  useEffect(() => {
    invalidate();
  }, [target, invalidate]);

  useFrame((state, delta) => {
    const cur = level.current;
    const next = Math.abs(cur - target) < 0.004 ? target : cur + (target - cur) * Math.min(1, delta * 1.6);
    level.current = next;
    // Les lumières changent avec la salle : on refait la liste chaque seconde.
    scan.current += delta;
    if (scan.current > 1) {
      scan.current = 0;
      const found: DimmableLight[] = [];
      state.scene.traverse((o) => {
        if ((o as THREE.Light).isLight && !o.userData.screenLight) found.push(o as DimmableLight);
      });
      lights.current = found;
    }
    if (next === 1 && cur === 1) return;
    for (const l of lights.current) {
      const ud = l.userData;
      // Intensité changée par la page depuis le dernier passage : c'est la nouvelle base.
      if (ud.dimBase === undefined || ud.dimLast === undefined || Math.abs(l.intensity - ud.dimLast) > 1e-6) ud.dimBase = l.intensity;
      l.intensity = (ud.dimBase ?? l.intensity) * next;
      ud.dimLast = l.intensity;
    }
    const scene = state.scene as THREE.Scene & { environmentIntensity?: number };
    if (typeof scene.environmentIntensity === 'number') {
      if (envBase.current === null || cur === 1) envBase.current = scene.environmentIntensity;
      scene.environmentIntensity = envBase.current * next;
    }
    // Fond de la scène (ciel, couleur unie) : il s'éteint avec la salle.
    if (scene.background instanceof THREE.Color) {
      if (bgBase.current === null || cur === 1) bgBase.current = scene.background.clone();
      scene.background.copy(bgBase.current).multiplyScalar(Math.max(next, 0.08));
    }
    // Exposition : les surfaces encore éclairées baissent aussi (l'écran n'y est pas soumis).
    state.gl.toneMappingExposure = exposure * (0.45 + 0.55 * next);
  });
  return null;
}
