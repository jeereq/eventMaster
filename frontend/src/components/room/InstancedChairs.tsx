'use client';

import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import type { SeatPose } from '@/components/room/TheaterSeatRow';

type Piece = { geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[]; local: THREE.Matrix4 };

const ONE = new THREE.Vector3(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);

function InstancedPiece({ piece, seats, castShadow }: { piece: Piece; seats: THREE.Matrix4[]; castShadow: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    seats.forEach((seat, i) => mesh.setMatrixAt(i, m.multiplyMatrices(seat, piece.local)));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [piece, seats]);
  // Forme et matière appartiennent au modèle : elles ne sont pas libérées avec la rangée.
  return <instancedMesh key={seats.length} ref={ref} args={[piece.geometry, piece.material, seats.length]} castShadow={castShadow} receiveShadow dispose={null} />;
}

/**
 * Rangée de chaises complètes : le modèle (`children`) n'est monté qu'une fois, invisible, et
 * chacune de ses pièces est répétée par instances. Le coût ne dépend plus du nombre de chaises.
 * `modelKey` change quand le modèle change (type, style, matière, couleurs).
 */
export function InstancedChairs({
  poses,
  modelKey,
  castShadow,
  onSeat,
  children,
}: {
  poses: SeatPose[];
  modelKey: string;
  castShadow: boolean;
  onSeat?: (index: number, e: ThreeEvent<MouseEvent>) => void;
  children: React.ReactNode;
}) {
  const model = useRef<THREE.Group>(null);
  const pick = useRef<THREE.InstancedMesh>(null);
  const [pieces, setPieces] = useState<Piece[]>([]);

  useLayoutEffect(() => {
    const found: Piece[] = [];
    const walk = (node: THREE.Object3D, parent: THREE.Matrix4) => {
      node.updateMatrix();
      const local = new THREE.Matrix4().multiplyMatrices(parent, node.matrix);
      const mesh = node as THREE.Mesh;
      if (mesh.isMesh) found.push({ geometry: mesh.geometry, material: mesh.material, local });
      node.children.forEach((child) => walk(child, local));
    };
    model.current?.children.forEach((child) => walk(child, new THREE.Matrix4()));
    // Les pièces n'existent qu'une fois le modèle monté : second rendu voulu, avant l'affichage.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPieces(found);
  }, [modelKey]);

  const seats = useMemo(
    () => poses.map((p) => new THREE.Matrix4().compose(
      new THREE.Vector3(p.localX, p.y, p.localZ),
      new THREE.Quaternion().setFromAxisAngle(UP, p.faceY),
      ONE,
    )),
    [poses],
  );

  useLayoutEffect(() => {
    const mesh = pick.current;
    if (!mesh) return;
    const up = new THREE.Matrix4().makeTranslation(0, 0.46, 0);
    const m = new THREE.Matrix4();
    seats.forEach((seat, i) => mesh.setMatrixAt(i, m.multiplyMatrices(seat, up)));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [seats]);

  return (
    <group>
      <group key={modelKey} ref={model} visible={false}>{children}</group>
      {seats.length > 0 ? (
        <>
          {pieces.map((piece, i) => (
            <InstancedPiece key={`${modelKey}:${i}`} piece={piece} seats={seats} castShadow={castShadow} />
          ))}
          {/* Volume de clic invisible, une instance par chaise. */}
          <instancedMesh
            key={seats.length}
            ref={pick}
            args={[undefined, undefined, seats.length]}
            onClick={onSeat ? (e) => { if (e.instanceId != null) onSeat(e.instanceId, e); } : undefined}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <cylinderGeometry args={[0.27, 0.27, 0.96, 10]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </instancedMesh>
        </>
      ) : null}
    </group>
  );
}
