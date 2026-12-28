'use client';

/**
 * Mobilier résidentiel 3D (lit, dressing, mur TV, cuisine, salle de bain…),
 * dans l’esprit « maquette bois clair » d’une visite d’appartement témoin.
 * Chaque modèle remplit l’empreinte w × d (mètres) du plan ; la face
 * « usage » (pied du lit, façade, assise) regarde +Z.
 */

import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { SurfaceMat } from '@/components/room/SurfaceMaterial';
import { cachedGeometry, legGeometry, moldedDiscGeometry } from '@/components/room/furnitureGeometry';
import { beddingGeometry, channelPanelGeometry, joineryBox, pillowGeometry, sofaGeometries } from '@/components/room/upholsteryGeometry';
import type { HomeFurnitureStyle, HomeMetalFinish } from '@/lib/roomHomeFurniture';
import {
  BuiltInBathtub,
  ClawfootBathtub,
  IslandBathtub,
  MetalMat,
  Toilet,
  TowelRail,
  VesselSink,
  WalkInShower,
} from '@/components/room/BathroomMeshes';

type Props = { w: number; d: number; color?: string; selected?: boolean; metalFinish?: HomeMetalFinish };

const SEL = '#c7d2fe';
const OAK = '#d8b98c';
const OAK_DARK = '#b98d5c';
const LINEN = '#f3eee4';
const BOUCLE = '#e8dcc6';
const STONE = '#ece7dd';
const BRASS = '#b08d57';

function tint(color: string, selected?: boolean) {
  return selected ? SEL : color;
}

function Wood({ color, selected }: { color: string; selected?: boolean }) {
  return <SurfaceMat color={tint(color, selected)} finish="wood" roughness={0.62} />;
}

function Lamp({ position, height = 0.42 }: { position: [number, number, number]; height?: number }) {
  return (
    <group position={position}>
      <mesh position={[0, height * 0.35, 0]}>
        <cylinderGeometry args={[0.012, 0.02, height * 0.7, 10]} />
        <SurfaceMat color={BRASS} finish="brass" />
      </mesh>
      <mesh position={[0, height * 0.82, 0]} castShadow>
        <cylinderGeometry args={[0.09, 0.13, 0.16, 18, 1, true]} />
        <meshStandardMaterial color="#fff7e6" emissive="#ffd9a0" emissiveIntensity={0.55} side={2} />
      </mesh>
    </group>
  );
}

function Bed({ w, d, color, selected }: Props) {
  const frame = tint(color ?? OAK, selected);
  const baseH = 0.3;
  const mattressH = 0.24;
  const headH = 1.05;
  const topY = baseH + mattressH - 0.03;
  const mw = w - 0.08;
  const len = d - 0.2;
  const duvetLen = len * 0.68;
  const cover = tint('#e6d8bf', selected);
  return (
    <group>
      {/* sommier bois */}
      <mesh position={[0, 0.06 + (baseH - 0.06) / 2, 0.04]} geometry={joineryBox(w, baseH - 0.06, d - 0.08)} castShadow receiveShadow>
        <SurfaceMat color={frame} finish="wood" roughness={0.62} />
      </mesh>
      <mesh position={[0, 0.03, 0.02]}>
        <boxGeometry args={[w - 0.16, 0.06, d - 0.24]} />
        <SurfaceMat color="#2b221a" finish="plain" roughness={0.9} />
      </mesh>
      {/* tête de lit cannelée */}
      <mesh position={[0, 0.02, -d / 2 + 0.06]} geometry={channelPanelGeometry(w + 0.06, headH - 0.02, 0.12)} castShadow receiveShadow>
        <SurfaceMat color={tint(BOUCLE, selected)} finish="boucle" repeat={5} />
      </mesh>
      {/* matelas et drap */}
      <mesh position={[0, baseH + mattressH / 2 - 0.03, 0.05]} geometry={joineryBox(mw, mattressH, len, 0.06)} castShadow receiveShadow>
        <SurfaceMat color={LINEN} finish="linen" repeat={4} />
      </mesh>
      {/* couette, retombée sur les côtés et au pied */}
      <mesh position={[0, topY, 0.05 + len / 2 - duvetLen / 2]} geometry={beddingGeometry({ w: mw, len: duvetLen, drop: 0.26, loft: 0.045, foot: true, seed: 1 })} castShadow receiveShadow>
        <SurfaceMat color={cover} finish="linen" repeat={4} side={2} />
      </mesh>
      {/* revers de la couette */}
      <mesh position={[0, topY + 0.03, 0.05 + len / 2 - duvetLen + 0.12]} geometry={beddingGeometry({ w: mw + 0.03, len: 0.3, drop: 0.22, loft: 0.035, foot: false, seed: 3 })} castShadow receiveShadow>
        <SurfaceMat color="#fbf8f2" finish="linen" repeat={4} side={2} />
      </mesh>
      {/* plaid */}
      <mesh position={[0, topY + 0.05, d / 2 - 0.5]} geometry={beddingGeometry({ w: mw + 0.05, len: 0.46, drop: 0.3, loft: 0.03, foot: false, seed: 5 })} castShadow receiveShadow>
        <SurfaceMat color="#a98b63" finish="boucle" repeat={5} side={2} />
      </mesh>
      {/* oreillers, puis coussins devant */}
      {([-1, 1] as const).map((s) => (
        <group key={s}>
          <mesh position={[s * w * 0.235, topY + 0.2, -d / 2 + 0.27]} rotation={[0.95, 0, s * 0.03]} geometry={pillowGeometry(w * 0.42, 0.2, 0.48, s + 2)} castShadow receiveShadow>
            <SurfaceMat color="#fbf8f2" finish="linen" repeat={4} />
          </mesh>
          <mesh position={[s * w * 0.15, topY + 0.18, -d / 2 + 0.45]} rotation={[0.95, 0, -s * 0.06]} geometry={pillowGeometry(0.42, 0.16, 0.38, s + 6)} castShadow receiveShadow>
            <SurfaceMat color={s > 0 ? '#c9b18c' : '#a98b63'} finish="boucle" repeat={5} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Matelas posé sur des palettes : linge froissé, un oreiller, pas de tête de lit. */
function LowBed({ w, d, color, selected }: Props) {
  const palletH = 0.15;
  const mattressH = 0.2;
  const topY = palletH + mattressH;
  const cover = tint(color ?? '#d9cdb8', selected);
  const boards = Math.max(4, Math.round(d / 0.2));
  const runners = Math.max(3, Math.round(w / 0.6) + 1);
  const pallet = tint('#c49a68', selected);
  return (
    <group>
      {Array.from({ length: runners }).map((_, i) => (
        <mesh key={`r${i}`} position={[-w / 2 + 0.05 + (i * (w - 0.1)) / (runners - 1), palletH / 2 - 0.01, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.09, palletH - 0.02, d]} />
          <SurfaceMat color={pallet} finish="wood" roughness={0.85} />
        </mesh>
      ))}
      {Array.from({ length: boards }).map((_, i) => (
        <mesh key={`b${i}`} position={[0, palletH - 0.01, -d / 2 + (i + 0.5) * (d / boards)]} castShadow receiveShadow>
          <boxGeometry args={[w, 0.02, (d / boards) * 0.72]} />
          <SurfaceMat color={i % 3 === 1 ? tint('#b58a59', selected) : pallet} finish="wood" roughness={0.85} />
        </mesh>
      ))}
      <mesh position={[0, palletH + mattressH / 2, 0]} geometry={joineryBox(w - 0.06, mattressH, d - 0.06, 0.06)} castShadow receiveShadow>
        <SurfaceMat color={LINEN} finish="linen" repeat={4} />
      </mesh>
      <mesh position={[0, topY + 0.004, d / 2 - 0.02 - d * 0.33]} geometry={beddingGeometry({ w: w - 0.04, len: d * 0.66, drop: 0.16, loft: 0.05, foot: true, seed: 9 })} castShadow receiveShadow>
        <SurfaceMat color={cover} finish="linen" repeat={4} side={2} />
      </mesh>
      <mesh position={[-w * 0.14, topY + 0.07, -d / 2 + 0.28]} rotation={[0.12, 0.12, 0]} geometry={pillowGeometry(Math.min(0.62, w * 0.46), 0.15, 0.42, 4)} castShadow receiveShadow>
        <SurfaceMat color="#fbf8f2" finish="linen" repeat={4} />
      </mesh>
    </group>
  );
}

/** Armoire fermée : caisson, portes battantes affleurantes et poignées. */
function Closet({ w, d, color, selected }: Props) {
  const h = 2.1;
  const wood = color ?? OAK;
  const doors = Math.max(1, Math.round(w / 0.5));
  const doorW = (w - 0.03) / doors;
  return (
    <group>
      <mesh position={[0, h / 2 + 0.03, -0.012]} geometry={joineryBox(w, h - 0.06, d - 0.024)} castShadow receiveShadow>
        <SurfaceMat color={tint(wood, selected)} finish="wood" roughness={0.62} vertical />
      </mesh>
      <mesh position={[0, 0.03, 0]}>
        <boxGeometry args={[w - 0.04, 0.06, d - 0.08]} />
        <SurfaceMat color="#2b221a" finish="plain" roughness={0.9} />
      </mesh>
      {Array.from({ length: doors }).map((_, i) => {
        const x = -w / 2 + 0.015 + (i + 0.5) * doorW;
        // Les portes s’ouvrent par paires : la poignée est du côté de la voisine.
        const pull = doors === 1 ? 1 : i % 2 === 0 ? 1 : -1;
        return (
          <group key={i} position={[x, h / 2 + 0.03, d / 2 - 0.012]}>
            <mesh geometry={joineryBox(doorW - 0.006, h - 0.1, 0.022, 0.004)} castShadow receiveShadow>
              <SurfaceMat color={tint(wood, selected)} finish="wood" roughness={0.6} vertical />
            </mesh>
            <mesh position={[pull * (doorW / 2 - 0.05), -0.02, 0.026]} castShadow>
              <boxGeometry args={[0.012, 0.18, 0.016]} />
              <SurfaceMat color="#6f6a63" finish="metal" />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

const SHIRTS = ['#f4f1ea', '#2f3b4c', '#c9b18c', '#8b2f38', '#5f7f9b', '#e6d8bf', '#3d4a3a', '#d6d9dd', '#7a5a45', '#1f2226'];

/** Portant métallique : deux montants, une barre, des chemises sur cintres. */
function ClothesRack({ w, d, color, selected }: Props) {
  const h = 1.62;
  const metal = tint(color ?? '#2b2c30', selected);
  const barY = h - 0.03;
  const count = Math.max(4, Math.round((w - 0.16) / 0.075));
  return (
    <group>
      {([-1, 1] as const).map((s) => (
        <group key={s} position={[s * (w / 2 - 0.02), 0, 0]}>
          <mesh position={[0, h / 2, 0]} castShadow>
            <cylinderGeometry args={[0.014, 0.014, h, 14]} />
            <SurfaceMat color={metal} finish="metal" />
          </mesh>
          <mesh position={[0, 0.04, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.014, 0.014, d, 12]} />
            <SurfaceMat color={metal} finish="metal" />
          </mesh>
        </group>
      ))}
      {[barY, 0.18].map((y) => (
        <mesh key={y} position={[0, y, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.013, 0.013, w - 0.04, 14]} />
          <SurfaceMat color={metal} finish="metal" />
        </mesh>
      ))}
      {Array.from({ length: count }).map((_, i) => {
        const x = -w / 2 + 0.1 + (i + 0.5) * ((w - 0.2) / count);
        const len = 0.72 + ((i * 7) % 5) * 0.045;
        const wide = Math.min(d * 0.92, 0.46) * (0.9 + ((i * 3) % 4) * 0.033);
        const fabric = tint(SHIRTS[(i * 3 + 1) % SHIRTS.length], selected);
        return (
          <group key={i} position={[x, barY, 0]} rotation={[0, ((i % 3) - 1) * 0.1, 0]}>
            {/* crochet du cintre */}
            <mesh position={[0, -0.03, 0]}>
              <cylinderGeometry args={[0.003, 0.003, 0.07, 6]} />
              <SurfaceMat color="#b9bcc2" finish="chrome" />
            </mesh>
            <mesh position={[0, -0.09, 0]} geometry={shirtGeometry(wide, len)} castShadow receiveShadow>
              <SurfaceMat color={fabric} finish="linen" repeat={3} side={2} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

/** Chemise pendue, vue de profil dans le portant : épaules tombantes, manches le long du corps. */
function shirtGeometry(width: number, len: number) {
  return cachedGeometry(`shirt:${Math.round(width * 100)}:${Math.round(len * 100)}`, () => {
    const half = width / 2;
    const body = half * 0.68;
    const shape = new THREE.Shape();
    shape.moveTo(-0.05, 0);
    shape.lineTo(-body, -0.075);
    shape.lineTo(-half, -0.2);
    shape.lineTo(-half * 0.97, -len * 0.74);
    shape.lineTo(-half * 0.76, -len * 0.75);
    shape.lineTo(-body * 0.94, -0.26);
    shape.lineTo(-body, -len);
    shape.lineTo(body, -len);
    shape.lineTo(body * 0.94, -0.26);
    shape.lineTo(half * 0.76, -len * 0.75);
    shape.lineTo(half * 0.97, -len * 0.74);
    shape.lineTo(half, -0.2);
    shape.lineTo(body, -0.075);
    shape.lineTo(0.05, 0);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.018, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2 });
    geo.translate(0, 0, -0.009);
    // Le portant range les chemises de profil : leur largeur suit la profondeur du meuble.
    geo.rotateY(Math.PI / 2);
    return geo;
  });
}

/** Commode : trois rangs de tiroirs. */
function Dresser({ w, d, color, selected }: Props) {
  const h = 0.85;
  const wood = tint(color ?? OAK, selected);
  const cols = w > 0.9 ? 2 : 1;
  const rowH = (h - 0.14) / 3;
  const colW = (w - 0.04) / cols;
  return (
    <group>
      <mesh position={[0, h / 2 + 0.03, -0.01]} geometry={joineryBox(w, h - 0.06, d - 0.02)} castShadow receiveShadow>
        <SurfaceMat color={wood} finish="wood" roughness={0.6} />
      </mesh>
      {([-1, 1] as const).flatMap((sx) => ([-1, 1] as const).map((sz) => (
        <mesh key={`${sx}${sz}`} position={[sx * (w / 2 - 0.06), 0.03, sz * (d / 2 - 0.06)]}>
          <boxGeometry args={[0.05, 0.06, 0.05]} />
          <Wood color={OAK_DARK} selected={selected} />
        </mesh>
      )))}
      {Array.from({ length: 3 * cols }).map((_, i) => {
        const row = Math.floor(i / cols);
        const x = -w / 2 + 0.02 + ((i % cols) + 0.5) * colW;
        const y = 0.09 + (row + 0.5) * rowH;
        return (
          <group key={i} position={[x, y, d / 2 - 0.012]}>
            <mesh geometry={joineryBox(colW - 0.012, rowH - 0.012, 0.022, 0.004)} castShadow receiveShadow>
              <SurfaceMat color={wood} finish="wood" roughness={0.58} />
            </mesh>
            <mesh position={[0, 0, 0.024]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.014, 0.011, 0.024, 16]} />
              <SurfaceMat color={BRASS} finish="brass" />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

/** Une valise rigide debout : coque nervurée, poignée et roulettes. */
function Suitcase({ x, z = 0, w, h, d, color, turn = 0, selected }: { x: number; z?: number; w: number; h: number; d: number; color: string; turn?: number; selected?: boolean }) {
  const shell = tint(color, selected);
  return (
    <group position={[x, 0, z]} rotation={[0, turn, 0]}>
      <mesh position={[0, 0.05 + (h - 0.05) / 2, 0]} geometry={joineryBox(w, h - 0.05, d, 0.045)} castShadow receiveShadow>
        <SurfaceMat color={shell} finish="lacquer" roughness={0.45} />
      </mesh>
      {([-0.3, -0.1, 0.1, 0.3] as const).map((r) => (
        <mesh key={r} position={[r * w, 0.05 + (h - 0.05) / 2, d / 2]} geometry={joineryBox(w * 0.06, h * 0.78, 0.014, 0.005)} castShadow>
          <SurfaceMat color={shell} finish="lacquer" roughness={0.5} />
        </mesh>
      ))}
      <mesh position={[0, 0.05 + (h - 0.05) / 2, 0]}>
        <boxGeometry args={[w + 0.003, h - 0.15, 0.012]} />
        <SurfaceMat color="#17181b" finish="plain" roughness={0.7} />
      </mesh>
      <mesh position={[0, h + 0.02, 0]} geometry={joineryBox(w * 0.36, 0.022, 0.03, 0.008)} castShadow>
        <SurfaceMat color="#17181b" finish="plain" roughness={0.6} />
      </mesh>
      {([-1, 1] as const).flatMap((sx) => ([-1, 1] as const).map((sz) => (
        <mesh key={`${sx}${sz}`} position={[sx * (w / 2 - 0.05), 0.026, sz * (d / 2 - 0.05)]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.026, 0.026, 0.022, 14]} />
          <SurfaceMat color="#17181b" finish="plain" roughness={0.6} />
        </mesh>
      )))}
    </group>
  );
}

/** Valises, sac souple et carton entassés, autant que l’emprise en contient. */
function Luggage({ w, d, color, selected }: Props) {
  const main = color ?? '#33475b';
  const single = w < 0.75;
  const caseD = Math.min(0.28, d * 0.55);
  const bagW = Math.min(0.58, w * 0.5);
  return (
    <group>
      <Suitcase x={single ? 0 : -w / 2 + 0.25} z={-d / 2 + caseD / 2 + 0.03} w={Math.min(0.46, w * 0.92)} h={0.7} d={caseD} color={main} turn={0.04} selected={selected} />
      {single ? null : (
        <>
          {/* carton, puis sac de voyage posé dessus */}
          <mesh position={[w / 2 - bagW / 2 - 0.02, 0.17, -d / 2 + Math.min(0.42, d * 0.8) / 2 + 0.02]} rotation={[0, -0.06, 0]} geometry={joineryBox(bagW, 0.34, Math.min(0.42, d * 0.8), 0.006)} castShadow receiveShadow>
            <SurfaceMat color={tint('#b98f61', selected)} finish="plain" roughness={0.92} />
          </mesh>
          <mesh position={[w / 2 - bagW / 2 - 0.02, 0.34 + 0.13, -d / 2 + 0.22]} rotation={[0, 0.08, 0]} geometry={joineryBox(bagW * 0.96, 0.27, Math.min(0.32, d * 0.62), 0.11)} castShadow receiveShadow>
            <SurfaceMat color={tint('#5b4636', selected)} finish="fabric" repeat={4} />
          </mesh>
          <mesh position={[w / 2 - bagW / 2 - 0.02, 0.6, -d / 2 + 0.22]} rotation={[0, 0.08, 0]} castShadow>
            <torusGeometry args={[0.09, 0.011, 8, 24, Math.PI]} />
            <SurfaceMat color="#2b211a" finish="leather" />
          </mesh>
          {w > 1 ? <Suitcase x={-w / 2 + 0.62} z={-d / 2 + 0.16} w={0.36} h={0.54} d={Math.min(0.22, d * 0.45)} color="#8b2f38" turn={-0.12} selected={selected} /> : null}
        </>
      )}
    </group>
  );
}

function Nightstand({ w, d, color, selected }: Props) {
  const h = 0.52;
  return (
    <group>
      <RoundedBox args={[w, h, d]} radius={0.02} smoothness={2} position={[0, h / 2, 0]} castShadow receiveShadow>
        <Wood color={color ?? OAK_DARK} selected={selected} />
      </RoundedBox>
      <mesh position={[0, h * 0.55, d / 2 + 0.002]}>
        <boxGeometry args={[w * 0.6, 0.012, 0.01]} />
        <SurfaceMat color={BRASS} finish="brass" />
      </mesh>
      <Lamp position={[0, h, 0]} height={0.4} />
    </group>
  );
}

function Wardrobe({ w, d, color, selected }: Props) {
  const h = 2.25;
  const wood = color ?? OAK;
  const bays = Math.max(1, Math.round(w / 0.8));
  const bayW = w / bays;
  const clothes = ['#f5f0e6', '#c8b08a', '#8a7055', '#e4d6bf', '#6b5b4a', '#d9c3a0'];
  return (
    <group>
      {/* caisson ouvert : fond, côtés, dessus, socle */}
      <mesh position={[0, h / 2, -d / 2 + 0.01]} receiveShadow>
        <boxGeometry args={[w, h, 0.02]} />
        <Wood color={wood} selected={selected} />
      </mesh>
      {Array.from({ length: bays + 1 }).map((_, i) => (
        <mesh key={`side${i}`} position={[-w / 2 + i * bayW, h / 2, 0]} castShadow>
          <boxGeometry args={[0.025, h, d]} />
          <Wood color={wood} selected={selected} />
        </mesh>
      ))}
      <mesh position={[0, h - 0.015, 0]} castShadow>
        <boxGeometry args={[w, 0.03, d]} />
        <Wood color={wood} selected={selected} />
      </mesh>
      <mesh position={[0, 0.05, 0]}>
        <boxGeometry args={[w, 0.1, d]} />
        <Wood color={OAK_DARK} selected={selected} />
      </mesh>
      {/* étagère haute + tringle + vêtements */}
      {Array.from({ length: bays }).map((_, b) => {
        const cx = -w / 2 + (b + 0.5) * bayW;
        const hangers = Math.max(3, Math.round((bayW - 0.1) / 0.09));
        return (
          <group key={`bay${b}`}>
            <mesh position={[cx, h - 0.35, 0]}>
              <boxGeometry args={[bayW - 0.03, 0.025, d - 0.04]} />
              <Wood color={wood} selected={selected} />
            </mesh>
            <mesh position={[cx, h - 0.48, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.012, 0.012, bayW - 0.05, 8]} />
              <SurfaceMat color={BRASS} finish="brass" />
            </mesh>
            {b % 2 === 0
              ? Array.from({ length: hangers }).map((__, k) => {
                  const len = 0.75 + ((k * 37 + b * 11) % 5) * 0.12;
                  return (
                    <mesh key={k} position={[cx - (bayW - 0.12) / 2 + (k + 0.5) * ((bayW - 0.12) / hangers), h - 0.5 - len / 2, 0]} castShadow>
                      <boxGeometry args={[0.035, len, d * 0.62]} />
                      <SurfaceMat color={clothes[(k + b) % clothes.length]} finish="linen" />
                    </mesh>
                  );
                })
              : [0.45, 0.85, 1.25].map((y, k) => (
                  <group key={k}>
                    <mesh position={[cx, y, 0]}>
                      <boxGeometry args={[bayW - 0.03, 0.025, d - 0.04]} />
                      <Wood color={wood} selected={selected} />
                    </mesh>
                    <mesh position={[cx, y + 0.08, 0.02]} castShadow>
                      <boxGeometry args={[bayW * 0.6, 0.14, d * 0.6]} />
                      <SurfaceMat color={clothes[(k * 2 + b) % clothes.length]} finish="linen" />
                    </mesh>
                  </group>
                ))}
          </group>
        );
      })}
    </group>
  );
}

function Desk({ w, d, color, selected }: Props) {
  const h = 0.75;
  return (
    <group>
      <RoundedBox args={[w, 0.04, d]} radius={0.015} smoothness={2} position={[0, h, 0]} castShadow receiveShadow>
        <Wood color={color ?? OAK} selected={selected} />
      </RoundedBox>
      {([-1, 1] as const).map((s) => (
        <mesh key={s} position={[s * (w / 2 - 0.04), h / 2, 0]} castShadow>
          <boxGeometry args={[0.04, h, d * 0.9]} />
          <Wood color={color ?? OAK} selected={selected} />
        </mesh>
      ))}
      <Lamp position={[w / 2 - 0.2, h + 0.02, -d / 2 + 0.15]} height={0.45} />
      {/* chaise */}
      <group position={[0, 0, d / 2 + 0.15]}>
        <RoundedBox args={[0.46, 0.06, 0.44]} radius={0.02} smoothness={2} position={[0, 0.46, 0]} castShadow>
          <SurfaceMat color={BOUCLE} finish="linen" />
        </RoundedBox>
        <RoundedBox args={[0.46, 0.42, 0.05]} radius={0.02} smoothness={2} position={[0, 0.7, 0.2]} castShadow>
          <Wood color={OAK_DARK} />
        </RoundedBox>
        {([-1, 1] as const).flatMap((sx) => ([-1, 1] as const).map((sz) => (
          <mesh key={`${sx}${sz}`} position={[sx * 0.2, 0.22, sz * 0.18]}>
            <cylinderGeometry args={[0.015, 0.015, 0.44, 8]} />
            <Wood color={OAK_DARK} />
          </mesh>
        )))}
      </group>
    </group>
  );
}

function TvUnit({ w, d, color, selected }: Props) {
  const lowH = 0.45;
  const screenW = Math.min(w * 0.72, 1.9);
  const screenH = screenW * 0.5625;
  return (
    <group>
      {/* panneau bois mural */}
      <mesh position={[0, 1.2, -d / 2 + 0.02]} receiveShadow>
        <boxGeometry args={[w, 2.4, 0.04]} />
        <Wood color={color ?? OAK} selected={selected} />
      </mesh>
      {/* tasseaux verticaux */}
      {Array.from({ length: Math.max(4, Math.round(w / 0.12)) }).map((_, i, arr) => (
        <mesh key={i} position={[-w / 2 + (i + 0.5) * (w / arr.length), 1.2, -d / 2 + 0.05]}>
          <boxGeometry args={[0.03, 2.4, 0.025]} />
          <Wood color={OAK_DARK} selected={selected} />
        </mesh>
      ))}
      {/* meuble bas */}
      <RoundedBox args={[w * 0.92, lowH, d - 0.06]} radius={0.02} smoothness={2} position={[0, lowH / 2 + 0.06, 0.03]} castShadow receiveShadow>
        <Wood color={color ?? OAK} selected={selected} />
      </RoundedBox>
      {/* écran */}
      <mesh position={[0, lowH + 0.25 + screenH / 2, -d / 2 + 0.09]} castShadow>
        <boxGeometry args={[screenW, screenH, 0.04]} />
        <meshStandardMaterial color="#0b0f14" roughness={0.25} metalness={0.4} />
      </mesh>
      <mesh position={[0, lowH + 0.25 + screenH / 2, -d / 2 + 0.112]}>
        <planeGeometry args={[screenW * 0.96, screenH * 0.92]} />
        <meshStandardMaterial color="#1e293b" emissive="#334155" emissiveIntensity={0.35} roughness={0.2} />
      </mesh>
      {/* déco : vase + livres */}
      <mesh position={[w * 0.32, lowH + 0.2, 0.02]} castShadow>
        <cylinderGeometry args={[0.06, 0.08, 0.26, 14]} />
        <SurfaceMat color="#efe6d6" finish="ceramic" />
      </mesh>
      <mesh position={[-w * 0.3, lowH + 0.1, 0.02]} castShadow>
        <boxGeometry args={[0.28, 0.08, 0.2]} />
        <SurfaceMat color="#8a7055" finish="linen" />
      </mesh>
    </group>
  );
}

function Armchair({ w, d, color, selected }: Props) {
  const fabric = tint(color ?? BOUCLE, selected);
  const { fabric: body, piping } = sofaGeometries({ w, depth: d, arm: Math.min(0.19, w * 0.21), seats: 1, baseY: 0.13, round: 1.6 });
  return (
    <group>
      {([-1, 1] as const).flatMap((sx) => ([-1, 1] as const).map((sz) => (
        <mesh key={`${sx}${sz}`} position={[sx * (w / 2 - 0.1), 0.07, sz * (d / 2 - 0.1)]} rotation={[-sz * 0.14, 0, sx * 0.14]} geometry={legGeometry(0.145, 0.024, 0.014)} castShadow>
          <Wood color={OAK_DARK} selected={selected} />
        </mesh>
      )))}
      <mesh geometry={body} castShadow receiveShadow>
        <SurfaceMat color={fabric} finish="boucle" repeat={5} />
      </mesh>
      <mesh geometry={piping}>
        <SurfaceMat color={fabric} finish="plain" roughness={0.85} />
      </mesh>
    </group>
  );
}

/** Plateau rond mouluré, veinage à plat (et non enroulé autour du chant). */
function planarUv(r: number) {
  return cachedGeometry(`coffee-top:${Math.round(r * 1000)}`, () => {
    const g = moldedDiscGeometry(r, 0.04).clone();
    const pos = g.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, pos.getX(i) + 0.5, pos.getZ(i) + 0.5);
    return g;
  });
}

function CoffeeTable({ w, d, color, selected }: Props) {
  const r = Math.min(w, d) / 2;
  return (
    <group>
      <mesh position={[0, 0.38, 0]} geometry={planarUv(r)} castShadow receiveShadow>
        <Wood color={color ?? OAK} selected={selected} />
      </mesh>
      <mesh position={[0, 0.18, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[r * 0.55, r * 0.6, 0.36, 40]} />
        {/* fil du bois vertical, comme un tambour en lames */}
        <SurfaceMat color={tint(OAK_DARK, selected)} finish="wood" roughness={0.6} repeat={[1, 3]} vertical />
      </mesh>
      <mesh position={[r * 0.3, 0.45, 0]} castShadow>
        <cylinderGeometry args={[0.07, 0.05, 0.1, 16]} />
        <SurfaceMat color="#efe6d6" finish="ceramic" />
      </mesh>
      <mesh position={[-r * 0.25, 0.42, r * 0.15]} castShadow>
        <boxGeometry args={[0.26, 0.04, 0.2]} />
        <SurfaceMat color="#a98b63" finish="linen" />
      </mesh>
    </group>
  );
}

/** Table basse de lounge : caisson bois, plateau sombre encastré dans un cadre. */
function SquareCoffeeTable({ w, d, color, selected }: Props) {
  const wood = tint(color ?? '#b07a48', selected);
  const h = 0.45;
  const frame = Math.min(0.08, Math.min(w, d) * 0.08);
  return (
    <group>
      <RoundedBox args={[w, h - 0.03, d]} radius={0.015} smoothness={2} position={[0, (h - 0.03) / 2, 0]} castShadow receiveShadow>
        <Wood color={wood} selected={selected} />
      </RoundedBox>
      <mesh position={[0, h - 0.015, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, 0.03, d]} />
        <Wood color={wood} selected={selected} />
      </mesh>
      {/* plateau encastré (ardoise / cuir sombre) */}
      <mesh position={[0, h + 0.002, 0]} receiveShadow>
        <boxGeometry args={[w - frame * 2, 0.01, d - frame * 2]} />
        <SurfaceMat color={selected ? SEL : '#2c3a47'} finish="leather" />
      </mesh>
    </group>
  );
}

/** Table de jardin en plastique moulé : plateau à bandeau, pieds larges en haut et écartés au sol. */
function PlasticTable({ w, d, color, selected }: Props) {
  const h = 0.72;
  const tone = tint(color ?? '#22b5a5', selected);
  const plastic = <SurfaceMat color={tone} finish="plastic" roughness={0.38} />;
  const leg = legGeometry(h - 0.03, 0.05, 0.03);
  const lean = 0.05;
  return (
    <group>
      <RoundedBox args={[w - 0.04, 0.03, d - 0.04]} radius={0.014} smoothness={3} position={[0, h - 0.015, 0]} castShadow receiveShadow>{plastic}</RoundedBox>
      <RoundedBox args={[w - 0.08, 0.055, d - 0.08]} radius={0.012} smoothness={2} position={[0, h - 0.05, 0]} castShadow>{plastic}</RoundedBox>
      {([-1, 1] as const).flatMap((sx) => ([-1, 1] as const).map((sz) => (
        <mesh key={`${sx}${sz}`} geometry={leg} position={[sx * (w / 2 - 0.075), (h - 0.03) / 2, sz * (d / 2 - 0.075)]} rotation={[-sz * lean, 0, sx * lean]} castShadow receiveShadow>{plastic}</mesh>
      )))}
    </group>
  );
}

function Rug({ w, d, color, selected }: Props) {
  return (
    <group>
      {/* 3 cm d’épaisseur : le tapis reste visible quand il est posé sur une zone (parquet, marbre…). */}
      <RoundedBox args={[w, 0.03, d]} radius={0.01} smoothness={2} position={[0, 0.015, 0]} receiveShadow>
        <SurfaceMat color={tint(color ?? '#e9e0cf', selected)} finish="linen" />
      </RoundedBox>
      <mesh position={[0, 0.031, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[Math.min(w, d) * 0.32, Math.min(w, d) * 0.34, 48]} />
        <meshStandardMaterial color="#cdbb9a" roughness={1} />
      </mesh>
    </group>
  );
}

function KitchenIsland({ w, d, color, selected }: Props) {
  const h = 0.9;
  const stools = Math.max(2, Math.min(4, Math.floor(w / 0.6)));
  return (
    <group>
      <RoundedBox args={[w - 0.06, h - 0.04, d - 0.2]} radius={0.02} smoothness={2} position={[0, (h - 0.04) / 2, -0.1]} castShadow receiveShadow>
        <Wood color={color ?? OAK} selected={selected} />
      </RoundedBox>
      {/* plan de travail pierre avec débord côté tabourets */}
      <RoundedBox args={[w, 0.05, d]} radius={0.015} smoothness={2} position={[0, h, 0]} castShadow receiveShadow>
        <SurfaceMat color={tint(STONE, selected)} finish="stone" roughness={0.3} />
      </RoundedBox>
      {/* évier + mitigeur */}
      <mesh position={[-w * 0.22, h + 0.027, -0.12]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.5, 0.36]} />
        <SurfaceMat color="#9ca3af" finish="metal" />
      </mesh>
      <mesh position={[-w * 0.22, h + 0.18, -0.32]}>
        <cylinderGeometry args={[0.012, 0.012, 0.32, 8]} />
        <SurfaceMat color="#d6d3d1" finish="chrome" />
      </mesh>
      {/* coupe de fruits */}
      <mesh position={[w * 0.2, h + 0.06, -0.05]} castShadow>
        <sphereGeometry args={[0.13, 18, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
        <SurfaceMat color="#efe6d6" finish="ceramic" />
      </mesh>
      {/* tabourets */}
      {Array.from({ length: stools }).map((_, i) => (
        <group key={i} position={[-w / 2 + (i + 0.5) * (w / stools), 0, d / 2 + 0.25]}>
          <mesh position={[0, 0.66, 0]} castShadow>
            <cylinderGeometry args={[0.18, 0.18, 0.05, 20]} />
            <SurfaceMat color={BOUCLE} finish="linen" />
          </mesh>
          <mesh position={[0, 0.33, 0]}>
            <cylinderGeometry args={[0.02, 0.025, 0.66, 8]} />
            <Wood color={OAK_DARK} />
          </mesh>
          <mesh position={[0, 0.02, 0]}>
            <cylinderGeometry args={[0.16, 0.16, 0.02, 18]} />
            <Wood color={OAK_DARK} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function KitchenRun({ w, d, color, selected }: Props) {
  const lowH = 0.88;
  const wood = color ?? OAK;
  const doors = Math.max(2, Math.round(w / 0.6));
  return (
    <group>
      {/* meubles bas */}
      <mesh position={[0, lowH / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, lowH, d]} />
        <Wood color={wood} selected={selected} />
      </mesh>
      {Array.from({ length: doors - 1 }).map((_, i) => (
        <mesh key={i} position={[-w / 2 + (i + 1) * (w / doors), lowH / 2, d / 2 + 0.002]}>
          <boxGeometry args={[0.006, lowH - 0.1, 0.004]} />
          <meshStandardMaterial color="#8a6a45" />
        </mesh>
      ))}
      <mesh position={[0, lowH + 0.02, 0.01]} castShadow receiveShadow>
        <boxGeometry args={[w + 0.02, 0.04, d + 0.02]} />
        <SurfaceMat color={tint(STONE, selected)} finish="stone" roughness={0.3} />
      </mesh>
      {/* plaque de cuisson */}
      <mesh position={[w * 0.22, lowH + 0.042, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.6, 0.5]} />
        <meshStandardMaterial color="#111827" roughness={0.15} metalness={0.3} />
      </mesh>
      {/* évier */}
      <mesh position={[-w * 0.2, lowH + 0.042, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.55, 0.4]} />
        <SurfaceMat color="#9ca3af" finish="metal" />
      </mesh>
      {/* crédence + meubles hauts */}
      <mesh position={[0, lowH + 0.35, -d / 2 + 0.01]}>
        <boxGeometry args={[w, 0.62, 0.02]} />
        <SurfaceMat color={STONE} finish="stone" roughness={0.35} />
      </mesh>
      <mesh position={[0, lowH + 0.66 + 0.33, -d / 2 + 0.18]} castShadow>
        <boxGeometry args={[w, 0.66, 0.35]} />
        <Wood color={wood} selected={selected} />
      </mesh>
      {/* four encastré */}
      <mesh position={[w * 0.22, lowH * 0.5, d / 2 + 0.003]}>
        <planeGeometry args={[0.56, 0.5]} />
        <meshStandardMaterial color="#0f172a" roughness={0.2} metalness={0.4} />
      </mesh>
    </group>
  );
}

function Vanity({ w, d, color, selected, metalFinish }: Props) {
  const h = 0.85;
  const bowl = Math.min(0.21, w * 0.2, d * 0.42);
  const finish = metalFinish ?? 'chrome';
  return (
    <group>
      <RoundedBox args={[w, 0.4, d]} radius={0.02} smoothness={2} position={[0, h - 0.2, 0]} castShadow receiveShadow>
        <Wood color={color ?? OAK} selected={selected} />
      </RoundedBox>
      {/* poignées de tiroir */}
      {[-w / 4, w / 4].map((x) => (
        <mesh key={x} position={[x, h - 0.14, d / 2 + 0.008]}>
          <boxGeometry args={[Math.min(0.22, w * 0.15), 0.012, 0.012]} />
          <MetalMat finish={finish} />
        </mesh>
      ))}
      <mesh position={[0, h + 0.015, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, 0.03, d]} />
        <SurfaceMat color={STONE} finish="stone" roughness={0.3} />
      </mesh>
      <group position={[0, h + 0.03, 0.02]}>
        <VesselSink radius={bowl} finish={finish} />
      </group>
      {/* mitigeur haut, bec au-dessus de la vasque */}
      <group position={[0, h + 0.03, -d / 2 + 0.07]}>
        <mesh position={[0, 0.15, 0]}>
          <cylinderGeometry args={[0.016, 0.02, 0.3, 14]} />
          <MetalMat finish={finish} />
        </mesh>
        <mesh position={[0, 0.29, 0.06]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.012, 0.012, 0.13, 10]} />
          <MetalMat finish={finish} />
        </mesh>
        <mesh position={[0, 0.24, -0.03]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.008, 0.008, 0.07, 8]} />
          <MetalMat finish={finish} />
        </mesh>
      </group>
      {/* miroir rond cerclé */}
      <group position={[0, h + 0.62, -d / 2 + 0.02]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[Math.min(0.38, w * 0.3), Math.min(0.38, w * 0.3), 0.012, 48]} />
          <meshStandardMaterial color="#dbe4e8" roughness={0.03} metalness={0.95} />
        </mesh>
        <mesh>
          <torusGeometry args={[Math.min(0.38, w * 0.3), 0.012, 10, 64]} />
          <MetalMat finish={finish} />
        </mesh>
      </group>
    </group>
  );
}

/** Profil d’un seau : fond arrondi, flancs évasés, rebord. */
const BUCKET = [[0, 0], [0.8, 0], [0.84, 0.02], [0.95, 0.92], [1, 0.93], [1, 1], [0.95, 1]] as const;
/** Cuvette creuse sous le robinet. */
const BASIN = [[0, 0.12], [0.55, 0.12], [0.92, 1], [1, 1], [0.62, 0], [0, 0]] as const;

function turned(profile: ReadonlyArray<readonly [number, number]>, radius: number, height: number) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r * radius, y * height)), 40);
}

/** Lave-mains de restaurant : seau à robinet sur un trépied de métal, cuvette dessous. */
function HandWash({ w, d, color, selected }: Props) {
  const r = Math.min(0.22, Math.min(w, d) * 0.44);
  const top = 1.12;
  const bucketH = 0.42;
  const shelf = top - bucketH;
  const body = tint(color ?? '#6b7075', selected);
  const bucket = cachedGeometry(`handwash:bucket:${r.toFixed(3)}`, () => turned(BUCKET, r, bucketH));
  const basin = cachedGeometry(`handwash:basin:${r.toFixed(3)}`, () => turned(BASIN, r * 0.86, 0.13));
  const legs = [45, 135, 225, 315].map((deg) => (deg * Math.PI) / 180);
  return (
    <group>
      {legs.map((a) => (
        <mesh key={a} position={[Math.sin(a) * r * 0.95, shelf / 2, Math.cos(a) * r * 0.95]} castShadow>
          <cylinderGeometry args={[0.011, 0.011, shelf, 10]} />
          <SurfaceMat color={tint('#2b2d30', selected)} finish="metal" roughness={0.5} metalness={0.5} />
        </mesh>
      ))}
      {[shelf, 0.3].map((y) => (
        <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <torusGeometry args={[r * 0.95, 0.011, 10, 40]} />
          <SurfaceMat color={tint('#2b2d30', selected)} finish="metal" roughness={0.5} metalness={0.5} />
        </mesh>
      ))}
      <mesh position={[0, shelf, 0]} geometry={bucket} castShadow receiveShadow>
        <SurfaceMat color={body} finish="plastic" roughness={0.45} side={THREE.DoubleSide} />
      </mesh>
      {/* couvercle et son bouton */}
      <mesh position={[0, top + 0.012, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[r * 0.98, r * 1.02, 0.03, 40]} />
        <SurfaceMat color={body} finish="plastic" roughness={0.4} />
      </mesh>
      <mesh position={[0, top + 0.04, 0]}>
        <cylinderGeometry args={[0.03, 0.036, 0.03, 20]} />
        <SurfaceMat color={body} finish="plastic" roughness={0.4} />
      </mesh>
      {/* robinet, côté usager */}
      <mesh position={[0, shelf + 0.07, r * 0.86 + 0.04]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.013, 0.013, 0.1, 12]} />
        <MetalMat finish="chrome" />
      </mesh>
      <mesh position={[0, shelf + 0.045, r * 0.86 + 0.085]}>
        <cylinderGeometry args={[0.011, 0.011, 0.06, 12]} />
        <MetalMat finish="chrome" />
      </mesh>
      <mesh position={[0, shelf + 0.1, r * 0.86 + 0.06]}>
        <boxGeometry args={[0.06, 0.012, 0.018]} />
        <MetalMat finish="chrome" />
      </mesh>
      <mesh position={[0, 0.3, 0.05]} geometry={basin} castShadow receiveShadow>
        <SurfaceMat color={tint('#d8dadb', selected)} finish="plastic" roughness={0.4} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

export function HomeFurnitureMesh({ style, ...props }: Props & { style: HomeFurnitureStyle }) {
  switch (style) {
    case 'bed': return <Bed {...props} />;
    case 'lowBed': return <LowBed {...props} />;
    case 'closet': return <Closet {...props} />;
    case 'clothesRack': return <ClothesRack {...props} />;
    case 'dresser': return <Dresser {...props} />;
    case 'luggage': return <Luggage {...props} />;
    case 'nightstand': return <Nightstand {...props} />;
    case 'wardrobe': return <Wardrobe {...props} />;
    case 'desk': return <Desk {...props} />;
    case 'tvUnit': return <TvUnit {...props} />;
    case 'armchair': return <Armchair {...props} />;
    case 'coffeeTable': return <CoffeeTable {...props} />;
    case 'coffeeTableSquare': return <SquareCoffeeTable {...props} />;
    case 'plasticTable': return <PlasticTable {...props} />;
    case 'rug': return <Rug {...props} />;
    case 'kitchenIsland': return <KitchenIsland {...props} />;
    case 'kitchenRun': return <KitchenRun {...props} />;
    case 'bathtub': return <IslandBathtub {...props} />;
    case 'bathtubBuiltIn': return <BuiltInBathtub {...props} />;
    case 'clawfootTub': return <ClawfootBathtub {...props} />;
    case 'vanity': return <Vanity {...props} />;
    case 'handWash': return <HandWash {...props} />;
    case 'toilet': return <Toilet {...props} />;
    case 'shower': return <WalkInShower {...props} />;
    case 'towelRail': return <TowelRail {...props} />;
    default: return null;
  }
}
