'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Room3DErrorBoundary from '@/components/Room3DErrorBoundary';
import { Button } from '@/components/ui';
import {
  FLUIDITY_SCENES,
  FLUIDITY_VERDICT_LABELS,
  fluidityReport,
  fluidityVerdict,
  looksCappedAt30,
  summarizeFrames,
  type DeviceSummary,
  type FluidityResult,
  type FluidityScene,
  type FluidityVerdict,
} from '@/lib/fluidityTest';
import { applyRoomTemplate } from '@/lib/roomLayoutUtils';

const RoomWebGLViewer = dynamic(() => import('@/components/RoomWebGLViewer'), { ssr: false });

/** Une scène est prête quand elle s'affiche depuis 4 s et ne s'est pas figée depuis 2 s. */
const SETTLE_MS = 4000;
const CALM_MS = 2000;
const FREEZE_MS = 400;
/** Téléphone très lent : on mesure quand même. */
const MAX_LOAD_MS = 40000;
const MEASURE_MS = 10000;
/** Entre deux salles : le temps que le navigateur rende la mémoire graphique de la précédente. */
const REST_MS = 1500;
const STORAGE_KEY = 'em-test-fluidite';

type Saved = { results: FluidityResult[]; running: string | null };

function readSaved(): Saved | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null') as Saved | null;
    return saved && Array.isArray(saved.results) ? saved : null;
  } catch {
    return null;
  }
}

function save(value: Saved) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Navigation privée : le test marche, seule la reprise après fermeture est perdue.
  }
}

/** Faute de mémoire, un téléphone peut recharger la page en plein test : la scène en cours est notée en échec. */
function recover(): FluidityResult[] {
  const saved = readSaved();
  if (!saved) return [];
  if (!saved.running) return saved.results;
  const results: FluidityResult[] = [...saved.results, { sceneId: saved.running, loadS: 0, ok: false, reason: 'page rechargée pendant la scène' }];
  save({ results, running: null });
  return results;
}

function describeDevice(): DeviceSummary {
  let gpu = 'inconnue';
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    if (gl) gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    // Puce masquée par le navigateur.
  }
  return {
    userAgent: navigator.userAgent,
    gpu,
    screen: `${window.innerWidth} × ${window.innerHeight}, densité ${Math.round(window.devicePixelRatio * 100) / 100}`,
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  };
}

/** Affiche une scène, attend qu'elle soit chargée, puis mesure pendant que la caméra descend du ciel à l'entrée. */
function SceneRun({ scene, onStep, onDone }: { scene: FluidityScene; onStep: (step: 'load' | 'measure') => void; onDone: (result: FluidityResult) => void }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef(false);
  const [flight, setFlight] = useState(0);
  /** La vue 3D a dessiné sa première image : avant, l'écran est vide et tout paraît fluide. */
  const drawnRef = useRef(false);
  const markDrawn = useCallback(() => {
    drawnRef.current = true;
  }, []);
  const blueprint = useMemo(() => applyRoomTemplate(scene.id), [scene.id]);

  const finish = useCallback((result: FluidityResult) => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDone(result);
  }, [onDone]);

  const [rested, setRested] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setRested(true), REST_MS);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!rested) return;
    const mountedAt = performance.now();
    let shownAt = 0;
    let lastFreeze = 0;
    let measureAt = 0;
    let loadS = 0;
    let previous = 0;
    let frames: number[] = [];
    let raf = requestAnimationFrame(function tick(now) {
      raf = requestAnimationFrame(tick);
      const delta = previous ? now - previous : 0;
      previous = now;
      if (!measureAt) {
        if (!shownAt) {
          if (drawnRef.current) shownAt = now;
          else if (now - mountedAt > MAX_LOAD_MS) finish({ sceneId: scene.id, loadS: MAX_LOAD_MS / 1000, ok: false, reason: 'la vue 3D ne s’est pas affichée' });
          return;
        }
        if (delta > FREEZE_MS) {
          lastFreeze = now;
          loadS = (now - mountedAt) / 1000;
        }
        const ready = now - shownAt > SETTLE_MS && now - lastFreeze > CALM_MS;
        if (!ready && now - mountedAt < MAX_LOAD_MS) return;
        loadS = Math.max(loadS, (shownAt - mountedAt) / 1000);
        measureAt = now;
        setFlight((n) => n + 1);
        onStep('measure');
        return;
      }
      frames.push(delta);
      if (now - measureAt < MEASURE_MS) return;
      const measure = summarizeFrames(frames);
      const canvas = hostRef.current?.querySelector('canvas');
      finish(measure ? { sceneId: scene.id, loadS, ok: true, measure, drawn: canvas ? `${canvas.width} × ${canvas.height}` : undefined } : { sceneId: scene.id, loadS, ok: false, reason: 'aucune image affichée' });
    });
    // Écran éteint ou autre onglet : le navigateur suspend les images, la mesure recommence au retour.
    const onVisibility = () => {
      previous = 0;
      frames = [];
      if (measureAt && !document.hidden) {
        measureAt = performance.now();
        setFlight((n) => n + 1);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [scene.id, finish, onStep, rested]);

  const fail = useCallback(() => finish({ sceneId: scene.id, loadS: 0, ok: false, reason: 'mémoire graphique insuffisante' }), [finish, scene.id]);

  return (
    <div ref={hostRef} className="relative min-h-0 flex-1" inert>
      <Room3DErrorBoundary>
        {rested && blueprint ? (
          <RoomWebGLViewer
            blueprint={blueprint}
            selected={[]}
            onSelect={() => undefined}
            readOnly
            previewMode
            // Même qualité que les plans montrés aux invités.
            renderQuality="standard"
            introFlyIn
            introView="entrance"
            introReplayKey={flight}
            hideMusic
            onContextLost={fail}
            onReady={markDrawn}
            className="h-full w-full"
          />
        ) : null}
      </Room3DErrorBoundary>
    </div>
  );
}

const VERDICT_TONE: Record<FluidityVerdict, string> = {
  smooth: 'bg-primary-solid text-primary-foreground',
  fair: 'bg-surface-muted text-foreground',
  jerky: 'bg-festive-accent text-black',
  slow: 'bg-danger text-white',
};

function ResultRow({ result }: { result: FluidityResult }) {
  const scene = FLUIDITY_SCENES.find((s) => s.id === result.sceneId);
  const verdict = result.ok ? fluidityVerdict(result.measure) : 'slow';
  return (
    <li className="flex items-center gap-4 py-4">
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-foreground">{scene?.name ?? result.sceneId}</p>
        <p className="mt-0.5 text-sm text-muted">
          {result.ok
            ? `${Math.round(result.measure.slowFps)} au plus lent · chargée en ${Math.round(result.loadS)} s`
            : `Échec : ${result.reason}`}
        </p>
      </div>
      {result.ok ? (
        <p className="shrink-0 text-right tabular-nums text-foreground">
          <span className="text-2xl font-semibold">{Math.round(result.measure.fps)}</span>
          <span className="ml-1 text-xs text-muted">images/s</span>
        </p>
      ) : null}
      <span className={`w-20 shrink-0 rounded-full px-2 py-1 text-center text-xs font-semibold ${VERDICT_TONE[verdict]}`}>
        {result.ok ? FLUIDITY_VERDICT_LABELS[verdict] : 'Échec'}
      </span>
    </li>
  );
}

export default function FluidityTest() {
  const [results, setResults] = useState<FluidityResult[]>(recover);
  const [index, setIndex] = useState<number | null>(null);
  const [step, setStep] = useState<'load' | 'measure'>('load');
  const [copied, setCopied] = useState(false);
  const [device] = useState(describeDevice);
  const reportRef = useRef<HTMLTextAreaElement>(null);

  const scene = index === null ? null : FLUIDITY_SCENES[index];
  const report = useMemo(() => fluidityReport(results, device), [results, device]);

  const start = () => {
    save({ results: [], running: FLUIDITY_SCENES[0].id });
    setResults([]);
    setCopied(false);
    setStep('load');
    setIndex(0);
  };

  const handleDone = useCallback((result: FluidityResult) => {
    if (index === null) return;
    const next = [...results, result];
    const following = FLUIDITY_SCENES[index + 1];
    save({ results: next, running: following?.id ?? null });
    setResults(next);
    setStep('load');
    setIndex(following ? index + 1 : null);
  }, [index, results]);

  const stop = () => {
    save({ results, running: null });
    setIndex(null);
  };

  // L'écran ne doit pas s'éteindre pendant les deux minutes du test.
  const running = index !== null;
  useEffect(() => {
    if (!running || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let over = false;
    navigator.wakeLock.request('screen').then((l) => {
      if (over) void l.release();
      else lock = l;
    }).catch(() => undefined);
    return () => {
      over = true;
      void lock?.release();
    };
  }, [running]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(report);
      setCopied(true);
    } catch {
      // Copie refusée par le navigateur : le texte est sélectionné, il reste à le copier à la main.
      reportRef.current?.focus();
      reportRef.current?.select();
    }
  };

  if (scene && index !== null) {
    return (
      <main className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-stage">
        <SceneRun key={scene.id} scene={scene} onStep={setStep} onDone={handleDone} />
        <div className="flex shrink-0 items-center gap-4 bg-stage px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-stage-foreground">
          <div className="min-w-0 flex-1" aria-live="polite">
            <p className="font-semibold">{scene.name} <span className="font-normal opacity-70">{index + 1} sur {FLUIDITY_SCENES.length}</span></p>
            <p className="mt-0.5 text-sm opacity-80">{step === 'load' ? 'Chargement de la scène…' : 'Mesure en cours, ne touchez pas l’écran.'}</p>
          </div>
          <Button variant="secondary" size="sm" onClick={stop}>Arrêter</Button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-dvh bg-background px-5 py-10 sm:px-8">
      <div className="mx-auto max-w-xl">
        <h1 className="em-dash-title text-3xl font-semibold text-foreground">Test de fluidité 3D</h1>
        <p className="mt-3 leading-relaxed text-muted">
          Cinq salles s’affichent l’une après l’autre et la page compte les images par seconde sur cet appareil. Comptez deux à trois minutes, en gardant la page ouverte.
        </p>
        {results.length === 0 ? (
          <>
            <ul className="mt-6 divide-y divide-border border-y border-border">
              {FLUIDITY_SCENES.map((s) => (
                <li key={s.id} className="flex items-baseline justify-between gap-4 py-3">
                  <span className="font-medium text-foreground">{s.name}</span>
                  <span className="text-right text-sm text-muted">{s.hint}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-sm leading-relaxed text-muted">Désactivez le mode économie d’énergie : il limite souvent l’affichage à 30 images par seconde.</p>
            <Button size="lg" fullWidth className="mt-6" onClick={start}>Lancer le test</Button>
          </>
        ) : (
          <>
            <ul className="mt-6 divide-y divide-border border-y border-border">
              {results.map((r) => <ResultRow key={r.sceneId} result={r} />)}
            </ul>
            <p className="mt-4 text-sm leading-relaxed text-muted">
              {looksCappedAt30(results)
                ? 'Toutes les scènes plafonnent à 30 images par seconde : le mode économie d’énergie est sans doute actif. Désactivez-le, puis refaites le test.'
                : 'À partir de 50 images par seconde, le mouvement paraît fluide. Sous 28, on voit des saccades.'}
            </p>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <Button size="lg" onClick={copy}>{copied ? 'Résultat copié' : 'Copier le résultat'}</Button>
              <Button size="lg" variant="secondary" onClick={start}>Refaire le test</Button>
            </div>
            <label className="mt-6 block text-sm font-medium text-foreground" htmlFor="rapport-fluidite">Résultat à envoyer</label>
            <textarea
              id="rapport-fluidite"
              ref={reportRef}
              readOnly
              rows={10}
              value={report}
              className="mt-2 w-full rounded-[var(--radius-card)] border border-border bg-surface p-3 text-sm leading-relaxed text-foreground"
            />
            <p className="mt-2 text-sm text-muted">Rien n’est envoyé automatiquement.</p>
          </>
        )}
      </div>
    </main>
  );
}
