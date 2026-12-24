'use client';

/**
 * Le dehors vu par les fenêtres d'une salle fermée : ciel, lointains et pelouse, peints une fois
 * dans un panorama puis lus selon la direction du regard. Le paysage reste donc à l'infini et
 * glisse derrière la vitre quand on se déplace, pour un seul rectangle par ouverture.
 * Le rectangle ne se voit que depuis la pièce.
 */

import { createContext, useMemo } from 'react';
import * as THREE from 'three';
import { seededRandom } from '@/lib/roomOutdoorUtils';
import type { WindowViewMood } from '@/lib/roomWindowView';

export type WindowViewSetting = { mood: WindowViewMood; walls: Array<{ x0: number; z0: number; x1: number; z1: number }> };

export const WindowViewContext = createContext<WindowViewSetting | null>(null);

const MOODS: Record<WindowViewMood, { sky: string[]; cloud: string; far: string; mid: string; near: string; grass: string[]; gain: number }> = {
  day: { sky: ['#6ea6d8', '#a9cdea', '#e8f3fa'], cloud: '255,255,255', far: '#a9bfcb', mid: '#8aa886', near: '#7a9a63', grass: ['#a4bd7c', '#7f9f5b'], gain: 1.25 },
  golden: { sky: ['#8fb0cf', '#d5dbd8', '#fbe6c0'], cloud: '255,240,214', far: '#c3b9a8', mid: '#b9b48c', near: '#98a062', grass: ['#c4bc78', '#96954f'], gain: 1.2 },
  dim: { sky: ['#5d6d80', '#7b8794', '#a3a8ab'], cloud: '190,196,202', far: '#707a80', mid: '#59645a', near: '#414c3c', grass: ['#5f6a50', '#4a543e'], gain: 0.4 },
};

const W = 2048;
const H = 512;
const cache = new Map<WindowViewMood, THREE.ShaderMaterial>();

/** Panorama : 360° en largeur, −45° à +45° en hauteur, horizon au milieu. Se referme sur lui-même. */
function paintPanorama(mood: WindowViewMood): THREE.CanvasTexture {
  const m = MOODS[mood];
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d')!;
  const horizon = H / 2;
  const sky = c.createLinearGradient(0, 0, 0, horizon);
  m.sky.forEach((color, i) => sky.addColorStop(i / (m.sky.length - 1), color));
  c.fillStyle = sky;
  c.fillRect(0, 0, W, horizon + 2);
  const grass = c.createLinearGradient(0, horizon, 0, H);
  grass.addColorStop(0, m.grass[0]);
  grass.addColorStop(1, m.grass[1]);
  c.fillStyle = grass;
  c.fillRect(0, horizon, W, H);
  const rand = seededRandom(7);
  /** Dessine aussi de l'autre côté du raccord. */
  const wrap = (x: number, r: number, draw: (x: number) => void) => {
    draw(x);
    if (x < r) draw(x + W);
    if (x > W - r) draw(x - W);
  };
  for (let i = 0; i < 26; i += 1) {
    const cx = rand() * W;
    const cy = horizon * (0.12 + rand() * 0.62);
    const size = 26 + rand() * 46;
    for (let k = 0; k < 9; k += 1) {
      const r = size * (0.35 + rand() * 0.5);
      wrap(cx + (rand() - 0.5) * size * 3.4, r, (x) => {
        const y = cy + (rand() - 0.5) * size * 0.5;
        const g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(${m.cloud},0.34)`);
        g.addColorStop(1, `rgba(${m.cloud},0)`);
        c.fillStyle = g;
        c.fillRect(x - r, y - r, r * 2, r * 2);
      });
    }
  }
  // Collines : somme de sinus à nombre entier de périodes, donc sans raccord visible.
  const ridge = (color: string, base: number, amp: number, k: number[]) => {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, horizon + 4);
    for (let x = 0; x <= W; x += 8) {
      const a = (x / W) * Math.PI * 2;
      c.lineTo(x, horizon - base - amp * (Math.sin(a * k[0]) * 0.6 + Math.sin(a * k[1] + 1.7) * 0.4));
    }
    c.lineTo(W, horizon + 4);
    c.fill();
  };
  ridge(m.far, 9, 4, [3, 8]);
  // Rideaux d'arbres : houppiers serrés, clairs au sommet, sombres au pied.
  const trees = (color: string, count: number, min: number, max: number, foot: number) => {
    const tint = new THREE.Color(color);
    for (let i = 0; i < count; i += 1) {
      const x0 = ((i + rand() * 0.9) / count) * W;
      const h = min + rand() * (max - min);
      const shade = 0.86 + rand() * 0.26;
      for (let k = 0; k < 7; k += 1) {
        const r = h * (0.22 + rand() * 0.14);
        const y = horizon + foot - h * (0.24 + (k / 7) * 0.62);
        const light = shade * (0.8 + (k / 7) * 0.32);
        c.fillStyle = `#${tint.clone().multiplyScalar(light).getHexString()}`;
        wrap(x0 + (rand() - 0.5) * h * 0.55, r, (x) => {
          c.beginPath();
          c.arc(x, y, r, 0, Math.PI * 2);
          c.fill();
        });
      }
    }
  };
  trees(m.mid, 260, 8, 17, 2);
  trees(m.near, 60, 16, 38, 7);
  // Ombre portée sous les arbres proches.
  const under = c.createLinearGradient(0, horizon + 6, 0, horizon + 34);
  under.addColorStop(0, 'rgba(30,40,20,0.35)');
  under.addColorStop(1, 'rgba(30,40,20,0)');
  c.fillStyle = under;
  c.fillRect(0, horizon + 6, W, 28);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function windowViewMaterial(mood: WindowViewMood): THREE.ShaderMaterial {
  let mat = cache.get(mood);
  if (!mat) {
    mat = new THREE.ShaderMaterial({
      uniforms: { panorama: { value: paintPanorama(mood) }, gain: { value: MOODS[mood].gain } },
      vertexShader: `
        varying vec3 vWorld;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vWorld = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `
        uniform sampler2D panorama;
        uniform float gain;
        varying vec3 vWorld;
        void main() {
          vec3 d = normalize(vWorld - cameraPosition);
          float u = atan(d.z, d.x) / 6.2831853;
          float v = clamp(asin(clamp(d.y, -1.0, 1.0)) / 1.5707963 + 0.5, 0.004, 0.996);
          // Niveau de détail fixe : le raccord de l'angle ne produit pas de ligne, et le lointain reste un peu flou.
          gl_FragColor = vec4(textureLod(panorama, vec2(u, v), 0.6).rgb * gain, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    cache.set(mood, mat);
  }
  return mat;
}

/** Rectangle de vue de `w` × `h`, tourné vers +Z. Matière partagée entre toutes les fenêtres. */
export function WindowViewPanel({ mood, w, h }: { mood: WindowViewMood; w: number; h: number }) {
  const material = useMemo(() => windowViewMaterial(mood), [mood]);
  return (
    <mesh material={material} dispose={null}>
      <planeGeometry args={[w, h]} />
    </mesh>
  );
}
