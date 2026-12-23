import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Mic,
  MicOff,
  RefreshCw,
  Square,
  SwitchCamera,
  UploadCloud,
  Video,
} from 'lucide-react';
import type { ReelFilterPreset, VideoQualityPreset } from '../types';
import {
  MAX_REEL_RECORD_SECONDS,
  REEL_FILTER_PRESETS,
  VIDEO_QUALITY_PRESETS,
  captureCompressedPhotoFromVideo,
  formatMediaBytes,
  getReelFilterClass,
  getReelFilterDefinition,
  pickSupportedVideoRecorderMime,
  supportsInAppCameraStudio,
  supportsInAppVideoRecording,
} from '../utils/reelMedia';
import { triggerHaptic } from '../utils/native';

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

function formatTimerClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export interface ReelCameraStudioProps {
  filterPreset: ReelFilterPreset;
  onChangeFilter: (preset: ReelFilterPreset) => void;
  disabled?: boolean;
  onCapturePhoto: (payload: {
    file: File;
    rawBlob: Blob;
    originalBytes: number;
    compressedBytes: number;
    filterPreset: ReelFilterPreset;
  }) => void;
  onCaptureVideo: (payload: {
    file: File;
    durationSec: number;
    qualityPreset: VideoQualityPreset;
    filterPreset: ReelFilterPreset;
  }) => void;
  onFallbackFilePick: (file: File, kind: 'photo' | 'rec') => void;
}

export const ReelCameraStudio: React.FC<ReelCameraStudioProps> = ({
  filterPreset,
  onChangeFilter,
  disabled = false,
  onCapturePhoto,
  onCaptureVideo,
  onFallbackFilePick,
}) => {
  const canVideoRecord = supportsInAppVideoRecording();
  const canUseCamera = supportsInAppCameraStudio();

  const [captureMode, setCaptureMode] = useState<'photo' | 'video'>(
    canVideoRecord ? 'video' : 'photo',
  );
  const [qualityPreset, setQualityPreset] =
    useState<VideoQualityPreset>('data_saver');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [micEnabled, setMicEnabled] = useState<boolean>(true);
  const [cameraReady, setCameraReady] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraNotice, setCameraNotice] = useState<string | null>(null);
  const [capturingPhoto, setCapturingPhoto] = useState<boolean>(false);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [recordedBytes, setRecordedBytes] = useState<number>(0);
  const [retryToken, setRetryToken] = useState<number>(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordStartMsRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);
  const cancelledRef = useRef<boolean>(false);
  const activeFilterRef = useRef<ReelFilterPreset>(filterPreset);
  activeFilterRef.current = filterPreset;
  const activeQualityRef = useRef<VideoQualityPreset>(qualityPreset);
  activeQualityRef.current = qualityPreset;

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

  // Start / restart camera stream whenever capture settings change
  useEffect(() => {
    if (!canUseCamera) {
      setCameraError(
        'In-app camera is not available in this browser. Use the button below to capture or pick media from your device.',
      );
      return;
    }

    let active = true;
    setCameraError(null);
    setCameraNotice(null);
    setCameraReady(false);

    const startCamera = async () => {
      stopStream();
      const qualityCfg = VIDEO_QUALITY_PRESETS[qualityPreset];
      const videoConstraints: MediaTrackConstraints =
        captureMode === 'photo'
          ? {
              facingMode: { ideal: facingMode },
              width: { ideal: 1280 },
              height: { ideal: 1280 },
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
        // If microphone was blocked in video mode, gracefully retry video-only
        if (wantAudio) {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              video: videoConstraints,
              audio: false,
            });
            if (active) {
              setCameraNotice(
                'Microphone unavailable — recording silent video.',
              );
            }
          } catch {
            // fall through to constraint fallback below
          }
        }
        // Final relaxed video fallback for picky webcams / browsers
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
                'Camera permission was denied. Allow camera access or use your device camera below.',
              );
            } else if (
              errName === 'NotFoundError' ||
              errName === 'DevicesNotFoundError'
            ) {
              setCameraError(
                'No camera detected on this device. You can still upload a photo or video below.',
              );
            } else {
              setCameraError(
                'Could not start the camera right now. Try again or pick a file from your device.',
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
          // autoplay may resolve on metadata load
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
    canUseCamera,
    captureMode,
    facingMode,
    micEnabled,
    qualityPreset,
    retryToken,
    abortActiveRecorder,
    stopStream,
  ]);

  const handleTakePhoto = async () => {
    const videoEl = videoRef.current;
    if (!videoEl || !cameraReady || capturingPhoto || disabled) return;
    setCapturingPhoto(true);
    void triggerHaptic('medium');
    try {
      const { rawBlob, compressed } = await captureCompressedPhotoFromVideo(
        videoEl,
        {
          filterPreset: activeFilterRef.current,
          mirror: facingMode === 'user',
        },
      );
      stopStream();
      onCapturePhoto({
        file: compressed.file,
        rawBlob,
        originalBytes: compressed.originalBytes,
        compressedBytes: compressed.compressedBytes,
        filterPreset: activeFilterRef.current,
      });
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? err.message
          : 'Unable to capture photo. Please try again.',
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
    const stream = streamRef.current;
    if (!stream || !cameraReady || isRecording || disabled || !canVideoRecord) {
      return;
    }

    const mimeType = pickSupportedVideoRecorderMime();
    const qCfg = VIDEO_QUALITY_PRESETS[activeQualityRef.current];
    chunksRef.current = [];
    cancelledRef.current = false;

    let recorder: MediaRecorder;
    try {
      const options: MediaRecorderOptions = {
        videoBitsPerSecond: qCfg.videoBitsPerSecond,
        audioBitsPerSecond: qCfg.audioBitsPerSecond,
      };
      if (mimeType) {
        options.mimeType = mimeType;
      }
      recorder = new MediaRecorder(stream, options);
    } catch {
      try {
        recorder = mimeType
          ? new MediaRecorder(stream, { mimeType })
          : new MediaRecorder(stream);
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
        setCameraError('Recording was empty. Hold or record for at least 1 second.');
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

      stopStream();
      onCaptureVideo({
        file,
        durationSec,
        qualityPreset: activeQualityRef.current,
        filterPreset: activeFilterRef.current,
      });
    };

    recorder.onerror = () => {
      stopTimer();
      setIsRecording(false);
      setCameraError('Recording interrupted. Please try again.');
    };

    try {
      // Request 500ms timeslices so live file size updates smoothly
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

  const qualityCfg = VIDEO_QUALITY_PRESETS[qualityPreset];
  const progressPct = Math.min(
    100,
    (elapsedSec / MAX_REEL_RECORD_SECONDS) * 100,
  );
  const filterClass = getReelFilterClass(filterPreset);

  return (
    <div className="space-y-3">
      {/* Capture mode & lightweight quality selector */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Camera mode"
          className="inline-flex bg-slate-100 dark:bg-slate-800 rounded-xl p-1 gap-1"
        >
          <button
            type="button"
            disabled={isRecording || disabled}
            onClick={() => setCaptureMode('photo')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold min-h-[36px] whitespace-nowrap transition-colors ${
              captureMode === 'photo'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Take photo</span>
          </button>
          {canVideoRecord && (
            <button
              type="button"
              disabled={isRecording || disabled}
              onClick={() => setCaptureMode('video')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold min-h-[36px] whitespace-nowrap transition-colors ${
                captureMode === 'video'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Video className="w-3.5 h-3.5" />
              <span>Record clip</span>
            </button>
          )}
        </div>

        {captureMode === 'video' && (
          <div
            role="group"
            aria-label="Recording quality"
            className="inline-flex bg-slate-100 dark:bg-slate-800 rounded-xl p-1 gap-1"
          >
            {(['data_saver', 'standard'] as VideoQualityPreset[]).map((q) => {
              const cfg = VIDEO_QUALITY_PRESETS[q];
              const active = qualityPreset === q;
              return (
                <button
                  key={q}
                  type="button"
                  disabled={isRecording || disabled}
                  onClick={() => setQualityPreset(q)}
                  title={`${cfg.label} (${cfg.resolutionLabel} · ${cfg.sizeHint})`}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold min-h-[36px] whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-teal-600 text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {cfg.label} · {cfg.resolutionLabel}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Live Camera Viewfinder */}
      {cameraError ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 p-4 text-center space-y-3">
          <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
            {cameraError}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {canUseCamera && (
              <button
                type="button"
                onClick={() => setRetryToken((t) => t + 1)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-100 min-h-[40px]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Try camera again</span>
              </button>
            )}
            <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer min-h-[40px]">
              <UploadCloud className="w-3.5 h-3.5" />
              <span>
                {captureMode === 'photo'
                  ? 'Use device camera / photo'
                  : 'Use device camera / video'}
              </span>
              <input
                type="file"
                accept={
                  captureMode === 'photo'
                    ? 'image/jpeg,image/png,image/webp'
                    : 'video/mp4,video/quicktime,video/webm'
                }
                capture={captureMode === 'photo' ? 'environment' : 'user'}
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    onFallbackFilePick(
                      file,
                      captureMode === 'photo' ? 'photo' : 'rec',
                    );
                  }
                }}
              />
            </label>
          </div>
        </div>
      ) : (
        <div className="relative w-full aspect-[4/5] max-h-[340px] rounded-2xl overflow-hidden bg-slate-950 border border-slate-200 dark:border-slate-800">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover ${filterClass} ${
              facingMode === 'user' ? '-scale-x-100' : ''
            }`}
          />

          {!cameraReady && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-950/80 text-xs font-medium text-slate-200">
              Starting camera…
            </div>
          )}

          {/* Recording progress bar */}
          {isRecording && (
            <div className="absolute top-0 left-0 right-0 h-1 bg-white/20">
              <div
                className="h-full bg-rose-500 transition-[width] duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          )}

          {/* Top scrim with live size/timer + camera controls */}
          <div className="absolute top-0 inset-x-0 bg-gradient-to-b from-black/70 via-black/30 to-transparent px-3 pt-2.5 pb-6 flex items-center justify-between gap-2 text-white">
            <div className="text-xs font-semibold tabular-nums truncate">
              {isRecording ? (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                  <span>
                    {formatTimerClock(elapsedSec)} /{' '}
                    {formatTimerClock(MAX_REEL_RECORD_SECONDS)}
                  </span>
                  {recordedBytes > 0 && (
                    <span className="text-white/80 font-medium">
                      · {formatMediaBytes(recordedBytes)}
                    </span>
                  )}
                </span>
              ) : captureMode === 'photo' ? (
                <span className="text-white/90">
                  Lightweight photo · ~150 KB
                </span>
              ) : (
                <span className="text-white/90">
                  {qualityCfg.resolutionLabel} · {qualityCfg.sizeHint}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {captureMode === 'video' && (
                <button
                  type="button"
                  disabled={isRecording}
                  onClick={() => setMicEnabled((prev) => !prev)}
                  aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
                  title={micEnabled ? 'Microphone on' : 'Microphone muted'}
                  className="w-10 h-10 rounded-full bg-black/45 hover:bg-black/65 disabled:opacity-40 text-white flex items-center justify-center transition-colors"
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
                onClick={() =>
                  setFacingMode((prev) =>
                    prev === 'user' ? 'environment' : 'user',
                  )
                }
                aria-label="Flip camera"
                title="Switch front / rear camera"
                className="w-10 h-10 rounded-full bg-black/45 hover:bg-black/65 disabled:opacity-40 text-white flex items-center justify-center transition-colors"
              >
                <SwitchCamera className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Bottom scrim with ergonomic shutter CTA */}
          <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent pt-7 pb-3 px-4 flex flex-col items-center gap-1.5">
            {captureMode === 'photo' ? (
              <button
                type="button"
                disabled={!cameraReady || capturingPhoto || disabled}
                onClick={() => void handleTakePhoto()}
                aria-label="Take lightweight photo"
                className="w-14 h-14 rounded-full border-[3px] border-white bg-white/20 hover:bg-white/30 active:scale-95 disabled:opacity-50 flex items-center justify-center transition-transform"
              >
                <span className="w-10 h-10 rounded-full bg-white block" />
              </button>
            ) : isRecording ? (
              <button
                type="button"
                onClick={handleStopRecording}
                aria-label="Stop recording"
                className="w-14 h-14 rounded-full border-[3px] border-white bg-rose-600/30 hover:bg-rose-600/45 active:scale-95 flex items-center justify-center transition-transform"
              >
                <Square className="w-5 h-5 text-rose-500 fill-rose-500 rounded-xs" />
              </button>
            ) : (
              <button
                type="button"
                disabled={!cameraReady || disabled}
                onClick={handleStartRecording}
                aria-label="Start recording clip"
                className="w-14 h-14 rounded-full border-[3px] border-white bg-white/15 hover:bg-white/25 active:scale-95 disabled:opacity-50 flex items-center justify-center transition-transform"
              >
                <span className="w-10 h-10 rounded-full bg-rose-500 block" />
              </button>
            )}
            <span className="text-[11px] font-medium text-white/90">
              {captureMode === 'photo'
                ? capturingPhoto
                  ? 'Compressing photo…'
                  : 'Tap to capture'
                : isRecording
                ? 'Tap to stop'
                : 'Tap to record (up to 60s)'}
            </span>
          </div>
        </div>
      )}

      {cameraNotice && (
        <p className="text-[11px] text-amber-700 dark:text-amber-300">
          {cameraNotice}
        </p>
      )}

      {/* Live filter strip */}
      <ReelFilterStrip
        value={filterPreset}
        onChange={onChangeFilter}
        disabled={disabled}
      />
    </div>
  );
};
