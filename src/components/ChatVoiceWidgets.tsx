import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  FileText,
  Headphones,
  Loader2,
  Mic,
  Pause,
  Play,
  Send,
  Square,
  Trash2,
} from 'lucide-react';
import type { ChatMessage, VoiceNoteDraft } from '../types';
import {
  DEFAULT_VOICE_WAVEFORM_BARS,
  MAX_VOICE_NOTE_DURATION_SEC,
  formatVoiceDuration,
  normalizeWaveformPeaks,
  resolveVoiceNoteUrl,
} from '../services/chat';

type VoiceChatMessage = Extract<ChatMessage, { type: 'voice' }>;

const PLAYBACK_RATES: ReadonlyArray<1 | 1.5 | 2> = [1, 1.5, 2];

/**
 * Picks the most portable audio MIME type supported by the current browser's
 * MediaRecorder. Prefers MP4/AAC when available (plays natively on both iOS
 * Safari and Android/desktop browsers), falling back to WebM Opus / Ogg.
 */
export function pickSupportedAudioMimeType(): string {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    return '';
  }
  if (typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'audio/mp4;codecs=mp4a.40.2',
    'audio/mp4',
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      // ignore unsupported check errors
    }
  }
  return '';
}

export function isVoiceRecordingSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined'
  );
}

interface VoiceNoteRecorderBarProps {
  sending?: boolean;
  onCancel: () => void;
  onSend: (draft: VoiceNoteDraft) => Promise<boolean> | boolean | void;
}

export const VoiceNoteRecorderBar: React.FC<VoiceNoteRecorderBarProps> = ({
  sending = false,
  onCancel,
  onSend,
}) => {
  const [phase, setPhase] = useState<
    'starting' | 'recording' | 'paused' | 'preview' | 'error'
  >('starting');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [liveBars, setLiveBars] = useState<number[]>(() =>
    Array.from({ length: 24 }, () => 0.16),
  );
  const [draft, setDraft] = useState<VoiceNoteDraft | null>(null);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [previewCurrentSec, setPreviewCurrentSec] = useState(0);

  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const rawPeaksRef = useRef<number[]>([]);
  const mimeTypeRef = useRef<string>('');
  const accumulatedMsRef = useRef<number>(0);
  const segmentStartMsRef = useRef<number>(0);
  const tickTimerRef = useRef<number | null>(null);
  const pendingActionRef = useRef<'preview' | 'send' | 'discard'>('preview');
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const mountedRef = useRef<boolean>(true);
  const onSendRef = useRef(onSend);
  onSendRef.current = onSend;

  const stopHardwareResources = useCallback(() => {
    if (tickTimerRef.current !== null) {
      window.clearInterval(tickTimerRef.current);
      tickTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
      analyserRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      mediaStreamRef.current = null;
    }
  }, []);

  const revokePreviewUrl = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  }, []);

  const getActiveDurationSec = useCallback((isRecordingNow: boolean): number => {
    const extra = isRecordingNow
      ? Math.max(0, Date.now() - segmentStartMsRef.current)
      : 0;
    const totalSec = Math.round((accumulatedMsRef.current + extra) / 1000);
    return Math.min(MAX_VOICE_NOTE_DURATION_SEC, Math.max(1, totalSec));
  }, []);

  const finalizeRecording = useCallback(
    (action: 'preview' | 'send' | 'discard') => {
      pendingActionRef.current = action;
      const recorder = mediaRecorderRef.current;

      if (recorder && recorder.state !== 'inactive') {
        if (recorder.state === 'recording') {
          accumulatedMsRef.current += Math.max(
            0,
            Date.now() - segmentStartMsRef.current,
          );
        }
        try {
          recorder.stop();
        } catch {
          stopHardwareResources();
          if (action === 'discard') onCancel();
        }
      } else {
        stopHardwareResources();
        if (action === 'discard') {
          revokePreviewUrl();
          onCancel();
        }
      }
    },
    [onCancel, revokePreviewUrl, stopHardwareResources],
  );

  useEffect(() => {
    mountedRef.current = true;

    const startRecording = async () => {
      if (!isVoiceRecordingSupported()) {
        setErrorMsg(
          'Voice note recording is not supported in this browser. Try Chrome, Safari, or Edge.',
        );
        setPhase('error');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });

        if (!mountedRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        mediaStreamRef.current = stream;

        // Set up live amplitude analyser for waveform visualization
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext })
              .webkitAudioContext;
          if (AudioCtx) {
            const ctx = new AudioCtx();
            const source = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 256;
            analyser.smoothingTimeConstant = 0.72;
            source.connect(analyser);
            audioCtxRef.current = ctx;
            analyserRef.current = analyser;
          }
        } catch {
          // Non-fatal: recording still works without Web Audio analyser
        }

        const preferredMime = pickSupportedAudioMimeType();
        const recorder = preferredMime
          ? new MediaRecorder(stream, {
              mimeType: preferredMime,
              audioBitsPerSecond: 64000,
            })
          : new MediaRecorder(stream);

        mimeTypeRef.current = recorder.mimeType || preferredMime || 'audio/webm';
        chunksRef.current = [];
        rawPeaksRef.current = [];
        accumulatedMsRef.current = 0;
        segmentStartMsRef.current = Date.now();
        pendingActionRef.current = 'preview';
        mediaRecorderRef.current = recorder;

        recorder.ondataavailable = (evt) => {
          if (evt.data && evt.data.size > 0) {
            chunksRef.current.push(evt.data);
          }
        };

        recorder.onstop = () => {
          stopHardwareResources();
          if (!mountedRef.current) return;

          const action = pendingActionRef.current;
          if (action === 'discard') {
            revokePreviewUrl();
            onCancel();
            return;
          }

          const finalMime =
            chunksRef.current[0]?.type || mimeTypeRef.current || 'audio/webm';
          const blob = new Blob(chunksRef.current, { type: finalMime });
          if (blob.size === 0) {
            setErrorMsg('No audio was captured. Please check your microphone and try again.');
            setPhase('error');
            return;
          }

          const durationSec = getActiveDurationSec(false);
          const waveform = normalizeWaveformPeaks(
            rawPeaksRef.current,
            DEFAULT_VOICE_WAVEFORM_BARS,
          );
          revokePreviewUrl();
          const previewUrl = URL.createObjectURL(blob);
          previewUrlRef.current = previewUrl;

          const nextDraft: VoiceNoteDraft = {
            blob,
            mimeType: finalMime,
            durationSec,
            waveform,
            previewUrl,
          };

          if (action === 'send') {
            setDraft(nextDraft);
            setPhase('preview');
            void Promise.resolve(onSendRef.current(nextDraft));
          } else {
            setDraft(nextDraft);
            setElapsedSec(durationSec);
            setPreviewCurrentSec(0);
            setPreviewPlaying(false);
            setPhase('preview');
          }
        };

        recorder.onerror = () => {
          stopHardwareResources();
          if (!mountedRef.current) return;
          setErrorMsg('Recording was interrupted. Please try again.');
          setPhase('error');
        };

        recorder.start(250);
        setPhase('recording');

        const freqData = new Uint8Array(128);
        tickTimerRef.current = window.setInterval(() => {
          const rec = mediaRecorderRef.current;
          if (!rec || rec.state !== 'recording') return;

          const currentMs =
            accumulatedMsRef.current +
            Math.max(0, Date.now() - segmentStartMsRef.current);
          const sec = Math.floor(currentMs / 1000);
          setElapsedSec(Math.min(MAX_VOICE_NOTE_DURATION_SEC, sec));

          // Sample amplitude level
          let level = 0.22;
          const analyser = analyserRef.current;
          if (analyser) {
            analyser.getByteTimeDomainData(freqData);
            let sumSquares = 0;
            for (let i = 0; i < freqData.length; i += 1) {
              const norm = (freqData[i] - 128) / 128;
              sumSquares += norm * norm;
            }
            const rms = Math.sqrt(sumSquares / freqData.length);
            level = Math.min(1, Math.max(0.12, rms * 3.4));
          } else {
            level = 0.25 + Math.random() * 0.45;
          }
          rawPeaksRef.current.push(Number(level.toFixed(2)));
          setLiveBars((prev) => [...prev.slice(1), level]);

          // Auto-stop at 5-minute ceiling so recording is preserved cleanly
          if (currentMs >= MAX_VOICE_NOTE_DURATION_SEC * 1000) {
            finalizeRecording('preview');
          }
        }, 120);
      } catch (err: unknown) {
        stopHardwareResources();
        if (!mountedRef.current) return;
        const errName =
          typeof err === 'object' &&
          err !== null &&
          'name' in err &&
          typeof (err as { name?: unknown }).name === 'string'
            ? (err as { name: string }).name
            : '';
        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
          setErrorMsg(
            'Microphone access was blocked. Allow microphone permission in your browser settings and try again.',
          );
        } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
          setErrorMsg('No microphone was found on this device.');
        } else {
          setErrorMsg('Could not access the microphone on this device.');
        }
        setPhase('error');
      }
    };

    void startRecording();

    return () => {
      mountedRef.current = false;
      pendingActionRef.current = 'discard';
      const rec = mediaRecorderRef.current;
      if (rec && rec.state !== 'inactive') {
        try {
          rec.stop();
        } catch {
          // ignore
        }
      }
      stopHardwareResources();
      revokePreviewUrl();
    };
  }, [finalizeRecording, getActiveDurationSec, onCancel, revokePreviewUrl, stopHardwareResources]);

  const handleTogglePause = () => {
    const rec = mediaRecorderRef.current;
    if (!rec) return;

    if (rec.state === 'recording') {
      if (typeof rec.pause === 'function') {
        try {
          accumulatedMsRef.current += Math.max(
            0,
            Date.now() - segmentStartMsRef.current,
          );
          rec.pause();
          setPhase('paused');
          return;
        } catch {
          // fall through to preview stop if pause unsupported
        }
      }
      finalizeRecording('preview');
    } else if (rec.state === 'paused') {
      if (typeof rec.resume === 'function') {
        try {
          segmentStartMsRef.current = Date.now();
          rec.resume();
          setPhase('recording');
        } catch {
          finalizeRecording('preview');
        }
      }
    }
  };

  const handleTogglePreviewPlay = () => {
    const audio = previewAudioRef.current;
    if (!audio) return;
    if (previewPlaying) {
      audio.pause();
      setPreviewPlaying(false);
    } else {
      void audio
        .play()
        .then(() => setPreviewPlaying(true))
        .catch(() => setPreviewPlaying(false));
    }
  };

  const handleSendPreview = () => {
    if (!draft || sending) return;
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      setPreviewPlaying(false);
    }
    void Promise.resolve(onSend(draft));
  };

  const remainingSec = Math.max(0, MAX_VOICE_NOTE_DURATION_SEC - elapsedSec);
  const nearLimit = phase === 'recording' && remainingSec <= 30;

  if (phase === 'error') {
    return (
      <div className="bg-white/90 dark:bg-[#0c202e]/95 border-t border-teal-900/10 dark:border-teal-300/15 px-3 py-2.5 flex items-center justify-between gap-2.5 shrink-0">
        <div className="flex items-center gap-2 min-w-0 text-xs text-rose-700 dark:text-rose-300">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="break-words">{errorMsg}</span>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 shrink-0 min-h-[36px]"
        >
          Close
        </button>
      </div>
    );
  }

  if (phase === 'preview' && draft) {
    const progressRatio =
      draft.durationSec > 0
        ? Math.min(1, Math.max(0, previewCurrentSec / draft.durationSec))
        : 0;

    return (
      <div className="bg-white/90 dark:bg-[#0c202e]/95 border-t border-teal-900/10 dark:border-teal-300/15 px-3 py-2.5 flex items-center gap-2 shrink-0">
        {draft.previewUrl && (
          <audio
            ref={previewAudioRef}
            src={draft.previewUrl}
            preload="metadata"
            onTimeUpdate={(e) =>
              setPreviewCurrentSec(e.currentTarget.currentTime)
            }
            onEnded={() => {
              setPreviewPlaying(false);
              setPreviewCurrentSec(0);
            }}
          />
        )}

        <button
          type="button"
          disabled={sending}
          onClick={() => {
            revokePreviewUrl();
            onCancel();
          }}
          aria-label="Discard voice note"
          title="Discard voice note"
          className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-300 flex items-center justify-center shrink-0 transition-colors disabled:opacity-50"
        >
          <Trash2 className="w-4 h-4" />
        </button>

        <div className="flex-1 min-w-0 flex items-center gap-2.5 bg-teal-50/75 dark:bg-[#091924] border border-teal-900/12 dark:border-teal-300/20 rounded-xl px-2.5 py-1.5 min-h-[44px]">
          <button
            type="button"
            disabled={sending}
            onClick={handleTogglePreviewPlay}
            aria-label={previewPlaying ? 'Pause preview' : 'Play preview'}
            className="w-8 h-8 rounded-full bg-teal-600 hover:bg-teal-700 text-white flex items-center justify-center shrink-0 transition-colors"
          >
            {previewPlaying ? (
              <Pause className="w-3.5 h-3.5" />
            ) : (
              <Play className="w-3.5 h-3.5 ml-0.5" />
            )}
          </button>

          <div
            className="flex-1 flex items-center gap-[2px] h-7 cursor-pointer"
            onClick={(e) => {
              const audio = previewAudioRef.current;
              if (!audio || !draft.durationSec) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.min(
                1,
                Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)),
              );
              const total =
                Number.isFinite(audio.duration) && audio.duration > 0
                  ? audio.duration
                  : draft.durationSec;
              audio.currentTime = ratio * total;
              setPreviewCurrentSec(audio.currentTime);
            }}
          >
            {draft.waveform.map((peak, idx) => {
              const filled = idx / draft.waveform.length <= progressRatio;
              return (
                <span
                  key={idx}
                  className={`flex-1 rounded-full transition-colors ${
                    filled
                      ? 'bg-teal-600 dark:bg-teal-300'
                      : 'bg-teal-900/20 dark:bg-teal-200/25'
                  }`}
                  style={{ height: `${Math.max(18, Math.round(peak * 100))}%` }}
                />
              );
            })}
          </div>

          <span className="text-[11px] font-semibold tabular-nums text-slate-700 dark:text-slate-200 shrink-0">
            {formatVoiceDuration(
              previewPlaying || previewCurrentSec > 0
                ? previewCurrentSec
                : draft.durationSec,
            )}
          </span>
        </div>

        <button
          type="button"
          disabled={sending}
          onClick={handleSendPreview}
          aria-label="Send voice note"
          className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white font-semibold text-sm min-h-[44px] shrink-0 transition-colors"
        >
          {sending ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Send className="w-4 h-4" />
          )}
          <span className="hidden sm:inline">
            {sending ? 'Sending…' : 'Send'}
          </span>
        </button>
      </div>
    );
  }

  return (
    <div className="bg-white/90 dark:bg-[#0c202e]/95 border-t border-teal-900/10 dark:border-teal-300/15 px-3 py-2.5 flex items-center gap-2 shrink-0">
      <button
        type="button"
        disabled={sending}
        onClick={() => finalizeRecording('discard')}
        aria-label="Cancel recording"
        title="Discard recording"
        className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-300 flex items-center justify-center shrink-0 transition-colors"
      >
        <Trash2 className="w-4 h-4" />
      </button>

      <div className="flex-1 min-w-0 flex items-center gap-2.5 bg-teal-50/75 dark:bg-[#091924] border border-teal-900/12 dark:border-teal-300/20 rounded-xl px-3 py-2 min-h-[44px]">
        <span
          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
            phase === 'recording'
              ? 'bg-rose-500 animate-pulse'
              : 'bg-amber-500'
          }`}
        />

        <span
          className={`text-xs font-bold tabular-nums shrink-0 ${
            nearLimit
              ? 'text-amber-700 dark:text-amber-300'
              : 'text-slate-800 dark:text-slate-100'
          }`}
        >
          {formatVoiceDuration(elapsedSec)}
          <span className="text-[10px] font-medium text-slate-400 dark:text-slate-500 ml-1">
            / 5:00
          </span>
        </span>

        <div
          aria-hidden="true"
          className="flex-1 flex items-center gap-[2px] h-6 overflow-hidden"
        >
          {liveBars.map((level, idx) => (
            <span
              key={idx}
              className={`flex-1 rounded-full transition-all duration-100 ${
                phase === 'recording'
                  ? 'bg-teal-600 dark:bg-teal-400'
                  : 'bg-slate-400/70 dark:bg-slate-500'
              }`}
              style={{ height: `${Math.max(16, Math.round(level * 100))}%` }}
            />
          ))}
        </div>

        <button
          type="button"
          disabled={phase === 'starting'}
          onClick={handleTogglePause}
          aria-label={
            phase === 'paused' ? 'Resume recording' : 'Pause recording'
          }
          title={phase === 'paused' ? 'Resume' : 'Pause'}
          className="w-8 h-8 rounded-lg hover:bg-teal-900/10 dark:hover:bg-teal-300/15 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 transition-colors"
        >
          {phase === 'paused' ? (
            <Mic className="w-4 h-4 text-rose-500" />
          ) : (
            <Pause className="w-4 h-4" />
          )}
        </button>

        <button
          type="button"
          disabled={phase === 'starting'}
          onClick={() => finalizeRecording('preview')}
          aria-label="Stop and preview"
          title="Stop to preview before sending"
          className="w-8 h-8 rounded-lg hover:bg-teal-900/10 dark:hover:bg-teal-300/15 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 transition-colors"
        >
          <Square className="w-3.5 h-3.5 fill-current" />
        </button>
      </div>

      <button
        type="button"
        disabled={phase === 'starting' || sending}
        onClick={() => finalizeRecording('send')}
        aria-label="Send voice note"
        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white font-semibold text-sm min-h-[44px] shrink-0 transition-colors"
      >
        {sending ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <Send className="w-4 h-4" />
        )}
        <span className="hidden sm:inline">Send</span>
      </button>
    </div>
  );
};

interface VoiceNoteBubblePlayerProps {
  message: VoiceChatMessage;
  audioKey: string;
  activeAudioKey: string | null;
  onActivateAudio: (key: string | null) => void;
  onMarkPlayed?: (messageId: number) => void;
  onTranscribe?: (
    message: VoiceChatMessage,
  ) => Promise<{ transcript?: string; error?: string }>;
  transcribing?: boolean;
}

export const VoiceNoteBubblePlayer: React.FC<VoiceNoteBubblePlayerProps> = ({
  message,
  audioKey,
  activeAudioKey,
  onActivateAudio,
  onMarkPlayed,
  onTranscribe,
  transcribing = false,
}) => {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(
    message.audioUrl || null,
  );
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [measuredDuration, setMeasuredDuration] = useState<number>(
    message.durationSec || 1,
  );
  const [playbackRate, setPlaybackRate] = useState<1 | 1.5 | 2>(1);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [transcriptError, setTranscriptError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const markedPlayedRef = useRef<boolean>(Boolean(message.playedAt));

  useEffect(() => {
    if (message.audioUrl) {
      setResolvedUrl(message.audioUrl);
    }
  }, [message.audioUrl]);

  useEffect(() => {
    if (message.playedAt) {
      markedPlayedRef.current = true;
    }
  }, [message.playedAt]);

  // Pre-resolve signed URL (metadata only; audio has preload="none") so tapping
  // Play on iOS Safari executes audio.play() inside the synchronous user gesture.
  useEffect(() => {
    let cancelled = false;
    if (resolvedUrl || !message.audioPath) return;

    void resolveVoiceNoteUrl(message.audioPath).then((res) => {
      if (cancelled) return;
      if (res.url) {
        setResolvedUrl(res.url);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [message.audioPath, resolvedUrl]);

  // Pause automatically if another voice note starts playing
  useEffect(() => {
    if (activeAudioKey !== audioKey && isPlaying) {
      audioRef.current?.pause();
      setIsPlaying(false);
    }
  }, [activeAudioKey, audioKey, isPlaying]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  const handleTogglePlay = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      if (activeAudioKey === audioKey) {
        onActivateAudio(null);
      }
      return;
    }

    setAudioError(null);
    let urlToPlay = resolvedUrl;
    if (!urlToPlay && message.audioPath) {
      setLoadingAudio(true);
      const res = await resolveVoiceNoteUrl(message.audioPath);
      setLoadingAudio(false);
      if (res.error || !res.url) {
        setAudioError(res.error || 'Could not load voice note.');
        return;
      }
      urlToPlay = res.url;
      setResolvedUrl(res.url);
      audio.src = res.url;
    }

    if (!urlToPlay) {
      setAudioError('Audio file is unavailable.');
      return;
    }

    if (audio.src !== urlToPlay) {
      audio.src = urlToPlay;
    }
    audio.playbackRate = playbackRate;
    onActivateAudio(audioKey);

    try {
      await audio.play();
      setIsPlaying(true);
      if (!message.me && !markedPlayedRef.current && message.id !== undefined) {
        markedPlayedRef.current = true;
        onMarkPlayed?.(message.id);
      }
    } catch {
      setIsPlaying(false);
      setAudioError('Unable to play audio on this browser.');
    }
  };

  const handleScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const audio = audioRef.current;
    if (!audio) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(
      1,
      Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)),
    );
    const total =
      Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : measuredDuration;
    if (resolvedUrl) {
      if (audio.src !== resolvedUrl) {
        audio.src = resolvedUrl;
      }
      try {
        audio.currentTime = ratio * total;
      } catch {
        // ignore seek before metadata load
      }
    }
    setCurrentTime(ratio * total);
  };

  const handleCycleSpeed = (e: React.MouseEvent) => {
    e.stopPropagation();
    const idx = PLAYBACK_RATES.indexOf(playbackRate);
    const next = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
    setPlaybackRate(next);
  };

  const handleToggleTranscript = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (transcriptOpen && message.transcript) {
      setTranscriptOpen(false);
      return;
    }
    if (message.transcript) {
      setTranscriptError(null);
      setTranscriptOpen(true);
      return;
    }
    if (!onTranscribe || transcribing) return;
    setTranscriptError(null);
    setTranscriptOpen(true);
    const res = await onTranscribe(message);
    if (res.error) {
      setTranscriptError(res.error);
    }
  };

  const waveform =
    message.waveform && message.waveform.length > 0
      ? message.waveform
      : normalizeWaveformPeaks(null);
  const totalSec = Math.max(1, measuredDuration || message.durationSec || 1);
  const progressRatio = Math.min(1, Math.max(0, currentTime / totalSec));

  const isOutgoing = message.me;
  const isUnheardIncoming = !isOutgoing && !message.playedAt;

  return (
    <div className="min-w-[228px] sm:min-w-[264px] max-w-full">
      <audio
        ref={audioRef}
        src={resolvedUrl || undefined}
        preload="none"
        playsInline
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setMeasuredDuration(Math.min(MAX_VOICE_NOTE_DURATION_SEC, d));
          }
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
          if (activeAudioKey === audioKey) {
            onActivateAudio(null);
          }
        }}
        onError={() => {
          setIsPlaying(false);
          setLoadingAudio(false);
        }}
      />

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={handleTogglePlay}
          aria-label={isPlaying ? 'Pause voice note' : 'Play voice note'}
          className={`relative w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-95 ${
            isOutgoing
              ? 'bg-white/20 hover:bg-white/30 text-white'
              : 'bg-teal-600 hover:bg-teal-700 text-white'
          }`}
        >
          {loadingAudio ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : isPlaying ? (
            <Pause className="w-4 h-4" />
          ) : (
            <Play className="w-4 h-4 ml-0.5" />
          )}
          {isUnheardIncoming && !isPlaying && (
            <span
              title="Unplayed voice note"
              className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-amber-400 ring-2 ring-white dark:ring-[#122b3d]"
            />
          )}
        </button>

        <div className="flex-1 min-w-0">
          <div
            role="slider"
            tabIndex={0}
            aria-label="Voice note progress"
            aria-valuemin={0}
            aria-valuemax={Math.round(totalSec)}
            aria-valuenow={Math.round(currentTime)}
            onClick={handleScrub}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                e.preventDefault();
                const delta = e.key === 'ArrowRight' ? 5 : -5;
                const next = Math.min(totalSec, Math.max(0, currentTime + delta));
                if (audioRef.current) {
                  audioRef.current.currentTime = next;
                }
                setCurrentTime(next);
              }
            }}
            className="flex items-center gap-[2px] h-7 cursor-pointer select-none"
          >
            {waveform.map((peak, idx) => {
              const barPos = (idx + 0.5) / waveform.length;
              const isPlayed = barPos <= progressRatio;
              return (
                <span
                  key={idx}
                  className={`flex-1 rounded-full transition-colors ${
                    isOutgoing
                      ? isPlayed
                        ? 'bg-white'
                        : 'bg-white/35'
                      : isPlayed
                      ? 'bg-teal-600 dark:bg-teal-300'
                      : 'bg-teal-900/20 dark:bg-teal-200/25'
                  }`}
                  style={{
                    height: `${Math.max(18, Math.round(peak * 100))}%`,
                  }}
                />
              );
            })}
          </div>

          <div className="mt-1 flex items-center justify-between gap-2 text-[11px]">
            <span
              className={`inline-flex items-center gap-1 tabular-nums font-medium ${
                isOutgoing
                  ? 'text-teal-50/95'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Headphones className="w-3 h-3 opacity-80" />
              <span>
                {isPlaying || currentTime > 0
                  ? `${formatVoiceDuration(currentTime)} / ${formatVoiceDuration(totalSec)}`
                  : formatVoiceDuration(totalSec)}
              </span>
            </span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCycleSpeed}
                title="Change playback speed"
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums transition-colors ${
                  isOutgoing
                    ? 'bg-white/18 hover:bg-white/28 text-white'
                    : 'bg-teal-600/12 dark:bg-teal-400/18 hover:bg-teal-600/20 text-teal-800 dark:text-teal-200'
                }`}
              >
                {playbackRate}x
              </button>

              {onTranscribe && (
                <button
                  type="button"
                  disabled={transcribing}
                  onClick={handleToggleTranscript}
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold transition-colors disabled:opacity-60 ${
                    isOutgoing
                      ? 'bg-white/16 hover:bg-white/26 text-white'
                      : 'bg-slate-100 dark:bg-[#0b1d2a] hover:bg-slate-200/80 dark:hover:bg-[#153145] text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {transcribing ? (
                    <Loader2 className="w-2.5 h-2.5 animate-spin" />
                  ) : (
                    <FileText className="w-2.5 h-2.5" />
                  )}
                  <span>
                    {transcribing
                      ? 'Transcribing…'
                      : transcriptOpen && message.transcript
                      ? 'Hide text'
                      : 'Transcript'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {audioError && (
        <div
          className={`mt-1.5 text-[11px] flex items-center gap-1 ${
            isOutgoing ? 'text-amber-100' : 'text-rose-600 dark:text-rose-300'
          }`}
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{audioError}</span>
        </div>
      )}

      {transcriptOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className={`mt-2 rounded-xl px-2.5 py-2 text-xs leading-relaxed border ${
            isOutgoing
              ? 'bg-teal-700/50 border-white/15 text-white'
              : 'bg-teal-50/75 dark:bg-[#0b1d2a] border-teal-900/10 dark:border-teal-300/15 text-slate-800 dark:text-slate-100'
          }`}
        >
          <div
            className={`text-[10px] font-bold uppercase tracking-wider mb-1 ${
              isOutgoing
                ? 'text-teal-100/90'
                : 'text-teal-700 dark:text-teal-300'
            }`}
          >
            Voice note transcript
          </div>
          {transcribing ? (
            <div className="inline-flex items-center gap-1.5 opacity-90">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Generating transcript…</span>
            </div>
          ) : transcriptError ? (
            <div className="space-y-1.5">
              <div
                className={
                  isOutgoing
                    ? 'text-amber-100'
                    : 'text-rose-700 dark:text-rose-300'
                }
              >
                {transcriptError}
              </div>
              <button
                type="button"
                onClick={handleToggleTranscript}
                className={`text-[11px] font-semibold underline ${
                  isOutgoing
                    ? 'text-white'
                    : 'text-teal-700 dark:text-teal-300'
                }`}
              >
                Try again
              </button>
            </div>
          ) : (
            <p className="whitespace-pre-wrap break-words">
              {message.transcript}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
