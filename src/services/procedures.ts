import {
  isSupabaseConfigured,
  supabase,
  supabaseConfigError,
} from '../lib/supabase';
import type {
  CommentItem,
  Discipline,
  ProcedureVideo,
  Region,
  RegionFilter,
} from '../types';

import { extractVideoThumbnail } from '../utils/videoThumbnail';
import { decodeOrganizationAndCredit } from '../utils/videoCredit';
import { resolveExternalVideoEmbed } from '../utils/externalVideo';

export const PROCEDURE_VIDEO_BUCKET = 'procedures-public';
export const SUBMISSION_THUMBNAIL_BUCKET = 'procedure-submission-thumbnails';
export const PROCEDURE_THUMBNAIL_BUCKET = 'procedure-thumbnails';

export interface ProcedureFilterParams {
  discipline?: Discipline;
  region?: RegionFilter;
  category?: string;
  searchQuery?: string;
}

interface ProcedureRow {
  id: number;
  submission_id?: number | null;
  author_id?: string | null;
  discipline: Discipline;
  category: string;
  title: string;
  description?: string | null;
  instructor_display: string;
  organization: string;
  region: Region;
  duration: string;
  steps: unknown;
  hue: number;
  storage_path: string | null;
  external_video_url: string | null;
  video_provider?: string | null;
  external_video_id?: string | null;
  thumbnail_path?: string | null;
  is_published?: boolean | null;
  taken_down_at?: string | null;
  taken_down_by?: string | null;
  takedown_reason?: string | null;
  views_count: number;
  likes_count: number;
  created_at: string;
}

const PROCEDURE_SELECT_COLUMNS_BASE =
  'id, submission_id, author_id, discipline, category, title, instructor_display, organization, region, duration, steps, hue, storage_path, external_video_url, views_count, likes_count, created_at' as const;

const PROCEDURE_SELECT_COLUMNS_WITH_THUMB =
  'id, submission_id, author_id, discipline, category, title, instructor_display, organization, region, duration, steps, hue, storage_path, external_video_url, thumbnail_path, views_count, likes_count, created_at' as const;

const PROCEDURE_SELECT_COLUMNS_FULL =
  'id, submission_id, author_id, discipline, category, title, description, instructor_display, organization, region, duration, steps, hue, storage_path, external_video_url, video_provider, external_video_id, thumbnail_path, views_count, likes_count, created_at' as const;

const PROCEDURE_SELECT_COLUMNS_LIFECYCLE =
  'id, submission_id, author_id, discipline, category, title, description, instructor_display, organization, region, duration, steps, hue, storage_path, external_video_url, video_provider, external_video_id, thumbnail_path, is_published, taken_down_at, taken_down_by, takedown_reason, views_count, likes_count, created_at' as const;

type ProcedureSchemaTier = 'lifecycle' | 'full' | 'thumb' | 'base';

let procedureSchemaTier: ProcedureSchemaTier = 'lifecycle';

export function isMissingColumnError(
  rawError: unknown,
  columnNames: string[],
): boolean {
  const code =
    typeof rawError === 'object' &&
    rawError !== null &&
    'code' in rawError &&
    typeof (rawError as { code?: unknown }).code === 'string'
      ? (rawError as { code: string }).code
      : '';
  const msg =
    typeof rawError === 'object' &&
    rawError !== null &&
    'message' in rawError &&
    typeof (rawError as { message?: unknown }).message === 'string'
      ? (rawError as { message: string }).message.toLowerCase()
      : '';
  if (code === '42703' || code === 'PGRST204') {
    return columnNames.some((col) => msg.includes(col.toLowerCase())) || msg === '';
  }
  return (
    columnNames.some((col) => msg.includes(col.toLowerCase())) &&
    (msg.includes('does not exist') ||
      msg.includes('could not find') ||
      msg.includes('schema cache'))
  );
}

export function isMissingThumbnailColumnError(rawError: unknown): boolean {
  return isMissingColumnError(rawError, ['thumbnail_path']);
}

export function isMissingExternalMetadataColumnError(rawError: unknown): boolean {
  return isMissingColumnError(rawError, [
    'description',
    'video_provider',
    'external_video_id',
  ]);
}

export function isMissingLifecycleColumnError(rawError: unknown): boolean {
  return isMissingColumnError(rawError, [
    'is_published',
    'taken_down_at',
    'taken_down_by',
    'takedown_reason',
  ]);
}

function getProcedureSelectColumns(tier: ProcedureSchemaTier): string {
  if (tier === 'lifecycle') return PROCEDURE_SELECT_COLUMNS_LIFECYCLE;
  if (tier === 'full') return PROCEDURE_SELECT_COLUMNS_FULL;
  if (tier === 'thumb') return PROCEDURE_SELECT_COLUMNS_WITH_THUMB;
  return PROCEDURE_SELECT_COLUMNS_BASE;
}

export function resolvePublicProcedureVideoUrl(
  storagePath: string | null | undefined,
  externalUrl: string | null | undefined,
): string | undefined {
  let videoUrl = externalUrl || undefined;
  if (!videoUrl && storagePath && supabase) {
    if (
      storagePath.startsWith('http://') ||
      storagePath.startsWith('https://')
    ) {
      videoUrl = storagePath;
    } else {
      const { data: pub } = supabase.storage
        .from(PROCEDURE_VIDEO_BUCKET)
        .getPublicUrl(storagePath);
      if (pub?.publicUrl) {
        videoUrl = pub.publicUrl;
      }
    }
  }
  return videoUrl;
}

export function resolvePublicProcedureThumbnailUrl(
  thumbnailPath: string | null | undefined,
): string | undefined {
  const clean = typeof thumbnailPath === 'string' ? thumbnailPath.trim() : '';
  if (!clean || !supabase) return undefined;
  if (clean.startsWith('http://') || clean.startsWith('https://')) {
    return clean;
  }
  const { data: pub } = supabase.storage
    .from(PROCEDURE_THUMBNAIL_BUCKET)
    .getPublicUrl(clean);
  return pub?.publicUrl || undefined;
}

function formatRelativeCommentTime(iso: string | null | undefined): string {
  if (!iso) return 'now';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'now';
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  const weeks = Math.floor(days / 7);
  return `${weeks}w`;
}

function mapProcedureRow(row: ProcedureRow): ProcedureVideo {
  const externalEmbed = resolveExternalVideoEmbed({
    externalVideoUrl: row.external_video_url,
    videoProvider: row.video_provider,
    externalVideoId: row.external_video_id,
  });
  const videoUrl = resolvePublicProcedureVideoUrl(
    row.storage_path,
    externalEmbed?.canonicalUrl || row.external_video_url,
  );
  const thumbnailPath =
    typeof row.thumbnail_path === 'string' && row.thumbnail_path.trim()
      ? row.thumbnail_path.trim()
      : undefined;
  const thumbnailUrl =
    resolvePublicProcedureThumbnailUrl(thumbnailPath) ||
    externalEmbed?.thumbnailUrl;

  const createdMs = new Date(row.created_at).getTime();
  const daysAgo = Number.isNaN(createdMs)
    ? 0
    : Math.max(0, Math.floor((Date.now() - createdMs) / 86400000));
  const { organization, credit } = decodeOrganizationAndCredit(row.organization);
  const description =
    typeof row.description === 'string' && row.description.trim()
      ? row.description.trim()
      : undefined;

  return {
    id: row.id,
    submissionId:
      typeof row.submission_id === 'number' ? row.submission_id : undefined,
    authorId: row.author_id || undefined,
    discipline: row.discipline,
    category: row.category,
    title: row.title,
    description,
    instructor: row.instructor_display,
    organization,
    credit,
    region: row.region,
    duration: row.duration || 'New',
    steps: Array.isArray(row.steps) ? row.steps.map((s) => String(s)) : [],
    hue: typeof row.hue === 'number' ? row.hue : 190,
    views: row.views_count || 0,
    likes: row.likes_count || 0,
    daysAgo,
    storagePath: row.storage_path || undefined,
    thumbnailPath,
    thumbnailUrl,
    videoUrl,
    externalVideoUrl:
      externalEmbed?.canonicalUrl || row.external_video_url?.trim() || undefined,
    videoProvider: externalEmbed?.provider,
    externalVideoId: externalEmbed?.videoId,
    isExternalVideo: Boolean(externalEmbed),
    isPublished: row.is_published !== false,
    takenDownAt: row.taken_down_at ?? null,
    takenDownBy: row.taken_down_by ?? null,
    takedownReason:
      typeof row.takedown_reason === 'string' && row.takedown_reason.trim()
        ? row.takedown_reason.trim()
        : null,
  };
}

function sanitizeSearchTerm(raw: string): string {
  // Strip PostgREST `.or()` structural characters and wildcard operators
  return raw.replace(/[,()*%_\\]/g, ' ').trim().replace(/\s+/g, ' ');
}

async function runWithProcedureSchemaFallback<T>(
  runner: (
    columns: string,
    tier: ProcedureSchemaTier,
  ) => PromiseLike<{ data: T | null; error: { code?: string; message: string } | null }>,
): Promise<{ data: T | null; error: { code?: string; message: string } | null }> {
  const tiers: ProcedureSchemaTier[] =
    procedureSchemaTier === 'lifecycle'
      ? ['lifecycle', 'full', 'thumb', 'base']
      : procedureSchemaTier === 'full'
      ? ['full', 'thumb', 'base']
      : procedureSchemaTier === 'thumb'
      ? ['thumb', 'base']
      : ['base'];

  let lastRes: { data: T | null; error: { code?: string; message: string } | null } = {
    data: null,
    error: null,
  };

  for (const tier of tiers) {
    lastRes = await runner(getProcedureSelectColumns(tier), tier);
    if (!lastRes.error) {
      procedureSchemaTier = tier;
      return lastRes;
    }
    const canStepDown =
      (tier === 'lifecycle' &&
        (isMissingLifecycleColumnError(lastRes.error) ||
          isMissingExternalMetadataColumnError(lastRes.error) ||
          isMissingThumbnailColumnError(lastRes.error))) ||
      (tier === 'full' &&
        (isMissingExternalMetadataColumnError(lastRes.error) ||
          isMissingThumbnailColumnError(lastRes.error))) ||
      (tier === 'thumb' && isMissingThumbnailColumnError(lastRes.error));

    if (!canStepDown) {
      return lastRes;
    }
  }

  return lastRes;
}

export async function fetchPublishedProcedures(): Promise<{
  procedures: ProcedureVideo[];
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { procedures: [], error: supabaseConfigError };
  }

  const res = await runWithProcedureSchemaFallback((columns, tier) => {
    let query = supabase!.from('procedures').select(columns);
    if (tier === 'lifecycle') {
      query = query.eq('is_published', true);
    }
    return query.order('id', { ascending: true });
  });

  if (res.error) {
    return { procedures: [], error: res.error.message };
  }

  return {
    procedures: ((res.data || []) as unknown as ProcedureRow[])
      .map(mapProcedureRow)
      .filter((p) => p.isPublished !== false),
  };
}

export async function fetchTakenDownProcedures(): Promise<{
  procedures: ProcedureVideo[];
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { procedures: [] };
  }

  const { data, error } = await supabase
    .from('procedures')
    .select(PROCEDURE_SELECT_COLUMNS_LIFECYCLE)
    .eq('is_published', false)
    .order('taken_down_at', { ascending: false });

  if (error) {
    if (isMissingLifecycleColumnError(error)) {
      return { procedures: [] };
    }
    return { procedures: [], error: error.message };
  }

  return {
    procedures: ((data || []) as unknown as ProcedureRow[]).map(mapProcedureRow),
  };
}

export async function queryPublishedProcedures(
  params: ProcedureFilterParams,
): Promise<{
  procedures: ProcedureVideo[];
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { procedures: [], error: supabaseConfigError };
  }

  const { data, error } = await runWithProcedureSchemaFallback((columns, tier) => {
    let query = supabase!.from('procedures').select(columns);
    if (tier === 'lifecycle') {
      query = query.eq('is_published', true);
    }

    if (params.discipline) {
      query = query.eq('discipline', params.discipline);
    }
    if (params.region && params.region !== 'All') {
      query = query.eq('region', params.region);
    }
    if (params.category && params.category !== 'All') {
      query = query.eq('category', params.category);
    }

    const cleanSearch = params.searchQuery
      ? sanitizeSearchTerm(params.searchQuery)
      : '';
    if (cleanSearch) {
      query = query.or(
        `title.ilike.%${cleanSearch}%,instructor_display.ilike.%${cleanSearch}%,organization.ilike.%${cleanSearch}%`,
      );
    }

    return query.order('id', { ascending: true });
  });

  if (error) {
    return { procedures: [], error: error.message };
  }

  return {
    procedures: ((data || []) as unknown as ProcedureRow[])
      .map(mapProcedureRow)
      .filter((p) => p.isPublished !== false),
  };
}

export async function fetchProcedureById(procedureId: number): Promise<{
  procedure: ProcedureVideo | null;
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { procedure: null, error: supabaseConfigError };
  }

  const res = await runWithProcedureSchemaFallback((columns) =>
    supabase!
      .from('procedures')
      .select(columns)
      .eq('id', procedureId)
      .maybeSingle(),
  );

  if (res.error) {
    return { procedure: null, error: res.error.message };
  }

  return {
    procedure: res.data
      ? mapProcedureRow(res.data as unknown as ProcedureRow)
      : null,
  };
}

const EXT_TO_VIDEO_MIME: Record<string, string> = {
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
};

const ALLOWED_PUBLIC_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
]);

function resolvePromotedVideoMime(blobType: string, storagePath: string): string {
  const cleanType = blobType.split(';')[0].trim().toLowerCase();
  if (ALLOWED_PUBLIC_VIDEO_MIMES.has(cleanType)) {
    return cleanType;
  }
  const ext = storagePath.split('.').pop()?.trim().toLowerCase() || '';
  return EXT_TO_VIDEO_MIME[ext] || 'video/mp4';
}

function formatStoragePromotionError(rawError: unknown): string {
  const msg =
    rawError instanceof Error
      ? rawError.message
      : typeof rawError === 'object' &&
        rawError !== null &&
        'message' in rawError &&
        typeof (rawError as { message?: unknown }).message === 'string'
      ? (rawError as { message: string }).message
      : String(rawError || '');
  const lower = msg.toLowerCase();

  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('load failed')
  ) {
    return 'Network error while publishing the submitted video file to public storage. Check your connection and click Approve and publish again.';
  }
  if (
    lower.includes('row-level security') ||
    lower.includes('permission denied') ||
    lower.includes('unauthorized')
  ) {
    return 'Admin or reviewer storage permissions are required to publish videos.';
  }
  return msg || 'Unable to promote submitted video to public storage.';
}

function isDuplicateStorageError(rawError: unknown): boolean {
  const msg =
    typeof rawError === 'object' &&
    rawError !== null &&
    'message' in rawError &&
    typeof (rawError as { message?: unknown }).message === 'string'
      ? (rawError as { message: string }).message.toLowerCase()
      : String(rawError || '').toLowerCase();
  return (
    msg.includes('already exists') ||
    msg.includes('duplicate') ||
    msg.includes('resource already exists')
  );
}

export async function promoteSubmissionVideoToPublicStorage(
  storagePath: string,
): Promise<{ error?: string }> {
  const cleanPath = storagePath.trim();
  if (!cleanPath || !isSupabaseConfigured || !supabase) {
    return {};
  }

  try {
    // Primary path: server-side Storage copy (avoids downloading & re-uploading up to 50 MB in the browser)
    const { error: copyErr } = await supabase.storage
      .from('procedure-submissions')
      .copy(cleanPath, cleanPath, {
        destinationBucket: 'procedures-public',
      });

    if (!copyErr || isDuplicateStorageError(copyErr)) {
      return {};
    }

    const copyMsgLower = copyErr.message.toLowerCase();
    if (
      copyMsgLower.includes('row-level security') ||
      copyMsgLower.includes('permission denied') ||
      copyMsgLower.includes('unauthorized')
    ) {
      return { error: formatStoragePromotionError(copyErr) };
    }

    // Fallback: download and re-upload with normalized video MIME type
    const { data: blob, error: downloadErr } = await supabase.storage
      .from('procedure-submissions')
      .download(cleanPath);

    if (downloadErr || !blob) {
      return {
        error: formatStoragePromotionError(
          downloadErr ||
            'Unable to read submitted video from storage for publishing.',
        ),
      };
    }

    const contentType = resolvePromotedVideoMime(blob.type || '', cleanPath);
    const fileName = cleanPath.split('/').pop() || 'procedure.mp4';
    const uploadBody =
      blob.type.split(';')[0].trim().toLowerCase() === contentType
        ? blob
        : new File([blob], fileName, { type: contentType });

    const { error: uploadErr } = await supabase.storage
      .from('procedures-public')
      .upload(cleanPath, uploadBody, {
        upsert: false,
        contentType,
      });

    if (uploadErr && !isDuplicateStorageError(uploadErr)) {
      return { error: formatStoragePromotionError(uploadErr) };
    }

    return {};
  } catch (err) {
    return { error: formatStoragePromotionError(err) };
  }
}

export async function promoteSubmissionThumbnailToPublicStorage(
  thumbnailPath: string,
): Promise<{ error?: string }> {
  const cleanPath = thumbnailPath.trim();
  if (!cleanPath || !isSupabaseConfigured || !supabase) {
    return {};
  }

  try {
    const { error: copyErr } = await supabase.storage
      .from(SUBMISSION_THUMBNAIL_BUCKET)
      .copy(cleanPath, cleanPath, {
        destinationBucket: PROCEDURE_THUMBNAIL_BUCKET,
      });

    if (!copyErr || isDuplicateStorageError(copyErr)) {
      return {};
    }

    const { data: blob, error: downloadErr } = await supabase.storage
      .from(SUBMISSION_THUMBNAIL_BUCKET)
      .download(cleanPath);

    if (downloadErr || !blob) {
      return { error: downloadErr?.message || 'Unable to copy thumbnail.' };
    }

    const mimeType = cleanPath.toLowerCase().endsWith('.webp')
      ? 'image/webp'
      : 'image/jpeg';
    const fileName = cleanPath.split('/').pop() || 'thumb.jpg';
    const uploadBody =
      blob.type.split(';')[0].trim().toLowerCase() === mimeType
        ? blob
        : new File([blob], fileName, { type: mimeType });

    const { error: uploadErr } = await supabase.storage
      .from(PROCEDURE_THUMBNAIL_BUCKET)
      .upload(cleanPath, uploadBody, {
        upsert: false,
        contentType: mimeType,
      });

    if (uploadErr && !isDuplicateStorageError(uploadErr)) {
      return { error: uploadErr.message };
    }

    return {};
  } catch (err) {
    return {
      error:
        err instanceof Error ? err.message : 'Unable to promote thumbnail.',
    };
  }
}

export async function uploadAndAttachProcedureThumbnail(params: {
  procedureId: number;
  userId: string;
  source: File | string;
}): Promise<{ thumbnailPath?: string; thumbnailUrl?: string; error?: string }> {
  if (!isSupabaseConfigured || !supabase || !params.userId) {
    return {};
  }

  const extracted = await extractVideoThumbnail(params.source, {
    maxWidth: 640,
    quality: 0.82,
    fileNameBase: `proc-${params.procedureId}`,
  });

  if (!extracted) {
    return { error: 'Unable to extract a video frame for this procedure.' };
  }

  const objectPath = `${params.userId}/proc-${params.procedureId}-${Date.now()}.jpg`;
  const { error: uploadErr } = await supabase.storage
    .from(PROCEDURE_THUMBNAIL_BUCKET)
    .upload(objectPath, extracted.file, {
      upsert: false,
      contentType: extracted.mimeType,
    });

  if (uploadErr) {
    return { error: uploadErr.message };
  }

  const { data: savedPath, error: rpcErr } = await supabase.rpc(
    'set_procedure_thumbnail',
    {
      p_procedure_id: params.procedureId,
      p_thumbnail_path: objectPath,
    },
  );

  if (rpcErr) {
    return { error: rpcErr.message };
  }

  const finalPath =
    typeof savedPath === 'string' && savedPath.trim()
      ? savedPath.trim()
      : objectPath;

  return {
    thumbnailPath: finalPath,
    thumbnailUrl: resolvePublicProcedureThumbnailUrl(finalPath),
  };
}

const inFlightThumbnailBackfillIds = new Set<number>();

export async function backfillMissingProcedureThumbnails(params: {
  procedures: ProcedureVideo[];
  userId: string;
  canReviewAll: boolean;
  onThumbnailReady: (
    procedureId: number,
    thumbnailPath: string,
    thumbnailUrl: string,
  ) => void;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || !params.userId) return;

  const candidates = params.procedures.filter(
    (proc) =>
      !proc.thumbnailUrl &&
      !proc.isExternalVideo &&
      !proc.videoProvider &&
      !proc.externalVideoUrl &&
      Boolean(proc.storagePath) &&
      Boolean(proc.videoUrl) &&
      !inFlightThumbnailBackfillIds.has(proc.id) &&
      (params.canReviewAll || proc.authorId === params.userId),
  );

  if (candidates.length === 0) return;

  for (const proc of candidates) {
    if (!proc.videoUrl) continue;
    inFlightThumbnailBackfillIds.add(proc.id);
    try {
      const res = await uploadAndAttachProcedureThumbnail({
        procedureId: proc.id,
        userId: params.userId,
        source: proc.videoUrl,
      });
      if (res.thumbnailPath && res.thumbnailUrl) {
        params.onThumbnailReady(proc.id, res.thumbnailPath, res.thumbnailUrl);
      }
    } catch {
      // Non-fatal: card still uses client-side frame fallback
    } finally {
      inFlightThumbnailBackfillIds.delete(proc.id);
    }
  }
}

export async function fetchMySavedProcedureIds(userId: string): Promise<{
  savedIds: number[];
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { savedIds: [] };
  }

  const { data, error } = await supabase
    .from('saved_procedures')
    .select('procedure_id')
    .eq('user_id', userId);

  if (error) {
    return { savedIds: [], error: error.message };
  }

  return {
    savedIds: ((data || []) as Array<{ procedure_id: number }>).map(
      (r) => r.procedure_id,
    ),
  };
}

export async function setSavedProcedureInSupabase(
  userId: string,
  procedureId: number,
  save: boolean,
): Promise<{ error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }

  if (save) {
    const { error } = await supabase
      .from('saved_procedures')
      .upsert(
        { user_id: userId, procedure_id: procedureId },
        { onConflict: 'user_id,procedure_id', ignoreDuplicates: true },
      );
    return error ? { error: error.message } : {};
  }

  const { error } = await supabase
    .from('saved_procedures')
    .delete()
    .eq('user_id', userId)
    .eq('procedure_id', procedureId);
  return error ? { error: error.message } : {};
}

export async function fetchMyProcedureProgress(userId: string): Promise<{
  progressMap: Record<number, boolean[]>;
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { progressMap: {} };
  }

  const { data, error } = await supabase
    .from('procedure_progress')
    .select('procedure_id, completed_steps')
    .eq('user_id', userId);

  if (error) {
    return { progressMap: {}, error: error.message };
  }

  const progressMap: Record<number, boolean[]> = {};
  for (const row of (data || []) as Array<{
    procedure_id: number;
    completed_steps: unknown;
  }>) {
    if (Array.isArray(row.completed_steps)) {
      progressMap[row.procedure_id] = row.completed_steps.map(Boolean);
    }
  }
  return { progressMap };
}

export async function upsertProcedureProgressInSupabase(
  userId: string,
  procedureId: number,
  completedSteps: boolean[],
): Promise<{ error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }

  const { error } = await supabase.from('procedure_progress').upsert(
    {
      user_id: userId,
      procedure_id: procedureId,
      completed_steps: completedSteps,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,procedure_id' },
  );

  return error ? { error: error.message } : {};
}

export async function fetchMyProcedureLikes(userId: string): Promise<{
  likedIds: number[];
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { likedIds: [] };
  }

  const { data, error } = await supabase
    .from('procedure_likes')
    .select('procedure_id')
    .eq('user_id', userId);

  if (error) {
    return { likedIds: [], error: error.message };
  }

  return {
    likedIds: ((data || []) as Array<{ procedure_id: number }>).map(
      (r) => r.procedure_id,
    ),
  };
}

export async function setProcedureLikeInSupabase(
  userId: string,
  procedureId: number,
  like: boolean,
): Promise<{ error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }

  if (like) {
    const { error } = await supabase
      .from('procedure_likes')
      .upsert(
        { user_id: userId, procedure_id: procedureId },
        { onConflict: 'user_id,procedure_id', ignoreDuplicates: true },
      );
    return error ? { error: error.message } : {};
  }

  const { error } = await supabase
    .from('procedure_likes')
    .delete()
    .eq('user_id', userId)
    .eq('procedure_id', procedureId);
  return error ? { error: error.message } : {};
}

export async function fetchProcedureComments(): Promise<{
  commentsByProcedure: Record<number, CommentItem[]>;
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { commentsByProcedure: {} };
  }

  const { data, error } = await supabase
    .from('procedure_comments')
    .select('procedure_id, author_name, body, created_at')
    .order('created_at', { ascending: true });

  if (error) {
    return { commentsByProcedure: {}, error: error.message };
  }

  const commentsByProcedure: Record<number, CommentItem[]> = {};
  for (const row of (data || []) as Array<{
    procedure_id: number;
    author_name: string;
    body: string;
    created_at: string;
  }>) {
    const item: CommentItem = {
      name: row.author_name,
      text: row.body,
      ago: formatRelativeCommentTime(row.created_at),
    };
    if (!commentsByProcedure[row.procedure_id]) {
      commentsByProcedure[row.procedure_id] = [];
    }
    commentsByProcedure[row.procedure_id].push(item);
  }

  return { commentsByProcedure };
}

export async function addProcedureCommentInSupabase(
  procedureId: number,
  userId: string,
  authorName: string,
  body: string,
): Promise<{ comment?: CommentItem; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }

  const { data, error } = await supabase
    .from('procedure_comments')
    .insert({
      procedure_id: procedureId,
      author_id: userId,
      author_name: authorName,
      body,
    })
    .select('author_name, body, created_at')
    .single();

  if (error || !data) {
    return { error: error?.message || 'Unable to post comment.' };
  }

  const row = data as {
    author_name: string;
    body: string;
    created_at: string;
  };
  return {
    comment: {
      name: row.author_name,
      text: row.body,
      ago: 'now',
    },
  };
}

export async function incrementProcedureViewRpc(
  procedureId: number,
): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  await supabase.rpc('increment_procedure_view', {
    p_procedure_id: procedureId,
  });
}

function isMissingProcedureLifecycleRpcError(rawError: unknown): boolean {
  const code =
    typeof rawError === 'object' &&
    rawError !== null &&
    'code' in rawError &&
    typeof (rawError as { code?: unknown }).code === 'string'
      ? (rawError as { code: string }).code
      : '';
  const msg =
    typeof rawError === 'object' &&
    rawError !== null &&
    'message' in rawError &&
    typeof (rawError as { message?: unknown }).message === 'string'
      ? (rawError as { message: string }).message.toLowerCase()
      : '';
  return (
    code === '42883' ||
    code === 'PGRST202' ||
    msg.includes('could not find the function') ||
    msg.includes('does not exist')
  );
}

export async function takeDownProcedureRpc(
  procedureId: number,
  reason = '',
): Promise<{
  takenDownAt?: string;
  takenDownBy?: string | null;
  takedownReason?: string | null;
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }

  const cleanReason = reason.trim().slice(0, 500);
  const { data, error } = await supabase.rpc('take_down_published_procedure', {
    p_procedure_id: procedureId,
    p_reason: cleanReason,
  });

  if (error) {
    if (isMissingProcedureLifecycleRpcError(error)) {
      return {
        error:
          'Taking down published procedures requires running migration 20261216_016_procedure_takedown_and_delete.sql in Supabase.',
      };
    }
    return { error: error.message };
  }

  const result = (data || {}) as {
    taken_down_at?: string | null;
    taken_down_by?: string | null;
    takedown_reason?: string | null;
  };
  return {
    takenDownAt: result.taken_down_at || new Date().toISOString(),
    takenDownBy: result.taken_down_by ?? null,
    takedownReason: result.takedown_reason ?? (cleanReason || null),
  };
}

export async function restoreProcedureRpc(
  procedureId: number,
): Promise<{ error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }

  const { error } = await supabase.rpc('restore_published_procedure', {
    p_procedure_id: procedureId,
  });

  if (error) {
    if (isMissingProcedureLifecycleRpcError(error)) {
      return {
        error:
          'Restoring procedures requires running migration 20261216_016_procedure_takedown_and_delete.sql in Supabase.',
      };
    }
    return { error: error.message };
  }

  return {};
}

function isInternalStoragePath(path: unknown): path is string {
  if (typeof path !== 'string') return false;
  const trimmed = path.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('http://') || lower.startsWith('https://')) {
    return false;
  }
  return !trimmed.includes('..');
}

export async function deletePublishedProcedureRpc(
  procedureId: number,
): Promise<{
  deletedId?: number;
  deletedSubmissionId?: number | null;
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }

  const { data, error } = await supabase.rpc('delete_published_procedure', {
    p_procedure_id: procedureId,
  });

  if (error) {
    if (isMissingProcedureLifecycleRpcError(error)) {
      return {
        error:
          'Deleting published procedures requires running migration 20261216_016_procedure_takedown_and_delete.sql in Supabase.',
      };
    }
    return { error: error.message };
  }

  const result = (data || {}) as {
    deleted_id?: number;
    deleted_submission_id?: number | null;
    storage_path?: string | null;
    thumbnail_path?: string | null;
  };

  // Best-effort cleanup of uploaded video & thumbnail objects (external embeds return null paths)
  const cleanupTasks: Array<PromiseLike<unknown>> = [];
  if (isInternalStoragePath(result.storage_path)) {
    const cleanVideoPath = result.storage_path.trim();
    cleanupTasks.push(
      supabase.storage.from(PROCEDURE_VIDEO_BUCKET).remove([cleanVideoPath]),
      supabase.storage.from('procedure-submissions').remove([cleanVideoPath]),
    );
  }
  if (isInternalStoragePath(result.thumbnail_path)) {
    const cleanThumbPath = result.thumbnail_path.trim();
    cleanupTasks.push(
      supabase.storage.from(PROCEDURE_THUMBNAIL_BUCKET).remove([cleanThumbPath]),
      supabase.storage
        .from(SUBMISSION_THUMBNAIL_BUCKET)
        .remove([cleanThumbPath]),
    );
  }
  if (cleanupTasks.length > 0) {
    await Promise.allSettled(cleanupTasks);
  }

  return {
    deletedId: result.deleted_id ?? procedureId,
    deletedSubmissionId:
      typeof result.deleted_submission_id === 'number'
        ? result.deleted_submission_id
        : null,
  };
}
