import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copyright,
  Globe,
  Link2,
  UploadCloud,
} from 'lucide-react';
import { CATEGORIES, REGIONS } from '../data/seed';
import type {
  ContributeForm,
  ContributeMode,
  Discipline,
  Region,
} from '../types';
import {
  SUPPORTED_EXTERNAL_PROVIDERS,
  parseExternalVideoUrl,
} from '../utils/externalVideo';
import { ExternalVideoEmbed } from './ExternalVideoEmbed';

interface ContributeModalProps {
  form: ContributeForm;
  canUploadVideo: boolean;
  canEmbedExternal: boolean;
  submittedOk: boolean;
  submitting?: boolean;
  onChange: (next: ContributeForm) => void;
  onChangeMode: (mode: ContributeMode) => void;
  onPickFile: (file: File) => void;
  onSubmit: () => void;
  onClose: () => void;
  onSeeSubmissions: () => void;
}

const DRAFT_TIMESTAMPS = ['00:12', '01:05', '02:40', '04:10', '05:30'];

export const ContributeModal: React.FC<ContributeModalProps> = ({
  form,
  canUploadVideo,
  canEmbedExternal,
  submittedOk,
  submitting = false,
  onChange,
  onChangeMode,
  onPickFile,
  onSubmit,
  onClose,
  onSeeSubmissions,
}) => {
  const [dragging, setDragging] = useState(false);
  const [showExternalSteps, setShowExternalSteps] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const activeMode: ContributeMode =
    form.mode === 'external' && canEmbedExternal
      ? 'external'
      : canUploadVideo
      ? 'upload'
      : 'external';
  const isExternal = activeMode === 'external';
  const canSwitchModes = canUploadVideo && canEmbedExternal;

  const externalCheck = useMemo(() => {
    const raw = form.externalUrl.trim();
    if (!raw) return null;
    return parseExternalVideoUrl(raw);
  }, [form.externalUrl]);

  useEffect(() => {
    if (form.errors.length > 0 && !submittedOk) {
      scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [form.errors, submittedOk]);

  return (
    <div
      ref={scrollRef}
      className="fixed inset-0 z-30 bg-slate-50 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={isExternal ? 'Add external video' : 'Contribute a video'}
    >
      <div className="sticky top-0 z-20 bg-white border-b border-slate-200 pt-[env(safe-area-inset-top,0px)]">
        <div className="max-w-2xl mx-auto px-4 h-14 flex items-center justify-between">
          {submittedOk ? (
            <span className="w-14" />
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="text-sm font-semibold text-teal-600 hover:text-teal-700 disabled:opacity-50 min-h-[44px] px-2 -ml-2"
            >
              Cancel
            </button>
          )}
          <span className="font-display font-bold text-sm text-slate-900">
            {submittedOk
              ? 'Submitted'
              : isExternal
              ? 'Add external video'
              : 'Contribute a video'}
          </span>
          {submittedOk ? (
            <button
              type="button"
              onClick={onClose}
              className="text-sm font-semibold text-teal-600 hover:text-teal-700 min-h-[44px] px-2 -mr-2"
            >
              Close
            </button>
          ) : (
            <span className="w-14" />
          )}
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-6 pb-16">
        {submittedOk ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6">
            <h2 className="font-display font-bold text-lg text-slate-900">
              {isExternal
                ? 'External video submitted for review.'
                : 'Thank you. Your video is in review.'}
            </h2>
            <p className="text-sm text-slate-600 mt-2">
              {isExternal
                ? 'The linked video is queued in the clinical review workflow. Once approved, it plays directly inside the Diadikasia procedure player.'
                : 'A clinical reviewer checks every video before anyone can watch it. You can follow the status under Profile.'}
            </p>
            <button
              type="button"
              onClick={onSeeSubmissions}
              className="w-full mt-5 py-3 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold text-sm min-h-[46px] transition-colors"
            >
              See my submissions
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {canSwitchModes && (
              <div
                className="grid grid-cols-2 bg-slate-200/80 rounded-xl p-1 gap-1"
                role="tablist"
                aria-label="Video source type"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={!isExternal}
                  disabled={submitting}
                  onClick={() => onChangeMode('upload')}
                  className={`inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-colors min-h-[42px] disabled:opacity-60 ${
                    !isExternal
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <UploadCloud className="w-4 h-4 shrink-0" />
                  <span>Upload video</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={isExternal}
                  disabled={submitting}
                  onClick={() => onChangeMode('external')}
                  className={`inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-colors min-h-[42px] disabled:opacity-60 ${
                    isExternal
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Globe className="w-4 h-4 shrink-0" />
                  <span>Add external video</span>
                </button>
              </div>
            )}

            {form.errors.length > 0 && (
              <div
                className="bg-white border border-red-600 rounded-2xl p-4"
                role="alert"
              >
                <div className="font-bold text-sm text-slate-900">
                  Before you submit
                </div>
                <ul className="mt-1.5 space-y-1">
                  {form.errors.map((err, i) => (
                    <li key={i} className="text-xs font-medium text-red-700">
                      {err}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {isExternal ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <div>
                  <label
                    htmlFor="contrib-external-url"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    External video URL or embed code
                  </label>
                  <div className="relative">
                    <Link2
                      className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="contrib-external-url"
                      type="text"
                      inputMode="url"
                      autoComplete="off"
                      spellCheck={false}
                      disabled={submitting}
                      maxLength={1500}
                      value={form.externalUrl}
                      onChange={(e) =>
                        onChange({ ...form, externalUrl: e.target.value })
                      }
                      placeholder="Paste a YouTube/Vimeo link or an <iframe> embed code (e.g. Brightcove / AAP)"
                      className="w-full border border-slate-300 bg-white rounded-xl pl-9 pr-3.5 py-2.5 min-h-[44px] text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-50"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1.5 leading-snug">
                    Supports{' '}
                    {SUPPORTED_EXTERNAL_PROVIDERS.map((p) => p.label).join(', ')}{' '}
                    (including YouTube Shorts and official{' '}
                    <code className="font-mono text-[10px] text-slate-600">
                      &lt;iframe&gt;
                    </code>{' '}
                    embed codes from medical journals). Linked videos are never
                    uploaded to storage.
                  </p>
                </div>

                {externalCheck && externalCheck.valid && externalCheck.parsed && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-800">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>
                          Detected: {externalCheck.parsed.providerLabel}
                          {externalCheck.parsed.extractedFromIframe
                            ? ' (extracted from embed code)'
                            : ''}
                        </span>
                      </span>
                      <span className="font-mono text-[11px] text-emerald-900/80">
                        Video ID: {externalCheck.parsed.videoId}
                      </span>
                    </div>

                    <div className="w-full rounded-xl overflow-hidden bg-black border border-slate-200">
                      <ExternalVideoEmbed
                        embed={externalCheck.parsed}
                        title={form.title.trim() || 'External video preview'}
                        showSourceFooter
                        eager
                      />
                    </div>
                  </div>
                )}

                {externalCheck && !externalCheck.valid && (
                  <div
                    className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-xs text-red-800"
                    role="alert"
                  >
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>{externalCheck.error}</span>
                  </div>
                )}
              </div>
            ) : (
              <>
                {form.url && (
                  <div>
                    <video
                      src={form.url}
                      controls
                      playsInline
                      className="w-full rounded-2xl bg-black max-h-64"
                    />
                    <div className="text-xs text-slate-500 mt-1">
                      {form.name}
                    </div>
                  </div>
                )}

                <label
                  onDragEnter={(e) => {
                    if (submitting) return;
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragOver={(e) => {
                    if (submitting) return;
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    setDragging(false);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    if (submitting) return;
                    const file = e.dataTransfer.files[0];
                    if (file) onPickFile(file);
                  }}
                  className={`block border-2 border-dashed rounded-2xl p-7 text-center transition-colors ${
                    submitting
                      ? 'border-slate-200 bg-slate-100 cursor-not-allowed opacity-70'
                      : dragging
                      ? 'border-teal-500 bg-teal-50 cursor-pointer'
                      : 'border-slate-300 bg-white hover:border-teal-400 cursor-pointer'
                  }`}
                >
                  <UploadCloud className="w-7 h-7 text-teal-600 mx-auto mb-2" />
                  <div className="font-semibold text-sm text-slate-800">
                    {form.name
                      ? 'Choose a different video'
                      : 'Drag a video here, or tap to choose one'}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    MP4, MOV, or WebM (up to 50 MB). Filming on a phone is fine.
                  </div>
                  <input
                    type="file"
                    accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
                    hidden
                    disabled={submitting}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) onPickFile(file);
                    }}
                  />
                </label>

                {form.genState === 1 && (
                  <div className="bg-white border border-slate-200 rounded-2xl p-4">
                    <div className="font-bold text-sm text-slate-900">
                      Analysing video…
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Drafting the step-by-step guide and practice activities.
                    </p>
                  </div>
                )}

                {form.genState === 2 && (
                  <div className="bg-white border border-slate-200 rounded-2xl p-4">
                    <div className="font-bold text-sm text-slate-900">
                      Draft guide ready
                    </div>
                    <p className="text-xs text-slate-500 mt-1 mb-3">
                      In the real app these steps come from your video. You will
                      review and edit them before submitting.
                    </p>
                    <div className="space-y-2">
                      {DRAFT_TIMESTAMPS.map((ts, i) => (
                        <div key={ts} className="flex items-center gap-2.5">
                          <span className="font-mono tabular-nums text-xs text-slate-500 w-11 shrink-0">
                            {ts}
                          </span>
                          <input
                            type="text"
                            disabled={submitting}
                            value={form.steps[i] || ''}
                            onChange={(e) => {
                              const nextSteps = [...form.steps];
                              nextSteps[i] = e.target.value;
                              onChange({ ...form, steps: nextSteps });
                            }}
                            className="flex-1 border border-slate-300 bg-white rounded-xl px-3 py-2 min-h-[40px] text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-50"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Procedure type
                </span>
                <div className="grid grid-cols-2 bg-slate-100 rounded-xl p-1 gap-1">
                  {(['nursing', 'surgical'] as Discipline[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      disabled={submitting}
                      onClick={() =>
                        onChange({ ...form, discipline: d, category: '' })
                      }
                      className={`py-2 rounded-lg text-sm font-semibold transition-colors min-h-[40px] disabled:opacity-60 ${
                        form.discipline === d
                          ? 'bg-teal-600 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {d === 'nursing' ? 'Nursing' : 'Surgical'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="contrib-cat"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Category
                  </label>
                  <select
                    id="contrib-cat"
                    disabled={submitting}
                    value={form.category}
                    onChange={(e) =>
                      onChange({ ...form, category: e.target.value })
                    }
                    className="w-full border border-slate-300 bg-white rounded-xl px-3.5 py-2.5 min-h-[44px] text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-50"
                  >
                    <option value="">Choose a category</option>
                    {CATEGORIES[form.discipline].map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="contrib-region"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Region of teaching context
                  </label>
                  <select
                    id="contrib-region"
                    disabled={submitting}
                    value={form.region}
                    onChange={(e) =>
                      onChange({ ...form, region: e.target.value as Region })
                    }
                    className="w-full border border-slate-300 bg-white rounded-xl px-3.5 py-2.5 min-h-[44px] text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-50"
                  >
                    {REGIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="contrib-title"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  {isExternal ? 'Video title' : 'Procedure title'}
                </label>
                <input
                  id="contrib-title"
                  type="text"
                  disabled={submitting}
                  maxLength={160}
                  value={form.title}
                  onChange={(e) => onChange({ ...form, title: e.target.value })}
                  placeholder="e.g. Manual blood pressure measurement"
                  className="w-full border border-slate-300 bg-white rounded-xl px-3.5 py-2.5 min-h-[44px] text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-50"
                />
              </div>

              <div>
                <label
                  htmlFor="contrib-description"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Description{' '}
                  {!isExternal && (
                    <span className="font-normal text-slate-400">
                      (optional)
                    </span>
                  )}
                </label>
                <textarea
                  id="contrib-description"
                  rows={3}
                  disabled={submitting}
                  maxLength={1200}
                  value={form.description}
                  onChange={(e) =>
                    onChange({ ...form, description: e.target.value })
                  }
                  placeholder="Summarize key clinical learning points, indications, or context for learners."
                  className="w-full border border-slate-300 bg-white rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-50 resize-y"
                />
              </div>

              {isExternal ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                    <Copyright
                      className="w-4 h-4 text-teal-600 shrink-0"
                      aria-hidden="true"
                    />
                    <span>Original creator attribution</span>
                  </div>

                  <div>
                    <label
                      htmlFor="contrib-credit-owner"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Original creator / channel
                    </label>
                    <input
                      id="contrib-credit-owner"
                      type="text"
                      disabled={submitting}
                      maxLength={120}
                      value={form.creditOwner}
                      onChange={(e) =>
                        onChange({
                          ...form,
                          hasCredit: true,
                          creditOwner: e.target.value,
                        })
                      }
                      placeholder="e.g. WHO Clinical Skills, Osmosis, or Dr. Jane Doe"
                      className="w-full border border-slate-300 bg-white rounded-xl px-3.5 py-2.5 min-h-[44px] text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-50"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="contrib-credit-url"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Creator / source link{' '}
                      <span className="font-normal text-slate-400">
                        (optional — defaults to video link)
                      </span>
                    </label>
                    <div className="relative">
                      <Link2
                        className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="contrib-credit-url"
                        type="url"
                        disabled={submitting}
                        maxLength={300}
                        value={form.creditUrl}
                        onChange={(e) =>
                          onChange({ ...form, creditUrl: e.target.value })
                        }
                        placeholder={
                          externalCheck?.parsed?.canonicalUrl ||
                          'https://youtube.com/@channel'
                        }
                        className="w-full border border-slate-300 bg-white rounded-xl pl-9 pr-3.5 py-2.5 min-h-[44px] text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-50"
                      />
                    </div>
                  </div>
                </div>
              ) : null}

              <div>
                <label
                  htmlFor="contrib-by"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  {isExternal
                    ? 'Curated / added by (admin name)'
                    : form.hasCredit
                    ? 'Your name and credentials (uploader)'
                    : 'Your name and credentials'}
                </label>
                <input
                  id="contrib-by"
                  type="text"
                  disabled={submitting}
                  value={form.by}
                  onChange={(e) => onChange({ ...form, by: e.target.value })}
                  placeholder="e.g. Amina Garba, RN, Nurse Educator"
                  className="w-full border border-slate-300 bg-white rounded-xl px-3.5 py-2.5 min-h-[44px] text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-50"
                />
              </div>

              <div>
                <label
                  htmlFor="contrib-org"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  School, hospital or organization
                </label>
                <input
                  id="contrib-org"
                  type="text"
                  disabled={submitting}
                  value={form.org}
                  onChange={(e) => onChange({ ...form, org: e.target.value })}
                  placeholder={
                    isExternal
                      ? 'e.g. Diadikasia Clinical Editorial'
                      : undefined
                  }
                  className="w-full border border-slate-300 bg-white rounded-xl px-3.5 py-2.5 min-h-[44px] text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-50"
                />
              </div>

              {isExternal && (
                <div className="pt-1 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowExternalSteps((prev) => !prev)}
                    className="w-full flex items-center justify-between gap-2 py-1.5 text-left"
                  >
                    <div>
                      <div className="text-xs font-semibold text-slate-800">
                        Step-by-step study guide (optional)
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Edit the procedure steps learners will check off and
                        practice with this video.
                      </p>
                    </div>
                    {showExternalSteps ? (
                      <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                    )}
                  </button>

                  {showExternalSteps && (
                    <div className="mt-2.5 space-y-2">
                      {DRAFT_TIMESTAMPS.map((ts, i) => (
                        <div key={ts} className="flex items-center gap-2.5">
                          <span className="font-mono tabular-nums text-xs text-slate-500 w-7 shrink-0">
                            {i + 1}.
                          </span>
                          <input
                            type="text"
                            disabled={submitting}
                            value={form.steps[i] || ''}
                            onChange={(e) => {
                              const nextSteps = [...form.steps];
                              nextSteps[i] = e.target.value;
                              onChange({ ...form, steps: nextSteps });
                            }}
                            placeholder={`Procedure step ${i + 1}`}
                            className="flex-1 border border-slate-300 bg-white rounded-xl px-3 py-2 min-h-[40px] text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-50"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Optional original video owner credit for uploaded files */}
              {!isExternal && (
                <div className="pt-1 border-t border-slate-100">
                  <div className="flex items-center justify-between gap-3 py-1">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Copyright
                        className="w-4 h-4 text-teal-600 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-800">
                          Credit original video owner
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                          Turn on if this video was created by someone else (e.g.
                          pilot or third-party video).
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={form.hasCredit}
                      aria-label="Credit original video owner"
                      disabled={submitting}
                      onClick={() =>
                        onChange({
                          ...form,
                          hasCredit: !form.hasCredit,
                        })
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2 disabled:opacity-50 ${
                        form.hasCredit ? 'bg-teal-600' : 'bg-slate-200'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                          form.hasCredit ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  {form.hasCredit && (
                    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-3">
                      <div>
                        <label
                          htmlFor="contrib-credit-owner"
                          className="block text-xs font-semibold text-slate-700 mb-1.5"
                        >
                          Original owner / creator
                        </label>
                        <input
                          id="contrib-credit-owner"
                          type="text"
                          disabled={submitting}
                          maxLength={120}
                          value={form.creditOwner}
                          onChange={(e) =>
                            onChange({ ...form, creditOwner: e.target.value })
                          }
                          placeholder="e.g. WHO Clinical Skills, Osmosis, or Dr. Jane Doe"
                          className="w-full border border-slate-300 bg-white rounded-xl px-3.5 py-2.5 min-h-[44px] text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-50"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="contrib-credit-url"
                          className="block text-xs font-semibold text-slate-700 mb-1.5"
                        >
                          Original source link{' '}
                          <span className="font-normal text-slate-400">
                            (optional)
                          </span>
                        </label>
                        <div className="relative">
                          <Link2
                            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                            aria-hidden="true"
                          />
                          <input
                            id="contrib-credit-url"
                            type="url"
                            disabled={submitting}
                            maxLength={300}
                            value={form.creditUrl}
                            onChange={(e) =>
                              onChange({ ...form, creditUrl: e.target.value })
                            }
                            placeholder="https://youtube.com/... or website URL"
                            className="w-full border border-slate-300 bg-white rounded-xl pl-9 pr-3.5 py-2.5 min-h-[44px] text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-50"
                          />
                        </div>
                      </div>

                      {form.creditOwner.trim() && (
                        <div className="flex items-center gap-1.5 pt-1 text-[11px] text-slate-500">
                          <Copyright
                            className="w-3 h-3 text-teal-600/80 shrink-0"
                            aria-hidden="true"
                          />
                          <span className="truncate">
                            Will display as:{' '}
                            <span className="font-medium text-slate-700">
                              Credit: {form.creditOwner.trim()}
                            </span>
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="pt-2 space-y-3">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={submitting}
                    checked={form.ownsRights}
                    onChange={(e) =>
                      onChange({ ...form, ownsRights: e.target.checked })
                    }
                    className="mt-0.5 w-4 h-4 accent-teal-600 shrink-0"
                  />
                  <span className="text-sm text-slate-700">
                    {isExternal
                      ? 'This external video is publicly embeddable from a legitimate provider and properly credits the original creator.'
                      : form.hasCredit
                      ? 'I have permission to share this video, or it is shared for pilot evaluation with credit to the original owner.'
                      : 'I own the rights to this video or have permission to share it.'}
                  </span>
                </label>

                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={submitting}
                    checked={form.patientConsent}
                    onChange={(e) =>
                      onChange({ ...form, patientConsent: e.target.checked })
                    }
                    className="mt-0.5 w-4 h-4 accent-teal-600 shrink-0"
                  />
                  <span className="text-sm text-slate-700">
                    No patient can be identified in this video, or appropriate
                    patient consent applies.
                  </span>
                </label>
              </div>
            </div>

            {form.errors.length > 0 && (
              <p className="text-xs font-medium text-red-700 px-1" role="status">
                {form.errors.length === 1
                  ? form.errors[0]
                  : `${form.errors.length} items need attention above before submitting.`}
              </p>
            )}

            <button
              type="button"
              disabled={submitting}
              onClick={onSubmit}
              className="w-full py-3.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold text-sm min-h-[46px] transition-colors"
            >
              {submitting
                ? isExternal
                  ? 'Submitting external video…'
                  : 'Uploading video & submitting…'
                : isExternal
                ? 'Submit external video for review'
                : 'Submit for review'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
