import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildBudgetSlots,
  capacityFit,
  composeBudgetPack,
  keepMatchingEventType,
  venueCapacity,
  type BudgetOffer,
  type BudgetSlot,
} from './budgetPackComposer.ts';

const noWishes = { categories: [] as string[], excluded: [] as string[] };
const base = { eventType: 'wedding' as const, scope: 'complete' as const, includeVenue: true, includeTrades: true, includeRentals: true, checked: [] as string[], wishes: noWishes };
const offer = (slug: string, category: string, estimatedFc: number, relevance = 0): BudgetOffer => ({ slug, category, estimatedFc, relevance });
const slot = (category: string, share: number, required = true): BudgetSlot => ({ category, share, required, asked: false });
const noMarket = () => null;
/** Prix du marché fixes : bas, médian, haut. */
const market = (prices: Record<string, [number, number, number]>) => (category: string, style: string, cap: number) => {
  const range = prices[category];
  if (!range) return null;
  const wanted = style === 'cheap' ? range[0] : style === 'comfort' ? range[2] : range[1];
  const amountFc = [wanted, range[1], range[0]].find((value) => value <= cap);
  return amountFc ? { amountFc } : null;
};
const total = (pack: { lines: Array<{ amountFc: number }> }) => pack.lines.reduce((sum, line) => sum + line.amountFc, 0);
const categories = (pack: { lines: Array<{ category: string }> }) => pack.lines.map((line) => line.category).sort();

test('sans case cochée, les postes habituels de l’événement sont cherchés', () => {
  const slots = buildBudgetSlots(base);
  const required = slots.filter((item) => item.required).map((item) => item.category);
  assert.deepEqual(required, ['VENUE', 'CATERING', 'PHOTOGRAPHY', 'DJ', 'DECORATION', 'RENTAL_CHAIRS']);
  assert.ok(Math.abs(slots.reduce((sum, item) => sum + item.share, 0) - 1) < 1e-9);
});

test('les envies s’ajoutent aux postes habituels et « sans » retire un poste', () => {
  const slots = buildBudgetSlots({ ...base, wishes: { categories: ['RENTAL_TENT'], excluded: ['DJ'] } });
  assert.ok(slots.some((item) => item.category === 'RENTAL_TENT' && item.required && item.asked));
  assert.ok(!slots.some((item) => item.category === 'DJ'));
});

test('les cases cochées et les envies suffisent, sans postes habituels', () => {
  const slots = buildBudgetSlots({ ...base, checked: ['DJ'], wishes: { categories: ['CATERING'], excluded: ['DJ'] } });
  assert.deepEqual(slots.map((item) => item.category), ['VENUE', 'DJ', 'CATERING']);
});

test('chaque simulation dédiée ne cherche que ses postes', () => {
  const rentals = buildBudgetSlots({ ...base, scope: 'rentals', includeVenue: false, includeTrades: false });
  assert.ok(rentals.length > 3 && rentals.every((item) => item.category.startsWith('RENTAL_')));
  const trades = buildBudgetSlots({ ...base, scope: 'services', includeVenue: false, includeRentals: false });
  assert.ok(trades.length > 3 && trades.every((item) => !item.category.startsWith('RENTAL_')));
});

test('une fiche sans prix ne passe plus pour la moins chère', () => {
  const pack = composeBudgetPack({
    style: 'cheap', scope: 'complete', slots: [slot('DJ', 1)], budgetFc: 1000, estimate: noMarket,
    offers: [offer('sans-prix', 'DJ', 0, 50), offer('avec-prix', 'DJ', 400)],
  });
  assert.equal(pack.lines[0].offer?.slug, 'avec-prix');
});

test('une fiche sans prix seule est gardée, chiffrée au prix du marché', () => {
  const run = (estimate: Parameters<typeof composeBudgetPack>[0]['estimate']) => composeBudgetPack({
    style: 'balanced', scope: 'complete', slots: [slot('DJ', 1)], budgetFc: 1000, estimate, offers: [offer('sans-prix', 'DJ', 0)],
  }).lines[0];
  assert.deepEqual([run(market({ DJ: [200, 300, 500] })).offer?.slug, run(market({ DJ: [200, 300, 500] })).amountFc], ['sans-prix', 300]);
  assert.equal(run(noMarket).amountFc, 0);
});

test('la salle ne mange pas le budget des autres postes et le total reste dans le budget', () => {
  const slots = [slot('VENUE', 0.5), slot('CATERING', 0.3), slot('DJ', 0.2)];
  const offers = [
    offer('salle-a', 'VENUE', 400), offer('salle-b', 'VENUE', 700), offer('salle-c', 'VENUE', 950),
    offer('traiteur', 'CATERING', 250), offer('dj', 'DJ', 150),
  ];
  for (const style of ['cheap', 'balanced', 'comfort'] as const) {
    const pack = composeBudgetPack({ style, scope: 'complete', slots, offers, budgetFc: 1000, estimate: noMarket });
    assert.deepEqual(categories(pack), ['CATERING', 'DJ', 'VENUE'], style);
    assert.ok(total(pack) <= 1000, style);
  }
});

test('un poste absent du catalogue prend le prix du marché, sinon il est signalé', () => {
  const pack = composeBudgetPack({
    style: 'balanced', scope: 'complete', budgetFc: 1000, offers: [offer('salle', 'VENUE', 300)],
    slots: [slot('VENUE', 0.4), slot('CATERING', 0.4), slot('DJ', 0.2)],
    estimate: market({ CATERING: [200, 300, 400] }),
  });
  const catering = pack.lines.find((line) => line.category === 'CATERING');
  assert.equal(catering?.offer, null);
  assert.equal(catering?.amountFc, 300);
  assert.deepEqual(pack.missing, [{ category: 'DJ', asked: false, reason: 'none' }]);
});

test('une offre hors de portée cède la place au prix du marché, et on le dit', () => {
  const pack = composeBudgetPack({
    style: 'cheap', scope: 'complete', budgetFc: 1000, offers: [offer('palace', 'VENUE', 10_000)],
    slots: [slot('VENUE', 0.5), slot('CATERING', 0.5)],
    estimate: market({ VENUE: [300, 400, 800], CATERING: [300, 400, 500] }),
  });
  const venue = pack.lines.find((line) => line.category === 'VENUE');
  assert.equal(venue?.amountFc, 300);
  assert.equal(venue?.tooExpensiveFc, 10_000);
});

test('un poste trop cher est signalé avec son prix de départ', () => {
  const pack = composeBudgetPack({
    style: 'balanced', scope: 'complete', budgetFc: 1000, estimate: noMarket,
    slots: [slot('CATERING', 0.5), slot('VENUE', 0.5)],
    offers: [offer('palace', 'VENUE', 10_000), offer('traiteur', 'CATERING', 400)],
  });
  assert.deepEqual(categories(pack), ['CATERING']);
  assert.deepEqual(pack.missing, [{ category: 'VENUE', asked: false, reason: 'budget', fromFc: 10_000 }]);
});

test('un budget trop court montre tout de même le poste le moins cher', () => {
  const pack = composeBudgetPack({
    style: 'cheap', scope: 'complete', budgetFc: 100, estimate: noMarket,
    slots: [slot('VENUE', 0.5), slot('DJ', 0.5)], offers: [offer('salle', 'VENUE', 900), offer('dj', 'DJ', 400)],
  });
  assert.deepEqual(categories(pack), ['DJ']);
  assert.deepEqual(pack.missing.map((line) => line.category), ['VENUE']);
});

test('à prix égal, la fiche la plus proche des envies est choisie', () => {
  const pack = composeBudgetPack({
    style: 'balanced', scope: 'complete', budgetFc: 1000, estimate: noMarket, slots: [slot('DJ', 1)],
    offers: [offer('dj-banal', 'DJ', 400, 0), offer('dj-rumba', 'DJ', 400, 30)],
  });
  assert.equal(pack.lines[0].offer?.slug, 'dj-rumba');
});

test('les trois formules montent en prix et varient les fiches', () => {
  const offers = [100, 200, 300, 400, 500].map((cost) => offer(`dj-${cost}`, 'DJ', cost, cost === 100 ? 0 : 5));
  const used = new Set<string>();
  const floors = new Map<string, number>();
  const picks = (['cheap', 'balanced', 'comfort'] as const).map((style) => {
    const { lines } = composeBudgetPack({ style, scope: 'complete', slots: [slot('DJ', 1)], offers, budgetFc: 400, estimate: noMarket, used, floors });
    used.add(lines[0].offer!.slug);
    floors.set('DJ', lines[0].amountFc);
    return lines[0].amountFc;
  });
  assert.equal(new Set(picks).size, 3);
  assert.deepEqual(picks, [...picks].sort((a, b) => a - b));
});

test('un élément à garder est toujours présent et remplace la recherche de son poste', () => {
  const kept = offer('ma-salle', 'VENUE', 900);
  const pack = composeBudgetPack({
    style: 'cheap', scope: 'complete', budgetFc: 1000, estimate: noMarket, keep: [kept],
    slots: [slot('VENUE', 0.5), slot('DJ', 0.5)], offers: [kept, offer('salle-b', 'VENUE', 100), offer('dj', 'DJ', 80)],
  });
  assert.deepEqual(pack.lines.map((line) => line.offer?.slug), ['ma-salle', 'dj']);
});

test('les options n’entrent pas dans la formule économique', () => {
  const run = (style: 'cheap' | 'comfort') => composeBudgetPack({
    style, scope: 'complete', budgetFc: 1000, estimate: noMarket,
    slots: [slot('DJ', 0.5), slot('VIDEO', 0.5, false)], offers: [offer('dj', 'DJ', 100), offer('video', 'VIDEO', 100)],
  });
  assert.deepEqual(categories(run('cheap')), ['DJ']);
  assert.deepEqual(categories(run('comfort')), ['DJ', 'VIDEO']);
});

test('sans budget, tous les postes nécessaires sont chiffrés', () => {
  const pack = composeBudgetPack({
    style: 'balanced', scope: 'complete', budgetFc: 0, estimate: market({ CATERING: [1, 2, 3] }),
    slots: [slot('VENUE', 0.5), slot('CATERING', 0.5)], offers: [offer('salle', 'VENUE', 10_000)],
  });
  assert.deepEqual(categories(pack), ['CATERING', 'VENUE']);
});

test('la capacité retient le quota déclaré et préfère une salle à la bonne taille', () => {
  assert.equal(venueCapacity(8, 145), 145);
  assert.equal(venueCapacity(0, null), null);
  assert.ok(capacityFit(160, 150) > capacityFit(400, 150));
  assert.ok(capacityFit(400, 150) > capacityFit(null, 150));
});

test('une fiche prévue pour un autre événement ne sert qu’en dernier recours', () => {
  const rows = [
    { slug: 'a', category: 'DJ', eventMatch: 'no' as const },
    { slug: 'b', category: 'DJ', eventMatch: 'unknown' as const },
    { slug: 'c', category: 'MC', eventMatch: 'no' as const },
  ];
  assert.deepEqual(keepMatchingEventType(rows).map((row) => row.slug), ['b', 'c']);
});

test('une envie écrite est suivie dans les trois formules', () => {
  const offers = [{ ...offer('dj-rumba', 'DJ', 400, 6), wishHits: 1 }, offer('dj-star', 'DJ', 900), offer('dj-club', 'DJ', 390)];
  const used = new Set<string>();
  for (const style of ['cheap', 'balanced', 'comfort'] as const) {
    const { lines } = composeBudgetPack({ style, scope: 'complete', slots: [slot('DJ', 1)], offers, budgetFc: 1000, estimate: noMarket, used });
    used.add(lines[0].offer!.slug);
    assert.equal(lines[0].offer?.slug, 'dj-rumba', style);
  }
});

test('la formule Confort ne fait moins bien sur aucun poste', () => {
  const slots = [slot('VENUE', 0.4), slot('CATERING', 0.3), slot('DECORATION', 0.15), slot('DJ', 0.15)];
  const estimate = market({ VENUE: [900, 2000, 4500], CATERING: [1800, 3000, 5250], DECORATION: [400, 900, 2200], DJ: [250, 500, 1000] });
  const floors = new Map<string, number>();
  for (const style of ['cheap', 'balanced', 'comfort'] as const) {
    const pack = composeBudgetPack({ style, scope: 'complete', slots, offers: [], budgetFc: 8500, estimate, floors });
    assert.equal(pack.lines.length, 4, style);
    assert.ok(total(pack) <= 8500, style);
    for (const line of pack.lines) {
      assert.ok(line.amountFc >= (floors.get(line.category) ?? 0), `${style} ${line.category}`);
      floors.set(line.category, line.amountFc);
    }
  }
});
