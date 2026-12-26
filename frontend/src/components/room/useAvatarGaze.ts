'use client';

import { useEffect, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';

const MIN_FOV = 24;
const MAX_FOV = 80;
/** Un appui plus court que ça, et qui n'a pas bougé, compte comme un toucher. */
const TAP_MS = 350;
const TAP_PX = 8;

/**
 * Gestes à la première personne : glisser tourne la tête (souris, stylet ou doigt),
 * la molette ou le pincement zoome comme un regard qui se concentre. Le champ de
 * vision est rendu tel quel en sortant.
 */
export function useAvatarGaze(
  onLook: (yaw: number, pitch: number) => void,
  /** Toucher bref, en coordonnées écran normalisées (-1 à 1). */
  onTap?: (ndc: THREE.Vector2) => void,
) {
  const { camera, gl } = useThree();
  const handlers = useRef({ onLook, onTap });
  useEffect(() => {
    handlers.current = { onLook, onTap };
  });

  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    if (!cam.isPerspectiveCamera) return undefined;
    const initial = cam.fov;
    return () => {
      cam.fov = initial;
      cam.updateProjectionMatrix();
    };
  }, [camera]);

  useEffect(() => {
    const dom = gl.domElement;
    const cam = camera as THREE.PerspectiveCamera;
    const pointers = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    let tap: { id: number; x: number; y: number; at: number } | null = null;
    const setFov = (next: number) => {
      if (!cam.isPerspectiveCamera) return;
      cam.fov = Math.max(MIN_FOV, Math.min(MAX_FOV, next));
      cam.updateProjectionMatrix();
    };
    const onDown = (e: PointerEvent) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      tap = pointers.size === 1 && e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp } : null;
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
      }
      try {
        dom.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
    };
    const onMove = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const next = { x: e.clientX, y: e.clientY };
      pointers.set(e.pointerId, next);
      if (tap && Math.hypot(next.x - tap.x, next.y - tap.y) > TAP_PX) tap = null;
      if (pointers.size >= 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch > 0 && d > 0) setFov(cam.fov * (pinch / d));
        pinch = d;
        return;
      }
      // Même sens qu'une vue à 360° : on « attrape » la salle et on la fait tourner.
      const speed = (cam.fov / 60) * (Math.PI / Math.max(320, dom.clientHeight));
      handlers.current.onLook((next.x - prev.x) * speed, (next.y - prev.y) * speed);
    };
    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = 0;
      if (tap && tap.id === e.pointerId && e.type === 'pointerup' && e.timeStamp - tap.at < TAP_MS) {
        const r = dom.getBoundingClientRect();
        handlers.current.onTap?.(new THREE.Vector2(((tap.x - r.left) / r.width) * 2 - 1, 1 - ((tap.y - r.top) / r.height) * 2));
      }
      tap = null;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setFov(cam.fov * Math.exp(e.deltaY * 0.0012));
    };
    dom.addEventListener('pointerdown', onDown);
    dom.addEventListener('pointermove', onMove);
    dom.addEventListener('pointerup', onUp);
    dom.addEventListener('pointercancel', onUp);
    dom.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      dom.removeEventListener('pointerdown', onDown);
      dom.removeEventListener('pointermove', onMove);
      dom.removeEventListener('pointerup', onUp);
      dom.removeEventListener('pointercancel', onUp);
      dom.removeEventListener('wheel', onWheel);
    };
  }, [gl, camera]);
}
