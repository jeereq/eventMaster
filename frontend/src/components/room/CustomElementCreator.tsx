'use client';

/**
 * Création d’un élément de salle à partir d’une image ou d’une vidéo :
 * 1. source (photo, PNG détouré, ou image extraite d’une vidéo) ;
 * 2. recadrage autour de l’objet (cadre tracé au doigt ou à la souris), détourage automatique
 *    du fond, nettoyage (seule la forme principale est gardée) et contour de la silhouette ;
 * 3. rendu 3D (découpe, panneau, bloc, volume rond, écran vidéo) et taille réelle ;
 * 4. aperçu 3D à l’échelle d’une personne, puis ajout au plan (et à « Mes éléments »).
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { OrbitControls } from '@react-three/drei';
import { Film, ImagePlus, Scissors } from '@/components/icons';
import { Alert, Button, Modal } from '@/components/ui';
import { cn } from '@/lib/cn';
import { CustomElementMesh } from '@/components/room/CustomElementMesh';
import { LocalRoomEnvironment } from '@/components/room/LocalRoomEnvironment';
import {
  CUSTOM_ELEMENT_MODES,
  CUSTOM_ELEMENT_MODE_META,
  averageOpaqueColor,
  customElementFootprintM,
  hasTransparency,
  keepMainSubject,
  opaqueBounds,
  opaqueRatio,
  removeBackground,
  cutoutWithPrior,
  ellipsePrior,
  traceOutline,
  type CustomElementDefinition,
  type CustomElementMode,
  type RgbaImage,
} from '@/lib/roomCustomElements';

const MAX_SIDE = 1024;

type Source =
  | { kind: 'image'; file: File; url: string }
  | { kind: 'video'; file: File; url: string };

/** Cadre de recadrage, en fractions de l’image (0 → 1). */
type CropBox = { x: number; y: number; w: number; h: number };

type Processed = {
  /** Part de l’image gardée après détourage (0 → 1) : proche de 1 = presque rien retiré. */
  keptRatio: number;
  /** PNG détouré et recadré (aperçu local). */
  previewUrl: string;
  blob: Blob;
  aspect: number;
  outline: number[] | null;
  edgeColor: string;
};

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('export'))), 'image/png');
  });
}

/** Dessine une image ou l’image courante d’une vidéo dans un canvas limité à MAX_SIDE. */
function drawToCanvas(el: HTMLImageElement | HTMLVideoElement): HTMLCanvasElement {
  const srcW = el instanceof HTMLVideoElement ? el.videoWidth : el.naturalWidth;
  const srcH = el instanceof HTMLVideoElement ? el.videoHeight : el.naturalHeight;
  const k = Math.min(1, MAX_SIDE / Math.max(srcW, srcH));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(srcW * k));
  canvas.height = Math.max(1, Math.round(srcH * k));
  canvas.getContext('2d')!.drawImage(el, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Copie de la zone recadrée de l’image (ou l’image entière sans cadre). */
function cropCanvas(frame: HTMLCanvasElement, crop: CropBox | null): HTMLCanvasElement {
  if (!crop) return frame;
  const sx = Math.round(crop.x * frame.width);
  const sy = Math.round(crop.y * frame.height);
  const sw = Math.max(1, Math.round(crop.w * frame.width));
  const sh = Math.max(1, Math.round(crop.h * frame.height));
  const out = document.createElement('canvas');
  out.width = sw;
  out.height = sh;
  out.getContext('2d')!.drawImage(frame, sx, sy, sw, sh, 0, 0, sw, sh);
  return out;
}

async function processFrame(
  source: HTMLCanvasElement,
  cutBackground: boolean,
  tolerance: number,
  cropBox: CropBox | null,
  mainSubjectOnly: boolean,
): Promise<Processed> {
  const frame = cropCanvas(source, cropBox);
  const ctx = frame.getContext('2d', { willReadFrequently: true })!;
  const raw = ctx.getImageData(0, 0, frame.width, frame.height);
  const work = new ImageData(new Uint8ClampedArray(raw.data), raw.width, raw.height);
  const img: RgbaImage = { width: work.width, height: work.height, data: work.data };
  const alreadyCut = hasTransparency(img);
  const original = new Uint8ClampedArray(img.data);
  if (cutBackground && !alreadyCut) removeBackground(img, tolerance);
  const transparent = alreadyCut || cutBackground;
  // Miettes de décor restées autour de l’objet : on ne garde que la forme principale.
  if (transparent && mainSubjectOnly) keepMainSubject(img);
  // Fond chargé (photo de salle, image de nuit) : le retrait par couleur garde tout ou presque rien.
  // On repart alors de l’objet cadré au centre, affiné par ses couleurs et celles du fond.
  if (cutBackground && !alreadyCut) {
    const ratio = opaqueRatio(img);
    if (ratio < 0.08 || ratio > 0.97) {
      img.data.set(original);
      cutoutWithPrior(img, ellipsePrior(img.width, img.height), 0.12);
    }
  }
  const keptRatio = transparent ? opaqueRatio(img) : 1;
  const bounds = transparent ? opaqueBounds(img) : null;
  const pad = bounds ? Math.round(Math.max(bounds.w, bounds.h) * 0.01) : 0;
  const crop = bounds
    ? {
        x: Math.max(0, bounds.x - pad),
        y: Math.max(0, bounds.y - pad),
        w: Math.min(img.width - Math.max(0, bounds.x - pad), bounds.w + pad * 2),
        h: Math.min(img.height - Math.max(0, bounds.y - pad), bounds.h + pad * 2),
      }
    : { x: 0, y: 0, w: img.width, h: img.height };
  const out = document.createElement('canvas');
  out.width = crop.w;
  out.height = crop.h;
  const octx = out.getContext('2d')!;
  octx.putImageData(work, -crop.x, -crop.y);
  const cropped = octx.getImageData(0, 0, crop.w, crop.h);
  const croppedImg: RgbaImage = { width: crop.w, height: crop.h, data: cropped.data };
  const outline = transparent ? traceOutline(croppedImg) : null;
  const blob = await canvasToBlob(out);
  return {
    keptRatio,
    previewUrl: URL.createObjectURL(blob),
    blob,
    aspect: crop.w / crop.h,
    outline,
    edgeColor: averageOpaqueColor(croppedImg),
  };
}

/**
 * Image source avec un cadre à tracer (glisser au doigt ou à la souris) pour isoler l’objet
 * avant le détourage : indispensable quand l’objet est pris dans une salle chargée.
 */
function CropSelector({ src, crop, onChange }: { src: string; crop: CropBox | null; onChange: (crop: CropBox | null) => void }) {
  const areaRef = useRef<HTMLDivElement>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const [draft, setDraft] = useState<CropBox | null>(null);
  const shown = draft ?? crop;

  const point = (e: React.PointerEvent) => {
    const r = areaRef.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
      y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)),
    };
  };
  const boxFrom = (a: { x: number; y: number }, b: { x: number; y: number }): CropBox => ({
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(a.x - b.x),
    h: Math.abs(a.y - b.y),
  });

  return (
    <div className="space-y-1.5">
      <div className="flex justify-center rounded-[var(--radius-card)] border border-border bg-black/80 p-1">
        <div className="relative inline-block overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="Image source à recadrer" className="block max-h-56 max-w-full select-none" draggable={false} />
          <div
            ref={areaRef}
            role="presentation"
            className="absolute inset-0 cursor-crosshair touch-none"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              startRef.current = point(e);
              setDraft(null);
            }}
            onPointerMove={(e) => {
              if (startRef.current) setDraft(boxFrom(startRef.current, point(e)));
            }}
            onPointerUp={(e) => {
              const start = startRef.current;
              startRef.current = null;
              setDraft(null);
              if (!start) return;
              const box = boxFrom(start, point(e));
              // Simple clic ou cadre minuscule : on garde l’image entière.
              onChange(box.w < 0.04 || box.h < 0.04 ? null : box);
            }}
          >
            {shown ? (
              <div
                className="absolute border-2 border-white rounded-sm pointer-events-none"
                style={{
                  left: `${shown.x * 100}%`,
                  top: `${shown.y * 100}%`,
                  width: `${shown.w * 100}%`,
                  height: `${shown.h * 100}%`,
                  boxShadow: '0 0 0 9999px rgba(0,0,0,0.5)',
                }}
              />
            ) : null}
          </div>
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-muted">
          {crop ? 'Seule la zone encadrée est utilisée.' : 'Tracez un cadre autour de l’objet pour l’isoler du décor.'}
        </span>
        {crop ? (
          <button type="button" className="font-semibold text-primary hover:underline shrink-0" onClick={() => onChange(null)}>
            Image entière
          </button>
        ) : null}
      </div>
    </div>
  );
}

type Props = {
  open: boolean;
  onClose: () => void;
  /** Envoie l’image détourée (PNG) et renvoie son URL publique. */
  uploadImage: (file: File) => Promise<string>;
  /** Envoie la vidéo et renvoie son URL publique. */
  uploadVideo: (file: File) => Promise<string>;
  onCreate: (def: CustomElementDefinition, opts: { saveToLibrary: boolean }) => void;
};

function PreviewScene({ def }: { def: CustomElementDefinition }) {
  const fp = customElementFootprintM(def);
  const span = Math.max(def.widthM, def.heightM + (def.elevationM ?? 0), 1.8);
  return (
    <Canvas
      shadows="percentage"
      camera={{ position: [span * 0.9, span * 0.75, span * 1.5], fov: 40 }}
      dpr={[1, 1.5]}
      gl={{ toneMapping: THREE.NeutralToneMapping }}
    >
      <color attach="background" args={['#eef2f7']} />
      {/* Reflets d'environnement : sans eux, métal, vernis et verre de l'aperçu paraissaient mats. */}
      <LocalRoomEnvironment intensity={0.55} />
      <hemisphereLight args={['#ffffff', '#cbd5e1', 0.7]} />
      <directionalLight position={[3, 6, 4]} intensity={1.6} castShadow shadow-mapSize-width={1024} shadow-mapSize-height={1024} shadow-radius={4} shadow-bias={-0.0002} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[span * 2, 48]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.9} />
      </mesh>
      <gridHelper args={[span * 4, Math.round(span * 4), '#94a3b8', '#cbd5e1']} position={[0, 0.002, 0]} />
      <CustomElementMesh def={def} w={fp.w} d={fp.d} />
      {/* Silhouette de 1,75 m pour juger de l’échelle. */}
      <group position={[-(fp.w / 2 + 0.6), 0, -0.3]}>
        <mesh position={[0, 0.8, 0]} castShadow>
          <capsuleGeometry args={[0.17, 1.05, 4, 12]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.8} />
        </mesh>
        <mesh position={[0, 1.62, 0]} castShadow>
          <sphereGeometry args={[0.12, 16, 16]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.8} />
        </mesh>
      </group>
      <OrbitControls target={[0, Math.min(1.2, (def.heightM + (def.elevationM ?? 0)) / 2), 0]} enablePan={false} makeDefault />
    </Canvas>
  );
}

export default function CustomElementCreator({ open, onClose, uploadImage, uploadVideo, onCreate }: Props) {
  const [source, setSource] = useState<Source | null>(null);
  const [frameCanvas, setFrameCanvas] = useState<HTMLCanvasElement | null>(null);
  const [videoTime, setVideoTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  const [cutBackground, setCutBackground] = useState(true);
  const [tolerance, setTolerance] = useState(30);
  const [crop, setCrop] = useState<CropBox | null>(null);
  const [mainSubjectOnly, setMainSubjectOnly] = useState(true);
  const [processed, setProcessed] = useState<Processed | null>(null);
  const [processing, setProcessing] = useState(false);
  const [mode, setMode] = useState<CustomElementMode>('cutout');
  const [name, setName] = useState('');
  const [heightM, setHeightM] = useState(1.2);
  const [manualWidthM, setManualWidthM] = useState(1);
  const [lockRatio, setLockRatio] = useState(true);
  const [depthM, setDepthM] = useState(CUSTOM_ELEMENT_MODE_META.cutout.defaultDepthM);
  const [elevationM, setElevationM] = useState(0);
  const [saveToLibrary, setSaveToLibrary] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  /** Adresses locales (blob:) créées pendant la session, libérées à la fermeture. */
  const objectUrlsRef = useRef<string[]>([]);
  const trackUrl = (url: string) => {
    objectUrlsRef.current.push(url);
    return url;
  };
  useEffect(() => () => {
    objectUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    objectUrlsRef.current = [];
  }, []);

  const reset = useCallback(() => {
    setSource(null);
    setProcessed(null);
    setFrameCanvas(null);
    setCrop(null);
    setError(null);
    setName('');
    setMode('cutout');
    setElevationM(0);
  }, []);

  const pickFile = (file: File | undefined) => {
    if (!file) return;
    reset();
    const url = trackUrl(URL.createObjectURL(file));
    const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
    setName(baseName ? baseName.charAt(0).toUpperCase() + baseName.slice(1) : '');
    if (file.type.startsWith('video/')) {
      // Une vidéo a rarement un fond uni : on garde l’image entière par défaut.
      setCutBackground(false);
      setSource({ kind: 'video', file, url });
      setMode('video');
      setDepthM(CUSTOM_ELEMENT_MODE_META.video.defaultDepthM);
      return;
    }
    if (!file.type.startsWith('image/')) {
      setError('Choisissez une image (JPG, PNG, WebP) ou une vidéo (MP4, WebM, MOV).');
      return;
    }
    setCutBackground(true);
    setSource({ kind: 'image', file, url });
    const img = new Image();
    img.onload = () => setFrameCanvas(drawToCanvas(img));
    img.onerror = () => setError('Image illisible.');
    img.src = url;
  };

  const captureVideoFrame = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    setCrop(null);
    setFrameCanvas(drawToCanvas(v));
  };

  // Détourage relancé à chaque changement de source ou de réglage.
  useEffect(() => {
    if (!frameCanvas) return;
    let alive = true;
    const t = setTimeout(() => {
      setProcessing(true);
      processFrame(frameCanvas, cutBackground, tolerance, crop, mainSubjectOnly)
        .then((p) => {
          trackUrl(p.previewUrl);
          if (alive) setProcessed(p);
        })
        .catch(() => alive && setError('Le traitement de l’image a échoué.'))
        .finally(() => alive && setProcessing(false));
    }, 120);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [frameCanvas, cutBackground, tolerance, crop, mainSubjectOnly]);

  /** Image source affichée sous le cadre de recadrage. */
  const frameSrc = useMemo(() => (frameCanvas ? frameCanvas.toDataURL('image/jpeg', 0.85) : ''), [frameCanvas]);

  // Largeur liée à la hauteur par le rapport de l’image, tant qu’on ne la saisit pas à la main.
  const widthM = lockRatio && processed ? Math.round(heightM * processed.aspect * 100) / 100 : manualWidthM;

  const setModeWithDefaults = (m: CustomElementMode) => {
    setMode(m);
    setDepthM(m === 'cylinder' ? widthM : CUSTOM_ELEMENT_MODE_META[m].defaultDepthM);
  };

  const previewDef = useMemo<CustomElementDefinition | null>(() => {
    if (!processed) return null;
    return {
      name: name || 'Élément',
      mode,
      imageUrl: processed.previewUrl,
      ...(mode === 'video' && source?.kind === 'video' ? { videoUrl: source.url } : {}),
      ...(mode === 'cutout' && processed.outline ? { outline: processed.outline } : {}),
      aspect: processed.aspect,
      widthM,
      heightM,
      depthM: mode === 'cylinder' ? widthM : depthM,
      ...(elevationM > 0 ? { elevationM } : {}),
      edgeColor: processed.edgeColor,
    };
  }, [processed, name, mode, source, widthM, heightM, depthM, elevationM]);

  const modes = CUSTOM_ELEMENT_MODES.filter((m) => m !== 'video' || source?.kind === 'video');

  const handleCreate = async () => {
    if (!previewDef || !processed) return;
    setSaving(true);
    setError(null);
    try {
      const imageUrl = await uploadImage(new File([processed.blob], `${(name || 'element').slice(0, 40)}.png`, { type: 'image/png' }));
      const videoUrl = mode === 'video' && source?.kind === 'video' ? await uploadVideo(source.file) : undefined;
      onCreate({ ...previewDef, name: name.trim() || 'Élément importé', imageUrl, ...(videoUrl ? { videoUrl } : {}) }, { saveToLibrary });
      onClose();
    } catch {
      setError('L’envoi a échoué. Vérifiez votre connexion et la taille du fichier (image 10 Mo, vidéo 80 Mo).');
    } finally {
      setSaving(false);
    }
  };

  const numberField = (label: string, value: number, onChange: (v: number) => void, min: number, max: number, step = 0.01, disabled = false) => (
    <label className="block text-xs font-semibold text-foreground">
      {label}
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={Number.isFinite(value) ? value : 0}
        disabled={disabled}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v)) onChange(Math.max(min, Math.min(max, v)));
        }}
        className="mt-1 w-full min-h-10 px-2 rounded-[var(--radius-button)] border border-border bg-surface-muted text-sm disabled:opacity-50"
      />
    </label>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title="Créer un élément à partir d’une image ou d’une vidéo"
      description="Photo d’un objet, PNG détouré ou vidéo : l’élément est découpé, mis à l’échelle réelle et ajouté au plan."
      footer={(
        <div className="flex flex-wrap items-center justify-between gap-3 w-full">
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input type="checkbox" checked={saveToLibrary} onChange={(e) => setSaveToLibrary(e.target.checked)} />
            Enregistrer dans « Mes éléments »
          </label>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose}>Annuler</Button>
            <Button onClick={handleCreate} disabled={!previewDef || processing} loading={saving}>
              Ajouter au plan
            </Button>
          </div>
        </div>
      )}
    >
      <div className="space-y-4">
        {error ? <Alert variant="error">{error}</Alert> : null}
        <input
          ref={fileRef}
          type="file"
          accept="image/*,video/*"
          className="hidden"
          onChange={(e) => {
            pickFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        {!source ? (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              pickFile(e.dataTransfer.files?.[0]);
            }}
            className="w-full rounded-[var(--radius-card)] border-2 border-dashed border-border bg-surface-muted/60 hover:border-primary/50 p-8 flex flex-col items-center gap-2 text-center"
          >
            <span className="flex gap-3 text-primary">
              <ImagePlus className="w-7 h-7" aria-hidden />
              <Film className="w-7 h-7" aria-hidden />
            </span>
            <span className="text-sm font-semibold text-foreground">Déposez une image ou une vidéo, ou cliquez pour choisir</span>
            <span className="text-xs text-muted">
              Astuce : photographiez l’objet sur un fond uni (mur, drap) pour un détourage net. Un PNG déjà détouré est utilisé tel quel.
            </span>
          </button>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-3">
              {source.kind === 'video' ? (
                <div className="space-y-2">
                  <video
                    ref={videoRef}
                    src={source.url}
                    muted
                    playsInline
                    className="w-full max-h-56 rounded-[var(--radius-card)] bg-black object-contain"
                    onLoadedMetadata={(e) => {
                      const v = e.currentTarget;
                      setVideoDuration(v.duration || 0);
                      v.currentTime = Math.min(0.5, (v.duration || 1) / 2);
                    }}
                    onSeeked={() => {
                      if (!frameCanvas) captureVideoFrame();
                    }}
                  />
                  <label className="block text-xs font-semibold text-foreground">
                    Image de la vidéo ({videoTime.toFixed(1)} s)
                    <input
                      type="range"
                      min={0}
                      max={Math.max(0.1, videoDuration)}
                      step={0.05}
                      value={videoTime}
                      onChange={(e) => {
                        const t = Number(e.target.value);
                        setVideoTime(t);
                        if (videoRef.current) videoRef.current.currentTime = t;
                      }}
                      className="w-full"
                    />
                  </label>
                  <Button size="sm" variant="secondary" onClick={captureVideoFrame} leftIcon={<Scissors className="w-3.5 h-3.5" />}>
                    Utiliser cette image
                  </Button>
                </div>
              ) : null}
              <div
                className="relative rounded-[var(--radius-card)] border border-border h-56 flex items-center justify-center overflow-hidden"
                style={{
                  backgroundImage: 'linear-gradient(45deg,#e5e7eb 25%,transparent 25%),linear-gradient(-45deg,#e5e7eb 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#e5e7eb 75%),linear-gradient(-45deg,transparent 75%,#e5e7eb 75%)',
                  backgroundSize: '16px 16px',
                  backgroundPosition: '0 0,0 8px,8px -8px,-8px 0',
                }}
              >
                {processed ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={processed.previewUrl} alt="Élément détouré" className="max-w-full max-h-full object-contain" />
                ) : (
                  <span className="text-xs text-muted">{processing ? 'Détourage…' : 'Choisissez une image de la vidéo'}</span>
                )}
                {processed?.outline && mode === 'cutout' ? (
                  <span className="absolute top-2 left-2 text-xs font-semibold bg-white/90 text-emerald-800 px-2 py-0.5 rounded-full">
                    Silhouette détectée
                  </span>
                ) : null}
              </div>
              {frameSrc ? <CropSelector src={frameSrc} crop={crop} onChange={setCrop} /> : null}
              <label className="flex items-center gap-2 text-sm text-foreground">
                <input type="checkbox" checked={cutBackground} onChange={(e) => setCutBackground(e.target.checked)} />
                Retirer le fond automatiquement
              </label>
              {cutBackground ? (
                <label className="flex items-center gap-2 text-sm text-foreground">
                  <input type="checkbox" checked={mainSubjectOnly} onChange={(e) => setMainSubjectOnly(e.target.checked)} />
                  Garder seulement l’objet principal
                </label>
              ) : null}
              {cutBackground && processed && processed.keptRatio > 0.97 ? (
                <p className="text-xs text-amber-700 dark:text-amber-300">
                  Le fond n’a presque pas été retiré : tracez un cadre plus serré autour de l’objet, augmentez la
                  tolérance, ou choisissez « Bloc » ou « Panneau » pour garder l’image entière.
                </p>
              ) : null}
              {cutBackground && processed && processed.keptRatio < 0.08 ? (
                <p className="text-xs text-amber-700 dark:text-amber-300">
                  Presque tout a été retiré : baissez la tolérance ou recadrez sur l’objet.
                </p>
              ) : null}
              {cutBackground ? (
                <label className="block text-xs font-semibold text-foreground">
                  Tolérance du détourage ({tolerance})
                  <input type="range" min={0} max={100} value={tolerance} onChange={(e) => setTolerance(Number(e.target.value))} className="w-full" />
                  <span className="block text-xs font-normal text-muted">Augmentez si des restes de fond subsistent, baissez si l’objet est rogné.</span>
                </label>
              ) : null}
              <button type="button" className="text-xs font-semibold text-primary hover:underline" onClick={() => fileRef.current?.click()}>
                Changer de fichier
              </button>
            </div>

            <div className="space-y-3">
              <div className="h-60 rounded-[var(--radius-card)] border border-border overflow-hidden bg-surface-muted">
                {previewDef ? <PreviewScene def={previewDef} /> : null}
              </div>
              <label className="block text-xs font-semibold text-foreground">
                Nom
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={60}
                  placeholder="Ex. Photocall floral, Sculpture, Totem"
                  className="mt-1 w-full min-h-10 px-2 rounded-[var(--radius-button)] border border-border bg-surface-muted text-sm"
                />
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {modes.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setModeWithDefaults(m)}
                    aria-pressed={mode === m}
                    title={CUSTOM_ELEMENT_MODE_META[m].hint}
                    className={cn(
                      'min-h-11 px-2 py-1.5 rounded-[var(--radius-button)] border text-xs font-semibold text-left',
                      mode === m ? 'border-primary/50 bg-primary/10 text-primary' : 'border-border bg-surface text-foreground hover:bg-surface-muted',
                    )}
                  >
                    {CUSTOM_ELEMENT_MODE_META[m].label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted">{CUSTOM_ELEMENT_MODE_META[mode].hint}</p>
              <div className="grid grid-cols-2 gap-2">
                {numberField('Hauteur (m)', heightM, setHeightM, 0.05, 20)}
                {numberField('Largeur (m)', widthM, (v) => { setLockRatio(false); setManualWidthM(v); }, 0.05, 40)}
                {mode !== 'cylinder'
                  ? numberField(mode === 'box' ? 'Profondeur (m)' : 'Épaisseur (m)', depthM, setDepthM, 0.005, 20)
                  : null}
                {numberField('Hauteur de pose (m)', elevationM, setElevationM, 0, 15)}
              </div>
              {!lockRatio ? (
                <button type="button" className="text-xs font-semibold text-primary hover:underline" onClick={() => setLockRatio(true)}>
                  Revenir aux proportions de l’image
                </button>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
