'use client';

import { createContext, useEffect, useMemo } from 'react';
import * as THREE from 'three';

/** Puissance des guirlandes selon l'heure : discrètes de jour, elles éclairent vraiment les tables la nuit. */
/** Zéro : la vue 3D éclaire elle-même la salle avec ses guirlandes (`RoomLightRig`). */
export const StringLightPowerContext = createContext(1);

// Grain d'un demi-niveau : sans lui, le dégradé se lit en bandes sur les grands aplats de ciel.
const DITHER = `
            gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;`;

// Toujours au plus loin (z = w), centrée sur la caméra.
const DOME_VERTEX = `
  varying vec3 vDir;
  void main() {
    vDir = position;
    vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
    gl_Position = p.xyww;
  }`;

function SkyDome({ material }: { material: THREE.ShaderMaterial }) {
  useEffect(() => () => material.dispose(), [material]);
  return (
    <mesh material={material} renderOrder={-10} frustumCulled={false} raycast={() => null}>
      <sphereGeometry args={[10, 32, 20]} />
    </mesh>
  );
}

/** Voûte nocturne : bleu profond au zénith, plus claire vers l'horizon, au lieu d'un fond noir uni. */
export function NightSky({ top, horizon }: { top: string; horizon: string }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { uTop: { value: new THREE.Color(top) }, uHorizon: { value: new THREE.Color(horizon) } },
        vertexShader: DOME_VERTEX,
        fragmentShader: `
          uniform vec3 uTop;
          uniform vec3 uHorizon;
          varying vec3 vDir;
          void main() {
            float h = max(normalize(vDir).y, 0.0);
            gl_FragColor = vec4(mix(uHorizon, uTop, pow(h, 0.45)), 1.0);
            #include <colorspace_fragment>${DITHER}
          }`,
      }),
    [top, horizon],
  );
  return <SkyDome material={material} />;
}

/**
 * Ciel du soir : bleu au zénith, horizon pêche, embrasé du côté du soleil et plus froid à l'opposé.
 * Le ciel physique, réglé pour le jour, donnait un gris uniforme avec un soleil aussi bas.
 */
export function TwilightSky({ top, horizon, mist, sun, haze }: { top: string; horizon: string; mist: string; sun: [number, number, number]; haze: number }) {
  const [sx, sy, sz] = sun;
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          uTop: { value: new THREE.Color(top) },
          uHorizon: { value: new THREE.Color(horizon) },
          uGlow: { value: new THREE.Color('#ff9a4d') },
          uCool: { value: new THREE.Color('#a3a5bd') },
          uMist: { value: new THREE.Color(mist) },
          uSun: { value: new THREE.Vector3(sx, sy, sz).normalize() },
          uHaze: { value: haze },
        },
        vertexShader: DOME_VERTEX,
        fragmentShader: `
          uniform vec3 uTop;
          uniform vec3 uHorizon;
          uniform vec3 uGlow;
          uniform vec3 uCool;
          uniform vec3 uMist;
          uniform vec3 uSun;
          uniform float uHaze;
          varying vec3 vDir;
          void main() {
            vec3 d = normalize(vDir);
            float h = max(d.y, 0.0);
            // De 0 (dos au soleil) à 1 (face au soleil), à l'horizontale.
            float side = 0.5 + 0.5 * dot(normalize(d.xz + 1e-5), normalize(uSun.xz + 1e-5));
            vec3 low = mix(uCool, uHorizon, smoothstep(0.0, 0.6, side));
            low = mix(low, uGlow, 0.7 * smoothstep(0.7, 1.0, side));
            // La brume épaissit la bande claire de l'horizon.
            vec3 col = mix(low, uTop, smoothstep(0.0, 0.62 + 0.6 * uHaze, pow(h, 0.7)));
            float sun = max(dot(d, uSun), 0.0);
            col += vec3(1.0, 0.62, 0.32) * (0.35 * pow(sun, 24.0) + 0.5 * pow(sun, 220.0));
            // Au ras du sol, le ciel rejoint la brume qui voile le terrain : pas de trait à l'horizon.
            col = mix(uMist, col, smoothstep(-0.01, 0.06 + 0.1 * uHaze, d.y));
            gl_FragColor = vec4(col, 1.0);
            #include <colorspace_fragment>${DITHER}
          }`,
      }),
    [top, horizon, mist, sx, sy, sz, haze],
  );
  return <SkyDome material={material} />;
}
