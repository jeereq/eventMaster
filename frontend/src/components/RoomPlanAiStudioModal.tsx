'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Clock, Coins, Loader2, Sparkles, Wand2 } from '@/components/icons';
import { usePlatformSite } from '@/context/PlatformSiteContext';
import {
  AI_ROOM_PLAN_TOKEN_COST,
  AI_ROOM_PLAN_VIDEO_TOKEN_COST,
  canAffordAiAction,
  getAiSimulationAllowance,
  createEmptyAiAllowance,
  aiTokenBalanceLabel,
  type AiAllowance,
} from '@/lib/aiTokens';
import type { RoomEditorCapabilities } from '@/lib/roomEditorAccess';
import {
  ROOM_PLAN_BRIEF_MIN,
  applyRoomPlanVisionDraft,
  composeRoomPlanWithAi,
  roomPlanPhotoError,
  roomPlanVideoError,
  type RoomPlanVisionDraft,
} from '@/lib/roomPlanAi';
import type { RoomLayoutBlueprint } from '@/lib/roomLayoutUtils';
import type { LayoutSelectionItem } from '@/lib/roomSelectionUtils';
import type { RoomPlanPromptModel } from '@/config/roomPlanPromptModels';
import { AiRoomPlanFullscreenLoader } from '@/components/AiComposeFullscreenLoader';
import AiRoomPlanComposeHistoryList from '@/components/AiRoomPlanComposeHistoryList';
import {
  fetchAiRoomPlanComposeHistoryStudio,
  type AiRoomPlanComposeHistoryItem,
} from '@/lib/aiRoomPlanComposeHistory';
import RoomPlanPromptSelector from '@/components/RoomPlanPromptSelector';
import RoomPlanAiComposeForm, {
  ROOM_SCENARIOS,
  type RoomPlanComposeIntent,
  type RoomPlanVideoSizeFields,
} from '@/components/RoomPlanAiComposeForm';
import {
  ROOM_CEILING_MAX_M,
  ROOM_CEILING_MIN_M,
  ROOM_SIZE_MAX_M,
  ROOM_SIZE_MIN_M,
  parseMeters,
} from '@/lib/roomVideoImport';
import { buildingRooms, canJoinSpace } from '@/lib/roomBuildingImport';
import { StudioAiTabs, type StudioAiTabId } from '@/components/StudioAiTabs';
import AiTokenPurchaseModal from '@/components/AiTokenPurchaseModal';
import { Alert, Button, Modal } from '@/components/ui';
import { uploadDataUrlImage, uploadImageFile, uploadVideoFile } from '@/lib/cloudinaryUpload';
import type { VideoMural } from '@/lib/roomVideoMurals';
import { extractRoomVideoFrames, mapWithLimit, type RoomVideoFrame } from '@/lib/roomPlanVideoFrames';
import { playAiGenerationCompleteSound, unlockAudioNotifications } from '@/lib/audioNotifications';
import { isStudioJobAccepted, onStudioJob } from '@/lib/studioJobs';
import { useStudioJobs, useStudioLoaderOverlay } from '@/context/StudioJobsContext';

/** Au-delà, la vidéo n’est pas envoyée quand ses images sont prêtes (seul le son manquerait). */
const ROOM_VIDEO_NARRATION_MAX_BYTES = 30 * 1024 * 1024;

async function readImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Impossible de lire l’image.'));
    reader.readAsDataURL(file);
  });
}

export default function RoomPlanAiStudioModal({
  open,
  onClose,
  current,
  caps,
  onApplied,
}: {
  open: boolean;
  onClose: () => void;
  current: RoomLayoutBlueprint;
  caps: RoomEditorCapabilities;
  onApplied: (result: {
    blueprint: RoomLayoutBlueprint;
    warnings: string[];
    draft: RoomPlanVisionDraft;
    selection: LayoutSelectionItem[];
    /** Fresques filmées à peindre sur leurs murs. */
    murals: VideoMural[];
    /** Image lue, à reprendre si la personne corrige la lecture. */
    imageUrl?: string;
    /** Une salle de plus dans le bâtiment : rien n’est posé tant que sa place n’est pas choisie. */
    join?: boolean;
  }) => void;
}) {
  const { site } = usePlatformSite();
  const { trackJob } = useStudioJobs();
  const { runningJob: roomStudioJob, isHidden: roomLoaderHidden, hideOverlay: hideRoomLoader, showOverlay: showRoomLoader } = useStudioLoaderOverlay('room');
  const isRoomBlocked = site?.studioVisibility?.room === false;
  const [intent, setIntent] = useState<RoomPlanComposeIntent>('brief');
  const [prompt, setPrompt] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState('');
  const [videoDurationS, setVideoDurationS] = useState(0);
  const [videoFrames, setVideoFrames] = useState<RoomVideoFrame[]>([]);
  const [framesState, setFramesState] = useState<'idle' | 'extracting' | 'ready' | 'unavailable'>('idle');
  const [framesProgress, setFramesProgress] = useState(0);
  const [videoScope, setVideoScope] = useState<'full' | 'architecture'>('full');
  const [videoSize, setVideoSize] = useState<RoomPlanVideoSizeFields>({ width: '', length: '', ceiling: '' });
  const [uploadStage, setUploadStage] = useState<string | null>(null);
  const extractionRef = useRef(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [tokenModalOpen, setTokenModalOpen] = useState(false);
  const [history, setHistory] = useState<AiRoomPlanComposeHistoryItem[]>([]);
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);
  const [studioTab, setStudioTab] = useState<StudioAiTabId>('create');
  const [aiAllowance, setAiAllowance] = useState<AiAllowance>(createEmptyAiAllowance);

  const tokenCost = intent === 'video' ? AI_ROOM_PLAN_VIDEO_TOKEN_COST : AI_ROOM_PLAN_TOKEN_COST;

  /** `null` : dès deux salles assemblées, la vidéo suivante est une salle de plus. */
  const [videoJoin, setVideoJoin] = useState<boolean | null>(null);
  const joining = canJoinSpace(current) && (videoJoin ?? buildingRooms(current).length >= 2);
  const joiningRef = useRef(joining);
  useEffect(() => { joiningRef.current = joining; }, [joining]);
  const joins = (draft: RoomPlanVisionDraft) => joiningRef.current && draft.source === 'video' && !draft.seating?.length;
  const currentRef = useRef(current);
  const capsRef = useRef(caps);
  currentRef.current = current;
  capsRef.current = caps;

  useEffect(() => {
    if (!open) return;
    setStudioTab('create');
    setAiAllowance(getAiSimulationAllowance());
    void fetchAiRoomPlanComposeHistoryStudio().then(setHistory);
  }, [open]);

  useEffect(() => {
    return onStudioJob((job) => {
      if (job.kind !== 'room' || job.status !== 'done') return;
      const draft = job.result?.draft as RoomPlanVisionDraft | undefined;
      if (!draft) return;
      const applied = applyRoomPlanVisionDraft(currentRef.current, draft, capsRef.current, {});
      onApplied({
        blueprint: applied.blueprint,
        warnings: applied.warnings,
        draft,
        selection: applied.selection,
        murals: applied.murals,
        join: joins(draft),
      });
      if (typeof job.historyId === 'string') setActiveHistoryId(job.historyId);
      void fetchAiRoomPlanComposeHistoryStudio().then(setHistory);
    });
  }, [onApplied]);

  const setPhoto = (next: File | null) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(next ? URL.createObjectURL(next) : '');
    setFile(next);
  };

  const pickFile = (next: File | undefined) => {
    if (!next) return;
    const problem = roomPlanPhotoError(next);
    if (problem) {
      setError(problem);
      return;
    }
    setError('');
    setPhoto(next);
    setIntent('photo');
  };

  const setVideo = (next: File | null) => {
    if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    setVideoPreviewUrl(next ? URL.createObjectURL(next) : '');
    setVideoFile(next);
    setVideoDurationS(0);
    setVideoFrames([]);
    setFramesProgress(0);
    const run = extractionRef.current + 1;
    extractionRef.current = run;
    if (!next) {
      setFramesState('idle');
      return;
    }
    // Les images que l’IA lira sont tirées ici, sur l’appareil : l’envoi est léger et
    // la personne voit tout de suite ce que l’IA va regarder.
    setFramesState('extracting');
    void extractRoomVideoFrames(next, {
      onProgress: (done, total) => {
        if (extractionRef.current === run) setFramesProgress(done / total);
      },
    }).then(({ frames, durationS }) => {
      if (extractionRef.current !== run) return;
      setVideoDurationS(durationS);
      setVideoFrames(frames);
      setFramesState(frames.length >= 2 ? 'ready' : 'unavailable');
    });
  };

  const pickVideo = (next: File | undefined) => {
    if (!next) return;
    const problem = roomPlanVideoError(next);
    if (problem) {
      setError(problem);
      return;
    }
    setError('');
    setVideo(next);
    setIntent('video');
  };

  const generate = async () => {
    if (busy) return;
    if (intent === 'brief' && prompt.trim().length < ROOM_PLAN_BRIEF_MIN) {
      setError('Décrivez la salle en quelques mots.');
      return;
    }
    if (intent === 'photo' && !file) {
      setError('Ajoutez une photo JPEG, PNG ou WebP.');
      return;
    }
    if (intent === 'video' && !videoFile) {
      setError('Ajoutez une vidéo MP4, MOV ou WebM de la salle.');
      return;
    }
    if (intent === 'video' && framesState === 'extracting') {
      setError('Les images de la vidéo sont encore en préparation. Patientez quelques secondes.');
      return;
    }
    const knownWidth = parseMeters(videoSize.width, ROOM_SIZE_MIN_M, ROOM_SIZE_MAX_M);
    const knownLength = parseMeters(videoSize.length, ROOM_SIZE_MIN_M, ROOM_SIZE_MAX_M);
    if (intent === 'video' && (knownWidth == null) !== (knownLength == null)) {
      setError('Donnez la largeur et la longueur en mètres, ou laissez les deux vides pour que l’IA mesure la salle.');
      return;
    }
    if (!canAffordAiAction(getAiSimulationAllowance(), tokenCost)) {
      setTokenModalOpen(true);
      setError(`Cette création utilise ${tokenCost} jetons.`);
      return;
    }

    setError('');
    unlockAudioNotifications();
    showRoomLoader();
    setBusy(true);
    try {
      let imageUrl: string | undefined;
      let videoUrl: string | undefined;
      let videoFrameUrls: string[] = [];
      let durationS = videoDurationS;
      if (intent === 'video' && videoFile) {
        const hasFrames = videoFrames.length >= 2;
        // Avec les images prêtes, la vidéo ne sert plus qu’au son (dimensions dites à voix
        // haute) : on l’envoie en même temps, sans bloquer si elle échoue ou si elle est lourde.
        const sendVideo = !hasFrames || videoFile.size <= ROOM_VIDEO_NARRATION_MAX_BYTES;
        setUploadStage(hasFrames ? `Envoi de ${videoFrames.length} images de la salle…` : 'Envoi de la vidéo…');
        const controller = new AbortController();
        const videoTimer = window.setTimeout(() => controller.abort(), hasFrames ? 90_000 : 300_000);
        const [framesResult, videoResult] = await Promise.allSettled([
          hasFrames
            ? mapWithLimit(videoFrames, 4, (frame) => uploadDataUrlImage(frame.dataUrl).then((r) => r?.url).catch(() => undefined))
            : Promise.resolve([] as Array<string | undefined>),
          sendVideo ? uploadVideoFile(videoFile, controller.signal) : Promise.resolve(null),
        ]).finally(() => window.clearTimeout(videoTimer));
        if (framesResult.status === 'fulfilled') {
          videoFrameUrls = framesResult.value.filter((url): url is string => Boolean(url));
        }
        if (videoResult.status === 'fulfilled' && videoResult.value?.url) {
          videoUrl = videoResult.value.url;
          if (typeof videoResult.value.duration === 'number' && videoResult.value.duration > 0) {
            durationS = videoResult.value.duration;
          }
        }
        if (!videoUrl && videoFrameUrls.length < 2) {
          const reason = videoResult.status === 'rejected'
            ? (videoResult.reason as Error)?.name === 'AbortError'
              ? 'l’envoi a pris trop de temps'
              : (videoResult.reason as Error)?.message || 'erreur réseau'
            : 'le serveur n’a pas renvoyé de lien';
          throw new Error(`La vidéo n’a pas pu être envoyée (${reason}). Vérifiez votre connexion, ou filmez une vidéo plus courte (30 à 60 s).`);
        }
        setUploadStage('Lecture de la salle par l’IA…');
      } else if (file) {
        try {
          const uploaded = await uploadImageFile(file);
          imageUrl = uploaded?.url;
        } catch {
          imageUrl = await readImageFile(file);
        }
      }
      const knownCeiling = parseMeters(videoSize.ceiling, ROOM_CEILING_MIN_M, ROOM_CEILING_MAX_M);
      const knownSize = intent === 'video' && knownWidth != null && knownLength != null
        ? { widthM: knownWidth, lengthM: knownLength, ceilingM: knownCeiling }
        : undefined;
      // Plafond seul : un fait de plus pour l’IA, qui mesure le reste.
      const ceilingNote = intent === 'video' && !knownSize && knownCeiling != null
        ? `Hauteur sous plafond : ${knownCeiling} m.`
        : '';
      const result = await composeRoomPlanWithAi({
        brief: [prompt.trim(), ceilingNote].filter(Boolean).join('\n'),
        imageUrl,
        videoUrl,
        videoFrameUrls: videoFrameUrls.length ? videoFrameUrls : undefined,
        videoDurationS: videoUrl || videoFrameUrls.length ? durationS : undefined,
        videoScope: intent === 'video' ? videoScope : undefined,
        knownSize,
        roomType: current.roomType,
        widthM: current.canvas.widthM,
        heightM: current.canvas.heightM,
      });
      if (isStudioJobAccepted(result)) {
        trackJob(result.jobId, 'room', prompt.trim() || (intent === 'video' ? 'Salle depuis une vidéo' : ''));
        onClose();
        return;
      }
      const applied = applyRoomPlanVisionDraft(current, result.draft, caps, { imageUrl });
      onApplied({
        blueprint: applied.blueprint,
        warnings: applied.warnings,
        draft: result.draft,
        selection: applied.selection,
        murals: applied.murals,
        imageUrl,
        join: joins(result.draft),
      });
      setActiveHistoryId(typeof result.historyId === 'string' ? result.historyId : null);
      void fetchAiRoomPlanComposeHistoryStudio().then(setHistory);
      playAiGenerationCompleteSound();
      onClose();
    } catch (err: unknown) {
      const e = err as { status?: number; message?: string };
      if (e?.status === 402) {
        setTokenModalOpen(true);
      }
      setError(e?.message || 'Impossible de composer le plan.');
    } finally {
      setBusy(false);
      setUploadStage(null);
    }
  };

  const openHistoryItem = (item: AiRoomPlanComposeHistoryItem) => {
    if (busy) return;
    const applied = applyRoomPlanVisionDraft(current, item.draft, caps, {
      imageUrl: item.imageUrl || undefined,
    });
    setActiveHistoryId(item.id);
    if (item.prompt) setPrompt(item.prompt);
    onApplied({
      blueprint: applied.blueprint,
      warnings: applied.warnings,
      draft: item.draft,
      selection: applied.selection,
      murals: applied.murals,
      imageUrl: item.imageUrl || undefined,
      join: joins(item.draft),
    });
    onClose();
  };

  const applyPreset = (model: RoomPlanPromptModel) => {
    setPrompt(model.prompt);
    setIntent('brief');
    setStudioTab('create');
  };

  return (
    <>
      <Modal
        open={open}
        onClose={busy ? () => undefined : onClose}
        title="Studio IA — plan de salle"
        description="Décrivez la salle, importez une photo ou filmez-la. L’IA pose les éléments sur le plan 2D / 3D."
        size="lg"
      >
        {isRoomBlocked ? (
          <div className="rounded-2xl border border-amber-500/30 bg-surface p-6 sm:p-8 space-y-4 text-center">
            <div className="w-12 h-12 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 mx-auto flex items-center justify-center border border-amber-500/20">
              <Clock className="w-6 h-6" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30">
                <Sparkles className="w-3.5 h-3.5" />
                Fonctionnalité à venir
              </span>
              <h3 className="text-base font-bold text-foreground">
                Studio Plans 2D / 3D par IA
              </h3>
              <p className="text-xs text-muted leading-relaxed">
                Le concepteur automatique de plan par photo ou brief IA est actuellement masqué par l’administration de la plateforme. Vous pouvez continuer d&apos;aménager votre salle manuellement à l&apos;aide des outils de l&apos;éditeur 2D et 3D.
              </p>
            </div>
            <div className="pt-2">
              <Button variant="secondary" size="sm" onClick={onClose}>
                Fermer et éditer manuellement
              </Button>
            </div>
          </div>
        ) : (
        <div className="space-y-4">
          {/* Solde de jetons & statut */}
          <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-surface-muted/60 border border-border text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-foreground">
              <Coins className="w-4 h-4 text-primary" />
              {aiAllowance.unlimited
                ? 'Jetons illimités'
                : `${aiTokenBalanceLabel(aiAllowance)} jeton${aiAllowance.totalRemaining === 1 ? '' : 's'} disponible${aiAllowance.totalRemaining === 1 ? '' : 's'}`}
            </span>
            {!canAffordAiAction(aiAllowance, tokenCost) ? (
              <button
                type="button"
                onClick={() => setTokenModalOpen(true)}
                className="text-primary font-bold hover:underline"
              >
                <span className="sm:hidden">Recharger</span>
                <span className="hidden sm:inline">Recharger ({tokenCost} jetons / plan)</span>
              </button>
            ) : (
              <span className="text-muted font-semibold">Coût : {tokenCost} jetons</span>
            )}
          </div>

          <StudioAiTabs
            value={studioTab}
            onChange={setStudioTab}
            historyCount={history.length}
            disabled={busy}
          />

          {studioTab === 'create' ? (
          <>
          <RoomPlanAiComposeForm
            idPrefix="room-ai-studio"
            intent={intent}
            onIntentChange={(next) => {
              setIntent(next);
              setError('');
            }}
            prompt={prompt}
            onPromptChange={setPrompt}
            file={file}
            previewUrl={previewUrl}
            onPickFile={pickFile}
            onRemovePhoto={() => setPhoto(null)}
            busy={busy}
            error={error}
            onDismissError={() => setError('')}
            onRetry={() => void generate()}
            onRecharge={() => setTokenModalOpen(true)}
            onShowExamples={() => setStudioTab('prompts')}
            video={{
              file: videoFile,
              previewUrl: videoPreviewUrl,
              durationS: videoDurationS,
              onPick: pickVideo,
              onRemove: () => setVideo(null),
              frames: videoFrames,
              framesState,
              framesProgress,
              scope: videoScope,
              onScopeChange: setVideoScope,
              size: videoSize,
              onSizeChange: setVideoSize,
              join: joining,
              onJoinChange: canJoinSpace(current) ? setVideoJoin : undefined,
            }}
            note={`${intent === 'video' ? '' : `Salle actuelle : ${current.canvas.widthM} × ${current.canvas.heightM} m. `}${intent === 'video' && joining ? 'Votre plan est gardé : après la lecture, vous choisissez où poser la nouvelle salle.' : 'Le plan en cours est remplacé ; vous pourrez revenir en arrière avec Annuler (Ctrl+Z).'}`}
          />
          </>
          ) : null}

          {studioTab === 'history' ? (
            <AiRoomPlanComposeHistoryList
              items={history}
              activeId={activeHistoryId}
              onOpen={openHistoryItem}
              listClassName="max-h-[min(28rem,52vh)]"
              showEmpty
              emptyAction={(
                <button
                  type="button"
                  onClick={() => setStudioTab('create')}
                  className="min-h-11 px-3 text-xs font-semibold text-primary hover:underline"
                >
                  Nouveau plan
                </button>
              )}
            />
          ) : null}

          {studioTab === 'prompts' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {ROOM_SCENARIOS.map((sc) => (
                  <button
                    key={sc.label}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setPrompt(sc.prompt);
                      setIntent('brief');
                      setStudioTab('create');
                    }}
                    className="min-h-11 px-2.5 text-xs font-semibold rounded-lg border border-border bg-surface hover:border-primary/50 hover:bg-primary/5 text-foreground transition"
                  >
                    {sc.label}
                  </button>
                ))}
              </div>
              <RoomPlanPromptSelector onSelect={applyPreset} selectedPrompt={prompt} disabled={busy} />
            </div>
          ) : null}

          <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-border">
            <Button type="button" variant="secondary" disabled={busy} onClick={onClose} className="min-h-11">
              Annuler
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={() => void generate()}
              className="min-h-11"
              leftIcon={busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
            >
              {busy ? 'Composition en cours…' : `Générer le plan (${tokenCost} jetons)`}
            </Button>
          </div>
        </div>
        )}
      </Modal>
      <AiRoomPlanFullscreenLoader
        active={!roomLoaderHidden && (busy || Boolean(roomStudioJob))}
        hasPhoto={intent === 'video' ? Boolean(videoFile) : Boolean(file)}
        stageHint={uploadStage || (roomStudioJob ? 'La génération continue même si vous quittez cet écran.' : null)}
        onContinueInBackground={hideRoomLoader}
      />
      <AiTokenPurchaseModal open={tokenModalOpen} onClose={() => setTokenModalOpen(false)} />
    </>
  );
}
