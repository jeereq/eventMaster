import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildEventVenuePlan,
  canUseListingPlan,
  eventPlanFallbackBlueprint,
  prepVenueSlug,
  readEventVenuePlan,
  withPrepVenue,
} from './eventVenuePlan.ts';

const blueprint = { roomType: 'BANQUET', furniture: [] };

describe('plan repris d’une salle publique', () => {
  it('autorise une salle publiée d’une autre organisation', () => {
    const listing = { tenantId: 'org-a', isPublic: true, isBlockedByAdmin: false, vendorBlocked: false };
    assert.equal(canUseListingPlan(listing, 'org-b'), true);
  });

  it('refuse une salle non publiée, bloquée ou d’un prestataire bloqué', () => {
    const base = { tenantId: 'org-a', isPublic: true, isBlockedByAdmin: false, vendorBlocked: false };
    assert.equal(canUseListingPlan({ ...base, isPublic: false }, 'org-b'), false);
    assert.equal(canUseListingPlan({ ...base, isBlockedByAdmin: true }, 'org-b'), false);
    assert.equal(canUseListingPlan({ ...base, vendorBlocked: true }, 'org-b'), false);
  });

  it('autorise toujours sa propre salle, même non publiée', () => {
    assert.equal(
      canUseListingPlan({ tenantId: 'org-a', isPublic: false, isBlockedByAdmin: false, vendorBlocked: false }, 'org-a'),
      true,
    );
  });

  it('garde une copie lisible du plan', () => {
    const plan = buildEventVenuePlan({
      slug: 'salle-gala',
      name: 'Salle Gala',
      orgName: 'Org A',
      layoutId: 'main',
      layoutName: 'Banquet',
      blueprint,
      now: new Date('2026-12-07T10:00:00Z'),
    });
    assert.ok(plan);
    const read = readEventVenuePlan({ notes: '', venuePlan: plan });
    assert.deepEqual(read, plan);
  });

  it('ignore un plan sans fiche ou sans plan', () => {
    assert.equal(buildEventVenuePlan({ slug: '', name: 'x', layoutId: 'main', layoutName: 'x', blueprint }), null);
    assert.equal(readEventVenuePlan({ venuePlan: { name: 'x' } }), null);
    assert.equal(readEventVenuePlan(null), null);
  });

  it('garde la salle même sans plan publié', () => {
    const plan = buildEventVenuePlan({ slug: 's', name: 'x', layoutId: 'main', layoutName: 'x', blueprint: null });
    assert.equal(plan?.blueprint, null);
    assert.equal(readEventVenuePlan({ venuePlan: { slug: 's' } })?.blueprint, null);
  });

  it('la salle retenue dans les préparatifs devient celle de la liste finale', () => {
    const venue = {
      slug: 's', name: 'Salle', headline: null, city: null, address: null, coverUrl: null,
      orgName: 'Org A', orgSlug: null, priceFromFc: null, capacity: 120,
    };
    const next = withPrepVenue({ notes: 'n', vendors: [] }, venue);
    assert.equal(prepVenueSlug(next), 's');
    assert.equal(next.finalComposed, true);
    assert.equal(prepVenueSlug(withPrepVenue(next, null)), null);
  });

  it('la salle de l’organisation reste prioritaire sur la copie', () => {
    const eventPrep = { venuePlan: { slug: 's', blueprint } };
    assert.equal(eventPlanFallbackBlueprint({ room: { id: 'r1' }, eventPrep }), null);
    assert.deepEqual(eventPlanFallbackBlueprint({ room: null, eventPrep }), blueprint);
  });
});
