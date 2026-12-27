import { concentricRowCurvePercent } from './roomAmphitheaterGeom.ts';
import { createBlueprintFixture, createBlueprintRow, createBlueprintTable, type RoomLayoutBlueprint, type RoomType } from './roomLayoutUtils.ts';
import { STARTER_AISLE_M, STARTER_SEAT_M, STARTER_TABLE_SEATS, starterGrid } from './simulatorInsights.ts';

/**
 * Plan type du simulateur : une scène et des places régulières, posées en mètres.
 * Construit sur l’appareil, sans IA ni jeton. Au-delà de la capacité, les places en trop ne sont pas dessinées.
 */
export function buildStarterRoomPlan(
  roomType: RoomType,
  guests: number,
  canvas: { widthM: number; heightM: number },
): RoomLayoutBlueprint {
  const { widthM, heightM } = canvas;
  const grid = starterGrid(roomType, widthM, heightM);
  const seats = Math.min(grid.capacity, Math.max(2, Math.round(guests)));
  const pctX = (meters: number) => (meters / widthM) * 100;
  const pctY = (meters: number) => (meters / heightM) * 100;
  const inRows = roomType === 'CONFERENCE' || roomType === 'AMPHITHEATER';
  const focus = { focusX: 50, focusY: pctY(grid.stage.topM + grid.stage.depthM / 2) };

  const fixtures: RoomLayoutBlueprint['fixtures'] = [{
    ...createBlueprintFixture('stage'),
    x: 50 - pctX(grid.stage.widthM) / 2,
    y: pctY(grid.stage.topM),
    w: pctX(grid.stage.widthM),
    h: pctY(grid.stage.depthM),
    label: inRows ? 'Scène' : 'Scène / Table d’honneur',
  }];
  const furniture: RoomLayoutBlueprint['furniture'] = [];

  if (inRows) {
    // Assez de rangs pour garder un bloc équilibré, jamais plus que la salle n’en contient.
    const lines = Math.min(grid.maxLines, Math.max(Math.ceil(seats / grid.maxColumns), Math.round(Math.sqrt(seats / 2.2))));
    let left = seats;
    for (let line = 0; line < lines && left > 0; line += 1) {
      const count = Math.min(grid.maxColumns, Math.ceil(left / (lines - line) / 2) * 2, left);
      const yM = grid.topM + line * grid.pitchM;
      left -= count;
      if (roomType === 'AMPHITHEATER') {
        const rowM = count * STARTER_SEAT_M;
        furniture.push({
          ...createBlueprintRow(line + 1, { seatCount: count, tier: line, x: 50, y: pctY(yM) }),
          ...focus,
          // Arc léger : les bouts de rang avancent de 80 cm au plus, sans toucher le rang de devant ni la scène.
          curve: concentricRowCurvePercent(Math.max(yM, (rowM + STARTER_AISLE_M) ** 2 / (8 * 0.8)), STARTER_SEAT_M),
          aisleSplit: count >= 4,
          aisleWidthPct: Math.min(30, Math.max(5, (STARTER_AISLE_M / rowM) * 100)),
          elevationM: Number((line * 0.3).toFixed(2)),
          amphitheaterStyle: 'modernFan',
        });
        continue;
      }
      const half = Math.ceil(count / 2);
      [half, count - half].forEach((blockSeats, side) => {
        if (blockSeats < 1) return;
        const offsetM = STARTER_AISLE_M / 2 + (blockSeats * STARTER_SEAT_M) / 2;
        const x = 50 + (side === 0 ? -1 : 1) * pctX(offsetM);
        furniture.push({
          ...createBlueprintRow(line + 1, {
            seatCount: blockSeats,
            x,
            y: pctY(yM),
            label: `Rangée ${line + 1} ${side === 0 ? 'gauche' : 'droite'}`,
          }),
          focusX: x,
          focusY: focus.focusY,
          curve: 0,
        });
      });
    }
  } else {
    const tables = Math.max(1, Math.ceil(seats / STARTER_TABLE_SEATS));
    const areaW = widthM - 2 * grid.sideM;
    const areaH = grid.bottomM - grid.topM;
    const wide = Math.min(grid.maxColumns, Math.max(1, Math.ceil(Math.sqrt((tables * areaW) / areaH))));
    const lines = Math.min(grid.maxLines, Math.ceil(tables / wide));
    const columns = Math.ceil(tables / lines);
    let index = 0;
    for (let line = 0; line < lines; line += 1) {
      // Lignes équilibrées : pas de table seule au fond, devant l’entrée.
      const inLine = Math.floor(tables / lines) + (line < tables % lines ? 1 : 0);
      for (let column = 0; column < inLine; column += 1) {
        furniture.push({
          ...createBlueprintTable(index + 1, {
            shape: 'round',
            capacity: Math.floor(seats / tables) + (index < seats % tables ? 1 : 0),
          }),
          x: pctX(widthM / 2 + (column - (inLine - 1) / 2) * (areaW / columns)),
          y: pctY(grid.topM + (line + 0.5) * (areaH / lines)),
        });
        index += 1;
      }
    }
  }

  return {
    version: 1,
    roomType,
    canvas: { widthM, heightM },
    // Murs au bord du plan : la taille saisie est celle de la salle.
    roomOutline: { shape: 'rectangle', x: 1, y: 1, w: 98, h: 98 },
    fixtures,
    furniture,
    metadata: { totalSeats: seats },
  };
}
