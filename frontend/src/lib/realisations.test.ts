import assert from 'node:assert/strict';
import test from 'node:test';
import { pickFeaturedRealisations, type RealisationPost } from './realisations.ts';

function post(id: string, team: string, day: number, extra: Partial<RealisationPost> = {}): RealisationPost {
  return {
    id,
    content: `Travail ${id}`,
    mediaUrls: [{ url: `https://img.test/${id}.jpg`, type: 'IMAGE' }],
    createdAt: `2026-12-${String(day).padStart(2, '0')}T10:00:00Z`,
    author: { kind: 'service', name: `Offre ${id}`, city: 'Kinshasa', href: `/marketplace/prestataires/${id}` },
    team: { name: team, city: null, href: `/marketplace/vitrine/${team}` },
    ...extra,
  };
}

test('une réalisation par équipe avant d’en montrer une deuxième', () => {
  const posts = [post('a1', 'A', 20), post('a2', 'A', 19), post('a3', 'A', 18), post('b1', 'B', 10), post('c1', 'C', 5)];
  assert.deepEqual(pickFeaturedRealisations(posts, 4).map((r) => r.id), ['a1', 'b1', 'c1', 'a2']);
});

test('sans photo, la réalisation n’est pas mise en avant', () => {
  const posts = [
    post('texte', 'A', 20, { mediaUrls: [] }),
    post('video', 'B', 19, { mediaUrls: [{ url: 'https://img.test/v.mp4', type: 'VIDEO' }] }),
  ];
  assert.deepEqual(pickFeaturedRealisations(posts, 5), []);
});

test('sans équipe fournie par le serveur, la fiche la remplace', () => {
  const [item] = pickFeaturedRealisations([post('a', 'A', 20, { team: undefined })], 5);
  assert.equal(item.team.name, 'Offre a');
  assert.equal(item.team.href, '/marketplace/prestataires/a');
  assert.equal(item.subject, null);
});

test('équipe sans vitrine : le lien mène à sa fiche', () => {
  const [item] = pickFeaturedRealisations([post('a', 'A', 20, { team: { name: 'Org', city: null, href: null } })], 5);
  assert.equal(item.team.name, 'Org');
  assert.equal(item.team.href, '/marketplace/prestataires/a');
  assert.equal(item.subject, 'Offre a');
});
