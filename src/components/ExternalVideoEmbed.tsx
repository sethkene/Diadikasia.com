import React, { useEffect, useState } from 'react';
import { ExternalLink, Globe, Loader2, RefreshCw } from 'lucide-react';
import type { ParsedExternalVideo } from '../utils/externalVideo';

interface ExternalVideoEmbedProps {
  embed: ParsedExternalVideo;
  title: string;
  className?: string;
  showSourceFooter?: boolean;
  /**
   * When true, positions the player directly over a sized parent stage (e.g.,
   * `aspect-video` or Theater Mode container) using `absolute inset-0` so
   * mobile browsers never collapse nested flex heights.
   */
  fillParent?: boolean;
  /**
   * Active watch players should load eagerly so mobile browsers do not stall
   * iframe initialization inside scrollable modals.
   */
  eager?: boolean;
}

export const ExternalVideoEmbed: React.FC<ExternalVideoEmbedProps> = ({
  embed,
  title,
  className = '',
  showSourceFooter = false,
  fillParent = false,
  eager = true,
}) => {
  const [loaded, setLoaded] = useState(false);
  const [showSlowNotice, setShowSlowNotice] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    setLoaded(false);
    setShowSlowNotice(false);
  }, [embed.embedUrl, reloadKey]);

  useEffect(() => {
    if (loaded) return;
    const slowTimer = window.setTimeout(() => {
      setShowSlowNotice(true);
    }, 6500);
    return () => window.clearTimeout(slowTimer);
  }, [loaded, embed.embedUrl, reloadKey]);

  const handleReload = () => {
    setReloadKey((prev) => prev + 1);
  };

  const iframeNode = (
    <>
      <iframe
        key={`${embed.embedUrl}::${reloadKey}`}
        src={embed.embedUrl}
        title={`${title} (${embed.providerLabel})`}
        className="absolute inset-0 block w-full h-full border-0 bg-black"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
        allowFullScreen
        loading={eager ? 'eager' : 'lazy'}
        referrerPolicy="strict-origin-when-cross-origin"
        onLoad={() => {
          setLoaded(true);
          setShowSlowNotice(false);
        }}
      />

      {/* Non-blocking loading indicator: never intercepts taps on the underlying player */}
      {!loaded && !showSlowNotice && (
        <div
          aria-live="polite"
          className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center"
        >
          <div className="inline-flex items-center gap-2 rounded-xl bg-slate-950/80 border border-white/15 px-3.5 py-2 text-xs font-medium text-white shadow-lg backdrop-blur-xs">
            <Loader2 className="w-3.5 h-3.5 text-teal-400 animate-spin shrink-0" />
            <span>Loading {embed.providerLabel}…</span>
          </div>
        </div>
      )}

      {/* Compact slow-load recovery bar (positioned at bottom edge so player center stays tappable) */}
      {!loaded && showSlowNotice && (
        <div className="absolute inset-x-2.5 bottom-2.5 z-10 flex items-center justify-between gap-2 flex-wrap rounded-xl bg-slate-950/90 border border-white/15 px-3 py-2 text-[11px] text-slate-200 shadow-lg backdrop-blur-xs">
          <span className="truncate">
            Still loading {embed.providerLabel}…
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleReload}
              className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-1 font-semibold text-white transition-colors"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Retry</span>
            </button>
            <a
              href={embed.canonicalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg bg-teal-600 hover:bg-teal-500 px-2.5 py-1 font-semibold text-white transition-colors"
            >
              <span>Open directly</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      )}
    </>
  );

  if (fillParent && !showSourceFooter) {
    return (
      <div className={`absolute inset-0 w-full h-full bg-black ${className}`}>
        {iframeNode}
      </div>
    );
  }

  return (
    <div className={`w-full flex flex-col bg-black ${className}`}>
      <div className="relative w-full aspect-video bg-black">
        {iframeNode}
      </div>

      {showSourceFooter && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-950/95 border-t border-slate-800 text-[11px] text-slate-300">
          <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
            <Globe className="w-3.5 h-3.5 text-teal-400 shrink-0" />
            <span className="font-semibold text-white">
              {embed.providerLabel}
            </span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="font-mono text-slate-400 truncate">
              ID: {embed.videoId}
            </span>
          </span>
          <a
            href={embed.canonicalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-teal-300 hover:text-teal-200 hover:underline shrink-0"
          >
            <span>Open on {embed.providerLabel.split(' ')[0]}</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      )}
    </div>
  );
};
