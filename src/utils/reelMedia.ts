import type { ReelFilterPreset, VideoQualityPreset } from '../types';

export interface ReelFilterDefinition {
  id: ReelFilterPreset;
  label: string;
  shortLabel: string;
  description: string;
  cssFilter: string;
  tailwindFilterClass: string;
  swatchClass: string;
}

export const REEL_FILTER_PRESETS: readonly ReelFilterDefinition[] = [
  {
    id: 'original',
    label: 'Original',
    shortLabel: 'Original',
    description: 'Untouched colors for true clinical accuracy',
    cssFilter: 'none',
    tailwindFilterClass: '',
    swatchClass: 'from-slate-200 via-teal-100 to-sky-200',
  },
  {
    id: 'bright_lab',
    label: 'Bright Lab',
    shortLabel: 'Bright Lab',
    description: 'Lifts dim wards, dorm rooms, and skills labs',
    cssFilter: 'brightness(1.13) contrast(1.04) saturate(1.04)',
    tailwindFilterClass: '[filter:brightness(1.13)_contrast(1.04)_saturate(1.04)]',
    swatchClass: 'from-white via-sky-100 to-teal-200',
  },
  {
    id: 'clinical_crisp',
    label: 'Clinical Crisp',
    shortLabel: 'Crisp',
    description: 'Clean daylight clarity for coats and instruments',
    cssFilter: 'contrast(1.08) brightness(1.04) saturate(1.06) hue-rotate(-3deg)',
    tailwindFilterClass:
      '[filter:contrast(1.08)_brightness(1.04)_saturate(1.06)_hue-rotate(-3deg)]',
    swatchClass: 'from-cyan-100 via-slate-100 to-teal-300',
  },
  {
    id: 'crisp_notes',
    label: 'Crisp Notes',
    shortLabel: 'Notes',
    description: 'Boosts contrast for flashcards, ECGs, and checklists',
    cssFilter: 'contrast(1.22) brightness(1.06) saturate(0.88)',
    tailwindFilterClass: '[filter:contrast(1.22)_brightness(1.06)_saturate(0.88)]',
    swatchClass: 'from-slate-100 via-white to-slate-300',
  },
  {
    id: 'warm_study',
    label: 'Warm Study',
    shortLabel: 'Warm',
    description: 'Soft golden tone for study desks and milestones',
    cssFilter: 'sepia(0.16) saturate(1.14) brightness(1.04) contrast(1.02)',
    tailwindFilterClass:
      '[filter:sepia(0.16)_saturate(1.14)_brightness(1.04)_contrast(1.02)]',
    swatchClass: 'from-amber-100 via-orange-100 to-amber-200',
  },
  {
    id: 'diadikasia_teal',
    label: 'Diadikasia Teal',
    shortLabel: 'Teal',
    description: 'Subtle cool-teal clinical signature tone',
    cssFilter: 'contrast(1.06) saturate(1.08) hue-rotate(-10deg) brightness(1.02)',
    tailwindFilterClass:
      '[filter:contrast(1.06)_saturate(1.08)_hue-rotate(-10deg)_brightness(1.02)]',
    swatchClass: 'from-teal-200 via-cyan-200 to-teal-400',
  },
  {
    id: 'mono_clean',
    label: 'Mono Clean',
    shortLabel: 'Mono',
    description: 'Crisp editorial black and white',
    cssFilter: 'grayscale(1) contrast(1.14) brightness(1.04)',
    tailwindFilterClass: '[filter:grayscale(1)_contrast(1.14)_brightness(1.04)]',
    swatchClass: 'from-slate-200 via-slate-400 to-slate-700',
  },
] as const;

const FILTER_BY_ID = new Map<ReelFilterPreset, ReelFilterDefinition>(
  REEL_FILTER_PRESETS.map((preset) => [preset.id, preset]),
);

export function isValidReelFilterPreset(
  value: unknown,
): value is ReelFilterPreset {
  return (
    typeof value === 'string' &&
    FILTER_BY_ID.has(value as ReelFilterPreset)
  );
}

export function normalizeReelFilterPreset(value: unknown): ReelFilterPreset {
  if (isValidReelFilterPreset(value)) return value;
  return 'original';
}

export function getReelFilterDefinition(
  preset?: ReelFilterPreset | null,
): ReelFilterDefinition {
  return (
    FILTER_BY_ID.get(normalizeReelFilterPreset(preset)) ||
    REEL_FILTER_PRESETS[0]
  );
}

export function getReelFilterClass(preset?: ReelFilterPreset | null): string {
  return getReelFilterDefinition(preset).tailwindFilterClass;
}

export function getReelFilterCss(
  preset?: ReelFilterPreset | null,
): string | undefined {
  const def = getReelFilterDefinition(preset);
  return def.id === 'original' ? undefined : def.cssFilter;
}

export interface VideoQualityConfig {
  id: VideoQualityPreset;
  label: string;
  resolutionLabel: string;
  sizeHint: string;
  width: number;
  height: number;
  frameRate: number;
  videoBitsPerSecond: number;
  audioBitsPerSecond: number;
}

export const VIDEO_QUALITY_PRESETS: Record<
  VideoQualityPreset,
  VideoQualityConfig
> = {
  data_saver: {
    id: 'data_saver',
    label: 'Data Saver',
    resolutionLabel: '480p',
    sizeHint: '~1 MB / 18s',
    width: 854,
    height: 480,
    frameRate: 24,
    videoBitsPerSecond: 450_000,
    audioBitsPerSecond: 48_000,
  },
  standard: {
    id: 'standard',
    label: 'Standard',
    resolutionLabel: '720p',
    sizeHint: '~3 MB / 25s',
    width: 1280,
    height: 720,
    frameRate: 30,
    videoBitsPerSecond: 950_000,
    audioBitsPerSecond: 64_000,
  },
};

export const MAX_REEL_RECORD_SECONDS = 60;
export const MAX_COMPRESSED_PHOTO_DIM = 1080;
export const TARGET_SOFT_PHOTO_BYTES = 280 * 1024; // ~280 KB soft target

export function formatMediaBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  const mb = bytes / (1024 * 1024);
  return `${mb >= 10 ? mb.toFixed(1) : mb.toFixed(2)} MB`;
}

export function pickSupportedVideoRecorderMime(): string {
  if (
    typeof window === 'undefined' ||
    typeof MediaRecorder === 'undefined' ||
    typeof MediaRecorder.isTypeSupported !== 'function'
  ) {
    return '';
  }

  const candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=h264,opus',
    'video/webm',
  ];

  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      // try next codec
    }
  }
  return '';
}

export function supportsInAppCameraStudio(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  );
}

export function supportsInAppVideoRecording(): boolean {
  return (
    supportsInAppCameraStudio() && typeof MediaRecorder !== 'undefined'
  );
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

/**
 * Pixel-level filter fallback for older mobile browsers (e.g. Safari < 18)
 * where CanvasRenderingContext2D.filter is unavailable.
 */
function applyPixelFilterFallback(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  preset: ReelFilterPreset,
) {
  if (preset === 'original') return;
  const imgData = ctx.getImageData(0, 0, width, height);
  const d = imgData.data;

  for (let i = 0; i < d.length; i += 4) {
    let r = d[i];
    let g = d[i + 1];
    let b = d[i + 2];

    if (preset === 'bright_lab') {
      r = (r - 128) * 1.04 + 128;
      g = (g - 128) * 1.04 + 128;
      b = (b - 128) * 1.04 + 128;
      r *= 1.12;
      g *= 1.12;
      b *= 1.13;
    } else if (preset === 'clinical_crisp') {
      r = ((r - 128) * 1.08 + 128) * 1.02;
      g = ((g - 128) * 1.08 + 128) * 1.04;
      b = ((b - 128) * 1.08 + 128) * 1.06;
    } else if (preset === 'crisp_notes') {
      r = ((r - 128) * 1.22 + 128) * 1.05;
      g = ((g - 128) * 1.22 + 128) * 1.05;
      b = ((b - 128) * 1.22 + 128) * 1.05;
    } else if (preset === 'warm_study') {
      const sr = r * 0.94 + g * 0.08 + b * 0.03;
      const sg = r * 0.05 + g * 0.96 + b * 0.02;
      const sb = r * 0.03 + g * 0.06 + b * 0.86;
      r = sr * 1.05;
      g = sg * 1.04;
      b = sb * 1.01;
    } else if (preset === 'diadikasia_teal') {
      r = ((r - 128) * 1.06 + 128) * 0.97;
      g = ((g - 128) * 1.06 + 128) * 1.04;
      b = ((b - 128) * 1.06 + 128) * 1.06;
    } else if (preset === 'mono_clean') {
      const lum = (0.299 * r + 0.587 * g + 0.114 * b - 128) * 1.14 + 132;
      r = lum;
      g = lum;
      b = lum;
    }

    d[i] = clampByte(r);
    d[i + 1] = clampByte(g);
    d[i + 2] = clampByte(b);
  }

  ctx.putImageData(imgData, 0, 0);
}

function canvasToBlobAsync(
  canvas: HTMLCanvasElement,
  mimeType: string,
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

async function encodeLightweightPhotoBlob(
  canvas: HTMLCanvasElement,
  initialQuality: number,
): Promise<{ blob: Blob; mimeType: string; ext: 'webp' | 'jpg' }> {
  // Prefer WebP for ~30-45% smaller KB payloads; fall back cleanly to JPEG
  let blob = await canvasToBlobAsync(canvas, 'image/webp', initialQuality);
  let mimeType = 'image/webp';
  let ext: 'webp' | 'jpg' = 'webp';

  if (!blob || blob.type !== 'image/webp') {
    blob = await canvasToBlobAsync(canvas, 'image/jpeg', initialQuality);
    mimeType = 'image/jpeg';
    ext = 'jpg';
  }

  // If still above our soft KB ceiling, run a slightly tighter quality pass
  if (blob && blob.size > TARGET_SOFT_PHOTO_BYTES) {
    const tighter = await canvasToBlobAsync(
      canvas,
      mimeType,
      Math.max(0.62, initialQuality - 0.14),
    );
    if (tighter && tighter.size < blob.size) {
      blob = tighter;
    }
  }

  if (!blob) {
    throw new Error('Unable to compress photo on this device.');
  }

  return { blob, mimeType, ext };
}

function stripExtension(name: string): string {
  const base = name.replace(/\.[^.]+$/, '').trim();
  return base || 'diadikasia-photo';
}

async function loadImageSource(
  source: Blob,
): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(source, {
        imageOrientation: 'from-image',
      });
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close(),
      };
    } catch {
      // fall back to HTMLImageElement
    }
  }

  const objectUrl = URL.createObjectURL(source);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode selected photo.'));
      el.src = objectUrl;
    });
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

export interface CompressedPhotoResult {
  file: File;
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
}

/**
 * Resizes a photo to max 1080px, strips EXIF/GPS metadata automatically,
 * bakes in the selected Diadikasia filter preset, and encodes as lightweight
 * WebP (or JPEG fallback) in the kilobyte range (~80-280 KB).
 */
export async function compressPhotoWithFilter(
  source: File | Blob,
  options?: {
    filterPreset?: ReelFilterPreset;
    maxDimension?: number;
    quality?: number;
    fileName?: string;
  },
): Promise<CompressedPhotoResult> {
  const filterPreset = normalizeReelFilterPreset(options?.filterPreset);
  const maxDim = options?.maxDimension ?? MAX_COMPRESSED_PHOTO_DIM;
  const quality = options?.quality ?? 0.8;
  const originalBytes = source.size;

  const loaded = await loadImageSource(source);
  try {
    const scale = Math.min(1, maxDim / Math.max(loaded.width, loaded.height, 1));
    const targetW = Math.max(1, Math.round(loaded.width * scale));
    const targetH = Math.max(1, Math.round(loaded.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Unable to initialize photo compressor.');
    }

    const cssFilter = getReelFilterCss(filterPreset);
    const supportsCtxFilter = typeof ctx.filter === 'string';
    if (cssFilter && supportsCtxFilter) {
      ctx.filter = cssFilter;
    }
    loaded.draw(ctx, targetW, targetH);
    if (cssFilter && supportsCtxFilter) {
      ctx.filter = 'none';
    } else if (cssFilter && !supportsCtxFilter) {
      applyPixelFilterFallback(ctx, targetW, targetH, filterPreset);
    }

    const { blob, mimeType, ext } = await encodeLightweightPhotoBlob(
      canvas,
      quality,
    );

    const rawName =
      options?.fileName ||
      (source instanceof File ? source.name : 'diadikasia-photo');
    const file = new File([blob], `${stripExtension(rawName)}.${ext}`, {
      type: mimeType,
      lastModified: Date.now(),
    });

    return {
      file,
      width: targetW,
      height: targetH,
      originalBytes,
      compressedBytes: file.size,
    };
  } finally {
    loaded.cleanup();
  }
}

/**
 * Captures a single live frame from an HTMLVideoElement (e.g. live camera feed),
 * scales it to max 1080px, optionally mirrors selfie camera, bakes the chosen
 * filter, and returns a lightweight kilobyte-range File.
 */
export async function captureCompressedPhotoFromVideo(
  videoEl: HTMLVideoElement,
  options?: {
    filterPreset?: ReelFilterPreset;
    mirror?: boolean;
    maxDimension?: number;
    quality?: number;
  },
): Promise<{ rawBlob: Blob; compressed: CompressedPhotoResult }> {
  const srcW = videoEl.videoWidth || 720;
  const srcH = videoEl.videoHeight || 1280;
  const maxDim = options?.maxDimension ?? MAX_COMPRESSED_PHOTO_DIM;
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH, 1));
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));

  // First capture a clean unfiltered frame so the user can still switch filters in preview
  const rawCanvas = document.createElement('canvas');
  rawCanvas.width = targetW;
  rawCanvas.height = targetH;
  const rawCtx = rawCanvas.getContext('2d');
  if (!rawCtx) {
    throw new Error('Unable to capture frame from camera.');
  }
  if (options?.mirror) {
    rawCtx.translate(targetW, 0);
    rawCtx.scale(-1, 1);
  }
  rawCtx.drawImage(videoEl, 0, 0, targetW, targetH);

  const rawBlob = await canvasToBlobAsync(rawCanvas, 'image/jpeg', 0.92);
  if (!rawBlob) {
    throw new Error('Could not capture photo from camera.');
  }

  const compressed = await compressPhotoWithFilter(rawBlob, {
    filterPreset: options?.filterPreset,
    maxDimension: maxDim,
    quality: options?.quality ?? 0.8,
    fileName: `diadikasia-capture-${Date.now()}`,
  });

  return { rawBlob, compressed };
}
