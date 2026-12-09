import React, { useCallback, useEffect, useRef, useState } from 'react';

interface NetworkInformationLike extends EventTarget {
  saveData?: boolean;
  effectiveType?: string;
}

interface NavigatorWithConnection extends Navigator {
  connection?: NetworkInformationLike;
}

interface VideoClipSpec {
  id: string;
  mp4: string;
  webm: string;
  poster: string;
  label: string;
}

interface PhotoSlideSpec {
  id: string;
  src: string;
  alt: string;
}

/**
 * Layer 1 — Hospital background video clips (replace placeholders in /public/media/).
 * Target spec: 720p, 8–12s seamless loop, muted, under 3 MB each (H.264 MP4 + VP9/VP8 WebM).
 *
 * Media Credits (update with your final footage attributions):
 * - /media/bg1.{mp4,webm}: Operating theatre ambient scene — Placeholder (Source: User-supplied / Pexels or Pixabay Free License)
 * - /media/bg2.{mp4,webm}: Surgeon hands & sterile instruments — Placeholder (Source: User-supplied / Pexels or Pixabay Free License)
 * - /media/bg3.{mp4,webm}: Nurses collaborating in a hospital ward — Placeholder (Source: User-supplied / Pexels or Pixabay Free License)
 * - /media/bg4.{mp4,webm}: Quiet modern hospital corridor — Placeholder (Source: User-supplied / Pexels or Pixabay Free License)
 */
const AUTH_BG_VIDEOS: VideoClipSpec[] = [
  {
    id: 'bg1',
    webm: '/media/bg1.webm',
    mp4: '/media/bg1.mp4',
    poster: '/media/photo1.jpg',
    label: 'Operating theatre',
  },
  {
    id: 'bg2',
    webm: '/media/bg2.webm',
    mp4: '/media/bg2.mp4',
    poster: '/media/photo2.jpg',
    label: 'Surgeon hands preparing instruments',
  },
  {
    id: 'bg3',
    webm: '/media/bg3.webm',
    mp4: '/media/bg3.mp4',
    poster: '/media/photo3.jpg',
    label: 'Nurses in a hospital ward',
  },
  {
    id: 'bg4',
    webm: '/media/bg4.webm',
    mp4: '/media/bg4.mp4',
    poster: '/media/photo4.jpg',
    label: 'Hospital corridor',
  },
];

/**
 * Layer 2 — Fallback hospital photo slideshow (5 photos, 6s crossfade, 10s slow zoom).
 * Also serves as the static fallback when saveData, 2g/3g, or prefers-reduced-motion is active.
 *
 * Media Credits (replace in /public/media/photo1.jpg–photo5.jpg with your own licensed photos as desired):
 * - /media/photo1.jpg: Modern operating theatre — Diadikasia placeholder asset (Generated / Replaceable with Pexels or Unsplash License)
 * - /media/photo2.jpg: Surgeon hands arranging sterile instruments — Diadikasia placeholder asset (Generated / Replaceable with Pexels or Unsplash License)
 * - /media/photo3.jpg: Nurses walking through a hospital ward — Diadikasia placeholder asset (Generated / Replaceable with Pexels or Unsplash License)
 * - /media/photo4.jpg: Quiet modern hospital corridor — Diadikasia placeholder asset (Generated / Replaceable with Pexels or Unsplash License)
 * - /media/photo5.jpg: Clinical nursing instructor & nursing students — Diadikasia placeholder asset (Generated / Replaceable with Pexels or Unsplash License)
 */
const AUTH_BG_PHOTOS: PhotoSlideSpec[] = [
  { id: 'photo1', src: '/media/photo1.jpg', alt: '' },
  { id: 'photo2', src: '/media/photo2.jpg', alt: '' },
  { id: 'photo3', src: '/media/photo3.jpg', alt: '' },
  { id: 'photo4', src: '/media/photo4.jpg', alt: '' },
  { id: 'photo5', src: '/media/photo5.jpg', alt: '' },
];

const VIDEO_CROSSFADE_INTERVAL_MS = 9000;
const VIDEO_FADE_DURATION_MS = 1200;
const PHOTO_CROSSFADE_INTERVAL_MS = 6000;

function shouldUseStaticPhoto(): boolean {
  if (typeof window === 'undefined') return false;

  if (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return true;
  }

  const conn = (navigator as NavigatorWithConnection).connection;
  if (conn) {
    if (conn.saveData === true) return true;
    const eff = (conn.effectiveType || '').toLowerCase();
    if (eff === 'slow-2g' || eff === '2g' || eff === '3g') {
      return true;
    }
  }

  return false;
}

export interface AuthMediaBackgroundProps {
  fadingOut?: boolean;
}

export const AuthMediaBackground: React.FC<AuthMediaBackgroundProps> = ({
  fadingOut = false,
}) => {
  const [staticPhotoOnly, setStaticPhotoOnly] = useState<boolean>(() =>
    shouldUseStaticPhoto(),
  );
  const [fallbackToPhotos, setFallbackToPhotos] = useState<boolean>(false);
  const [isTabHidden, setIsTabHidden] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.hidden : false,
  );

  // Layer 1 video state (lazy-load every clip after index 0)
  const [activeVideoIdx, setActiveVideoIdx] = useState<number>(0);
  const [mountedVideoIndices, setMountedVideoIndices] = useState<number[]>([0]);
  const [readyVideoIndices, setReadyVideoIndices] = useState<number[]>([]);
  const [failedVideoIndices, setFailedVideoIndices] = useState<number[]>([]);
  const videoRefs = useRef<Record<number, HTMLVideoElement | null>>({});

  // Layer 2 photo slideshow state (lazy-load every photo after index 0)
  const [activePhotoIdx, setActivePhotoIdx] = useState<number>(0);
  const [prevPhotoIdx, setPrevPhotoIdx] = useState<number | null>(null);
  const [mountedPhotoIndices, setMountedPhotoIndices] = useState<number[]>([0]);
  const [failedPhotoIndices, setFailedPhotoIndices] = useState<number[]>([]);

  // Subscribe to prefers-reduced-motion and Network Information changes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const updatePolicy = () => setStaticPhotoOnly(shouldUseStaticPhoto());

    const mql =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    mql?.addEventListener?.('change', updatePolicy);

    const conn = (navigator as NavigatorWithConnection).connection;
    conn?.addEventListener?.('change', updatePolicy);

    return () => {
      mql?.removeEventListener?.('change', updatePolicy);
      conn?.removeEventListener?.('change', updatePolicy);
    };
  }, []);

  // Pause video when tab/app is hidden and resume when visible
  useEffect(() => {
    if (typeof document === 'undefined') return;

    const handleVisibility = () => {
      const hidden = document.hidden;
      setIsTabHidden(hidden);

      if (hidden) {
        Object.values(videoRefs.current).forEach((el) => {
          if (el && !el.paused) {
            el.pause();
          }
        });
      } else if (!staticPhotoOnly && !fallbackToPhotos && !fadingOut) {
        const activeEl = videoRefs.current[activeVideoIdx];
        if (activeEl) {
          activeEl.muted = true;
          void activeEl.play().catch(() => {
            // Ignore autoplay restriction errors on resume
          });
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [activeVideoIdx, staticPhotoOnly, fallbackToPhotos, fadingOut]);

  // Lazy-load the next video clip once the current active clip is ready
  useEffect(() => {
    if (staticPhotoOnly || fallbackToPhotos || AUTH_BG_VIDEOS.length <= 1) {
      return;
    }
    if (!readyVideoIndices.includes(activeVideoIdx)) return;

    const nextIdx = (activeVideoIdx + 1) % AUTH_BG_VIDEOS.length;
    if (
      !mountedVideoIndices.includes(nextIdx) &&
      !failedVideoIndices.includes(nextIdx)
    ) {
      const timer = window.setTimeout(() => {
        setMountedVideoIndices((prev) =>
          prev.includes(nextIdx) ? prev : [...prev, nextIdx],
        );
      }, 2500);
      return () => window.clearTimeout(timer);
    }
  }, [
    activeVideoIdx,
    readyVideoIndices,
    mountedVideoIndices,
    failedVideoIndices,
    staticPhotoOnly,
    fallbackToPhotos,
  ]);

  // Crossfade between working videos every 9 seconds (1.2s opacity fade)
  useEffect(() => {
    if (
      staticPhotoOnly ||
      fallbackToPhotos ||
      isTabHidden ||
      fadingOut ||
      AUTH_BG_VIDEOS.length <= 1
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      const candidateIndices = AUTH_BG_VIDEOS.map((_, i) => i).filter(
        (i) => !failedVideoIndices.includes(i),
      );
      if (candidateIndices.length <= 1) return;

      const currentPos = candidateIndices.indexOf(activeVideoIdx);
      const nextIdx =
        candidateIndices[(currentPos + 1) % candidateIndices.length];

      setMountedVideoIndices((prev) =>
        prev.includes(nextIdx) ? prev : [...prev, nextIdx],
      );

      if (!readyVideoIndices.includes(nextIdx)) {
        return;
      }

      const nextVideo = videoRefs.current[nextIdx];
      if (nextVideo) {
        nextVideo.muted = true;
        try {
          nextVideo.currentTime = 0;
        } catch {
          // ignore seek errors before metadata
        }
        void nextVideo.play().catch(() => {
          // ignore
        });
      }

      const prevIdx = activeVideoIdx;
      setActiveVideoIdx(nextIdx);

      window.setTimeout(() => {
        const prevVideo = videoRefs.current[prevIdx];
        if (prevVideo && prevIdx !== nextIdx) {
          prevVideo.pause();
        }
      }, VIDEO_FADE_DURATION_MS + 100);
    }, VIDEO_CROSSFADE_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [
    activeVideoIdx,
    failedVideoIndices,
    readyVideoIndices,
    staticPhotoOnly,
    fallbackToPhotos,
    isTabHidden,
    fadingOut,
  ]);

  // Lazy-load the next fallback photo right before crossfading
  useEffect(() => {
    if (staticPhotoOnly || !fallbackToPhotos || isTabHidden || fadingOut) {
      return;
    }
    const nextIdx = (activePhotoIdx + 1) % AUTH_BG_PHOTOS.length;
    if (!mountedPhotoIndices.includes(nextIdx)) {
      const preloadTimer = window.setTimeout(() => {
        setMountedPhotoIndices((prev) =>
          prev.includes(nextIdx) ? prev : [...prev, nextIdx],
        );
      }, 1500);
      return () => window.clearTimeout(preloadTimer);
    }
  }, [
    activePhotoIdx,
    mountedPhotoIndices,
    staticPhotoOnly,
    fallbackToPhotos,
    isTabHidden,
    fadingOut,
  ]);

  // Crossfade fallback photos every 6 seconds
  useEffect(() => {
    if (staticPhotoOnly || !fallbackToPhotos || isTabHidden || fadingOut) {
      return;
    }

    let clearPrevTimer: number | null = null;
    const timer = window.setInterval(() => {
      setActivePhotoIdx((prev) => {
        const next = (prev + 1) % AUTH_BG_PHOTOS.length;
        setPrevPhotoIdx(prev);
        setMountedPhotoIndices((mounted) =>
          mounted.includes(next) ? mounted : [...mounted, next],
        );
        if (clearPrevTimer !== null) {
          window.clearTimeout(clearPrevTimer);
        }
        clearPrevTimer = window.setTimeout(() => {
          setPrevPhotoIdx(null);
        }, VIDEO_FADE_DURATION_MS + 100);
        return next;
      });
    }, PHOTO_CROSSFADE_INTERVAL_MS);

    return () => {
      window.clearInterval(timer);
      if (clearPrevTimer !== null) {
        window.clearTimeout(clearPrevTimer);
      }
    };
  }, [staticPhotoOnly, fallbackToPhotos, isTabHidden, fadingOut]);

  const handleVideoReady = useCallback(
    (idx: number) => {
      setReadyVideoIndices((prev) => (prev.includes(idx) ? prev : [...prev, idx]));
      if (idx === activeVideoIdx && !document.hidden && !fadingOut) {
        const el = videoRefs.current[idx];
        if (el) {
          el.muted = true;
          void el.play().catch(() => {
            // If autoplay is blocked on the primary clip, fall back to photo slideshow
            if (idx === 0) {
              setFallbackToPhotos(true);
            }
          });
        }
      }
    },
    [activeVideoIdx, fadingOut],
  );

  const handleVideoError = useCallback((idx: number) => {
    setFailedVideoIndices((prev) => {
      const next = prev.includes(idx) ? prev : [...prev, idx];
      // If the primary clip fails or all clips fail, switch to the 5-photo slideshow
      if (idx === 0 || next.length >= AUTH_BG_VIDEOS.length) {
        setFallbackToPhotos(true);
      }
      return next;
    });
  }, []);

  const handlePhotoError = useCallback((idx: number) => {
    setFailedPhotoIndices((prev) => (prev.includes(idx) ? prev : [...prev, idx]));
  }, []);

  const showStaticPhoto = staticPhotoOnly;
  const showPhotoSlideshow = !staticPhotoOnly && fallbackToPhotos;
  const showVideoLayer = !staticPhotoOnly && !fallbackToPhotos;

  return (
    <div
      className={fadingOut ? 'auth-bg-root auth-bg-fade-out' : 'auth-bg-root'}
      aria-hidden="true"
    >
      {/* Layer 1: Muted looping hospital footage with 1.2s crossfade */}
      {showVideoLayer && (
        <div className="absolute inset-0">
          {AUTH_BG_VIDEOS.map((clip, idx) => {
            if (
              !mountedVideoIndices.includes(idx) ||
              failedVideoIndices.includes(idx)
            ) {
              return null;
            }
            const isActive = idx === activeVideoIdx;
            return (
              <video
                key={clip.id}
                ref={(node) => {
                  videoRefs.current[idx] = node;
                  if (node) {
                    node.muted = true;
                    node.defaultMuted = true;
                  }
                }}
                className={`auth-bg-video ${
                  isActive ? 'opacity-100' : 'opacity-0'
                }`}
                autoPlay={idx === 0}
                muted
                loop
                playsInline
                preload="metadata"
                poster={clip.poster}
                disablePictureInPicture
                onLoadedData={() => handleVideoReady(idx)}
                onCanPlay={() => handleVideoReady(idx)}
                onError={() => handleVideoError(idx)}
              >
                <source src={clip.webm} type="video/webm" />
                <source
                  src={clip.mp4}
                  type="video/mp4"
                  onError={() => handleVideoError(idx)}
                />
              </video>
            );
          })}
        </div>
      )}

      {/* Layer 2a: Static single hospital photo (saveData, 2g/3g, or prefers-reduced-motion) */}
      {showStaticPhoto && !failedPhotoIndices.includes(0) && (
        <img
          src={AUTH_BG_PHOTOS[0].src}
          alt=""
          decoding="async"
          onError={() => handlePhotoError(0)}
          className="absolute inset-0 w-full h-full object-cover"
        />
      )}

      {/* Layer 2b: 5-photo fallback slideshow (6s crossfade + slow zoom 1 -> 1.08 over 10s) */}
      {showPhotoSlideshow && (
        <div className="absolute inset-0">
          {AUTH_BG_PHOTOS.map((photo, idx) => {
            if (
              !mountedPhotoIndices.includes(idx) ||
              failedPhotoIndices.includes(idx)
            ) {
              return null;
            }
            const isActive = idx === activePhotoIdx;
            const keepZooming = isActive || idx === prevPhotoIdx;
            return (
              <img
                key={photo.id}
                src={photo.src}
                alt=""
                loading={idx === 0 ? 'eager' : 'lazy'}
                decoding="async"
                onError={() => handlePhotoError(idx)}
                className={`auth-bg-photo ${
                  keepZooming ? 'auth-bg-photo-active' : ''
                } ${isActive ? 'opacity-100 z-[2]' : 'opacity-0 z-[1]'}`}
              />
            );
          })}
        </div>
      )}

      {/* Layer 3: Calm dark navy-to-teal gradient overlay */}
      <div className="auth-bg-overlay" />
    </div>
  );
};
