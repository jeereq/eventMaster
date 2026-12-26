'use client';

import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { SimulatedGuest } from '@/lib/roomGuestSimulation';
import { clampAvatarPitch, planSeatFlight } from '@/lib/roomAvatarView';
import { guestEyePose } from '@/components/room/GuestAvatarMeshes';
import { useAvatarGaze } from '@/components/room/useAvatarGaze';

/** Regard libre de l'avatar : cap relatif au corps et inclinaison de la tête (rad). */
export interface AvatarLook {
  yaw: number;
  pitch: number;
}

/** Tête un peu baissée au départ : on voit la table et la salle, pas le plafond. */
export const AVATAR_START_PITCH = -0.12;

/**
 * Caméra posée dans les yeux d'un invité simulé.
 * Glisser tourne la tête, la molette (ou le pincement) zoome comme un regard qui se concentre.
 * Au changement d'invité, la caméra vole jusqu'à ses yeux : elle prend de la hauteur
 * au-dessus des tables, survole la salle puis redescend s'asseoir, comme dans une billetterie 3D.
 */
export default function AvatarEyeCamera({
  guest,
  lookRef,
  reduceMotion = false,
  danceTimeRef,
  ceilingM = null,
}: {
  guest: SimulatedGuest;
  lookRef: React.MutableRefObject<AvatarLook>;
  reduceMotion?: boolean;
  /** Horloge musicale des danseurs (même tempo que la foule). */
  danceTimeRef?: React.RefObject<number>;
  /** Hauteur sous plafond (m, depuis le sol de l'invité) : le vol reste dans la salle. Absent en plein air. */
  ceilingM?: number | null;
}) {
  const { camera } = useThree();
  const target = useMemo(() => new THREE.Vector3(), []);
  const eye = useMemo(() => new THREE.Vector3(), []);
  const fromPos = useMemo(() => new THREE.Vector3(), []);
  const fromDir = useMemo(() => new THREE.Vector3(), []);
  const dir = useMemo(() => new THREE.Vector3(), []);
  const midDir = useMemo(() => new THREE.Vector3(), []);
  const finalDir = useMemo(() => new THREE.Vector3(), []);
  const p1 = useMemo(() => new THREE.Vector3(), []);
  const p2 = useMemo(() => new THREE.Vector3(), []);
  const transitionRef = useRef(1);
  const flightRef = useRef<{ durationS: number; peakY: number } | null>(null);

  // Nouvel invité : on part de là où se trouve la caméra et on rejoint ses yeux.
  useLayoutEffect(() => {
    fromPos.copy(camera.position);
    camera.getWorldDirection(fromDir);
    transitionRef.current = reduceMotion ? 1 : 0;
    flightRef.current = null;
  }, [guest.id, camera, fromPos, fromDir, reduceMotion]);

  useAvatarGaze((yaw, pitch) => {
    lookRef.current.yaw += yaw;
    lookRef.current.pitch = clampAvatarPitch(lookRef.current.pitch + pitch);
  });

  // Après les contrôles d'orbite (désactivés) et le travelling : la caméra suit les yeux à chaque image.
  useFrame(({ clock }, delta) => {
    const pose = guestEyePose(guest, danceTimeRef ? danceTimeRef.current : clock.elapsedTime);
    eye.set(pose.x, pose.y, pose.z);
    const yaw = pose.yaw + lookRef.current.yaw;
    const pitch = lookRef.current.pitch;
    dir.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));

    if (transitionRef.current < 1) {
      // Plan de vol calculé à la première image, quand on connaît les yeux d'arrivée.
      const flight = flightRef.current
        ?? (flightRef.current = planSeatFlight(fromPos, eye, ceilingM != null ? guest.y + ceilingM - 0.35 : null));
      // Pas de saut sur un appareil lent : chaque image avance d’au plus 0,1 s de vol.
      transitionRef.current = Math.min(1, transitionRef.current + Math.min(delta, 0.1) / flight.durationS);
      const t = transitionRef.current;
      const k = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      // Courbe de Bézier cubique : deux points d'appui à l'altitude de croisière.
      p1.set(fromPos.x + (eye.x - fromPos.x) * 0.25, flight.peakY, fromPos.z + (eye.z - fromPos.z) * 0.25);
      p2.set(fromPos.x + (eye.x - fromPos.x) * 0.75, flight.peakY, fromPos.z + (eye.z - fromPos.z) * 0.75);
      const u = 1 - k;
      camera.position
        .copy(fromPos).multiplyScalar(u * u * u)
        .addScaledVector(p1, 3 * u * u * k)
        .addScaledVector(p2, 3 * u * k * k)
        .addScaledVector(eye, k * k * k);
      // Regard : on part de l'ancien cadrage, on fixe la place visée pendant le survol, puis on s'assoit face à la salle.
      finalDir.copy(dir);
      midDir.set(
        eye.x - (fromPos.x + eye.x) / 2,
        eye.y - flight.peakY,
        eye.z - (fromPos.z + eye.z) / 2,
      );
      if (midDir.lengthSq() < 1e-6) midDir.copy(finalDir);
      midDir.normalize();
      if (k < 0.5) dir.lerpVectors(fromDir, midDir, k * 2);
      else dir.lerpVectors(midDir, finalDir, (k - 0.5) * 2);
      if (dir.lengthSq() < 1e-6) dir.copy(finalDir);
      dir.normalize();
    } else {
      camera.position.copy(eye);
    }
    target.copy(camera.position).add(dir);
    camera.up.set(0, 1, 0);
    camera.lookAt(target);
  });

  return null;
}
