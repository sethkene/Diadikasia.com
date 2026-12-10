import type { EmailOtpType, User } from '@supabase/supabase-js';
import {
  isSupabaseConfigured,
  supabase,
  supabaseConfigError,
} from '../lib/supabase';
import type { UserProfile, UserRole } from '../types';
import {
  AVATAR_BUCKET,
  getAvatarStoragePath,
  isValidAvatarUserId,
  markAvatarRemoved,
  markAvatarUploaded,
  processAvatarImage,
  validateAvatarFile,
} from '../utils/avatar';
import { sanitizeClinicalTitle } from '../utils/clinicalTitle';

export const AUTH_EMAIL_REDIRECT_URL = 'https://diadikasia-com.ai.studio';

const ALLOWED_EMAIL_OTP_TYPES = new Set<string>([
  'signup',
  'invite',
  'magiclink',
  'recovery',
  'email_change',
  'email',
]);

export interface ProfileRow {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  bio: string | null;
  qualifications: string | null;
  youtube_handle: string | null;
  approved_at: string | null;
  can_review_videos: boolean;
  can_moderate_posts: boolean;
  share_practice_popups: boolean;
}

interface PublicDirectoryRow {
  id: string;
  name: string;
  role: UserRole;
  qualifications: string | null;
  youtube_handle: string | null;
  approved_at: string | null;
}

export interface AuthCallbackResult {
  handled: boolean;
  verified?: boolean;
  recovery?: boolean;
  type?: string;
  user?: UserProfile;
  error?: string;
}

export type OAuthProviderId = 'google' | 'apple';

export function isEmailVerified(
  user:
    | {
        email_confirmed_at?: string | null;
        app_metadata?: { provider?: string; providers?: string[] } | null;
      }
    | null
    | undefined,
): boolean {
  if (!user) return false;
  if (user.email_confirmed_at) return true;
  const provider = user.app_metadata?.provider;
  return provider === 'google' || provider === 'apple';
}

const VALID_USER_ROLES = new Set<UserRole>([
  'learner',
  'instructor',
  'sub_admin',
  'admin',
]);

export function normalizeUserRole(raw: unknown): UserRole | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim() as UserRole;
  return VALID_USER_ROLES.has(trimmed) ? trimmed : null;
}

export interface AuthoritativeProfileResult {
  profile: UserProfile | null;
  error?: string;
}

function formatOAuthProviderError(
  provider: OAuthProviderId,
  rawMessage: string,
): string {
  const label = provider === 'google' ? 'Google' : 'Apple';
  const lower = rawMessage.toLowerCase();
  if (
    lower.includes('provider is not enabled') ||
    lower.includes('unsupported provider')
  ) {
    return `${label} sign-in is not enabled yet in Supabase Authentication → Providers.`;
  }
  if (lower.includes('access_denied') || lower.includes('cancel')) {
    return `${label} sign-in was cancelled.`;
  }
  return rawMessage || `Unable to sign in with ${label}. Please try again.`;
}

function formatCallbackError(
  rawError: string | null,
  errorCode: string | null,
  errorDescription: string | null,
  isOAuth = false,
): string {
  const code = (errorCode || '').toLowerCase();
  const desc = (errorDescription || rawError || '').trim();
  if (
    desc.toLowerCase().includes('provider is not enabled') ||
    desc.toLowerCase().includes('unsupported provider')
  ) {
    return 'This sign-in provider is not enabled yet in Supabase Authentication settings.';
  }
  if (code === 'otp_expired' || desc.toLowerCase().includes('expired')) {
    return 'That confirmation link has expired or was already used. Sign in or request a new confirmation email.';
  }
  if (code === 'access_denied') {
    if (isOAuth) {
      return 'Sign-in was cancelled.';
    }
    if (!desc) {
      return 'Sign-in or email confirmation was cancelled. Please try again.';
    }
  }
  return (
    desc ||
    (isOAuth
      ? 'Unable to complete sign-in. Please try again.'
      : 'Unable to complete email confirmation. Please request a new confirmation link.')
  );
}

function cleanAuthCallbackUrlFromHistory(): void {
  if (typeof window === 'undefined' || !window.history?.replaceState) return;
  try {
    const url = new URL(window.location.href);
    const authParams = [
      'code',
      'token_hash',
      'type',
      'flow_id',
      'sb_flow_id',
      'error',
      'error_code',
      'error_description',
    ];
    for (const key of authParams) {
      url.searchParams.delete(key);
    }

    const hashRaw = url.hash.startsWith('#') ? url.hash.slice(1) : url.hash;
    if (hashRaw) {
      const hashParams = new URLSearchParams(hashRaw);
      if (
        hashParams.has('access_token') ||
        hashParams.has('refresh_token') ||
        hashParams.has('error') ||
        hashParams.has('error_description') ||
        hashParams.has('error_code') ||
        hashParams.has('type')
      ) {
        url.hash = '';
      }
    }

    const cleanRelative = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(null, '', cleanRelative || '/');
  } catch {
    // ignore history cleanup errors in restricted frames
  }
}

async function completeSupabaseAuthFromCallbackParts(params: {
  search: string;
  hash: string;
  isOAuth?: boolean;
  cleanHistory?: boolean;
}): Promise<AuthCallbackResult> {
  const searchParams = new URLSearchParams(params.search);
  const hashRaw = params.hash.startsWith('#')
    ? params.hash.slice(1)
    : params.hash;
  const hashParams = new URLSearchParams(hashRaw);

  const urlError = searchParams.get('error') || hashParams.get('error');
  const urlErrorCode =
    searchParams.get('error_code') || hashParams.get('error_code');
  const urlErrorDesc =
    searchParams.get('error_description') ||
    hashParams.get('error_description');

  const code = searchParams.get('code');
  const flowId =
    searchParams.get('sb_flow_id') || searchParams.get('flow_id');
  const tokenHash = searchParams.get('token_hash');
  const queryType = searchParams.get('type');
  const hashType = hashParams.get('type');
  const accessToken = hashParams.get('access_token');
  const refreshToken = hashParams.get('refresh_token');

  const hasCallbackParams = Boolean(
    urlError ||
      urlErrorCode ||
      urlErrorDesc ||
      code ||
      (tokenHash && queryType) ||
      (accessToken && refreshToken),
  );

  if (!hasCallbackParams) {
    return { handled: false };
  }

  if (urlError || urlErrorCode || urlErrorDesc) {
    if (params.cleanHistory) cleanAuthCallbackUrlFromHistory();
    return {
      handled: true,
      error: formatCallbackError(
        urlError,
        urlErrorCode,
        urlErrorDesc,
        Boolean(params.isOAuth),
      ),
    };
  }

  if (!isSupabaseConfigured || !supabase) {
    if (params.cleanHistory) cleanAuthCallbackUrlFromHistory();
    return { handled: true, error: supabaseConfigError };
  }

  const callbackType = (queryType || hashType || '').toLowerCase();
  let establishedUser: User | null = null;
  let establishedError: string | null = null;

  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(
      code,
      flowId ? { flowId } : undefined,
    );
    if (error) {
      establishedError = error.message;
    } else {
      establishedUser = data.session?.user || data.user || null;
    }
  } else if (tokenHash && queryType) {
    if (!ALLOWED_EMAIL_OTP_TYPES.has(callbackType)) {
      establishedError = 'Unsupported verification link type.';
    } else {
      const { data, error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: callbackType as EmailOtpType,
      });
      if (error) {
        establishedError = error.message;
      } else {
        establishedUser = data.session?.user || data.user || null;
      }
    }
  } else if (accessToken && refreshToken) {
    const { data, error } = await supabase.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    if (error) {
      establishedError = error.message;
    } else {
      establishedUser = data.session?.user || data.user || null;
    }
  }

  if (params.cleanHistory) cleanAuthCallbackUrlFromHistory();

  if (establishedError) {
    return {
      handled: true,
      error: formatCallbackError(
        establishedError,
        null,
        establishedError,
        Boolean(params.isOAuth),
      ),
    };
  }

  if (!establishedUser) {
    return {
      handled: true,
      error: params.isOAuth
        ? 'Unable to complete sign-in. Please try again.'
        : 'Email verification completed, please sign in with your email and password.',
    };
  }

  if (!isEmailVerified(establishedUser)) {
    await supabase.auth.signOut();
    return {
      handled: true,
      error:
        'Your email has not been confirmed yet. Please open the confirmation link in your email.',
    };
  }

  if (callbackType === 'recovery') {
    return {
      handled: true,
      recovery: true,
      type: 'recovery',
    };
  }

  const { profile, error: profileError } = await fetchAuthoritativeMyProfile(
    establishedUser.id,
  );
  if (!profile) {
    return {
      handled: true,
      error:
        profileError ||
        'Unable to load your profile from the database. Please try signing in.',
    };
  }

  const provider = establishedUser.app_metadata?.provider;
  const resolvedType =
    params.isOAuth || provider === 'google' || provider === 'apple'
      ? 'oauth'
      : callbackType || 'signup';

  return {
    handled: true,
    verified: true,
    type: resolvedType,
    user: profile,
  };
}

let inFlightCallbackPromise: Promise<AuthCallbackResult> | null = null;

export function processAuthCallbackFromUrl(): Promise<AuthCallbackResult> {
  if (inFlightCallbackPromise) {
    return inFlightCallbackPromise;
  }

  inFlightCallbackPromise = (async (): Promise<AuthCallbackResult> => {
    if (typeof window === 'undefined') {
      return { handled: false };
    }

    return completeSupabaseAuthFromCallbackParts({
      search: window.location.search,
      hash: window.location.hash,
      cleanHistory: true,
    });
  })().finally(() => {
    inFlightCallbackPromise = null;
  });

  return inFlightCallbackPromise;
}

export function mapProfileRowToUser(row: ProfileRow): UserProfile {
  const role = normalizeUserRole(row.role) ?? 'learner';
  const clinicalTitle =
    sanitizeClinicalTitle(row.bio) ||
    (role === 'learner' ? sanitizeClinicalTitle(row.qualifications) : '');
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role,
    clinicalTitle: clinicalTitle || undefined,
    qualifications:
      role === 'instructor' ? row.qualifications || undefined : undefined,
    youtubeHandle: row.youtube_handle || undefined,
    approvedAt: row.approved_at || undefined,
    permissions:
      role === 'sub_admin'
        ? {
            canReviewVideos: Boolean(row.can_review_videos),
            canModeratePosts: Boolean(row.can_moderate_posts),
          }
        : undefined,
    sharePracticePopups: row.share_practice_popups,
  };
}

export async function fetchAuthoritativeMyProfile(
  userId: string,
): Promise<AuthoritativeProfileResult> {
  if (!isSupabaseConfigured || !supabase) {
    return { profile: null, error: supabaseConfigError };
  }

  const { data, error } = await supabase
    .from('profiles')
    .select(
      'id, email, name, role, bio, qualifications, youtube_handle, approved_at, can_review_videos, can_moderate_posts, share_practice_popups',
    )
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    return { profile: null, error: error.message };
  }

  if (data) {
    const role = normalizeUserRole((data as ProfileRow).role);
    if (!role) {
      return {
        profile: null,
        error: 'Account profile contains an unrecognized role.',
      };
    }
    return { profile: mapProfileRowToUser(data as ProfileRow) };
  }

  // Provision missing row via security-definer RPC only when no row exists
  const { data: ensured, error: rpcErr } = await supabase.rpc('ensure_my_profile');
  if (rpcErr || !ensured) {
    return {
      profile: null,
      error: rpcErr?.message || 'Account profile could not be retrieved.',
    };
  }

  const ensuredRole = normalizeUserRole((ensured as ProfileRow).role);
  if (!ensuredRole) {
    return {
      profile: null,
      error: 'Account profile contains an unrecognized role.',
    };
  }

  return { profile: mapProfileRowToUser(ensured as ProfileRow) };
}

export async function fetchMyProfile(userId: string): Promise<UserProfile | null> {
  const { profile } = await fetchAuthoritativeMyProfile(userId);
  return profile;
}

export function subscribeToMyProfileChanges(
  userId: string,
  onChange: (profile: UserProfile) => void,
): () => void {
  if (!isSupabaseConfigured || !supabase || !userId) {
    return () => {};
  }

  const client = supabase;
  const channel = client
    .channel(`profile-role-sync-${userId}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'profiles',
        filter: `id=eq.${userId}`,
      },
      () => {
        void fetchAuthoritativeMyProfile(userId).then(({ profile }) => {
          if (profile) onChange(profile);
        });
      },
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

export async function fetchDirectoryProfiles(
  isAdmin = false,
): Promise<UserProfile[]> {
  if (!isSupabaseConfigured || !supabase) return [];

  if (isAdmin) {
    const { data, error } = await supabase
      .from('profiles')
      .select(
        'id, email, name, role, bio, qualifications, youtube_handle, approved_at, can_review_videos, can_moderate_posts, share_practice_popups',
      )
      .order('created_at', { ascending: true });

    if (!error && data) {
      return (data as ProfileRow[]).map(mapProfileRowToUser);
    }
  }

  const { data, error } = await supabase.rpc('get_public_directory');
  if (error || !data) return [];

  return (data as PublicDirectoryRow[]).flatMap((row) => {
    const role = normalizeUserRole(row.role);
    if (!role) return [];
    const clinicalTitle =
      role === 'learner' ? sanitizeClinicalTitle(row.qualifications) : '';
    return [
      {
        id: row.id,
        email: '',
        name: row.name,
        role,
        clinicalTitle: clinicalTitle || undefined,
        qualifications:
          role === 'instructor' ? row.qualifications || undefined : undefined,
        youtubeHandle: row.youtube_handle || undefined,
        approvedAt: row.approved_at || undefined,
      },
    ];
  });
}

export async function signInWithSupabase(
  email: string,
  password: string,
): Promise<{
  user?: UserProfile;
  needsEmailConfirmation?: boolean;
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    if (error.message.toLowerCase().includes('email not confirmed')) {
      return {
        needsEmailConfirmation: true,
        error:
          'Your email has not been confirmed yet. Open the confirmation link in your email or resend it below.',
      };
    }
    return { error: error.message };
  }

  if (!data.user || !data.session) {
    return { error: 'Unable to sign in. Please verify your email and try again.' };
  }

  if (!isEmailVerified(data.user)) {
    await supabase.auth.signOut();
    return {
      needsEmailConfirmation: true,
      error:
        'Your email has not been confirmed yet. Open the confirmation link in your email or resend it below.',
    };
  }

  const { profile, error: profileError } = await fetchAuthoritativeMyProfile(
    data.user.id,
  );
  if (!profile) {
    await supabase.auth.signOut();
    return {
      error:
        profileError ||
        'Unable to load your profile from the database. Please try again.',
    };
  }

  return { user: profile };
}

export async function signUpWithSupabase(
  name: string,
  email: string,
  password: string,
): Promise<{
  user?: UserProfile;
  needsEmailConfirmation?: boolean;
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        name,
      },
      emailRedirectTo: AUTH_EMAIL_REDIRECT_URL,
    },
  });

  if (error) {
    const msg = error.message.toLowerCase();
    if (
      msg.includes('already registered') ||
      msg.includes('already exists') ||
      msg.includes('user already')
    ) {
      return {
        error: 'An account with that email already exists. Please sign in.',
      };
    }
    return { error: error.message };
  }

  if (!data.user) {
    return { error: 'Account creation failed. Please try again.' };
  }

  // Supabase returns an obfuscated user with identities: [] when the email is already registered & confirmed
  if (
    Array.isArray(data.user.identities) &&
    data.user.identities.length === 0
  ) {
    return {
      error:
        'An account with that email already exists. Please sign in or reset your password.',
    };
  }

  // Enforce email verification: never admit an unverified user into the authenticated app
  if (!data.session || !isEmailVerified(data.user)) {
    if (data.session) {
      await supabase.auth.signOut();
    }
    return { needsEmailConfirmation: true };
  }

  const { profile, error: profileError } = await fetchAuthoritativeMyProfile(
    data.user.id,
  );
  if (!profile) {
    return {
      error:
        profileError ||
        'Account created, but unable to load your profile. Please sign in.',
    };
  }
  return { user: profile };
}

export async function verifySignupOtp(
  email: string,
  token: string,
): Promise<{ user?: UserProfile; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }

  const { data, error } = await supabase.auth.verifyOtp({
    email,
    token: token.trim(),
    type: 'signup',
  });

  if (error) {
    return { error: error.message };
  }

  if (data.user && data.session) {
    if (!isEmailVerified(data.user)) {
      await supabase.auth.signOut();
      return {
        error:
          'Email confirmation is still pending. Please open the confirmation link in your email.',
      };
    }
    const { profile, error: profileError } = await fetchAuthoritativeMyProfile(
      data.user.id,
    );
    if (!profile) {
      return {
        error:
          profileError ||
          'Email verified, but unable to load your profile. Please sign in.',
      };
    }
    return { user: profile };
  }

  return { error: 'Verification succeeded, please sign in.' };
}

export async function resendSignupOtp(
  email: string,
): Promise<{ error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }

  const { error } = await supabase.auth.resend({
    type: 'signup',
    email,
    options: {
      emailRedirectTo: AUTH_EMAIL_REDIRECT_URL,
    },
  });

  if (error) {
    return { error: error.message };
  }
  return {};
}

export async function requestPasswordReset(
  email: string,
): Promise<{ error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: AUTH_EMAIL_REDIRECT_URL,
  });
  if (error) {
    return { error: error.message };
  }
  return {};
}

export async function verifyRecoveryOtpAndSetPassword(
  email: string,
  token: string,
  newPassword: string,
): Promise<{ user?: UserProfile; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }

  const { data, error } = await supabase.auth.verifyOtp({
    email,
    token: token.trim(),
    type: 'recovery',
  });

  if (error) {
    return { error: error.message };
  }

  const { error: updateErr } = await supabase.auth.updateUser({
    password: newPassword,
  });

  if (updateErr) {
    return { error: updateErr.message };
  }

  if (data.user && data.session) {
    if (!isEmailVerified(data.user)) {
      await supabase.auth.signOut();
      return {
        error: 'Please confirm your email address before signing in.',
      };
    }
    const { profile, error: profileError } = await fetchAuthoritativeMyProfile(
      data.user.id,
    );
    if (!profile) {
      return {
        error:
          profileError ||
          'Password updated, but unable to load your profile. Please sign in.',
      };
    }
    return { user: profile };
  }

  return {};
}

export async function updatePasswordForRecoverySession(
  newPassword: string,
): Promise<{ user?: UserProfile; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }

  const { data, error: updateErr } = await supabase.auth.updateUser({
    password: newPassword,
  });

  if (updateErr) {
    return { error: updateErr.message };
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const activeUser = sessionData.session?.user || data.user;

  if (!activeUser || !sessionData.session) {
    return {
      error: 'Password updated. Please sign in with your new password.',
    };
  }

  if (!isEmailVerified(activeUser)) {
    await supabase.auth.signOut();
    return {
      error: 'Please confirm your email address before signing in.',
    };
  }

  const { profile, error: profileError } = await fetchAuthoritativeMyProfile(
    activeUser.id,
  );
  if (!profile) {
    return {
      error:
        profileError ||
        'Password updated, but unable to load your profile. Please sign in.',
    };
  }
  return { user: profile };
}

export async function updateMySharePopupsPreference(
  userId: string,
  enabled: boolean,
): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  await supabase
    .from('profiles')
    .update({ share_practice_popups: enabled })
    .eq('id', userId);
}

export async function updateMyClinicalTitle(
  userId: string,
  userRole: UserRole,
  title: string,
): Promise<{ clinicalTitle: string; error?: string }> {
  const cleaned = sanitizeClinicalTitle(title);
  if (!isSupabaseConfigured || !supabase) {
    return { clinicalTitle: cleaned };
  }

  const patch: Record<string, string | null> = {
    bio: cleaned || null,
  };
  // Mirror optional title into qualifications for standard accounts so the
  // existing public directory RPC displays it in Friends & Discover immediately.
  if (userRole === 'learner') {
    patch.qualifications = cleaned || null;
  }

  const { error } = await supabase
    .from('profiles')
    .update(patch)
    .eq('id', userId);

  if (error) {
    return { clinicalTitle: cleaned, error: error.message };
  }

  // Keep author_role in sync on this user's own community Reels
  if (userRole === 'learner') {
    await supabase
      .from('reels')
      .update({ author_role: cleaned })
      .eq('author_id', userId);
  }

  return { clinicalTitle: cleaned };
}

export async function signInWithOAuthProvider(
  provider: OAuthProviderId,
): Promise<{
  user?: UserProfile;
  redirected?: boolean;
  cancelled?: boolean;
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }
  if (typeof window === 'undefined') {
    return { error: 'Sign-in is only available in a browser.' };
  }

  const redirectTo = `${window.location.origin}/auth-callback.html`;
  const providerQueryParams =
    provider === 'google' ? { prompt: 'select_account' } : undefined;

  let isEmbeddedIframe = false;
  try {
    isEmbeddedIframe = window.self !== window.top;
  } catch {
    isEmbeddedIframe = true;
  }

  // Top-level browser: use standard PKCE redirect flow
  if (!isEmbeddedIframe) {
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo,
        queryParams: providerQueryParams,
      },
    });
    if (error) {
      return { error: formatOAuthProviderError(provider, error.message) };
    }
    return { redirected: true };
  }

  // Embedded iframe (e.g. preview): open provider auth URL in a popup to avoid X-Frame-Options blocks
  const width = 520;
  const height = 680;
  const left = Math.max(
    0,
    Math.round(window.screenX + (window.outerWidth - width) / 2),
  );
  const top = Math.max(
    0,
    Math.round(window.screenY + (window.outerHeight - height) / 2),
  );
  const popup = window.open(
    'about:blank',
    'diadikasia_oauth_popup',
    `width=${width},height=${height},left=${left},top=${top},popup=yes`,
  );

  if (!popup) {
    return {
      error:
        'Pop-ups were blocked by your browser. Please allow pop-ups for this site and try again.',
    };
  }

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo,
      skipBrowserRedirect: true,
      queryParams: providerQueryParams,
    },
  });

  if (error || !data?.url) {
    try {
      popup.close();
    } catch {
      // ignore close errors
    }
    return {
      error: formatOAuthProviderError(provider, error?.message || ''),
    };
  }

  try {
    const parsed = new URL(data.url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('Invalid OAuth URL protocol');
    }
    popup.location.href = parsed.toString();
  } catch {
    try {
      popup.close();
    } catch {
      // ignore close errors
    }
    return {
      error: formatOAuthProviderError(provider, 'Invalid authorization URL.'),
    };
  }

  return new Promise((resolve) => {
    let settled = false;

    const cleanup = () => {
      window.removeEventListener('message', handleMessage);
      window.clearInterval(pollTimer);
      window.clearTimeout(timeoutTimer);
    };

    const finish = (result: {
      user?: UserProfile;
      cancelled?: boolean;
      error?: string;
    }) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.source !== popup) return;
      const payload = event.data as
        | { type?: unknown; search?: unknown; hash?: unknown }
        | null
        | undefined;
      if (!payload || payload.type !== 'DIADIKASIA_OAUTH_CALLBACK') return;

      const search = typeof payload.search === 'string' ? payload.search : '';
      const hash = typeof payload.hash === 'string' ? payload.hash : '';

      void completeSupabaseAuthFromCallbackParts({
        search,
        hash,
        isOAuth: true,
        cleanHistory: false,
      }).then((res) => {
        if (res.error) {
          finish({ error: formatOAuthProviderError(provider, res.error) });
        } else if (res.user) {
          finish({ user: res.user });
        } else {
          finish({ cancelled: true });
        }
      });
    };

    window.addEventListener('message', handleMessage);

    const pollTimer = window.setInterval(() => {
      if (!popup.closed) return;
      cleanup();
      // If COOP severed window.opener, still check if a session was established
      void supabase?.auth.getSession().then(async ({ data: sessionData }) => {
        const sessionUser = sessionData.session?.user;
        if (sessionUser && isEmailVerified(sessionUser)) {
          const { profile, error: profileError } =
            await fetchAuthoritativeMyProfile(sessionUser.id);
          if (profile) {
            finish({ user: profile });
            return;
          }
          if (profileError) {
            finish({ error: profileError });
            return;
          }
        }
        finish({ cancelled: true });
      });
    }, 450);

    const timeoutTimer = window.setTimeout(() => {
      try {
        if (!popup.closed) popup.close();
      } catch {
        // ignore close errors
      }
      finish({ error: 'Sign-in timed out. Please try again.' });
    }, 5 * 60 * 1000);
  });
}

export async function uploadMyAvatar(
  userId: string | undefined,
  file: File,
): Promise<{ avatarUrl?: string; error?: string }> {
  const validationError = validateAvatarFile(file);
  if (validationError) {
    return { error: validationError };
  }

  let processed: { blob: Blob; dataUrl: string };
  try {
    processed = await processAvatarImage(file);
  } catch (err) {
    return {
      error:
        err instanceof Error
          ? err.message
          : 'Unable to process profile photo.',
    };
  }

  if (!isSupabaseConfigured || !supabase || !isValidAvatarUserId(userId)) {
    return { avatarUrl: processed.dataUrl };
  }

  const storagePath = getAvatarStoragePath(userId);

  // Remove any previous avatar object first so upload uses INSERT policy cleanly
  await supabase.storage.from(AVATAR_BUCKET).remove([storagePath]);

  const { error: uploadError } = await supabase.storage
    .from(AVATAR_BUCKET)
    .upload(storagePath, processed.blob, {
      upsert: false,
      contentType: 'image/jpeg',
      cacheControl: '60',
    });

  if (uploadError) {
    return { error: uploadError.message };
  }

  const { data: urlData } = supabase.storage
    .from(AVATAR_BUCKET)
    .getPublicUrl(storagePath);

  const versionedUrl = `${urlData.publicUrl}?v=${Date.now()}`;
  markAvatarUploaded(userId, versionedUrl);

  return { avatarUrl: versionedUrl };
}

export async function removeMyAvatar(
  userId: string | undefined,
): Promise<{ error?: string }> {
  if (!isSupabaseConfigured || !supabase || !isValidAvatarUserId(userId)) {
    return {};
  }

  const storagePath = getAvatarStoragePath(userId);
  const { error } = await supabase.storage
    .from(AVATAR_BUCKET)
    .remove([storagePath]);

  if (error) {
    return { error: error.message };
  }

  markAvatarRemoved(userId);
  return {};
}

export async function signOutSupabase(): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  await supabase.auth.signOut();
}
