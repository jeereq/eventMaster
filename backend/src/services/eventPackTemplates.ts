import type { ServiceCategory } from '@prisma/client';
import type { EventPlanType } from './eventPlanBrief';

/** Postes habituels de chaque type d’événement et leur part du budget. */
export const EVENT_PACKS: Record<EventPlanType, { venueShare: number; required: Array<{ category: ServiceCategory; share: number }>; optional: Array<{ category: ServiceCategory; share: number }> }> = {
  wedding: {
    venueShare: 0.38,
    required: [
      { category: 'CATERING', share: 0.28 },
      { category: 'PHOTOGRAPHY', share: 0.1 },
      { category: 'DJ', share: 0.08 },
      { category: 'DECORATION', share: 0.1 },
    ],
    optional: [
      { category: 'VIDEO', share: 0.06 },
      { category: 'FLORIST', share: 0.05 },
      { category: 'MC', share: 0.04 },
      { category: 'RENTAL_CLOTHING_WOMEN', share: 0.05 },
      { category: 'RENTAL_CAR', share: 0.05 },
      { category: 'RENTAL_CHAIRS', share: 0.08 },
      { category: 'RENTAL_TENT', share: 0.04 },
    ],
  },
  birthday: {
    venueShare: 0.4,
    required: [
      { category: 'CATERING', share: 0.28 },
      { category: 'DJ', share: 0.14 },
      { category: 'DECORATION', share: 0.1 },
    ],
    optional: [
      { category: 'PHOTOGRAPHY', share: 0.08 },
      { category: 'RENTAL_CLOTHING_CHILD', share: 0.06 },
      { category: 'RENTAL_CHAIRS', share: 0.08 },
    ],
  },
  corporate: {
    venueShare: 0.42,
    required: [
      { category: 'CATERING', share: 0.28 },
      { category: 'MC', share: 0.08 },
    ],
    optional: [
      { category: 'PHOTOGRAPHY', share: 0.08 },
      { category: 'VIDEO', share: 0.07 },
      { category: 'TRANSPORT', share: 0.06 },
      { category: 'RENTAL_CHAIRS', share: 0.06 },
      { category: 'RENTAL_AV', share: 0.05 },
    ],
  },
  gala: {
    venueShare: 0.4,
    required: [
      { category: 'CATERING', share: 0.26 },
      { category: 'DJ', share: 0.08 },
      { category: 'DECORATION', share: 0.1 },
      { category: 'MC', share: 0.06 },
    ],
    optional: [
      { category: 'PHOTOGRAPHY', share: 0.08 },
      { category: 'VIDEO', share: 0.06 },
      { category: 'RENTAL_CLOTHING_MEN', share: 0.05 },
      { category: 'RENTAL_CLOTHING_WOMEN', share: 0.05 },
      { category: 'RENTAL_CHAIRS', share: 0.08 },
    ],
  },
  religious: {
    venueShare: 0.4,
    required: [
      { category: 'CATERING', share: 0.26 },
      { category: 'DECORATION', share: 0.12 },
    ],
    optional: [
      { category: 'TRANSPORT', share: 0.08 },
      { category: 'PHOTOGRAPHY', share: 0.08 },
      { category: 'MC', share: 0.05 },
      { category: 'RENTAL_CHAIRS', share: 0.06 },
    ],
  },
  private: {
    venueShare: 0.4,
    required: [
      { category: 'CATERING', share: 0.28 },
      { category: 'DJ', share: 0.12 },
    ],
    optional: [
      { category: 'DECORATION', share: 0.1 },
      { category: 'PHOTOGRAPHY', share: 0.08 },
      { category: 'RENTAL_CHAIRS', share: 0.06 },
    ],
  },
  shooting: {
    venueShare: 0.35,
    required: [
      { category: 'PHOTOGRAPHY', share: 0.28 },
      { category: 'VIDEO', share: 0.18 },
    ],
    optional: [
      { category: 'DECORATION', share: 0.1 },
      { category: 'OTHER', share: 0.08 },
    ],
  },
};
