import { isSupabaseConfigured, supabase } from '../lib/supabase';

export const AVATAR_BUCKET = 'reel-media';
export const MAX_AVATAR_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB raw upload limit

const ALLOWED_AVATAR_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const ALLOWED_AVATAR_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp']);

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const uploadedAvatarByUserId = new Map<string, string>();
const removedAvatarUserIds = new Set<string>();
const failedAvatarUrls = new Set<string>();
const listeners = new Set<() => void>();

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeAvatarRegistry(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isValidAvatarUserId(
  userId: string | null | undefined,
): userId is string {
  return typeof userId === 'string' && UUID_REGEX.test(userId.trim());
}

export function isSafeAvatarUrl(
  url: string | null | undefined,
): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (
    trimmed.startsWith('data:image/jpeg;base64,') ||
    trimmed.startsWith('data:image/png;base64,') ||
    trimmed.startsWith('data:image/webp;base64,')
  ) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getAvatarStoragePath(userId: string): string {
  return `${userId}/avatar.jpg`;
}

export function getDeterministicSupabaseAvatarUrl(
  userId: string | null | undefined,
): string | undefined {
  if (!isSupabaseConfigured || !supabase || !isValidAvatarUserId(userId)) {
    return undefined;
  }
  const { data } = supabase.storage
    .from(AVATAR_BUCKET)
    .getPublicUrl(getAvatarStoragePath(userId));
  return data?.publicUrl || undefined;
}

export function resolveAvatarUrl(params: {
  userId?: string;
  avatarUrl?: string;
}): string | undefined {
  const { userId, avatarUrl } = params;

  if (userId && removedAvatarUserIds.has(userId)) {
    return undefined;
  }

  if (userId) {
    const override = uploadedAvatarByUserId.get(userId);
    if (override && isSafeAvatarUrl(override) && !failedAvatarUrls.has(override)) {
      return override;
    }
  }

  if (avatarUrl && isSafeAvatarUrl(avatarUrl) && !failedAvatarUrls.has(avatarUrl)) {
    return avatarUrl;
  }

  if (userId) {
    const deterministic = getDeterministicSupabaseAvatarUrl(userId);
    if (
      deterministic &&
      isSafeAvatarUrl(deterministic) &&
      !failedAvatarUrls.has(deterministic)
    ) {
      return deterministic;
    }
  }

  return undefined;
}

export function markAvatarUploaded(userId: string, url: string): void {
  removedAvatarUserIds.delete(userId);
  const deterministic = getDeterministicSupabaseAvatarUrl(userId);
  if (deterministic) {
    failedAvatarUrls.delete(deterministic);
  }
  failedAvatarUrls.delete(url);
  uploadedAvatarByUserId.set(userId, url);
  notifyListeners();
}

export function markAvatarRemoved(userId: string): void {
  uploadedAvatarByUserId.delete(userId);
  removedAvatarUserIds.add(userId);
  const deterministic = getDeterministicSupabaseAvatarUrl(userId);
  if (deterministic) {
    failedAvatarUrls.add(deterministic);
  }
  notifyListeners();
}

export function markAvatarUrlFailed(url: string): void {
  if (!url) return;
  if (!failedAvatarUrls.has(url)) {
    failedAvatarUrls.add(url);
    notifyListeners();
  }
}

export function validateAvatarFile(file: File): string | null {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const mime = (file.type || '').toLowerCase();

  if (!ALLOWED_AVATAR_MIMES.has(mime) || !ALLOWED_AVATAR_EXTS.has(ext)) {
    return 'Please choose a JPG, PNG, or WebP photo.';
  }
  if (file.size <= 0) {
    return 'Selected image file is empty.';
  }
  if (file.size > MAX_AVATAR_UPLOAD_BYTES) {
    return 'Profile photo must be under 5 MB.';
  }
  return null;
}

/**
 * Center-crops and re-encodes the selected image to a 320x320 JPEG.
 * Re-encoding through canvas keeps uploads lightweight and strips EXIF metadata.
 */
export async function processAvatarImage(
  file: File,
): Promise<{ blob: Blob; dataUrl: string }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Unable to read image file.'));
      el.src = objectUrl;
    });

    const targetSize = 320;
    const canvas = document.createElement('canvas');
    canvas.width = targetSize;
    canvas.height = targetSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Unable to process image in this browser.');
    }

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    const side = Math.min(srcW, srcH);
    const sx = Math.max(0, Math.floor((srcW - side) / 2));
    const sy = Math.max(0, Math.floor((srcH - side) / 2));

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetSize, targetSize);
    ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => {
          if (b) resolve(b);
          else reject(new Error('Failed to compress profile photo.'));
        },
        'image/jpeg',
        0.86,
      );
    });

    const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
    return { blob, dataUrl };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
