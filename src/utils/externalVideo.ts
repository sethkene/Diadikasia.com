import type { ExternalVideoProvider } from '../types';

export interface ParsedExternalVideo {
  provider: ExternalVideoProvider;
  providerLabel: string;
  videoId: string;
  canonicalUrl: string;
  embedUrl: string;
  thumbnailUrl?: string;
  isShort?: boolean;
  extractedFromIframe?: boolean;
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
    id: 'brightcove',
    label: 'Brightcove',
    examples:
      'players.brightcove.net/{account}/{player}/index.html?videoId=... or <iframe> embed code (AAP, medical journals)',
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
  {
    id: 'panopto',
    label: 'Panopto',
    examples: 'school.hosted.panopto.com/Panopto/Pages/Viewer.aspx?id=...',
  },
  {
    id: 'kaltura',
    label: 'Kaltura',
    examples: 'cdnapisec.kaltura.com/p/.../embedIframeJs/...?entry_id=...',
  },
  {
    id: 'vidyard',
    label: 'Vidyard',
    examples: 'share.vidyard.com/watch/..., play.vidyard.com/...',
  },
  {
    id: 'cloudflare_stream',
    label: 'Cloudflare Stream',
    examples: 'iframe.videodelivery.net/..., watch.cloudflarestream.com/...',
  },
  {
    id: 'streamable',
    label: 'Streamable',
    examples: 'streamable.com/abc123',
  },
];

const PROVIDER_LABELS: Record<ExternalVideoProvider, string> = {
  youtube: 'YouTube',
  vimeo: 'Vimeo',
  brightcove: 'Brightcove',
  dailymotion: 'Dailymotion',
  loom: 'Loom',
  wistia: 'Wistia',
  vidyard: 'Vidyard',
  cloudflare_stream: 'Cloudflare Stream',
  panopto: 'Panopto',
  kaltura: 'Kaltura',
  streamable: 'Streamable',
};

const BLOCKED_SCHEMES = /^(javascript|data|vbscript|file|blob|about):/i;
const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const VIMEO_ID_RE = /^\d{6,12}$/;
const VIMEO_HASH_RE = /^[a-fA-F0-9]{6,20}$/;
const BRIGHTCOVE_ACCOUNT_RE = /^\d{5,20}$/;
const BRIGHTCOVE_PLAYER_RE = /^[A-Za-z0-9_-]{3,48}$/;
const BRIGHTCOVE_VIDEO_ID_RE = /^(?:ref:)?[A-Za-z0-9_-]{4,60}$/;
const DAILYMOTION_ID_RE = /^[A-Za-z0-9]{5,12}$/;
const LOOM_ID_RE = /^[a-fA-F0-9]{24,36}$/;
const WISTIA_ID_RE = /^[A-Za-z0-9]{8,16}$/;
const VIDYARD_ID_RE = /^[A-Za-z0-9_-]{8,32}$/;
const CLOUDFLARE_ID_RE = /^[a-fA-F0-9]{32}$/;
const CLOUDFLARE_CUSTOMER_RE = /^customer-[a-z0-9]+\.cloudflarestream\.com$/;
const PANOPTO_ID_RE = /^[A-Za-z0-9-]{8,64}$/;
const KALTURA_PARTNER_RE = /^\d{3,12}$/;
const KALTURA_UICONF_RE = /^\d{4,12}$/;
const KALTURA_ENTRY_RE = /^[0-9]_[A-Za-z0-9_-]{4,32}$/;
const STREAMABLE_ID_RE = /^[A-Za-z0-9]{5,12}$/;
const SUBDOMAIN_RE = /^[a-z0-9-]+$/;

export function isSupportedExternalProvider(
  value: unknown,
): value is ExternalVideoProvider {
  return (
    value === 'youtube' ||
    value === 'vimeo' ||
    value === 'brightcove' ||
    value === 'dailymotion' ||
    value === 'loom' ||
    value === 'wistia' ||
    value === 'vidyard' ||
    value === 'cloudflare_stream' ||
    value === 'panopto' ||
    value === 'kaltura' ||
    value === 'streamable'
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
      return `https://www.youtube-nocookie.com/embed/${cleanId}?playsinline=1&rel=0&modestbranding=1`;
    case 'vimeo': {
      if (!VIMEO_ID_RE.test(cleanId)) return undefined;
      const hash = options?.vimeoHash?.trim();
      if (hash && VIMEO_HASH_RE.test(hash)) {
        return `https://player.vimeo.com/video/${cleanId}?h=${hash}&dnt=1&playsinline=1`;
      }
      return `https://player.vimeo.com/video/${cleanId}?dnt=1&playsinline=1`;
    }
    case 'dailymotion':
      if (!DAILYMOTION_ID_RE.test(cleanId)) return undefined;
      return `https://geo.dailymotion.com/player.html?video=${cleanId}&playsinline=1`;
    case 'loom':
      if (!LOOM_ID_RE.test(cleanId)) return undefined;
      return `https://www.loom.com/embed/${cleanId}`;
    case 'wistia':
      if (!WISTIA_ID_RE.test(cleanId)) return undefined;
      return `https://fast.wistia.net/embed/iframe/${cleanId}`;
    case 'vidyard':
      if (!VIDYARD_ID_RE.test(cleanId)) return undefined;
      return `https://play.vidyard.com/${cleanId}`;
    case 'cloudflare_stream':
      if (!CLOUDFLARE_ID_RE.test(cleanId)) return undefined;
      return `https://iframe.videodelivery.net/${cleanId}`;
    case 'streamable':
      if (!STREAMABLE_ID_RE.test(cleanId)) return undefined;
      return `https://streamable.com/e/${cleanId}`;
    case 'brightcove':
    case 'panopto':
    case 'kaltura':
      // Require full validated URL (account/player/tenant host) via parseExternalVideoUrl
      return undefined;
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
    case 'vidyard':
      return `https://share.vidyard.com/watch/${videoId}`;
    case 'cloudflare_stream':
      return `https://iframe.videodelivery.net/${videoId}`;
    case 'streamable':
      return `https://streamable.com/${videoId}`;
    case 'brightcove':
    case 'panopto':
    case 'kaltura':
      return '';
  }
}

/**
 * Safely extracts the `src` attribute if an admin pastes an official HTML
 * `<iframe>` embed code (for example from Brightcove / AAP NeoVideos, Vimeo,
 * YouTube, Panopto, or Kaltura). Never executes or renders raw HTML.
 */
function extractUrlFromInput(raw: string): {
  candidate: string;
  extractedFromIframe: boolean;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      candidate: '',
      extractedFromIframe: false,
      error:
        'Paste a video link or official <iframe> embed code from YouTube, Vimeo, Brightcove, Dailymotion, Loom, Wistia, Panopto, or Kaltura.',
    };
  }

  if (/<iframe\b/i.test(trimmed)) {
    const iframeMatch = trimmed.match(
      /<iframe\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s"'=<>`]+))/i,
    );
    const extracted = (
      iframeMatch?.[1] ||
      iframeMatch?.[2] ||
      iframeMatch?.[3] ||
      ''
    )
      .trim()
      .replace(/&amp;/gi, '&');

    if (!extracted) {
      return {
        candidate: '',
        extractedFromIframe: true,
        error:
          'Could not find a valid src URL inside the pasted <iframe> embed code.',
      };
    }

    return {
      candidate: extracted,
      extractedFromIframe: true,
    };
  }

  return {
    candidate: trimmed,
    extractedFromIframe: false,
  };
}

function normalizeInputUrl(raw: string): {
  parsed?: URL;
  extractedFromIframe: boolean;
  error?: string;
} {
  const { candidate, extractedFromIframe, error } = extractUrlFromInput(raw);
  if (error || !candidate) {
    return {
      extractedFromIframe,
      error:
        error ||
        'Paste a valid HTTPS video link or official <iframe> embed code.',
    };
  }

  if (/\s/.test(candidate) || BLOCKED_SCHEMES.test(candidate)) {
    return {
      extractedFromIframe,
      error: 'Enter a valid HTTPS video link or <iframe> embed code.',
    };
  }

  if (/^http:\/\//i.test(candidate)) {
    return {
      extractedFromIframe,
      error: 'Only secure HTTPS video links are supported.',
    };
  }

  // Upgrade protocol-relative URLs (e.g. //players.brightcove.net/...) to HTTPS
  const normalized = candidate.startsWith('//')
    ? `https:${candidate}`
    : /^https:\/\//i.test(candidate)
    ? candidate
    : `https://${candidate}`;

  try {
    const url = new URL(normalized);
    if (
      url.protocol !== 'https:' ||
      !url.hostname ||
      !url.hostname.includes('.')
    ) {
      return {
        extractedFromIframe,
        error: 'Enter a valid HTTPS video link or <iframe> embed code.',
      };
    }
    if (url.username || url.password) {
      return {
        extractedFromIframe,
        error: 'Video links cannot include embedded credentials.',
      };
    }
    return { parsed: url, extractedFromIframe };
  } catch {
    return {
      extractedFromIframe,
      error: 'Enter a valid HTTPS video link or <iframe> embed code.',
    };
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

function parseBrightcove(url: URL): ExternalVideoValidationResult | null {
  const host = url.hostname.toLowerCase();
  if (host !== 'players.brightcove.net') return null;

  const segments = url.pathname.split('/').filter(Boolean);
  const accountId = segments[0] || '';
  const playerId = segments[1] || '';
  const page = (segments[2] || '').toLowerCase();
  const videoId = (url.searchParams.get('videoId') || '').trim();

  if (
    !BRIGHTCOVE_ACCOUNT_RE.test(accountId) ||
    !BRIGHTCOVE_PLAYER_RE.test(playerId) ||
    (page !== 'index.html' && page !== '') ||
    !BRIGHTCOVE_VIDEO_ID_RE.test(videoId)
  ) {
    return {
      valid: false,
      error:
        'Could not validate this Brightcove player link. Paste the full Brightcove <iframe> embed code or player URL including videoId.',
    };
  }

  const embedUrl = `https://players.brightcove.net/${accountId}/${playerId}/index.html?videoId=${encodeURIComponent(
    videoId,
  )}`;

  return {
    valid: true,
    parsed: {
      provider: 'brightcove',
      providerLabel: 'Brightcove',
      videoId,
      canonicalUrl: embedUrl,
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
  } else if (
    segments[0] === 'embed' &&
    segments[1] === 'video' &&
    segments[2]
  ) {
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
    SUBDOMAIN_RE.test(host.slice(0, -'.wistia.com'.length));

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

function parseVidyard(url: URL): ExternalVideoValidationResult | null {
  const host = url.hostname.toLowerCase();
  if (host !== 'share.vidyard.com' && host !== 'play.vidyard.com') return null;

  const segments = url.pathname.split('/').filter(Boolean);
  let rawId = '';
  if (host === 'share.vidyard.com' && segments[0] === 'watch' && segments[1]) {
    rawId = segments[1];
  } else if (host === 'play.vidyard.com' && segments[0]) {
    rawId = segments[0].replace(/\.html?$/i, '');
  }

  if (!VIDYARD_ID_RE.test(rawId)) {
    return {
      valid: false,
      error: 'Could not find a valid Vidyard video ID.',
    };
  }

  const embedUrl = buildExternalEmbedUrl('vidyard', rawId);
  if (!embedUrl) {
    return { valid: false, error: 'Invalid Vidyard video ID.' };
  }

  return {
    valid: true,
    parsed: {
      provider: 'vidyard',
      providerLabel: 'Vidyard',
      videoId: rawId,
      canonicalUrl: buildCanonicalWatchUrl('vidyard', rawId),
      embedUrl,
    },
  };
}

function parseCloudflareStream(url: URL): ExternalVideoValidationResult | null {
  const host = url.hostname.toLowerCase();
  const isDelivery =
    host === 'iframe.videodelivery.net' ||
    host === 'watch.cloudflarestream.com';
  const isCustomer = CLOUDFLARE_CUSTOMER_RE.test(host);

  if (!isDelivery && !isCustomer) return null;

  const segments = url.pathname.split('/').filter(Boolean);
  const videoId = segments[0] || '';

  if (!CLOUDFLARE_ID_RE.test(videoId)) {
    return {
      valid: false,
      error: 'Could not find a valid Cloudflare Stream video ID.',
    };
  }

  const embedUrl = isCustomer
    ? `https://${host}/${videoId}/iframe`
    : `https://iframe.videodelivery.net/${videoId}`;

  return {
    valid: true,
    parsed: {
      provider: 'cloudflare_stream',
      providerLabel: 'Cloudflare Stream',
      videoId,
      canonicalUrl: embedUrl,
      embedUrl,
    },
  };
}

function parsePanopto(url: URL): ExternalVideoValidationResult | null {
  const host = url.hostname.toLowerCase();
  const panoptoMatch = host.match(
    /^([a-z0-9-]+(?:\.hosted)?\.panopto\.(?:com|eu))$/,
  );
  if (!panoptoMatch) return null;

  const pathLower = url.pathname.toLowerCase();
  if (
    !pathLower.endsWith('/panopto/pages/viewer.aspx') &&
    !pathLower.endsWith('/panopto/pages/embed.aspx')
  ) {
    return {
      valid: false,
      error:
        'Paste a direct Panopto Viewer or Embed link (including ?id=...).',
    };
  }

  const videoId = (url.searchParams.get('id') || '').trim();
  if (!PANOPTO_ID_RE.test(videoId)) {
    return {
      valid: false,
      error: 'Could not find a valid Panopto session ID.',
    };
  }

  const embedUrl = `https://${host}/Panopto/Pages/Embed.aspx?id=${encodeURIComponent(
    videoId,
  )}&autoplay=false`;
  const canonicalUrl = `https://${host}/Panopto/Pages/Viewer.aspx?id=${encodeURIComponent(
    videoId,
  )}`;

  return {
    valid: true,
    parsed: {
      provider: 'panopto',
      providerLabel: 'Panopto',
      videoId,
      canonicalUrl,
      embedUrl,
    },
  };
}

function parseKaltura(url: URL): ExternalVideoValidationResult | null {
  const host = url.hostname.toLowerCase();
  if (host !== 'cdnapisec.kaltura.com') return null;

  const segments = url.pathname.split('/').filter(Boolean);
  const pIdx = segments.indexOf('p');
  const uiconfIdx = segments.indexOf('uiconf_id');
  const partnerId = pIdx >= 0 ? segments[pIdx + 1] || '' : '';
  const uiconfId = uiconfIdx >= 0 ? segments[uiconfIdx + 1] || '' : '';
  const entryId = (url.searchParams.get('entry_id') || '').trim();

  if (
    !KALTURA_PARTNER_RE.test(partnerId) ||
    !KALTURA_UICONF_RE.test(uiconfId) ||
    !KALTURA_ENTRY_RE.test(entryId)
  ) {
    return {
      valid: false,
      error:
        'Could not validate this Kaltura embed link. Paste the full Kaltura <iframe> embed code including entry_id.',
    };
  }

  const embedUrl = `https://cdnapisec.kaltura.com/p/${partnerId}/embedPlaykitJs/uiconf_id/${uiconfId}?iframeembed=true&entry_id=${encodeURIComponent(
    entryId,
  )}`;

  return {
    valid: true,
    parsed: {
      provider: 'kaltura',
      providerLabel: 'Kaltura',
      videoId: entryId,
      canonicalUrl: embedUrl,
      embedUrl,
    },
  };
}

function parseStreamable(url: URL): ExternalVideoValidationResult | null {
  const host = url.hostname.toLowerCase();
  if (host !== 'streamable.com' && host !== 'www.streamable.com') return null;

  const segments = url.pathname.split('/').filter(Boolean);
  const videoId =
    segments[0] === 'e' || segments[0] === 'o'
      ? segments[1] || ''
      : segments[0] || '';

  if (!STREAMABLE_ID_RE.test(videoId)) {
    return {
      valid: false,
      error: 'Could not find a valid Streamable video ID.',
    };
  }

  const embedUrl = buildExternalEmbedUrl('streamable', videoId);
  if (!embedUrl) {
    return { valid: false, error: 'Invalid Streamable video ID.' };
  }

  return {
    valid: true,
    parsed: {
      provider: 'streamable',
      providerLabel: 'Streamable',
      videoId,
      canonicalUrl: buildCanonicalWatchUrl('streamable', videoId),
      embedUrl,
    },
  };
}

export function parseExternalVideoUrl(raw: string): ExternalVideoValidationResult {
  const { parsed: url, extractedFromIframe, error } = normalizeInputUrl(raw);
  if (!url || error) {
    return {
      valid: false,
      error:
        error ||
        'Enter a valid HTTPS video link or official <iframe> embed code.',
    };
  }

  const parsers = [
    parseYouTube,
    parseVimeo,
    parseBrightcove,
    parseDailymotion,
    parseLoom,
    parseWistia,
    parsePanopto,
    parseKaltura,
    parseVidyard,
    parseCloudflareStream,
    parseStreamable,
  ];

  for (const parser of parsers) {
    const result = parser(url);
    if (result) {
      if (result.valid && result.parsed) {
        return {
          valid: true,
          parsed: {
            ...result.parsed,
            extractedFromIframe,
          },
        };
      }
      return result;
    }
  }

  return {
    valid: false,
    error:
      'This link is a webpage or unsupported host rather than a direct embeddable video. For sites like AAP or medical journals, click Share/Embed on the specific video and paste its <iframe> embed code (Brightcove, Vimeo, YouTube, Wistia, Panopto, Kaltura, Loom, Dailymotion, Vidyard, or Cloudflare Stream).',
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
