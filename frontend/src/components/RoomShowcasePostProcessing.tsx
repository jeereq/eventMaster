'use client';

import { Bloom, EffectComposer, N8AO, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import type { ScenicLightSettings } from '@/lib/roomRenderQuality';

type RoomShowcasePostProcessingProps = {
  lighting: ScenicLightSettings;
  /**
   * `standard` : occlusion ambiante (demi-résolution, qualité « performance ») + SMAA.
   * `showcase` : chaîne complète.
   */
  variant?: 'standard' | 'showcase';
  /** Standard sur ordinateur : halo doux autour des lampes seulement (murs et nappes n'en ont pas). */
  glow?: boolean;
  /** Faux sur un ordinateur trop lent : la chaîne reste (mêmes matériaux), sans son étape la plus lourde. */
  occlusion?: boolean;
};

/**
 * Par défaut, l'occlusion redessine deux fois toute la salle pour épargner les verres et les voiles :
 * la moitié du temps de calcul, pour une différence qui ne se voit pas.
 */
function skipTransparencyPasses(pass: { autoDetectTransparency?: boolean; configuration?: { transparencyAware?: boolean } } | null) {
  if (!pass?.configuration) return;
  pass.autoDetectTransparency = false;
  pass.configuration.transparencyAware = false;
}

/**
 * Rendu vitrine : occlusion ambiante, bloom et vignette légers
 * calibrés selon l’ambiance, puis anti-crénelage (le composeur coupe le MSAA).
 *
 * Le composeur désactive la tonalité du moteur (`gl.toneMapping`) : sans l'effet `ToneMapping`
 * de la chaîne, ni la tonalité ni l'exposition ne s'appliquent et les blancs sont écrêtés.
 * Garder le même mode que le Canvas (Neutral). L'exposition vient de `gl.toneMappingExposure`.
 */
export default function RoomShowcasePostProcessing({ lighting, variant = 'showcase', glow = false, occlusion = true }: RoomShowcasePostProcessingProps) {
  const bloomIntensity =
    lighting.preset === 'night' ? 0.9
      : lighting.preset === 'dusk' ? 0.58
        : lighting.preset === 'banquet' ? 0.42
          : lighting.preset === 'tent' ? 0.35
            : 0.22;

  const bloomThreshold =
    lighting.preset === 'night' ? 0.72
      : lighting.preset === 'day' ? 0.9
        : lighting.preset === 'banquet' ? 0.78
          : 0.82;

  const vignetteDarkness =
    lighting.preset === 'night' ? 0.74
      : lighting.preset === 'dusk' ? 0.6
        : 0.45;

  // Occlusion ambiante : assombrit les coins, le dessous des tables et le pied des
  // chaises, là où la lumière indirecte n’arrive pas. Rayon en mètres (échelle d’une salle).
  const aoIntensity = lighting.preset === 'night' ? 3 : lighting.preset === 'day' ? 4 : 3.5;

  if (variant === 'standard') {
    return (
      <EffectComposer multisampling={0}>
        {occlusion ? <N8AO ref={skipTransparencyPasses} aoRadius={0.45} distanceFalloff={1} intensity={aoIntensity * 0.85} quality="performance" halfRes depthAwareUpsampling /> : <></>}
        {glow ? <Bloom intensity={bloomIntensity * 0.6} luminanceThreshold={1.1} luminanceSmoothing={0.25} mipmapBlur /> : <></>}
        <ToneMapping mode={ToneMappingMode.NEUTRAL} />
        <SMAA />
      </EffectComposer>
    );
  }

  return (
    <EffectComposer multisampling={0}>
      <N8AO ref={skipTransparencyPasses} aoRadius={0.5} distanceFalloff={1} intensity={aoIntensity} quality="medium" halfRes depthAwareUpsampling />
      <Bloom
        intensity={bloomIntensity}
        luminanceThreshold={bloomThreshold}
        luminanceSmoothing={0.38}
        mipmapBlur
      />
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <Vignette eskil={false} offset={0.32} darkness={vignetteDarkness} />
      <SMAA />
    </EffectComposer>
  );
}
