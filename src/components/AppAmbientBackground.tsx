import React, { useCallback, useEffect, useState } from 'react';

interface NetworkInformationLike extends EventTarget {
  saveData?: boolean;
  effectiveType?: string;
}

interface NavigatorWithConnection extends Navigator {
  connection?: NetworkInformationLike;
}

/**
 * Lightweight hospital photography ambient backdrop for signed-in app whitespace.
 * Uses only compressed static JPEGs (zero video decoding overhead) so Reels and
 * procedure videos remain smooth while open spaces showcase clinical scenes.
 */
const AMBIENT_PHOTOS = [
  { id: 'ambient-photo1', src: '/media/photo1.jpg' },
  { id: 'ambient-photo3', src: '/media/photo3.jpg' },
  { id: 'ambient-photo5', src: '/media/photo5.jpg' },
  { id: 'ambient-photo2', src: '/media/photo2.jpg' },
  { id: 'ambient-photo4', src: '/media/photo4.jpg' },
];

const AMBIENT_INTERVAL_MS = 12000;
const AMBIENT_FADE_MS = 1200;

function shouldStayStatic(): boolean {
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

export const AppAmbientBackground: React.FC = () => {
  const [staticOnly, setStaticOnly] = useState<boolean>(() => shouldStayStatic());
  const [isTabHidden, setIsTabHidden] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.hidden : false,
  );
  const [activeIdx, setActiveIdx] = useState<number>(0);
  const [prevIdx, setPrevIdx] = useState<number | null>(null);
  const [mountedIndices, setMountedIndices] = useState<number[]>([0]);
  const [failedIndices, setFailedIndices] = useState<number[]>([]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const updatePolicy = () => setStaticOnly(shouldStayStatic());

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

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibility = () => setIsTabHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // Lazy-load the next photo shortly before crossfading
  useEffect(() => {
    if (staticOnly || isTabHidden) return;
    const nextIdx = (activeIdx + 1) % AMBIENT_PHOTOS.length;
    if (!mountedIndices.includes(nextIdx)) {
      const t = window.setTimeout(() => {
        setMountedIndices((prev) =>
          prev.includes(nextIdx) ? prev : [...prev, nextIdx],
        );
      }, 3000);
      return () => window.clearTimeout(t);
    }
  }, [activeIdx, mountedIndices, staticOnly, isTabHidden]);

  // Crossfade between clinical photos every 12 seconds
  useEffect(() => {
    if (staticOnly || isTabHidden) return;

    let clearPrevTimer: number | null = null;
    const timer = window.setInterval(() => {
      setActiveIdx((prev) => {
        const next = (prev + 1) % AMBIENT_PHOTOS.length;
        setPrevIdx(prev);
        setMountedIndices((mounted) =>
          mounted.includes(next) ? mounted : [...mounted, next],
        );
        if (clearPrevTimer !== null) {
          window.clearTimeout(clearPrevTimer);
        }
        clearPrevTimer = window.setTimeout(() => {
          setPrevIdx(null);
        }, AMBIENT_FADE_MS + 150);
        return next;
      });
    }, AMBIENT_INTERVAL_MS);

    return () => {
      window.clearInterval(timer);
      if (clearPrevTimer !== null) {
        window.clearTimeout(clearPrevTimer);
      }
    };
  }, [staticOnly, isTabHidden]);

  const handlePhotoError = useCallback((idx: number) => {
    setFailedIndices((prev) => (prev.includes(idx) ? prev : [...prev, idx]));
  }, []);

  return (
    <div className="auth-bg-root" aria-hidden="true">
      {staticOnly ? (
        !failedIndices.includes(0) && (
          <img
            src={AMBIENT_PHOTOS[0].src}
            alt=""
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => handlePhotoError(0)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        )
      ) : (
        <div className="absolute inset-0">
          {AMBIENT_PHOTOS.map((photo, idx) => {
            if (!mountedIndices.includes(idx) || failedIndices.includes(idx)) {
              return null;
            }
            const isActive = idx === activeIdx;
            const keepZooming = isActive || idx === prevIdx;
            return (
              <img
                key={photo.id}
                src={photo.src}
                alt=""
                loading={idx === 0 ? 'eager' : 'lazy'}
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => handlePhotoError(idx)}
                className={`auth-bg-photo ${
                  keepZooming ? 'auth-bg-photo-active' : ''
                } ${isActive ? 'opacity-100 z-[2]' : 'opacity-0 z-[1]'}`}
              />
            );
          })}
        </div>
      )}
      <div className="auth-bg-overlay" />
    </div>
  );
};
