'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { pickPointLights } from '@/lib/roomRenderLoad';
import { loadSimplifier } from './simplifyGeometry';
import { BATCHED_LAYER, buildStaticBatches, type StaticBatch } from './staticBatches';

/** Secondes sans changement avant de regrouper les objets, doublées à chaque nouvel essai. */
const STILL_S = 0.6;
const MAX_STILL_S = 20;
const MIN_STILL_FRAMES = 3;
/** Un objet qui a bougé tant de fois (flamme, eau, porte) est vivant : il est dessiné à part. */
const RESTLESS_MOVES = 8;
/** Temps donné au regroupement à chaque image : un quart de sa durée, dans ces limites. */
const SLICE_MS = { min: 5, max: 40 };
/** Filet de sécurité : une texture découpée (feuillage) arrivée en retard finit par avoir son ombre. */
const SHADOW_REFRESH_FRAMES = 120;
/** Les matériaux regroupés sont relus par tranches : une couleur changée se voit en un quart de seconde. */
const MATERIAL_SLICES = 15;
const WARM_UP_MAX_MS = 12000;
/** Travail d'un trait pendant la préparation : l'écran d'attente reste animé. */
const WARM_UP_SLICE_MS = 30;
/** Premières images : chaque objet prend sa place, ce n'est pas encore un mouvement. */
const SETTLING_FRAMES = 10;

type Snapshot = { objects: THREE.Object3D[]; geometries: unknown[]; materials: unknown[]; numbers: Float64Array; count: number };

const STRIDE = 13;

function limitPointLights(scene: THREE.Scene, max: number): number {
  const lamps: THREE.PointLight[] = [];
  scene.traverse((o) => {
    const lamp = o as THREE.PointLight;
    if (lamp.isPointLight && (lamp.visible || lamp.userData.economyOff)) lamps.push(lamp);
  });
  // Les luminaires de la salle passent d'abord ; écrans, flammes et néons se partagent le reste.
  const others = lamps.filter((l) => !l.userData.roomLamp);
  const kept = pickPointLights(others.map((l) => ({ intensity: (l.userData.dimBase as number | undefined) ?? l.intensity, distance: l.distance })), Math.max(0, max - (lamps.length - others.length)));
  others.forEach((lamp, i) => {
    lamp.visible = kept.has(i);
    lamp.userData.economyOff = !lamp.visible;
  });
  return lamps.length;
}

/** Objets visibles comparés à l'image précédente : qui a bougé, qui est arrivé ou parti. */
function createSceneWatch() {
  const last: Snapshot = { objects: [], geometries: [], materials: [], numbers: new Float64Array(STRIDE * 1024), count: 0 };
  let cursor = 0;
  let structural = false;
  let moved: THREE.Object3D[] = [];

  const visit = (o: THREE.Object3D) => {
    if (!o.visible || o.userData.economyRoot) return;
    const mesh = o as THREE.InstancedMesh & THREE.Light;
    if (mesh.isMesh || mesh.isLight) {
      const i = cursor;
      cursor += 1;
      if ((i + 1) * STRIDE > last.numbers.length) {
        const bigger = new Float64Array(last.numbers.length * 2);
        bigger.set(last.numbers);
        last.numbers = bigger;
      }
      const n = last.numbers;
      const e = o.matrixWorld.elements;
      const at = i * STRIDE;
      const extra = mesh.isInstancedMesh ? mesh.instanceMatrix.version * 4096 + mesh.count : 0;
      const same = last.objects[i] === o && last.geometries[i] === mesh.geometry && last.materials[i] === mesh.material;
      if (!same) {
        structural = true;
        last.objects[i] = o;
        last.geometries[i] = mesh.geometry;
        last.materials[i] = mesh.material;
      }
      let changed = n[at + 12] !== extra;
      n[at + 12] = extra;
      for (let c = 0, k = 0; c < 4; c += 1) {
        for (let r = 0; r < 3; r += 1, k += 1) {
          const value = e[c * 4 + r];
          if (n[at + k] !== value) {
            n[at + k] = value;
            changed = true;
          }
        }
      }
      if (same && changed) moved.push(o);
    }
    for (const child of o.children) visit(child);
  };

  return {
    last,
    scan(scene: THREE.Scene) {
      cursor = 0;
      structural = false;
      moved = [];
      visit(scene);
      if (cursor !== last.count) structural = true;
      last.count = cursor;
      last.objects.length = cursor;
      last.geometries.length = cursor;
      last.materials.length = cursor;
      return { structural, moved };
    },
  };
}

const materialNumbers = (m: THREE.Material) => {
  const s = m as THREE.MeshPhysicalMaterial;
  return `${s.color?.getHex()}|${s.emissive?.getHex()}|${s.emissiveIntensity}|${s.opacity}|${s.roughness}|${s.metalness}|${s.visible}|${s.map?.uuid}|${s.normalMap?.uuid}|${s.roughnessMap?.uuid}|${s.bumpMap?.uuid}`;
};

type Batches = {
  root: THREE.Group;
  list: Set<StaticBatch>;
  of: Map<THREE.Object3D, StaticBatch>;
  shapes: Map<THREE.Mesh, { geometry: THREE.BufferGeometry; material: unknown }>;
  /** Couleurs et réglages des originaux au moment du regroupement. */
  numbers: Map<THREE.Mesh, string>;
  sources: THREE.Mesh[];
};

function createState() {
  return {
    watch: createSceneWatch(),
    restless: new WeakSet<THREE.Object3D>(),
    moves: new WeakMap<THREE.Object3D, number>(),
    frames: 0,
    still: 0,
    stillFrames: 0,
    need: STILL_S,
    shadowAge: 0,
    shadowLate: false,
    job: null as ReturnType<typeof buildStaticBatches> | null,
    batches: null as Batches | null,
    complete: false,
    slice: 0,
  };
}

type EconomyState = ReturnType<typeof createState>;

/** Avance le regroupement jusqu'à l'heure donnée ; vrai quand il est terminé et en place. */
function advanceBatches(s: EconomyState, scene: THREE.Scene, tolerance: number, until: number): boolean {
  s.job ??= buildStaticBatches(
    (s.watch.last.objects as THREE.Mesh[]).filter((o) => o.isMesh && !s.restless.has(o) && !s.batches?.of.has(o)),
    tolerance,
  );
  let step = s.job.next();
  while (!step.done && performance.now() < until) step = s.job.next();
  if (!step.done) return false;
  s.job = null;
  s.complete = true;
  if (step.value.length === 0) return true;
  const all = (s.batches ??= { root: new THREE.Group(), list: new Set(), of: new Map(), shapes: new Map(), numbers: new Map(), sources: [] });
  all.root.name = 'regroupements';
  all.root.userData.economyRoot = true;
  const replaced = new Set<THREE.BufferGeometry>();
  for (const one of step.value) {
    all.list.add(one);
    all.root.add(one.drawn);
    for (const mesh of one.sources) {
      all.of.set(mesh, one);
      all.shapes.set(mesh, { geometry: mesh.geometry, material: mesh.material });
      all.numbers.set(mesh, materialNumbers(mesh.material as THREE.Material));
      mesh.layers.set(BATCHED_LAYER);
      replaced.add(mesh.geometry);
    }
  }
  all.sources = [...all.of.keys()] as THREE.Mesh[];
  // Les originaux ne sont plus dessinés : leur copie sur la carte graphique est libérée.
  replaced.forEach((g) => g.dispose());
  if (!all.root.parent) scene.add(all.root);
  return true;
}

function releaseBatch(batches: Batches, batch: StaticBatch) {
  batch.release();
  batches.list.delete(batch);
  for (const mesh of batch.sources) {
    batches.of.delete(mesh);
    batches.numbers.delete(mesh);
    batches.shapes.delete(mesh);
  }
}

function releaseAll(batches: Batches | null | undefined) {
  if (!batches) return;
  for (const batch of [...batches.list]) releaseBatch(batches, batch);
  batches.root.removeFromParent();
}

/**
 * Allège le dessin sans changer l'image :
 * - les ombres ne sont redessinées que si un objet qui en porte a bougé, au plus une image sur
 *   `shadowEvery` tant qu'il bouge ;
 * - seules les lampes les plus utiles éclairent (`maxLamps`) ;
 * - en lecture seule (`batch`), les objets fixes de même matériau sont dessinés ensemble, avec des
 *   formes simplifiées à `tolerance` mètres près ;
 * - les matériaux sont préparés en arrière-plan avant la première image (`onReady`), au lieu de
 *   figer la page plusieurs secondes.
 * À placer en dernier dans la scène.
 */
export function SceneEconomy({ maxLamps, batch, tolerance, shadowEvery, offscreen, onReady }: {
  maxLamps: number;
  batch: boolean;
  tolerance: number;
  shadowEvery: number;
  /** La scène passe par des effets d'écran (les matériaux y sont préparés différemment). */
  offscreen: boolean;
  onReady: () => void;
}) {
  const get = useThree((s) => s.get);
  const onReadyRef = useRef(onReady);
  useLayoutEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  const state = useRef<EconomyState | null>(null);
  const shapesReady = useRef(false);

  useEffect(() => {
    if (!batch) return;
    void loadSimplifier().finally(() => {
      shapesReady.current = true;
    });
  }, [batch]);

  useEffect(() => {
    const { gl, scene, camera, raycaster } = get();
    raycaster.layers.enable(BATCHED_LAYER);
    limitPointLights(scene, maxLamps);

    let timer = 0;
    let over = false;
    const finish = () => {
      if (over) return;
      over = true;
      onReadyRef.current();
    };
    // Pendant que la carte graphique prépare les matériaux, les objets fixes sont déjà regroupés :
    // la première image est légère et les formes d'origine ne sont jamais envoyées.
    let scanned = false;
    let grouped = false;
    const prepareShapes = () => {
      if (grouped || !shapesReady.current) return grouped;
      const s = (state.current ??= createState());
      if (!scanned) {
        scene.updateMatrixWorld(true);
        s.watch.scan(scene);
        scanned = true;
      }
      try {
        grouped = advanceBatches(s, scene, tolerance, performance.now() + WARM_UP_SLICE_MS);
      } catch {
        // Forme inattendue : la salle s'affiche telle quelle.
        s.job = null;
        s.complete = true;
        grouped = true;
      }
      return grouped;
    };
    const target = offscreen ? new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }) : null;
    try {
      const previous = gl.getRenderTarget();
      gl.setRenderTarget(target);
      const waiting = [...gl.compile(scene, camera)];
      gl.setRenderTarget(previous);
      const deadline = performance.now() + WARM_UP_MAX_MS;
      const poll = () => {
        const pending = waiting.some((m) => {
          const program = (gl.properties.get(m) as { currentProgram?: { isReady?: () => boolean } }).currentProgram;
          return program?.isReady ? !program.isReady() : false;
        });
        const late = performance.now() > deadline;
        const shaped = !batch || late || prepareShapes();
        if ((!pending && shaped) || late) finish();
        else timer = window.setTimeout(poll, shaped ? 30 : 0);
      };
      poll();
    } catch {
      // Préparation impossible : les matériaux se prépareront à la première image, comme avant.
      finish();
    } finally {
      target?.dispose();
    }
    return () => {
      over = true;
      window.clearTimeout(timer);
    };
    // Une seule préparation, à l'arrivée de la scène.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [get]);

  useEffect(() => {
    limitPointLights(get().scene, maxLamps);
  }, [get, maxLamps]);

  useEffect(() => {
    const { gl } = get();
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    return () => {
      gl.shadowMap.autoUpdate = true;
      releaseAll(state.current?.batches);
      state.current = null;
    };
  }, [get]);

  useEffect(() => {
    if (batch) return;
    const s = state.current;
    releaseAll(s?.batches);
    if (s) {
      s.batches = null;
      s.job = null;
    }
  }, [batch]);

  useFrame(({ gl, scene }, delta) => {
    const s = (state.current ??= createState());
    s.frames += 1;
    const { structural, moved } = s.watch.scan(scene);
    if (structural) limitPointLights(scene, maxLamps);

    s.shadowAge += 1;
    s.shadowLate ||= moved.some((o) => o.castShadow || (o as THREE.Light).isLight);
    if (structural || (s.shadowLate && s.shadowAge >= shadowEvery) || s.shadowAge >= SHADOW_REFRESH_FRAMES) {
      gl.shadowMap.needsUpdate = true;
      s.shadowAge = 0;
      s.shadowLate = false;
    }

    if (!batch) return;

    let settledMove = false;
    for (const o of moved) {
      if (s.restless.has(o)) continue;
      settledMove = true;
      const times = (s.moves.get(o) ?? 0) + 1;
      s.moves.set(o, times);
      if ((s.frames > SETTLING_FRAMES && (s.complete || s.job)) || times >= RESTLESS_MOVES) s.restless.add(o);
    }

    const { batches } = s;
    if (batches) {
      const broken = new Set<StaticBatch>();
      for (const o of moved) {
        const hit = batches.of.get(o);
        if (hit) broken.add(hit);
      }
      if (structural) {
        const present = new Map<StaticBatch, number>();
        s.watch.last.objects.forEach((o) => {
          const its = batches.of.get(o);
          if (!its) return;
          const mesh = o as THREE.Mesh;
          const known = batches.shapes.get(mesh);
          if (known?.geometry === mesh.geometry && known.material === mesh.material) present.set(its, (present.get(its) ?? 0) + 1);
        });
        for (const one of batches.list) if (present.get(one) !== one.sources.length) broken.add(one);
        // Nouvel objet : dessiné seul, puis fondu au prochain calme.
        s.complete = false;
      }
      s.slice = (s.slice + 1) % MATERIAL_SLICES;
      for (let i = s.slice; i < batches.sources.length; i += MATERIAL_SLICES) {
        const mesh = batches.sources[i];
        const its = batches.of.get(mesh);
        if (!its || materialNumbers(mesh.material as THREE.Material) === batches.numbers.get(mesh)) continue;
        s.restless.add(mesh);
        broken.add(its);
      }
      if (broken.size > 0) {
        for (const one of broken) releaseBatch(batches, one);
        batches.sources = [...batches.of.keys()] as THREE.Mesh[];
        s.job = null;
        s.complete = false;
        s.still = 0;
        // Une scène qui change sans cesse n'est pas regroupée en boucle.
        if (s.frames > SETTLING_FRAMES) s.need = Math.min(MAX_STILL_S, s.need * 2);
        gl.shadowMap.needsUpdate = true;
      }
    }

    if (structural || settledMove) {
      s.still = 0;
      s.stillFrames = 0;
      s.job = null;
    } else {
      s.still += delta;
      s.stillFrames += 1;
    }
    if (s.complete || !shapesReady.current || s.still < s.need || s.stillFrames < MIN_STILL_FRAMES) return;

    advanceBatches(s, scene, tolerance, performance.now() + Math.min(SLICE_MS.max, Math.max(SLICE_MS.min, delta * 250)));
  }, -1000);

  return null;
}
