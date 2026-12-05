/**
 * Bande-annonce d'un film lue sur l'écran de la salle, pendant le choix des places :
 * quel écran la reçoit et comment la lire. Fonctions pures, testées par screenTrailer.test.ts.
 */

/** Écrans 3D qui savent afficher une vidéo à la place de leur image. */
const TRAILER_SCREEN_KINDS = new Set([
  'cinemaScreen',
  'ledCurvedWall',
  'videoWall',
  'motorizedScreen',
  'tripodScreen',
  'inflatableScreen',
  'tvCart',
  'ledTotem',
]);

type ScreenFixtureLike = {
  id?: string;
  kind?: string;
  screenKind?: string;
  screenPowered?: boolean;
  w?: number;
};

/**
 * L'écran qui passe la bande-annonce : le grand écran de cinéma s'il y en a un, sinon
 * le plus large des autres écrans allumés. null si la salle n'a pas d'écran adapté.
 */
export function pickTrailerScreen(fixtures: readonly unknown[] | null | undefined): string | null {
  let best: { id: string; cinema: boolean; w: number } | null = null;
  for (const raw of fixtures ?? []) {
    if (!raw || typeof raw !== 'object') continue;
    const f = raw as ScreenFixtureLike;
    if (f.kind !== 'screen' || !f.id || !f.screenKind || !TRAILER_SCREEN_KINDS.has(f.screenKind)) continue;
    if (f.screenPowered === false) continue;
    const cand = { id: f.id, cinema: f.screenKind === 'cinemaScreen', w: Number(f.w) || 0 };
    if (!best || (cand.cinema && !best.cinema) || (cand.cinema === best.cinema && cand.w > best.w)) best = cand;
  }
  return best?.id ?? null;
}

/**
 * Écrans qui passent la vidéo de la musique : tous les écrans allumés capables d'afficher
 * une vidéo, les plus grands d'abord (grand écran de cinéma en tête), `max` au plus.
 */
export function pickVideoScreens(fixtures: readonly unknown[] | null | undefined, max = 4): string[] {
  const list: Array<{ id: string; cinema: boolean; w: number }> = [];
  for (const raw of fixtures ?? []) {
    if (!raw || typeof raw !== 'object') continue;
    const f = raw as ScreenFixtureLike;
    if (f.kind !== 'screen' || !f.id || !f.screenKind || !TRAILER_SCREEN_KINDS.has(f.screenKind)) continue;
    if (f.screenPowered === false) continue;
    list.push({ id: f.id, cinema: f.screenKind === 'cinemaScreen', w: Number(f.w) || 0 });
  }
  list.sort((a, b) => Number(b.cinema) - Number(a.cinema) || b.w - a.w);
  return list.slice(0, Math.max(0, max)).map((f) => f.id);
}

export type TrailerSource =
  | { kind: 'file'; url: string }
  | { kind: 'embed'; url: string };

function youtubeId(u: URL): string | null {
  const host = u.hostname.replace(/^www\./, '');
  let id: string | null = null;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0] || null;
  else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
    id = u.searchParams.get('v') || /^\/(?:embed|shorts|live)\/([^/?#]+)/.exec(u.pathname)?.[1] || null;
  }
  return id && /^[\w-]{6,20}$/.test(id) ? id : null;
}

/**
 * Comment lire la bande-annonce sur l'écran : fichier vidéo (.mp4, .webm, .mov) posé
 * directement sur la toile, ou lecteur YouTube / Vimeo sans commandes, en boucle.
 * Le son est coupé tant que l'acheteur ne l'a pas demandé (lecture automatique permise).
 */
export function trailerScreenSource(
  url: string | null | undefined,
  muted: boolean,
  options: { startSec?: number; loop?: boolean } = {},
): TrailerSource | null {
  const loop = options.loop ?? true;
  const start = options.startSec && options.startSec > 0 ? String(Math.floor(options.startSec)) : null;
  if (!url) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  if (/\.(mp4|webm|mov)$/i.test(u.pathname)) return { kind: 'file', url };
  const mute = muted ? '1' : '0';
  const yt = youtubeId(u);
  if (yt) {
    const q = new URLSearchParams({
      autoplay: '1',
      mute,
      controls: '0',
      rel: '0',
      playsinline: '1',
      modestbranding: '1',
      iv_load_policy: '3',
      disablekb: '1',
    });
    if (loop) {
      q.set('loop', '1');
      q.set('playlist', yt);
    }
    if (start) q.set('start', start);
    return { kind: 'embed', url: `https://www.youtube-nocookie.com/embed/${yt}?${q.toString()}` };
  }
  const host = u.hostname.replace(/^www\./, '');
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const vid = /(\d{5,12})/.exec(u.pathname)?.[1];
    if (vid) {
      const q = new URLSearchParams({ autoplay: '1', muted: mute, loop: loop ? '1' : '0', background: muted ? '1' : '0', controls: '0' });
      return { kind: 'embed', url: `https://player.vimeo.com/video/${vid}?${q.toString()}${start ? `#t=${start}s` : ''}` };
    }
  }
  return null;
}
