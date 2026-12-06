/**
 * Passe hebdomadaire de découverte des prix : calculs purs (sans base de données ni IA).
 *
 * La passe de rafraîchissement ne reprend que les prix déjà trouvés. Celle-ci cherche, chaque semaine
 * la nuit, les lignes (ville × catégorie × canal) qui n’ont encore AUCUN prix en ligne, pour que le
 * simulateur de budget les trouve déjà chiffrées. Le nombre d’appels à l’IA par passe est plafonné.
 */

import type { ReferenceChannel } from './marketPriceStats.ts';

export const DISCOVERY_CITIES_DEFAULT = ['Kinshasa', 'Lubumbashi'];
const KNOWN_CITIES = ['Kinshasa', 'Lubumbashi'];

/** Villes parcourues : MARKET_PRICE_DISCOVERY_CITIES (« Kinshasa,Lubumbashi »), seules les villes ouvertes sont gardées. */
export function discoveryCities(raw: string | undefined = process.env.MARKET_PRICE_DISCOVERY_CITIES): string[] {
  if (raw === undefined || !raw.trim()) return [...DISCOVERY_CITIES_DEFAULT];
  const wanted = raw.split(',').map((item) => item.trim().toLowerCase()).filter(Boolean);
  return KNOWN_CITIES.filter((city) => wanted.includes(city.toLowerCase()));
}

/** Plafond d’appels à l’IA par passe : MARKET_PRICE_DISCOVERY_MAX_CALLS (40 par défaut, 0 désactive la passe). */
export function discoveryMaxCalls(raw: string | undefined = process.env.MARKET_PRICE_DISCOVERY_MAX_CALLS): number {
  if (raw === undefined || raw.trim() === '') return 40;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : 40;
}

/** Kinshasa est en UTC+1 toute l’année (pas d’heure d’été). */
const KINSHASA_OFFSET_MS = 60 * 60 * 1000;

/**
 * Créneau de la passe : la nuit du samedi au dimanche, de 1 h à 7 h à Kinshasa.
 * Le créneau dure 6 h, comme l’intervalle du minuteur : une vérification y tombe donc chaque semaine.
 */
export function isDiscoveryWindow(now: Date): boolean {
  const local = new Date(now.getTime() + KINSHASA_OFFSET_MS);
  const hour = local.getUTCHours();
  return local.getUTCDay() === 0 && hour >= 1 && hour < 7;
}

export type DiscoveryGroup = { city: string; channel: ReferenceChannel; slots: string[] };

/**
 * Lignes à chercher : pour chaque canal (web d’abord) et chaque ville, les catégories sans prix en ligne.
 * Un appel à l’IA traite `slotsPerBatch` lignes ; on s’arrête au plafond d’appels, et un groupe
 * ne dépasse pas `maxSlotsPerRun` lignes (limite d’une recherche).
 */
export function planDiscovery(input: {
  existing: Array<{ city: string; channel: ReferenceChannel; slot: string }>;
  cities: string[];
  slots: string[];
  channels: ReferenceChannel[];
  maxCalls: number;
  slotsPerBatch: number;
  maxSlotsPerRun: number;
}): DiscoveryGroup[] {
  const known = new Set(input.existing.map((row) => `${row.city}|${row.channel}|${row.slot}`));
  const perBatch = Math.max(1, input.slotsPerBatch);
  let callsLeft = Math.max(0, input.maxCalls);
  const groups: DiscoveryGroup[] = [];
  for (const channel of input.channels) {
    for (const city of input.cities) {
      const missing = input.slots.filter((slot) => !known.has(`${city}|${channel}|${slot}`));
      for (let start = 0; start < missing.length && callsLeft > 0; start += input.maxSlotsPerRun) {
        const chunk = missing.slice(start, start + input.maxSlotsPerRun).slice(0, callsLeft * perBatch);
        callsLeft -= Math.ceil(chunk.length / perBatch);
        groups.push({ city, channel, slots: chunk });
      }
    }
  }
  return groups;
}
