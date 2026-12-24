'use client';

import { createContext, useEffect, useMemo } from 'react';
import * as THREE from 'three';

/** Puissance des guirlandes selon l'heure : discrètes de jour, elles éclairent vraiment les tables la nuit. */
export const StringLightPowerContext = createContext(1);

/** Voûte nocturne : bleu profond au zénith, plus claire vers l'horizon, au lieu d'un fond noir uni. */
export function NightSky({ top, horizon }: { top: string; horizon: string }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { uTop: { value: new THREE.Color(top) }, uHorizon: { value: new THREE.Color(horizon) } },
        // Toujours au plus loin (z = w), centrée sur la caméra.
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = position;
            vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
            gl_Position = p.xyww;
          }`,
        fragmentShader: `
          uniform vec3 uTop;
          uniform vec3 uHorizon;
          varying vec3 vDir;
          void main() {
            float h = max(normalize(vDir).y, 0.0);
            gl_FragColor = vec4(mix(uHorizon, uTop, pow(h, 0.45)), 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    [top, horizon],
  );
  useEffect(() => () => material.dispose(), [material]);
  return (
    <mesh material={material} renderOrder={-10} frustumCulled={false} raycast={() => null}>
      <sphereGeometry args={[10, 24, 16]} />
    </mesh>
  );
}
