'use client';

import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { Html } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { pickSceneLabels, sceneLabelScale, type SceneLabelBox, type ScreenRect } from '@/lib/roomSceneLabels';
import { wallBlocksSight, wallHidesRoom, type WallScreen } from '@/lib/roomSeeThroughWalls';

interface LabelEntry {
  anchor: RefObject<THREE.Group | null>;
  box: RefObject<HTMLDivElement | null>;
  priority: number;
  shown: boolean;
}

const labelsByScene = new WeakMap<THREE.Object3D, Set<LabelEntry>>();

/** Étiquette d’un objet : taille d’écran fixe, masquée si elle en gêne une plus importante. */
export function SceneLabel({ position, priority = 0, children }: {
  position: [number, number, number];
  priority?: number;
  children: ReactNode;
}) {
  const scene = useThree((state) => state.scene);
  const anchor = useRef<THREE.Group>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const labels = labelsByScene.get(scene) ?? new Set<LabelEntry>();
    labelsByScene.set(scene, labels);
    const entry: LabelEntry = { anchor, box, priority, shown: false };
    labels.add(entry);
    return () => { labels.delete(entry); };
  }, [scene, priority]);

  return (
    <group ref={anchor} position={position}>
      <Html zIndexRange={[20, 0]} center style={{ pointerEvents: 'none' }}>
        {/* Invisible jusqu’au premier tri : sinon toutes les étiquettes apparaissent d’un coup, empilées. */}
        <div ref={box} data-scene-label="" className="opacity-0 transition-opacity duration-150 motion-reduce:transition-none">
          {children}
        </div>
      </Html>
    </group>
  );
}

/** Barres posées sur la vue : une étiquette n’a pas à passer dessous. */
const BAR_SELECTOR = '[data-scene-bar], [data-scene-aside], [data-tour="selection-bar"]';
const BARS_EVERY_MS = 400;

/** À poser une fois dans la scène : décide à chaque image quelles étiquettes se voient. */
export function SceneLabelSorter({ walls = [], openWalls = false }: { walls?: WallScreen[]; openWalls?: boolean }) {
  const scene = useThree((state) => state.scene);
  const gl = useThree((state) => state.gl);
  const bars = useRef<{ at: number; rects: ScreenRect[] }>({ at: -Infinity, rects: [] });
  const point = useRef(new THREE.Vector3());

  useFrame(({ camera, size }) => {
    const labels = labelsByScene.get(scene);
    if (!labels?.size) return;
    const now = performance.now();
    if (now - bars.current.at > BARS_EVERY_MS) {
      const view = gl.domElement.getBoundingClientRect();
      bars.current = {
        at: now,
        rects: Array.from(document.querySelectorAll(BAR_SELECTOR), (bar) => bar.getBoundingClientRect())
          .filter((r) => r.width > 0 && r.left < view.right && r.right > view.left && r.top < view.bottom && r.bottom > view.top)
          .map((r) => ({ left: r.left - view.left, right: r.right - view.left, top: r.top - view.top, bottom: r.bottom - view.top })),
      };
    }

    // Un objet caché par un mur garde son étiquette pour lui.
    const solid = walls.filter((wall) => !openWalls || !wallHidesRoom(wall, camera.position));
    const entries: LabelEntry[] = [];
    const boxes: SceneLabelBox[] = [];
    for (const entry of labels) {
      const node = entry.box.current;
      const anchor = entry.anchor.current;
      if (!node || !anchor || node.offsetWidth === 0) continue;
      if (!inView(anchor)) {
        setShown(entry, node, false);
        continue;
      }
      anchor.getWorldPosition(point.current);
      const distance = point.current.distanceTo(camera.position);
      const covered = solid.some((wall) => wallBlocksSight(wall, camera.position, point.current));
      point.current.project(camera);
      const hidden = covered || point.current.z > 1;
      const scale = sceneLabelScale(distance);
      const x = (point.current.x * 0.5 + 0.5) * size.width;
      const y = (0.5 - point.current.y * 0.5) * size.height;
      if (hidden || x < 0 || x > size.width || y < 0 || y > size.height) {
        setShown(entry, node, false);
        continue;
      }
      node.style.transform = `scale(${scale.toFixed(3)})`;
      entries.push(entry);
      boxes.push({ x, y, w: node.offsetWidth * scale, h: node.offsetHeight * scale, distance, priority: entry.priority, shown: entry.shown });
    }
    const visible = pickSceneLabels(boxes, bars.current.rects);
    entries.forEach((entry, index) => setShown(entry, entry.box.current!, visible.has(index)));
  });

  return null;
}

/** Une étiquette (en HTML) ne s’efface pas d’elle-même avec l’objet qui la porte. */
function inView(node: THREE.Object3D): boolean {
  for (let at: THREE.Object3D | null = node; at; at = at.parent) if (!at.visible) return false;
  return true;
}

function setShown(entry: LabelEntry, node: HTMLDivElement, shown: boolean) {
  entry.shown = shown;
  const opacity = shown ? '1' : '0';
  if (node.style.opacity !== opacity) node.style.opacity = opacity;
}
