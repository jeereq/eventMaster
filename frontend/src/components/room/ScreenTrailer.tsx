'use client';

import type React from 'react';
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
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
};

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
  }, [url]);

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
  const groupRef = useRef<THREE.Group>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const local = useMemo(() => new THREE.Vector3(), []);
  // Assez de pixels pour une image nette, quelle que soit la taille de la toile.
  const pxW = 1280;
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
            key={source.url}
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
