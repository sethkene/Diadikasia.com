import React, { useState } from 'react';
import { Check, Copyright, ExternalLink, Play, Trash2, X } from 'lucide-react';
import { REVIEW_CHECKLIST } from '../data/seed';
import type { SubmissionItem, SubmissionStatus } from '../types';
import { getProcedureGradient } from '../utils/format';
import { getSafeExternalCreditUrl } from '../utils/videoCredit';
import { resolveExternalVideoEmbed } from '../utils/externalVideo';
import { ExternalVideoEmbed } from './ExternalVideoEmbed';

interface ReviewQueueModalProps {
  queue: SubmissionItem[];
  busyIds?: Set<number>;
  onToggleCheck: (submissionId: number, checkIndex: number) => void;
  onChangeNote: (submissionId: number, note: string) => void;
  onDecide: (
    submissionId: number,
    decision: Exclude<SubmissionStatus, 'pending'>,
  ) => void;
  onClearRejectedSubmission?: (submissionId: number) => void;
  onClearAllRejectedSubmissions?: (submissionIds: number[]) => void;
  onClose: () => void;
}

const DECIDED_LABELS: Record<Exclude<SubmissionStatus, 'pending'>, string> = {
  ok: 'Published',
  chg: 'Changes requested',
  rej: 'Not published',
};

export const ReviewQueueModal: React.FC<ReviewQueueModalProps> = ({
  queue,
  busyIds,
  onToggleCheck,
  onChangeNote,
  onDecide,
  onClearRejectedSubmission,
  onClearAllRejectedSubmissions,
  onClose,
}) => {
  const [failedIds, setFailedIds] = useState<Set<number>>(() => new Set());
  const pending = queue.filter((q) => q.status === 'pending');
  const decided = queue.filter((q) => q.status !== 'pending');
  const rejectedIds = decided
    .filter((q) => q.status === 'rej')
    .map((q) => q.id);

  return (
    <div
      className="fixed inset-0 z-30 bg-slate-50 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Review queue"
    >
      <div className="sticky top-0 z-20 bg-white border-b border-slate-200 pt-[env(safe-area-inset-top,0px)]">
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="text-sm font-semibold text-teal-600 hover:text-teal-700 min-h-[44px] px-2 -ml-2"
          >
            Close
          </button>
          <span className="font-display font-bold text-sm text-slate-900">
            Review queue
          </span>
          <span className="w-12" />
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 py-6 pb-16 space-y-5">
        <p className="text-sm text-slate-600 tabular-nums">
          {pending.length} waiting for review. Nothing is published until a
          reviewer approves it.
        </p>

        {pending.length > 0 ? (
          pending.map((item) => {
            const isBusy = Boolean(busyIds?.has(item.id));
            const externalEmbed = resolveExternalVideoEmbed({
              externalVideoUrl: item.externalVideoUrl,
              videoProvider: item.videoProvider,
              externalVideoId: item.externalVideoId,
              videoUrl: item.url,
            });
            const safeCreditUrl = getSafeExternalCreditUrl(
              item.credit?.sourceUrl || externalEmbed?.canonicalUrl,
            );
            return (
              <div
                key={item.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
              >
                <div>
                  <h3 className="font-display font-bold text-base text-slate-900">
                    {item.title}
                  </h3>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {item.credit?.ownerName ? 'Shared by ' : ''}
                    {item.instructor} · {item.organization}
                  </div>
                  <div className="text-xs text-teal-700 font-medium mt-1.5">
                    {item.discipline === 'nursing' ? 'Nursing' : 'Surgical'} ·{' '}
                    {item.category} · {item.region}
                    {externalEmbed && (
                      <> · External embed ({externalEmbed.providerLabel})</>
                    )}
                  </div>
                  {item.description && (
                    <p className="mt-2 text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                      {item.description}
                    </p>
                  )}
                  {item.credit?.ownerName && (
                    <div className="mt-2 flex items-center flex-wrap gap-x-2 gap-y-1 text-xs text-slate-600 border-l-2 border-teal-500/70 pl-2.5 py-0.5">
                      <Copyright
                        className="w-3.5 h-3.5 text-teal-700 shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        Video credit:{' '}
                        <span className="font-semibold text-slate-900">
                          {item.credit.ownerName}
                        </span>
                      </span>
                      {safeCreditUrl && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <a
                            href={safeCreditUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-teal-700 hover:underline"
                          >
                            <span>Original source</span>
                            <ExternalLink
                              className="w-3 h-3"
                              aria-hidden="true"
                            />
                          </a>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {externalEmbed ? (
                  <div className="w-full rounded-xl overflow-hidden bg-black border border-slate-200">
                    <ExternalVideoEmbed
                      embed={externalEmbed}
                      title={item.title}
                      showSourceFooter
                      eager
                    />
                  </div>
                ) : item.url && !failedIds.has(item.id) ? (
                  <video
                    src={item.url}
                    controls
                    playsInline
                    onError={() =>
                      setFailedIds((prev) => new Set(prev).add(item.id))
                    }
                    className="w-full rounded-xl bg-black max-h-64"
                  />
                ) : (
                  <div
                    className="aspect-video rounded-xl flex items-center justify-center text-white"
                    style={{
                      background: getProcedureGradient((item.id * 47) % 360),
                    }}
                  >
                    <div className="w-12 h-12 rounded-full bg-white/90 text-slate-900 flex items-center justify-center">
                      <Play className="w-5 h-5 ml-0.5 fill-current" />
                    </div>
                  </div>
                )}

                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                    Draft step guide
                  </div>
                  <div className="space-y-1 text-sm text-slate-700">
                    {item.steps.map((s, i) => (
                      <div key={i} className="flex gap-2">
                        <span className="font-mono tabular-nums text-xs text-slate-400 mt-0.5">
                          {i + 1}.
                        </span>
                        <span>{s}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Contributor confirmed
                  </div>
                  <div className="text-xs font-medium text-emerald-700 flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5" />
                    {item.credit?.ownerName
                      ? `Permission / pilot sharing confirmed with credit to ${item.credit.ownerName}`
                      : 'Owns the rights or has permission to share'}
                  </div>
                  <div className="text-xs font-medium text-emerald-700 flex items-center gap-1.5 mt-1">
                    <Check className="w-3.5 h-3.5" />
                    No identifiable patient, or written consent held
                  </div>
                </div>

                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                    Reviewer checklist
                  </div>
                  <div className="space-y-2">
                    {REVIEW_CHECKLIST.map((label, idx) => (
                      <label
                        key={idx}
                        className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          disabled={isBusy}
                          checked={Boolean(item.checks[idx])}
                          onChange={() => onToggleCheck(item.id, idx)}
                          className="mt-0.5 w-4 h-4 accent-teal-600 shrink-0"
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor={`review-note-${item.id}`}
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Note to the contributor
                  </label>
                  <input
                    id={`review-note-${item.id}`}
                    type="text"
                    disabled={isBusy}
                    value={item.note}
                    onChange={(e) => onChangeNote(item.id, e.target.value)}
                    placeholder="Required to request changes or reject"
                    className="w-full border border-slate-300 bg-white rounded-xl px-3.5 py-2.5 min-h-[44px] text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-50"
                  />
                </div>

                {item.err && (
                  <p className="text-xs font-medium text-red-700" role="alert">
                    {item.err}
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onDecide(item.id, 'ok')}
                    className="py-2.5 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold text-xs min-h-[44px] transition-colors"
                  >
                    {isBusy ? 'Processing…' : 'Approve and publish'}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onDecide(item.id, 'chg')}
                    className="py-2.5 px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 disabled:cursor-not-allowed text-slate-900 font-semibold text-xs min-h-[44px] transition-colors"
                  >
                    {isBusy ? 'Saving…' : 'Request changes'}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onDecide(item.id, 'rej')}
                    className="py-2.5 px-3 rounded-xl border border-red-600 bg-white hover:bg-red-50 disabled:opacity-60 disabled:cursor-not-allowed text-red-700 font-semibold text-xs min-h-[44px] transition-colors"
                  >
                    {isBusy ? 'Saving…' : 'Reject'}
                  </button>
                </div>
              </div>
            );
          })
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl p-6">
            <div className="font-bold text-slate-900">Nothing waiting</div>
            <p className="text-sm text-slate-600 mt-1">
              New submissions appear here.
            </p>
          </div>
        )}

        {decided.length > 0 && (
          <div className="space-y-2.5 pt-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Decided
              </h3>
              {rejectedIds.length > 0 && onClearAllRejectedSubmissions && (
                <button
                  type="button"
                  onClick={() => onClearAllRejectedSubmissions(rejectedIds)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 hover:text-red-800 px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50/70 hover:bg-red-50 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear rejected ({rejectedIds.length})</span>
                </button>
              )}
            </div>
            {decided.map((item) => (
              <div
                key={item.id}
                className="bg-white border border-slate-200 rounded-2xl p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-sm text-slate-900 min-w-0">
                    {item.title}
                  </div>
                  {item.status === 'rej' && onClearRejectedSubmission && (
                    <button
                      type="button"
                      onClick={() => onClearRejectedSubmission(item.id)}
                      title="Clear rejected item from history"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-red-700 px-2 py-1 rounded-lg hover:bg-red-50 shrink-0 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Clear</span>
                    </button>
                  )}
                </div>
                {item.credit?.ownerName && (
                  <div className="mt-1 flex items-center gap-1 text-[11px] text-slate-500">
                    <Copyright
                      className="w-3 h-3 text-teal-600/80 shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      Credit:{' '}
                      <span className="font-medium text-slate-700">
                        {item.credit.ownerName}
                      </span>
                    </span>
                  </div>
                )}
                <div className="mt-1.5">
                  <span
                    className={`text-xs font-bold ${
                      item.status === 'ok'
                        ? 'text-emerald-700'
                        : item.status === 'rej'
                        ? 'text-red-700'
                        : 'text-amber-700'
                    }`}
                  >
                    {
                      DECIDED_LABELS[
                        item.status as Exclude<SubmissionStatus, 'pending'>
                      ]
                    }
                  </span>
                </div>
                {item.note && (
                  <p className="text-xs text-slate-600 mt-1.5">{item.note}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
