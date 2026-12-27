/** Choix des réalisations mises en avant (accueil, marketplace). Sans import pour rester testable seul. */

export type RealisationTeam = { name: string; city?: string | null; href: string | null };

export type RealisationPost = {
  id: string;
  content: string | null;
  mediaUrls: Array<{ url: string; type: 'IMAGE' | 'VIDEO' }>;
  createdAt: string;
  author: { kind: string; name: string; city?: string | null; href: string | null } | null;
  /** Absent tant que le serveur n'a pas la version qui nomme l'équipe. */
  team?: RealisationTeam | null;
};

export type FeaturedRealisation = {
  id: string;
  photoUrl: string;
  photoCount: number;
  caption: string | null;
  team: RealisationTeam;
  /** Salle ou prestation concernée, si son nom diffère de celui de l'équipe. */
  subject: string | null;
  href: string;
};

function toFeatured(post: RealisationPost): FeaturedRealisation | null {
  const photos = (post.mediaUrls || []).filter((m) => m.type === 'IMAGE' && m.url);
  const source = post.team ?? post.author;
  if (!photos.length || !source?.name) return null;
  return {
    id: post.id,
    photoUrl: photos[0].url,
    photoCount: photos.length,
    caption: post.content?.trim() || null,
    team: {
      name: source.name,
      city: source.city || post.author?.city || null,
      // Équipe sans vitrine (salle seule) : sa fiche tient lieu de vitrine.
      href: source.href || post.author?.href || null,
    },
    subject: post.author && post.author.name !== source.name ? post.author.name : null,
    href: `/activite#post-${post.id}`,
  };
}

/**
 * Réalisations avec photo, de la plus récente à la plus ancienne, une par équipe et par tour :
 * une équipe qui publie beaucoup n'occupe pas toute la rangée.
 */
export function pickFeaturedRealisations(posts: RealisationPost[], limit: number): FeaturedRealisation[] {
  const byTeam = new Map<string, FeaturedRealisation[]>();
  const recent = [...posts].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  for (const post of recent) {
    const item = toFeatured(post);
    if (!item) continue;
    const key = item.team.href || item.team.name;
    byTeam.set(key, [...(byTeam.get(key) || []), item]);
  }
  const queues = [...byTeam.values()];
  const picked: FeaturedRealisation[] = [];
  for (let round = 0; picked.length < limit && queues.some((q) => q.length > round); round += 1) {
    for (const queue of queues) {
      if (queue[round] && picked.length < limit) picked.push(queue[round]);
    }
  }
  return picked;
}
