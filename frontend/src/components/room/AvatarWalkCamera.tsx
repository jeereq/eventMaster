'use client';

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { avatarEyes } from '@/lib/avatarPoses';
import type { SimulatedGuest } from '@/lib/roomGuestSimulation';
import { clampAvatarPitch, wrapAngle } from '@/lib/roomAvatarView';
import {
  WALK_FAST_MS,
  WALK_SPEED_MS,
  findWalkPath,
  keysToStick,
  nearestFreeSpot,
  planWalkTour,
  stickToWorld,
  walkPathLength,
  walkStep,
  type WalkPlan,
  type WalkPoint,
} from '@/lib/roomAvatarWalk';
import { useAvatarGaze } from '@/components/room/useAvatarGaze';

/**
 * Promeneur : tout ce que la caméra, la manette, le clavier et le plan partagent.
 * Vit dans une référence, pour bouger à chaque image sans redessiner l'interface.
 */
export interface AvatarWalk {
  x: number;
  z: number;
  /** Cap du regard (rad, 0 = vers +Z) et inclinaison de la tête. */
  yaw: number;
  pitch: number;
  /** Manette tactile, de -1 à 1 (x à droite, y en avant). */
  stick: { x: number; y: number };
  keys: Set<string>;
  /** Point du sol demandé (toucher, plan) : la caméra calcule le chemin. */
  goal: WalkPoint | null;
  /** Étapes restantes du chemin en cours. */
  path: WalkPoint[];
  /** Demande de tour complet de la salle. */
  tour: 'asked' | 'running' | null;
}

export function startAvatarWalk(from: { x: number; z: number; yaw: number; pitch: number }): AvatarWalk {
  return { ...from, stick: { x: 0, y: 0 }, keys: new Set(), goal: null, path: [], tour: null };
}

/** Durée visée pour un tour complet (s) : on accélère un peu dans les grandes salles. */
const TOUR_S = 50;
const EASE_IN_S = 0.9;

/**
 * Caméra qui se promène à hauteur d'yeux d'un avatar : clavier, manette tactile, ou
 * toucher du sol pour s'y rendre. Elle contourne les tables, glisse le long des murs,
 * passe les portes et monte sur scène.
 */
export default function AvatarWalkCamera({
  guest,
  walkRef,
  plan,
  floorAt,
  reduceMotion = false,
  onTourEnd,
}: {
  /** Qui se promène : sa taille donne la hauteur des yeux. */
  guest: Pick<SimulatedGuest, 'sex' | 'scale' | 'y'>;
  walkRef: React.MutableRefObject<AvatarWalk>;
  plan: WalkPlan;
  /** Hauteur du sol sous un point (scène, gradins, étage). */
  floorAt: (x: number, z: number) => number;
  reduceMotion?: boolean;
  onTourEnd?: () => void;
}) {
  const { camera } = useThree();
  const markerRef = useRef<THREE.Mesh>(null);
  const from = useRef({ pos: new THREE.Vector3(), t: 1 });
  const tmp = useMemo(() => ({ ray: new THREE.Raycaster(), hit: new THREE.Vector3(), ground: new THREE.Plane(), eye: new THREE.Vector3(), target: new THREE.Vector3() }), []);
  const motion = useRef({ vx: 0, vz: 0, floorY: guest.y, stride: 0, lookedAt: -10, tourSpeed: WALK_SPEED_MS });
  const eyeHeight = useMemo(() => avatarEyes(guest.sex, 'stand', 0).position[1] * guest.scale, [guest.sex, guest.scale]);

  // On se lève : la caméra rejoint la hauteur debout, à l'endroit libre le plus proche.
  useLayoutEffect(() => {
    from.current.pos.copy(camera.position);
    from.current.t = reduceMotion ? 1 : 0;
    const walk = walkRef.current;
    const free = nearestFreeSpot(plan, walk);
    if (free) {
      walk.x = free.x;
      walk.z = free.z;
    }
    motion.current.floorY = floorAt(walk.x, walk.z);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une seule fois, au départ de la promenade
  }, []);

  // Clavier : touches gardées enfoncées, relâchées si la fenêtre perd la main.
  useEffect(() => {
    const walk = walkRef.current;
    const known = /^(Key[WASD]|Arrow(Up|Down|Left|Right)|Shift(Left|Right))$/;
    const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
    const onDown = (e: KeyboardEvent) => {
      if (!known.test(e.code) || typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      walk.keys.add(e.code);
      if (e.code.startsWith('Shift')) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const onUp = (e: KeyboardEvent) => walk.keys.delete(e.code);
    const release = () => walk.keys.clear();
    window.addEventListener('keydown', onDown, true);
    window.addEventListener('keyup', onUp, true);
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('keydown', onDown, true);
      window.removeEventListener('keyup', onUp, true);
      window.removeEventListener('blur', release);
      release();
    };
  }, [walkRef]);

  useAvatarGaze(
    (yaw, pitch) => {
      const walk = walkRef.current;
      walk.yaw += yaw;
      walk.pitch = clampAvatarPitch(walk.pitch + pitch);
      motion.current.lookedAt = performance.now() / 1000;
    },
    (ndc) => {
      // Toucher le sol : on s'y rend à pied.
      const walk = walkRef.current;
      tmp.ray.setFromCamera(ndc, camera);
      tmp.ground.set(THREE.Object3D.DEFAULT_UP, -motion.current.floorY);
      if (!tmp.ray.ray.intersectPlane(tmp.ground, tmp.hit)) return;
      if (Math.hypot(tmp.hit.x - walk.x, tmp.hit.z - walk.z) > 40) return;
      walk.goal = { x: tmp.hit.x, z: tmp.hit.z };
    },
  );

  useFrame((_, rawDelta) => {
    const walk = walkRef.current;
    const m = motion.current;
    const delta = Math.min(rawDelta, 0.1);

    const keys = keysToStick(walk.keys);
    const stick = { x: walk.stick.x + keys.x, y: walk.stick.y + keys.y };
    if (keys.turn) {
      walk.yaw += keys.turn * delta * 1.9;
      m.lookedAt = performance.now() / 1000;
    }
    const driving = Math.hypot(stick.x, stick.y) > 0.08;
    const endTour = () => {
      if (!walk.tour) return;
      walk.tour = null;
      onTourEnd?.();
    };

    if (driving) {
      // Reprendre la main interrompt le trajet en cours.
      walk.goal = null;
      walk.path = [];
      endTour();
    } else if (walk.goal) {
      walk.path = findWalkPath(plan, walk, walk.goal);
      walk.goal = null;
      m.lookedAt = -10;
      endTour();
    } else if (walk.tour === 'asked') {
      walk.path = planWalkTour(plan, walk);
      walk.tour = 'running';
      m.lookedAt = -10;
      m.tourSpeed = Math.max(1.3, Math.min(WALK_FAST_MS, walkPathLength(walk, walk.path) / TOUR_S));
      if (walk.path.length === 0) endTour();
    }

    // Vitesse voulue : manette et clavier, ou prochaine étape du chemin.
    let wantX = 0;
    let wantZ = 0;
    if (driving) {
      const speed = walk.keys.has('ShiftLeft') || walk.keys.has('ShiftRight') ? WALK_FAST_MS : WALK_SPEED_MS;
      const w = stickToWorld(stick, walk.yaw);
      wantX = w.x * speed;
      wantZ = w.z * speed;
    } else {
      const speed = walk.tour ? m.tourSpeed : WALK_SPEED_MS * 1.15;
      while (walk.path.length > 0 && Math.hypot(walk.path[0].x - walk.x, walk.path[0].z - walk.z) < (walk.path.length > 1 ? 0.25 : 0.08)) walk.path.shift();
      const next = walk.path[0];
      if (next) {
        const dx = next.x - walk.x;
        const dz = next.z - walk.z;
        const d = Math.hypot(dx, dz);
        // On ralentit en arrivant au dernier point.
        const v = walk.path.length === 1 ? Math.min(speed, 0.35 + d * 2.2) : speed;
        wantX = (dx / d) * v;
        wantZ = (dz / d) * v;
        // Le regard suit la marche ; pendant le tour, il s'ouvre un peu vers le centre de la salle.
        if (performance.now() / 1000 - m.lookedAt > 2.5) {
          let aim = Math.atan2(dx, dz);
          if (walk.tour) aim += Math.max(-0.75, Math.min(0.75, wrapAngle(Math.atan2(-walk.x, -walk.z) - aim) * 0.5));
          walk.yaw += wrapAngle(aim - walk.yaw) * (1 - Math.exp(-delta * 2.2));
          walk.pitch += (-0.08 - walk.pitch) * (1 - Math.exp(-delta * 1.5));
        }
      } else endTour();
    }

    const grip = 1 - Math.exp(-delta * 9);
    m.vx += (wantX - m.vx) * grip;
    m.vz += (wantZ - m.vz) * grip;
    if (Math.hypot(m.vx, m.vz) > 0.02) {
      const next = walkStep(plan, walk, m.vx * delta, m.vz * delta);
      const moved = Math.hypot(next.x - walk.x, next.z - walk.z);
      // Chemin bloqué (salle modifiée entre-temps) : on s'arrête plutôt que de piétiner.
      if (walk.path.length > 0 && moved < 0.05 * delta) {
        walk.path = [];
        endTour();
      }
      walk.x = next.x;
      walk.z = next.z;
      m.stride += moved;
    }
    // Monter sur scène ou descendre d'un gradin sans à-coup.
    m.floorY += (floorAt(walk.x, walk.z) - m.floorY) * (1 - Math.exp(-delta * 8));

    const pace = Math.min(1, Math.hypot(m.vx, m.vz) / WALK_SPEED_MS);
    const bob = reduceMotion ? 0 : Math.sin(m.stride * Math.PI * 1.35 * 2) * 0.012 * pace;
    tmp.eye.set(walk.x, m.floorY + eyeHeight + bob, walk.z);
    const rise = from.current;
    if (rise.t < 1) {
      rise.t = Math.min(1, rise.t + delta / EASE_IN_S);
      const k = rise.t * rise.t * (3 - 2 * rise.t);
      camera.position.lerpVectors(rise.pos, tmp.eye, k);
    } else camera.position.copy(tmp.eye);
    tmp.target.set(
      camera.position.x + Math.sin(walk.yaw) * Math.cos(walk.pitch),
      camera.position.y + Math.sin(walk.pitch),
      camera.position.z + Math.cos(walk.yaw) * Math.cos(walk.pitch),
    );
    camera.up.set(0, 1, 0);
    camera.lookAt(tmp.target);

    // Repère au sol de la destination.
    const marker = markerRef.current;
    if (marker) {
      const end = walk.tour ? undefined : walk.path[walk.path.length - 1];
      marker.visible = Boolean(end);
      if (end) marker.position.set(end.x, floorAt(end.x, end.z) + 0.03, end.z);
    }
  });

  return (
    <mesh ref={markerRef} rotation-x={-Math.PI / 2} visible={false} raycast={() => null}>
      <ringGeometry args={[0.15, 0.21, 40]} />
      <meshBasicMaterial color="#ffffff" transparent opacity={0.85} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}
