import {
  isSupabaseConfigured,
  supabase,
  supabaseConfigError,
} from '../lib/supabase';
import type {
  ContributeForm,
  Discipline,
  InstructorApplication,
  ReelPost,
  Region,
  ReportedPost,
  SubmissionItem,
  SubmissionStatus,
} from '../types';
import {
  SUBMISSION_THUMBNAIL_BUCKET,
  isMissingExternalMetadataColumnError,
  isMissingThumbnailColumnError,
  promoteSubmissionThumbnailToPublicStorage,
  promoteSubmissionVideoToPublicStorage,
  resolvePublicProcedureVideoUrl,
  uploadAndAttachProcedureThumbnail,
} from './procedures';
import { extractVideoThumbnail } from '../utils/videoThumbnail';
import {
  parseExternalVideoUrl,
  resolveExternalVideoEmbed,
} from '../utils/externalVideo';
import {
  decodeOrganizationAndCredit,
  encodeOrganizationWithCredit,
  normalizeCreditSourceUrl,
} from '../utils/videoCredit';

export { fetchPublishedProcedures } from './procedures';

function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return 'Recently';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Recently';
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 14) return `${days}d ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

interface ApplicationRow {
  id: number;
  applicant_id: string;
  email: string;
  full_name: string;
  qualifications: string;
  youtube_handle: string | null;
  note: string | null;
  status: 'pending' | 'approved' | 'declined';
  decision_note: string | null;
  submitted_at: string;
}

export async function fetchInstructorApplications(): Promise<{
  applications: InstructorApplication[];
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { applications: [] };
  }

  const { data, error } = await supabase
    .from('instructor_applications')
    .select(
      'id, applicant_id, email, full_name, qualifications, youtube_handle, note, status, decision_note, submitted_at',
    )
    .order('submitted_at', { ascending: false });

  if (error) {
    return { applications: [], error: error.message };
  }

  const applications: InstructorApplication[] = (
    (data || []) as ApplicationRow[]
  ).map((row) => ({
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    qualifications: row.qualifications,
    youtubeHandle: row.youtube_handle || '',
    note: row.note || '',
    submittedAt: formatRelativeTime(row.submitted_at),
    status: row.status,
    decisionNote: row.decision_note || undefined,
  }));

  return { applications };
}

export async function submitInstructorApplicationToSupabase(
  userId: string,
  email: string,
  data: {
    fullName: string;
    qualifications: string;
    youtubeHandle: string;
    note: string;
  },
): Promise<{ application?: InstructorApplication; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }

  const { data: inserted, error } = await supabase
    .from('instructor_applications')
    .insert({
      applicant_id: userId,
      email: email.trim().toLowerCase(),
      full_name: data.fullName.trim(),
      qualifications: data.qualifications.trim(),
      youtube_handle: data.youtubeHandle.trim(),
      note: data.note.trim(),
      status: 'pending',
    })
    .select(
      'id, applicant_id, email, full_name, qualifications, youtube_handle, note, status, decision_note, submitted_at',
    )
    .single();

  if (error || !inserted) {
    return {
      error: error?.message || 'Unable to submit instructor application.',
    };
  }

  const row = inserted as ApplicationRow;
  return {
    application: {
      id: row.id,
      email: row.email,
      fullName: row.full_name,
      qualifications: row.qualifications,
      youtubeHandle: row.youtube_handle || '',
      note: row.note || '',
      submittedAt: 'Just now',
      status: row.status,
      decisionNote: row.decision_note || undefined,
    },
  };
}

export async function reviewInstructorApplicationRpc(
  appId: number,
  approve: boolean,
  decisionNote?: string,
): Promise<{ error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }

  const { error } = await supabase.rpc('review_instructor_application', {
    p_app_id: appId,
    p_approve: approve,
    p_decision_note: decisionNote?.trim() || null,
  });

  if (error) {
    return { error: error.message };
  }
  return {};
}

export async function revokeInstructorRpc(
  targetUserId: string,
): Promise<{ error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }

  const { error } = await supabase.rpc('revoke_instructor', {
    p_target_user_id: targetUserId,
  });

  if (error) {
    return { error: error.message };
  }
  return {};
}

export async function appointOrUpdateSubAdminRpc(data: {
  email: string;
  name: string;
  canReview: boolean;
  canModerate: boolean;
}): Promise<{ error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }

  const { error } = await supabase.rpc('appoint_or_update_sub_admin', {
    p_email: data.email.trim().toLowerCase(),
    p_name: data.name.trim(),
    p_can_review: data.canReview,
    p_can_moderate: data.canModerate,
  });

  if (error) {
    return { error: error.message };
  }
  return {};
}

export async function removeSubAdminRpc(
  targetUserId: string,
): Promise<{ error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }

  const { error } = await supabase.rpc('remove_sub_admin', {
    p_target_user_id: targetUserId,
  });

  if (error) {
    return { error: error.message };
  }
  return {};
}

interface VideoSubmissionRow {
  id: number;
  submitted_by_email: string;
  discipline: Discipline;
  category: string;
  title: string;
  description?: string | null;
  instructor_display: string;
  organization: string;
  region: Region;
  duration: string;
  storage_path: string;
  thumbnail_path?: string | null;
  external_video_url: string | null;
  video_provider?: string | null;
  external_video_id?: string | null;
  steps: unknown;
  checklist: unknown;
  reviewer_note: string;
  status: SubmissionStatus;
}

const SUBMISSION_SELECT_COLUMNS_BASE =
  'id, submitted_by_email, discipline, category, title, instructor_display, organization, region, duration, storage_path, external_video_url, steps, checklist, reviewer_note, status' as const;

const SUBMISSION_SELECT_COLUMNS_WITH_THUMB =
  'id, submitted_by_email, discipline, category, title, instructor_display, organization, region, duration, storage_path, thumbnail_path, external_video_url, steps, checklist, reviewer_note, status' as const;

const SUBMISSION_SELECT_COLUMNS_FULL =
  'id, submitted_by_email, discipline, category, title, description, instructor_display, organization, region, duration, storage_path, thumbnail_path, external_video_url, video_provider, external_video_id, steps, checklist, reviewer_note, status' as const;

let submissionSchemaTier: 'full' | 'thumb' | 'base' = 'full';

function getSubmissionSelectColumns(tier: 'full' | 'thumb' | 'base'): string {
  if (tier === 'full') return SUBMISSION_SELECT_COLUMNS_FULL;
  if (tier === 'thumb') return SUBMISSION_SELECT_COLUMNS_WITH_THUMB;
  return SUBMISSION_SELECT_COLUMNS_BASE;
}

export const SUBMISSION_VIDEO_BUCKET = 'procedure-submissions';
export const MAX_SUBMISSION_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB (matches bucket limit)

const ALLOWED_SUBMISSION_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
]);

const SUBMISSION_EXT_TO_MIME: Record<string, string> = {
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
};

const SUBMISSION_MIME_ALIASES: Record<string, string> = {
  'video/mp4': 'video/mp4',
  'video/x-m4v': 'video/mp4',
  'video/quicktime': 'video/quicktime',
  'video/mov': 'video/quicktime',
  'video/x-quicktime': 'video/quicktime',
  'video/webm': 'video/webm',
};

export function validateSubmissionVideoFile(file: File): {
  valid: boolean;
  error?: string;
  resolvedContentType?: string;
} {
  if (!file || file.size <= 0) {
    return { valid: false, error: 'Selected video file is empty.' };
  }
  if (file.size > MAX_SUBMISSION_VIDEO_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      error: `Video is ${sizeMb} MB, which exceeds the 50 MB limit. Please compress or trim it before uploading.`,
    };
  }

  const baseMime = file.type.split(';')[0].trim().toLowerCase();
  const ext = file.name.split('.').pop()?.trim().toLowerCase() || '';
  const mappedAlias = baseMime ? SUBMISSION_MIME_ALIASES[baseMime] : undefined;
  const mappedExt = SUBMISSION_EXT_TO_MIME[ext];

  if (baseMime && !mappedAlias) {
    if (
      (baseMime === 'application/octet-stream' || baseMime === 'binary/octet-stream') &&
      mappedExt
    ) {
      return { valid: true, resolvedContentType: mappedExt };
    }
    return {
      valid: false,
      error: 'Videos must be MP4, MOV (QuickTime), or WebM.',
    };
  }

  const resolvedContentType = mappedAlias || mappedExt;
  if (!resolvedContentType || !ALLOWED_SUBMISSION_VIDEO_MIMES.has(resolvedContentType)) {
    return {
      valid: false,
      error: 'Videos must be MP4, MOV (QuickTime), or WebM.',
    };
  }

  return { valid: true, resolvedContentType };
}

function formatSubmissionError(
  rawError: unknown,
  stage: 'auth' | 'upload' | 'database',
  isExternal = false,
): string {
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
    lower.includes('load failed') ||
    lower.includes('err_connection')
  ) {
    if (stage === 'upload') {
      return 'Network error while uploading your video (Failed to fetch). Check your internet connection, verify the file is 50 MB or smaller (MP4, MOV, or WebM), and try again.';
    }
    if (stage === 'database') {
      return isExternal
        ? 'Network error saving this external video submission. Check your connection and try again.'
        : 'Your video uploaded, but saving the submission failed due to a network error. Tap Submit for review again to retry saving.';
    }
    return 'Network error verifying your session. Check your connection and try again.';
  }

  if (
    lower.includes('maximum allowed size') ||
    lower.includes('payload too large') ||
    lower.includes('413') ||
    lower.includes('entity too large')
  ) {
    return 'Video exceeds the 50 MB upload limit. Please compress or trim the video and try again.';
  }

  if (lower.includes('mime') && lower.includes('not supported')) {
    return 'Unsupported video format. Please upload an MP4, MOV, or WebM file.';
  }

  if (
    isExternal &&
    (lower.includes('video_submissions_provider_check') ||
      lower.includes('video_submissions_external_id_check'))
  ) {
    return 'This video provider requires running migration 20261213_014_expand_external_video_providers.sql in your Supabase SQL Editor.';
  }

  if (
    lower.includes('row-level security') ||
    lower.includes('permission denied') ||
    lower.includes('unauthorized')
  ) {
    if (isExternal) {
      return 'Admin, Supreme Admin, or authorised Sub-Admin permissions are required in Supabase to submit external videos. Verify your role and ensure migrations 013 and 014 have been applied.';
    }
    return 'Verified instructor permissions are required in Supabase to submit videos. Refresh your session or contact an admin.';
  }

  return msg || 'Unable to submit video for review.';
}

async function resolveSubmissionVideoUrl(
  storagePath: string,
  externalUrl: string | null,
): Promise<string> {
  if (externalUrl) return externalUrl;
  if (!storagePath || !supabase) return '';
  try {
    const { data } = await supabase.storage
      .from(SUBMISSION_VIDEO_BUCKET)
      .createSignedUrl(storagePath, 3600);
    return data?.signedUrl || '';
  } catch {
    return '';
  }
}

async function resolveSubmissionThumbnailUrl(
  thumbnailPath: string | null | undefined,
): Promise<string> {
  const clean = typeof thumbnailPath === 'string' ? thumbnailPath.trim() : '';
  if (!clean || !supabase) return '';
  try {
    const { data } = await supabase.storage
      .from(SUBMISSION_THUMBNAIL_BUCKET)
      .createSignedUrl(clean, 3600);
    return data?.signedUrl || '';
  } catch {
    return '';
  }
}

export async function fetchVideoSubmissions(): Promise<{
  submissions: SubmissionItem[];
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { submissions: [] };
  }

  const tiers: Array<'full' | 'thumb' | 'base'> =
    submissionSchemaTier === 'full'
      ? ['full', 'thumb', 'base']
      : submissionSchemaTier === 'thumb'
      ? ['thumb', 'base']
      : ['base'];

  let rawRows: unknown[] = [];
  let error: { code?: string; message: string } | null = null;

  for (const tier of tiers) {
    const res = await supabase
      .from('video_submissions')
      .select(getSubmissionSelectColumns(tier))
      .order('created_at', { ascending: false });

    if (!res.error) {
      submissionSchemaTier = tier;
      rawRows = (res.data as unknown[] | null) || [];
      error = null;
      break;
    }

    error = res.error;
    const canStepDown =
      (tier === 'full' &&
        (isMissingExternalMetadataColumnError(res.error) ||
          isMissingThumbnailColumnError(res.error))) ||
      (tier === 'thumb' && isMissingThumbnailColumnError(res.error));

    if (!canStepDown) {
      break;
    }
  }

  if (error) {
    return { submissions: [], error: error.message };
  }

  const rows = rawRows as VideoSubmissionRow[];
  const submissions = await Promise.all(
    rows.map(async (row): Promise<SubmissionItem> => {
      const steps = Array.isArray(row.steps)
        ? row.steps.map((s) => String(s))
        : [];
      const rawChecks = Array.isArray(row.checklist) ? row.checklist : [];
      const checks = [0, 1, 2, 3, 4].map((idx) => Boolean(rawChecks[idx]));
      const externalEmbed = resolveExternalVideoEmbed({
        externalVideoUrl: row.external_video_url,
        videoProvider: row.video_provider,
        externalVideoId: row.external_video_id,
      });
      const [url, storageThumbUrl] = await Promise.all([
        resolveSubmissionVideoUrl(
          row.storage_path,
          externalEmbed?.canonicalUrl || row.external_video_url,
        ),
        resolveSubmissionThumbnailUrl(row.thumbnail_path),
      ]);
      const { organization, credit } = decodeOrganizationAndCredit(
        row.organization,
      );
      const description =
        typeof row.description === 'string' && row.description.trim()
          ? row.description.trim()
          : undefined;

      return {
        id: row.id,
        submittedByEmail: row.submitted_by_email,
        discipline: row.discipline,
        category: row.category,
        title: row.title,
        description,
        instructor: row.instructor_display,
        organization,
        credit,
        region: row.region,
        duration: row.duration || 'New',
        url,
        externalVideoUrl:
          externalEmbed?.canonicalUrl || row.external_video_url?.trim() || undefined,
        videoProvider: externalEmbed?.provider,
        externalVideoId: externalEmbed?.videoId,
        isExternalVideo: Boolean(externalEmbed),
        thumbnailPath: row.thumbnail_path?.trim() || undefined,
        thumbnailUrl: storageThumbUrl || externalEmbed?.thumbnailUrl || undefined,
        steps,
        checks,
        note: row.reviewer_note || '',
        err: '',
        status: row.status,
      };
    }),
  );

  return { submissions };
}

export async function submitVideoForReviewToSupabase(params: {
  userId: string;
  email: string;
  form: ContributeForm;
  file?: File | null;
  existingStoragePath?: string;
}): Promise<{
  submission?: SubmissionItem;
  uploadedStoragePath?: string;
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }

  const { userId, email, form, file, existingStoragePath } = params;
  const isExternalMode = form.mode === 'external';
  let effectiveUserId = userId;
  let effectiveEmail = email;

  try {
    const { data: sessionData, error: sessionErr } =
      await supabase.auth.getSession();
    if (sessionErr) {
      return { error: formatSubmissionError(sessionErr, 'auth', isExternalMode) };
    }
    const sessionUser = sessionData?.session?.user;
    if (!sessionUser) {
      return {
        error: 'Your session has expired. Please sign in again before submitting.',
      };
    }
    effectiveUserId = sessionUser.id;
    effectiveEmail = sessionUser.email || effectiveEmail;
  } catch (err) {
    return { error: formatSubmissionError(err, 'auth', isExternalMode) };
  }

  let storagePath = '';
  let thumbnailPath = '';
  let resolvedDuration = 'New';
  let externalVideoUrl: string | null = null;
  let videoProvider: string | null = null;
  let externalVideoId: string | null = null;
  let externalParsed: ReturnType<typeof parseExternalVideoUrl>['parsed'] | undefined;

  if (isExternalMode) {
    // External videos are NEVER uploaded to Supabase Storage.
    const urlResult = parseExternalVideoUrl(form.externalUrl);
    if (!urlResult.valid || !urlResult.parsed) {
      return {
        error:
          urlResult.error ||
          'Enter a valid HTTPS video URL from a supported provider.',
      };
    }
    externalParsed = urlResult.parsed;
    externalVideoUrl = externalParsed.canonicalUrl;
    videoProvider = externalParsed.provider;
    externalVideoId = externalParsed.videoId;
    resolvedDuration = externalParsed.providerLabel;
  } else {
    storagePath = (existingStoragePath || '').trim();
    let extractedFrame: Awaited<ReturnType<typeof extractVideoThumbnail>> = null;
    if (file) {
      try {
        extractedFrame = await extractVideoThumbnail(file, {
          maxWidth: 640,
          quality: 0.82,
          fileNameBase: form.title.trim() || 'procedure',
        });
        if (
          extractedFrame?.durationText &&
          extractedFrame.durationText !== 'New'
        ) {
          resolvedDuration = extractedFrame.durationText;
        }
      } catch {
        extractedFrame = null;
      }
    }

    if (!storagePath) {
      if (!file) {
        return { error: 'Add a video file before submitting.' };
      }

      const validation = validateSubmissionVideoFile(file);
      if (!validation.valid || !validation.resolvedContentType) {
        return { error: validation.error || 'Invalid video file.' };
      }

      const safeName =
        file.name
          .replace(/[^a-zA-Z0-9._-]/g, '_')
          .replace(/\.{2,}/g, '.')
          .replace(/^\.+/, '') || 'video.mp4';
      const path = `${effectiveUserId}/${Date.now()}-${safeName}`;
      const resolvedMime = validation.resolvedContentType;
      const baseFileMime = file.type.split(';')[0].trim().toLowerCase();
      const uploadBody =
        baseFileMime === resolvedMime
          ? file
          : new File([file], safeName, {
              type: resolvedMime,
              lastModified: file.lastModified,
            });

      try {
        const { error: uploadErr } = await supabase.storage
          .from(SUBMISSION_VIDEO_BUCKET)
          .upload(path, uploadBody, {
            upsert: false,
            contentType: resolvedMime,
          });

        if (uploadErr) {
          return { error: formatSubmissionError(uploadErr, 'upload') };
        }
        storagePath = path;
      } catch (err) {
        return { error: formatSubmissionError(err, 'upload') };
      }
    }

    if (extractedFrame) {
      try {
        const thumbPathCandidate = `${effectiveUserId}/${Date.now()}-thumb.jpg`;
        const { error: thumbUploadErr } = await supabase.storage
          .from(SUBMISSION_THUMBNAIL_BUCKET)
          .upload(thumbPathCandidate, extractedFrame.file, {
            upsert: false,
            contentType: extractedFrame.mimeType,
          });
        if (!thumbUploadErr) {
          thumbnailPath = thumbPathCandidate;
        }
      } catch {
        // Non-blocking: reviewer approval / backfill can generate the thumbnail later.
      }
    }
  }

  const cleanedSteps = form.steps.map((s) => s.trim()).filter(Boolean);
  const creditOwner =
    isExternalMode || form.hasCredit ? form.creditOwner.trim() : '';
  const rawCreditUrl =
    (isExternalMode || form.hasCredit) && form.creditUrl.trim()
      ? normalizeCreditSourceUrl(form.creditUrl).url
      : isExternalMode
      ? externalParsed?.canonicalUrl
      : undefined;
  const encodedOrganization = encodeOrganizationWithCredit(
    form.org.trim(),
    creditOwner
      ? {
          ownerName: creditOwner,
          ...(rawCreditUrl ? { sourceUrl: rawCreditUrl } : {}),
        }
      : undefined,
  );
  const cleanDescription = form.description.trim();

  let inserted: VideoSubmissionRow | null = null;
  try {
    const baseInsert = {
      submitted_by: effectiveUserId,
      submitted_by_email: effectiveEmail.trim().toLowerCase(),
      discipline: form.discipline,
      category: form.category,
      title: form.title.trim(),
      instructor_display: form.by.trim(),
      organization: encodedOrganization,
      region: form.region,
      duration: resolvedDuration,
      storage_path: storagePath,
      external_video_url: externalVideoUrl,
      steps: cleanedSteps,
      owns_rights: form.ownsRights,
      patient_consent: form.patientConsent,
      status: 'pending' as const,
    };

    const fullInsert = {
      ...baseInsert,
      description: cleanDescription,
      video_provider: videoProvider,
      external_video_id: externalVideoId,
      thumbnail_path: thumbnailPath,
    };

    let res =
      submissionSchemaTier === 'base' && !isExternalMode
        ? await supabase
            .from('video_submissions')
            .insert(baseInsert)
            .select(SUBMISSION_SELECT_COLUMNS_BASE)
            .single()
        : submissionSchemaTier === 'thumb' && !isExternalMode
        ? await supabase
            .from('video_submissions')
            .insert({
              ...baseInsert,
              thumbnail_path: thumbnailPath,
            })
            .select(SUBMISSION_SELECT_COLUMNS_WITH_THUMB)
            .single()
        : await supabase
            .from('video_submissions')
            .insert(fullInsert)
            .select(SUBMISSION_SELECT_COLUMNS_FULL)
            .single();

    if (res.error && isExternalMode && isMissingExternalMetadataColumnError(res.error)) {
      return {
        error:
          'External video embedding requires applying migration supabase/migrations/20261213_013_external_video_embedding.sql in your Supabase SQL Editor first.',
      };
    }

    if (
      res.error &&
      !isExternalMode &&
      isMissingExternalMetadataColumnError(res.error)
    ) {
      submissionSchemaTier = 'thumb';
      res = await supabase
        .from('video_submissions')
        .insert({
          ...baseInsert,
          thumbnail_path: thumbnailPath,
        })
        .select(SUBMISSION_SELECT_COLUMNS_WITH_THUMB)
        .single();
    }

    if (res.error && !isExternalMode && isMissingThumbnailColumnError(res.error)) {
      submissionSchemaTier = 'base';
      res = await supabase
        .from('video_submissions')
        .insert(baseInsert)
        .select(SUBMISSION_SELECT_COLUMNS_BASE)
        .single();
    } else if (!res.error && submissionSchemaTier === 'full') {
      submissionSchemaTier = 'full';
    }

    if (res.error || !res.data) {
      return {
        uploadedStoragePath: storagePath || undefined,
        error: formatSubmissionError(
          res.error || 'Unable to submit video for review.',
          'database',
          isExternalMode,
        ),
      };
    }

    inserted = res.data as VideoSubmissionRow;
  } catch (err) {
    return {
      uploadedStoragePath: storagePath || undefined,
      error: formatSubmissionError(err, 'database', isExternalMode),
    };
  }

  const insertedEmbed = resolveExternalVideoEmbed({
    externalVideoUrl: inserted.external_video_url,
    videoProvider: inserted.video_provider,
    externalVideoId: inserted.external_video_id,
  });
  const [resolvedUrl, resolvedThumbUrl] = await Promise.all([
    resolveSubmissionVideoUrl(
      inserted.storage_path,
      insertedEmbed?.canonicalUrl || inserted.external_video_url,
    ),
    resolveSubmissionThumbnailUrl(inserted.thumbnail_path),
  ]);
  const { organization: decodedOrg, credit: decodedCredit } =
    decodeOrganizationAndCredit(inserted.organization);

  return {
    submission: {
      id: inserted.id,
      submittedByEmail: inserted.submitted_by_email,
      discipline: inserted.discipline,
      category: inserted.category,
      title: inserted.title,
      description:
        typeof inserted.description === 'string' && inserted.description.trim()
          ? inserted.description.trim()
          : cleanDescription || undefined,
      instructor: inserted.instructor_display,
      organization: decodedOrg,
      credit: decodedCredit,
      region: inserted.region,
      duration: inserted.duration || resolvedDuration,
      url: resolvedUrl || form.url,
      externalVideoUrl:
        insertedEmbed?.canonicalUrl ||
        inserted.external_video_url?.trim() ||
        undefined,
      videoProvider: insertedEmbed?.provider,
      externalVideoId: insertedEmbed?.videoId,
      isExternalVideo: Boolean(insertedEmbed),
      thumbnailPath: inserted.thumbnail_path?.trim() || undefined,
      thumbnailUrl:
        resolvedThumbUrl || insertedEmbed?.thumbnailUrl || undefined,
      steps: cleanedSteps,
      checks: [false, false, false, false, false],
      note: '',
      err: '',
      status: inserted.status,
    },
  };
}

function formatReviewError(
  rawError: unknown,
  stage: 'auth' | 'lookup' | 'rpc',
): string {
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
    lower.includes('load failed') ||
    lower.includes('err_connection')
  ) {
    if (stage === 'auth') {
      return 'Network error verifying your reviewer session. Check your connection and try again.';
    }
    if (stage === 'lookup') {
      return 'Network error loading submission details before publishing. Check your connection and try again.';
    }
    return 'Network error communicating with Supabase while saving this review decision. Check your connection and try again.';
  }

  if (
    lower.includes('insufficient permissions') ||
    lower.includes('row-level security') ||
    lower.includes('permission denied')
  ) {
    return 'Your account does not have active video review permissions in the database.';
  }

  return msg || 'Unable to complete video review.';
}

export async function reviewVideoSubmissionRpc(
  submissionId: number,
  decision: Exclude<SubmissionStatus, 'pending'>,
  checklist: boolean[],
  note: string,
): Promise<{ procedureId?: number | null; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }

  let reviewerId = '';
  try {
    const { data: sessionData, error: sessionErr } =
      await supabase.auth.getSession();
    if (sessionErr) {
      return { error: formatReviewError(sessionErr, 'auth') };
    }
    if (!sessionData?.session?.user) {
      return {
        error: 'Your session has expired. Please sign in again before reviewing.',
      };
    }
    reviewerId = sessionData.session.user.id;
  } catch (err) {
    return { error: formatReviewError(err, 'auth') };
  }

  let promotedStoragePath = '';
  let promotedExternalUrl = '';
  let existingSubmissionThumbPath = '';

  if (decision === 'ok') {
    type ReviewSubmissionLookup = {
      storage_path: string | null;
      thumbnail_path?: string | null;
      external_video_url: string | null;
      status: SubmissionStatus;
      title: string;
      category: string;
      instructor_display: string;
      organization: string;
    };

    let subRow: ReviewSubmissionLookup | null = null;

    try {
      const primaryLookup =
        submissionSchemaTier === 'base'
          ? await supabase
              .from('video_submissions')
              .select(
                'storage_path, external_video_url, status, title, category, instructor_display, organization',
              )
              .eq('id', submissionId)
              .maybeSingle()
          : await supabase
              .from('video_submissions')
              .select(
                'storage_path, thumbnail_path, external_video_url, status, title, category, instructor_display, organization',
              )
              .eq('id', submissionId)
              .maybeSingle();

      let rawSub: unknown = primaryLookup.data;
      let subErr = primaryLookup.error;

      if (subErr && isMissingThumbnailColumnError(subErr)) {
        submissionSchemaTier = 'base';
        const retry = await supabase
          .from('video_submissions')
          .select(
            'storage_path, external_video_url, status, title, category, instructor_display, organization',
          )
          .eq('id', submissionId)
          .maybeSingle();
        rawSub = retry.data;
        subErr = retry.error;
      }

      if (subErr) {
        return { error: formatReviewError(subErr, 'lookup') };
      }
      subRow = (rawSub as ReviewSubmissionLookup | null) ?? null;
    } catch (err) {
      return { error: formatReviewError(err, 'lookup') };
    }

    if (!subRow) {
      return { error: 'Submission could not be found.' };
    }

    if (subRow.status === 'ok') {
      return { error: 'This submission has already been published.' };
    }

    if (
      !subRow.title?.trim() ||
      !subRow.category?.trim() ||
      !subRow.instructor_display?.trim() ||
      !subRow.organization?.trim()
    ) {
      return {
        error: 'Submission is missing required procedure metadata and cannot be published.',
      };
    }

    promotedStoragePath =
      typeof subRow.storage_path === 'string' ? subRow.storage_path.trim() : '';
    promotedExternalUrl =
      typeof subRow.external_video_url === 'string'
        ? subRow.external_video_url.trim()
        : '';
    existingSubmissionThumbPath =
      typeof subRow.thumbnail_path === 'string'
        ? subRow.thumbnail_path.trim()
        : '';

    if (!promotedStoragePath && !promotedExternalUrl) {
      return { error: 'Submission has no uploaded video file to publish.' };
    }

    if (promotedStoragePath) {
      const { error: promoteErr } =
        await promoteSubmissionVideoToPublicStorage(promotedStoragePath);
      if (promoteErr) {
        return { error: promoteErr };
      }
    }

    if (existingSubmissionThumbPath) {
      const { error: thumbPromoteErr } =
        await promoteSubmissionThumbnailToPublicStorage(
          existingSubmissionThumbPath,
        );
      if (thumbPromoteErr) {
        existingSubmissionThumbPath = '';
      }
    }
  }

  try {
    const { data, error } = await supabase.rpc('review_video_submission', {
      p_submission_id: submissionId,
      p_decision: decision,
      p_checklist: checklist,
      p_note: note.trim(),
    });

    if (error) {
      return { error: formatReviewError(error, 'rpc') };
    }

    const procedureId = typeof data === 'number' ? data : null;

    // Only extract a frame thumbnail for uploaded Storage videos, never for external embeds
    if (
      decision === 'ok' &&
      procedureId &&
      Boolean(promotedStoragePath) &&
      !promotedExternalUrl &&
      !existingSubmissionThumbPath &&
      reviewerId
    ) {
      const publicVideoUrl = resolvePublicProcedureVideoUrl(
        promotedStoragePath,
        null,
      );
      if (publicVideoUrl) {
        try {
          await uploadAndAttachProcedureThumbnail({
            procedureId,
            userId: reviewerId,
            source: publicVideoUrl,
          });
        } catch {
          // Non-fatal: client fallback & background backfill handle thumbnail generation.
        }
      }
    }

    return { procedureId };
  } catch (err) {
    return { error: formatReviewError(err, 'rpc') };
  }
}

interface ReportRow {
  id: number;
  reel_id: number;
  reason: string;
  reporter_name: string;
  status: 'open' | 'removed' | 'dismissed';
  created_at: string;
}

export async function fetchPostReports(): Promise<{
  reports: ReportedPost[];
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { reports: [] };
  }

  const { data, error } = await supabase
    .from('post_reports')
    .select('id, reel_id, reason, reporter_name, status, created_at')
    .order('created_at', { ascending: false });

  if (error) {
    return { reports: [], error: error.message };
  }

  const reports: ReportedPost[] = ((data || []) as ReportRow[]).map((row) => ({
    id: row.id,
    postId: row.reel_id,
    reason: row.reason,
    reportedBy: row.reporter_name,
    reportedAt: formatRelativeTime(row.created_at),
    status: row.status,
  }));

  return { reports };
}

export async function submitPostReportToSupabase(
  userId: string,
  reporterName: string,
  reelId: number,
  reason: string,
): Promise<{ report?: ReportedPost; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }

  const { data: existingOpen } = await supabase
    .from('post_reports')
    .select('id')
    .eq('reel_id', reelId)
    .eq('reported_by', userId)
    .eq('status', 'open')
    .maybeSingle();

  if (existingOpen) {
    return {
      error: 'You have already reported this post. Our team is reviewing it.',
    };
  }

  const { data, error } = await supabase
    .from('post_reports')
    .insert({
      reel_id: reelId,
      reported_by: userId,
      reporter_name: reporterName,
      reason,
      status: 'open',
    })
    .select('id, reel_id, reason, reporter_name, status, created_at')
    .single();

  if (error || !data) {
    if (error?.code === '23505') {
      return {
        error: 'You have already reported this post. Our team is reviewing it.',
      };
    }
    return { error: error?.message || 'Unable to submit report.' };
  }

  const row = data as ReportRow;
  return {
    report: {
      id: row.id,
      postId: row.reel_id,
      reason: row.reason,
      reportedBy: row.reporter_name,
      reportedAt: 'Just now',
      status: row.status,
    },
  };
}

export async function moderateReportedPostRpc(
  reportId: number,
  action: 'removed' | 'dismissed',
): Promise<{ error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }

  const { error } = await supabase.rpc('moderate_reported_post', {
    p_report_id: reportId,
    p_action: action,
  });

  if (error) {
    return { error: error.message };
  }
  return {};
}

export { fetchVisibleReels } from './reels';

