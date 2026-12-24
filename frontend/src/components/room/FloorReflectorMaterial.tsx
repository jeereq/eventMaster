'use client';

import { useEffect, useMemo, useRef, type ComponentType } from 'react';
import * as THREE from 'three';
import { extend, useFrame, useThree, type ThreeElements } from '@react-three/fiber';
import { BlurPass } from '@react-three/drei/materials/BlurPass';
import { MeshReflectorMaterial as ReflectorMaterialImpl } from '@react-three/drei/materials/MeshReflectorMaterial';

const DREI_MIX = 'diffuseColor.rgb = diffuseColor.rgb * ((1.0 - min(1.0, mirror)) + newMerge.rgb * mixStrength);';

/**
 * drei multiplie la couleur du sol par le reflet : un marbre clair vire au blanc. Ici le reflet
 * s'ajoute comme sur un vrai sol verni, faible quand on regarde à ses pieds et fort au loin (Fresnel).
 */
class FresnelReflectorMaterial extends ReflectorMaterialImpl {
  onBeforeCompile(shader: { fragmentShader: string }) {
    super.onBeforeCompile(shader);
    shader.fragmentShader = shader.fragmentShader.replace(DREI_MIX, `
      float grazing = pow( 1.0 - clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 ), 5.0 );
      float reflectance = min( 0.85, mix( 0.04, 1.0, grazing ) * ( 1.0 - 0.7 * reflectorRoughnessFactor ) * mixStrength );
      diffuseColor.rgb *= 1.0 - reflectance;
      totalEmissiveRadiance += max( newMerge.rgb, vec3( 0.0 ) ) * reflectance;
    `);
  }
}

extend({ FloorReflectorMaterialImpl: FresnelReflectorMaterial });
/** Élément react-three-fiber enregistré par `extend` ci-dessus. */
const ReflectorMaterial = 'floorReflectorMaterialImpl' as unknown as ComponentType<Record<string, unknown>>;

type FloorReflectorMaterialProps = Omit<ThreeElements['meshStandardMaterial'], 'ref' | 'args'> & {
  resolution?: number;
  blur?: [number, number];
  mixBlur?: number;
  mixStrength?: number;
  mixContrast?: number;
  depthScale?: number;
  minDepthThreshold?: number;
  maxDepthThreshold?: number;
  /** Le reflet est redessiné une image sur N, selon que la caméra bouge ou non. */
  every?: { moving: number; still: number };
};

/**
 * Sol réfléchissant : même principe que `MeshReflectorMaterial` de drei, mais la salle n'est pas
 * redessinée dans le sol à chaque image. Entre deux mises à jour, le reflet reste calé sur la
 * salle (la matrice de projection est gelée avec l'image), seul son point de vue a un léger retard.
 */
export function FloorReflectorMaterial({
  resolution = 1024,
  blur: [blurX, blurY] = [250, 80],
  mixBlur = 2.5,
  mixStrength = 1.9,
  mixContrast = 1,
  depthScale = 0.8,
  minDepthThreshold = 0.35,
  maxDepthThreshold = 1.3,
  every = { moving: 1, still: 1 },
  ...props
}: FloorReflectorMaterialProps) {
  const renderer = useThree((s) => s.gl);
  const materialRef = useRef<ReflectorMaterialImpl & { __r3f?: { parent?: { object?: THREE.Object3D } } }>(null);

  const pass = useMemo<ReflectionPass>(() => {
    const params = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: THREE.HalfFloatType } as const;
    const source = new THREE.WebGLRenderTarget(resolution, resolution, params);
    source.depthTexture = new THREE.DepthTexture(resolution, resolution, THREE.UnsignedShortType);
    source.depthTexture.format = THREE.DepthFormat;
    const blurred = new THREE.WebGLRenderTarget(resolution, resolution, params);
    const blurPass = new BlurPass({
      gl: renderer, resolution, width: blurX, height: blurY, minDepthThreshold, maxDepthThreshold, depthScale, depthToBlurRatioBias: 0.25,
    });
    return { source, blurred, blurPass, textureMatrix: new THREE.Matrix4(), camera: new THREE.PerspectiveCamera() };
  }, [renderer, resolution, blurX, blurY, minDepthThreshold, maxDepthThreshold, depthScale]);

  useEffect(() => () => {
    pass.source.depthTexture?.dispose();
    pass.source.dispose();
    pass.blurred.dispose();
    pass.blurPass.renderTargetA.dispose();
    pass.blurPass.renderTargetB.dispose();
    pass.blurPass.convolutionMaterial.dispose();
    pass.blurPass.screen.geometry.dispose();
  }, [pass]);

  const state = useRef({ wait: 0, drawnFor: null as unknown, view: new THREE.Matrix4() });

  useFrame(({ gl, camera, scene }) => {
    const floor = materialRef.current?.__r3f?.parent?.object;
    if (!floor) return;
    const st = state.current;
    camera.updateMatrixWorld();
    const moved = !st.view.equals(camera.matrixWorld);
    st.wait += 1;
    if (st.drawnFor === pass && st.wait < (moved ? every.moving : every.still)) return;
    if (!aimMirrorCamera(floor, camera, pass.camera, pass.textureMatrix)) return;
    st.wait = 0;
    st.drawnFor = pass;
    st.view.copy(camera.matrixWorld);

    drawReflection(gl, scene, floor, pass);
  });

  return (
    <ReflectorMaterial
      ref={materialRef}
      attach="material"
      defines-USE_BLUR=""
      defines-USE_DEPTH=""
      hasBlur
      mirror={0}
      textureMatrix={pass.textureMatrix}
      tDiffuse={pass.source.texture}
      tDepth={pass.source.depthTexture}
      tDiffuseBlur={pass.blurred.texture}
      mixBlur={mixBlur}
      mixStrength={mixStrength}
      mixContrast={mixContrast}
      depthScale={depthScale}
      minDepthThreshold={minDepthThreshold}
      maxDepthThreshold={maxDepthThreshold}
      depthToBlurRatioBias={0.25}
      {...props}
    />
  );
}

type ReflectionPass = {
  source: THREE.WebGLRenderTarget;
  blurred: THREE.WebGLRenderTarget;
  blurPass: BlurPass;
  textureMatrix: THREE.Matrix4;
  camera: THREE.PerspectiveCamera;
};

/** Dessine la salle vue depuis la caméra miroir (sans le sol), puis sa version floutée. */
function drawReflection(gl: THREE.WebGLRenderer, scene: THREE.Scene, floor: THREE.Object3D, pass: ReflectionPass) {
  const target = gl.getRenderTarget();
  const xr = gl.xr.enabled;
  const shadows = gl.shadowMap.autoUpdate;
  floor.visible = false;
  gl.xr.enabled = false;
  gl.shadowMap.autoUpdate = false;
  gl.setRenderTarget(pass.source);
  gl.state.buffers.depth.setMask(true);
  if (!gl.autoClear) gl.clear();
  gl.render(scene, pass.camera);
  pass.blurPass.render(gl, pass.source, pass.blurred);
  gl.xr.enabled = xr;
  gl.shadowMap.autoUpdate = shadows;
  floor.visible = true;
  gl.setRenderTarget(target);
}

const plane = new THREE.Plane();
const normal = new THREE.Vector3();
const floorPos = new THREE.Vector3();
const eye = new THREE.Vector3();
const rotation = new THREE.Matrix4();
const lookAt = new THREE.Vector3();
const view = new THREE.Vector3();
const aim = new THREE.Vector3();
const clip = new THREE.Vector4();
const q = new THREE.Vector4();

/** Place la caméra miroir sous le sol, plan de coupe sur le sol (même calcul que drei). Faux si on regarde le sol par-dessous. */
function aimMirrorCamera(floor: THREE.Object3D, camera: THREE.Camera, mirror: THREE.PerspectiveCamera, textureMatrix: THREE.Matrix4): boolean {
  floorPos.setFromMatrixPosition(floor.matrixWorld);
  eye.setFromMatrixPosition(camera.matrixWorld);
  rotation.extractRotation(floor.matrixWorld);
  normal.set(0, 0, 1).applyMatrix4(rotation);
  view.subVectors(floorPos, eye);
  if (view.dot(normal) > 0) return false;
  view.reflect(normal).negate().add(floorPos);
  rotation.extractRotation(camera.matrixWorld);
  lookAt.set(0, 0, -1).applyMatrix4(rotation).add(eye);
  aim.subVectors(floorPos, lookAt).reflect(normal).negate().add(floorPos);
  mirror.position.copy(view);
  mirror.up.set(0, 1, 0).applyMatrix4(rotation).reflect(normal);
  mirror.lookAt(aim);
  mirror.far = (camera as THREE.PerspectiveCamera).far;
  mirror.updateMatrixWorld();
  mirror.projectionMatrix.copy(camera.projectionMatrix);
  textureMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  textureMatrix.multiply(mirror.projectionMatrix).multiply(mirror.matrixWorldInverse).multiply(floor.matrixWorld);
  plane.setFromNormalAndCoplanarPoint(normal, floorPos).applyMatrix4(mirror.matrixWorldInverse);
  clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
  const p = mirror.projectionMatrix.elements;
  q.set((Math.sign(clip.x) + p[8]) / p[0], (Math.sign(clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
  clip.multiplyScalar(2 / clip.dot(q));
  p[2] = clip.x;
  p[6] = clip.y;
  p[10] = clip.z + 1;
  p[14] = clip.w;
  return true;
}
