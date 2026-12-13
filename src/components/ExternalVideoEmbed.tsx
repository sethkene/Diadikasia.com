import React from 'react';
import { ExternalLink, Globe } from 'lucide-react';
import type { ParsedExternalVideo } from '../utils/externalVideo';

interface ExternalVideoEmbedProps {
  embed: ParsedExternalVideo;
  title: string;
  className?: string;
  showSourceFooter?: boolean;
}

export const ExternalVideoEmbed: React.FC<ExternalVideoEmbedProps> = ({
  embed,
  title,
  className = '',
  showSourceFooter = false,
}) => {
  return (
    <div className={`w-full h-full flex flex-col bg-black ${className}`}>
      <div className="relative flex-1 w-full h-full min-h-0 bg-black">
        <iframe
          src={embed.embedUrl}
          title={`${title} (${embed.providerLabel})`}
          className="w-full h-full border-0 bg-black"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
          allowFullScreen
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
        />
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
