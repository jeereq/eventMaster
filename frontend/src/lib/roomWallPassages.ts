/**
 * Portes entre deux salles d’un même bâtiment. Le mur mitoyen porte la porte, le parement d’en face seulement son trou (`bare`) :
 * ni l’un ni l’autre n’est une sortie. Module pur, testé avec `node --test`.
 */
type Point = { x: number; y: number };
type PassageWall = { start?: Point; end?: Point; openings?: Array<{ id?: string; kind: string; t?: number; widthM?: number; bare?: boolean }> };

/** Le parement est collé au mur : au-delà de cette distance, ce n’est plus la même porte. */
const SAME_DOOR_M = 0.4;

/** Ouvertures qui donnent sur une autre salle, trous de parement compris. */
export function innerOpenings<W extends PassageWall>(walls: W[] | undefined, canvas: { widthM: number; heightM: number }): Set<NonNullable<W['openings']>[number]> {
  const found = (walls ?? []).flatMap((wall) => (wall.openings ?? []).map((op) => {
    const [a, b, t] = [wall.start, wall.end, op.t ?? 0.5];
    return {
      op: op as NonNullable<W['openings']>[number],
      x: a && b ? ((a.x + (b.x - a.x) * t) / 100) * canvas.widthM : NaN,
      y: a && b ? ((a.y + (b.y - a.y) * t) / 100) * canvas.heightM : NaN,
    };
  }));
  const bare = found.filter(({ op }) => op.bare);
  return new Set(found.filter(({ op, x, y }) => op.bare || bare.some((hole) => Math.hypot(hole.x - x, hole.y - y) < SAME_DOOR_M)).map(({ op }) => op));
}
