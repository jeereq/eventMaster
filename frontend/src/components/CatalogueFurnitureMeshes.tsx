'use client';

import React, { createContext, useContext, useMemo } from 'react';
import * as THREE from 'three';
import type { ChairType, ChairStyle, SeatMaterial, TableBaseStyle, TableShape } from '@/lib/roomLayoutUtils';
import {
  resolveChairMap,
  resolveImportedSurface,
  resolveChairVisual,
  resolveSeatFabricMap,
  resolveTableMaterial,
} from '@/lib/roomWebGLMaterials';
import { CatalogueArcTable } from '@/components/roomCelebrationMeshes';
import { TableBase } from '@/components/room/TableBaseMeshes';
import { SurfaceMat, type SurfaceFinish } from '@/components/room/SurfaceMaterial';
import { withRepeat } from '@/lib/roomSurfaceFinish';
import { EXTRA_CHAIR_STYLES, ExtraChairStyleMesh, type ExtraChairContext } from '@/components/room/ChairStyleMeshes';
import { banquetChairGeometries, chiavariChairGeometries, medallionChairGeometries, mergeParts } from '@/components/room/chairGeometry';
import { BloomDome, OrchidStems, Sprigs, varyColor, type Sprig } from '@/components/room/BotanyMeshes';
import { GOLDEN_ANGLE, lavenderGeometry, leafGeometry, rayFlowerGeometry, tulipGeometry } from '@/components/room/botanyGeometry';
import { cachedGeometry, cushionGeometry, drapedRectSkirtGeometry, drapedSkirtGeometry, legGeometry, moldedDiscGeometry, softBoxGeometry } from '@/components/room/furnitureGeometry';

type MatProps = {
  color: string;
  map?: THREE.Texture | null;
  roughness?: number;
  metalness?: number;
  transparent?: boolean;
  opacity?: number;
  bumpMap?: THREE.Texture;
  bumpScale?: number;
  normalMap?: THREE.Texture | null;
  normalScale?: number;
  roughnessMap?: THREE.Texture | null;
  clearcoat?: number;
  clearcoatRoughness?: number;
  transmission?: number;
  ior?: number;
  finish?: SurfaceFinish;
  side?: THREE.Side;
  /** Lustre textile (assises en tissu, velours…). */
  sheen?: number;
  sheenRoughness?: number;
};

/** Coutures et passepoils des chaises : coupés en brouillon et dans les très grandes salles. */
export const ChairDetailContext = createContext(true);

/** Doré ou laiton : jaune franc, ni bois ni pastel. */
function isGoldTone(hex: string): boolean {
  const hsl = new THREE.Color(hex).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace);
  const hue = hsl.h * 360;
  return hue > 40 && hue < 56 && hsl.s > 0.4 && hsl.l > 0.3 && hsl.l < 0.7;
}

/** Teintes « bois » (brun orangé, pas trop clair) : les montants reçoivent alors un vrai veinage. */
function isWoodTone(hex: string): boolean {
  const h = hex.replace('#', '');
  if (h.length !== 6) return false;
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min || l > 0.6 || l < 0.08) return false;
  const d = max - min;
  const sat = d / (1 - Math.abs(2 * l - 1));
  let hue = 0;
  if (max === r) hue = ((g - b) / d) % 6;
  else if (max === g) hue = (b - r) / d + 2;
  else hue = (r - g) / d + 4;
  hue *= 60;
  if (hue < 0) hue += 360;
  return hue >= 10 && hue <= 45 && sat >= 0.25;
}

function Mat({
  color,
  map,
  roughness = 0.6,
  metalness = 0.05,
  transparent,
  opacity,
  bumpMap,
  bumpScale,
  normalMap,
  normalScale,
  roughnessMap,
  clearcoat,
  clearcoatRoughness,
  transmission,
  finish,
  side,
  sheen,
  sheenRoughness,
}: MatProps) {
  const gold = color === '#c9a227' || color === '#d4af37' || color === '#d97706';
  const hasTransmission = typeof transmission === 'number' && transmission > 0;

  if (hasTransmission) {
    // Verre sans passe de transmission (coût GPU élevé sur mobile) : reflets + transparence.
    return <SurfaceMat color={color} finish="glass" roughness={roughness ?? 0.04} opacity={0.4} />;
  }

  // Un montant « bois » réglé très métallique reste du métal (choix de l'auteur du modèle).
  const requested = finish === 'wood' && metalness >= 0.5 ? undefined : finish;
  const resolvedFinish: SurfaceFinish = requested ?? (gold ? 'brass' : 'auto');
  const dielectric = resolvedFinish === 'wood' || resolvedFinish === 'lacquer';
  return (
    <SurfaceMat
      color={color}
      finish={resolvedFinish}
      map={map}
      normalMap={normalMap}
      normalScale={normalScale}
      roughnessMap={roughnessMap}
      bumpMap={bumpMap}
      bumpScale={bumpScale}
      roughness={gold && roughness > 0.28 ? 0.2 : roughness}
      metalness={dielectric ? 0 : gold && metalness < 0.5 ? 0.9 : metalness}
      clearcoat={clearcoat}
      clearcoatRoughness={clearcoatRoughness}
      envMapIntensity={gold ? 2.4 : undefined}
      transparent={transparent}
      opacity={opacity}
      side={side}
      sheen={sheen}
      sheenRoughness={sheenRoughness}
    />
  );
}

const SELECT_ACCENT = '#4573d2';

/** Anneau au sol : sélection nette, survol discret — sans teinter le bois ni le tissu. */
export function FurnitureSelectionHalo({
  width,
  depth,
  round,
  selected,
  hovered,
}: {
  width: number;
  depth: number;
  round?: boolean;
  selected?: boolean;
  hovered?: boolean;
}) {
  if (!selected && !hovered) return null;
  const opacity = selected ? 0.92 : 0.42;
  if (round) {
    const r = Math.max(width, depth) / 2 + 0.1;
    return (
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]} renderOrder={3}>
        <ringGeometry args={[r, r + 0.055, 48]} />
        <meshBasicMaterial color={SELECT_ACCENT} transparent opacity={opacity} depthWrite={false} />
      </mesh>
    );
  }
  const hw = width / 2 + 0.08;
  const hd = depth / 2 + 0.08;
  const t = 0.048;
  return (
    <group position={[0, 0.012, 0]} renderOrder={3}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, hd]}>
        <planeGeometry args={[width + 0.16, t]} />
        <meshBasicMaterial color={SELECT_ACCENT} transparent opacity={opacity} depthWrite={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -hd]}>
        <planeGeometry args={[width + 0.16, t]} />
        <meshBasicMaterial color={SELECT_ACCENT} transparent opacity={opacity} depthWrite={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[hw, 0, 0]}>
        <planeGeometry args={[t, depth]} />
        <meshBasicMaterial color={SELECT_ACCENT} transparent opacity={opacity} depthWrite={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-hw, 0, 0]}>
        <planeGeometry args={[t, depth]} />
        <meshBasicMaterial color={SELECT_ACCENT} transparent opacity={opacity} depthWrite={false} />
      </mesh>
    </group>
  );
}

export function ChairSelectionHalo({
  selected,
  hovered,
  radius = 0.34,
}: {
  selected?: boolean;
  hovered?: boolean;
  radius?: number;
}) {
  if (!selected && !hovered) return null;
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.014, 0]} renderOrder={3}>
      <ringGeometry args={[radius * 0.72, radius, 36]} />
      <meshBasicMaterial
        color={SELECT_ACCENT}
        transparent
        opacity={selected ? 0.95 : 0.45}
        depthWrite={false}
      />
    </mesh>
  );
}

/** Volume invisible : la chaise reste cliquable même en vue zénithale. */
export function ChairPickVolume() {
  return (
    <mesh position={[0, 0.46, 0]}>
      <cylinderGeometry args={[0.32, 0.32, 0.96, 12]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  );
}

export function CatalogueChairMesh({
  chairType,
  chairStyle,
  seatMaterial,
  seatColor,
  frameColor,
  imageUrl,
  position,
  rotationY = 0,
}: {
  chairType: ChairType;
  chairStyle?: ChairStyle;
  seatMaterial?: SeatMaterial;
  seatColor?: string;
  frameColor?: string;
  imageUrl?: string;
  position: [number, number, number];
  rotationY?: number;
}) {
  const visual = useMemo(
    () => resolveChairVisual(chairType, chairStyle, seatMaterial, { seat: seatColor, frame: frameColor }),
    [chairType, chairStyle, seatMaterial, seatColor, frameColor],
  );
  const fabric = useMemo(
    () => resolveSeatFabricMap(seatMaterial, visual.seatColor),
    [seatMaterial, visual.seatColor],
  );
  const imported = useMemo(() => resolveImportedSurface(imageUrl, 1, 1), [imageUrl]);
  const map = imported?.map ?? resolveChairMap(imageUrl) ?? fabric.map;
  // Photo importée : relief tiré de l’image elle-même (grain du tissu, capitons).
  const seatNormal = imported ? imported.normalMap : imageUrl ? null : fabric.normalMap;
  const frameFinish: SurfaceFinish = isWoodTone(visual.frameColor) ? 'wood' : 'auto';
  const fineDetail = useContext(ChairDetailContext);
  const seatH = 0.42 * visual.scale;
  const [sw0, sh0, sd0] = visual.seatSize;
  const sw = sw0 * visual.scale;
  const sh = sh0 * visual.scale;
  const sd = sd0 * visual.scale;
  const backH = visual.backHeight * visual.scale;
  const seatTint = visual.seatColor;
  const style = chairStyle ?? (chairType === 'ARMCHAIR' ? 'classic' : undefined);

  // Styles ajoutés (trône, paon, œuf, tulipe…) : modèles dédiés, pour toute chaise « assise ».
  const extraStyleAllowed = chairType !== 'STOOL' && chairType !== 'THEATER' && chairType !== 'WHEELCHAIR' && chairType !== 'POUF' && chairType !== 'BARSTOOL';
  if (style && extraStyleAllowed && EXTRA_CHAIR_STYLES.has(style)) {
    const ctx: ExtraChairContext = {
      seatH,
      sw,
      sd,
      backH,
      seatColor: seatTint,
      frameColor: visual.frameColor,
      seat: (o = {}) => (
        <Mat
          color={seatTint}
          map={map}
          normalMap={seatNormal}
          normalScale={fabric.normalScale} sheen={fabric.sheen} sheenRoughness={fabric.sheenRoughness}
          roughness={o.roughness ?? fabric.roughness}
          metalness={o.metalness ?? fabric.metalness}
          side={o.side}
          clearcoat={o.clearcoat}
        />
      ),
      frame: (o = {}) => (
        <Mat
          finish={frameFinish}
          color={visual.frameColor}
          roughness={o.roughness ?? 0.42}
          metalness={o.metalness ?? 0.3}
          side={o.side}
          clearcoat={o.clearcoat}
        />
      ),
    };
    return (
      <group position={position} rotation={[0, rotationY, 0]}>
        <ExtraChairStyleMesh style={style} c={ctx} />
      </group>
    );
  }

  if (chairType === 'STOOL') {
    return (
      <group position={position} rotation={[0, rotationY, 0]}>
        <mesh position={[0, seatH * 0.45, 0]} castShadow>
          <cylinderGeometry args={[0.035, 0.055, seatH * 0.9, 14]} />
          <Mat finish={frameFinish} color={visual.frameColor} metalness={0.55} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.03, 0]} castShadow>
          <cylinderGeometry args={[0.22, 0.24, 0.05, 20]} />
          <Mat finish={frameFinish} color={visual.frameColor} metalness={0.4} roughness={0.4} />
        </mesh>
        <mesh position={[0, seatH + 0.02, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[sw * 0.48, sw * 0.5, sh * 1.2, 28]} />
          <Mat color={seatTint} map={map} normalMap={seatNormal} normalScale={fabric.normalScale} sheen={fabric.sheen} sheenRoughness={fabric.sheenRoughness} roughness={fabric.roughness} metalness={fabric.metalness} />
        </mesh>
      </group>
    );
  }

  if (chairType === 'FOLDING') {
    return (
      <group position={position} rotation={[0, rotationY, 0]}>
        {([-1, 1] as const).map((side) => (
          <React.Fragment key={side}>
            <mesh position={[side * sw * 0.32, seatH * 0.55, 0]} rotation={[0.15, 0, side * 0.08]} castShadow>
              <boxGeometry args={[0.02, seatH * 1.15, 0.02]} />
              <Mat finish={frameFinish} color={visual.frameColor} metalness={0.15} roughness={0.35} />
            </mesh>
            <mesh position={[side * sw * 0.28, seatH * 0.45, sd * 0.2]} rotation={[-0.35, 0, 0]} castShadow>
              <boxGeometry args={[0.018, seatH * 0.95, 0.018]} />
              <Mat finish={frameFinish} color={visual.frameColor} metalness={0.12} roughness={0.4} />
            </mesh>
          </React.Fragment>
        ))}
        <mesh position={[0, seatH, 0]} geometry={softBoxGeometry(sw * 0.95, 0.03, sd * 0.9, 0.012)} castShadow receiveShadow>
          <Mat color={seatTint} map={map} normalMap={seatNormal} normalScale={fabric.normalScale} sheen={fabric.sheen} sheenRoughness={fabric.sheenRoughness} roughness={0.45} metalness={0.08} />
        </mesh>
        <mesh position={[0, seatH + backH * 0.45, -sd * 0.4]} geometry={softBoxGeometry(sw * 0.9, backH, 0.025, 0.01)} castShadow>
          <Mat color={seatTint} map={map} normalMap={seatNormal} normalScale={fabric.normalScale} sheen={fabric.sheen} sheenRoughness={fabric.sheenRoughness} roughness={0.5} metalness={0.08} />
        </mesh>
        <mesh position={[0, seatH + backH * 0.7, -sd * 0.38]} castShadow>
          <boxGeometry args={[sw * 0.75, 0.04, 0.03]} />
          <Mat finish={frameFinish} color={visual.frameColor} metalness={0.12} roughness={0.4} />
        </mesh>
      </group>
    );
  }

  if (chairType === 'THEATER') {
    return (
      <group position={position} rotation={[0, rotationY, 0]}>
        {/* Pied central en fonte d'acier & platine de fixation au sol */}
        <mesh position={[0, seatH * 0.45, -sd * 0.05]} castShadow>
          <cylinderGeometry args={[0.032, 0.042, seatH * 0.9, 12]} />
          <Mat color="#1f2937" metalness={0.65} roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.015, -sd * 0.05]} castShadow receiveShadow>
          <cylinderGeometry args={[0.12, 0.14, 0.03, 14]} />
          <Mat color="#111827" metalness={0.7} roughness={0.3} />
        </mesh>
        {/* Mécanisme d'articulation sous assise */}
        <mesh position={[0, seatH - 0.02, -sd * 0.12]} castShadow>
          <boxGeometry args={[sw * 0.78, 0.045, sd * 0.32]} />
          <Mat color="#1f2937" metalness={0.6} roughness={0.4} />
        </mesh>
        {/* Coque inférieure d'assise */}
        <mesh position={[0, seatH + 0.01, 0.02]} rotation={[-0.1, 0, 0]} castShadow>
          <boxGeometry args={[sw * 0.94, 0.025, sd * 0.86]} />
          <Mat color="#1c1917" metalness={0.2} roughness={0.55} />
        </mesh>
        {/* Coussin d'assise rembourré ergonomique */}
        <mesh position={[0, seatH + 0.04, 0.02]} rotation={[-0.1, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[sw * 0.92, sh * 1.35, sd * 0.85]} />
          <Mat color={seatTint} map={map} normalMap={seatNormal} normalScale={fabric.normalScale} sheen={fabric.sheen} sheenRoughness={fabric.sheenRoughness} roughness={0.88} metalness={0.04} />
        </mesh>
        {/* Dossier rembourré face avant */}
        <mesh position={[0, seatH + backH * 0.5, -sd * 0.37]} rotation={[0.06, 0, 0]} castShadow>
          <boxGeometry args={[sw * 0.94, backH * 0.98, 0.08]} />
          <Mat color={seatTint} map={map} normalMap={seatNormal} normalScale={fabric.normalScale} sheen={fabric.sheen} sheenRoughness={fabric.sheenRoughness} roughness={0.9} metalness={0.03} />
        </mesh>
        {/* Coque arrière rigide de protection acoustique */}
        <mesh position={[0, seatH + backH * 0.5, -sd * 0.42]} rotation={[0.06, 0, 0]} castShadow>
          <boxGeometry args={[sw * 0.96, backH, 0.025]} />
          <Mat color="#1c1917" metalness={0.25} roughness={0.45} />
        </mesh>
        {/* Plaque numéro de siège en laiton au dos */}
        <mesh position={[0, seatH + backH * 0.92, -sd * 0.435]} rotation={[0.06, 0, 0]}>
          <boxGeometry args={[0.065, 0.026, 0.006]} />
          <Mat color="#c4a35a" metalness={0.75} roughness={0.2} />
        </mesh>
        {/* Accoudoirs latéraux avec porte-gobelet intégré */}
        {([-1, 1] as const).map((side) => (
          <group key={side}>
            {/* Montant vertical d'accoudoir */}
            <mesh position={[side * sw * 0.48, seatH * 0.65, -sd * 0.05]} castShadow>
              <boxGeometry args={[0.045, seatH * 0.7, sd * 0.42]} />
              <Mat color="#1f2937" metalness={0.6} roughness={0.35} />
            </mesh>
            {/* Coussin d'accoudoir */}
            <mesh position={[side * sw * 0.48, seatH + 0.18, -sd * 0.05]} castShadow>
              <boxGeometry args={[0.065, 0.04, sd * 0.65]} />
              <Mat color={seatTint} map={map} normalMap={seatNormal} normalScale={fabric.normalScale} sheen={fabric.sheen} sheenRoughness={fabric.sheenRoughness} roughness={0.82} />
            </mesh>
            {/* Porte-gobelet avant */}
            <mesh position={[side * sw * 0.48, seatH + 0.17, sd * 0.24]} castShadow>
              <cylinderGeometry args={[0.032, 0.032, 0.035, 12]} />
              <Mat color="#111827" metalness={0.65} roughness={0.3} />
            </mesh>
          </group>
        ))}
      </group>
    );
  }

  if (chairType === 'WHEELCHAIR') {
    return (
      <group position={position} rotation={[0, rotationY, 0]}>
        <mesh position={[0, seatH, 0]} castShadow receiveShadow>
          <boxGeometry args={[sw, sh, sd]} />
          <Mat color={seatTint} map={map} normalMap={seatNormal} normalScale={fabric.normalScale} sheen={fabric.sheen} sheenRoughness={fabric.sheenRoughness} roughness={fabric.roughness} metalness={fabric.metalness} />
        </mesh>
        <mesh position={[0, seatH + backH * 0.45, -sd * 0.4]} castShadow>
          <boxGeometry args={[sw * 0.9, backH, 0.05]} />
          <Mat color={seatTint} map={map} normalMap={seatNormal} normalScale={fabric.normalScale} sheen={fabric.sheen} sheenRoughness={fabric.sheenRoughness} roughness={fabric.roughness} />
        </mesh>
        {([-1, 1] as const).map((side) => (
          <mesh key={side} position={[side * sw * 0.45, seatH + 0.14, 0]} castShadow>
            <boxGeometry args={[0.05, 0.08, sd * 0.7]} />
            <Mat color="#64748b" metalness={0.55} roughness={0.35} />
          </mesh>
        ))}
        {([-1, 1] as const).map((side) => (
          <group key={`w-${side}`}>
            <mesh position={[side * sw * 0.42, 0.22, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
              <torusGeometry args={[0.22, 0.035, 10, 22]} />
              <Mat color="#111827" metalness={0.65} roughness={0.35} />
            </mesh>
            <mesh position={[side * sw * 0.42, 0.22, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.03, 0.03, 0.04, 10]} />
              <Mat color="#94a3b8" metalness={0.55} roughness={0.3} />
            </mesh>
          </group>
        ))}
        <mesh position={[0, 0.08, sd * 0.48]} castShadow>
          <sphereGeometry args={[0.055, 12, 12]} />
          <Mat color="#1f2937" metalness={0.5} roughness={0.4} />
        </mesh>
        <mesh position={[0, 0.12, sd * 0.55]} castShadow>
          <boxGeometry args={[sw * 0.55, 0.02, 0.16]} />
          <Mat color="#334155" metalness={0.45} roughness={0.4} />
        </mesh>
        {([-1, 1] as const).map((side) => (
          <mesh key={`h-${side}`} position={[side * sw * 0.28, seatH + backH * 0.85, -sd * 0.52]} castShadow>
            <torusGeometry args={[0.04, 0.012, 8, 14, Math.PI]} />
            <Mat color="#334155" metalness={0.5} roughness={0.35} />
          </mesh>
        ))}
      </group>
    );
  }

  if (chairType === 'CROSSBACK') {
    return (
      <group position={position} rotation={[0, rotationY, 0]}>
        {([-1, 1] as const).flatMap((sx) =>
          ([-1, 1] as const).map((sz) => (
            <mesh key={`${sx}-${sz}`} position={[sx * sw * 0.36, seatH / 2, sz * sd * 0.34]} geometry={legGeometry(seatH, 0.02, 0.016, 'taper')} castShadow>
              <Mat finish={frameFinish} color={visual.frameColor} roughness={0.5} metalness={0.15} />
            </mesh>
          )),
        )}
        <mesh position={[0, seatH, 0]} geometry={cushionGeometry(sw, sh * 1.1, sd, 0.3)} castShadow receiveShadow>
          <Mat color={seatTint} map={map} normalMap={seatNormal} normalScale={fabric.normalScale} sheen={fabric.sheen} sheenRoughness={fabric.sheenRoughness} roughness={fabric.roughness} metalness={fabric.metalness} />
        </mesh>
        <mesh position={[0, seatH + backH * 0.45, -sd * 0.38]} geometry={softBoxGeometry(sw * 0.88, backH, 0.04, 0.012)} castShadow>
          <Mat color={seatTint} map={map} normalMap={seatNormal} normalScale={fabric.normalScale} sheen={fabric.sheen} sheenRoughness={fabric.sheenRoughness} roughness={fabric.roughness} />
        </mesh>
        {/* Cross-back en X */}
        <mesh position={[0, seatH + backH * 0.55, -sd * 0.4]} rotation={[0.15, 0, 0.55]} castShadow>
          <boxGeometry args={[0.025, backH * 0.85, 0.025]} />
          <Mat finish={frameFinish} color={visual.frameColor} roughness={0.48} />
        </mesh>
        <mesh position={[0, seatH + backH * 0.55, -sd * 0.4]} rotation={[0.15, 0, -0.55]} castShadow>
          <boxGeometry args={[0.025, backH * 0.85, 0.025]} />
          <Mat finish={frameFinish} color={visual.frameColor} roughness={0.48} />
        </mesh>
      </group>
    );
  }

  const seatOnlyChair = chairType !== 'BARSTOOL' && chairType !== 'POUF';

  if (seatOnlyChair && style === 'windsor') {
    // Windsor : assise en bois massif creusée, pieds tournés évasés, entretoise en H,
    // dossier arceau à barreaux.
    const legH = seatH - 0.02;
    const splay = 0.1;
    const spindles = 7;
    const bowR = sw * 0.42;
    return (
      <group position={position} rotation={[0, rotationY, 0]}>
        {([-1, 1] as const).flatMap((sx) =>
          ([-1, 1] as const).map((sz) => (
            <mesh key={`${sx}${sz}`} position={[sx * sw * 0.33, legH / 2, sz * sd * 0.3]} rotation={[sz * splay, 0, -sx * splay]} castShadow>
              <cylinderGeometry args={[0.016, 0.022, legH * 1.02, 10]} />
              <Mat finish="wood" color={visual.frameColor} roughness={0.5} metalness={0} />
            </mesh>
          )),
        )}
        {([-1, 1] as const).map((sx) => (
          <mesh key={`s${sx}`} position={[sx * sw * 0.36, legH * 0.38, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.011, 0.011, sd * 0.72, 8]} />
            <Mat finish="wood" color={visual.frameColor} roughness={0.5} metalness={0} />
          </mesh>
        ))}
        <mesh position={[0, legH * 0.38, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.011, 0.011, sw * 0.72, 8]} />
          <Mat finish="wood" color={visual.frameColor} roughness={0.5} metalness={0} />
        </mesh>
        {/* Assise selle : galette épaisse légèrement bombée devant */}
        <mesh position={[0, seatH, 0]} scale={[sw / 2, 1, sd / 2]} castShadow receiveShadow>
          <cylinderGeometry args={[1, 0.96, 0.045, 32]} />
          <Mat finish="wood" color={seatTint} map={imported?.map ?? null} roughness={0.42} metalness={0} clearcoat={0.25} />
        </mesh>
        {/* Arceau + barreaux */}
        <mesh position={[0, seatH + backH * 0.42, -sd * 0.36]} rotation={[0.12, 0, 0]} castShadow>
          <torusGeometry args={[bowR, 0.014, 8, 28, Math.PI]} />
          <Mat finish="wood" color={visual.frameColor} roughness={0.45} metalness={0} />
        </mesh>
        {Array.from({ length: spindles }, (_, i) => {
          const t = (i + 1) / (spindles + 1);
          const a = Math.PI * t;
          const x = Math.cos(a) * bowR;
          const top = Math.sin(a) * bowR + backH * 0.42;
          return (
            <mesh key={i} position={[x, seatH + top / 2, -sd * 0.36 + top * 0.06]} rotation={[0.12, 0, 0]} castShadow>
              <cylinderGeometry args={[0.007, 0.009, top, 6]} />
              <Mat finish="wood" color={visual.frameColor} roughness={0.45} metalness={0} />
            </mesh>
          );
        })}
        {([-1, 1] as const).map((sx) => (
          <mesh key={`p${sx}`} position={[sx * bowR, seatH + backH * 0.21, -sd * 0.37]} rotation={[0.12, 0, 0]} castShadow>
            <cylinderGeometry args={[0.013, 0.015, backH * 0.42, 8]} />
            <Mat finish="wood" color={visual.frameColor} roughness={0.45} metalness={0} />
          </mesh>
        ))}
      </group>
    );
  }

  if (seatOnlyChair && style === 'bistro') {
    // Bistrot en bois courbé : assise ronde cannée, cercle d’entretoise, dossier en boucle.
    const r = Math.min(sw, sd) * 0.5;
    const legH = seatH;
    return (
      <group position={position} rotation={[0, rotationY, 0]}>
        {[45, 135, 225, 315].map((deg) => {
          const a = (deg * Math.PI) / 180;
          return (
            <mesh key={deg} position={[Math.cos(a) * r * 0.78, legH / 2, Math.sin(a) * r * 0.78]} rotation={[Math.sin(a) * 0.08, 0, -Math.cos(a) * 0.08]} castShadow>
              <cylinderGeometry args={[0.012, 0.016, legH, 10]} />
              <Mat finish="wood" color={visual.frameColor} roughness={0.38} metalness={0} clearcoat={0.4} />
            </mesh>
          );
        })}
        <mesh position={[0, legH * 0.35, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <torusGeometry args={[r * 0.82, 0.009, 8, 32]} />
          <Mat finish="wood" color={visual.frameColor} roughness={0.38} metalness={0} clearcoat={0.4} />
        </mesh>
        {/* Cerclage d’assise et cannage */}
        <mesh position={[0, seatH, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <torusGeometry args={[r, 0.018, 10, 40]} />
          <Mat finish="wood" color={visual.frameColor} roughness={0.38} metalness={0} clearcoat={0.4} />
        </mesh>
        <mesh position={[0, seatH, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <circleGeometry args={[r * 0.98, 40]} />
          <Mat finish={imported ? 'plain' : 'rattan'} color={imported ? '#ffffff' : seatTint} map={imported?.map ?? null} roughness={0.7} metalness={0} side={THREE.DoubleSide} />
        </mesh>
        {/* Dossier : deux montants prolongés en une boucle de bois courbé, traverse basse */}
        {([-1, 1] as const).map((sx) => (
          <mesh key={sx} position={[sx * r * 0.62, seatH + backH * 0.34, -r * 0.84]} rotation={[0.1, 0, 0]} castShadow>
            <cylinderGeometry args={[0.012, 0.014, backH * 0.7, 8]} />
            <Mat finish="wood" color={visual.frameColor} roughness={0.38} metalness={0} clearcoat={0.4} />
          </mesh>
        ))}
        <mesh position={[0, seatH + backH * 0.68, -r * 0.88]} rotation={[0.1, 0, 0]} scale={[1, 0.7, 1]} castShadow>
          <torusGeometry args={[r * 0.62, 0.013, 8, 32, Math.PI]} />
          <Mat finish="wood" color={visual.frameColor} roughness={0.38} metalness={0} clearcoat={0.4} />
        </mesh>
        <mesh position={[0, seatH + backH * 0.42, -r * 0.865]} rotation={[0.1, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.01, 0.01, r * 1.24, 8]} />
          <Mat finish="wood" color={visual.frameColor} roughness={0.38} metalness={0} clearcoat={0.4} />
        </mesh>
      </group>
    );
  }

  if (seatOnlyChair && style === 'scandi') {
    // Coque moulée d’un seul tenant (assise + dossier enveloppant), pieds bois et croisillon acier.
    const shellR = sw * 0.52;
    const legH = seatH - 0.04;
    return (
      <group position={position} rotation={[0, rotationY, 0]}>
        {([-1, 1] as const).flatMap((sx) =>
          ([-1, 1] as const).map((sz) => (
            <mesh key={`${sx}${sz}`} position={[sx * sw * 0.3, legH / 2, sz * sd * 0.28]} rotation={[sz * 0.14, 0, -sx * 0.14]} castShadow>
              <cylinderGeometry args={[0.012, 0.017, legH * 1.03, 10]} />
              <Mat finish="wood" color={visual.frameColor} roughness={0.5} metalness={0} />
            </mesh>
          )),
        )}
        {([-1, 1] as const).map((d1) => (
          <mesh key={`x${d1}`} position={[0, legH * 0.55, 0]} rotation={[0, d1 * Math.atan2(sd, sw), Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.004, 0.004, Math.hypot(sw, sd) * 0.62, 6]} />
            <Mat color="#d4d4d8" metalness={0.85} roughness={0.25} />
          </mesh>
        ))}
        <mesh position={[0, legH + 0.012, 0]} castShadow>
          <boxGeometry args={[sw * 0.5, 0.012, sd * 0.45]} />
          <Mat color="#18181b" metalness={0.4} roughness={0.5} />
        </mesh>
        {/* Assise de la coque : légèrement creusée */}
        <mesh position={[0, seatH, 0.01]} scale={[sw / 2, 1, sd / 2]} castShadow receiveShadow>
          <cylinderGeometry args={[1, 0.94, 0.03, 36]} />
          <Mat finish={imported ? 'plain' : 'plastic'} color={imported ? '#ffffff' : seatTint} map={imported?.map ?? null} roughness={0.38} metalness={0} />
        </mesh>
        {/* Dossier enveloppant : portion de cylindre ouverte, incliné */}
        <mesh position={[0, seatH + backH * 0.5, -sd * 0.08]} rotation={[-0.14, 0, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[shellR, shellR * 0.86, backH, 36, 1, true, Math.PI * 0.62, Math.PI * 0.76]} />
          <Mat finish={imported ? 'plain' : 'plastic'} color={imported ? '#ffffff' : seatTint} map={imported?.map ?? null} roughness={0.38} metalness={0} side={THREE.DoubleSide} />
        </mesh>
      </group>
    );
  }

  if (chairType === 'GHOST' || style === 'ghost') {
    const ghostMat = { color: '#f8fafc', transparent: true, opacity: 0.38, roughness: 0.08, metalness: 0.12 };
    return (
      <group position={position} rotation={[0, rotationY, 0]}>
        {([-1, 1] as const).flatMap((sx) =>
          ([-1, 1] as const).map((sz) => (
            <mesh key={`${sx}-${sz}`} position={[sx * sw * 0.34, seatH * 0.5, sz * sd * 0.32]} castShadow>
              <cylinderGeometry args={[0.012, 0.014, seatH, 8]} />
              <meshStandardMaterial {...ghostMat} />
            </mesh>
          )),
        )}
        <mesh position={[0, seatH + 0.02, 0]} castShadow receiveShadow>
          <boxGeometry args={[sw, 0.04, sd]} />
          <meshStandardMaterial {...ghostMat} opacity={0.42} />
        </mesh>
        <mesh position={[0, seatH + backH * 0.45, -sd * 0.35]} castShadow>
          <boxGeometry args={[sw * 0.92, backH, 0.035]} />
          <meshStandardMaterial {...ghostMat} opacity={0.4} />
        </mesh>
        <mesh position={[0, seatH + backH * 0.75, -sd * 0.33]} castShadow>
          <torusGeometry args={[sw * 0.3, 0.012, 8, 20, Math.PI]} />
          <meshStandardMaterial {...ghostMat} />
        </mesh>
      </group>
    );
  }

  if (chairType === 'MESH') {
    const meshMat = resolveSeatFabricMap('mesh', visual.seatColor);
    return (
      <group position={position} rotation={[0, rotationY, 0]}>
        <mesh position={[0, seatH * 0.4, 0]} castShadow>
          <boxGeometry args={[sw * 1.02, seatH * 0.8, sd * 0.95]} />
          <Mat color="#1e293b" metalness={0.25} roughness={0.55} />
        </mesh>
        <mesh position={[0, seatH + 0.03, 0.02]} castShadow receiveShadow>
          <boxGeometry args={[sw * 0.92, sh * 1.1, sd * 0.85]} />
          <Mat color={seatTint} map={meshMat.map} normalMap={meshMat.normalMap} normalScale={meshMat.normalScale} roughness={meshMat.roughness} metalness={meshMat.metalness} />
        </mesh>
        <mesh position={[0, seatH + backH * 0.48, -sd * 0.36]} castShadow>
          <boxGeometry args={[sw * 0.95, backH, 0.06]} />
          <Mat color={seatTint} map={meshMat.map} normalMap={meshMat.normalMap} normalScale={meshMat.normalScale} roughness={meshMat.roughness} />
        </mesh>
        {([-1, 1] as const).map((side) => (
          <mesh key={side} position={[side * sw * 0.5, seatH + 0.12, 0]} castShadow>
            <boxGeometry args={[0.04, 0.08, sd * 0.65]} />
            <Mat color="#334155" metalness={0.4} roughness={0.45} />
          </mesh>
        ))}
      </group>
    );
  }

  if (chairType === 'BARSTOOL') {
    return (
      <group position={position} rotation={[0, rotationY, 0]}>
        <mesh position={[0, seatH * 0.5, 0]} castShadow>
          <cylinderGeometry args={[0.028, 0.04, seatH * 1.1, 14]} />
          <Mat finish={frameFinish} color={visual.frameColor} metalness={0.7} roughness={0.25} />
        </mesh>
        <mesh position={[0, 0.35, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <torusGeometry args={[0.24, 0.016, 10, 24]} />
          <Mat color="#52525b" metalness={0.75} roughness={0.22} />
        </mesh>
        <mesh position={[0, 0.04, 0]} castShadow>
          <cylinderGeometry args={[0.26, 0.3, 0.06, 20]} />
          <Mat color="#3f3f46" metalness={0.45} roughness={0.4} />
        </mesh>
        <mesh position={[0, seatH + 0.02, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[sw * 0.48, sw * 0.5, sh * 1.4, 24]} />
          <Mat color={seatTint} map={map} normalMap={seatNormal} normalScale={fabric.normalScale} sheen={fabric.sheen} sheenRoughness={fabric.sheenRoughness} roughness={fabric.roughness} metalness={fabric.metalness} />
        </mesh>
        {backH > 0.1 && (
          <mesh position={[0, seatH + backH * 0.45, -sd * 0.28]} castShadow>
            <boxGeometry args={[sw * 0.75, backH, 0.04]} />
            <Mat color={seatTint} map={map} normalMap={seatNormal} normalScale={fabric.normalScale} sheen={fabric.sheen} sheenRoughness={fabric.sheenRoughness} roughness={fabric.roughness} />
          </mesh>
        )}
      </group>
    );
  }

  if (style === 'panton') {
    return (
      <group position={position} rotation={[0, rotationY, 0]}>
        <mesh position={[0, seatH * 0.35, 0.04]} rotation={[0.35, 0, 0]} castShadow>
          <boxGeometry args={[sw * 0.85, 0.06, seatH * 0.9]} />
          <Mat color={seatTint} roughness={0.28} metalness={0.08} />
        </mesh>
        <mesh position={[0, seatH + 0.02, 0.02]} castShadow receiveShadow>
          <boxGeometry args={[sw, sh * 1.2, sd]} />
          <Mat color={seatTint} roughness={0.32} metalness={0.08} />
        </mesh>
        <mesh position={[0, seatH + backH * 0.48, -sd * 0.28]} rotation={[0.28, 0, 0]} castShadow>
          <boxGeometry args={[sw * 0.92, backH, 0.06]} />
          <Mat color={seatTint} roughness={0.3} metalness={0.08} />
        </mesh>
      </group>
    );
  }

  if (style === 'wishbone') {
    return (
      <group position={position} rotation={[0, rotationY, 0]}>
        {([-1, 1] as const).flatMap((sx) =>
          ([-1, 1] as const).map((sz) => (
            <mesh key={`${sx}-${sz}`} position={[sx * sw * 0.34, seatH / 2, sz * sd * 0.32]} geometry={legGeometry(seatH, 0.017, 0.012, 'taper')} castShadow>
              <Mat finish={frameFinish} color={visual.frameColor} roughness={0.48} metalness={0.12} />
            </mesh>
          )),
        )}
        <mesh position={[0, seatH, 0]} geometry={moldedDiscGeometry(sw * 0.49, 0.04, 28)} castShadow receiveShadow>
          <Mat color={seatTint} map={map} normalMap={seatNormal} normalScale={fabric.normalScale} sheen={fabric.sheen} sheenRoughness={fabric.sheenRoughness} roughness={0.7} />
        </mesh>
        <mesh position={[0, seatH + backH * 0.55, -sd * 0.34]} rotation={[0.12, 0, 0.45]} castShadow>
          <cylinderGeometry args={[0.012, 0.012, backH, 8]} />
          <Mat finish={frameFinish} color={visual.frameColor} roughness={0.45} />
        </mesh>
        <mesh position={[0, seatH + backH * 0.55, -sd * 0.34]} rotation={[0.12, 0, -0.45]} castShadow>
          <cylinderGeometry args={[0.012, 0.012, backH, 8]} />
          <Mat finish={frameFinish} color={visual.frameColor} roughness={0.45} />
        </mesh>
        <mesh position={[0, seatH + backH * 0.88, -sd * 0.36]} castShadow>
          <torusGeometry args={[sw * 0.18, 0.012, 8, 16, Math.PI]} />
          <Mat finish={frameFinish} color={visual.frameColor} roughness={0.42} />
        </mesh>
      </group>
    );
  }

  if (chairType === 'POUF') {
    return (
      <group position={position} rotation={[0, rotationY, 0]}>
        <mesh position={[0, sh * 0.55, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[sw * 0.5, sw * 0.52, sh * 1.1, 28]} />
          <Mat color={seatTint} map={map} normalMap={seatNormal} normalScale={fabric.normalScale} sheen={fabric.sheen} sheenRoughness={fabric.sheenRoughness} roughness={0.92} metalness={0.02} />
        </mesh>
        <mesh position={[0, sh * 1.05, 0]} castShadow>
          <cylinderGeometry args={[sw * 0.48, sw * 0.5, 0.04, 28]} />
          <Mat color={seatTint} map={map} normalMap={seatNormal} normalScale={fabric.normalScale} sheen={fabric.sheen} sheenRoughness={fabric.sheenRoughness} roughness={0.95} metalness={0.02} />
        </mesh>
      </group>
    );
  }

  // Chiavari / banquet / fauteuil / modern
  const isChiavari = style === 'chiavari' || style === 'tiffany' || (chairType === 'BANQUET' && style === 'napoleon');
  const isTolix = style === 'tolix';
  const isArmchair = chairType === 'ARMCHAIR' || style === 'lounge' || style === 'club' || style === 'bergere';
  const isMedallion = style === 'louis' || style === 'ovalBack' || style === 'phoenix';
  const legR = isTolix ? 0.014 : isArmchair ? 0.028 : isMedallion ? 0.022 : 0.02;
  const dims = { sw, sh, sd, seatH, backH };
  // Structure métallique : doré et argent réfléchissent la salle ; bois et laqué restent mats.
  const metalFrame = isChiavari || isTolix || isGoldTone(visual.frameColor) || visual.frameColor.toLowerCase() === '#d4d4d8';
  const frameMat = frameFinish === 'wood'
    ? <Mat finish="wood" color={visual.frameColor} metalness={0} roughness={0.42} />
    : metalFrame
      ? <Mat finish={isGoldTone(visual.frameColor) ? 'brass' : 'metal'} color={visual.frameColor} metalness={0.9} roughness={0.28} />
      : <Mat color={visual.frameColor} metalness={0.35} roughness={0.42} />;
  const upholstery = (
    <Mat color={seatTint} map={map} normalMap={seatNormal} normalScale={fabric.normalScale} sheen={fabric.sheen} sheenRoughness={fabric.sheenRoughness} roughness={fabric.roughness} metalness={fabric.metalness} />
  );

  if (isMedallion || isChiavari || !isArmchair) {
    const geo = isMedallion
      ? medallionChairGeometries(dims, { legR, stretch: style === 'phoenix' ? 1.55 : 1.3, crest: style === 'phoenix', piping: fineDetail })
      : isChiavari
        ? chiavariChairGeometries(dims, { bars: style === 'tiffany', piping: fineDetail })
        : banquetChairGeometries(dims, { legR, cushion: visual.cushion, arms: visual.hasArms, piping: fineDetail });
    return (
      <group position={position} rotation={[0, rotationY, 0]}>
        <mesh geometry={geo.frame} castShadow receiveShadow>{frameMat}</mesh>
        <mesh geometry={geo.upholstery} castShadow receiveShadow>
          {isChiavari ? <Mat color={seatColor ? seatTint : '#f8fafc'} finish="linen" roughness={0.75} /> : upholstery}
        </mesh>
        {style === 'tiffany' && isChiavari ? (
          <>
            {/* Nœud en organza au dos */}
            {([-1, 1] as const).map((side) => (
              <mesh key={side} position={[side * 0.05, seatH + backH * 0.62, -sd * 0.46]} rotation={[0, 0, side * 0.5]} scale={[1, 0.55, 0.3]} castShadow>
                <sphereGeometry args={[0.05, 10, 8]} />
                <Mat color="#f5d0dc" finish="linen" roughness={0.75} />
              </mesh>
            ))}
            {([-1, 1] as const).map((side) => (
              <mesh key={`tail-${side}`} position={[side * 0.03, seatH + backH * 0.42, -sd * 0.465]} rotation={[0, 0, side * 0.18]} castShadow>
                <boxGeometry args={[0.035, backH * 0.32, 0.004]} />
                <Mat color="#f5d0dc" finish="linen" roughness={0.75} />
              </mesh>
            ))}
          </>
        ) : null}
      </group>
    );
  }

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {([-1, 1] as const).flatMap((sx) =>
        ([-1, 1] as const).map((sz) => (
          <mesh key={`${sx}-${sz}`} position={[sx * sw * 0.38, seatH / 2, sz * sd * 0.36]} geometry={legGeometry(seatH, legR * 1.15, legR * 0.9, 'taper')} castShadow>
            <Mat color={visual.frameColor} metalness={0.35} roughness={0.45} />
          </mesh>
        )),
      )}
          <mesh position={[0, seatH - 0.02, 0]} geometry={softBoxGeometry(sw * 1.08, 0.1, sd * 1.05, 0.02)} castShadow>
            <Mat finish={frameFinish} color={visual.frameColor} metalness={0.15} roughness={0.55} />
          </mesh>
          <mesh position={[0, seatH + sh * 0.5, 0.02]} geometry={cushionGeometry(sw, sh * 1.35, sd * 0.92, 0.22)} castShadow receiveShadow>
            <Mat color={seatTint} map={map} normalMap={seatNormal} normalScale={fabric.normalScale} sheen={fabric.sheen} sheenRoughness={fabric.sheenRoughness} roughness={fabric.roughness} metalness={fabric.metalness} />
          </mesh>
          {style === 'club' ? (
            // Club : dossier bas enveloppant, arrondi (demi-tonneau).
            <mesh position={[0, seatH + backH * 0.34, -sd * 0.08]} rotation={[0, Math.PI, 0]} castShadow>
              <cylinderGeometry args={[sw * 0.58, sw * 0.58, backH * 0.72, 24, 1, true, -Math.PI / 2, Math.PI]} />
              <Mat color={seatTint} map={map} normalMap={seatNormal} normalScale={fabric.normalScale} sheen={fabric.sheen} sheenRoughness={fabric.sheenRoughness} roughness={fabric.roughness} metalness={fabric.metalness} side={THREE.DoubleSide} />
            </mesh>
          ) : (
            <mesh
              position={[0, seatH + backH * 0.48, -sd * (style === 'lounge' ? 0.46 : 0.4)]}
              rotation={[style === 'lounge' ? -0.26 : style === 'modern' ? -0.1 : 0, 0, 0]}
              geometry={softBoxGeometry(sw * 1.05, style === 'lounge' ? backH * 0.9 : backH, style === 'modern' ? 0.08 : 0.14, style === 'modern' ? 0.025 : 0.05)}
              castShadow
            >
              <Mat color={seatTint} map={map} normalMap={seatNormal} normalScale={fabric.normalScale} sheen={fabric.sheen} sheenRoughness={fabric.sheenRoughness} roughness={fabric.roughness} metalness={fabric.metalness} />
            </mesh>
          )}
          {style === 'classic' && (
            // Classique : galon capitonné (boutons) sur le dossier.
            <>
              {[-0.25, 0, 0.25].flatMap((bx) => [0.35, 0.65].map((by) => (
                <mesh key={`${bx}-${by}`} position={[bx * sw, seatH + backH * by, -sd * 0.4 + 0.072]} castShadow>
                  <sphereGeometry args={[0.012, 8, 6]} />
                  <Mat color={visual.frameColor} roughness={0.5} />
                </mesh>
              )))}
            </>
          )}
          {style === 'bergere' && (
            <mesh position={[0, seatH + backH * 0.85, -sd * 0.32]} castShadow>
              <torusGeometry args={[sw * 0.35, 0.025, 8, 16, Math.PI]} />
              <Mat finish={frameFinish} color={visual.frameColor} metalness={0.4} roughness={0.4} />
            </mesh>
          )}
          {([-1, 1] as const).map((side) => (
            <group key={side} position={[side * sw * (style === 'club' ? 0.56 : 0.52), seatH + (style === 'club' ? 0.1 : 0.14), -0.02]}>
              <mesh geometry={softBoxGeometry(style === 'club' ? 0.17 : style === 'modern' ? 0.05 : 0.11, (style === 'club' ? 0.26 : 0.14) * visual.scale, sd * 0.82, style === 'modern' ? 0.015 : 0.035)} castShadow>
                <Mat color={seatTint} map={map} normalMap={seatNormal} normalScale={fabric.normalScale} sheen={fabric.sheen} sheenRoughness={fabric.sheenRoughness} roughness={fabric.roughness} metalness={fabric.metalness} />
              </mesh>
              <mesh position={[0, -0.12, sd * 0.2]} castShadow>
                <cylinderGeometry args={[0.022, 0.025, 0.26 * visual.scale, 10]} />
                <Mat finish={frameFinish} color={visual.frameColor} metalness={0.35} roughness={0.45} />
              </mesh>
            </group>
          ))}
    </group>
  );
}

/** Chaise catalogue — halo de sélection + volume de picking. */
export function CatalogueChair({
  chairType,
  chairStyle,
  seatMaterial,
  seatColor,
  frameColor,
  imageUrl,
  position,
  rotationY = 0,
  selected = false,
  muted = false,
}: {
  chairType: ChairType;
  chairStyle?: ChairStyle;
  seatMaterial?: SeatMaterial;
  /** Couleur d’assise choisie dans l’éditeur. */
  seatColor?: string;
  /** Couleur de structure choisie dans l’éditeur. */
  frameColor?: string;
  imageUrl?: string;
  position: [number, number, number];
  rotationY?: number;
  selected?: boolean;
  muted?: boolean;
}) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <ChairSelectionHalo selected={selected} />
      {muted ? (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.016, 0]}>
          <circleGeometry args={[0.2, 20]} />
          <meshBasicMaterial color="#1c1917" transparent opacity={0.5} depthWrite={false} />
        </mesh>
      ) : (
        <ChairPickVolume />
      )}
      <CatalogueChairMesh
        chairType={chairType}
        chairStyle={chairStyle}
        seatMaterial={seatMaterial}
        seatColor={seatColor}
        frameColor={frameColor}
        imageUrl={imageUrl}
        position={[0, 0, 0]}
        rotationY={0}
      />
    </group>
  );
}

type TableMat = ReturnType<typeof resolveTableMaterial>;

/** Structure de table catalogue selon la forme. */
export function CatalogueTableStructure({
  shape,
  size,
  topY,
  mat,
  selected,
  cornerRadiusM,
  base,
  baseColor,
}: {
  shape: TableShape;
  size: [number, number];
  topY: number;
  mat: TableMat;
  selected: boolean;
  cornerRadiusM?: number;
  /** Piètement choisi (sinon celui d’origine de la forme). */
  base?: TableBaseStyle;
  baseColor?: string;
}) {
  const topColor = mat.color;
  const topMat = {
    map: mat.map,
    roughness: mat.roughness,
    metalness: mat.metalness,
    transparent: mat.transparent,
    opacity: mat.opacity,
    bumpMap: mat.bumpMap,
    bumpScale: mat.bumpScale,
    normalMap: mat.normalMap,
    normalScale: mat.normalScale,
    roughnessMap: mat.roughnessMap,
    clearcoat: mat.clearcoat,
    clearcoatRoughness: mat.clearcoatRoughness,
    transmission: mat.transmission,
    ior: mat.ior,
  };
  const isRound = shape === 'round' || shape === 'oval' || shape === 'cocktail' || shape === 'highTop';
  const segments = shape === 'oval' ? 40 : 48;
  // Hook avant tout retour anticipé : changer la forme d’une table ne doit pas changer l’ordre des hooks.
  const roundedTopGeom = useMemo(() => {
    if (!cornerRadiusM || cornerRadiusM <= 0.01 || isRound || shape === 'arc') return null;
    const w = size[0];
    const d = size[1];
    const maxR = Math.min(w / 2 - 0.02, d / 2 - 0.02);
    const r = Math.min(cornerRadiusM, maxR);
    if (r <= 0.01) return null;
    const s = createRoundedRectShape(w, d, r);
    const geom = new THREE.ExtrudeGeometry(s, {
      depth: 0.055,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: 0.005,
      bevelThickness: 0.005,
    });
    geom.rotateX(-Math.PI / 2);
    return geom;
  }, [cornerRadiusM, isRound, shape, size]);

  // Nappe de réception jusqu'au sol, qui cache le piètement par défaut. Une table dont le
  // piètement a été choisi, ou une petite table de restaurant, garde la nappe courte.
  const longCloth = mat.isCloth && !base && Math.max(size[0], size[1]) >= 1.2;

  if (shape === 'arc') {
    return (
      <CatalogueArcTable
        size={size}
        topY={topY}
        color={topColor}
        selected={selected}
        cloth={mat.isCloth !== false}
        map={mat.map ?? null}
        normalMap={mat.normalMap ?? null}
      />
    );
  }

  if (shape === 'cocktail') {
    return (
      <group>
        <mesh position={[0, topY, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[size[0] / 2, size[0] / 2, 0.05, segments]} />
          <Mat
            color={topColor}
            {...topMat}
            roughness={mat.roughness ?? 0.35}
            metalness={mat.metalness ?? 0.12}
          />
        </mesh>
        <mesh position={[0, topY / 2, 0]} castShadow>
          <cylinderGeometry args={[0.04, 0.07, topY - 0.06, 14]} />
          <Mat color="#a8a29e" metalness={0.75} roughness={0.22} />
        </mesh>
        <mesh position={[0, 0.03, 0]} castShadow>
          <cylinderGeometry args={[0.22, 0.26, 0.05, 24]} />
          <Mat color="#57534e" metalness={0.5} roughness={0.4} />
        </mesh>
        {/* Bord chrome */}
        <mesh position={[0, topY + 0.01, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[size[0] / 2 - 0.01, 0.012, 8, 32]} />
          <Mat color="#e2e8f0" metalness={0.85} roughness={0.15} />
        </mesh>
      </group>
    );
  }

  if (shape === 'highTop') {
    return (
      <group>
        <mesh position={[0, topY, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[size[0] / 2, size[0] / 2, 0.055, segments]} />
          <Mat color={topColor} {...topMat} />
        </mesh>
        <mesh position={[0, topY * 0.52, 0]} castShadow>
          <cylinderGeometry args={[0.045, 0.07, topY - 0.1, 16]} />
          <Mat color="#71717a" metalness={0.7} roughness={0.25} />
        </mesh>
        <mesh position={[0, topY * 0.35, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <torusGeometry args={[0.09, 0.015, 10, 20]} />
          <Mat color="#a1a1aa" metalness={0.8} roughness={0.2} />
        </mesh>
        {/* Repose-pieds */}
        <mesh position={[0, 0.35, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <torusGeometry args={[0.28, 0.018, 10, 28]} />
          <Mat color="#52525b" metalness={0.75} roughness={0.25} />
        </mesh>
        <mesh position={[0, 0.04, 0]} castShadow>
          <cylinderGeometry args={[0.3, 0.34, 0.06, 28]} />
          <Mat color="#3f3f46" metalness={0.45} roughness={0.4} />
        </mesh>
      </group>
    );
  }

  if (shape === 'oval') {
    return (
      <group>
        <mesh position={[0, topY, 0]} scale={[1, 1, size[1] / size[0]]} geometry={moldedDiscGeometry(size[0] / 2, 0.06, segments)} castShadow receiveShadow>
          <Mat color={topColor} {...topMat} />
        </mesh>
        <mesh position={[0, topY - 0.04, 0]} scale={[1, 1, size[1] / size[0]]} castShadow>
          <cylinderGeometry args={[size[0] / 2 * 1.01, size[0] / 2 * 0.96, 0.035, segments]} />
          <Mat color="#5c4030" finish="wood" roughness={0.5} />
        </mesh>
        {mat.isCloth ? (
          // Nappe drapée : arrondi sur le chant, léger évasement et plis souples vers l'ourlet.
          <mesh position={[0, topY + 0.03, 0]} geometry={drapedSkirtGeometry(size[0] / 2, size[1] / 2, longCloth ? topY + 0.025 : 0.4)} castShadow receiveShadow>
            <SurfaceMat
              color={topColor}
              map={withRepeat(mat.map, 1, 1)}
              normalMap={withRepeat(mat.normalMap ?? null, 1, 1)}
              normalScale={0.6}
              roughness={0.92}
              metalness={0}
              finish="plain"
              sheen={0.45}
              sheenRoughness={0.6}
              side={THREE.DoubleSide}
            />
          </mesh>
        ) : null}
        {longCloth ? null : base ? (
          <TableBase base={base} w={size[0]} d={size[1]} topY={topY - 0.05} round color={baseColor} />
        ) : (
          <>
            <mesh position={[0, topY / 2, 0]} castShadow>
              <cylinderGeometry args={[0.06, 0.1, topY - 0.08, 14]} />
              <Mat color="#6b7280" metalness={0.6} roughness={0.3} />
            </mesh>
            <mesh position={[0, 0.035, 0]} castShadow>
              <cylinderGeometry args={[0.34, 0.38, 0.06, 28]} />
              <Mat color="#44403c" metalness={0.35} roughness={0.45} />
            </mesh>
          </>
        )}
      </group>
    );
  }

  if (isRound) {
    // round banquet
    return (
      <group>
        <mesh position={[0, topY, 0]} geometry={moldedDiscGeometry(size[0] / 2, 0.06, segments)} castShadow receiveShadow>
          <Mat color={topColor} {...topMat} />
        </mesh>
        <mesh position={[0, topY - 0.035, 0]} castShadow>
          <cylinderGeometry args={[size[0] / 2 * 1.015, size[0] / 2 * 0.97, 0.03, segments]} />
          <Mat color="#5c4030" finish="wood" roughness={0.5} />
        </mesh>
        {mat.isCloth ? (
          // Nappe : retombée opaque en lin (même trame que le plateau), drapée en plis souples.
          <mesh position={[0, topY + 0.03, 0]} geometry={drapedSkirtGeometry(size[0] / 2, size[0] / 2, longCloth ? topY + 0.025 : 0.4)} castShadow receiveShadow>
            <SurfaceMat
              color={topColor}
              map={withRepeat(mat.map, 1, 1)}
              normalMap={withRepeat(mat.normalMap ?? null, 1, 1)}
              normalScale={0.6}
              roughness={0.92}
              metalness={0}
              finish="plain"
              sheen={0.45}
              sheenRoughness={0.6}
              side={THREE.DoubleSide}
            />
          </mesh>
        ) : null}
        <mesh position={[0, topY + 0.008, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[size[0] / 2 - 0.01, 0.01, 8, 36]} />
          <Mat color="#d6c4b0" metalness={0.25} roughness={0.4} />
        </mesh>
        {longCloth ? null : base ? (
          <TableBase base={base} w={size[0]} d={size[0]} topY={topY - 0.05} round color={baseColor} />
        ) : (
          <>
            <mesh position={[0, topY / 2, 0]} castShadow>
              <cylinderGeometry args={[0.055, 0.09, topY - 0.08, 16]} />
              <Mat color="#6b7280" metalness={0.65} roughness={0.28} />
            </mesh>
            <mesh position={[0, topY * 0.55, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <torusGeometry args={[0.1, 0.018, 10, 24]} />
              <Mat color="#9ca3af" metalness={0.8} roughness={0.2} />
            </mesh>
            <mesh position={[0, 0.035, 0]} castShadow>
              <cylinderGeometry args={[0.32, 0.38, 0.07, 28]} />
              <Mat color="#3f3f46" metalness={0.4} roughness={0.45} />
            </mesh>
          </>
        )}
      </group>
    );
  }

function createRoundedRectShape(w: number, d: number, r: number): THREE.Shape {
  const shape = new THREE.Shape();
  const x = -w / 2;
  const y = -d / 2;
  shape.moveTo(x + r, y);
  shape.lineTo(x + w - r, y);
  shape.quadraticCurveTo(x + w, y, x + w, y + r);
  shape.lineTo(x + w, y + d - r);
  shape.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  shape.lineTo(x + r, y + d);
  shape.quadraticCurveTo(x, y + d, x, y + d - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);
  return shape;
}

  // rectangular / square
  const legInset = shape === 'square' ? 0.36 : 0.4;
  const withApron = !base || base === 'fourLegs' || base === 'pedestal';

  return (
    <group>
      {roundedTopGeom ? (
        <mesh position={[0, topY + 0.0275, 0]} geometry={roundedTopGeom} castShadow receiveShadow>
          <Mat color={topColor} {...topMat} />
        </mesh>
      ) : (
        <mesh position={[0, topY, 0]} geometry={softBoxGeometry(size[0], 0.055, size[1], mat.isCloth ? 0.012 : 0.008)} castShadow receiveShadow>
          <Mat color={topColor} {...topMat} />
        </mesh>
      )}
      {/* Ceinture sous plateau : absente des piètements légers (tréteaux, épingles, croisillon). */}
      {withApron ? (
        <mesh position={[0, topY - 0.08, 0]} castShadow>
          <boxGeometry args={[size[0] * 0.96, 0.1, size[1] * 0.96]} />
          <Mat color="#4a3728" finish="wood" roughness={0.5} />
        </mesh>
      ) : null}
      {mat.isCloth ? (
        <mesh position={[0, topY + 0.0275, 0]} geometry={drapedRectSkirtGeometry(size[0], size[1], longCloth ? topY + 0.0225 : 0.36)} castShadow receiveShadow>
          <SurfaceMat
            color={topColor}
            map={withRepeat(mat.map, 1, 1)}
            normalMap={withRepeat(mat.normalMap ?? null, 1, 1)}
            normalScale={0.6}
            roughness={0.92}
            metalness={0}
            finish="plain"
            sheen={0.45}
            sheenRoughness={0.6}
            side={THREE.DoubleSide}
          />
        </mesh>
      ) : null}
      {longCloth ? null : base ? (
        <TableBase base={base} w={size[0]} d={size[1]} topY={withApron ? topY - 0.13 : topY - 0.03} round={false} color={baseColor} />
      ) : (
        <>
          {/* Traverses */}
          <mesh position={[0, topY * 0.35, 0]} castShadow>
            <boxGeometry args={[size[0] * 0.72, 0.04, 0.04]} />
            <Mat color="#57534e" metalness={0.3} roughness={0.5} />
          </mesh>
          <mesh position={[0, topY * 0.35, 0]} castShadow>
            <boxGeometry args={[0.04, 0.04, size[1] * 0.72]} />
            <Mat color="#57534e" metalness={0.3} roughness={0.5} />
          </mesh>
          {([-1, 1] as const).flatMap((sx) =>
            ([-1, 1] as const).map((sz) => (
              <group key={`${sx}-${sz}`} position={[sx * size[0] * legInset, 0, sz * size[1] * legInset]}>
                <mesh position={[0, topY / 2, 0]} geometry={softBoxGeometry(0.055, topY - 0.05, 0.055, 0.008)} castShadow>
                  <Mat color="#57534e" metalness={0.4} roughness={0.4} />
                </mesh>
                <mesh position={[0, 0.03, 0]} castShadow>
                  <boxGeometry args={[0.09, 0.05, 0.09]} />
                  <Mat color="#44403c" metalness={0.3} roughness={0.5} />
                </mesh>
              </group>
            )),
          )}
        </>
      )}
    </group>
  );
}

/**
 * Colonne architecturale : base, fût et chapiteau réglables.
 * `color` teinte la matière (ou la remplace pour une colonne peinte / métal),
 * `trimColor` habille la base et le chapiteau (dorure, pierre contrastée…).
 */
export function CatalogueColumn({
  w,
  d,
  height,
  map,
  selected,
  pickable,
  shape = 'round',
  capital = 'classic',
  base = 'classic',
  color,
  trimColor,
  metalness = 0.05,
  roughness = 0.82,
}: {
  w: number;
  d: number;
  height: number;
  map: THREE.Texture | null;
  selected: boolean;
  pickable: boolean;
  shape?: 'round' | 'square' | 'fluted' | 'octagonal' | 'tapered';
  capital?: 'classic' | 'none' | 'tiered' | 'ornate';
  base?: 'classic' | 'none' | 'plinth';
  color?: string;
  trimColor?: string;
  metalness?: number;
  roughness?: number;
}) {
  const r = Math.min(w, d) / 2;
  const raycast = pickable ? undefined : () => null;
  const square = shape === 'square';
  const fluted = shape === 'fluted';
  const sel = '#c7d2fe';
  const body = selected ? sel : color ?? '#ffffff';
  const trim = selected ? sel : trimColor ?? color ?? '#e7e5e4';
  const trimMap = trimColor ? null : map;
  const trimMetal = trimColor ? 0.55 : metalness;
  const trimRough = trimColor ? 0.35 : Math.min(0.9, roughness * 0.92);

  // Base et chapiteau grandissent un peu avec le diamètre, sans dépasser un tiers de la hauteur.
  const baseH = base === 'none' ? 0 : base === 'plinth' ? Math.min(height * 0.18, Math.max(0.3, r * 1.3)) : 0.12;
  const capH = capital === 'none' ? 0 : capital === 'classic' ? 0.14 : Math.min(height * 0.16, Math.max(0.26, r * 1.1));
  const shaftH = Math.max(0.2, height - baseH - capH);
  const shaftY = baseH + shaftH / 2;
  const topR = shape === 'tapered' ? r * 0.74 : r * 0.92;
  const segs = shape === 'octagonal' ? 8 : fluted ? 32 : 24;
  const boxLike = square;

  return (
    <group>
      {/* Base */}
      {base === 'classic' ? (
        <mesh position={[0, baseH / 2, 0]} castShadow receiveShadow raycast={raycast}>
          {boxLike ? <boxGeometry args={[r * 2.2, baseH, r * 2.2]} /> : <cylinderGeometry args={[r * 1.25, r * 1.35, baseH, segs]} />}
          <Mat color={trim} map={trimMap} roughness={trimRough} metalness={trimMetal} />
        </mesh>
      ) : base === 'plinth' ? (
        <>
          <mesh position={[0, baseH * 0.4, 0]} castShadow receiveShadow raycast={raycast}>
            <boxGeometry args={[r * 2.5, baseH * 0.8, r * 2.5]} />
            <Mat color={trim} map={trimMap} roughness={trimRough} metalness={trimMetal} />
          </mesh>
          <mesh position={[0, baseH * 0.9, 0]} castShadow raycast={raycast}>
            {boxLike ? <boxGeometry args={[r * 2.15, baseH * 0.2, r * 2.15]} /> : <cylinderGeometry args={[r * 1.12, r * 1.25, baseH * 0.2, segs]} />}
            <Mat color={trim} map={trimMap} roughness={trimRough} metalness={trimMetal} />
          </mesh>
        </>
      ) : null}
      {/* Fût */}
      <mesh position={[0, shaftY, 0]} castShadow raycast={raycast}>
        {boxLike
          ? <boxGeometry args={[r * 1.7, shaftH, r * 1.7]} />
          : <cylinderGeometry args={[topR, r, shaftH, segs]} />}
        <Mat color={body} map={map} roughness={roughness} metalness={metalness} />
      </mesh>
      {fluted
        ? Array.from({ length: 12 }).map((_, i) => {
            const a = (i / 12) * Math.PI * 2;
            return (
              <mesh key={i} position={[Math.cos(a) * r * 0.9, shaftY, Math.sin(a) * r * 0.9]} castShadow raycast={raycast}>
                <cylinderGeometry args={[r * 0.07, r * 0.075, shaftH * 0.94, 8]} />
                <Mat color={body} map={map} roughness={Math.max(0.2, roughness - 0.1)} metalness={metalness} />
              </mesh>
            );
          })
        : null}
      {/* Chapiteau */}
      {capital === 'classic' ? (
        <mesh position={[0, height - capH / 2, 0]} castShadow raycast={raycast}>
          {boxLike ? <boxGeometry args={[r * 2.15, capH, r * 2.15]} /> : <cylinderGeometry args={[r * 1.3, topR * 1.2, capH, segs]} />}
          <Mat color={trim} map={trimMap} roughness={trimRough} metalness={trimMetal} />
        </mesh>
      ) : capital === 'tiered' ? (
        <>
          <mesh position={[0, height - capH * 0.8, 0]} castShadow raycast={raycast}>
            {boxLike ? <boxGeometry args={[r * 1.95, capH * 0.4, r * 1.95]} /> : <cylinderGeometry args={[r * 1.15, topR * 1.08, capH * 0.4, segs]} />}
            <Mat color={trim} map={trimMap} roughness={trimRough} metalness={trimMetal} />
          </mesh>
          <mesh position={[0, height - capH * 0.3, 0]} castShadow raycast={raycast}>
            {boxLike ? <boxGeometry args={[r * 2.35, capH * 0.6, r * 2.35]} /> : <cylinderGeometry args={[r * 1.38, r * 1.2, capH * 0.6, segs]} />}
            <Mat color={trim} map={trimMap} roughness={trimRough} metalness={trimMetal} />
          </mesh>
        </>
      ) : capital === 'ornate' ? (
        <>
          {/* Corbeille évasée, couronne de feuilles et tailloir carré. */}
          <mesh position={[0, height - capH * 0.55, 0]} castShadow raycast={raycast}>
            <cylinderGeometry args={[r * 1.22, topR * 1.02, capH * 0.7, 24]} />
            <Mat color={trim} map={trimMap} roughness={trimRough} metalness={trimMetal} />
          </mesh>
          {Array.from({ length: 10 }).map((_, i) => {
            const a = (i / 10) * Math.PI * 2;
            return (
              <mesh
                key={`leaf-${i}`}
                position={[Math.cos(a) * r * 1.08, height - capH * 0.62, Math.sin(a) * r * 1.08]}
                rotation={[0, -a, 0]}
                scale={[0.45, 1, 1]}
                castShadow
                raycast={raycast}
              >
                <sphereGeometry args={[Math.max(0.03, capH * 0.28), 8, 6]} />
                <Mat color={trim} map={trimMap} roughness={trimRough} metalness={trimMetal} />
              </mesh>
            );
          })}
          <mesh position={[0, height - capH * 0.1, 0]} castShadow raycast={raycast}>
            <boxGeometry args={[r * 2.6, capH * 0.2, r * 2.6]} />
            <Mat color={trim} map={trimMap} roughness={trimRough} metalness={trimMetal} />
          </mesh>
        </>
      ) : null}
    </group>
  );
}

/** Pseudo-aléatoire stable pour disposer les fleurs sans « clignoter » à chaque rendu. */
function flowerRand(i: number, k: number) {
  const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** Tige de hauteur 1 et cœur de tournesol, au format des formes végétales (couleur par sommet). */
function shadedGeometry(g: THREE.BufferGeometry, scaleY: number, y: number): THREE.BufferGeometry {
  g.scale(1, scaleY, 1).translate(0, y, 0);
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
  return g;
}
const FLOWER_STEM_GEO = shadedGeometry(new THREE.CylinderGeometry(0.012, 0.015, 1, 6, 1), 1, 0.5);
const SUNFLOWER_HEART_GEO = shadedGeometry(new THREE.SphereGeometry(0.36, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0.4, 0.05);

/**
 * Composition florale en pot : vasque céramique, feuillage et fleurs selon l’espèce
 * (roses, tulipes, orchidées, tournesols, lavande ou bouquet mixte) et la couleur choisies.
 */
export function CatalogueFlower({
  w,
  d,
  height,
  color,
  selected,
  flowerType = 'boquet',
}: {
  w: number;
  d: number;
  height: number;
  color: string;
  selected: boolean;
  map?: THREE.Texture | null;
  flowerType?: string;
}) {
  // Taille réelle bornée : une jardinière reste entre 35 cm et 1,2 m de diamètre.
  const span = Math.max(0.35, Math.min(1.2, Math.min(w, d)));
  const potR = span * 0.32;
  const potH = Math.max(0.28, Math.min(0.6, height * 0.5));
  const tint = selected ? '#fda4af' : color;
  const type = flowerType;
  const dome = type !== 'orchidee' && type !== 'tournesol' && type !== 'lavande' && type !== 'tulipe';
  const vase = useMemo(() => {
    const profile: Array<[number, number]> = [
      [0, 0], [0.7, 0], [0.73, 0.015], [0.78, 0.12], [0.9, 0.55], [0.97, 0.9], [1.03, 0.94], [1.04, 0.975], [1.02, 1], [0.95, 1], [0.92, 0.96], [0.9, 0.9], [0, 0.9],
    ];
    return new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x * potR, y * potH)), 40);
  }, [potR, potH]);
  const { blooms, stems, foliage } = useMemo(() => {
    const count = type === 'tournesol' ? 7 : type === 'lavande' ? 34 : type === 'tulipe' ? 15 : 0;
    const base = potH * 0.9;
    const bloomItems: Sprig[] = [];
    const stemItems: Sprig[] = [];
    for (let i = 0; i < count; i += 1) {
      const a = i * GOLDEN_ANGLE;
      const out = Math.sqrt((i + 0.5) / count);
      const lean = type === 'tournesol' ? 0.55 : 0.42;
      const dir = new THREE.Vector3(Math.cos(a) * out * lean, 1, Math.sin(a) * out * lean).normalize();
      const len = span * (type === 'tournesol' ? 0.62 : 0.5) * (0.85 + 0.3 * flowerRand(i, 7)) * (1.08 - out * 0.18);
      const from = new THREE.Vector3(Math.cos(a) * out * potR * 0.7, base, Math.sin(a) * out * potR * 0.7);
      const tip = from.clone().addScaledVector(dir, len);
      stemItems.push({ at: from.toArray(), dir: dir.toArray(), size: len, color: '#5b8043' });
      bloomItems.push({
        at: tip.toArray(),
        // Le tournesol regarde vers l’extérieur, les autres dans l’axe de la tige.
        dir: type === 'tournesol' ? [Math.cos(a) * (0.5 + out), 0.75, Math.sin(a) * (0.5 + out)] : dir.toArray(),
        size: span * (type === 'tournesol' ? 0.15 : type === 'lavande' ? 0.2 : 0.052) * (0.9 + 0.2 * flowerRand(i, 6)),
        spin: flowerRand(i, 5) * 6.28,
        color: varyColor(type === 'tournesol' ? '#fbbf24' : tint, i, 0.08),
      });
    }
    const leafCount = type === 'orchidee' ? 7 : type === 'lavande' ? 22 : dome ? 14 : 18;
    const leafItems: Sprig[] = Array.from({ length: leafCount }, (_, i) => {
      const a = i * GOLDEN_ANGLE + 0.4;
      const open = type === 'orchidee' ? 1.1 : dome ? 1.3 : 0.35 + flowerRand(i, 1) * 0.6;
      return {
        at: [Math.cos(a) * potR * 0.35, base, Math.sin(a) * potR * 0.35],
        dir: [Math.cos(a) * open, 1, Math.sin(a) * open],
        size: span * (type === 'orchidee' ? 0.34 : type === 'lavande' ? 0.26 : 0.4) * (0.8 + 0.35 * flowerRand(i, 2)),
        // La feuille retombe vers l’extérieur du pot.
        spin: Math.PI / 2 - a,
        color: varyColor(i % 2 ? '#4a7340' : '#5d874c', i, 0.06),
      };
    });
    return { blooms: bloomItems, stems: stemItems, foliage: leafItems };
  }, [type, dome, span, potR, potH, tint]);
  const domeColors = type === 'boquet' ? ['#fdf2f8', tint, '#fffbeb', '#f3b6cf', tint] : [tint];

  return (
    <group>
      {/* Vasque céramique évasée, lèvre roulée */}
      <mesh geometry={vase} castShadow receiveShadow>
        <SurfaceMat color="#ece7df" finish="ceramic" roughness={0.35} />
      </mesh>
      <mesh position={[0, potH * 0.905, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[potR * 0.9, 28]} />
        <meshStandardMaterial color="#3f2d20" roughness={1} />
      </mesh>
      <Sprigs geometry={type === 'tulipe' || type === 'lavande' ? leafGeometry(type === 'lavande' ? 0.05 : 0.11, 0.3) : leafGeometry(0.24, 0.4)} items={foliage} roughness={0.6} />
      {dome ? (
        <group position={[0, potH + span * 0.13, 0]}>
          <BloomDome radius={span * 0.36} colors={domeColors} count={30} reach={0.62} leaves={12} light={false} />
        </group>
      ) : type === 'orchidee' ? (
        <OrchidStems height={span * 0.85} spread={span * 0.24} y={potH * 0.9} color={tint} />
      ) : (
        <>
          <Sprigs geometry={FLOWER_STEM_GEO} items={stems} roughness={0.8} castShadow={false} />
          <Sprigs geometry={type === 'tournesol' ? rayFlowerGeometry() : type === 'lavande' ? lavenderGeometry() : tulipGeometry()} items={blooms} roughness={0.55} />
          {type === 'tournesol' ? <Sprigs geometry={SUNFLOWER_HEART_GEO} items={blooms.map((b) => ({ ...b, color: '#4a2c16' }))} roughness={0.95} /> : null}
        </>
      )}
    </group>
  );
}

/** Réchaud traiteur : cadre sur pieds, cuve, couvercle roll-top et brûleurs, fusionnés en une pièce. */
function chafingDishGeometry(): THREE.BufferGeometry {
  return cachedGeometry('chafer', () => {
    // Couvercle : demi-ellipse extrudée dans la longueur, chants adoucis.
    const profile = new THREE.Shape();
    profile.absellipse(0, 0, 0.155, 0.13, 0, Math.PI, false, 0);
    const lid = new THREE.ExtrudeGeometry(profile, { depth: 0.44, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.014, bevelSegments: 2, curveSegments: 14 });
    lid.translate(0, 0, -0.22).rotateY(Math.PI / 2);
    const legs = ([-1, 1] as const).flatMap((sx) =>
      ([-1, 1] as const).map((sz) => ({ g: legGeometry(0.13, 0.011, 0.008), pos: [sx * 0.23, 0.065, sz * 0.14] as [number, number, number], rot: [sz * 0.08, 0, -sx * 0.08] as [number, number, number] })),
    );
    return mergeParts([
      ...legs,
      { g: softBoxGeometry(0.54, 0.022, 0.35, 0.008), pos: [0, 0.135, 0] },
      { g: softBoxGeometry(0.5, 0.075, 0.32, 0.02), pos: [0, 0.112, 0] },
      { g: lid, pos: [0, 0.15, 0] },
      ...([-1, 1] as const).map((s) => ({ g: legGeometry(0.03, 0.007, 0.007), pos: [s * 0.055, 0.3, 0.02] as [number, number, number] })),
      // Brûleurs sous la cuve
      ...([-1, 1] as const).map((s) => ({ g: legGeometry(0.045, 0.034, 0.034), pos: [s * 0.13, 0.024, 0] as [number, number, number] })),
    ]);
  });
}

export function CatalogueBuffet({
  w,
  d,
  height,
  map,
  baseColor,
  selected,
  hasCouverts,
}: {
  w: number;
  d: number;
  height: number;
  map: THREE.Texture | null;
  baseColor: string;
  selected: boolean;
  hasCouverts?: boolean;
}) {
  // Buffet traiteur réaliste : table nappée jusqu’au sol, réchauds (chafing dishes), piles d’assiettes.
  void map;
  const topY = Math.max(0.76, Math.min(0.95, height));
  const clothColor = selected ? '#c7d2fe' : '#f7f3ea';
  const skirtColor = selected ? '#c7d2fe' : baseColor && baseColor !== '#8b6914' ? baseColor : '#e9e1d2';
  const usable = Math.max(0.6, w - 0.5);
  const chafers = Math.max(1, Math.min(8, Math.floor(usable / 0.62)));
  return (
    <group>
      {/* Plateau nappé */}
      <mesh position={[0, topY - 0.02, 0]} geometry={softBoxGeometry(w, 0.04, d, 0.012)} castShadow receiveShadow>
        <SurfaceMat color={clothColor} finish="linen" roughness={0.85} repeat={[w * 3, d * 3]} />
      </mesh>
      {/* Juponnage plissé jusqu’au sol, puis retombée de la nappe par-dessus */}
      <mesh position={[0, topY - 0.012, 0]} geometry={drapedRectSkirtGeometry(w - 0.05, d - 0.05, topY - 0.02, 0.04, 0.016)} castShadow receiveShadow>
        <Mat color={skirtColor} finish="linen" roughness={0.85} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, topY - 0.004, 0]} geometry={drapedRectSkirtGeometry(w + 0.03, d + 0.03, 0.18)} castShadow receiveShadow>
        <Mat color={clothColor} finish="linen" roughness={0.85} side={THREE.DoubleSide} />
      </mesh>
      {/* Runner doré */}
      <mesh position={[0, topY + 0.003, 0]} receiveShadow>
        <boxGeometry args={[w * 0.98, 0.004, Math.min(0.36, d * 0.4)]} />
        <Mat color="#d6c08a" finish="linen" roughness={0.6} />
      </mesh>
      {hasCouverts !== false && (
        <>
          {/* Réchauds inox : cuve, couvercle bombé, pieds */}
          {Array.from({ length: chafers }).map((_, i) => {
            const x = ((i + 0.5) / chafers - 0.5) * usable - 0.2;
            return (
              <group key={`ch-${i}`} position={[x, topY, 0]}>
                <mesh geometry={chafingDishGeometry()} castShadow receiveShadow>
                  <SurfaceMat color="#e2e3e6" finish="chrome" roughness={0.22} metalness={0.9} envMapIntensity={1.6} />
                </mesh>
                <mesh position={[0, 0.315, 0.02]} rotation={[0, 0, Math.PI / 2]} castShadow>
                  <capsuleGeometry args={[0.009, 0.13, 4, 8]} />
                  <Mat color="#18181b" roughness={0.4} />
                </mesh>
              </group>
            );
          })}
          {/* Pile d’assiettes + couverts roulés en bout de buffet */}
          <group position={[w / 2 - 0.2, topY, 0]}>
            {Array.from({ length: 8 }).map((_, i) => (
              <mesh key={i} position={[0, 0.008 + i * 0.012, 0]} castShadow>
                <cylinderGeometry args={[0.13, 0.12, 0.01, 24]} />
                <Mat color="#fafaf9" finish="ceramic" roughness={0.25} />
              </mesh>
            ))}
            {[-0.06, 0, 0.06].map((z) => (
              <mesh key={z} position={[0, 0.02, 0.2 + z * 0.4]} rotation={[0, 0, Math.PI / 2]} castShadow>
                <cylinderGeometry args={[0.018, 0.018, 0.2, 8]} />
                <Mat color="#f5f5f4" finish="linen" roughness={0.85} />
              </mesh>
            ))}
          </group>
        </>
      )}
    </group>
  );
}
