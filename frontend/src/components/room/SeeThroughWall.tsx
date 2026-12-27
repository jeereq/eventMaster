'use client';

import { useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { wallHidesRoom, type WallScreen } from '@/lib/roomSeeThroughWalls';

/** Couche que ni la caméra ni le pointeur ne regardent : un mur effacé ne doit pas prendre le clic. */
const HIDDEN_LAYER = 31;

/** Mur de l’éditeur qui s’efface quand il cache la salle. */
export function SeeThroughWall({ enabled, screen, children }: { enabled: boolean; screen?: WallScreen; children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  useFrame(({ camera }) => {
    const node = group.current;
    if (!node) return;
    const shown = !enabled || !screen || !wallHidesRoom(screen, camera.position);
    if (node.visible === shown) return;
    node.visible = shown;
    node.traverse((child) => child.layers.set(shown ? 0 : HIDDEN_LAYER));
  });
  return <group ref={group}>{children}</group>;
}
