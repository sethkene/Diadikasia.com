import React, { useCallback, useEffect, useState } from 'react';
import type { AppTheme } from '../utils/theme';

interface NetworkInformationLike extends EventTarget {
  saveData?: boolean;
  effectiveType?: string;
}

interface NavigatorWithConnection extends Navigator {
  connection?: NetworkInformationLike;
}

export type AmbientBackgroundVariant = 'study' | 'social' | 'reels';

interface AppAmbientBackgroundProps {
  variant: AmbientBackgroundVariant;
  theme?: AppTheme;
}

/**
 * Lightweight hospital photography ambient backdrop for Reels whitespace.
 * Uses only compressed static JPEGs (zero video decoding overhead) so Reels
 * playback stays smooth.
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

const ClinicalChartBackdrop: React.FC<{ isDark: boolean }> = ({ isDark }) => {
  const gridStroke = isDark ? '#22d3ee' : '#0e7490';
  const ecgSecondary = isDark ? '#5eead4' : '#0f766e';

  return (
    <div className="ambient-study-root" aria-hidden="true">
      {/* Soft overhead surgical-daylight / dark-monitor washes */}
      <div className="ambient-study-glow" />

      {/* Precision two-scale clinical ECG chart grid + quiet resting sinus trace */}
      <svg
        className="absolute inset-0 w-full h-full"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="none"
      >
        <defs>
          <pattern
            id="clinical-chart-minor"
            width="24"
            height="24"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 24 0 L 0 0 0 24"
              fill="none"
              stroke={gridStroke}
              strokeOpacity={isDark ? '0.055' : '0.045'}
              strokeWidth="0.75"
            />
          </pattern>
          <pattern
            id="clinical-chart-major"
            width="120"
            height="120"
            patternUnits="userSpaceOnUse"
          >
            <rect width="120" height="120" fill="url(#clinical-chart-minor)" />
            <path
              d="M 120 0 L 0 0 0 120"
              fill="none"
              stroke={gridStroke}
              strokeOpacity={isDark ? '0.11' : '0.095'}
              strokeWidth="1"
            />
            <path
              d="M 116 0 L 120 0 M 0 116 L 0 120"
              fill="none"
              stroke={gridStroke}
              strokeOpacity={isDark ? '0.2' : '0.16'}
              strokeWidth="1.2"
            />
          </pattern>
          <radialGradient id="clinical-chart-fade" cx="50%" cy="32%" r="74%">
            <stop offset="0%" stopColor="white" stopOpacity="0.92" />
            <stop offset="68%" stopColor="white" stopOpacity="0.65" />
            <stop offset="100%" stopColor="white" stopOpacity="0.22" />
          </radialGradient>
          <mask id="clinical-chart-mask">
            <rect width="100%" height="100%" fill="url(#clinical-chart-fade)" />
          </mask>
        </defs>

        <rect
          width="100%"
          height="100%"
          fill="url(#clinical-chart-major)"
          mask="url(#clinical-chart-mask)"
        />
      </svg>

      {/* Quiet resting sinus ECG baseline trace tucked along the upper horizon */}
      <svg
        className="absolute top-16 right-0 w-[680px] max-w-[92vw] h-32 opacity-75"
        viewBox="0 0 680 128"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="xMaxYMid meet"
      >
        <defs>
          <linearGradient id="study-ecg-stroke" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={gridStroke} stopOpacity="0" />
            <stop
              offset="28%"
              stopColor={gridStroke}
              stopOpacity={isDark ? '0.2' : '0.14'}
            />
            <stop
              offset="75%"
              stopColor={ecgSecondary}
              stopOpacity={isDark ? '0.24' : '0.18'}
            />
            <stop offset="100%" stopColor={gridStroke} stopOpacity="0.03" />
          </linearGradient>
        </defs>
        <path
          d="M 0 74 L 138 74 C 148 74 152 64 162 64 C 172 64 176 74 186 74 L 210 74 L 220 82 L 234 22 L 248 104 L 260 74 L 288 74 C 300 74 308 58 322 58 C 336 58 344 74 358 74 L 468 74 C 478 74 482 65 492 65 C 502 65 506 74 516 74 L 538 74 L 548 82 L 562 28 L 575 98 L 586 74 L 680 74"
          stroke="url(#study-ecg-stroke)"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      {/* Subtle corner calibration crosshairs */}
      <svg
        className="hidden md:block absolute bottom-8 left-8 w-16 h-16 opacity-30"
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M 12 0 V 24 M 0 12 H 24"
          stroke={gridStroke}
          strokeWidth="1"
          strokeOpacity="0.55"
        />
        <circle
          cx="12"
          cy="12"
          r="5"
          stroke={gridStroke}
          strokeWidth="0.9"
          strokeOpacity="0.4"
        />
      </svg>
    </div>
  );
};

const PulseRingsBackdrop: React.FC<{ isDark: boolean }> = ({ isDark }) => {
  const primary = isDark ? '#22d3ee' : '#0e7490';
  const secondary = isDark ? '#5eead4' : '#0f766e';
  const outer = isDark ? '#99f6e4' : '#14b8a6';

  return (
    <div className="ambient-social-root" aria-hidden="true">
      {/* Harmonized clinical seafoam-mist (light) or midnight teal-slate (dark) */}
      <div className="ambient-social-glow" />

      {/* Primary upper-right concentric stethoscope-pulse rings */}
      <svg
        className="ambient-pulse-cluster absolute -top-24 -right-24 w-[620px] h-[620px] sm:w-[760px] sm:h-[760px]"
        viewBox="0 0 760 760"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <circle
          cx="380"
          cy="380"
          r="96"
          stroke={primary}
          strokeOpacity={isDark ? '0.16' : '0.14'}
          strokeWidth="1.25"
        />
        <circle
          cx="380"
          cy="380"
          r="168"
          stroke={primary}
          strokeOpacity={isDark ? '0.13' : '0.11'}
          strokeWidth="1.1"
        />
        <circle
          cx="380"
          cy="380"
          r="242"
          stroke={secondary}
          strokeOpacity={isDark ? '0.1' : '0.09'}
          strokeWidth="1"
          strokeDasharray="6 10"
        />
        <circle
          cx="380"
          cy="380"
          r="316"
          stroke={primary}
          strokeOpacity={isDark ? '0.08' : '0.075'}
          strokeWidth="1"
        />
        <circle
          cx="380"
          cy="380"
          r="374"
          stroke={outer}
          strokeOpacity={isDark ? '0.055' : '0.06'}
          strokeWidth="1"
        />
        <circle
          cx="380"
          cy="380"
          r="18"
          fill={primary}
          fillOpacity={isDark ? '0.14' : '0.09'}
        />
        <circle
          cx="380"
          cy="380"
          r="5"
          fill={secondary}
          fillOpacity={isDark ? '0.32' : '0.24'}
        />
      </svg>

      {/* Quiet lower-left echo rings for balanced desktop & mobile depth */}
      <svg
        className="ambient-pulse-cluster-slow absolute -bottom-32 -left-28 w-[460px] h-[460px] sm:w-[560px] sm:h-[560px]"
        viewBox="0 0 560 560"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <circle
          cx="280"
          cy="280"
          r="92"
          stroke={secondary}
          strokeOpacity={isDark ? '0.11' : '0.1'}
          strokeWidth="1.1"
        />
        <circle
          cx="280"
          cy="280"
          r="168"
          stroke={primary}
          strokeOpacity={isDark ? '0.085' : '0.08'}
          strokeWidth="1"
        />
        <circle
          cx="280"
          cy="280"
          r="248"
          stroke={secondary}
          strokeOpacity={isDark ? '0.06' : '0.06'}
          strokeWidth="1"
          strokeDasharray="4 10"
        />
      </svg>
    </div>
  );
};

export const AppAmbientBackground: React.FC<AppAmbientBackgroundProps> = ({
  variant,
  theme = 'light',
}) => {
  const [staticOnly, setStaticOnly] = useState<boolean>(() => shouldStayStatic());
  const [isTabHidden, setIsTabHidden] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.hidden : false,
  );
  const [activeIdx, setActiveIdx] = useState<number>(0);
  const [prevIdx, setPrevIdx] = useState<number | null>(null);
  const [mountedIndices, setMountedIndices] = useState<number[]>([0]);
  const [failedIndices, setFailedIndices] = useState<number[]>([]);

  const isReels = variant === 'reels';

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

  // Lazy-load the next photo shortly before crossfading (only when Reels backdrop is active)
  useEffect(() => {
    if (!isReels || staticOnly || isTabHidden) return;
    const nextIdx = (activeIdx + 1) % AMBIENT_PHOTOS.length;
    if (!mountedIndices.includes(nextIdx)) {
      const t = window.setTimeout(() => {
        setMountedIndices((prev) =>
          prev.includes(nextIdx) ? prev : [...prev, nextIdx],
        );
      }, 3000);
      return () => window.clearTimeout(t);
    }
  }, [isReels, activeIdx, mountedIndices, staticOnly, isTabHidden]);

  // Crossfade between clinical photos every 12 seconds (only when Reels backdrop is active)
  useEffect(() => {
    if (!isReels || staticOnly || isTabHidden) return;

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
  }, [isReels, staticOnly, isTabHidden]);

  const handlePhotoError = useCallback((idx: number) => {
    setFailedIndices((prev) => (prev.includes(idx) ? prev : [...prev, idx]));
  }, []);

  const isDark = theme === 'dark';

  if (variant === 'study') {
    return <ClinicalChartBackdrop isDark={isDark} />;
  }

  if (variant === 'social') {
    return <PulseRingsBackdrop isDark={isDark} />;
  }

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
