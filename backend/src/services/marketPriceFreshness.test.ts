import assert from 'node:assert/strict';
import test from 'node:test';
import { chunkSlots, crossCheckProposals, keepRecentProposals, sourceAgeMonths, type ResearchProposal } from './marketPriceResearchParse.ts';
import { priceFreshness } from './marketPriceStats.ts';

const NOW = new Date('2026-12-05T12:00:00Z');

test('l’âge d’une source se lit en AAAA-MM, AAAA-MM-JJ, « mars 2026 » ou année seule', () => {
  assert.equal(sourceAgeMonths('2026-10', NOW), 2);
  assert.equal(sourceAgeMonths('2026-10-14', NOW), 2);
  assert.equal(sourceAgeMonths('mars 2025', NOW), 21);
  assert.equal(sourceAgeMonths('Février 2024', NOW), 34);
  assert.equal(sourceAgeMonths('2026', NOW), 0);
  assert.equal(sourceAgeMonths('', NOW), null);
  assert.equal(sourceAgeMonths('récemment', NOW), null);
});

const proposal = (over: Partial<ResearchProposal>): ResearchProposal => ({
  slot: 'CATERING', unit: 'PERSON', lowFc: 20_000, typicalFc: 30_000, highFc: 40_000, rationale: 'r', sources: [], ...over,
});

test('les pages de plus de 2 ans sont écartées, une ligne sans source récente est retirée', () => {
  const kept = keepRecentProposals([
    proposal({ sources: [{ title: 'a', url: 'https://a', date: '2026-06' }, { title: 'b', url: 'https://b', date: '2022-01' }] }),
    proposal({ slot: 'DJ', unit: 'EVENT', sources: [{ title: 'c', url: 'https://c', date: '2021-05' }] }),
    proposal({ slot: 'VIDEO', unit: 'EVENT', sources: [{ title: 'd', url: 'https://d' }] }),
  ], NOW);
  assert.deepEqual(kept.map((row) => row.slot), ['CATERING', 'VIDEO']);
  assert.deepEqual(kept[0].sources.map((row) => row.url), ['https://a']);
});

test('deux moteurs qui trouvent la même ligne : fourchette recoupée et sources réunies', () => {
  const merged = crossCheckProposals(
    [proposal({ model: 'gemini', sources: [{ title: 'a', url: 'https://a' }] })],
    [
      proposal({ lowFc: 25_000, typicalFc: 34_000, highFc: 50_000, model: 'gpt', sources: [{ title: 'a', url: 'https://a' }, { title: 'b', url: 'https://b' }] }),
      proposal({ slot: 'DJ', unit: 'EVENT', sources: [{ title: 'c', url: 'https://c' }] }),
    ],
  );
  assert.equal(merged.length, 2);
  const catering = merged[0];
  assert.equal(catering.lowFc, 20_000);
  assert.equal(catering.highFc, 50_000);
  assert.equal(catering.typicalFc, 32_000);
  assert.deepEqual(catering.sources.map((row) => row.url), ['https://a', 'https://b']);
  assert.equal(catering.model, 'gemini + gpt');
  assert.equal(merged[1].slot, 'DJ');
});

test('deux fourchettes incompatibles ou d’unités différentes : la première est gardée', () => {
  const first = proposal({});
  assert.equal(crossCheckProposals([first], [proposal({ lowFc: 1_000_000, typicalFc: 1_500_000, highFc: 2_000_000 })])[0], first);
  assert.equal(crossCheckProposals([first], [proposal({ unit: 'EVENT' })])[0], first);
});

test('les lignes partent par petits lots', () => {
  assert.deepEqual(chunkSlots(['a', 'b', 'c', 'd', 'e'], 2), [['a', 'b'], ['c', 'd'], ['e']]);
});

test('un prix en ligne de plus de 30 jours est rafraîchi, un prix relu par EventMaster après 6 mois', () => {
  const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();
  assert.equal(priceFreshness(null, NOW, 30), 'missing');
  assert.equal(priceFreshness({ source: 'observed', reviewedAt: null }, NOW, 30), 'fresh');
  assert.equal(priceFreshness({ source: 'reference', reviewedAt: daysAgo(10) }, NOW, 30), 'fresh');
  assert.equal(priceFreshness({ source: 'reference', reviewedAt: daysAgo(31) }, NOW, 30), 'stale');
  assert.equal(priceFreshness({ source: 'reference', reviewedAt: daysAgo(90), adminReviewed: true }, NOW, 30), 'fresh');
  assert.equal(priceFreshness({ source: 'reference', reviewedAt: daysAgo(200), adminReviewed: true }, NOW, 30), 'stale');
  assert.equal(priceFreshness({ source: 'reference', reviewedAt: daysAgo(400) }, NOW, 0), 'fresh');
});
