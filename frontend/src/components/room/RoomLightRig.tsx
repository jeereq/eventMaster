'use client';

import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { ambientChandelierPositions } from '@/components/CatalogueAmbiance';
import { chandelierLightY } from '@/components/room/ChandelierMeshes';
import { isStoryVisible, worldElevationForStory } from '@/lib/roomBuildingUtils';
import type { RoomLayoutBlueprint } from '@/lib/roomLayoutUtils';
import { blendLightRigs, lampColor, type LightPlace, type LightRig, type RoomLamp } from '@/lib/roomLightRig';
import { offsetRing, pointInPolygon, type RoofPoint } from '@/lib/roomRoofGeometry';

// ───────────────────────── où est la caméra ? ─────────────────────────

/** Lieu d'où l'on regarde, partagé sans redessiner toute la salle quand il change. */
export type LightPlaceStore = { get: () => LightPlace; set: (p: LightPlace) => void; subscribe: (fn: () => void) => () => void };

export function createLightPlaceStore(): LightPlaceStore {
  let place: LightPlace = 'open';
  const heard = new Set<() => void>();
  return {
    get: () => place,
    set: (p) => {
      if (p === place) return;
      place = p;
      heard.forEach((fn) => fn());
    },
    subscribe: (fn) => {
      heard.add(fn);
      return () => heard.delete(fn);
    },
  };
}

export const LightPlaceContext = createContext<LightPlaceStore | null>(null);

const nowhere = () => () => undefined;

/** Vrai quand la caméra est dans la salle : le toit y est toujours opaque. */
export function useInsideRoom(): boolean {
  const store = useContext(LightPlaceContext);
  return useSyncExternalStore(store?.subscribe ?? nowhere, () => store?.get() === 'inside', () => false);
}

// ───────────────────────── lampes posées ─────────────────────────

/** Luminaires de la salle, là où ils sont vraiment : lustres, guirlandes, lampes de chevet et de bureau. */
export function collectRoomLamps({
  blueprint,
  widthM,
  heightM,
  wallHeightM,
  autoChandeliers,
  autoBaseY,
  openAirNight,
}: {
  blueprint: RoomLayoutBlueprint;
  widthM: number;
  heightM: number;
  wallHeightM: number;
  /** Lustres automatiques affichés (réglage « Lustres au plafond »). */
  autoChandeliers: { count: number; style: Parameters<typeof chandelierLightY>[0] | null };
  autoBaseY: number;
  /** Nuit en plein air : rien ne renvoie la lumière des guirlandes, elles doivent porter plus loin. */
  openAirNight: boolean;
}): { ceiling: RoomLamp[]; small: RoomLamp[] } {
  const ceiling: RoomLamp[] = [];
  const small: RoomLamp[] = [];
  if (autoChandeliers.count > 0) {
    const y = autoBaseY + (autoChandeliers.style ? chandelierLightY(autoChandeliers.style, wallHeightM) : wallHeightM - 0.35);
    for (const [x, z] of ambientChandelierPositions(autoChandeliers.count, widthM, heightM)) {
      ceiling.push({ x, y, z, color: '#ffdfae', intensity: autoChandeliers.style ? 10 : 6, reach: 16 });
    }
  }
  for (const f of blueprint.fixtures) {
    if (!isStoryVisible(blueprint, f.storyId)) continue;
    const x = ((f.x + f.w / 2) / 100 - 0.5) * widthM;
    const z = ((f.y + f.h / 2) / 100 - 0.5) * heightM;
    const base = worldElevationForStory(blueprint, f.storyId);
    if (f.kind === 'chandelier') {
      ceiling.push({
        x,
        y: base + chandelierLightY(f.chandelierStyle ?? 'crystalCascade', wallHeightM),
        z,
        color: lampColor(f.lightWarmth ?? 'warm'),
        // Réglage en pourcentage : 100 % ≈ 12 candelas.
        intensity: Math.max(0, f.lightIntensity ?? 85) * 0.12,
        reach: Math.max(6, Math.min(25, f.lightRadius ?? 16)),
      });
    } else if (f.kind === 'stringLight') {
      const w = (f.w / 100) * widthM;
      const d = (f.h / 100) * heightM;
      const y = base + Math.min(f.stringLightMount === 'ceiling' ? wallHeightM - 0.3 : Infinity, Math.max(2.4, f.heightM ?? 3.4) * 0.85);
      const color = f.stringLightStyle === 'guinguette' ? '#ffe2a8' : f.stringLightStyle === 'fairy' ? '#fff2c4' : '#ffcf87';
      // Deux foyers sur une longue guirlande : la lueur en suit toute la longueur.
      const wide = Math.max(w, d) > 9;
      const turn = ((f.rotation ?? 0) * Math.PI) / 180;
      const half = wide ? Math.max(w, d) * 0.25 : 0;
      const ox = w >= d ? Math.cos(turn) * half : Math.sin(turn) * half;
      const oz = w >= d ? -Math.sin(turn) * half : Math.cos(turn) * half;
      for (const s of wide ? [-1, 1] : [0]) {
        ceiling.push({ x: x + ox * s, y, z: z + oz * s, color, intensity: openAirNight ? 24 : 12, reach: Math.max(8, Math.max(w, d) * 1.4) });
      }
    } else if (f.kind === 'homeFurniture' && (f.homeStyle === 'nightstand' || f.homeStyle === 'desk')) {
      small.push({ x, y: base + 1.15, z, color: '#ffd9a0', intensity: 1.6, reach: 4 });
    }
  }
  return { ceiling, small };
}

// ───────────────────────── lumières de la scène ─────────────────────────

/** Durée du passage d'un lieu à l'autre : le temps que l'œil s'habitue. */
const EASE_S = 0.7;

/**
 * Ombres qui partent du plafond : le toit et les lustres, au-dessus du départ, n'en portent pas.
 * La projection est verticale mais inclinée (cisaillée) dans le sens de la lumière.
 */
function shadowsFromCeiling(light: THREE.DirectionalLight, ceilingY: number) {
  const { shadow } = light;
  const cam = shadow.camera;
  cam.near = 0.02;
  cam.far = Math.max(2, ceilingY + 1);
  cam.updateProjectionMatrix();
  shadow.bias = -0.02 / cam.far;
  const shear = new THREE.Matrix4();
  const clip = new THREE.Matrix4();
  shadow.updateMatrices = (l) => {
    const { x, y, z } = l.position;
    cam.up.set(0, 0, -1);
    cam.position.set(0, ceilingY - 0.05, 0);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    shear.set(1, 0, -x / y, 0, 0, 1, z / y, 0, 0, 0, 1, 0, 0, 0, 0, 1);
    cam.matrixWorldInverse.premultiply(shear);
    clip.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    shadow.getFrustum().setFromProjectionMatrix(clip, cam.coordinateSystem, cam.reversedDepth);
    const own = cam.coordinateSystem === THREE.WebGPUCoordinateSystem || cam.reversedDepth;
    shadow.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, own ? 1 : 0.5, own ? 0 : 0.5, 0, 0, 0, 1);
    shadow.matrix.multiply(clip);
  };
}

/** Ombres du soleil : projection habituelle de three, depuis la lumière. */
function shadowsFromSky(light: THREE.DirectionalLight, bias: number, frame: number) {
  const { shadow } = light;
  delete (shadow as { updateMatrices?: unknown }).updateMatrices;
  shadow.camera.up.set(0, 1, 0);
  shadow.camera.near = 0.5;
  // Le soleil recule avec la taille du lieu (voir `sunBack`) : la profondeur suit.
  shadow.camera.far = Math.max(140, frame * 3.4);
  shadow.camera.updateProjectionMatrix();
  shadow.bias = bias;
}

export type RoomLightRigProps = {
  rigs: Record<LightPlace, LightRig>;
  place: LightPlaceStore;
  /** Sources ponctuelles, au plus `slots` ; leur nombre ne change jamais, pour ne pas refaire les matériaux. */
  lamps: readonly RoomLamp[];
  slots: number;
  outline: readonly RoofPoint[];
  /** Trous du toit (puits de lumière). */
  holes: ReadonlyArray<{ minX: number; maxX: number; minZ: number; maxZ: number }>;
  ceilingY: number;
  /** Toit opaque ou toile affiché. */
  roofed: boolean;
  /** Plafond seul : il ne couvre la salle que vu de dessous. */
  ceiled: boolean;
  shadowMapSize: number;
  shadowFrame: number;
  shadowRadius: number;
  shadowNormalBias: number;
  skyBias: number;
  /** Reflets d'environnement avant réglage. */
  environmentIntensity: number;
};

/**
 * Lumières de la salle. Le nombre de lumières est constant : passer du dehors au dedans, poser un
 * lustre ou afficher le toit ne change que des intensités.
 */
export function RoomLightRig({
  rigs, place, lamps, slots, outline, holes, ceilingY, roofed, ceiled,
  shadowMapSize, shadowFrame, shadowRadius, shadowNormalBias, skyBias, environmentIntensity,
}: RoomLightRigProps) {
  const get = useThree((s) => s.get);
  const ambient = useRef<THREE.AmbientLight>(null);
  const key = useRef<THREE.DirectionalLight>(null);
  const fill = useRef<THREE.DirectionalLight>(null);
  const bounce = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const spots = useRef<Array<THREE.PointLight | null>>([]);
  const shade = useRef<THREE.Mesh>(null);
  const ring = useMemo(() => [...outline], [outline]);
  const [first] = useState(() => rigs[place.get()]);
  const state = useRef({ from: first, to: first, now: first, t: 1, settled: false, shadows: '' });

  const props = { rigs, place, lamps, ring, ceilingY, roofed, ceiled, skyBias, environmentIntensity, shadowFrame };
  const latest = useRef(props);

  const apply = (rig: LightRig) => {
    const p = latest.current;
    const { gl, scene } = get();
    ambient.current?.color.set(rig.ambient.color);
    if (ambient.current) ambient.current.intensity = rig.ambient.intensity;
    if (hemi.current) {
      hemi.current.intensity = rig.hemi.intensity;
      hemi.current.color.set(rig.hemi.sky);
      hemi.current.groundColor.set(rig.hemi.ground);
    }
    for (const [ref, set] of [[key, rig.key], [fill, rig.fill], [bounce, rig.bounce]] as const) {
      if (!ref.current) continue;
      ref.current.intensity = set.intensity;
      ref.current.color.set(set.color);
      ref.current.position.set(...set.position);
      // Grand lieu : les tribunes ne doivent pas se trouver derrière le soleil.
      if (ref === key && rig.key.source === 'sky') {
        const at = ref.current.position;
        at.multiplyScalar(Math.max(1, (p.shadowFrame * 1.7) / Math.max(1, at.length())));
      }
    }
    spots.current.forEach((l, i) => {
      if (l) l.intensity = (p.lamps[i]?.intensity ?? 0) * rig.lampPower;
    });
    scene.environmentIntensity = p.environmentIntensity * rig.environment;
    // Ombres : refaites seulement quand la lumière principale change de nature ou de direction.
    const shaded = rig.key.source === 'sky' && Boolean(rig.key.blocked);
    const wanted = `${rig.key.source}|${shaded}|${p.ceilingY}|${rig.key.position}|${p.shadowFrame}`;
    if (key.current && wanted !== state.current.shadows) {
      state.current.shadows = wanted;
      if (rig.key.source === 'lamps') shadowsFromCeiling(key.current, p.ceilingY);
      else shadowsFromSky(key.current, p.skyBias, p.shadowFrame);
      if (shade.current) shade.current.castShadow = shaded;
      gl.shadowMap.needsUpdate = true;
    }
  };

  useLayoutEffect(() => {
    latest.current = props;
    const s = state.current;
    const target = rigs[place.get()];
    if (!s.settled) {
      s.from = target;
      s.to = target;
      s.now = target;
      s.t = 1;
      apply(target);
      return;
    }
    // Réglage changé (toit affiché, lustre posé) : on y va en douceur depuis la lumière actuelle.
    s.from = s.now;
    s.to = target;
    s.t = 0;
    get().invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `apply` et `props` ne lisent que ces valeurs
  }, [rigs, place, lamps, ring, ceilingY, roofed, ceiled, skyBias, environmentIntensity, shadowFrame, get]);

  useFrame(({ camera, scene, invalidate }, delta) => {
    const p = latest.current;
    const s = state.current;
    const { x, y, z } = camera.position;
    const under = (p.roofed || p.ceiled) && y < p.ceilingY && y > -0.5 && pointInPolygon(x, z, p.ring);
    const next: LightPlace = under ? 'inside' : p.roofed ? 'outside' : 'open';
    if (next !== p.place.get()) {
      p.place.set(next);
      s.from = s.now;
      s.to = p.rigs[next];
      // Première image : on est déjà là, rien à enchaîner.
      s.t = s.settled ? 0 : 1;
      if (!s.settled) {
        s.now = s.to;
        apply(s.to);
      }
    }
    s.settled = true;
    if (s.t < 1) {
      s.t = Math.min(1, s.t + Math.min(delta, 0.1) / EASE_S);
      s.now = s.t >= 1 ? s.to : blendLightRigs(s.from, s.to, s.t);
      apply(s.now);
      invalidate();
    } else if (s.now.environment !== 1 && Math.abs(scene.environmentIntensity - p.environmentIntensity) < 1e-6) {
      // La carte d'environnement vient d'arriver et a remis sa propre intensité.
      scene.environmentIntensity = p.environmentIntensity * s.now.environment;
    }
  });

  const shadeGeometry = useMemo(() => {
    const pts = offsetRing(ring, -0.15);
    const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x, p.z)));
    for (const h of holes) {
      shape.holes.push(new THREE.Path([[h.minX, h.minZ], [h.maxX, h.minZ], [h.maxX, h.maxZ], [h.minX, h.maxZ]].map(([px, pz]) => new THREE.Vector2(px, pz))));
    }
    return new THREE.ShapeGeometry(shape);
  }, [ring, holes]);
  useEffect(() => () => shadeGeometry.dispose(), [shadeGeometry]);

  return (
    <>
      <ambientLight ref={ambient} intensity={first.ambient.intensity} />
      {/* En premier : c'est la seule lumière directionnelle au calcul complet, et celle qui porte les ombres. */}
      <directionalLight
        ref={key}
        intensity={first.key.intensity}
        castShadow
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-normalBias={shadowNormalBias}
        shadow-radius={shadowRadius}
        shadow-camera-left={-shadowFrame}
        shadow-camera-right={shadowFrame}
        shadow-camera-top={shadowFrame}
        shadow-camera-bottom={-shadowFrame}
      />
      <directionalLight ref={fill} intensity={first.fill.intensity} />
      <directionalLight ref={bounce} intensity={first.bounce.intensity} />
      <hemisphereLight ref={hemi} intensity={first.hemi.intensity} />
      {Array.from({ length: slots }, (_, i) => {
        const l = lamps[i];
        return (
          <pointLight
            key={i}
            ref={(el) => {
              spots.current[i] = el;
            }}
            position={l ? [l.x, l.y, l.z] : [0, ceilingY, 0]}
            color={l?.color ?? '#ffffff'}
            distance={l?.reach ?? 1}
            decay={2}
            intensity={0}
            userData={ROOM_LAMP}
          />
        );
      })}
      {/* Invisible : elle arrête le soleil là où un toit transparent à l'écran le laisserait passer. */}
      <mesh ref={shade} geometry={shadeGeometry} position={[0, ceilingY + 0.03, 0]} rotation={[Math.PI / 2, 0, 0]} raycast={() => null} onBeforeRender={() => undefined}>
        <meshBasicMaterial colorWrite={false} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </>
  );
}

/** Lampe de la salle : toujours gardée quand on limite le nombre de lampes calculées. */
const ROOM_LAMP = { roomLamp: true };

/** Spots encastrés d'une salle sans luminaire : on voit d'où vient la lumière. */
export function CeilingDownlights({ spots, ceilingY }: { spots: readonly RoomLamp[]; ceilingY: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const trim = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4().makeRotationX(Math.PI / 2);
    spots.forEach((s, i) => {
      ref.current?.setMatrixAt(i, m.setPosition(s.x, ceilingY - 0.03, s.z));
      trim.current?.setMatrixAt(i, m.setPosition(s.x, ceilingY - 0.026, s.z));
    });
    for (const r of [ref.current, trim.current]) {
      if (!r) continue;
      r.count = spots.length;
      r.instanceMatrix.needsUpdate = true;
      r.computeBoundingSphere();
    }
  }, [spots, ceilingY]);
  if (spots.length === 0) return null;
  return (
    <>
      <instancedMesh ref={trim} args={[undefined, undefined, spots.length]}>
        <circleGeometry args={[0.095, 20]} />
        <meshStandardMaterial color="#e7e5e4" roughness={0.5} />
      </instancedMesh>
      <instancedMesh ref={ref} args={[undefined, undefined, spots.length]}>
        <circleGeometry args={[0.07, 20]} />
        <meshBasicMaterial color="#fff4e2" />
      </instancedMesh>
    </>
  );
}
