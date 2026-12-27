import type { ScenicLightSettings } from './roomRenderQuality.ts';

type EnvironmentPreset = ScenicLightSettings['environmentPreset'];

/**
 * Panoramas de lumière qui éclairent la salle et se reflètent dans les métaux et les verres
 * (Poly Haven, CC0 : voir `public/lumieres/LICENCES.txt`).
 *
 * Ils sont servis par le site : l'éclairage ne dépend plus d'un serveur extérieur qui peut refuser.
 */
const ENVIRONMENT_FILES: Record<EnvironmentPreset, string> = {
  city: 'potsdamer_platz',
  sunset: 'venice_sunset',
  night: 'dikhololo_night',
  lobby: 'st_fagans_interior',
  warehouse: 'empty_warehouse_01',
  dawn: 'kiara_1_dawn',
  apartment: 'lebombo',
};

export function environmentMapUrl(preset: EnvironmentPreset): string {
  return `/lumieres/${ENVIRONMENT_FILES[preset]}.hdr`;
}
