export interface ExtractedVideoFrame {
  blob: Blob;
  file: File;
  mimeType: 'image/jpeg' | 'image/webp';
  durationText: string;
}

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

export function isConstrainedMobileNetwork(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (navigator as Navigator & { connection?: NetworkInformationLike })
    .connection;
  if (!conn) return false;
  if (conn.saveData === true) return true;
  const eff = (conn.effectiveType || '').toLowerCase();
  return eff === 'slow-2g' || eff === '2g' || eff === '3g';
}

export function formatVideoDuration(durationSeconds: number): string {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return 'New';
  }
  const totalSeconds = Math.max(1, Math.round(durationSeconds));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function buildCandidateTimestamps(duration: number): number[] {
  if (!Number.isFinite(duration) || duration <= 0) {
    return [0.8, 0.2, 0];
  }

  const maxSeek = Math.max(0, duration - 0.1);
  const raw = [
    Math.min(1.0, duration * 0.12),
    Math.min(2.5, duration * 0.25),
    Math.min(0.4, duration * 0.05),
    duration * 0.5,
    0,
  ];

  const seen = new Set<number>();
  const result: number[] = [];
  for (const candidate of raw) {
    const clamped = Math.max(0, Math.min(maxSeek, Number(candidate.toFixed(2))));
    if (!seen.has(clamped)) {
      seen.add(clamped);
      result.push(clamped);
    }
  }
  return result;
}

function scoreFrameContrast(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): { meaningful: boolean; score: number } {
  const data = ctx.getImageData(0, 0, width, height).data;
  const totalPixels = width * height;
  if (totalPixels === 0) return { meaningful: false, score: 0 };

  let sum = 0;
  let sumSq = 0;
  let nonDark = 0;
  let nonWhite = 0;

  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    sum += lum;
    sumSq += lum * lum;
    if (lum >= 14) nonDark += 1;
    if (lum <= 248) nonWhite += 1;
  }

  const mean = sum / totalPixels;
  const variance = Math.max(0, sumSq / totalPixels - mean * mean);
  const stdDev = Math.sqrt(variance);
  const nonDarkRatio = nonDark / totalPixels;
  const nonWhiteRatio = nonWhite / totalPixels;

  const meaningful =
    nonDarkRatio > 0.2 && nonWhiteRatio > 0.15 && stdDev >= 8;

  // Higher score prefers non-black frames with genuine visual detail
  const score = stdDev * Math.min(1, nonDarkRatio * 1.5) * Math.min(1, nonWhiteRatio * 1.5);
  return { meaningful, score };
}

function seekVideo(video: HTMLVideoElement, targetTime: number, timeoutMs = 4500): Promise<boolean> {
  return new Promise((resolve) => {
    if (Math.abs(video.currentTime - targetTime) < 0.05 && video.readyState >= 2) {
      resolve(true);
      return;
    }

    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
      resolve(ok);
    };

    const onSeeked = () => finish(true);
    const onError = () => finish(false);
    const timer = window.setTimeout(() => finish(video.readyState >= 2), timeoutMs);

    video.addEventListener('seeked', onSeeked, { once: true });
    video.addEventListener('error', onError, { once: true });

    try {
      video.currentTime = targetTime;
    } catch {
      finish(false);
    }
  });
}

function waitForMetadata(video: HTMLVideoElement, timeoutMs = 12000): Promise<boolean> {
  return new Promise((resolve) => {
    if (video.readyState >= 1 && video.videoWidth > 0 && video.videoHeight > 0) {
      resolve(true);
      return;
    }

    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.removeEventListener('loadedmetadata', onMeta);
      video.removeEventListener('loadeddata', onData);
      video.removeEventListener('error', onError);
      resolve(ok);
    };

    const onMeta = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        finish(true);
      }
    };
    const onData = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        finish(true);
      }
    };
    const onError = () => finish(false);
    const timer = window.setTimeout(() => finish(false), timeoutMs);

    video.addEventListener('loadedmetadata', onMeta);
    video.addEventListener('loadeddata', onData);
    video.addEventListener('error', onError);
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: 'image/jpeg' | 'image/webp',
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mimeType, quality);
    } catch {
      resolve(null);
    }
  });
}

export async function extractVideoThumbnail(
  source: File | string,
  options?: { maxWidth?: number; quality?: number; fileNameBase?: string },
): Promise<ExtractedVideoFrame | null> {
  if (typeof document === 'undefined') return null;

  const maxWidth = options?.maxWidth ?? 640;
  const quality = options?.quality ?? 0.82;
  const video = document.createElement('video');
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.preload = typeof source === 'string' ? 'metadata' : 'auto';

  let objectUrl: string | null = null;
  if (typeof source === 'string') {
    const cleanUrl = source.trim();
    if (!cleanUrl) return null;
    video.crossOrigin = 'anonymous';
    video.src = cleanUrl;
  } else {
    objectUrl = URL.createObjectURL(source);
    video.src = objectUrl;
  }

  const probeCanvas = document.createElement('canvas');
  const outCanvas = document.createElement('canvas');

  try {
    const loaded = await waitForMetadata(video);
    if (!loaded || video.videoWidth <= 0 || video.videoHeight <= 0) {
      return null;
    }

    const durationText = formatVideoDuration(video.duration);
    const scale = Math.min(1, maxWidth / video.videoWidth);
    const targetW = Math.max(16, Math.round(video.videoWidth * scale));
    const targetH = Math.max(16, Math.round(video.videoHeight * scale));

    probeCanvas.width = 48;
    probeCanvas.height = 27;
    outCanvas.width = targetW;
    outCanvas.height = targetH;

    const probeCtx = probeCanvas.getContext('2d', { willReadFrequently: true });
    const outCtx = outCanvas.getContext('2d');
    if (!probeCtx || !outCtx) return null;

    const candidates = buildCandidateTimestamps(video.duration);
    let bestBlob: Blob | null = null;
    let bestScore = -1;

    for (const timeSec of candidates) {
      const seekOk = await seekVideo(video, timeSec);
      if (!seekOk || video.readyState < 2) continue;

      try {
        probeCtx.drawImage(video, 0, 0, probeCanvas.width, probeCanvas.height);
        const { meaningful, score } = scoreFrameContrast(
          probeCtx,
          probeCanvas.width,
          probeCanvas.height,
        );

        if (meaningful || score > bestScore) {
          outCtx.drawImage(video, 0, 0, targetW, targetH);
          const candidateBlob = await canvasToBlob(outCanvas, 'image/jpeg', quality);
          if (candidateBlob && candidateBlob.size > 0) {
            if (meaningful) {
              bestBlob = candidateBlob;
              break;
            }
            if (score > bestScore) {
              bestScore = score;
              bestBlob = candidateBlob;
            }
          }
        }
      } catch {
        // Cross-origin tainted canvas or transient draw failure
        return null;
      }
    }

    if (!bestBlob) return null;

    const cleanBase =
      (options?.fileNameBase || 'thumb')
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .replace(/\.+$/, '') || 'thumb';
    const file = new File([bestBlob], `${cleanBase}.jpg`, {
      type: 'image/jpeg',
      lastModified: Date.now(),
    });

    return {
      blob: bestBlob,
      file,
      mimeType: 'image/jpeg',
      durationText,
    };
  } finally {
    try {
      video.pause();
    } catch {
      // ignore
    }
    video.removeAttribute('src');
    video.load();
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
    probeCanvas.width = 0;
    probeCanvas.height = 0;
    outCanvas.width = 0;
    outCanvas.height = 0;
  }
}

const fallbackThumbCache = new Map<string, string | null>();
const fallbackThumbInFlight = new Map<string, Promise<string | null>>();
const MAX_CONCURRENT_EXTRACTIONS = 2;
let activeExtractions = 0;
const pendingQueue: Array<() => void> = [];

function runInExtractionQueue<T>(task: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const start = () => {
      activeExtractions += 1;
      task()
        .then(resolve, reject)
        .finally(() => {
          activeExtractions = Math.max(0, activeExtractions - 1);
          const next = pendingQueue.shift();
          if (next) next();
        });
    };

    if (activeExtractions < MAX_CONCURRENT_EXTRACTIONS) {
      start();
    } else {
      pendingQueue.push(start);
    }
  });
}

export async function getCachedBrowserFrameThumbnail(
  videoUrl: string,
): Promise<string | null> {
  const key = videoUrl.trim();
  if (!key) return null;

  if (fallbackThumbCache.has(key)) {
    return fallbackThumbCache.get(key) ?? null;
  }

  const existing = fallbackThumbInFlight.get(key);
  if (existing) return existing;

  const job = runInExtractionQueue(async () => {
    const extracted = await extractVideoThumbnail(key, {
      maxWidth: 480,
      quality: 0.8,
    });
    if (!extracted) {
      fallbackThumbCache.set(key, null);
      return null;
    }
    const objUrl = URL.createObjectURL(extracted.blob);
    fallbackThumbCache.set(key, objUrl);
    return objUrl;
  }).finally(() => {
    fallbackThumbInFlight.delete(key);
  });

  fallbackThumbInFlight.set(key, job);
  return job;
}
