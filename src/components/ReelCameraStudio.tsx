import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Ban,
  Camera,
  Check,
  Image as ImageIcon,
  Maximize2,
  Mic,
  MicOff,
  Microscope,
  Minimize2,
  RefreshCw,
  RotateCcw,
  ScanLine,
  SlidersHorizontal,
  Sparkles,
  Square,
  Stethoscope,
  SwitchCamera,
  UploadCloud,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { ImageSegmenter } from '@mediapipe/tasks-vision';
import type { ReelFilterPreset, VideoQualityPreset } from '../types';
import {
  MAX_REEL_RECORD_SECONDS,
  REEL_FILTER_PRESETS,
  VIDEO_QUALITY_PRESETS,
  compressPhotoWithFilter,
  formatMediaBytes,
  getReelFilterClass,
  getReelFilterDefinition,
  pickSupportedVideoRecorderMime,
  supportsInAppCameraStudio,
  supportsInAppVideoRecording,
} from '../utils/reelMedia';
import {
  HOSPITAL_EQUIPMENT_PRESETS,
  HOSPITAL_SCENE_PRESETS,
  compositeStudioFrame,
  createStudioCompositorBuffers,
  getHospitalEquipmentDefinition,
  getHospitalSceneDefinition,
  getImagePersonSegmenter,
  getVideoPersonSegmenter,
  loadSceneBackdropImage,
  renderPhotoWithStudioEffects,
  type HospitalEquipmentPreset,
  type HospitalScenePreset,
  type StudioCompositorBuffers,
} from '../utils/reelStudioEffects';
import { triggerHaptic } from '../utils/native';

// ---------------------------------------------------------------------------
// Compact Tone Filter Strip (used when editing an existing video reel)
// ---------------------------------------------------------------------------
export interface ReelFilterStripProps {
  value: ReelFilterPreset;
  onChange: (preset: ReelFilterPreset) => void;
  previewUrl?: string;
  isImage?: boolean;
  disabled?: boolean;
}

export const ReelFilterStrip: React.FC<ReelFilterStripProps> = ({
  value,
  onChange,
  previewUrl,
  isImage = false,
  disabled = false,
}) => {
  const activeDef = getReelFilterDefinition(value);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-slate-700 dark:text-slate-200">
          Filter
        </span>
        <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
          {activeDef.label} · {activeDef.description}
        </span>
      </div>

      <div
        role="radiogroup"
        aria-label="Media filter presets"
        className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5"
      >
        {REEL_FILTER_PRESETS.map((preset) => {
          const selected = preset.id === value;
          return (
            <button
              key={preset.id}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled}
              onClick={() => {
                void triggerHaptic('light');
                onChange(preset.id);
              }}
              className={`group flex flex-col items-center gap-1 shrink-0 rounded-xl p-1 min-w-[66px] min-h-[44px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:opacity-50 ${
                selected
                  ? 'bg-teal-600/12 dark:bg-teal-400/15'
                  : 'hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              <div
                className={`w-12 h-12 rounded-lg overflow-hidden border-2 transition-all ${
                  selected
                    ? 'border-teal-600 dark:border-teal-400 shadow-xs'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                {previewUrl && isImage ? (
                  <img
                    src={previewUrl}
                    alt={preset.label}
                    referrerPolicy="no-referrer"
                    className={`w-full h-full object-cover ${preset.tailwindFilterClass}`}
                  />
                ) : (
                  <div
                    className={`w-full h-full bg-gradient-to-br ${preset.swatchClass} ${preset.tailwindFilterClass} flex items-center justify-center`}
                  >
                    <span className="text-[10px] font-bold text-slate-800/80">
                      Aa
                    </span>
                  </div>
                )}
              </div>
              <span
                className={`text-[11px] leading-tight whitespace-nowrap ${
                  selected
                    ? 'font-bold text-teal-700 dark:text-teal-300'
                    : 'font-medium text-slate-600 dark:text-slate-300'
                }`}
              >
                {preset.shortLabel}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Full-Screen Transparent Camera & Media Studio
// ---------------------------------------------------------------------------
type FilterCategory = 'tone' | 'scenes' | 'equipment';

type StudioReviewMedia =
  | {
      mediaType: 'photo';
      sourceKind: 'rec' | 'photo';
      rawBlob: Blob;
      previewUrl: string;
      fileName: string;
      originalBytes: number;
    }
  | {
      mediaType: 'video';
      sourceKind: 'rec' | 'video';
      file: File;
      previewUrl: string;
      durationSec?: number;
      qualityPreset?: VideoQualityPreset;
      effectsBaked: boolean;
    };

export interface StudioPhotoCompletePayload {
  file: File;
  rawBlob: Blob;
  sourceKind: 'rec' | 'photo';
  originalBytes: number;
  compressedBytes: number;
  filterPreset: ReelFilterPreset;
  scenePreset: HospitalScenePreset;
  equipmentPreset: HospitalEquipmentPreset;
}

export interface StudioVideoCompletePayload {
  file: File;
  sourceKind: 'rec' | 'video';
  durationSec?: number;
  qualityPreset?: VideoQualityPreset;
  filterPreset: ReelFilterPreset;
  effectsBaked: boolean;
}

export interface ReelCameraStudioProps {
  open: boolean;
  initialSource?: 'rec' | 'photo' | 'video';
  initialFilterPreset?: ReelFilterPreset;
  initialScenePreset?: HospitalScenePreset;
  initialEquipmentPreset?: HospitalEquipmentPreset;
  onCompletePhoto: (payload: StudioPhotoCompletePayload) => void;
  onCompleteVideo: (payload: StudioVideoCompletePayload) => void;
  onValidateVideoFile?: (file: File, kind: 'rec' | 'video') => string | null;
  onClose: () => void;
}

function formatTimerClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function renderEquipmentIcon(id: HospitalEquipmentPreset) {
  switch (id) {
    case 'ecg_monitor':
      return <Activity className="w-5 h-5 text-emerald-300" />;
    case 'stethoscope_frame':
      return <Stethoscope className="w-5 h-5 text-teal-200" />;
    case 'xray_view':
      return <ScanLine className="w-5 h-5 text-sky-300" />;
    case 'lab_scope':
      return <Microscope className="w-5 h-5 text-cyan-200" />;
    case 'study_rounds':
      return <Sparkles className="w-5 h-5 text-teal-200" />;
    default:
      return <Ban className="w-4 h-4 text-white/75" />;
  }
}

export const ReelCameraStudio: React.FC<ReelCameraStudioProps> = ({
  open,
  initialSource = 'rec',
  initialFilterPreset = 'original',
  initialScenePreset = 'none',
  initialEquipmentPreset = 'none',
  onCompletePhoto,
  onCompleteVideo,
  onValidateVideoFile,
  onClose,
}) => {
  const canVideoRecord = supportsInAppVideoRecording();
  const canUseCamera = supportsInAppCameraStudio();

  const [sourceTab, setSourceTab] = useState<'rec' | 'photo' | 'video'>(
    initialSource,
  );
  const [captureMode, setCaptureMode] = useState<'photo' | 'video'>(
    canVideoRecord ? 'video' : 'photo',
  );
  const [qualityPreset, setQualityPreset] =
    useState<VideoQualityPreset>('data_saver');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [micEnabled, setMicEnabled] = useState<boolean>(true);

  // Three organized filter categories
  const [filterCategory, setFilterCategory] = useState<FilterCategory>('tone');
  const [tonePreset, setTonePreset] =
    useState<ReelFilterPreset>(initialFilterPreset);
  const [scenePreset, setScenePreset] =
    useState<HospitalScenePreset>(initialScenePreset);
  const [equipmentPreset, setEquipmentPreset] =
    useState<HospitalEquipmentPreset>(initialEquipmentPreset);
  const [filtersVisible, setFiltersVisible] = useState<boolean>(true);

  // Live camera & AI segmentation state
  const [cameraReady, setCameraReady] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraNotice, setCameraNotice] = useState<string | null>(null);
  const [aiStatusText, setAiStatusText] = useState<string | null>(null);
  const [capturingPhoto, setCapturingPhoto] = useState<boolean>(false);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [recordedBytes, setRecordedBytes] = useState<number>(0);
  const [retryToken, setRetryToken] = useState<number>(0);

  // Full-screen review / preview stage state
  const [reviewMedia, setReviewMedia] = useState<StudioReviewMedia | null>(null);
  const [previewFillMode, setPreviewFillMode] = useState<'contain' | 'cover'>(
    'contain',
  );
  const [previewMuted, setPreviewMuted] = useState<boolean>(false);
  const [finalizing, setFinalizing] = useState<boolean>(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const photoPreviewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const photoFileInputRef = useRef<HTMLInputElement | null>(null);
  const videoFileInputRef = useRef<HTMLInputElement | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordStartMsRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);
  const cancelledRef = useRef<boolean>(false);

  const buffersRef = useRef<StudioCompositorBuffers | null>(null);
  const videoSegmenterRef = useRef<ImageSegmenter | null>(null);
  const backdropImageRef = useRef<HTMLImageElement | null>(null);
  const reviewUrlRef = useRef<string | null>(null);

  const toneRef = useRef<ReelFilterPreset>(tonePreset);
  toneRef.current = tonePreset;
  const sceneRef = useRef<HospitalScenePreset>(scenePreset);
  sceneRef.current = scenePreset;
  const equipmentRef = useRef<HospitalEquipmentPreset>(equipmentPreset);
  equipmentRef.current = equipmentPreset;
  const facingRef = useRef<'user' | 'environment'>(facingMode);
  facingRef.current = facingMode;
  const qualityRef = useRef<VideoQualityPreset>(qualityPreset);
  qualityRef.current = qualityPreset;

  const needsLiveCanvas =
    scenePreset !== 'none' || equipmentPreset !== 'none';

  // Reset studio state cleanly whenever opened
  useEffect(() => {
    if (!open) return;
    setSourceTab(initialSource);
    setTonePreset(initialFilterPreset);
    setScenePreset(initialScenePreset);
    setEquipmentPreset(initialEquipmentPreset);
    setCameraError(null);
    setCameraNotice(null);
    setAiStatusText(null);
    setFiltersVisible(true);
    setFinalizing(false);
    setReviewMedia(null);
    setPreviewFillMode('contain');
  }, [
    open,
    initialSource,
    initialFilterPreset,
    initialScenePreset,
    initialEquipmentPreset,
  ]);

  // Revoke any managed preview blob URL on replace/unmount
  const replaceReviewMedia = useCallback((next: StudioReviewMedia | null) => {
    if (reviewUrlRef.current?.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(reviewUrlRef.current);
      } catch {
        // ignore
      }
    }
    reviewUrlRef.current = next?.previewUrl || null;
    setReviewMedia(next);
  }, []);

  useEffect(() => {
    return () => {
      if (reviewUrlRef.current?.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(reviewUrlRef.current);
        } catch {
          // ignore
        }
        reviewUrlRef.current = null;
      }
    };
  }, []);

  // Lock body scroll while full-screen studio is open
  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stopStream = useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, []);

  const abortActiveRecorder = useCallback(() => {
    cancelledRef.current = true;
    stopTimer();
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        // ignore
      }
    }
    recorderRef.current = null;
    chunksRef.current = [];
    setIsRecording(false);
    setElapsedSec(0);
    setRecordedBytes(0);
  }, [stopTimer]);

  // Load AI segmenter & hospital room backdrop lazily ONLY when user selects a Scene
  useEffect(() => {
    if (!open || scenePreset === 'none') {
      backdropImageRef.current = null;
      setAiStatusText(null);
      return;
    }

    let active = true;
    const def = getHospitalSceneDefinition(scenePreset);
    setAiStatusText(`Preparing ${def.shortLabel}…`);

    const loadAssets = async () => {
      try {
        const [seg, bgImg] = await Promise.all([
          reviewMedia?.mediaType === 'photo'
            ? getImagePersonSegmenter()
            : getVideoPersonSegmenter(),
          loadSceneBackdropImage(scenePreset),
        ]);
        if (!active) return;
        if (reviewMedia?.mediaType !== 'photo') {
          videoSegmenterRef.current = seg;
        }
        backdropImageRef.current = bgImg;
        setCameraNotice(null);
        setAiStatusText(null);
      } catch {
        if (!active) return;
        setAiStatusText(null);
        setCameraNotice(
          'Hospital backdrop AI could not load on this connection. Tone & Equipment filters still work offline.',
        );
      }
    };

    void loadAssets();

    return () => {
      active = false;
    };
  }, [open, scenePreset, reviewMedia?.mediaType]);

  // Start / stop live camera stream whenever open & in live camera stage (not reviewing)
  useEffect(() => {
    if (!open || reviewMedia !== null) {
      abortActiveRecorder();
      stopStream();
      return;
    }

    if (!canUseCamera) {
      setCameraError(
        'In-app camera is not available in this browser. Pick a photo or video from the top bar.',
      );
      return;
    }

    let active = true;
    setCameraError(null);
    setCameraReady(false);

    const startCamera = async () => {
      stopStream();
      const qualityCfg = VIDEO_QUALITY_PRESETS[qualityPreset];
      const videoConstraints: MediaTrackConstraints =
        captureMode === 'photo'
          ? {
              facingMode: { ideal: facingMode },
              width: { ideal: 1080 },
              height: { ideal: 1440 },
            }
          : {
              facingMode: { ideal: facingMode },
              width: { ideal: qualityCfg.width },
              height: { ideal: qualityCfg.height },
              frameRate: { ideal: qualityCfg.frameRate, max: 30 },
            };

      const wantAudio = captureMode === 'video' && micEnabled;
      let stream: MediaStream | null = null;

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: wantAudio
            ? {
                echoCancellation: true,
                noiseSuppression: true,
                channelCount: 1,
              }
            : false,
        });
      } catch (firstErr) {
        if (wantAudio) {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              video: videoConstraints,
              audio: false,
            });
            if (active) {
              setCameraNotice('Microphone unavailable — recording silent video.');
            }
          } catch {
            // fall through
          }
        }
        if (!stream) {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              video: true,
              audio: false,
            });
          } catch {
            if (!active) return;
            const errName =
              firstErr instanceof DOMException ? firstErr.name : '';
            if (
              errName === 'NotAllowedError' ||
              errName === 'PermissionDeniedError'
            ) {
              setCameraError(
                'Camera permission was denied. Allow camera access or choose Photo / Video above.',
              );
            } else if (
              errName === 'NotFoundError' ||
              errName === 'DevicesNotFoundError'
            ) {
              setCameraError(
                'No camera detected on this device. Choose Photo or Video above to upload.',
              );
            } else {
              setCameraError(
                'Could not start the camera right now. Try again or pick Photo / Video above.',
              );
            }
            return;
          }
        }
      }

      if (!active) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = stream;
      const videoEl = videoRef.current;
      if (videoEl) {
        videoEl.srcObject = stream;
        try {
          await videoEl.play();
        } catch {
          // resolves once metadata is ready
        }
      }
      if (active) {
        setCameraReady(true);
      }
    };

    void startCamera();

    return () => {
      active = false;
      abortActiveRecorder();
      stopStream();
    };
  }, [
    open,
    reviewMedia,
    canUseCamera,
    captureMode,
    facingMode,
    micEnabled,
    qualityPreset,
    retryToken,
    abortActiveRecorder,
    stopStream,
  ]);

  // Real-time 24fps canvas compositing loop (runs ONLY when AI Scene or Equipment is active)
  useEffect(() => {
    if (!open || reviewMedia !== null || !cameraReady || !needsLiveCanvas) {
      return;
    }

    if (!buffersRef.current) {
      buffersRef.current = createStudioCompositorBuffers();
    }
    const buffers = buffersRef.current;
    if (!buffers) return;

    let rafId = 0;
    let lastDrawMs = 0;
    const targetIntervalMs = 1000 / 24;

    const renderFrame = (nowMs: number) => {
      rafId = window.requestAnimationFrame(renderFrame);
      if (nowMs - lastDrawMs < targetIntervalMs) return;
      lastDrawMs = nowMs;

      const videoEl = videoRef.current;
      const canvasEl = liveCanvasRef.current;
      if (
        !videoEl ||
        !canvasEl ||
        videoEl.readyState < 2 ||
        videoEl.videoWidth <= 0 ||
        videoEl.videoHeight <= 0
      ) {
        return;
      }

      const vw = videoEl.videoWidth;
      const vh = videoEl.videoHeight;

      // Keep compositing resolution crisp yet lightweight (max 720px on short edge for smooth mobile fps)
      const qCfg = VIDEO_QUALITY_PRESETS[qualityRef.current];
      const maxLongEdge = isRecording
        ? Math.max(qCfg.width, qCfg.height)
        : 960;
      const scale = Math.min(1, maxLongEdge / Math.max(vw, vh, 1));
      const targetW = Math.max(2, Math.round((vw * scale) / 2) * 2);
      const targetH = Math.max(2, Math.round((vh * scale) / 2) * 2);

      if (canvasEl.width !== targetW || canvasEl.height !== targetH) {
        canvasEl.width = targetW;
        canvasEl.height = targetH;
      }

      compositeStudioFrame({
        outputCanvas: canvasEl,
        source: videoEl,
        srcW: vw,
        srcH: vh,
        mirror: facingRef.current === 'user',
        tone: toneRef.current,
        scene: sceneRef.current,
        equipment: equipmentRef.current,
        segmenter: videoSegmenterRef.current,
        backdropImage: backdropImageRef.current,
        buffers,
        isVideoSource: true,
        timeMs: nowMs,
      });
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [open, reviewMedia, cameraReady, needsLiveCanvas, isRecording]);

  // Live full-screen preview compositing for Photos whenever Tone / Scene / Equipment changes
  useEffect(() => {
    if (
      !open ||
      !reviewMedia ||
      reviewMedia.mediaType !== 'photo' ||
      (scenePreset === 'none' && equipmentPreset === 'none')
    ) {
      return;
    }

    let cancelled = false;
    const renderPreview = async () => {
      const canvasEl = photoPreviewCanvasRef.current;
      if (!canvasEl) return;

      if (!buffersRef.current) {
        buffersRef.current = createStudioCompositorBuffers();
      }
      const buffers = buffersRef.current;
      if (!buffers) return;

      const img = new Image();
      img.src = reviewMedia.previewUrl;
      await new Promise<void>((resolve) => {
        if (img.complete && img.naturalWidth > 0) resolve();
        else {
          img.onload = () => resolve();
          img.onerror = () => resolve();
        }
      });
      if (cancelled || !img.naturalWidth) return;

      const srcW = img.naturalWidth;
      const srcH = img.naturalHeight;
      const scale = Math.min(1, 1080 / Math.max(srcW, srcH, 1));
      canvasEl.width = Math.max(1, Math.round(srcW * scale));
      canvasEl.height = Math.max(1, Math.round(srcH * scale));

      // Paint photo immediately so the user sees their face right away while AI loads
      compositeStudioFrame({
        outputCanvas: canvasEl,
        source: img,
        srcW,
        srcH,
        mirror: false,
        tone: tonePreset,
        scene: 'none',
        equipment: equipmentPreset,
        segmenter: null,
        backdropImage: null,
        buffers,
        isVideoSource: false,
        timeMs: 320,
      });

      if (scenePreset === 'none') return;

      const [seg, bg] = await Promise.all([
        getImagePersonSegmenter().catch(() => null),
        loadSceneBackdropImage(scenePreset).catch(() => null),
      ]);
      if (cancelled) return;

      compositeStudioFrame({
        outputCanvas: canvasEl,
        source: img,
        srcW,
        srcH,
        mirror: false,
        tone: tonePreset,
        scene: scenePreset,
        equipment: equipmentPreset,
        segmenter: seg,
        backdropImage: bg,
        buffers,
        isVideoSource: false,
        timeMs: 320,
      });
    };

    void renderPreview();
    return () => {
      cancelled = true;
    };
  }, [open, reviewMedia, tonePreset, scenePreset, equipmentPreset]);

  // Capture photo from live camera into full-screen review stage
  const handleTakePhoto = async () => {
    const videoEl = videoRef.current;
    if (!videoEl || !cameraReady || capturingPhoto) return;
    setCapturingPhoto(true);
    void triggerHaptic('medium');

    try {
      const vw = videoEl.videoWidth || 720;
      const vh = videoEl.videoHeight || 1280;
      const scale = Math.min(1, 1080 / Math.max(vw, vh, 1));
      const targetW = Math.max(1, Math.round(vw * scale));
      const targetH = Math.max(1, Math.round(vh * scale));

      // Capture clean unfiltered raw frame so user can still switch Tone/Scene/Equipment in full-screen review!
      const rawCanvas = document.createElement('canvas');
      rawCanvas.width = targetW;
      rawCanvas.height = targetH;
      const rawCtx = rawCanvas.getContext('2d');
      if (!rawCtx) throw new Error('Unable to capture frame from camera.');
      if (facingMode === 'user') {
        rawCtx.translate(targetW, 0);
        rawCtx.scale(-1, 1);
      }
      rawCtx.drawImage(videoEl, 0, 0, targetW, targetH);

      const rawBlob = await new Promise<Blob | null>((resolve) =>
        rawCanvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92),
      );
      if (!rawBlob) throw new Error('Could not capture photo.');

      const previewUrl = URL.createObjectURL(rawBlob);
      stopStream();
      replaceReviewMedia({
        mediaType: 'photo',
        sourceKind: 'rec',
        rawBlob,
        previewUrl,
        fileName: `diadikasia-capture-${Date.now()}.jpg`,
        originalBytes: rawBlob.size,
      });
      setPreviewFillMode('cover');
    } catch (err) {
      setCameraError(
        err instanceof Error ? err.message : 'Unable to capture photo.',
      );
    } finally {
      setCapturingPhoto(false);
    }
  };

  const handleStopRecording = useCallback(() => {
    stopTimer();
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      void triggerHaptic('light');
      try {
        rec.stop();
      } catch {
        // ignore
      }
    }
  }, [stopTimer]);

  const handleStartRecording = () => {
    const camStream = streamRef.current;
    if (!camStream || !cameraReady || isRecording || !canVideoRecord) return;

    const mimeType = pickSupportedVideoRecorderMime();
    const qCfg = VIDEO_QUALITY_PRESETS[qualityRef.current];
    const shouldBakeCanvas =
      sceneRef.current !== 'none' || equipmentRef.current !== 'none';

    let recordStream: MediaStream = camStream;
    let canvasCaptureTracks: MediaStreamTrack[] = [];

    if (shouldBakeCanvas && liveCanvasRef.current) {
      try {
        const canvasStream = liveCanvasRef.current.captureStream(
          Math.min(24, qCfg.frameRate),
        );
        canvasCaptureTracks = canvasStream.getVideoTracks();
        const combined = new MediaStream([
          ...canvasCaptureTracks,
          ...camStream.getAudioTracks(),
        ]);
        recordStream = combined;
      } catch {
        recordStream = camStream;
      }
    }

    chunksRef.current = [];
    cancelledRef.current = false;

    let recorder: MediaRecorder;
    try {
      const options: MediaRecorderOptions = {
        videoBitsPerSecond: qCfg.videoBitsPerSecond,
        audioBitsPerSecond: qCfg.audioBitsPerSecond,
      };
      if (mimeType) options.mimeType = mimeType;
      recorder = new MediaRecorder(recordStream, options);
    } catch {
      try {
        recorder = mimeType
          ? new MediaRecorder(recordStream, { mimeType })
          : new MediaRecorder(recordStream);
      } catch {
        setCameraError(
          'Video recording is not supported in this browser. Try Photo mode or upload a clip.',
        );
        return;
      }
    }

    recorderRef.current = recorder;
    recordStartMsRef.current = Date.now();
    setElapsedSec(0);
    setRecordedBytes(0);
    setIsRecording(true);
    void triggerHaptic('medium');

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunksRef.current.push(ev.data);
        setRecordedBytes((prev) => prev + ev.data.size);
      }
    };

    recorder.onstop = () => {
      stopTimer();
      recorderRef.current = null;
      setIsRecording(false);
      canvasCaptureTracks.forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });

      if (cancelledRef.current) {
        chunksRef.current = [];
        return;
      }

      const chunks = chunksRef.current;
      chunksRef.current = [];
      const durationSec = Math.max(
        1,
        Math.min(
          MAX_REEL_RECORD_SECONDS,
          Math.round((Date.now() - recordStartMsRef.current) / 1000),
        ),
      );

      if (chunks.length === 0) {
        setCameraError('Recording was empty. Record for at least 1 second.');
        return;
      }

      const rawMime = (recorder.mimeType || mimeType || 'video/webm')
        .split(';')[0]
        .trim()
        .toLowerCase();
      const safeMime =
        rawMime === 'video/mp4' || rawMime === 'video/quicktime'
          ? rawMime
          : 'video/webm';
      const ext =
        safeMime === 'video/mp4'
          ? 'mp4'
          : safeMime === 'video/quicktime'
          ? 'mov'
          : 'webm';

      const blob = new Blob(chunks, { type: safeMime });
      const file = new File([blob], `diadikasia-clip-${Date.now()}.${ext}`, {
        type: safeMime,
        lastModified: Date.now(),
      });

      if (onValidateVideoFile) {
        const err = onValidateVideoFile(file, 'rec');
        if (err) {
          setCameraError(err);
          return;
        }
      }

      const previewUrl = URL.createObjectURL(file);
      stopStream();
      replaceReviewMedia({
        mediaType: 'video',
        sourceKind: 'rec',
        file,
        previewUrl,
        durationSec,
        qualityPreset: qualityRef.current,
        effectsBaked: shouldBakeCanvas,
      });
      setPreviewFillMode('contain');
      if (shouldBakeCanvas) {
        setFilterCategory('tone');
      }
    };

    recorder.onerror = () => {
      stopTimer();
      setIsRecording(false);
      setCameraError('Recording interrupted. Please try again.');
    };

    try {
      recorder.start(500);
    } catch {
      recorder.start();
    }

    timerRef.current = window.setInterval(() => {
      const secs = Math.floor((Date.now() - recordStartMsRef.current) / 1000);
      setElapsedSec(Math.min(MAX_REEL_RECORD_SECONDS, secs));
      if (secs >= MAX_REEL_RECORD_SECONDS) {
        handleStopRecording();
      }
    }, 250);
  };

  // Gallery photo or video selection right from top bar -> opens full-screen review!
  const handlePickGalleryPhoto = (file: File) => {
    setCameraError(null);
    setCameraNotice(null);
    const previewUrl = URL.createObjectURL(file);
    abortActiveRecorder();
    stopStream();
    setSourceTab('photo');
    replaceReviewMedia({
      mediaType: 'photo',
      sourceKind: 'photo',
      rawBlob: file,
      previewUrl,
      fileName: file.name,
      originalBytes: file.size,
    });
    setPreviewFillMode('contain');
  };

  const handlePickGalleryVideo = (file: File) => {
    setCameraError(null);
    setCameraNotice(null);
    if (onValidateVideoFile) {
      const err = onValidateVideoFile(file, 'video');
      if (err) {
        setCameraError(err);
        return;
      }
    }
    const previewUrl = URL.createObjectURL(file);
    abortActiveRecorder();
    stopStream();
    setSourceTab('video');
    setScenePreset('none');
    setEquipmentPreset('none');
    setFilterCategory('tone');
    replaceReviewMedia({
      mediaType: 'video',
      sourceKind: 'video',
      file,
      previewUrl,
      effectsBaked: false,
    });
    setPreviewFillMode('contain');
  };

  // Finalize & hand off to Post Details sheet
  const handleConfirmNext = async () => {
    if (!reviewMedia || finalizing) return;
    setFinalizing(true);
    void triggerHaptic('medium');

    try {
      if (reviewMedia.mediaType === 'photo') {
        const hasStudioCanvasEffects =
          scenePreset !== 'none' || equipmentPreset !== 'none';

        const compressed = hasStudioCanvasEffects
          ? await renderPhotoWithStudioEffects(reviewMedia.rawBlob, {
              tone: tonePreset,
              scene: scenePreset,
              equipment: equipmentPreset,
              fileName: reviewMedia.fileName,
            })
          : await compressPhotoWithFilter(reviewMedia.rawBlob, {
              filterPreset: tonePreset,
              fileName: reviewMedia.fileName,
            });

        onCompletePhoto({
          file: compressed.file,
          rawBlob: reviewMedia.rawBlob,
          sourceKind: reviewMedia.sourceKind,
          originalBytes: reviewMedia.originalBytes,
          compressedBytes: compressed.compressedBytes,
          filterPreset: tonePreset,
          scenePreset,
          equipmentPreset,
        });
      } else {
        onCompleteVideo({
          file: reviewMedia.file,
          sourceKind: reviewMedia.sourceKind,
          durationSec: reviewMedia.durationSec,
          qualityPreset: reviewMedia.qualityPreset,
          filterPreset: reviewMedia.effectsBaked ? 'original' : tonePreset,
          effectsBaked: reviewMedia.effectsBaked,
        });
      }
    } catch (err) {
      setCameraNotice(
        err instanceof Error
          ? err.message
          : 'Could not prepare media. Please try again.',
      );
    } finally {
      setFinalizing(false);
    }
  };

  const handleCloseStudio = () => {
    abortActiveRecorder();
    stopStream();
    replaceReviewMedia(null);
    onClose();
  };

  const handleRetakeOrChange = () => {
    if (reviewMedia?.sourceKind === 'photo') {
      photoFileInputRef.current?.click();
      return;
    }
    if (reviewMedia?.sourceKind === 'video') {
      videoFileInputRef.current?.click();
      return;
    }
    replaceReviewMedia(null);
    setSourceTab('rec');
  };

  if (!open) return null;

  const qualityCfg = VIDEO_QUALITY_PRESETS[qualityPreset];
  const progressPct = Math.min(
    100,
    (elapsedSec / MAX_REEL_RECORD_SECONDS) * 100,
  );
  const toneClass = getReelFilterClass(tonePreset);
  const hasAnyFilter =
    tonePreset !== 'original' ||
    scenePreset !== 'none' ||
    equipmentPreset !== 'none';
  const isPhotoReview = reviewMedia?.mediaType === 'photo';
  const isVideoReview = reviewMedia?.mediaType === 'video';
  const canEditScenesAndEquipment = !isVideoReview;

  const activeCategoryLabel =
    filterCategory === 'tone'
      ? getReelFilterDefinition(tonePreset).label
      : filterCategory === 'scenes'
      ? getHospitalSceneDefinition(scenePreset).label
      : getHospitalEquipmentDefinition(equipmentPreset).label;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Diadikasia Full-Screen Camera Studio"
      className="fixed inset-0 z-40 h-[100dvh] w-full bg-black text-white flex flex-col overflow-hidden select-none"
    >
      {/* Hidden gallery inputs accessible directly from top source bar */}
      <input
        ref={photoFileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handlePickGalleryPhoto(f);
          e.target.value = '';
        }}
      />
      <input
        ref={videoFileInputRef}
        type="file"
        accept="video/mp4,video/quicktime,video/webm"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handlePickGalleryVideo(f);
          e.target.value = '';
        }}
      />

      {/* ================================================================= */}
      {/* FULL-SCREEN EDGE-TO-EDGE STAGE (Live Camera OR Full-Screen Review) */}
      {/* ================================================================= */}
      <div className="absolute inset-0 w-full h-full bg-black">
        {reviewMedia ? (
          isPhotoReview ? (
            scenePreset !== 'none' || equipmentPreset !== 'none' ? (
              <canvas
                ref={photoPreviewCanvasRef}
                className={`w-full h-full ${
                  previewFillMode === 'cover' ? 'object-cover' : 'object-contain'
                }`}
              />
            ) : (
              <img
                src={reviewMedia.previewUrl}
                alt="Full-screen photo preview"
                referrerPolicy="no-referrer"
                className={`w-full h-full ${
                  previewFillMode === 'cover' ? 'object-cover' : 'object-contain'
                } ${toneClass}`}
              />
            )
          ) : (
            <video
              src={reviewMedia.previewUrl}
              autoPlay
              loop
              playsInline
              muted={previewMuted}
              onClick={() => setPreviewMuted((m) => !m)}
              className={`w-full h-full ${
                previewFillMode === 'cover' ? 'object-cover' : 'object-contain'
              } ${reviewMedia.effectsBaked ? '' : toneClass}`}
            />
          )
        ) : cameraError ? (
          <div className="w-full h-full flex flex-col items-center justify-center px-6 text-center bg-slate-950">
            <div className="max-w-xs space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center mx-auto">
                <Camera className="w-7 h-7 text-teal-300" />
              </div>
              <p className="text-sm text-white/90 leading-relaxed">
                {cameraError}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                {canUseCamera && (
                  <button
                    type="button"
                    onClick={() => setRetryToken((t) => t + 1)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-semibold text-white min-h-[44px]"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Retry camera</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => photoFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 text-xs font-bold min-h-[44px]"
                >
                  <UploadCloud className="w-4 h-4" />
                  <span>Choose photo</span>
                </button>
                <button
                  type="button"
                  onClick={() => videoFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-semibold text-white min-h-[44px]"
                >
                  <Video className="w-4 h-4" />
                  <span>Choose video</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Live camera video feed (kept visible behind canvas so mobile browsers never pause frame decoding) */}
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`absolute inset-0 z-0 w-full h-full object-cover ${
                needsLiveCanvas ? 'pointer-events-none' : ''
              } ${toneClass} ${facingMode === 'user' ? '-scale-x-100' : ''}`}
            />

            {/* Live AI Scene + Hospital Equipment Canvas */}
            {needsLiveCanvas && (
              <canvas
                ref={liveCanvasRef}
                className="absolute inset-0 z-10 w-full h-full object-cover bg-black"
              />
            )}

            {!cameraReady && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/80 text-sm font-medium text-white/85">
                Starting full-screen camera…
              </div>
            )}
          </>
        )}
      </div>

      {/* ================================================================= */}
      {/* FLOATING TRANSPARENT TOP BAR                                      */}
      {/* ================================================================= */}
      <div className="relative z-20 pt-[max(0.75rem,env(safe-area-inset-top))] px-3 pb-7 bg-gradient-to-b from-black/75 via-black/35 to-transparent pointer-events-none">
        {/* Recording progress line along very top */}
        {isRecording && (
          <div className="absolute top-0 left-0 right-0 h-1 bg-white/20">
            <div
              className="h-full bg-rose-500 transition-[width] duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        )}

        {/* Top Row: Close | Expanded Source Tabs (Camera / Photo / Video) | Camera/Preview Actions */}
        <div className="flex items-center justify-between gap-2 pointer-events-auto">
          <button
            type="button"
            disabled={isRecording || finalizing}
            onClick={handleCloseStudio}
            aria-label="Close camera studio"
            className="w-11 h-11 rounded-full bg-black/35 hover:bg-black/55 backdrop-blur-md border border-white/15 flex items-center justify-center text-white disabled:opacity-40 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Expanded Transparent Source Switcher */}
          <div
            role="tablist"
            aria-label="Media source"
            className="flex items-center bg-black/35 backdrop-blur-md border border-white/15 rounded-full p-1 gap-0.5 max-w-[260px] flex-1 justify-center"
          >
            <button
              type="button"
              role="tab"
              aria-selected={sourceTab === 'rec' && !reviewMedia}
              disabled={isRecording || finalizing}
              onClick={() => {
                void triggerHaptic('light');
                setSourceTab('rec');
                replaceReviewMedia(null);
              }}
              className={`flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold min-h-[36px] whitespace-nowrap transition-colors ${
                sourceTab === 'rec'
                  ? 'bg-white/25 text-white'
                  : 'text-white/75 hover:text-white'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Camera</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sourceTab === 'photo'}
              disabled={isRecording || finalizing}
              onClick={() => {
                void triggerHaptic('light');
                photoFileInputRef.current?.click();
              }}
              className={`flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold min-h-[36px] whitespace-nowrap transition-colors ${
                sourceTab === 'photo'
                  ? 'bg-white/25 text-white'
                  : 'text-white/75 hover:text-white'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Photo</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sourceTab === 'video'}
              disabled={isRecording || finalizing}
              onClick={() => {
                void triggerHaptic('light');
                videoFileInputRef.current?.click();
              }}
              className={`flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold min-h-[36px] whitespace-nowrap transition-colors ${
                sourceTab === 'video'
                  ? 'bg-white/25 text-white'
                  : 'text-white/75 hover:text-white'
              }`}
            >
              <Video className="w-3.5 h-3.5" />
              <span>Video</span>
            </button>
          </div>

          {/* Right Quick Actions */}
          <div className="flex items-center gap-1.5 shrink-0">
            {reviewMedia ? (
              <>
                {isVideoReview && (
                  <button
                    type="button"
                    onClick={() => setPreviewMuted((m) => !m)}
                    aria-label={previewMuted ? 'Unmute video' : 'Mute video'}
                    className="w-11 h-11 rounded-full bg-black/35 hover:bg-black/55 backdrop-blur-md border border-white/15 flex items-center justify-center text-white transition-colors"
                  >
                    {previewMuted ? (
                      <VolumeX className="w-4 h-4" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setPreviewFillMode((m) =>
                      m === 'contain' ? 'cover' : 'contain',
                    )
                  }
                  aria-label={
                    previewFillMode === 'contain'
                      ? 'Fill entire screen'
                      : 'Fit entire frame'
                  }
                  title={
                    previewFillMode === 'contain'
                      ? 'Fill screen'
                      : 'Show full uncropped frame'
                  }
                  className="w-11 h-11 rounded-full bg-black/35 hover:bg-black/55 backdrop-blur-md border border-white/15 flex items-center justify-center text-white transition-colors"
                >
                  {previewFillMode === 'contain' ? (
                    <Maximize2 className="w-4 h-4" />
                  ) : (
                    <Minimize2 className="w-4 h-4" />
                  )}
                </button>
              </>
            ) : (
              <>
                {captureMode === 'video' && (
                  <button
                    type="button"
                    disabled={isRecording}
                    onClick={() => setMicEnabled((prev) => !prev)}
                    aria-label={
                      micEnabled ? 'Mute microphone' : 'Unmute microphone'
                    }
                    className="w-11 h-11 rounded-full bg-black/35 hover:bg-black/55 backdrop-blur-md border border-white/15 disabled:opacity-40 flex items-center justify-center text-white transition-colors"
                  >
                    {micEnabled ? (
                      <Mic className="w-4 h-4" />
                    ) : (
                      <MicOff className="w-4 h-4 text-rose-300" />
                    )}
                  </button>
                )}
                <button
                  type="button"
                  disabled={isRecording}
                  onClick={() => {
                    void triggerHaptic('light');
                    setFacingMode((prev) =>
                      prev === 'user' ? 'environment' : 'user',
                    );
                  }}
                  aria-label="Flip camera"
                  className="w-11 h-11 rounded-full bg-black/35 hover:bg-black/55 backdrop-blur-md border border-white/15 disabled:opacity-40 flex items-center justify-center text-white transition-colors"
                >
                  <SwitchCamera className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Row 2: Lightweight Quality Toggle / Recording Telemetry / Preview Size */}
        <div className="mt-2.5 flex items-center justify-between gap-2 text-xs pointer-events-auto">
          {!reviewMedia && captureMode === 'video' ? (
            <div className="inline-flex items-center bg-black/35 backdrop-blur-md border border-white/15 rounded-full p-0.5 gap-0.5">
              {(['data_saver', 'standard'] as VideoQualityPreset[]).map((q) => {
                const cfg = VIDEO_QUALITY_PRESETS[q];
                const active = qualityPreset === q;
                return (
                  <button
                    key={q}
                    type="button"
                    disabled={isRecording}
                    onClick={() => setQualityPreset(q)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold min-h-[30px] whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-teal-500 text-slate-950'
                        : 'text-white/80 hover:text-white'
                    }`}
                  >
                    {cfg.label} · {cfg.resolutionLabel}
                  </button>
                );
              })}
            </div>
          ) : !reviewMedia ? (
            <span className="text-[11px] font-medium text-white/90 px-2.5 py-1 rounded-full bg-black/30 backdrop-blur-md border border-white/10">
              Auto-lightweight · ~150 KB · EXIF stripped
            </span>
          ) : (
            <span className="text-[11px] font-medium text-white/90 px-2.5 py-1 rounded-full bg-black/35 backdrop-blur-md border border-white/15 tabular-nums">
              {isPhotoReview
                ? `Full preview · Compresses to ~150 KB`
                : [
                    reviewMedia.qualityPreset
                      ? `${VIDEO_QUALITY_PRESETS[reviewMedia.qualityPreset].resolutionLabel} ${VIDEO_QUALITY_PRESETS[reviewMedia.qualityPreset].label}`
                      : null,
                    formatMediaBytes(reviewMedia.file.size),
                    reviewMedia.durationSec
                      ? `${reviewMedia.durationSec}s`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
            </span>
          )}

          {isRecording ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-600/80 backdrop-blur-md text-[11px] font-bold tabular-nums">
              <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
              <span>
                {formatTimerClock(elapsedSec)} /{' '}
                {formatTimerClock(MAX_REEL_RECORD_SECONDS)}
              </span>
              {recordedBytes > 0 && (
                <span className="text-white/85 font-medium">
                  · {formatMediaBytes(recordedBytes)}
                </span>
              )}
            </span>
          ) : aiStatusText ? (
            <span className="text-[11px] font-medium text-teal-200 px-2.5 py-1 rounded-full bg-black/40 backdrop-blur-md border border-teal-400/30">
              {aiStatusText}
            </span>
          ) : !reviewMedia && captureMode === 'video' ? (
            <span className="text-[11px] text-white/80 tabular-nums hidden sm:inline">
              {qualityCfg.sizeHint}
            </span>
          ) : null}
        </div>

        {cameraNotice && (
          <div className="mt-2 pointer-events-auto">
            <p className="inline-block text-[11px] text-amber-200 bg-black/45 backdrop-blur-md border border-amber-400/25 rounded-lg px-2.5 py-1">
              {cameraNotice}
            </p>
          </div>
        )}
      </div>

      {/* Spacer pushes bottom controls to the bottom while keeping center 100% open */}
      <div className="flex-1 pointer-events-none" />

      {/* ================================================================= */}
      {/* FLOATING TRANSPARENT BOTTOM FILTER DRAWER & SHUTTER / NEXT BAR    */}
      {/* ================================================================= */}
      <div className="relative z-20 pb-[max(1rem,env(safe-area-inset-bottom))] pt-8 px-3 bg-gradient-to-t from-black/80 via-black/35 to-transparent space-y-3">
        {/* Transparent Filter Drawer (collapsible so user can see 100% unobstructed view) */}
        {filtersVisible && (
          <div className="space-y-2">
            {/* Category Tabs: Tone | Scenes | Equipment + Active label & Reset */}
            <div className="flex items-center justify-between gap-2">
              <div
                role="tablist"
                aria-label="Filter categories"
                className="inline-flex items-center bg-black/25 backdrop-blur-md border border-white/15 rounded-full p-0.5 gap-0.5"
              >
                {(
                  [
                    ['tone', 'Tone', tonePreset !== 'original'],
                    ['scenes', 'Scenes', scenePreset !== 'none'],
                    ['equipment', 'Equipment', equipmentPreset !== 'none'],
                  ] as const
                ).map(([cat, label, isActiveInCat]) => {
                  const isDisabledCat =
                    cat !== 'tone' && !canEditScenesAndEquipment;
                  const selected = filterCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      disabled={isDisabledCat || isRecording || finalizing}
                      onClick={() => {
                        void triggerHaptic('light');
                        setFilterCategory(cat);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold min-h-[34px] transition-colors disabled:opacity-35 ${
                        selected
                          ? 'bg-white/25 text-white'
                          : 'text-white/75 hover:text-white'
                      }`}
                    >
                      <span>{label}</span>
                      {isActiveInCat && (
                        <span className="w-1.5 h-1.5 rounded-full bg-teal-400" />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[11px] font-medium text-white/85 truncate hidden xs:inline">
                  {activeCategoryLabel}
                </span>
                {hasAnyFilter && !isRecording && (
                  <button
                    type="button"
                    onClick={() => {
                      void triggerHaptic('light');
                      setTonePreset('original');
                      setScenePreset('none');
                      setEquipmentPreset('none');
                    }}
                    className="px-2.5 py-1 rounded-full bg-black/30 hover:bg-black/50 backdrop-blur-md border border-white/15 text-[11px] font-semibold text-white/90 min-h-[30px] shrink-0"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            {/* Translucent Swatch Strip — User's live video/photo remains visible behind! */}
            {isVideoReview && reviewMedia.effectsBaked ? (
              <p className="text-[11px] text-white/80 px-2.5 py-1.5 rounded-xl bg-black/30 backdrop-blur-md border border-white/10 inline-block">
                Hospital scene & equipment overlay baked into clip · Tap Retake
                to change scene
              </p>
            ) : (
              <div
                role="radiogroup"
                aria-label={`${filterCategory} filter options`}
                className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5"
              >
                {filterCategory === 'tone' &&
                  REEL_FILTER_PRESETS.map((preset) => {
                    const selected = tonePreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={finalizing}
                        onClick={() => {
                          void triggerHaptic('light');
                          setTonePreset(preset.id);
                        }}
                        className={`flex flex-col items-center gap-1 shrink-0 min-w-[62px] py-1 px-1 rounded-2xl transition-all backdrop-blur-md ${
                          selected
                            ? 'bg-white/20 ring-1 ring-teal-300/80'
                            : 'bg-black/20 hover:bg-white/10'
                        }`}
                      >
                        <div
                          className={`w-11 h-11 rounded-full overflow-hidden border-2 flex items-center justify-center transition-all ${
                            selected
                              ? 'border-teal-300 scale-105'
                              : 'border-white/25'
                          }`}
                        >
                          <div
                            className={`w-full h-full bg-gradient-to-br ${preset.swatchClass} ${preset.tailwindFilterClass} opacity-85 flex items-center justify-center`}
                          >
                            {selected ? (
                              <Check className="w-4 h-4 text-slate-900 drop-shadow-xs" />
                            ) : (
                              <span className="text-[10px] font-bold text-slate-900/80">
                                Aa
                              </span>
                            )}
                          </div>
                        </div>
                        <span
                          className={`text-[10px] leading-tight whitespace-nowrap ${
                            selected
                              ? 'font-bold text-teal-200'
                              : 'font-medium text-white/85'
                          }`}
                        >
                          {preset.shortLabel}
                        </span>
                      </button>
                    );
                  })}

                {filterCategory === 'scenes' &&
                  HOSPITAL_SCENE_PRESETS.map((preset) => {
                    const selected = scenePreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={isRecording || finalizing}
                        onClick={() => {
                          void triggerHaptic('light');
                          setScenePreset(preset.id);
                        }}
                        className={`flex flex-col items-center gap-1 shrink-0 min-w-[66px] py-1 px-1 rounded-2xl transition-all backdrop-blur-md disabled:opacity-45 ${
                          selected
                            ? 'bg-white/20 ring-1 ring-teal-300/80'
                            : 'bg-black/20 hover:bg-white/10'
                        }`}
                      >
                        <div
                          className={`w-12 h-12 rounded-xl overflow-hidden border-2 flex items-center justify-center transition-all ${
                            selected
                              ? 'border-teal-300 scale-105'
                              : 'border-white/25'
                          }`}
                        >
                          {preset.imageUrl ? (
                            <img
                              src={preset.imageUrl}
                              alt={preset.label}
                              className="w-full h-full object-cover"
                            />
                          ) : preset.id === 'soft_blur' ? (
                            <div className="w-full h-full bg-gradient-to-br from-teal-300/60 via-white/30 to-sky-300/60 backdrop-blur-md flex items-center justify-center">
                              <Sparkles className="w-4 h-4 text-white" />
                            </div>
                          ) : (
                            <div className="w-full h-full bg-white/10 flex items-center justify-center">
                              <Ban className="w-4 h-4 text-white/75" />
                            </div>
                          )}
                        </div>
                        <span
                          className={`text-[10px] leading-tight whitespace-nowrap ${
                            selected
                              ? 'font-bold text-teal-200'
                              : 'font-medium text-white/85'
                          }`}
                        >
                          {preset.shortLabel}
                        </span>
                      </button>
                    );
                  })}

                {filterCategory === 'equipment' &&
                  HOSPITAL_EQUIPMENT_PRESETS.map((preset) => {
                    const selected = equipmentPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={isRecording || finalizing}
                        onClick={() => {
                          void triggerHaptic('light');
                          setEquipmentPreset(preset.id);
                        }}
                        className={`flex flex-col items-center gap-1 shrink-0 min-w-[66px] py-1 px-1 rounded-2xl transition-all backdrop-blur-md disabled:opacity-45 ${
                          selected
                            ? 'bg-white/20 ring-1 ring-teal-300/80'
                            : 'bg-black/20 hover:bg-white/10'
                        }`}
                      >
                        <div
                          className={`w-11 h-11 rounded-full overflow-hidden border-2 bg-gradient-to-br ${preset.swatchClass} flex items-center justify-center transition-all ${
                            selected
                              ? 'border-teal-300 scale-105'
                              : 'border-white/25'
                          }`}
                        >
                          {renderEquipmentIcon(preset.id)}
                        </div>
                        <span
                          className={`text-[10px] leading-tight whitespace-nowrap ${
                            selected
                              ? 'font-bold text-teal-200'
                              : 'font-medium text-white/85'
                          }`}
                        >
                          {preset.shortLabel}
                        </span>
                      </button>
                    );
                  })}
              </div>
            )}
          </div>
        )}

        {/* Bottom Primary Controls Row */}
        {reviewMedia ? (
          <div className="flex items-center justify-between gap-2.5 pt-1">
            <button
              type="button"
              disabled={finalizing}
              onClick={handleRetakeOrChange}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-2xl bg-black/40 hover:bg-black/60 backdrop-blur-md border border-white/20 text-xs font-semibold text-white min-h-[48px] disabled:opacity-50"
            >
              <RotateCcw className="w-4 h-4" />
              <span>
                {reviewMedia.sourceKind === 'rec' ? 'Retake' : 'Change'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setFiltersVisible((v) => !v)}
              aria-label={filtersVisible ? 'Hide filters' : 'Show filters'}
              className={`w-12 h-12 rounded-2xl backdrop-blur-md border flex items-center justify-center transition-colors shrink-0 ${
                filtersVisible
                  ? 'bg-white/20 border-white/35 text-white'
                  : 'bg-black/35 border-white/15 text-white/80'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>

            <button
              type="button"
              disabled={finalizing}
              onClick={() => void handleConfirmNext()}
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-teal-500 hover:bg-teal-400 active:scale-[0.99] text-slate-950 font-bold text-sm min-h-[48px] transition-all disabled:opacity-60"
            >
              <span>
                {finalizing
                  ? isPhotoReview
                    ? 'Compressing photo…'
                    : 'Preparing clip…'
                  : 'Next · Add caption'}
              </span>
              {!finalizing && <ArrowRight className="w-4 h-4" />}
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3 pt-1">
            {/* Left: Photo / Video shutter toggle */}
            <div className="w-[106px] flex items-center justify-start">
              {canVideoRecord ? (
                <button
                  type="button"
                  disabled={isRecording}
                  onClick={() => {
                    void triggerHaptic('light');
                    setCaptureMode((m) => (m === 'photo' ? 'video' : 'photo'));
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-black/35 hover:bg-black/55 backdrop-blur-md border border-white/20 text-xs font-semibold text-white min-h-[44px] disabled:opacity-40 whitespace-nowrap"
                >
                  {captureMode === 'photo' ? (
                    <>
                      <Video className="w-3.5 h-3.5 text-rose-300" />
                      <span>Video</span>
                    </>
                  ) : (
                    <>
                      <Camera className="w-3.5 h-3.5 text-teal-300" />
                      <span>Photo</span>
                    </>
                  )}
                </button>
              ) : (
                <span className="text-[11px] text-white/70 font-medium">
                  Photo
                </span>
              )}
            </div>

            {/* Center: Ergonomic 64px Shutter Button */}
            <div className="flex flex-col items-center gap-1">
              {captureMode === 'photo' ? (
                <button
                  type="button"
                  disabled={!cameraReady || capturingPhoto}
                  onClick={() => void handleTakePhoto()}
                  aria-label="Take lightweight photo"
                  className="w-16 h-16 rounded-full border-[3.5px] border-white bg-white/20 hover:bg-white/30 active:scale-95 disabled:opacity-45 flex items-center justify-center transition-transform"
                >
                  <span className="w-12 h-12 rounded-full bg-white block" />
                </button>
              ) : isRecording ? (
                <button
                  type="button"
                  onClick={handleStopRecording}
                  aria-label="Stop recording"
                  className="w-16 h-16 rounded-full border-[3.5px] border-white bg-rose-600/35 hover:bg-rose-600/50 active:scale-95 flex items-center justify-center transition-transform"
                >
                  <Square className="w-6 h-6 text-rose-500 fill-rose-500 rounded-xs" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!cameraReady}
                  onClick={handleStartRecording}
                  aria-label="Start recording clip"
                  className="w-16 h-16 rounded-full border-[3.5px] border-white bg-white/15 hover:bg-white/25 active:scale-95 disabled:opacity-45 flex items-center justify-center transition-transform"
                >
                  <span className="w-12 h-12 rounded-full bg-rose-500 block" />
                </button>
              )}
            </div>

            {/* Right: Show/Hide Filter Strip toggle for unobstructed full view */}
            <div className="w-[106px] flex items-center justify-end">
              <button
                type="button"
                onClick={() => {
                  void triggerHaptic('light');
                  setFiltersVisible((v) => !v);
                }}
                aria-label={
                  filtersVisible ? 'Hide filter drawer' : 'Show filter drawer'
                }
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-full backdrop-blur-md border text-xs font-semibold min-h-[44px] transition-colors ${
                  filtersVisible
                    ? 'bg-white/20 border-white/35 text-white'
                    : 'bg-black/35 border-white/20 text-white/85'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Filters</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
