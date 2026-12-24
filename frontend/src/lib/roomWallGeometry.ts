import * as THREE from 'three';

export type WallPiece = { x0: number; x1: number; y0: number; y1: number };

/**
 * Morceau de mur entre deux ouvertures, avec des coordonnées de texture prises sur le mur entier.
 *
 * Un mur percé est découpé en plusieurs boîtes. Une boîte standard va de 0 à 1 sur chacune : le
 * motif du mur complet était comprimé dans chaque morceau (pierres écrasées au-dessus des
 * fenêtres). Ici le motif garde sa taille réelle et se poursuit d’un morceau à l’autre.
 *
 * `x0`/`x1` partent du milieu du mur, `y0`/`y1` du sol ; la boîte est centrée sur son morceau.
 */
export function wallPieceGeometry(piece: WallPiece, wallLengthM: number, wallHeightM: number, thicknessM: number): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(piece.x1 - piece.x0, piece.y1 - piece.y0, thicknessM);
  const cx = (piece.x0 + piece.x1) / 2;
  const cy = (piece.y0 + piece.y1) / 2;
  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i += 1) {
    const x = pos.getX(i) + cx + wallLengthM / 2;
    const y = pos.getY(i) + cy;
    const z = pos.getZ(i);
    const nx = nrm.getX(i);
    const ny = nrm.getY(i);
    let u = nrm.getZ(i) < -0.5 ? wallLengthM - x : x;
    let v = y;
    // Tableaux des ouvertures et bouts de mur : la profondeur prend la place de l’axe masqué.
    if (Math.abs(nx) > 0.5) u = x - Math.sign(nx) * z;
    if (Math.abs(ny) > 0.5) v = y - Math.sign(ny) * z;
    uv.setXY(i, u / wallLengthM, v / wallHeightM);
  }
  return geo;
}
