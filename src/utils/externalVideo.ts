import type { ExternalVideoProvider } from '../types';

export interface ParsedExternalVideo {
  provider: ExternalVideoProvider;
  providerLabel: string;
  videoId: string;
  canonicalUrl: string;
  embedUrl: string;
  thumbnailUrl?: string;
  isShort?: boolean;
}

export interface ExternalVideoValidationResult {
  valid: boolean;
  parsed?: ParsedExternalVideo;
  error?: string;
}

export const SUPPORTED_EXTERNAL_PROVIDERS: ReadonlyArray<{
  id: ExternalVideoProvider;
  label: string;
  examples: string;
}> = [
  {
    id: 'youtube',
    label: 'YouTube',
    examples: 'youtube.com/watch?v=..., youtu.be/..., youtube.com/shorts/...',
  },
  {
    id: 'vimeo',
    label: 'Vimeo',
    examples: 'vimeo.com/123456789, player.vimeo.com/video/123456789',
  },
  {
    id: 'dailymotion',
    label: 'Dailymotion',
    examples: 'dailymotion.com/video/x8abcde, dai.ly/x8abcde',
  },
  {
    id: 'loom',
    label: 'Loom',
    examples: 'loom.com/share/..., loom.com/embed/...',
  },
  {
    id: 'wistia',
    label: 'Wistia',
    examples: 'company.wistia.com/medias/..., fast.wistia.net/embed/iframe/...',
  },
];

const PROVIDER_LABELS: Record<ExternalVideoProvider, string> = {
  youtube: 'YouTube',
  vimeo: 'Vimeo',
  dailymotion: 'Dailymotion',
  loom: 'Loom',
  wistia: 'Wistia',
};

const BLOCKED_SCHEMES = /^(javascript|data|vbscript|file|blob|about):/i;
const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const VIMEO_ID_RE = /^\d{6,12}$/;
const VIMEO_HASH_RE = /^[a-fA-F0-9]{6,20}$/;
const DAILYMOTION_ID_RE = /^[A-Za-z0-9]{5,12}$/;
const LOOM_ID_RE = /^[a-fA-F0-9]{24,36}$/;
const WISTIA_ID_RE = /^[A-Za-z0-9]{8,16}$/;
const WISTIA_SUBDOMAIN_RE = /^[a-z0-9-]+$/;

export function isSupportedExternalProvider(
  value: unknown,
): value is ExternalVideoProvider {
  return (
    value === 'youtube' ||
    value === 'vimeo' ||
    value === 'dailymotion' ||
    value === 'loom' ||
    value === 'wistia'
  );
}

export function getExternalProviderLabel(
  provider: ExternalVideoProvider,
): string {
  return PROVIDER_LABELS[provider];
}

export function buildExternalEmbedUrl(
  provider: ExternalVideoProvider,
  videoId: string,
  options?: { vimeoHash?: string },
): string | undefined {
  const cleanId = videoId.trim();
  if (!cleanId) return undefined;

  switch (provider) {
    case 'youtube':
      if (!YOUTUBE_ID_RE.test(cleanId)) return undefined;
      return `https://www.youtube-nocookie.com/embed/${cleanId}?rel=0&modestbranding=1`;
    case 'vimeo': {
      if (!VIMEO_ID_RE.test(cleanId)) return undefined;
      const hash = options?.vimeoHash?.trim();
      if (hash && VIMEO_HASH_RE.test(hash)) {
        return `https://player.vimeo.com/video/${cleanId}?h=${hash}&dnt=1`;
      }
      return `https://player.vimeo.com/video/${cleanId}?dnt=1`;
    }
    case 'dailymotion':
      if (!DAILYMOTION_ID_RE.test(cleanId)) return undefined;
      return `https://geo.dailymotion.com/player.html?video=${cleanId}`;
    case 'loom':
      if (!LOOM_ID_RE.test(cleanId)) return undefined;
      return `https://www.loom.com/embed/${cleanId}`;
    case 'wistia':
      if (!WISTIA_ID_RE.test(cleanId)) return undefined;
      return `https://fast.wistia.net/embed/iframe/${cleanId}`;
    default:
      return undefined;
  }
}

export function buildExternalThumbnailUrl(
  provider: ExternalVideoProvider,
  videoId: string,
): string | undefined {
  const cleanId = videoId.trim();
  if (provider === 'youtube' && YOUTUBE_ID_RE.test(cleanId)) {
    return `https://i.ytimg.com/vi/${cleanId}/hqdefault.jpg`;
  }
  return undefined;
}

function buildCanonicalWatchUrl(
  provider: ExternalVideoProvider,
  videoId: string,
  options?: { isShort?: boolean; vimeoHash?: string },
): string {
  switch (provider) {
    case 'youtube':
      return options?.isShort
        ? `https://www.youtube.com/shorts/${videoId}`
        : `https://www.youtube.com/watch?v=${videoId}`;
    case 'vimeo':
      return options?.vimeoHash && VIMEO_HASH_RE.test(options.vimeoHash)
        ? `https://vimeo.com/${videoId}/${options.vimeoHash}`
        : `https://vimeo.com/${videoId}`;
    case 'dailymotion':
      return `https://www.dailymotion.com/video/${videoId}`;
    case 'loom':
      return `https://www.loom.com/share/${videoId}`;
    case 'wistia':
      return `https://fast.wistia.net/embed/iframe/${videoId}`;
  }
}

function normalizeInputUrl(raw: string): { parsed?: URL; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { error: 'Paste a video URL from YouTube, Vimeo, Dailymotion, Loom, or Wistia.' };
  }

  if (/\s/.test(trimmed) || BLOCKED_SCHEMES.test(trimmed)) {
    return { error: 'Enter a valid HTTPS video link.' };
  }

  if (/^http:\/\//i.test(trimmed)) {
    return { error: 'Only secure HTTPS video links are supported.' };
  }

  const candidate = /^https:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  try {
    const url = new URL(candidate);
    if (url.protocol !== 'https:' || !url.hostname || !url.hostname.includes('.')) {
      return { error: 'Enter a valid HTTPS video link.' };
    }
    if (url.username || url.password) {
      return { error: 'Video links cannot include embedded credentials.' };
    }
    return { parsed: url };
  } catch {
    return { error: 'Enter a valid HTTPS video link.' };
  }
}

function parseYouTube(url: URL): ExternalVideoValidationResult | null {
  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split('/').filter(Boolean);

  const isShortHost = host === 'youtu.be' || host === 'www.youtu.be';
  const isMainHost =
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'youtube-nocookie.com' ||
    host === 'www.youtube-nocookie.com';

  if (!isShortHost && !isMainHost) return null;

  let videoId = '';
  let isShort = false;

  if (isShortHost) {
    videoId = segments[0] || '';
  } else if (segments[0] === 'watch') {
    videoId = url.searchParams.get('v') || '';
  } else if (segments[0] === 'shorts') {
    videoId = segments[1] || '';
    isShort = true;
  } else if (
    segments[0] === 'embed' ||
    segments[0] === 'live' ||
    segments[0] === 'v'
  ) {
    videoId = segments[1] || '';
  }

  if (!YOUTUBE_ID_RE.test(videoId)) {
    return {
      valid: false,
      error:
        'Could not find a valid YouTube video ID. Paste a direct video, Short, or youtu.be link.',
    };
  }

  const embedUrl = buildExternalEmbedUrl('youtube', videoId);
  if (!embedUrl) {
    return { valid: false, error: 'Invalid YouTube video ID.' };
  }

  return {
    valid: true,
    parsed: {
      provider: 'youtube',
      providerLabel: isShort ? 'YouTube Shorts' : 'YouTube',
      videoId,
      canonicalUrl: buildCanonicalWatchUrl('youtube', videoId, { isShort }),
      embedUrl,
      thumbnailUrl: buildExternalThumbnailUrl('youtube', videoId),
      isShort,
    },
  };
}

function parseVimeo(url: URL): ExternalVideoValidationResult | null {
  const host = url.hostname.toLowerCase();
  if (
    host !== 'vimeo.com' &&
    host !== 'www.vimeo.com' &&
    host !== 'player.vimeo.com'
  ) {
    return null;
  }

  const segments = url.pathname.split('/').filter(Boolean);
  let videoId = '';
  let vimeoHash = url.searchParams.get('h') || undefined;

  if (host === 'player.vimeo.com') {
    if (segments[0] === 'video' && segments[1]) {
      videoId = segments[1];
    }
  } else if (segments.length >= 1) {
    if (VIMEO_ID_RE.test(segments[0])) {
      videoId = segments[0];
      if (!vimeoHash && segments[1] && VIMEO_HASH_RE.test(segments[1])) {
        vimeoHash = segments[1];
      }
    } else if (
      (segments[0] === 'channels' || segments[0] === 'ondemand') &&
      segments[2] &&
      VIMEO_ID_RE.test(segments[2])
    ) {
      videoId = segments[2];
    } else if (
      segments[0] === 'groups' &&
      segments[2] === 'videos' &&
      segments[3] &&
      VIMEO_ID_RE.test(segments[3])
    ) {
      videoId = segments[3];
    } else if (
      segments[0] === 'album' &&
      segments[2] === 'video' &&
      segments[3] &&
      VIMEO_ID_RE.test(segments[3])
    ) {
      videoId = segments[3];
    } else if (
      segments[0] === 'manage' &&
      segments[1] === 'videos' &&
      segments[2] &&
      VIMEO_ID_RE.test(segments[2])
    ) {
      videoId = segments[2];
      if (!vimeoHash && segments[3] && VIMEO_HASH_RE.test(segments[3])) {
        vimeoHash = segments[3];
      }
    }
  }

  if (vimeoHash && !VIMEO_HASH_RE.test(vimeoHash)) {
    vimeoHash = undefined;
  }

  if (!VIMEO_ID_RE.test(videoId)) {
    return {
      valid: false,
      error:
        'Could not find a valid Vimeo video ID. Use a direct link like https://vimeo.com/123456789.',
    };
  }

  const embedUrl = buildExternalEmbedUrl('vimeo', videoId, { vimeoHash });
  if (!embedUrl) {
    return { valid: false, error: 'Invalid Vimeo video ID.' };
  }

  return {
    valid: true,
    parsed: {
      provider: 'vimeo',
      providerLabel: 'Vimeo',
      videoId,
      canonicalUrl: buildCanonicalWatchUrl('vimeo', videoId, { vimeoHash }),
      embedUrl,
    },
  };
}

function parseDailymotion(url: URL): ExternalVideoValidationResult | null {
  const host = url.hostname.toLowerCase();
  const isShort = host === 'dai.ly';
  const isMain =
    host === 'dailymotion.com' ||
    host === 'www.dailymotion.com' ||
    host === 'geo.dailymotion.com';

  if (!isShort && !isMain) return null;

  const segments = url.pathname.split('/').filter(Boolean);
  let videoId = '';

  if (isShort) {
    videoId = segments[0] || '';
  } else if (host === 'geo.dailymotion.com') {
    videoId = url.searchParams.get('video') || '';
  } else if (segments[0] === 'video' && segments[1]) {
    videoId = segments[1].split('_')[0];
  } else if (segments[0] === 'embed' && segments[1] === 'video' && segments[2]) {
    videoId = segments[2].split('_')[0];
  }

  if (!DAILYMOTION_ID_RE.test(videoId)) {
    return {
      valid: false,
      error:
        'Could not find a valid Dailymotion video ID. Use a link like https://www.dailymotion.com/video/x8abcde.',
    };
  }

  const embedUrl = buildExternalEmbedUrl('dailymotion', videoId);
  if (!embedUrl) {
    return { valid: false, error: 'Invalid Dailymotion video ID.' };
  }

  return {
    valid: true,
    parsed: {
      provider: 'dailymotion',
      providerLabel: 'Dailymotion',
      videoId,
      canonicalUrl: buildCanonicalWatchUrl('dailymotion', videoId),
      embedUrl,
    },
  };
}

function parseLoom(url: URL): ExternalVideoValidationResult | null {
  const host = url.hostname.toLowerCase();
  if (host !== 'loom.com' && host !== 'www.loom.com') return null;

  const segments = url.pathname.split('/').filter(Boolean);
  let videoId = '';
  if ((segments[0] === 'share' || segments[0] === 'embed') && segments[1]) {
    videoId = segments[1];
  }

  if (!LOOM_ID_RE.test(videoId)) {
    return {
      valid: false,
      error:
        'Could not find a valid Loom video ID. Use a link like https://www.loom.com/share/<id>.',
    };
  }

  const embedUrl = buildExternalEmbedUrl('loom', videoId);
  if (!embedUrl) {
    return { valid: false, error: 'Invalid Loom video ID.' };
  }

  return {
    valid: true,
    parsed: {
      provider: 'loom',
      providerLabel: 'Loom',
      videoId,
      canonicalUrl: buildCanonicalWatchUrl('loom', videoId),
      embedUrl,
    },
  };
}

function parseWistia(url: URL): ExternalVideoValidationResult | null {
  const host = url.hostname.toLowerCase();
  const isFast = host === 'fast.wistia.net' || host === 'fast.wistia.com';
  const isSubdomainWistia =
    host.endsWith('.wistia.com') &&
    WISTIA_SUBDOMAIN_RE.test(host.slice(0, -'.wistia.com'.length));

  if (!isFast && !isSubdomainWistia) return null;

  const segments = url.pathname.split('/').filter(Boolean);
  let videoId = '';
  if (segments[0] === 'medias' && segments[1]) {
    videoId = segments[1];
  } else if (
    segments[0] === 'embed' &&
    (segments[1] === 'iframe' || segments[1] === 'medias') &&
    segments[2]
  ) {
    videoId = segments[2].replace(/\.jsonp$/i, '');
  }

  if (!WISTIA_ID_RE.test(videoId)) {
    return {
      valid: false,
      error:
        'Could not find a valid Wistia media ID. Use a direct Wistia media or embed link.',
    };
  }

  const embedUrl = buildExternalEmbedUrl('wistia', videoId);
  if (!embedUrl) {
    return { valid: false, error: 'Invalid Wistia media ID.' };
  }

  return {
    valid: true,
    parsed: {
      provider: 'wistia',
      providerLabel: 'Wistia',
      videoId,
      canonicalUrl: buildCanonicalWatchUrl('wistia', videoId),
      embedUrl,
    },
  };
}

export function parseExternalVideoUrl(raw: string): ExternalVideoValidationResult {
  const { parsed: url, error } = normalizeInputUrl(raw);
  if (!url || error) {
    return { valid: false, error: error || 'Enter a valid HTTPS video link.' };
  }

  const parsers = [
    parseYouTube,
    parseVimeo,
    parseDailymotion,
    parseLoom,
    parseWistia,
  ];

  for (const parser of parsers) {
    const result = parser(url);
    if (result) return result;
  }

  return {
    valid: false,
    error:
      'This website is not in the supported embed list yet. Use a direct link from YouTube (including Shorts), Vimeo, Dailymotion, Loom, or Wistia.',
  };
}

/**
 * Safely resolves an external embed configuration from a stored procedure or
 * submission record. Never returns an embed URL unless reconstructed from a
 * strictly validated allowlisted provider and video ID.
 */
export function resolveExternalVideoEmbed(params: {
  externalVideoUrl?: string | null;
  videoProvider?: ExternalVideoProvider | string | null;
  externalVideoId?: string | null;
  videoUrl?: string | null;
}): ParsedExternalVideo | null {
  const urlCandidate =
    (typeof params.externalVideoUrl === 'string' &&
      params.externalVideoUrl.trim()) ||
    (typeof params.videoUrl === 'string' && params.videoUrl.trim()) ||
    '';

  if (urlCandidate) {
    const parsedFromUrl = parseExternalVideoUrl(urlCandidate);
    if (parsedFromUrl.valid && parsedFromUrl.parsed) {
      return parsedFromUrl.parsed;
    }
  }

  if (
    isSupportedExternalProvider(params.videoProvider) &&
    typeof params.externalVideoId === 'string' &&
    params.externalVideoId.trim()
  ) {
    const videoId = params.externalVideoId.trim();
    const embedUrl = buildExternalEmbedUrl(params.videoProvider, videoId);
    if (embedUrl) {
      return {
        provider: params.videoProvider,
        providerLabel: getExternalProviderLabel(params.videoProvider),
        videoId,
        canonicalUrl: buildCanonicalWatchUrl(params.videoProvider, videoId),
        embedUrl,
        thumbnailUrl: buildExternalThumbnailUrl(params.videoProvider, videoId),
      };
    }
  }

  return null;
}
