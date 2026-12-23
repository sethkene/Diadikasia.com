import type { ImageSegmenter } from '@mediapipe/tasks-vision';
import type { ReelFilterPreset } from '../types';
import {
  MAX_COMPRESSED_PHOTO_DIM,
  TARGET_SOFT_PHOTO_BYTES,
  getReelFilterCss,
  normalizeReelFilterPreset,
  type CompressedPhotoResult,
} from './reelMedia';

import nursingStationImg from '../assets/images/scene_nursing_station_1798021044988.jpg';
import operatingTheatreImg from '../assets/images/scene_operating_theatre_1798021044672.jpg';
import consultingRoomImg from '../assets/images/scene_consulting_room_1798021045143.jpg';
import skillsLabImg from '../assets/images/scene_skills_lab_1798021058127.jpg';

export type HospitalScenePreset =
  | 'none'
  | 'soft_blur'
  | 'nursing_station'
  | 'operating_theatre'
  | 'consulting_room'
  | 'skills_lab';

export type HospitalEquipmentPreset =
  | 'none'
  | 'ecg_monitor'
  | 'stethoscope_frame'
  | 'xray_view'
  | 'lab_scope'
  | 'study_rounds';

export interface HospitalSceneDefinition {
  id: HospitalScenePreset;
  label: string;
  shortLabel: string;
  description: string;
  imageUrl?: string;
  swatchClass: string;
  requiresAi: boolean;
}

export interface HospitalEquipmentDefinition {
  id: HospitalEquipmentPreset;
  label: string;
  shortLabel: string;
  description: string;
  swatchClass: string;
}

export const HOSPITAL_SCENE_PRESETS: readonly HospitalSceneDefinition[] = [
  {
    id: 'none',
    label: 'Natural Room',
    shortLabel: 'None',
    description: 'Keep your real background',
    swatchClass: 'from-slate-600/70 via-slate-700/70 to-slate-900/80',
    requiresAi: false,
  },
  {
    id: 'soft_blur',
    label: 'Ward Blur',
    shortLabel: 'Soft Blur',
    description: 'Privacy-first bokeh blur behind you',
    swatchClass: 'from-teal-200/80 via-slate-200/70 to-sky-300/80',
    requiresAi: true,
  },
  {
    id: 'nursing_station',
    label: 'Nursing Station',
    shortLabel: 'Ward Desk',
    description: 'Bright hospital ward & nursing desk',
    imageUrl: nursingStationImg,
    swatchClass: 'from-teal-100 via-sky-100 to-slate-200',
    requiresAi: true,
  },
  {
    id: 'operating_theatre',
    label: 'Operating Theatre',
    shortLabel: 'OR Theatre',
    description: 'Surgical suite with overhead OR lamps',
    imageUrl: operatingTheatreImg,
    swatchClass: 'from-cyan-700 via-teal-800 to-slate-900',
    requiresAi: true,
  },
  {
    id: 'consulting_room',
    label: 'Consulting Room',
    shortLabel: 'Clinic Room',
    description: 'Clean outpatient clinic & exam room',
    imageUrl: consultingRoomImg,
    swatchClass: 'from-amber-100 via-stone-100 to-teal-100',
    requiresAi: true,
  },
  {
    id: 'skills_lab',
    label: 'Skills Lab',
    shortLabel: 'Skills Lab',
    description: 'Nursing simulation & clinical training bay',
    imageUrl: skillsLabImg,
    swatchClass: 'from-sky-100 via-teal-100 to-emerald-100',
    requiresAi: true,
  },
] as const;

export const HOSPITAL_EQUIPMENT_PRESETS: readonly HospitalEquipmentDefinition[] =
  [
    {
      id: 'none',
      label: 'No Overlay',
      shortLabel: 'None',
      description: 'Clean frame without clinical overlays',
      swatchClass: 'from-slate-600/70 via-slate-700/70 to-slate-900/80',
    },
    {
      id: 'ecg_monitor',
      label: 'ECG Monitor',
      shortLabel: 'ECG Vitals',
      description: 'Live cardiac waveform & vitals HUD',
      swatchClass: 'from-emerald-950 via-teal-900 to-slate-950',
    },
    {
      id: 'stethoscope_frame',
      label: 'Stethoscope',
      shortLabel: 'Stethoscope',
      description: 'Minimalist clinical stethoscope frame',
      swatchClass: 'from-teal-800 via-slate-800 to-slate-950',
    },
    {
      id: 'xray_view',
      label: 'X-Ray View',
      shortLabel: 'X-Ray',
      description: 'Radiology lightbox tint & view markers',
      swatchClass: 'from-sky-900 via-cyan-950 to-slate-950',
    },
    {
      id: 'lab_scope',
      label: 'Lab Scope',
      shortLabel: 'Lab Scope',
      description: 'Optical microscope lens & reticle',
      swatchClass: 'from-indigo-950 via-slate-900 to-teal-950',
    },
    {
      id: 'study_rounds',
      label: 'Study Rounds',
      shortLabel: 'Rounds',
      description: 'Clinical rounds frame for teaching clips',
      swatchClass: 'from-teal-700 via-cyan-800 to-slate-900',
    },
  ] as const;

const SCENE_BY_ID = new Map<HospitalScenePreset, HospitalSceneDefinition>(
  HOSPITAL_SCENE_PRESETS.map((s) => [s.id, s]),
);

const EQUIPMENT_BY_ID = new Map<
  HospitalEquipmentPreset,
  HospitalEquipmentDefinition
>(HOSPITAL_EQUIPMENT_PRESETS.map((e) => [e.id, e]));

export function getHospitalSceneDefinition(
  id?: HospitalScenePreset | null,
): HospitalSceneDefinition {
  return (id && SCENE_BY_ID.get(id)) || HOSPITAL_SCENE_PRESETS[0];
}

export function getHospitalEquipmentDefinition(
  id?: HospitalEquipmentPreset | null,
): HospitalEquipmentDefinition {
  return (id && EQUIPMENT_BY_ID.get(id)) || HOSPITAL_EQUIPMENT_PRESETS[0];
}

// ---------------------------------------------------------------------------
// Lazy-loaded MediaPipe Selfie Segmentation (0 KB initial bundle impact)
// ---------------------------------------------------------------------------
const MEDIAPIPE_WASM_URLS = [
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm',
  'https://unpkg.com/@mediapipe/tasks-vision@1.5.0/wasm',
] as const;
const SELFIE_SEGMENTER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';

let videoSegmenterPromise: Promise<ImageSegmenter> | null = null;
let imageSegmenterPromise: Promise<ImageSegmenter> | null = null;

async function resolveVisionFileset(
  vision: typeof import('@mediapipe/tasks-vision'),
) {
  let lastErr: unknown;
  for (const url of MEDIAPIPE_WASM_URLS) {
    try {
      return await vision.FilesetResolver.forVisionTasks(url);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr ?? new Error('Unable to load vision WASM fileset.');
}

async function createPersonSegmenter(
  runningMode: 'VIDEO' | 'IMAGE',
): Promise<ImageSegmenter> {
  const vision = await import('@mediapipe/tasks-vision');
  const fileset = await resolveVisionFileset(vision);

  // Use WASM SIMD CPU delegate first: selfie_segmenter.tflite is only ~250 KB
  // and runs directly in CPU memory without mobile WebGL2 float-texture readback
  // bugs (which often return all-zero/NaN confidence masks on Android & iOS).
  try {
    return await vision.ImageSegmenter.createFromOptions(fileset, {
      baseOptions: {
        modelAssetPath: SELFIE_SEGMENTER_MODEL_URL,
        delegate: 'CPU',
      },
      runningMode,
      outputCategoryMask: true,
      outputConfidenceMasks: true,
    });
  } catch {
    return await vision.ImageSegmenter.createFromOptions(fileset, {
      baseOptions: {
        modelAssetPath: SELFIE_SEGMENTER_MODEL_URL,
        delegate: 'GPU',
      },
      runningMode,
      outputCategoryMask: true,
      outputConfidenceMasks: true,
    });
  }
}

export function getVideoPersonSegmenter(): Promise<ImageSegmenter> {
  if (!videoSegmenterPromise) {
    videoSegmenterPromise = createPersonSegmenter('VIDEO').catch((err) => {
      videoSegmenterPromise = null;
      throw err;
    });
  }
  return videoSegmenterPromise;
}

export function getImagePersonSegmenter(): Promise<ImageSegmenter> {
  if (!imageSegmenterPromise) {
    imageSegmenterPromise = createPersonSegmenter('IMAGE').catch((err) => {
      imageSegmenterPromise = null;
      throw err;
    });
  }
  return imageSegmenterPromise;
}

// ---------------------------------------------------------------------------
// Cached Hospital Scene Backdrop Image Loader
// ---------------------------------------------------------------------------
const backdropCache = new Map<
  HospitalScenePreset,
  Promise<HTMLImageElement | null>
>();

export function loadSceneBackdropImage(
  sceneId: HospitalScenePreset,
): Promise<HTMLImageElement | null> {
  const def = getHospitalSceneDefinition(sceneId);
  if (!def.imageUrl) return Promise.resolve(null);

  const existing = backdropCache.get(sceneId);
  if (existing) return existing;

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => {
      backdropCache.delete(sceneId);
      resolve(null);
    };
    img.src = def.imageUrl as string;
  });

  backdropCache.set(sceneId, promise);
  return promise;
}

// ---------------------------------------------------------------------------
// Reusable Zero-GC Canvas Compositor Buffers
// ---------------------------------------------------------------------------
export interface StudioCompositorBuffers {
  maskCanvas: HTMLCanvasElement;
  maskCtx: CanvasRenderingContext2D;
  maskImageData: ImageData | null;
  personCanvas: HTMLCanvasElement;
  personCtx: CanvasRenderingContext2D;
  bgCanvas: HTMLCanvasElement;
  bgCtx: CanvasRenderingContext2D;
  lastVideoTimestampMs: number;
}

export function createStudioCompositorBuffers(): StudioCompositorBuffers | null {
  if (typeof document === 'undefined') return null;
  const maskCanvas = document.createElement('canvas');
  const personCanvas = document.createElement('canvas');
  const bgCanvas = document.createElement('canvas');
  const maskCtx = maskCanvas.getContext('2d', { willReadFrequently: false });
  const personCtx = personCanvas.getContext('2d');
  const bgCtx = bgCanvas.getContext('2d');
  if (!maskCtx || !personCtx || !bgCtx) return null;

  return {
    maskCanvas,
    maskCtx,
    maskImageData: null,
    personCanvas,
    personCtx,
    bgCanvas,
    bgCtx,
    lastVideoTimestampMs: 0,
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function computeCoverCrop(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
): { sx: number; sy: number; sw: number; sh: number } {
  const srcAspect = srcW / srcH;
  const dstAspect = dstW / dstH;
  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;

  if (srcAspect > dstAspect) {
    sw = srcH * dstAspect;
    sx = (srcW - sw) * 0.5;
  } else {
    sh = srcW / dstAspect;
    sy = (srcH - sh) * 0.5;
  }
  return { sx, sy, sw, sh };
}

/**
 * Draws a video/image source into a destination rectangle using true object-cover
 * aspect-ratio cropping and optional horizontal mirroring (for selfie cameras).
 */
export function drawCoverSource(
  ctx: CanvasRenderingContext2D,
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement | ImageBitmap,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  mirror = false,
) {
  if (srcW <= 0 || srcH <= 0 || dstW <= 0 || dstH <= 0) return;

  const { sx, sy, sw, sh } = computeCoverCrop(srcW, srcH, dstW, dstH);

  ctx.save();
  if (mirror) {
    ctx.translate(dstW, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, dstW, dstH);
  ctx.restore();
}

/**
 * Draws the maskCanvas using the exact same proportional crop rectangle as the
 * source video/image frame so the cutout aligns pixel-for-pixel with the user's
 * face regardless of mask resolution (e.g. 256x256 vs 9:16 portrait camera).
 */
function drawAlignedMask(
  ctx: CanvasRenderingContext2D,
  maskCanvas: HTMLCanvasElement,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  mirror = false,
) {
  const maskW = maskCanvas.width;
  const maskH = maskCanvas.height;
  if (maskW <= 0 || maskH <= 0 || srcW <= 0 || srcH <= 0) return;

  const { sx, sy, sw, sh } = computeCoverCrop(srcW, srcH, dstW, dstH);
  const mx = (sx / srcW) * maskW;
  const my = (sy / srcH) * maskH;
  const mw = (sw / srcW) * maskW;
  const mh = (sh / srcH) * maskH;

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (mirror) {
    ctx.translate(dstW, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(maskCanvas, mx, my, mw, mh, 0, 0, dstW, dstH);
  ctx.restore();
}

/**
 * Writes MediaPipe person confidence Float32Array into an alpha mask canvas.
 * Returns false if the buffer is corrupted (all zeros / NaN) so we never erase
 * the user's face into an empty backdrop.
 */
function writeConfidenceMaskToCanvas(
  buffers: StudioCompositorBuffers,
  confidence: Float32Array,
  maskW: number,
  maskH: number,
  invert: boolean,
): boolean {
  if (maskW <= 0 || maskH <= 0 || confidence.length === 0) return false;

  if (buffers.maskCanvas.width !== maskW || buffers.maskCanvas.height !== maskH) {
    buffers.maskCanvas.width = maskW;
    buffers.maskCanvas.height = maskH;
    buffers.maskImageData = buffers.maskCtx.createImageData(maskW, maskH);
  }
  if (!buffers.maskImageData) {
    buffers.maskImageData = buffers.maskCtx.createImageData(maskW, maskH);
  }

  const data = buffers.maskImageData.data;
  const len = Math.min(confidence.length, maskW * maskH);
  let hasAnyNonZeroSignal = false;
  let validCount = 0;

  for (let i = 0; i < len; i++) {
    const raw = confidence[i];
    if (!Number.isFinite(raw)) {
      const p = i * 4;
      data[p] = 255;
      data[p + 1] = 255;
      data[p + 2] = 255;
      data[p + 3] = 255;
      continue;
    }
    validCount++;
    if (raw > 0.0001) {
      hasAnyNonZeroSignal = true;
    }
    const personProb = invert ? 1 - raw : raw;
    // Generous lower threshold keeps faces, darker skin tones, hair, and white
    // lab coats solid even in dim wards/rooms while cleanly removing background.
    const alpha = Math.round(smoothstep(0.18, 0.52, personProb) * 255);
    const p = i * 4;
    data[p] = 255;
    data[p + 1] = 255;
    data[p + 2] = 255;
    data[p + 3] = alpha;
  }

  if (validCount === 0 || !hasAnyNonZeroSignal) {
    return false;
  }

  buffers.maskCtx.putImageData(buffers.maskImageData, 0, 0);
  return true;
}

/**
 * Fallback writer using categoryMask (Uint8Array) when confidenceMasks are
 * unavailable or zeroed out on a particular browser/device.
 */
function writeCategoryMaskToCanvas(
  buffers: StudioCompositorBuffers,
  categories: Uint8Array,
  maskW: number,
  maskH: number,
  personCategory: number,
): boolean {
  if (maskW <= 0 || maskH <= 0 || categories.length === 0) return false;

  if (buffers.maskCanvas.width !== maskW || buffers.maskCanvas.height !== maskH) {
    buffers.maskCanvas.width = maskW;
    buffers.maskCanvas.height = maskH;
    buffers.maskImageData = buffers.maskCtx.createImageData(maskW, maskH);
  }
  if (!buffers.maskImageData) {
    buffers.maskImageData = buffers.maskCtx.createImageData(maskW, maskH);
  }

  const data = buffers.maskImageData.data;
  const len = Math.min(categories.length, maskW * maskH);
  let personPixels = 0;

  for (let i = 0; i < len; i++) {
    const isPerson =
      personCategory === 0 ? categories[i] === 0 : categories[i] !== 0;
    if (isPerson) personPixels++;
    const p = i * 4;
    data[p] = 255;
    data[p + 1] = 255;
    data[p + 2] = 255;
    data[p + 3] = isPerson ? 255 : 0;
  }

  if (personPixels === 0) return false;
  buffers.maskCtx.putImageData(buffers.maskImageData, 0, 0);
  return true;
}

// ---------------------------------------------------------------------------
// Hospital Equipment & Clinical Diagnostic Overlays (Crisp Canvas 2D)
// ---------------------------------------------------------------------------
function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * Generates a realistic PQRST cardiac cycle height (-1..1) for phase t in [0, 1).
 */
function sampleEcgWaveform(t: number): number {
  const p = ((t % 1) + 1) % 1;
  // P wave
  if (p > 0.1 && p < 0.2) {
    return 0.16 * Math.sin(((p - 0.1) / 0.1) * Math.PI);
  }
  // Q dip
  if (p >= 0.26 && p < 0.29) {
    return -0.22 * Math.sin(((p - 0.26) / 0.03) * Math.PI);
  }
  // R sharp peak
  if (p >= 0.29 && p < 0.34) {
    return 1.0 * Math.sin(((p - 0.29) / 0.05) * Math.PI);
  }
  // S dip
  if (p >= 0.34 && p < 0.38) {
    return -0.34 * Math.sin(((p - 0.34) / 0.04) * Math.PI);
  }
  // T wave
  if (p >= 0.5 && p < 0.66) {
    return 0.3 * Math.sin(((p - 0.5) / 0.16) * Math.PI);
  }
  return 0;
}

export function drawEquipmentOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  preset: HospitalEquipmentPreset,
  timeMs = 0,
) {
  if (preset === 'none' || w <= 0 || h <= 0) return;

  const minDim = Math.min(w, h);
  const scale = minDim / 720;
  const pad = Math.round(24 * scale);

  ctx.save();

  if (preset === 'ecg_monitor') {
    // Subtle dark clinical monitor bezel vignette
    const vig = ctx.createRadialGradient(
      w * 0.5,
      h * 0.48,
      minDim * 0.34,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.72,
    );
    vig.addColorStop(0, 'rgba(2, 24, 22, 0)');
    vig.addColorStop(1, 'rgba(2, 20, 18, 0.45)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    // Subtle corner brackets
    const bLen = Math.round(26 * scale);
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.72)';
    ctx.lineWidth = Math.max(1.5, 2.5 * scale);
    const topY = Math.round(h * 0.13);
    const botY = Math.round(h * 0.79);
    const leftX = pad;
    const rightX = w - pad;

    const corners: [number, number, number, number][] = [
      [leftX, topY, 1, 1],
      [rightX, topY, -1, 1],
      [leftX, botY, 1, -1],
      [rightX, botY, -1, -1],
    ];
    for (const [cx, cy, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx + dx * bLen, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + dy * bLen);
      ctx.stroke();
    }

    // Compact translucent vitals readout card (top-left, clear of top bar)
    const cardW = Math.round(204 * scale);
    const cardH = Math.round(86 * scale);
    const cardX = leftX + Math.round(10 * scale);
    const cardY = topY + Math.round(10 * scale);

    drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 12 * scale);
    ctx.fillStyle = 'rgba(3, 18, 17, 0.56)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.4)';
    ctx.lineWidth = Math.max(1, 1.5 * scale);
    ctx.stroke();

    // Heartbeat pulse dot
    const beatPhase = (timeMs / 820) % 1;
    const pulseAlpha = beatPhase < 0.22 ? 1 : 0.45;
    ctx.fillStyle = `rgba(52, 211, 153, ${pulseAlpha})`;
    ctx.beginPath();
    ctx.arc(
      cardX + 16 * scale,
      cardY + 20 * scale,
      4.5 * scale,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    ctx.font = `700 ${Math.round(12 * scale)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = 'rgba(167, 243, 208, 0.9)';
    ctx.fillText('LEAD II · VITALS', cardX + 28 * scale, cardY + 24 * scale);

    // Tabular vital numbers
    const hrVal = 74 + Math.round(Math.sin(timeMs / 2400) * 2);
    ctx.font = `700 ${Math.round(28 * scale)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = '#34d399';
    ctx.fillText(`${hrVal}`, cardX + 16 * scale, cardY + 62 * scale);
    ctx.font = `600 ${Math.round(11 * scale)}px ui-sans-serif, system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(167, 243, 208, 0.78)';
    ctx.fillText('BPM', cardX + 60 * scale, cardY + 62 * scale);

    ctx.font = `700 ${Math.round(22 * scale)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('99%', cardX + 114 * scale, cardY + 56 * scale);
    ctx.font = `600 ${Math.round(10 * scale)}px ui-sans-serif, system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(186, 230, 253, 0.8)';
    ctx.fillText('SpO2 · RR 16', cardX + 114 * scale, cardY + 72 * scale);

    // Animated ECG PQRST waveform band near bottom (above bottom controls)
    const waveLeft = leftX + Math.round(14 * scale);
    const waveRight = rightX - Math.round(14 * scale);
    const waveW = waveRight - waveLeft;
    const waveMidY = botY - Math.round(28 * scale);
    const amp = Math.round(26 * scale);
    const cycles = 2.6;
    const scrollPhase = (timeMs / 1800) % 1;

    // Subtle baseline grid line
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.18)';
    ctx.lineWidth = Math.max(1, 1 * scale);
    ctx.beginPath();
    ctx.moveTo(waveLeft, waveMidY);
    ctx.lineTo(waveRight, waveMidY);
    ctx.stroke();

    // Glowing ECG line
    ctx.shadowColor = 'rgba(16, 185, 129, 0.85)';
    ctx.shadowBlur = 10 * scale;
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = Math.max(1.8, 2.8 * scale);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    const steps = 110;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const x = waveLeft + u * waveW;
      const y = waveMidY - sampleEcgWaveform(u * cycles - scrollPhase) * amp;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
  } else if (preset === 'stethoscope_frame') {
    // Clean clinical border inset
    const insetX = pad;
    const insetTop = Math.round(h * 0.12);
    const insetH = Math.round(h * 0.68);
    const insetW = w - insetX * 2;

    drawRoundedRectPath(ctx, insetX, insetTop, insetW, insetH, 24 * scale);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.lineWidth = Math.max(1.5, 2 * scale);
    ctx.stroke();

    // Crisp vector stethoscope tubing & chestpiece emblem in bottom-right inside frame
    const chestX = insetX + insetW - Math.round(52 * scale);
    const chestY = insetTop + insetH - Math.round(48 * scale);
    const rOuter = 24 * scale;

    // Soft glass backdrop behind chestpiece
    ctx.fillStyle = 'rgba(13, 148, 136, 0.28)';
    ctx.beginPath();
    ctx.arc(chestX, chestY, rOuter + 6 * scale, 0, Math.PI * 2);
    ctx.fill();

    // Flowing stethoscope tube curve along lower-right corner
    ctx.strokeStyle = 'rgba(204, 251, 241, 0.88)';
    ctx.lineWidth = Math.max(3, 5 * scale);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(chestX - rOuter, chestY);
    ctx.bezierCurveTo(
      chestX - 66 * scale,
      chestY + 2 * scale,
      chestX - 88 * scale,
      chestY - 46 * scale,
      chestX - 58 * scale,
      chestY - 82 * scale,
    );
    ctx.stroke();

    // Binaural Y-fork + earpieces
    ctx.lineWidth = Math.max(2, 3.2 * scale);
    ctx.beginPath();
    ctx.moveTo(chestX - 58 * scale, chestY - 82 * scale);
    ctx.quadraticCurveTo(
      chestX - 74 * scale,
      chestY - 104 * scale,
      chestX - 64 * scale,
      chestY - 122 * scale,
    );
    ctx.moveTo(chestX - 58 * scale, chestY - 82 * scale);
    ctx.quadraticCurveTo(
      chestX - 38 * scale,
      chestY - 102 * scale,
      chestX - 42 * scale,
      chestY - 122 * scale,
    );
    ctx.stroke();

    // Eartips
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(chestX - 64 * scale, chestY - 124 * scale, 4 * scale, 0, Math.PI * 2);
    ctx.arc(chestX - 42 * scale, chestY - 124 * scale, 4 * scale, 0, Math.PI * 2);
    ctx.fill();

    // Chestpiece diaphragm
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(2, 3.2 * scale);
    ctx.beginPath();
    ctx.arc(chestX, chestY, rOuter, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(94, 234, 212, 0.9)';
    ctx.lineWidth = Math.max(1.5, 2 * scale);
    ctx.beginPath();
    ctx.arc(chestX, chestY, rOuter * 0.56, 0, Math.PI * 2);
    ctx.stroke();

    // Clean clinical tag bottom-left inside frame
    const tagX = insetX + Math.round(16 * scale);
    const tagY = insetTop + insetH - Math.round(40 * scale);
    const tagW = Math.round(186 * scale);
    const tagH = Math.round(28 * scale);
    drawRoundedRectPath(ctx, tagX, tagY, tagW, tagH, 8 * scale);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.52)';
    ctx.fill();
    ctx.font = `700 ${Math.round(11 * scale)}px ui-sans-serif, system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(240, 253, 250, 0.95)';
    ctx.fillText('CLINICAL ROUNDS · STETHOSCOPE', tagX + 10 * scale, tagY + 18 * scale);
  } else if (preset === 'xray_view') {
    // Diagnostic radiology cool cyan-slate tone wash
    ctx.save();
    ctx.globalCompositeOperation = 'color';
    ctx.fillStyle = 'rgba(14, 116, 144, 0.58)';
    ctx.fillRect(0, 0, w, h);
    ctx.restore();

    ctx.fillStyle = 'rgba(6, 26, 42, 0.18)';
    ctx.fillRect(0, 0, w, h);

    // Subtle radiology ruler calibration ticks along right edge
    const tickX = w - pad;
    const tickTop = Math.round(h * 0.24);
    const tickBot = Math.round(h * 0.68);
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.72)';
    ctx.lineWidth = Math.max(1.2, 1.8 * scale);
    ctx.beginPath();
    ctx.moveTo(tickX, tickTop);
    ctx.lineTo(tickX, tickBot);
    const numTicks = 12;
    for (let i = 0; i <= numTicks; i++) {
      const y = tickTop + (i / numTicks) * (tickBot - tickTop);
      const len = i % 3 === 0 ? 14 * scale : 7 * scale;
      ctx.moveTo(tickX - len, y);
      ctx.lineTo(tickX, y);
    }
    ctx.stroke();

    // Radiology view marker (top-left)
    const labelX = pad + 4 * scale;
    const labelY = Math.round(h * 0.15);
    ctx.font = `700 ${Math.round(13 * scale)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = 'rgba(224, 242, 254, 0.92)';
    ctx.fillText('AP VIEW · RADIOLOGY', labelX, labelY);
    ctx.font = `600 ${Math.round(11 * scale)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = 'rgba(125, 211, 252, 0.85)';
    ctx.fillText('120 kVp · 2.5 mAs · R', labelX, labelY + 18 * scale);

    // Crisp white R marker badge on left mid-top
    drawRoundedRectPath(ctx, labelX, labelY + 28 * scale, 26 * scale, 26 * scale, 4 * scale);
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.82)';
    ctx.lineWidth = Math.max(1.2, 1.8 * scale);
    ctx.stroke();
    ctx.font = `800 ${Math.round(14 * scale)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = 'rgba(224, 242, 254, 0.95)';
    ctx.fillText('R', labelX + 8 * scale, labelY + 46 * scale);
  } else if (preset === 'lab_scope') {
    // Optical microscope circular aperture vignette
    const cx = w * 0.5;
    const cy = h * 0.46;
    const radius = Math.min(w * 0.44, h * 0.34);

    // Dark lens surround outside the circular optical field
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.arc(cx, cy, radius, 0, Math.PI * 2, true);
    ctx.fillStyle = 'rgba(4, 10, 18, 0.62)';
    ctx.fill('evenodd');
    ctx.restore();

    // Crisp optical ring + subtle teal chromatic rim
    ctx.strokeStyle = 'rgba(153, 246, 228, 0.72)';
    ctx.lineWidth = Math.max(1.8, 2.6 * scale);
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = Math.max(1, 1.4 * scale);
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 7 * scale, 0, Math.PI * 2);
    ctx.stroke();

    // Fine reticle crosshair ticks on the perimeter
    ctx.strokeStyle = 'rgba(240, 253, 250, 0.65)';
    ctx.lineWidth = Math.max(1.2, 1.6 * scale);
    const tickIn = 14 * scale;
    ctx.beginPath();
    // Top, Bottom, Left, Right ticks
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx, cy - radius + tickIn);
    ctx.moveTo(cx, cy + radius);
    ctx.lineTo(cx, cy + radius - tickIn);
    ctx.moveTo(cx - radius, cy);
    ctx.lineTo(cx - radius + tickIn, cy);
    ctx.moveTo(cx + radius, cy);
    ctx.lineTo(cx + radius - tickIn, cy);
    ctx.stroke();

    // Center subtle micro-dot
    ctx.strokeStyle = 'rgba(94, 234, 212, 0.45)';
    ctx.beginPath();
    ctx.arc(cx, cy, 12 * scale, 0, Math.PI * 2);
    ctx.stroke();

    // Magnification caption below aperture
    ctx.font = `700 ${Math.round(12 * scale)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = 'rgba(204, 251, 241, 0.9)';
    ctx.textAlign = 'center';
    ctx.fillText('LAB SCOPE · 40× OPTICAL', cx, cy + radius + 24 * scale);
    ctx.textAlign = 'start';
  } else if (preset === 'study_rounds') {
    // Clean translucent clinical teaching frame
    const insetX = pad;
    const insetTop = Math.round(h * 0.13);
    const insetH = Math.round(h * 0.66);
    const insetW = w - insetX * 2;

    drawRoundedRectPath(ctx, insetX, insetTop, insetW, insetH, 20 * scale);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = Math.max(1.5, 2 * scale);
    ctx.stroke();

    // Top-left compact badge with clean medical cross icon
    const badgeX = insetX + Math.round(14 * scale);
    const badgeY = insetTop + Math.round(14 * scale);
    const badgeW = Math.round(176 * scale);
    const badgeH = Math.round(32 * scale);

    drawRoundedRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 10 * scale);
    ctx.fillStyle = 'rgba(13, 148, 136, 0.72)';
    ctx.fill();

    // White medical cross
    const crossCx = badgeX + 18 * scale;
    const crossCy = badgeY + badgeH * 0.5;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(crossCx - 6 * scale, crossCy - 2 * scale, 12 * scale, 4 * scale);
    ctx.fillRect(crossCx - 2 * scale, crossCy - 6 * scale, 4 * scale, 12 * scale);

    ctx.font = `700 ${Math.round(12 * scale)}px ui-sans-serif, system-ui, sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('SKILLS & ROUNDS', badgeX + 34 * scale, badgeY + 20 * scale);
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Core Frame Compositor (Live Video OR Still Image)
// ---------------------------------------------------------------------------
export interface CompositeStudioFrameParams {
  outputCanvas: HTMLCanvasElement;
  source: HTMLVideoElement | HTMLImageElement | ImageBitmap;
  srcW: number;
  srcH: number;
  mirror?: boolean;
  tone: ReelFilterPreset;
  scene: HospitalScenePreset;
  equipment: HospitalEquipmentPreset;
  segmenter?: ImageSegmenter | null;
  backdropImage?: HTMLImageElement | null;
  buffers: StudioCompositorBuffers;
  isVideoSource: boolean;
  timeMs?: number;
}

export function compositeStudioFrame({
  outputCanvas,
  source,
  srcW,
  srcH,
  mirror = false,
  tone,
  scene,
  equipment,
  segmenter,
  backdropImage,
  buffers,
  isVideoSource,
  timeMs = 0,
}: CompositeStudioFrameParams) {
  const ctx = outputCanvas.getContext('2d');
  if (!ctx) return;

  const w = outputCanvas.width;
  const h = outputCanvas.height;
  if (w <= 0 || h <= 0 || srcW <= 0 || srcH <= 0) return;

  const toneCss = getReelFilterCss(normalizeReelFilterPreset(tone));
  const supportsFilter = typeof ctx.filter === 'string';

  // Run person segmentation only when a hospital scene or soft blur is active
  let hasMask = false;
  if (scene !== 'none' && segmenter) {
    let result: ReturnType<ImageSegmenter['segment']> | undefined;
    try {
      if (isVideoSource && source instanceof HTMLVideoElement) {
        const now = Math.max(
          performance.now(),
          buffers.lastVideoTimestampMs + 1,
        );
        buffers.lastVideoTimestampMs = now;
        result = segmenter.segmentForVideo(source, now);
      } else {
        result = segmenter.segment(
          source as HTMLImageElement | ImageBitmap | HTMLVideoElement,
        );
      }

      const labels = (segmenter.getLabels?.() || []).map((l) =>
        l.trim().toLowerCase(),
      );
      const masks = result.confidenceMasks;

      if (masks && masks.length > 0) {
        let targetMask = masks[0];
        let invert = false;

        if (masks.length >= 2) {
          const personIdx = labels.findIndex(
            (l) =>
              l.includes('selfie') ||
              l.includes('person') ||
              l.includes('human'),
          );
          const bgIdx = labels.findIndex((l) => l.includes('background'));
          if (personIdx >= 0 && masks[personIdx]) {
            targetMask = masks[personIdx];
            invert = false;
          } else if (bgIdx >= 0 && masks[bgIdx]) {
            targetMask = masks[bgIdx];
            invert = true;
          } else {
            // Standard 2-class output: index 0 = background, index 1 = person
            targetMask = masks[1];
            invert = false;
          }
        } else {
          // Single-channel model (e.g. selfie_segmenter.tflite -> labels = ['selfie'])
          const label0 = labels[0] || '';
          invert = label0.includes('background');
        }

        const conf = targetMask.getAsFloat32Array();
        hasMask = writeConfidenceMaskToCanvas(
          buffers,
          conf,
          targetMask.width,
          targetMask.height,
          invert,
        );
      }

      // Fallback to categoryMask if confidenceMasks were empty/zeroed
      if (!hasMask && result.categoryMask) {
        const cat = result.categoryMask.getAsUint8Array();
        const label0 = labels[0] || '';
        const personCategory =
          label0.includes('selfie') || label0.includes('person') ? 0 : 1;
        hasMask = writeCategoryMaskToCanvas(
          buffers,
          cat,
          result.categoryMask.width,
          result.categoryMask.height,
          personCategory,
        );
      }
    } catch {
      hasMask = false;
    } finally {
      try {
        result?.close();
      } catch {
        // ignore cleanup error
      }
    }
  }

  if (scene !== 'none' && hasMask) {
    // 1. Draw the backdrop onto outputCanvas
    ctx.save();
    if (scene === 'soft_blur') {
      if (supportsFilter) {
        ctx.filter = toneCss ? `${toneCss} blur(14px)` : 'blur(14px)';
      }
      drawCoverSource(ctx, source, srcW, srcH, w, h, mirror);
    } else if (backdropImage && backdropImage.naturalWidth > 0) {
      if (supportsFilter) {
        ctx.filter = toneCss ? `${toneCss} blur(2px)` : 'blur(2px)';
      }
      drawCoverSource(
        ctx,
        backdropImage,
        backdropImage.naturalWidth,
        backdropImage.naturalHeight,
        w,
        h,
        false,
      );
    } else {
      // Fallback soft clinical backdrop gradient while backdrop decodes
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#0f2933');
      grad.addColorStop(1, '#1e3a44');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();

    // 2. Render person layer onto personCanvas and cut out using pixel-aligned mask
    if (buffers.personCanvas.width !== w || buffers.personCanvas.height !== h) {
      buffers.personCanvas.width = w;
      buffers.personCanvas.height = h;
    }
    const pCtx = buffers.personCtx;
    pCtx.save();
    pCtx.clearRect(0, 0, w, h);
    pCtx.globalCompositeOperation = 'source-over';
    pCtx.filter = 'none';
    if (toneCss && typeof pCtx.filter === 'string') {
      pCtx.filter = toneCss;
    }
    drawCoverSource(pCtx, source, srcW, srcH, w, h, mirror);

    // Apply person alpha mask cleanly (no ctx.filter during destination-in so
    // iOS Safari & Android WebKit never blank out the person cutout!)
    pCtx.filter = 'none';
    pCtx.globalCompositeOperation = 'destination-in';
    drawAlignedMask(pCtx, buffers.maskCanvas, srcW, srcH, w, h, mirror);
    pCtx.restore();

    // 3. Composite masked person cleanly over the hospital backdrop
    ctx.drawImage(buffers.personCanvas, 0, 0, w, h);
  } else {
    // Direct draw (no AI scene active, or model still loading)
    ctx.save();
    if (toneCss && supportsFilter) {
      ctx.filter = toneCss;
    }
    drawCoverSource(ctx, source, srcW, srcH, w, h, mirror);
    ctx.restore();
  }

  // 4. Draw hospital equipment overlay on top
  if (equipment !== 'none') {
    drawEquipmentOverlay(ctx, w, h, equipment, timeMs);
  }
}

// ---------------------------------------------------------------------------
// Still Photo Compositing & Lightweight KB Compression
// ---------------------------------------------------------------------------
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

async function decodeBlobAsImage(
  blob: Blob,
): Promise<{ img: HTMLImageElement; cleanup: () => void }> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode photo.'));
      el.src = url;
    });
    return { img, cleanup: () => URL.revokeObjectURL(url) };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

function stripExtension(name: string): string {
  const base = name.replace(/\.[^.]+$/, '').trim();
  return base || 'diadikasia-photo';
}

/**
 * Renders a photo with any combination of Tone + AI Hospital Scene + Hospital
 * Equipment overlay, strips EXIF/GPS metadata, and compresses to lightweight KB
 * WebP (or JPEG fallback).
 */
export async function renderPhotoWithStudioEffects(
  source: Blob | File,
  options: {
    tone: ReelFilterPreset;
    scene: HospitalScenePreset;
    equipment: HospitalEquipmentPreset;
    maxDimension?: number;
    quality?: number;
    fileName?: string;
  },
): Promise<CompressedPhotoResult> {
  const maxDim = options.maxDimension ?? MAX_COMPRESSED_PHOTO_DIM;
  const quality = options.quality ?? 0.8;
  const originalBytes = source.size;

  const buffers = createStudioCompositorBuffers();
  if (!buffers) {
    throw new Error('Unable to initialize studio image compositor.');
  }

  const { img, cleanup } = await decodeBlobAsImage(source);
  try {
    const srcW = img.naturalWidth || img.width || 720;
    const srcH = img.naturalHeight || img.height || 1280;
    const scale = Math.min(1, maxDim / Math.max(srcW, srcH, 1));
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;

    let segmenter: ImageSegmenter | null = null;
    let backdropImage: HTMLImageElement | null = null;
    if (options.scene !== 'none') {
      const [seg, bg] = await Promise.all([
        getImagePersonSegmenter().catch(() => null),
        loadSceneBackdropImage(options.scene).catch(() => null),
      ]);
      segmenter = seg;
      backdropImage = bg;
    }

    compositeStudioFrame({
      outputCanvas: canvas,
      source: img,
      srcW,
      srcH,
      mirror: false,
      tone: options.tone,
      scene: options.scene,
      equipment: options.equipment,
      segmenter,
      backdropImage,
      buffers,
      isVideoSource: false,
      timeMs: 320,
    });

    // Prefer WebP (~30-45% smaller KB payloads); fall back cleanly to JPEG
    let blob = await canvasToBlobAsync(canvas, 'image/webp', quality);
    let mimeType = 'image/webp';
    let ext: 'webp' | 'jpg' = 'webp';

    if (!blob || blob.type !== 'image/webp') {
      blob = await canvasToBlobAsync(canvas, 'image/jpeg', quality);
      mimeType = 'image/jpeg';
      ext = 'jpg';
    }

    if (blob && blob.size > TARGET_SOFT_PHOTO_BYTES) {
      const tighter = await canvasToBlobAsync(
        canvas,
        mimeType,
        Math.max(0.62, quality - 0.14),
      );
      if (tighter && tighter.size < blob.size) {
        blob = tighter;
      }
    }

    if (!blob) {
      throw new Error('Unable to compress photo on this device.');
    }

    const rawName =
      options.fileName ||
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
    cleanup();
  }
}
