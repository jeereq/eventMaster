'use client';

/**
 * Panneau « Musique » de la visite 3D : on choisit d'où joue le son (scène, régie DJ,
 * enceintes posées), une playlist d'artiste ou ses propres fichiers, et les invités
 * dansent sur la piste au rythme du morceau.
 *
 * Droits d'auteur : rien n'est livré avec l'application. Les playlists passent par le
 * lecteur YouTube intégré des chaînes officielles (visible, comme l'exigent les règles
 * de YouTube), avec des liens vers Spotify et Deezer. Les fichiers personnels sont lus
 * dans le navigateur et ne quittent jamais l'appareil.
 *
 * Son spatialisé :
 * - fichiers personnels : Web Audio, un panoramique 3D (HRTF) par haut-parleur, l'auditeur
 *   est la caméra (ou les yeux de l'invité en « Vue invité ») ;
 * - YouTube : le son du lecteur ne peut pas être traité, on règle son volume selon la
 *   distance aux haut-parleurs.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import {
  ExternalLink,
  Info,
  Music,
  Pause,
  Play,
  Speaker,
  StepForward,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
  ChevronDown,
  ChevronUp, YouTubeIcon, SpotifyIcon,
  Monitor,
  Moon,
} from '@/components/icons';
import {
  ARTIST_PLAYLISTS,
  DEFAULT_DANCE_BPM,
  MAX_LOCAL_TRACKS,
  MUSIC_SOURCE_MODES,
  isPlayableAudioFile,
  isPlayableVideoFile,
  musicGainAt,
  trackTitleFromFileName,
  type ArtistPlaylist,
  type MusicEmitter,
  type MusicSourceMode,
} from '@/lib/roomMusic';
import type { MusicListener } from '@/components/room/RoomMusicScene';

/* ------------------------------------------------------------------ */
/* Lecteur YouTube (API IFrame)                                         */
/* ------------------------------------------------------------------ */

interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  nextVideo(): void;
  setVolume(v: number): void;
  loadPlaylist(opts: { list: string; listType: 'playlist'; index?: number }): void;
  getVideoData?: () => { title?: string; author?: string; video_id?: string };
  getCurrentTime?: () => number;
  destroy(): void;
}
interface YTNamespace {
  Player: new (el: HTMLElement, opts: Record<string, unknown>) => YTPlayer;
  PlayerState: { PLAYING: number; PAUSED: number; ENDED: number };
}
declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTNamespace> | null = null;
function loadYouTubeApi(): Promise<YTNamespace> {
  if (typeof window === 'undefined') return Promise.reject(new Error('ssr'));
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      if (window.YT) resolve(window.YT);
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    const fail = () => {
      ytApiPromise = null;
      reject(new Error('Lecteur YouTube indisponible'));
    };
    script.onerror = fail;
    // Réseau filtré ou bloqueur : on n'attend pas indéfiniment.
    window.setTimeout(() => {
      if (!window.YT?.Player) fail();
    }, 30000);
    document.head.appendChild(script);
  });
  return ytApiPromise;
}

/* ------------------------------------------------------------------ */
/* Tempo                                                                */
/* ------------------------------------------------------------------ */

const TEMPO_CHOICES = [
  { bpm: 96, label: 'Lente' },
  { bpm: 112, label: 'Rumba' },
  { bpm: 126, label: 'Ndombolo' },
  { bpm: 140, label: 'Sebene' },
] as const;

interface LocalTrack {
  id: string;
  title: string;
  url: string;
  /** Clip vidéo : l'image passe sur les écrans de la salle. */
  video?: boolean;
}

/** Image de la musique à passer sur les écrans de la salle. */
export type RoomMusicVideo =
  | { kind: 'youtube'; videoId: string; startSec: number }
  | { kind: 'file'; url: string; media: React.RefObject<HTMLMediaElement | null> };

export interface RoomMusicPlayback {
  playing: boolean;
  bpm: number;
  /** Clip en cours (YouTube ou fichier vidéo), lu muet sur les écrans. */
  video?: RoomMusicVideo | null;
  /** Lumières de la salle baissées pendant que le clip passe sur les écrans. */
  dimLights?: boolean;
}

export interface RoomMusicPanelProps {
  /** Panneau déplié (sinon seul le lecteur réduit reste visible pendant la lecture). */
  open: boolean;
  onClose: () => void;
  /** Haut-parleurs qui jouent, pour le mode choisi (vide = musique d'ambiance). */
  emitters: MusicEmitter[];
  modes: MusicSourceMode[];
  mode: MusicSourceMode;
  onModeChange: (mode: MusicSourceMode) => void;
  /** Où se trouve l'auditeur (la caméra), mis à jour par la 3D. */
  listenerRef: React.RefObject<MusicListener>;
  onPlaybackChange: (state: RoomMusicPlayback) => void;
  /** Ce qui manque pour voir danser (pas de piste, invités non inclus…). */
  danceNote?: string | null;
  /** La salle a des écrans qui peuvent passer le clip. */
  hasVideoScreens?: boolean;
  className?: string;
}

function emitterSummary(emitters: MusicEmitter[]): string {
  if (emitters.length === 0) return 'Ambiance dans toute la salle (aucune sono posée)';
  const fixtures = new Map<string, MusicEmitter>();
  for (const e of emitters) fixtures.set(e.fixtureId, e);
  const list = [...fixtures.values()];
  const speakers = list.filter((e) => e.kind === 'speaker').length;
  const parts: string[] = [];
  const screens = list.filter((e) => e.kind === 'screen').length;
  if (screens > 0) parts.push(screens > 1 ? `${screens} écrans` : 'l’écran');
  if (list.some((e) => e.kind === 'stage')) parts.push('la scène');
  if (list.some((e) => e.kind === 'dj')) parts.push('la régie DJ');
  if (speakers > 0) parts.push(`${speakers} enceinte${speakers > 1 ? 's' : ''}`);
  return `Le son sort de ${parts.join(', ')}`;
}

export default function RoomMusicPanel({
  open,
  onClose,
  emitters,
  modes,
  mode,
  onModeChange,
  listenerRef,
  onPlaybackChange,
  danceNote,
  hasVideoScreens = false,
  className,
}: RoomMusicPanelProps) {
  const [tab, setTab] = useState<'artists' | 'files'>('artists');
  const [artist, setArtist] = useState<ArtistPlaylist | null>(null);
  const [ytPlaying, setYtPlaying] = useState(false);
  const [ytTitle, setYtTitle] = useState('');
  const [ytVideo, setYtVideo] = useState<{ videoId: string; startSec: number } | null>(null);
  const [ytError, setYtError] = useState<string | null>(null);
  const [tracks, setTracks] = useState<LocalTrack[]>([]);
  const [trackIndex, setTrackIndex] = useState(-1);
  const [filePlaying, setFilePlaying] = useState(false);
  const [fileNote, setFileNote] = useState<string | null>(null);
  const [volume, setVolume] = useState(80);
  const [muted, setMuted] = useState(false);
  const [spatial, setSpatial] = useState(true);
  const [bpm, setBpm] = useState(DEFAULT_DANCE_BPM);
  const [collapsed, setCollapsed] = useState(false);
  // Clip sur les écrans et lumières tamisées pendant qu'il passe (comme en boîte ou en concert).
  const [clipOnScreens, setClipOnScreens] = useState(true);
  const [dimLights, setDimLights] = useState(true);

  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayer | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const graphRef = useRef<{
    ctx: AudioContext;
    source: MediaElementAudioSourceNode;
    master: GainNode;
    ambient: GainNode;
    spatialBus: GainNode;
    panners: Map<string, PannerNode>;
  } | null>(null);
  const tracksRef = useRef<LocalTrack[]>([]);
  useEffect(() => {
    tracksRef.current = tracks;
  }, [tracks]);

  const playing = ytPlaying || filePlaying;
  const level = muted ? 0 : volume / 100;

  // Le clip passe aussi sur les écrans de la salle (sans le son, qui vient de la sono).
  const currentTrack = trackIndex >= 0 ? tracks[trackIndex] : undefined;
  const fileVideoUrl = filePlaying && currentTrack?.video ? currentTrack.url : null;
  const video = useMemo<RoomMusicVideo | null>(() => {
    if (!clipOnScreens) return null;
    if (fileVideoUrl) return { kind: 'file', url: fileVideoUrl, media: audioRef };
    if (ytPlaying && ytVideo) return { kind: 'youtube', videoId: ytVideo.videoId, startSec: ytVideo.startSec };
    return null;
  }, [clipOnScreens, fileVideoUrl, ytPlaying, ytVideo]);

  useEffect(() => {
    onPlaybackChange({ playing, bpm, video, dimLights });
  }, [playing, bpm, video, dimLights, onPlaybackChange]);

  // Les URL locales sont libérées en quittant la salle.
  useEffect(() => () => {
    for (const t of tracksRef.current) URL.revokeObjectURL(t.url);
    try { ytPlayerRef.current?.destroy(); } catch { /* lecteur déjà détruit */ }
    graphRef.current?.ctx.close().catch(() => undefined);
  }, []);

  /* ---------- YouTube ---------- */

  const pauseFile = useCallback(() => {
    audioRef.current?.pause();
  }, []);

  const playArtist = useCallback((p: ArtistPlaylist) => {
    pauseFile();
    setArtist(p);
    setBpm(p.bpm);
    setYtError(null);
    setYtTitle('');
    setCollapsed(false);
    const existing = ytPlayerRef.current;
    if (existing) {
      existing.loadPlaylist({ list: p.youtubePlaylistId, listType: 'playlist', index: 0 });
      return;
    }
    loadYouTubeApi().then((YT) => {
      const host = ytHostRef.current;
      if (!host) return;
      const mount = document.createElement('div');
      host.replaceChildren(mount);
      ytPlayerRef.current = new YT.Player(mount, {
        host: 'https://www.youtube-nocookie.com',
        width: '100%',
        height: '100%',
        playerVars: {
          listType: 'playlist',
          list: p.youtubePlaylistId,
          autoplay: 1,
          playsinline: 1,
          rel: 0,
          origin: window.location.origin,
        },
        events: {
          onReady: (e: { target: YTPlayer }) => {
            e.target.setVolume(Math.round(level * 100));
            e.target.playVideo();
          },
          onStateChange: (e: { data: number; target: YTPlayer }) => {
            setYtPlaying(e.data === YT.PlayerState.PLAYING);
            if (e.data === YT.PlayerState.PLAYING) {
              const data = e.target.getVideoData?.();
              if (data?.title) setYtTitle(data.title);
              // Les écrans reprennent le clip là où il en est (nouveau morceau ou reprise après pause).
              const id = data?.video_id;
              if (id) {
                let at = 0;
                try { at = e.target.getCurrentTime?.() ?? 0; } catch { /* lecteur pas prêt */ }
                setYtVideo({ videoId: id, startSec: at });
              }
            }
          },
          // Clip non intégrable ou retiré : on passe au suivant de la chaîne.
          onError: (e: { target: YTPlayer }) => {
            try { e.target.nextVideo(); } catch { /* fin de liste */ }
          },
        },
      });
    }).catch(() => setYtError('Le lecteur YouTube n’a pas pu se charger (connexion ou bloqueur). Ouvrez la playlist sur YouTube, Spotify ou Deezer.'));
  }, [level, pauseFile]);

  const toggleYt = useCallback(() => {
    const p = ytPlayerRef.current;
    if (!p) return;
    if (ytPlaying) p.pauseVideo();
    else {
      pauseFile();
      p.playVideo();
    }
  }, [ytPlaying, pauseFile]);

  /* ---------- Fichiers personnels + Web Audio ---------- */

  const ensureGraph = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return null;
    if (graphRef.current) return graphRef.current;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    const ctx = new Ctx();
    const source = ctx.createMediaElementSource(audio);
    const master = ctx.createGain();
    const ambient = ctx.createGain();
    const spatialBus = ctx.createGain();
    master.connect(ctx.destination);
    ambient.connect(master);
    spatialBus.connect(master);
    source.connect(ambient);
    graphRef.current = { ctx, source, master, ambient, spatialBus, panners: new Map() };
    return graphRef.current;
  }, []);

  // Un panoramique 3D par haut-parleur actif (8 au plus, les plus nombreux se recouvrent).
  useEffect(() => {
    const g = graphRef.current;
    if (!g) return;
    const wanted = spatial ? emitters.slice(0, 8) : [];
    const keep = new Set(wanted.map((e) => e.id));
    for (const [id, node] of g.panners) {
      if (!keep.has(id)) {
        try { g.source.disconnect(node); } catch { /* déjà débranché */ }
        node.disconnect();
        g.panners.delete(id);
      }
    }
    for (const e of wanted) {
      let node = g.panners.get(e.id);
      if (!node) {
        node = g.ctx.createPanner();
        node.panningModel = 'HRTF';
        node.distanceModel = 'inverse';
        node.refDistance = 2.5;
        node.rolloffFactor = 0.9;
        node.connect(g.spatialBus);
        g.source.connect(node);
        g.panners.set(e.id, node);
      }
      if (node.positionX) {
        node.positionX.value = e.x;
        node.positionY.value = e.y;
        node.positionZ.value = e.z;
      } else {
        node.setPosition(e.x, e.y, e.z);
      }
    }
    // Sans sono précise (ou son 3D coupé) : tout passe par l'ambiance ; sinon un peu de « salle » en fond.
    g.ambient.gain.value = wanted.length === 0 ? 1 : 0.22;
    // Plusieurs enceintes : on répartit le niveau pour ne pas saturer.
    g.spatialBus.gain.value = 1 / Math.sqrt(Math.max(1, wanted.length));
  }, [emitters, spatial, filePlaying]);

  // Volume général.
  useEffect(() => {
    const g = graphRef.current;
    if (g) g.master.gain.value = level;
  }, [level, filePlaying]);

  // L'auditeur suit la caméra ; le volume YouTube suit la distance aux haut-parleurs.
  useEffect(() => {
    if (!playing) return undefined;
    const id = window.setInterval(() => {
      const l = listenerRef.current;
      if (!l) return;
      const g = graphRef.current;
      if (g && filePlaying) {
        const lis = g.ctx.listener;
        const t = g.ctx.currentTime;
        if (lis.positionX) {
          lis.positionX.setTargetAtTime(l.x, t, 0.05);
          lis.positionY.setTargetAtTime(l.y, t, 0.05);
          lis.positionZ.setTargetAtTime(l.z, t, 0.05);
          lis.forwardX.setTargetAtTime(l.fx, t, 0.05);
          lis.forwardY.setTargetAtTime(l.fy, t, 0.05);
          lis.forwardZ.setTargetAtTime(l.fz, t, 0.05);
          lis.upX.setTargetAtTime(l.ux, t, 0.05);
          lis.upY.setTargetAtTime(l.uy, t, 0.05);
          lis.upZ.setTargetAtTime(l.uz, t, 0.05);
        } else {
          lis.setPosition(l.x, l.y, l.z);
          lis.setOrientation(l.fx, l.fy, l.fz, l.ux, l.uy, l.uz);
        }
      }
      const yt = ytPlayerRef.current;
      if (yt && ytPlaying) {
        // Jamais tout à fait muet : depuis la vue d'ensemble on entend la salle de loin.
        const gain = spatial ? 0.3 + 0.7 * musicGainAt(l, emitters) : 1;
        try { yt.setVolume(Math.round(level * gain * 100)); } catch { /* lecteur pas prêt */ }
      }
    }, 120);
    return () => window.clearInterval(id);
  }, [playing, filePlaying, ytPlaying, emitters, level, spatial, listenerRef]);

  const playTrack = useCallback((index: number) => {
    const audio = audioRef.current;
    const track = tracksRef.current[index];
    if (!audio || !track) return;
    try { ytPlayerRef.current?.pauseVideo(); } catch { /* pas de lecteur */ }
    const g = ensureGraph();
    g?.ctx.resume().catch(() => undefined);
    setTrackIndex(index);
    setCollapsed(false);
    if (audio.src !== track.url) audio.src = track.url;
    audio.play().catch(() => setFileNote('Ce fichier ne peut pas être lu par votre navigateur.'));
  }, [ensureGraph]);

  const addFiles = useCallback((list: FileList | null) => {
    if (!list || list.length === 0) return;
    const accepted: LocalTrack[] = [];
    let refused = 0;
    for (const file of Array.from(list)) {
      if (tracksRef.current.length + accepted.length >= MAX_LOCAL_TRACKS) { refused += 1; continue; }
      const isVideo = isPlayableVideoFile(file);
      if (!isVideo && !isPlayableAudioFile(file)) { refused += 1; continue; }
      accepted.push({ id: `${Date.now()}-${accepted.length}-${file.name}`, title: trackTitleFromFileName(file.name), url: URL.createObjectURL(file), video: isVideo });
    }
    setFileNote(refused > 0 ? `${refused} fichier${refused > 1 ? 's' : ''} ignoré${refused > 1 ? 's' : ''} (ni un son ni un clip vidéo, trop lourd, ou plus de ${MAX_LOCAL_TRACKS} morceaux).` : null);
    if (accepted.length === 0) return;
    const start = tracksRef.current.length;
    const next = [...tracksRef.current, ...accepted];
    tracksRef.current = next;
    setTracks(next);
    if (!filePlaying) playTrack(start);
  }, [filePlaying, playTrack]);

  const removeTrack = useCallback((id: string) => {
    const index = tracksRef.current.findIndex((t) => t.id === id);
    if (index < 0) return;
    const [gone] = tracksRef.current.slice(index, index + 1);
    if (index === trackIndex) {
      audioRef.current?.pause();
      audioRef.current?.removeAttribute('src');
      setTrackIndex(-1);
    } else if (index < trackIndex) {
      setTrackIndex((i) => i - 1);
    }
    URL.revokeObjectURL(gone.url);
    setTracks((list) => list.filter((t) => t.id !== id));
  }, [trackIndex]);

  const toggleFile = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (filePlaying) audio.pause();
    else if (trackIndex >= 0) playTrack(trackIndex);
    else if (tracks.length > 0) playTrack(0);
  }, [filePlaying, trackIndex, tracks.length, playTrack]);

  const nextFile = useCallback(() => {
    if (tracks.length === 0) return;
    playTrack((trackIndex + 1) % tracks.length);
  }, [tracks.length, trackIndex, playTrack]);

  const stopAll = useCallback(() => {
    try { ytPlayerRef.current?.pauseVideo(); } catch { /* pas de lecteur */ }
    audioRef.current?.pause();
  }, []);

  const nowPlaying = filePlaying
    ? tracks[trackIndex]?.title ?? ''
    : ytPlaying
      ? ytTitle || artist?.artist || ''
      : '';
  const summary = useMemo(() => emitterSummary(emitters), [emitters]);
  const showYt = artist !== null && tab === 'artists';
  // Panneau fermé : il reste un lecteur réduit tant que la musique joue (le clip YouTube doit rester visible).
  const compact = !open || collapsed;

  return (
    <div
      className={cn(
        'pointer-events-auto flex flex-col overflow-hidden rounded-2xl border border-border/70 bg-background/95 text-foreground shadow-lg dark:bg-surface-elevated/95',
        !open && !playing && 'hidden',
        className,
      )}
      role="region"
      aria-label="Musique dans la salle"
    >
      <audio
        ref={audioRef}
        className="hidden"
        onPlay={() => setFilePlaying(true)}
        onPause={() => setFilePlaying(false)}
        onEnded={nextFile}
        onError={() => setFileNote('Ce fichier ne peut pas être lu par votre navigateur.')}
      />

      {/* En-tête : morceau en cours et commandes principales. */}
      <div className="flex items-center gap-2 border-b border-border/70 px-3 py-2">
        <span className={cn(
          'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full',
          playing ? 'bg-primary-solid text-primary-foreground' : 'bg-surface-muted text-foreground/80',
        )}>
          <Music className={cn('h-4 w-4', playing && 'motion-safe:animate-pulse')} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold leading-5" aria-live="polite">
            {nowPlaying || (artist ? artist.artist : 'Musique')}
          </p>
        </div>
        {playing || artist || tracks.length > 0 ? (
          <button
            type="button"
            onClick={filePlaying || (!ytPlaying && tab === 'files') ? toggleFile : toggleYt}
            aria-label={playing ? 'Mettre en pause' : 'Lire'}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-muted hover:bg-border/60"
          >
            {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
        ) : null}
        {open ? (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Déplier le panneau' : 'Réduire le panneau'}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-muted hover:text-foreground"
          >
            {collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => {
            if (!open) stopAll();
            onClose();
          }}
          aria-label={open ? 'Fermer le panneau (la musique continue)' : 'Arrêter la musique'}
          title={open ? 'Fermer le panneau (la musique continue)' : 'Arrêter la musique'}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-muted hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Lecteur YouTube : visible dès qu'une playlist d'artiste est chargée. */}
      <div className={cn('relative w-full bg-black', showYt || (artist && ytPlaying) ? 'block' : 'hidden')} style={{ height: 200 }}>
        <div ref={ytHostRef} className="absolute inset-0 [&_iframe]:h-full [&_iframe]:w-full" />
      </div>
      {ytError ? <p className="px-3 pt-2 text-xs text-red-600 dark:text-red-400" role="alert">{ytError}</p> : null}

      {!compact ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {/* Source du son : seulement s'il y a un vrai choix ; l'explication passe en infobulle. */}
          <div
            role="group"
            aria-label="D’où joue la musique"
            title={`${summary}${modes.includes('speakers') ? '' : ' · ajoutez des enceintes ou un baffle depuis « Ajouter » de l’éditeur'}`}
            className="flex flex-wrap items-center gap-1 px-3 pt-2.5"
          >
            <Speaker aria-hidden className="mr-0.5 h-4 w-4 text-muted" />
            {modes.length > 1
              ? MUSIC_SOURCE_MODES.filter((m) => modes.includes(m.id)).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={mode === m.id}
                    title={m.hint}
                    onClick={() => onModeChange(m.id)}
                    className={cn(
                      'min-h-8 rounded-full px-2.5 text-xs font-semibold transition-colors',
                      mode === m.id ? 'bg-primary-solid text-primary-foreground' : 'bg-surface-muted text-foreground/80 hover:text-foreground',
                    )}
                  >
                    {m.label}
                  </button>
                ))
              : null}
            <button
              type="button"
              aria-pressed={spatial}
              title="Son 3D : plus fort près des enceintes, selon votre place"
              onClick={() => setSpatial(!spatial)}
              className={cn(
                'min-h-8 rounded-full px-2.5 text-xs font-semibold transition-colors',
                spatial ? 'bg-primary-solid text-primary-foreground' : 'bg-surface-muted text-foreground/80 hover:text-foreground',
              )}
            >
              Son 3D
            </button>
            {hasVideoScreens ? (
              <>
                <button
                  type="button"
                  aria-pressed={clipOnScreens}
                  title="Le clip en cours passe aussi sur les écrans de la salle (sans le son)"
                  onClick={() => setClipOnScreens(!clipOnScreens)}
                  className={cn(
                    'inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 text-xs font-semibold transition-colors',
                    clipOnScreens ? 'bg-primary-solid text-primary-foreground' : 'bg-surface-muted text-foreground/80 hover:text-foreground',
                  )}
                >
                  <Monitor className="h-3.5 w-3.5" aria-hidden /> Clip sur les écrans
                </button>
                {clipOnScreens ? (
                  <button
                    type="button"
                    aria-pressed={dimLights}
                    title="Lumières de la salle baissées pendant le clip : les écrans éclairent la salle"
                    onClick={() => setDimLights(!dimLights)}
                    className={cn(
                      'inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 text-xs font-semibold transition-colors',
                      dimLights ? 'bg-primary-solid text-primary-foreground' : 'bg-surface-muted text-foreground/80 hover:text-foreground',
                    )}
                  >
                    <Moon className="h-3.5 w-3.5" aria-hidden /> Lumières tamisées
                  </button>
                ) : null}
              </>
            ) : null}
          </div>

          {/* Onglets */}
          <div className="mx-3 mt-2.5 flex gap-1 rounded-full bg-surface-muted p-1" role="tablist" aria-label="Choix de la musique">
            {([['artists', 'Artistes'], ['files', 'Mes fichiers']] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={cn(
                  'min-h-8 flex-1 rounded-full px-2.5 text-xs font-semibold transition-colors',
                  tab === id ? 'bg-surface text-foreground shadow-sm' : 'text-muted hover:text-foreground',
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === 'artists' ? (
            <ul className="px-2 py-1.5">
              {ARTIST_PLAYLISTS.map((p) => {
                const active = artist?.id === p.id;
                return (
                  <li key={p.id} className={cn('rounded-xl px-2 py-1', active ? 'bg-primary-solid/10 ring-1 ring-primary-solid/40' : 'hover:bg-surface-muted')}>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => (active ? toggleYt() : playArtist(p))}
                        aria-label={active && ytPlaying ? `Mettre en pause ${p.artist}` : `Écouter ${p.artist}`}
                        className={cn(
                          'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
                          active ? 'bg-primary-solid text-primary-foreground' : 'bg-surface-muted text-foreground',
                        )}
                      >
                        {active && ytPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                      </button>
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold" title={p.blurb}>
                        {p.artist}
                      </span>
                      {active && ytPlaying ? (
                        <button
                          type="button"
                          onClick={() => ytPlayerRef.current?.nextVideo()}
                          aria-label="Morceau suivant"
                          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-foreground/80 hover:bg-surface-muted"
                        >
                          <StepForward className="h-4 w-4" />
                        </button>
                      ) : null}
                      {[
                        { href: p.youtubeChannelUrl, name: 'YouTube', icon: <YouTubeIcon className="h-4 w-4" /> },
                        { href: p.spotifyUrl, name: 'Spotify', icon: <SpotifyIcon className="h-4 w-4" /> },
                        { href: p.deezerUrl, name: 'Deezer', icon: <ExternalLink aria-hidden className="h-4 w-4 text-muted" /> },
                      ].map((link) => (
                        <a
                          key={link.name}
                          href={link.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${p.artist} sur ${link.name}`}
                          title={link.name}
                          className="inline-flex h-8 w-7 shrink-0 items-center justify-center rounded-lg opacity-80 transition hover:bg-surface-muted hover:opacity-100"
                        >
                          {link.icon}
                        </a>
                      ))}
                    </div>
                  </li>
                );
              })}
              <li className="flex gap-1.5 px-2 pt-1 text-xs text-muted">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>Clips officiels, lus par YouTube.</span>
              </li>
            </ul>
          ) : (
            <div className="space-y-2 p-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*,.mp3,.m4a,.aac,.ogg,.opus,.wav,.flac,video/mp4,video/webm,video/quicktime,.mp4,.m4v,.mov"
                multiple
                className="hidden"
                onChange={(e) => {
                  addFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full min-h-11 items-center justify-center gap-2 rounded-xl border border-dashed border-border px-3 text-sm font-semibold hover:bg-surface-muted"
              >
                <Upload className="h-4 w-4" /> Ajouter mes morceaux ou clips
              </button>
              {fileNote ? <p className="text-xs text-amber-700 dark:text-amber-300" role="status">{fileNote}</p> : null}
              {tracks.length > 0 ? (
                <ul className="space-y-1">
                  {tracks.map((t, i) => (
                    <li key={t.id} className={cn('flex items-center gap-2 rounded-xl px-1.5 py-1', i === trackIndex ? 'bg-primary-solid/10' : 'hover:bg-surface-muted')}>
                      <button
                        type="button"
                        onClick={() => (i === trackIndex ? toggleFile() : playTrack(i))}
                        aria-label={i === trackIndex && filePlaying ? `Mettre en pause ${t.title}` : `Écouter ${t.title}`}
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-muted"
                      >
                        {i === trackIndex && filePlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                      </button>
                      <span className="min-w-0 flex-1 truncate text-sm">{t.title}</span>
                      <button
                        type="button"
                        onClick={() => removeTrack(t.id)}
                        aria-label={`Retirer ${t.title}`}
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-muted hover:text-foreground"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              <p className="flex gap-1.5 text-xs text-muted">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>Un clip vidéo passe aussi sur les écrans de la salle. Vos fichiers restent dans ce navigateur, jusqu’à la fermeture de la page.</span>
              </p>
            </div>
          )}

          {/* Volume et tempo des danseurs */}
          <div className="space-y-2 border-t border-border/70 px-3 py-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? 'Remettre le son' : 'Couper le son'}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-foreground/80 hover:bg-surface-muted"
              >
                {muted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <input
                type="range"
                min={0}
                max={100}
                value={volume}
                onChange={(e) => {
                  setVolume(Number(e.target.value));
                  setMuted(false);
                }}
                aria-label="Volume"
                className="min-w-0 flex-1 accent-current"
              />
              <span className="w-9 text-right text-xs tabular-nums text-muted">{muted ? 0 : volume}</span>
            </div>
            <div>
              <div role="group" aria-label={`Rythme des danseurs : ${bpm} BPM`} title={`Rythme des danseurs : ${bpm} BPM`} className="flex flex-wrap gap-1">
                {TEMPO_CHOICES.map((c) => (
                  <button
                    key={c.bpm}
                    type="button"
                    aria-pressed={Math.abs(bpm - c.bpm) < 6}
                    onClick={() => setBpm(c.bpm)}
                    className={cn(
                      'min-h-8 flex-auto whitespace-nowrap rounded-full px-2 text-[11px] font-semibold transition-colors',
                      Math.abs(bpm - c.bpm) < 6 ? 'bg-foreground text-background' : 'bg-surface-muted text-foreground/80 hover:text-foreground',
                    )}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
            {danceNote ? <p className="text-xs text-amber-700 dark:text-amber-300">{danceNote}</p> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
