import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  B2B_PLAN_KEYS,
  getDefaultPlans,
  isPlanAllowedForAccountKind,
  planAllowsCinema,
} from './plansConfig.ts';

describe('forfaits Cinéma', () => {
  const plans = getDefaultPlans();

  it('applique les prix choisis : 150 000 FC (1 salle) et 300 000 FC (3 salles)', () => {
    assert.equal(plans.CINEMA_1.monthlyPriceFc, 150000);
    assert.equal(plans.CINEMA_1.maxRooms, 1);
    assert.equal(plans.CINEMA_3.monthlyPriceFc, 300000);
    assert.equal(plans.CINEMA_3.maxRooms, 3);
    assert.equal(plans.CINEMA_1.protocolQr, true);
    // Pas de limite d'événements (9999 = illimité).
    assert.equal(plans.CINEMA_1.maxEvents, 9999);
    assert.equal(plans.CINEMA_3.maxEvents, 9999);
  });

  it('sont des forfaits d’organisation', () => {
    assert.ok(B2B_PLAN_KEYS.includes('CINEMA_1'));
    assert.ok(isPlanAllowedForAccountKind('CINEMA_3', 'ORGANIZER'));
    assert.equal(isPlanAllowedForAccountKind('CINEMA_1', 'VENDOR'), false);
  });

  it('ouvrent les séances ; le multiplexe passe par Custom', () => {
    assert.equal(planAllowsCinema('CINEMA_1'), true);
    assert.equal(planAllowsCinema('CINEMA_3'), true);
    assert.equal(planAllowsCinema('CUSTOM'), true);
    assert.equal(planAllowsCinema('ENTERPRISE_3'), false);
    assert.equal(planAllowsCinema('FREE'), false);
    assert.equal(planAllowsCinema(null), false);
  });
});
