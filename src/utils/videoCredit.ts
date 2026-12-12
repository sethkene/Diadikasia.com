import type { VideoCredit } from '../types';

const CREDIT_MARKER_PREFIX = ' [[credit:v1:';
const CREDIT_MARKER_SUFFIX = ']]';

const BLOCKED_SCHEMES = /^(javascript|data|vbscript|file|blob):/i;

export function normalizeCreditSourceUrl(raw: string): {
  url?: string;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { url: undefined };
  }

  if (/\s/.test(trimmed) || BLOCKED_SCHEMES.test(trimmed)) {
    return {
      error:
        'Enter a valid http(s) source link (for example, https://youtube.com/@channel) or leave it blank.',
    };
  }

  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    if (
      (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
      !parsed.hostname ||
      !parsed.hostname.includes('.')
    ) {
      return {
        error:
          'Enter a valid website link (for example, https://youtube.com/@channel) or leave it blank.',
      };
    }
    return { url: parsed.toString() };
  } catch {
    return {
      error:
        'Enter a valid website link (for example, https://youtube.com/@channel) or leave it blank.',
    };
  }
}

export function getSafeExternalCreditUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  const { url, error } = normalizeCreditSourceUrl(raw);
  if (error || !url) return undefined;
  return url;
}

export function encodeOrganizationWithCredit(
  organization: string,
  credit?: VideoCredit,
): string {
  const cleanOrg = organization.trim();
  const cleanOwner = credit?.ownerName?.trim() || '';
  if (!cleanOwner) {
    return cleanOrg;
  }

  const safeUrl = getSafeExternalCreditUrl(credit?.sourceUrl);
  const payload: { o: string; u?: string } = safeUrl
    ? { o: cleanOwner, u: safeUrl }
    : { o: cleanOwner };

  return `${cleanOrg}${CREDIT_MARKER_PREFIX}${JSON.stringify(payload)}${CREDIT_MARKER_SUFFIX}`;
}

export function decodeOrganizationAndCredit(rawOrganization: string | null | undefined): {
  organization: string;
  credit?: VideoCredit;
} {
  const value = typeof rawOrganization === 'string' ? rawOrganization : '';
  const markerIndex = value.lastIndexOf(CREDIT_MARKER_PREFIX);

  if (markerIndex === -1 || !value.endsWith(CREDIT_MARKER_SUFFIX)) {
    return { organization: value.trim() };
  }

  const jsonSlice = value.slice(
    markerIndex + CREDIT_MARKER_PREFIX.length,
    value.length - CREDIT_MARKER_SUFFIX.length,
  );

  try {
    const parsed = JSON.parse(jsonSlice) as { o?: unknown; u?: unknown };
    const ownerName = typeof parsed.o === 'string' ? parsed.o.trim() : '';
    if (!ownerName) {
      return { organization: value.slice(0, markerIndex).trim() };
    }
    const sourceUrl =
      typeof parsed.u === 'string'
        ? getSafeExternalCreditUrl(parsed.u)
        : undefined;

    return {
      organization: value.slice(0, markerIndex).trim(),
      credit: sourceUrl ? { ownerName, sourceUrl } : { ownerName },
    };
  } catch {
    return { organization: value.trim() };
  }
}
