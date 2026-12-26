'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { pickPointLights } from '@/lib/roomRenderLoad';
import { BATCHED_LAYER, buildStaticBatches, type StaticBatches } from './staticBatches';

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

type Snapshot = { objects: THREE.Object3D[]; geometries: unknown[]; materials: unknown[]; numbers: Float64Array; count: number };

const STRIDE = 13;

function limitPointLights(scene: THREE.Scene, max: number): number {
  const lamps: THREE.PointLight[] = [];
  scene.traverse((o) => {
    const lamp = o as THREE.PointLight;
    if (lamp.isPointLight && (lamp.visible || lamp.userData.economyOff)) lamps.push(lamp);
  });
  const kept = pickPointLights(lamps.map((l) => ({ intensity: (l.userData.dimBase as number | undefined) ?? l.intensity, distance: l.distance })), max);
  lamps.forEach((lamp, i) => {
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
  return `${s.color?.getHex()}|${s.emissive?.getHex()}|${s.emissiveIntensity}|${s.opacity}|${s.roughness}|${s.metalness}|${s.visible}|${s.map?.uuid}`;
};

/**
 * Allège le dessin sans changer l'image :
 * - les ombres ne sont redessinées que si un objet qui en porte a bougé ;
 * - seules les lampes les plus utiles éclairent (`maxLamps`) ;
 * - en lecture seule (`batch`), les objets fixes de même matériau sont dessinés ensemble ;
 * - les matériaux sont préparés en arrière-plan avant la première image (`onReady`), au lieu de
 *   figer la page plusieurs secondes.
 * À placer en dernier dans la scène.
 */
export function SceneEconomy({ maxLamps, batch, offscreen, onReady }: {
  maxLamps: number;
  batch: boolean;
  /** La scène passe par des effets d'écran (les matériaux y sont préparés différemment). */
  offscreen: boolean;
  onReady: () => void;
}) {
  const get = useThree((s) => s.get);
  const onReadyRef = useRef(onReady);
  useLayoutEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  const state = useRef<{
    watch: ReturnType<typeof createSceneWatch>;
    restless: WeakSet<THREE.Object3D>;
    moves: WeakMap<THREE.Object3D, number>;
    still: number;
    stillFrames: number;
    need: number;
    shadowAge: number;
    job: ReturnType<typeof buildStaticBatches> | null;
    batches: (StaticBatches & { root: THREE.Group; set: Set<THREE.Object3D>; numbers: string[] }) | null;
    complete: boolean;
    slice: number;
  } | null>(null);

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
        if (pending && performance.now() < deadline) timer = window.setTimeout(poll, 30);
        else finish();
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
      state.current?.batches?.release();
      state.current = null;
    };
  }, [get]);

  useEffect(() => {
    if (batch) return;
    const s = state.current;
    s?.batches?.release();
    if (s) {
      s.batches = null;
      s.job = null;
    }
  }, [batch]);

  useFrame(({ gl, scene }, delta) => {
    const s = (state.current ??= {
      watch: createSceneWatch(), restless: new WeakSet(), moves: new WeakMap(), still: 0, stillFrames: 0, need: STILL_S, shadowAge: 0, job: null, batches: null, complete: false, slice: 0,
    });
    const { structural, moved } = s.watch.scan(scene);
    if (structural) limitPointLights(scene, maxLamps);

    s.shadowAge += 1;
    const shadowMoved = structural || moved.some((o) => o.castShadow || (o as THREE.Light).isLight);
    if (shadowMoved || s.shadowAge >= SHADOW_REFRESH_FRAMES) {
      gl.shadowMap.needsUpdate = true;
      s.shadowAge = 0;
    }

    if (!batch) return;

    const drop = () => {
      s.batches?.release();
      s.batches = null;
      s.complete = false;
      s.still = 0;
      // Une scène qui change sans cesse n'est pas regroupée en boucle.
      s.need = Math.min(MAX_STILL_S, s.need * 2);
      gl.shadowMap.needsUpdate = true;
    };

    let settledMove = false;
    for (const o of moved) {
      if (s.restless.has(o)) continue;
      settledMove = true;
      const times = (s.moves.get(o) ?? 0) + 1;
      s.moves.set(o, times);
      if (s.complete || s.job || times >= RESTLESS_MOVES) s.restless.add(o);
    }

    if (s.batches) {
      const { set, sources, numbers } = s.batches;
      let broken = moved.some((o) => set.has(o));
      if (!broken && structural) {
        let present = 0;
        s.watch.last.objects.forEach((o, i) => {
          if (set.has(o) && s.watch.last.geometries[i] === (o as THREE.Mesh).geometry) present += 1;
        });
        broken = present !== sources.length;
        // Nouvel objet : dessiné seul, puis fondu au prochain calme.
        if (!broken) s.complete = false;
      }
      s.slice = (s.slice + 1) % MATERIAL_SLICES;
      for (let i = s.slice; !broken && i < sources.length; i += MATERIAL_SLICES) {
        if (materialNumbers(sources[i].material as THREE.Material) === numbers[i]) continue;
        s.restless.add(sources[i]);
        broken = true;
      }
      if (broken) drop();
    }

    if (structural || settledMove) {
      s.still = 0;
      s.stillFrames = 0;
      s.job = null;
    } else {
      s.still += delta;
      s.stillFrames += 1;
    }
    if (s.complete || s.still < s.need || s.stillFrames < MIN_STILL_FRAMES) return;

    s.job ??= buildStaticBatches((s.watch.last.objects as THREE.Mesh[]).filter((o) => o.isMesh && !s.restless.has(o) && !s.batches?.set.has(o)));
    const until = performance.now() + Math.min(SLICE_MS.max, Math.max(SLICE_MS.min, delta * 250));
    let step = s.job.next();
    while (!step.done && performance.now() < until) step = s.job.next();
    if (!step.done) return;
    s.job = null;
    s.complete = true;
    const built = step.value;
    if (!built) return;
    built.root.userData.economyRoot = true;
    const previous = s.batches;
    const sources = previous ? [...previous.sources, ...built.sources] : built.sources;
    for (const mesh of built.sources) mesh.layers.set(BATCHED_LAYER);
    // Les originaux ne sont plus dessinés : leur copie sur la carte graphique est libérée.
    new Set(built.sources.map((m) => m.geometry)).forEach((g) => g.dispose());
    scene.add(built.root);
    s.batches = {
      root: built.root,
      sources,
      set: new Set(sources),
      numbers: sources.map((m) => materialNumbers(m.material as THREE.Material)),
      release: () => {
        previous?.release();
        built.release();
      },
    };
  }, -1000);

  return null;
}
