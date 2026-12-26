'use client';

/**
 * Invités simulés dans la vue 3D : la foule d'avatars, les visages en photo et les zones de clic.
 * Les corps, tenues et têtes viennent de `avatarKit` ; la foule est dessinée par `avatarCrowd`.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Html } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { AvatarCrowd, PHOTO_EYES } from '@/components/room/avatarCrowd';
import { loadAvatarKit, type AvatarKit } from '@/components/room/avatarKit';
import { castGuest, clipMoment, type AvatarCasting } from '@/lib/avatarCasting';
import { rotate, type Vec3 } from '@/lib/avatarMath';
import { avatarEyes } from '@/lib/avatarPoses';
import { DEFAULT_PORTRAIT_FACE, locatePortraitFace, readFaceCascade, type FaceCascade } from '@/lib/portraitFace';
import type { SimulatedGuest } from '@/lib/roomGuestSimulation';

const UP = new THREE.Vector3(0, 1, 0);

/* ------------------------------------------------------------------ */
/* Photo de la personne sur le visage                                  */
/* ------------------------------------------------------------------ */

interface Portrait {
  texture: THREE.Texture;
  /** Teinte de peau lue sur la photo, si le visage a été trouvé. */
  skin: [number, number, number] | null;
}

const portraitCache = new Map<string, Promise<Portrait | null>>();
let cascade: Promise<FaceCascade | null> | null = null;

/** Données du repérage des visages, chargées seulement quand un invité a une photo. */
function loadFaceCascade(): Promise<FaceCascade | null> {
  cascade ??= fetch('/avatars/visages.bin')
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
    .then(readFaceCascade)
    .catch(() => {
      // Hors ligne : on retentera à la prochaine photo, celle-ci suppose un visage bien centré.
      cascade = null;
      return null;
    });
  return cascade;
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (/^https?:/i.test(url)) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function square(size: number): CanvasRenderingContext2D | null {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas.getContext('2d', { willReadFrequently: size < 256 });
}

/** Photo recadrée pour que ses yeux tombent sur ceux de l'avatar. */
async function preparePortrait(url: string): Promise<Portrait | null> {
  if (typeof document === 'undefined') return null;
  const [img, faces] = await Promise.all([loadImage(url), loadFaceCascade()]);
  const small = square(200);
  const ctx = square(256);
  if (!img || !small || !ctx) return null;
  const side = Math.min(img.width, img.height);
  const left = (img.width - side) / 2;
  const top = (img.height - side) / 2;
  small.drawImage(img, left, top, side, side, 0, 0, 200, 200);
  let face = DEFAULT_PORTRAIT_FACE;
  try {
    if (faces) face = locatePortraitFace(faces, small.getImageData(0, 0, 200, 200).data, 200, 200);
  } catch {
    /* image d'un autre site, illisible : on suppose le visage centré */
  }
  const span = (face.eyes * side) / PHOTO_EYES.gap;
  ctx.drawImage(img, left + face.x * side - span / 2, top + face.y * side - span * PHOTO_EYES.fromTop, span, span, 0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(ctx.canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, skin: face.skin };
}

function loadPortrait(url: string): Promise<Portrait | null> {
  let promise = portraitCache.get(url);
  if (!promise) {
    promise = preparePortrait(url);
    portraitCache.set(url, promise);
  }
  return promise;
}

/* ------------------------------------------------------------------ */
/* Regard                                                              */
/* ------------------------------------------------------------------ */

/** Regard d'un invité, en repère monde : position des yeux et direction du corps. */
export interface GuestEyePose {
  x: number;
  y: number;
  z: number;
  /** Cap (rad) : le regard part vers (sin yaw, 0, cos yaw). */
  yaw: number;
}

const castings = new WeakMap<SimulatedGuest, AvatarCasting>();
function castingOf(g: SimulatedGuest): AvatarCasting {
  let c = castings.get(g);
  if (!c) {
    c = castGuest(g);
    castings.set(g, c);
  }
  return c;
}

/**
 * Point de vue « dans les yeux » d'un invité : même tête que celle dessinée dans la foule
 * (assis, debout ou en train de danser à l'instant t), un peu devant le visage.
 */
export function guestEyePose(g: SimulatedGuest, t = 0): GuestEyePose {
  const casting = castingOf(g);
  const dancing = g.pose === 'dancing';
  const { position, rotation } = avatarEyes(g.sex, casting.clip, clipMoment(casting, dancing ? t : 0));
  const [ex, ey, ez] = rotate(rotation, [0, 0, 0.03]);
  const [x, y, z] = rotate([0, Math.sin(g.rotY / 2), 0, Math.cos(g.rotY / 2)], [position[0] + ex, position[1] + ey, position[2] + ez]);
  // Un danseur tourne la tête en rythme : on n'en garde qu'un tiers pour que la vue ne donne pas le tournis.
  const facing = dancing ? rotate(rotation, [0, 0, 1]) : null;
  const sway = facing ? Math.atan2(facing[0], facing[2]) / 3 : 0;
  return { x: g.x + x * g.scale, y: g.y + y * g.scale, z: g.z + z * g.scale, yaw: g.rotY + sway };
}

/* ------------------------------------------------------------------ */
/* Clic sur un invité                                                  */
/* ------------------------------------------------------------------ */

/** Silhouette cliquable d'un invité (repère local, sol à y = 0) : largeur, hauteur, profondeur, centre. */
export function guestPickBox(g: Pick<SimulatedGuest, 'pose'>): { size: Vec3; center: Vec3 } {
  return g.pose === 'seated'
    ? { size: [0.56, 1.36, 0.62], center: [0, 0.68, 0.04] }
    : { size: [0.52, 1.78, 0.42], center: [0, 0.89, 0] };
}

const pickGeometry = new THREE.BoxGeometry(1, 1, 1);
// Invisible mais touchable : rien n'est dessiné (ni couleur ni profondeur), le rayon le trouve quand même.
const pickMaterial = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });

/** Clic franc (pas un glissé de caméra) en pixels. */
const CLICK_SLOP_PX = 6;

/**
 * Zones de clic invisibles, une par invité : cliquer un avatar le désigne (vue depuis ses yeux).
 * Un seul maillage instancié simple, au lieu de lancer des rayons sur les centaines de pièces de la foule.
 */
const GuestPickTargets = React.memo(function GuestPickTargets({
  guests,
  onPick,
  hoverLabel = 'Voir avec ses yeux',
}: {
  guests: SimulatedGuest[];
  onPick: (guest: SimulatedGuest) => void;
  /** Texte de l'étiquette au survol d'un avatar. */
  hoverLabel?: string;
}) {
  const ref = useRef<THREE.InstancedMesh | null>(null);
  const [hovered, setHovered] = useState<SimulatedGuest | null>(null);
  // Le canevas est la cible de l'événement d'origine : on y pose le curseur « main ».
  const setCursor = (e: { nativeEvent: Event }, cursor: string) => {
    const el = e.nativeEvent.target;
    if (el instanceof HTMLElement) el.style.cursor = cursor;
  };
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const local = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    guests.forEach((g, i) => {
      const box = guestPickBox(g);
      q.setFromAxisAngle(UP, g.rotY);
      m.compose(new THREE.Vector3(g.x, g.y, g.z), q, new THREE.Vector3(g.scale, g.scale, g.scale));
      local.compose(new THREE.Vector3(...box.center), new THREE.Quaternion(), new THREE.Vector3(...box.size));
      mesh.setMatrixAt(i, m.multiply(local));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [guests]);
  if (guests.length === 0) return null;
  const shownHover = hovered && guests.includes(hovered) ? hovered : null;
  const hoverTop = shownHover ? guestPickBox(shownHover).size[1] * shownHover.scale + 0.22 : 0;
  return (
    <>
    {shownHover ? (
      <Html
        position={[shownHover.x, shownHover.y + hoverTop, shownHover.z]}
        center
        zIndexRange={[30, 0]}
        style={{ pointerEvents: 'none', userSelect: 'none' }}
      >
        <div
          style={{
            padding: '4px 9px',
            borderRadius: 999,
            fontSize: 12,
            fontWeight: 600,
            whiteSpace: 'nowrap',
            background: 'rgba(28,25,23,0.85)',
            color: '#fff',
            boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
          }}
        >
          {shownHover.name ? `${shownHover.name} · ${hoverLabel.toLowerCase()}` : hoverLabel}
        </div>
      </Html>
    ) : null}
    <instancedMesh
      key={guests.length}
      ref={ref}
      args={[pickGeometry, pickMaterial, guests.length]}
      name="simulated-guests-pick"
      onClick={(e) => {
        const g = e.instanceId !== undefined ? guests[e.instanceId] : undefined;
        if (!g || e.delta > CLICK_SLOP_PX) return;
        e.stopPropagation();
        onPick(g);
      }}
      onPointerMove={(e) => {
        const g = e.instanceId !== undefined ? guests[e.instanceId] : undefined;
        if (!g) return;
        e.stopPropagation();
        // Au doigt, pas de survol : l'étiquette suivrait le glissé de la caméra.
        if ((e.nativeEvent as PointerEvent).pointerType === 'touch') return;
        setCursor(e, 'pointer');
        if (g !== hovered) setHovered(g);
      }}
      onPointerOut={(e) => {
        setCursor(e, '');
        setHovered(null);
      }}
    />
    </>
  );
});

/* ------------------------------------------------------------------ */
/* La foule                                                            */
/* ------------------------------------------------------------------ */

/** Temps entre deux révisions des niveaux de détail (ms). */
const DETAIL_CHECK_MS = 150;

function Crowd({ kit, guests, animate, castShadow, danceTimeRef }: {
  kit: AvatarKit;
  guests: SimulatedGuest[];
  animate: boolean;
  castShadow: boolean;
  danceTimeRef?: React.RefObject<number>;
}) {
  const holder = useRef<THREE.Group>(null);
  const crowdRef = useRef<AvatarCrowd | null>(null);
  const checkedAt = useRef(0);
  const size = useThree((state) => state.size);

  useLayoutEffect(() => {
    const crowd = new AvatarCrowd(kit, guests, castShadow);
    crowdRef.current = crowd;
    const parent = holder.current;
    parent?.add(crowd.group);
    let alive = true;
    for (const g of guests) {
      if (!g.photoUrl) continue;
      void loadPortrait(g.photoUrl).then((portrait) => {
        if (alive && portrait) crowd.setPhoto(g.id, portrait.texture, portrait.skin);
      });
    }
    return () => {
      alive = false;
      crowdRef.current = null;
      parent?.remove(crowd.group);
      crowd.dispose();
    };
  }, [kit, guests, castShadow]);

  useFrame(({ camera, clock }) => {
    // Toutes les 0,15 s, et à chaque image sur un appareil lent : jamais de silhouette grossière de près.
    const now = performance.now();
    const checkDetail = now - checkedAt.current > DETAIL_CHECK_MS;
    if (checkDetail) checkedAt.current = now;
    const seconds = animate ? clock.elapsedTime : 0;
    crowdRef.current?.update(camera, size.height, seconds, animate && danceTimeRef ? danceTimeRef.current : seconds, checkDetail);
  });

  return <group ref={holder} name="simulated-guests" />;
}

/** Invités simulés : assis, debout et danseurs, avec les visages en photo et le clic pour prendre leur place. */
export const GuestAvatars = React.memo(function GuestAvatars({
  guests,
  animate = true,
  castShadow = true,
  hiddenGuestId = null,
  onPickGuest,
  danceTimeRef,
}: {
  guests: SimulatedGuest[];
  animate?: boolean;
  /** Horloge musicale : quand la musique joue, les danseurs suivent son tempo. */
  danceTimeRef?: React.RefObject<number>;
  castShadow?: boolean;
  /** Invité dont on prend le point de vue : on ne dessine pas son corps devant la caméra. */
  hiddenGuestId?: string | null;
  /** Clic sur un avatar : prendre son point de vue. Absent = avatars non cliquables. */
  onPickGuest?: (guest: SimulatedGuest) => void;
}) {
  const [kit, setKit] = useState<AvatarKit | null>(null);
  useEffect(() => {
    let alive = true;
    loadAvatarKit().then(
      (loaded) => {
        if (alive) setKit(loaded);
      },
      (error: unknown) => console.warn('Avatars non chargés', error),
    );
    return () => {
      alive = false;
    };
  }, []);
  const shown = React.useMemo(() => (hiddenGuestId ? guests.filter((g) => g.id !== hiddenGuestId) : guests), [guests, hiddenGuestId]);
  return (
    <>
      {kit && shown.length > 0 ? <Crowd kit={kit} guests={shown} animate={animate} castShadow={castShadow} danceTimeRef={danceTimeRef} /> : null}
      {onPickGuest ? <GuestPickTargets guests={shown} onPick={onPickGuest} /> : null}
    </>
  );
});
