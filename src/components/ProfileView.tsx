import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Flag,
  LogOut,
  Plus,
  Shield,
  Trash2,
  UserCheck,
  UserPlus,
  Video,
} from 'lucide-react';
import type {
  FeedbackCategory,
  FeedbackItem,
  FeedbackStatus,
  InstructorApplication,
  ProcedureVideo,
  ReelPost,
  ReportedPost,
  StaffPermissions,
  SubmissionItem,
  UserProfile,
} from '../types';
import {
  resolveAvatarUrl,
  subscribeAvatarRegistry,
} from '../utils/avatar';
import {
  CLINICAL_TITLE_SUGGESTIONS,
  MAX_CLINICAL_TITLE_LENGTH,
  sanitizeClinicalTitle,
} from '../utils/clinicalTitle';
import { AdminFeedbackTab } from './AdminFeedbackTab';
import { FeedbackCentreSection } from './FeedbackCentreSection';
import { ProcedureCard } from './ProcedureCard';
import { UserAvatar } from './UserAvatar';
import { WebPushSettingsCard } from './WebPushSettingsCard';

interface ProfileViewProps {
  user: UserProfile;
  accounts: UserProfile[];
  applications: InstructorApplication[];
  submissions: SubmissionItem[];
  reports: ReportedPost[];
  posts: ReelPost[];
  videos: ProcedureVideo[];
  savedVideos: ProcedureVideo[];
  extraViews: Record<number, number>;
  completedStepsMap: Record<number, boolean[]>;
  shareEnabled: boolean;
  onToggleShare: (enabled: boolean) => void;
  onUpdateClinicalTitle?: (
    title: string,
  ) => Promise<{ error?: string } | void>;
  onUploadAvatar?: (file: File) => Promise<{ error?: string } | void>;
  onRemoveAvatar?: () => Promise<{ error?: string } | void>;
  onOpenApplyInstructor: () => void;
  onApproveApplication: (appId: number) => void;
  onDeclineApplication: (appId: number, note: string) => void;
  onRevokeInstructor: (account: UserProfile) => void;
  onAddSubAdmin: (data: {
    name: string;
    email: string;
    permissions: StaffPermissions;
  }) => Promise<string | null> | string | null;
  onUpdateSubAdminPermissions: (
    account: UserProfile,
    permissions: StaffPermissions,
  ) => void;
  onRemoveSubAdmin: (account: UserProfile) => void;
  onModerateReport: (reportId: number, action: 'removed' | 'dismissed') => void;
  onOpenContribute: () => void;
  onOpenReviewQueue: () => void;
  onOpenVideo: (id: number) => void;
  onOpenInstructorProfile?: (instructorName: string) => void;
  onSignOut: () => void;
  myFeedback?: FeedbackItem[];
  myFeedbackLoading?: boolean;
  myFeedbackError?: string | null;
  onRetryMyFeedback?: () => void;
  onSubmitFeedback?: (params: {
    category: FeedbackCategory;
    subject: string;
    message: string;
    isAnonymous: boolean;
    file?: File | null;
  }) => Promise<{ item?: FeedbackItem; error?: string }>;
  adminFeedback?: FeedbackItem[];
  adminFeedbackLoading?: boolean;
  adminFeedbackError?: string | null;
  onRetryAdminFeedback?: () => void;
  onAdminUpdateFeedback?: (params: {
    feedbackId: number;
    status: FeedbackStatus;
    adminResponse: string;
    internalNote: string;
  }) => Promise<{ error?: string }>;
  highlightedFeedbackId?: number | null;
  onClearFeedbackHighlight?: () => void;
  requestedAdminTab?: AdminSection | null;
  onClearRequestedAdminTab?: () => void;
  onToast?: (msg: string) => void;
}

const STATUS_LABELS: Record<SubmissionItem['status'], string> = {
  pending: 'Pending review',
  ok: 'Published',
  chg: 'Changes requested',
  rej: 'Not published',
};

export type AdminSection =
  | 'applications'
  | 'instructors'
  | 'staff'
  | 'moderation'
  | 'feedback'
  | 'users';

function formatYoutubeHref(handle: string): string {
  const trimmed = handle.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  if (trimmed.startsWith('youtube.com') || trimmed.startsWith('www.')) {
    return `https://${trimmed}`;
  }
  const cleanHandle = trimmed.startsWith('@') ? trimmed : `@${trimmed}`;
  return `https://www.youtube.com/${cleanHandle}`;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  accounts,
  applications,
  submissions,
  reports,
  posts,
  videos,
  savedVideos,
  extraViews,
  completedStepsMap,
  shareEnabled,
  onToggleShare,
  onUpdateClinicalTitle,
  onUploadAvatar,
  onRemoveAvatar,
  onOpenApplyInstructor,
  onApproveApplication,
  onDeclineApplication,
  onRevokeInstructor,
  onAddSubAdmin,
  onUpdateSubAdminPermissions,
  onRemoveSubAdmin,
  onModerateReport,
  onOpenContribute,
  onOpenReviewQueue,
  onOpenVideo,
  onOpenInstructorProfile,
  onSignOut,
  myFeedback = [],
  myFeedbackLoading = false,
  myFeedbackError = null,
  onRetryMyFeedback,
  onSubmitFeedback,
  adminFeedback = [],
  adminFeedbackLoading = false,
  adminFeedbackError = null,
  onRetryAdminFeedback,
  onAdminUpdateFeedback,
  highlightedFeedbackId = null,
  onClearFeedbackHighlight,
  requestedAdminTab = null,
  onClearRequestedAdminTab,
  onToast,
}) => {
  const [adminTab, setAdminTab] = useState<AdminSection>('applications');
  const [declineNotes, setDeclineNotes] = useState<Record<number, string>>({});
  const [showAddStaff, setShowAddStaff] = useState(false);
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffCanReview, setStaffCanReview] = useState(true);
  const [staffCanModerate, setStaffCanModerate] = useState(true);
  const [staffErr, setStaffErr] = useState('');
  const [staffSaving, setStaffSaving] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [titleDraft, setTitleDraft] = useState(user.clinicalTitle || '');
  const [titleSaving, setTitleSaving] = useState(false);
  const [titleError, setTitleError] = useState('');
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const [, setAvatarRegistryTick] = useState(0);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return subscribeAvatarRegistry(() => {
      setAvatarRegistryTick((t) => t + 1);
    });
  }, []);

  const hasCurrentAvatar = Boolean(
    resolveAvatarUrl({ userId: user.id, avatarUrl: user.avatarUrl }),
  );

  const handleAvatarFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onUploadAvatar || avatarBusy) return;
    setAvatarError('');
    setAvatarBusy(true);
    try {
      const res = await onUploadAvatar(file);
      if (res && res.error) {
        setAvatarError(res.error);
      }
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleRemoveAvatarClick = async () => {
    if (!onRemoveAvatar || avatarBusy) return;
    setAvatarError('');
    setAvatarBusy(true);
    try {
      const res = await onRemoveAvatar();
      if (res && res.error) {
        setAvatarError(res.error);
      }
    } finally {
      setAvatarBusy(false);
    }
  };

  const renderEditableAvatar = (
    bgClass = 'bg-teal-600 text-white',
    sizeClass = 'w-14 h-14 text-lg',
    darkSurface = false,
  ) => (
    <div className="relative shrink-0">
      <input
        ref={avatarInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleAvatarFileChange}
        className="hidden"
        aria-label="Upload profile picture"
      />
      <button
        type="button"
        disabled={!onUploadAvatar || avatarBusy}
        onClick={() => avatarInputRef.current?.click()}
        aria-label={
          hasCurrentAvatar ? 'Change profile picture' : 'Add profile picture'
        }
        title={
          hasCurrentAvatar ? 'Change profile picture' : 'Add profile picture'
        }
        className="group relative block rounded-full focus:outline-none focus:ring-2 focus:ring-teal-500 focus:ring-offset-2 disabled:opacity-70"
      >
        <UserAvatar
          name={user.name}
          userId={user.id}
          avatarUrl={user.avatarUrl}
          sizeClass={sizeClass}
          bgClass={bgClass}
          className="transition-opacity group-hover:opacity-90"
        >
          {onUploadAvatar && (
            <span
              className={`absolute -right-0.5 -bottom-0.5 w-6 h-6 rounded-full flex items-center justify-center shadow-xs border-2 ${
                darkSurface
                  ? 'bg-slate-800 border-slate-900 text-teal-300'
                  : 'bg-white border-white text-teal-700 ring-1 ring-slate-200'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
            </span>
          )}
        </UserAvatar>
      </button>
    </div>
  );

  const renderAvatarActions = (darkSurface = false) => {
    if (!onUploadAvatar && !onRemoveAvatar) return null;
    return (
      <div className="mt-1.5 space-y-1">
        <div className="flex items-center flex-wrap gap-x-3 gap-y-1">
          {onUploadAvatar && (
            <button
              type="button"
              disabled={avatarBusy}
              onClick={() => avatarInputRef.current?.click()}
              className={`inline-flex items-center gap-1 text-xs font-semibold transition-colors disabled:opacity-60 ${
                darkSurface
                  ? 'text-teal-300 hover:text-teal-200'
                  : 'text-teal-700 hover:text-teal-800'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>
                {avatarBusy
                  ? 'Saving photo…'
                  : hasCurrentAvatar
                  ? 'Change photo'
                  : 'Add photo'}
              </span>
            </button>
          )}
          {hasCurrentAvatar && onRemoveAvatar && (
            <button
              type="button"
              disabled={avatarBusy}
              onClick={handleRemoveAvatarClick}
              className={`text-xs font-semibold transition-colors disabled:opacity-60 ${
                darkSurface
                  ? 'text-slate-300 hover:text-rose-300'
                  : 'text-slate-500 hover:text-red-700'
              }`}
            >
              Remove
            </button>
          )}
        </div>
        {avatarError && (
          <p
            role="alert"
            className={`text-xs font-medium ${
              darkSurface ? 'text-rose-300' : 'text-red-600'
            }`}
          >
            {avatarError}
          </p>
        )}
      </div>
    );
  };

  useEffect(() => {
    setTitleDraft(user.clinicalTitle || '');
  }, [user.clinicalTitle]);

  const handleSaveClinicalTitle = async (nextRaw: string) => {
    if (!onUpdateClinicalTitle || titleSaving) return;
    setTitleError('');
    setTitleSaving(true);
    try {
      const cleaned = sanitizeClinicalTitle(nextRaw);
      const res = await onUpdateClinicalTitle(cleaned);
      if (res && res.error) {
        setTitleError(res.error);
      } else {
        setTitleDraft(cleaned);
      }
    } finally {
      setTitleSaving(false);
    }
  };

  useEffect(() => {
    if (user.role !== 'admin') {
      if (adminTab !== 'applications') {
        setAdminTab('applications');
      }
      return;
    }
    if (requestedAdminTab) {
      setAdminTab(requestedAdminTab);
      onClearRequestedAdminTab?.();
    }
  }, [requestedAdminTab, user.role, adminTab, onClearRequestedAdminTab]);

  const pendingVideosCount = submissions.filter(
    (s) => s.status === 'pending',
  ).length;
  const openReports = reports.filter((r) => r.status === 'open');
  const pendingApps = applications.filter((a) => a.status === 'pending');
  const approvedInstructors = accounts.filter((a) => a.role === 'instructor');
  const subAdmins = accounts.filter((a) => a.role === 'sub_admin');
  const learners = accounts.filter((a) => a.role === 'learner');
  const admins = accounts.filter((a) => a.role === 'admin');

  const myApplication = applications.find(
    (a) => a.email.toLowerCase() === user.email.toLowerCase(),
  );

  const mySubmissions = submissions.filter(
    (s) =>
      s.submittedByEmail?.toLowerCase() === user.email.toLowerCase() ||
      s.instructor.toLowerCase().includes(user.name.toLowerCase()),
  );

  const renderSavedVideosSection = () => (
    <div>
      <h2 className="text-xs font-extrabold uppercase tracking-wider text-white auth-text-legible mb-2.5">
        Saved videos ({savedVideos.length})
      </h2>
      {savedVideos.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {savedVideos.map((v) => (
            <ProcedureCard
              key={v.id}
              video={v}
              extraViews={extraViews[v.id] || 0}
              completedCount={
                (completedStepsMap[v.id] || []).filter(Boolean).length
              }
              onOpen={onOpenVideo}
              onOpenInstructor={onOpenInstructorProfile}
            />
          ))}
        </div>
      ) : (
        <div className="bg-slate-950/30 border border-white/35 rounded-2xl p-6">
          <div className="font-extrabold text-white auth-text-legible">
            Nothing saved yet
          </div>
          <p className="text-sm font-semibold text-white/95 auth-text-legible mt-1">
            Tap Save on any procedure video to keep it here for quick revision.
          </p>
        </div>
      )}
    </div>
  );

  const renderPracticePopupToggle = () => (
    <label className="bg-white border border-slate-200 rounded-2xl p-4 flex items-start gap-3 cursor-pointer">
      <input
        type="checkbox"
        checked={shareEnabled}
        onChange={(e) => onToggleShare(e.target.checked)}
        className="mt-0.5 w-4 h-4 accent-teal-600 shrink-0"
      />
      <span className="text-xs text-slate-700 leading-snug">
        Show brief practice score pop-ups in Reels (on by default; turn off to
        keep scores private).
      </span>
    </label>
  );

  const renderFeedbackCentre = () => {
    if (!onSubmitFeedback) return null;
    return (
      <FeedbackCentreSection
        items={myFeedback}
        loading={myFeedbackLoading}
        error={myFeedbackError}
        onRetry={onRetryMyFeedback}
        onSubmit={onSubmitFeedback}
        highlightedFeedbackId={highlightedFeedbackId}
        onClearHighlight={onClearFeedbackHighlight}
      />
    );
  };

  const renderReportedPostsList = () => (
    <div className="space-y-3">
      {openReports.length > 0 ? (
        openReports.map((rep) => {
          const post = posts.find((p) => p.id === rep.postId);
          return (
            <div
              key={rep.id}
              className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-red-700 flex items-center gap-1.5">
                    <Flag className="w-3.5 h-3.5" />
                    <span>{rep.reason}</span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Reported by {rep.reportedBy} · {rep.reportedAt}
                  </div>
                </div>
              </div>

              {post ? (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <div className="text-xs font-semibold text-slate-900">
                    Post by {post.by} · {post.role}
                  </div>
                  <p className="text-sm text-slate-700 mt-1">
                    {post.caption ||
                      (post.kind === 'practice'
                        ? 'Practice milestone post'
                        : 'Media post')}
                  </p>
                </div>
              ) : (
                <div className="text-xs text-slate-500">
                  Original post was already removed.
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onModerateReport(rep.id, 'removed')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-semibold min-h-[38px] transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Take down post</span>
                </button>
                <button
                  type="button"
                  onClick={() => onModerateReport(rep.id, 'dismissed')}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold min-h-[38px] transition-colors"
                >
                  Dismiss report
                </button>
              </div>
            </div>
          );
        })
      ) : (
        <div className="bg-slate-950/30 border border-white/35 rounded-2xl p-5">
          <div className="font-extrabold text-sm text-white auth-text-legible">
            No open reported posts
          </div>
          <p className="text-xs font-semibold text-white/95 auth-text-legible mt-1">
            When users report a community Reel, it appears here for moderation.
          </p>
        </div>
      )}
    </div>
  );

  // 1. STANDARD MEMBER PROFILE — Name, Optional clinical title, Apply to teach, Saved videos, Sign out
  if (user.role === 'learner') {
    const savedTitle = user.clinicalTitle || '';
    const cleanedDraft = sanitizeClinicalTitle(titleDraft);
    const hasTitleChanges = cleanedDraft !== savedTitle;

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center gap-3.5">
            {renderEditableAvatar()}
            <div className="min-w-0 flex-1">
              <div className="font-display font-bold text-base text-slate-900 truncate">
                {user.name}
              </div>
              {savedTitle && (
                <div className="text-xs font-semibold text-teal-700 truncate mt-0.5">
                  {savedTitle}
                </div>
              )}
              <div className="text-xs text-slate-500 truncate">{user.email}</div>
              {renderAvatarActions()}
            </div>
          </div>

          {onUpdateClinicalTitle && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSaveClinicalTitle(titleDraft);
              }}
              className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
            >
              <div>
                <label
                  htmlFor="clinical-title-input"
                  className="font-display font-bold text-sm text-slate-900 block"
                >
                  Your clinical title (optional)
                </label>
                <p className="text-xs text-slate-600 leading-relaxed mt-1">
                  Pick a quick tag or type your own title to display on Reels
                  and Friends, or leave it blank to show your name only.
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {CLINICAL_TITLE_SUGGESTIONS.map((tag) => {
                  const isSelected =
                    cleanedDraft.toLowerCase() === tag.toLowerCase();
                  return (
                    <button
                      key={tag}
                      type="button"
                      disabled={titleSaving}
                      onClick={() => {
                        setTitleError('');
                        setTitleDraft(isSelected ? '' : tag);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                        isSelected
                          ? 'bg-teal-600 border-teal-600 text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-teal-400 hover:bg-teal-50/60'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1">
                <input
                  id="clinical-title-input"
                  type="text"
                  maxLength={MAX_CLINICAL_TITLE_LENGTH}
                  value={titleDraft}
                  onChange={(e) => {
                    setTitleError('');
                    setTitleDraft(e.target.value);
                  }}
                  placeholder="e.g. Student Nurse, Intern, RN"
                  className="w-full border border-slate-300 bg-white rounded-xl px-3.5 py-2.5 min-h-[42px] text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
                <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                  <span>Shown beside your name when set</span>
                  <span>
                    {titleDraft.length}/{MAX_CLINICAL_TITLE_LENGTH}
                  </span>
                </div>
              </div>

              {titleError && (
                <p className="text-xs font-medium text-red-600" role="alert">
                  {titleError}
                </p>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={titleSaving || !hasTitleChanges}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-xs font-semibold min-h-[40px] transition-colors"
                >
                  {titleSaving ? 'Saving…' : 'Save title'}
                </button>
                {(titleDraft || savedTitle) && (
                  <button
                    type="button"
                    disabled={titleSaving}
                    onClick={() => {
                      if (savedTitle) {
                        void handleSaveClinicalTitle('');
                      } else {
                        setTitleError('');
                        setTitleDraft('');
                      }
                    }}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold text-slate-700 min-h-[40px] transition-colors"
                  >
                    Clear
                  </button>
                )}
              </div>
            </form>
          )}

          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="font-display font-bold text-sm text-slate-900">
              Teach on Diadikasia
            </div>

            {myApplication?.status === 'pending' ? (
              <div className="space-y-2">
                <div className="text-xs font-bold text-amber-700">
                  Instructor application pending verification
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  An admin is reviewing your qualifications before enabling
                  video uploads on your profile.
                </p>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-700 space-y-1">
                  <div>
                    <span className="text-slate-500">Full name:</span>{' '}
                    {myApplication.fullName}
                  </div>
                  <div>
                    <span className="text-slate-500">Qualifications:</span>{' '}
                    {myApplication.qualifications}
                  </div>
                  {myApplication.youtubeHandle && (
                    <div>
                      <span className="text-slate-500">YouTube:</span>{' '}
                      {myApplication.youtubeHandle}
                    </div>
                  )}
                </div>
              </div>
            ) : myApplication?.status === 'declined' ? (
              <div className="space-y-2.5">
                <div className="text-xs font-bold text-red-700">
                  Application not approved
                </div>
                {myApplication.decisionNote && (
                  <p className="text-xs text-slate-600">
                    Admin note: {myApplication.decisionNote}
                  </p>
                )}
                <button
                  type="button"
                  onClick={onOpenApplyInstructor}
                  className="w-full py-2.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold min-h-[44px] transition-colors"
                >
                  Apply again
                </button>
              </div>
            ) : (
              <>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Want to contribute clinical procedure videos? Apply with your
                  full name, qualifications, and YouTube handle for admin
                  verification.
                </p>
                <button
                  type="button"
                  onClick={onOpenApplyInstructor}
                  className="w-full py-2.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold min-h-[44px] transition-colors"
                >
                  Apply as clinical instructor
                </button>
              </>
            )}
          </div>

          {renderFeedbackCentre()}

          <WebPushSettingsCard onToast={onToast} />

          {renderPracticePopupToggle()}

          <button
            type="button"
            onClick={onSignOut}
            className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-800 min-h-[44px] transition-colors"
          >
            <LogOut className="w-4 h-4 text-slate-500" />
            <span>Sign out</span>
          </button>
        </div>

        <div className="lg:col-span-7">{renderSavedVideosSection()}</div>
      </div>
    );
  }

  // 2. VERIFIED CLINICAL INSTRUCTOR PORTAL
  if (user.role === 'instructor') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-3.5">
              {renderEditableAvatar()}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-display font-bold text-base text-slate-900 truncate">
                    {user.name}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Verified Instructor
                  </span>
                </div>
                <div className="text-xs text-slate-500 truncate">
                  {user.email}
                </div>
                {renderAvatarActions()}
              </div>
            </div>

            {user.qualifications && (
              <div className="text-xs text-slate-700 pt-2 border-t border-slate-100">
                <span className="text-slate-500">Qualifications:</span>{' '}
                {user.qualifications}
              </div>
            )}
            {user.youtubeHandle && (
              <div className="text-xs text-slate-700">
                <span className="text-slate-500">YouTube:</span>{' '}
                <a
                  href={formatYoutubeHref(user.youtubeHandle)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-teal-600 hover:underline inline-flex items-center gap-1"
                >
                  {user.youtubeHandle}
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}
          </div>

          {/* Instructor Portal */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="font-display font-bold text-sm text-slate-900">
              Instructor portal
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Your instructor verification is active. Upload clinical procedure
              videos below; every submission is reviewed again before
              publishing.
            </p>
            <button
              type="button"
              onClick={onOpenContribute}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold min-h-[44px] transition-colors"
            >
              <Video className="w-4 h-4" />
              <span>Add a clinical video</span>
            </button>
          </div>

          <div>
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-white auth-text-legible mb-2">
              My video submissions ({mySubmissions.length})
            </h2>
            {mySubmissions.length > 0 ? (
              <div className="space-y-2.5">
                {mySubmissions.map((s) => (
                  <div
                    key={s.id}
                    className="bg-white border border-slate-200 rounded-2xl p-4"
                  >
                    <div className="font-semibold text-sm text-slate-900">
                      {s.title}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {s.discipline === 'nursing' ? 'Nursing' : 'Surgical'} ·{' '}
                      {s.category} · {s.region}
                    </div>
                    {s.credit?.ownerName && (
                      <div className="text-[11px] text-slate-500 mt-1 truncate">
                        Credit:{' '}
                        <span className="font-medium text-slate-700">
                          {s.credit.ownerName}
                        </span>
                      </div>
                    )}
                    <div className="mt-2.5 pt-2.5 border-t border-slate-100">
                      <span
                        className={`text-xs font-bold ${
                          s.status === 'ok'
                            ? 'text-emerald-700'
                            : s.status === 'rej'
                            ? 'text-red-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {STATUS_LABELS[s.status]}
                      </span>
                    </div>
                    {s.note && s.status !== 'pending' && (
                      <p className="text-xs text-slate-600 mt-2">
                        Reviewer note: {s.note}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-slate-950/30 border border-white/35 rounded-2xl p-4 text-xs font-semibold text-white/95 auth-text-legible">
                Videos you submit appear here with their clinical review status.
              </div>
            )}
          </div>

          {renderFeedbackCentre()}

          <WebPushSettingsCard onToast={onToast} />

          {renderPracticePopupToggle()}

          <button
            type="button"
            onClick={onSignOut}
            className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-800 min-h-[44px] transition-colors"
          >
            <LogOut className="w-4 h-4 text-slate-500" />
            <span>Sign out</span>
          </button>
        </div>

        <div className="lg:col-span-7">{renderSavedVideosSection()}</div>
      </div>
    );
  }

  // 3. SUB-ADMIN STAFF PORTAL
  if (user.role === 'sub_admin') {
    const perms = user.permissions || {
      canReviewVideos: false,
      canModeratePosts: false,
    };

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-3.5">
              {renderEditableAvatar('bg-slate-900 text-white')}
              <div className="min-w-0 flex-1">
                <div className="font-display font-bold text-base text-slate-900 truncate">
                  {user.name}
                </div>
                <div className="text-xs font-semibold text-teal-700">
                  Sub-Admin Staff
                </div>
                <div className="text-xs text-slate-500 truncate">
                  {user.email}
                </div>
                {renderAvatarActions()}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-1.5 text-xs">
              <div className="font-semibold text-slate-700">
                Assigned access controls
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Approve & review videos</span>
                <span
                  className={`font-semibold ${
                    perms.canReviewVideos ? 'text-emerald-700' : 'text-slate-400'
                  }`}
                >
                  {perms.canReviewVideos ? 'Permitted' : 'Not permitted'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Take down reported posts</span>
                <span
                  className={`font-semibold ${
                    perms.canModeratePosts ? 'text-emerald-700' : 'text-slate-400'
                  }`}
                >
                  {perms.canModeratePosts ? 'Permitted' : 'Not permitted'}
                </span>
              </div>
            </div>
          </div>

          {!perms.canReviewVideos && !perms.canModeratePosts && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 text-sm text-slate-600">
              No moderation permissions are currently assigned to your staff
              account. Ask the Supreme Admin to grant video review or post
              moderation access.
            </div>
          )}

          {perms.canReviewVideos && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <div className="font-display font-bold text-sm text-slate-900">
                Video review queue
              </div>
              <p className="text-xs text-slate-600">
                Approve, request changes, or reject clinical procedure videos
                submitted by verified instructors.
              </p>
              <button
                type="button"
                onClick={onOpenReviewQueue}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold min-h-[44px] transition-colors"
              >
                <ClipboardCheck className="w-4 h-4" />
                <span className="tabular-nums">
                  Open review queue ({pendingVideosCount} waiting)
                </span>
              </button>
            </div>
          )}

          {perms.canModeratePosts && (
            <div>
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-white auth-text-legible mb-2.5">
                Reported posts ({openReports.length} open)
              </h2>
              {renderReportedPostsList()}
            </div>
          )}

          {renderFeedbackCentre()}

          {renderPracticePopupToggle()}

          <button
            type="button"
            onClick={onSignOut}
            className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-800 min-h-[44px] transition-colors"
          >
            <LogOut className="w-4 h-4 text-slate-500" />
            <span>Sign out</span>
          </button>
        </div>

        <div className="lg:col-span-7">{renderSavedVideosSection()}</div>
      </div>
    );
  }

  // 4. SUPREME ADMIN SEPARATE PORTAL
  const handleAddStaffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (staffSaving) return;
    if (!staffName.trim() || !staffEmail.trim()) {
      setStaffErr('Enter full name and email.');
      return;
    }
    setStaffSaving(true);
    setStaffErr('');
    try {
      const err = await onAddSubAdmin({
        name: staffName.trim(),
        email: staffEmail.trim().toLowerCase(),
        permissions: {
          canReviewVideos: staffCanReview,
          canModeratePosts: staffCanModerate,
        },
      });
      if (err) {
        setStaffErr(err);
        return;
      }
      setStaffErr('');
      setStaffName('');
      setStaffEmail('');
      setShowAddStaff(false);
    } finally {
      setStaffSaving(false);
    }
  };

  const filteredUsers = accounts.filter((acc) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return `${acc.name} ${acc.email} ${acc.role}`.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-6">
      {/* Supreme Admin Header Card */}
      <div className="bg-slate-900 text-white rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          {renderEditableAvatar('bg-teal-500 text-white', 'w-14 h-14 text-lg', true)}
          <div>
            <div className="font-display font-bold text-lg">{user.name}</div>
            <div className="text-xs text-teal-300 font-semibold inline-flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 shrink-0" />
              <span>Supreme Admin Portal · Full platform control</span>
            </div>
            <div className="text-xs text-slate-400 mt-0.5 tabular-nums">
              {approvedInstructors.length} verified instructors ·{' '}
              {pendingApps.length} pending applications · {subAdmins.length}{' '}
              sub-admins
            </div>
            {renderAvatarActions(true)}
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenContribute}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold min-h-[42px] transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Add video</span>
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-200 text-xs font-semibold min-h-[42px] transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign out</span>
          </button>
        </div>
      </div>

      {/* Admin Section Navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar bg-white/85 backdrop-blur-md border border-white/60 shadow-xs p-1 rounded-xl w-full sm:w-fit">
        {(
          [
            ['applications', `Applications (${pendingApps.length})`],
            ['instructors', `Approved Instructors (${approvedInstructors.length})`],
            ['staff', `Sub-Admin Staff (${subAdmins.length})`],
            [
              'moderation',
              `Reviews & Reports (${pendingVideosCount + openReports.length})`,
            ],
            ['feedback', `Feedback (${adminFeedback.length})`],
            ['users', `Users (${accounts.length})`],
          ] as Array<[AdminSection, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setAdminTab(id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 min-h-[38px] transition-colors tabular-nums ${
              adminTab === id
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-700 hover:text-slate-950'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab 1: Instructor Applications */}
      {adminTab === 'applications' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-3">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-white auth-text-legible">
              Pending instructor applications ({pendingApps.length})
            </h2>

            {pendingApps.length > 0 ? (
              pendingApps.map((app) => (
                <div
                  key={app.id}
                  className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-display font-bold text-base text-slate-900">
                        {app.fullName}
                      </div>
                      <div className="text-xs text-slate-500">
                        {app.email} · Applied {app.submittedAt}
                      </div>
                    </div>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1.5 text-xs">
                    <div>
                      <span className="font-semibold text-slate-600">
                        Qualifications:
                      </span>{' '}
                      <span className="text-slate-900">
                        {app.qualifications}
                      </span>
                    </div>
                    <div>
                      <span className="font-semibold text-slate-600">
                        YouTube handle:
                      </span>{' '}
                      {app.youtubeHandle ? (
                        <a
                          href={formatYoutubeHref(app.youtubeHandle)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-teal-600 hover:underline inline-flex items-center gap-1 font-medium"
                        >
                          {app.youtubeHandle}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span className="text-slate-500">Not provided</span>
                      )}
                    </div>
                    {app.note && (
                      <div>
                        <span className="font-semibold text-slate-600">
                          Background:
                        </span>{' '}
                        <span className="text-slate-800">{app.note}</span>
                      </div>
                    )}
                  </div>

                  <div>
                    <input
                      type="text"
                      value={declineNotes[app.id] || ''}
                      onChange={(e) =>
                        setDeclineNotes((prev) => ({
                          ...prev,
                          [app.id]: e.target.value,
                        }))
                      }
                      placeholder="Optional note if declining (e.g. please link teaching video)"
                      className="w-full border border-slate-300 bg-white rounded-xl px-3.5 py-2 min-h-[40px] text-xs focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onApproveApplication(app.id)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold min-h-[40px] transition-colors"
                    >
                      <UserCheck className="w-4 h-4" />
                      <span>Approve & grant upload access</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onDeclineApplication(
                          app.id,
                          declineNotes[app.id]?.trim() || '',
                        )
                      }
                      className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold min-h-[40px] transition-colors"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <div className="bg-white border border-slate-200 rounded-2xl p-6">
                <div className="font-bold text-slate-900">
                  No pending applications
                </div>
                <p className="text-sm text-slate-600 mt-1">
                  New instructor verification requests appear here.
                </p>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 space-y-5">
            {renderPracticePopupToggle()}
            {renderSavedVideosSection()}
          </div>
        </div>
      )}

      {/* Tab 2: Directory of Approved Instructors */}
      {adminTab === 'instructors' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-white auth-text-legible">
              Verified clinical instructors allowed ({approvedInstructors.length})
            </h2>
          </div>

          {approvedInstructors.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {approvedInstructors.map((inst) => {
                const videoCount = videos.filter((v) =>
                  v.instructor
                    .toLowerCase()
                    .includes(inst.name.toLowerCase().split(',')[0]),
                ).length;

                return (
                  <div
                    key={inst.email}
                    className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <UserAvatar
                            name={inst.name}
                            userId={inst.id}
                            avatarUrl={inst.avatarUrl}
                            sizeClass="w-11 h-11 text-sm"
                          />
                          <div className="min-w-0">
                            <div className="font-display font-bold text-sm text-slate-900 truncate flex items-center gap-1.5">
                              <span>{inst.name}</span>
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            </div>
                            <div className="text-xs text-slate-500 truncate">
                              {inst.email}
                            </div>
                          </div>
                        </div>
                      </div>

                      {inst.qualifications && (
                        <div className="text-xs text-slate-700 pt-1">
                          {inst.qualifications}
                        </div>
                      )}

                      <div className="flex items-center flex-wrap gap-x-2 gap-y-1 text-xs text-slate-500">
                        <span className="tabular-nums">
                          {videoCount} published videos
                        </span>
                        {inst.approvedAt && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Allowed {inst.approvedAt}</span>
                          </>
                        )}
                        {inst.youtubeHandle && (
                          <>
                            <span aria-hidden="true">·</span>
                            <a
                              href={formatYoutubeHref(inst.youtubeHandle)}
                              target="_blank"
                              rel="noreferrer"
                              className="text-teal-600 hover:underline inline-flex items-center gap-1"
                            >
                              {inst.youtubeHandle}
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-emerald-700">
                        Upload portal active
                      </span>
                      <button
                        type="button"
                        onClick={() => onRevokeInstructor(inst)}
                        className="text-xs font-semibold text-red-700 hover:underline py-1"
                      >
                        Revoke permission
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-slate-950/30 border border-white/35 rounded-2xl p-6 text-sm font-semibold text-white/95 auth-text-legible">
              No instructors have been approved yet.
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Sub-Admin Staff & Granular Access Control */}
      {adminTab === 'staff' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-white auth-text-legible">
                Sub-admin staff access control ({subAdmins.length})
              </h2>
              <p className="text-xs font-semibold text-white/95 auth-text-legible mt-0.5">
                Delegate video review or reported post moderation to trusted
                staff without granting full admin control.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddStaff((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold min-h-[40px] transition-colors"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{showAddStaff ? 'Cancel' : 'Add sub-admin'}</span>
            </button>
          </div>

          {showAddStaff && (
            <form
              onSubmit={handleAddStaffSubmit}
              className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 max-w-xl"
            >
              <div className="font-display font-bold text-sm text-slate-900">
                Appoint sub-admin staff
              </div>
              {staffErr && (
                <p className="text-xs font-medium text-red-700" role="alert">
                  {staffErr}
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="staff-name"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Full name
                  </label>
                  <input
                    id="staff-name"
                    type="text"
                    value={staffName}
                    onChange={(e) => setStaffName(e.target.value)}
                    placeholder="e.g. Dr. Kenji Mori"
                    className="w-full border border-slate-300 bg-white rounded-xl px-3 py-2 min-h-[42px] text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="staff-email"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Email
                  </label>
                  <input
                    id="staff-email"
                    type="email"
                    value={staffEmail}
                    onChange={(e) => setStaffEmail(e.target.value)}
                    placeholder="staff@diadikasia.org"
                    className="w-full border border-slate-300 bg-white rounded-xl px-3 py-2 min-h-[42px] text-sm"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-4 pt-1">
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={staffCanReview}
                    onChange={(e) => setStaffCanReview(e.target.checked)}
                    className="w-4 h-4 accent-teal-600"
                  />
                  <span>Approve & review videos</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={staffCanModerate}
                    onChange={(e) => setStaffCanModerate(e.target.checked)}
                    className="w-4 h-4 accent-teal-600"
                  />
                  <span>Take down reported posts</span>
                </label>
              </div>
              <button
                type="submit"
                disabled={staffSaving}
                className="px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold min-h-[40px]"
              >
                {staffSaving ? 'Saving…' : 'Save sub-admin'}
              </button>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {subAdmins.map((staff) => {
              const perms = staff.permissions || {
                canReviewVideos: false,
                canModeratePosts: false,
              };
              return (
                <div
                  key={staff.email}
                  className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <UserAvatar
                        name={staff.name}
                        userId={staff.id}
                        avatarUrl={staff.avatarUrl}
                        sizeClass="w-11 h-11 text-sm"
                        bgClass="bg-slate-900 text-white"
                      />
                      <div className="min-w-0">
                        <div className="font-display font-bold text-sm text-slate-900 truncate">
                          {staff.name}
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          {staff.email}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveSubAdmin(staff)}
                      className="text-xs font-semibold text-red-700 hover:underline shrink-0"
                    >
                      Remove
                    </button>
                  </div>

                  <div className="space-y-2.5 pt-2 border-t border-slate-100">
                    <label className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={perms.canReviewVideos}
                        onChange={(e) =>
                          onUpdateSubAdminPermissions(staff, {
                            ...perms,
                            canReviewVideos: e.target.checked,
                          })
                        }
                        className="mt-0.5 w-4 h-4 accent-teal-600 shrink-0"
                      />
                      <div>
                        <div className="font-semibold text-xs text-slate-900">
                          Approve & review videos
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Allows approving, requesting changes, or rejecting
                          submitted procedure videos.
                        </div>
                      </div>
                    </label>

                    <label className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={perms.canModeratePosts}
                        onChange={(e) =>
                          onUpdateSubAdminPermissions(staff, {
                            ...perms,
                            canModeratePosts: e.target.checked,
                          })
                        }
                        className="mt-0.5 w-4 h-4 accent-teal-600 shrink-0"
                      />
                      <div>
                        <div className="font-semibold text-xs text-slate-900">
                          Take down reported posts
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Allows reviewing reported community Reels and removing
                          unsafe or inappropriate posts.
                        </div>
                      </div>
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab 4: Video Review Queue & Reported Posts Moderation */}
      {adminTab === 'moderation' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <div className="font-display font-bold text-base text-slate-900">
                Clinical video review queue
              </div>
              <p className="text-xs text-slate-600">
                Review procedure submissions from verified instructors before
                they publish to members.
              </p>
              <button
                type="button"
                onClick={onOpenReviewQueue}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold min-h-[44px] transition-colors"
              >
                <ClipboardCheck className="w-4 h-4" />
                <span className="tabular-nums">
                  Open review queue ({pendingVideosCount} waiting)
                </span>
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="font-display font-bold text-sm text-slate-900">
                  Published procedure library
                </div>
                <span className="text-xs font-semibold text-slate-500 tabular-nums">
                  {videos.length} live
                </span>
              </div>
              {videos.length > 0 ? (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
                  {videos.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => onOpenVideo(v.id)}
                      className="w-full flex items-center justify-between gap-3 p-2.5 rounded-xl border border-slate-200 hover:border-teal-400 hover:bg-teal-50/40 text-left transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {v.title}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {v.discipline === 'nursing' ? 'Nursing' : 'Surgical'} ·{' '}
                          {v.category} · {v.region}
                        </div>
                      </div>
                      <span className="text-[11px] font-semibold text-teal-600 shrink-0">
                        View
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  No published procedures loaded yet.
                </p>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 space-y-3">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-white auth-text-legible">
              Reported community posts ({openReports.length} open)
            </h2>
            {renderReportedPostsList()}
          </div>
        </div>
      )}

      {/* Tab 5: Feedback Management (Supreme Admin only) */}
      {adminTab === 'feedback' && onAdminUpdateFeedback && (
        <AdminFeedbackTab
          items={adminFeedback}
          loading={adminFeedbackLoading}
          error={adminFeedbackError}
          onRetry={onRetryAdminFeedback}
          onUpdateFeedback={onAdminUpdateFeedback}
          selectedFeedbackId={highlightedFeedbackId}
          onSelectFeedbackId={(id) => {
            if (id === null) onClearFeedbackHighlight?.();
          }}
        />
      )}

      {/* Tab 6: User Management & Platform Oversight */}
      {adminTab === 'users' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs font-semibold text-slate-500">Admins</div>
              <div className="font-display font-bold text-xl text-slate-900 mt-1 tabular-nums">
                {admins.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs font-semibold text-slate-500">
                Sub-Admins
              </div>
              <div className="font-display font-bold text-xl text-slate-900 mt-1 tabular-nums">
                {subAdmins.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs font-semibold text-slate-500">
                Instructors
              </div>
              <div className="font-display font-bold text-xl text-slate-900 mt-1 tabular-nums">
                {approvedInstructors.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs font-semibold text-slate-500">
                Members
              </div>
              <div className="font-display font-bold text-xl text-slate-900 mt-1 tabular-nums">
                {learners.length}
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-white auth-text-legible">
              Registered users ({filteredUsers.length})
            </h2>
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Search by name, email, or role"
              className="w-full sm:w-72 border border-slate-300 bg-white rounded-xl px-3.5 py-2 min-h-[40px] text-xs focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          {filteredUsers.length > 0 ? (
            <div className="space-y-2.5">
              {filteredUsers.map((acc) => {
                const roleDisplay =
                  acc.role === 'admin'
                    ? 'Supreme Admin'
                    : acc.role === 'sub_admin'
                    ? 'Sub-Admin Staff'
                    : acc.role === 'instructor'
                    ? 'Verified Instructor'
                    : acc.clinicalTitle || 'Member';

                return (
                  <div
                    key={acc.id || acc.email}
                    className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <UserAvatar
                        name={acc.name}
                        userId={acc.id}
                        avatarUrl={acc.avatarUrl}
                        sizeClass="w-10 h-10 text-xs"
                        bgClass="bg-slate-900 text-white"
                      />
                      <div className="min-w-0">
                        <div className="font-display font-bold text-sm text-slate-900 truncate">
                          {acc.name}
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          {acc.email} ·{' '}
                          <span className="font-semibold text-teal-700">
                            {roleDisplay}
                          </span>
                        </div>
                        {acc.qualifications && (
                          <div className="text-[11px] text-slate-600 truncate mt-0.5">
                            {acc.qualifications}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {acc.role === 'admin' && (
                        <span className="text-xs font-semibold text-slate-500">
                          Protected account
                        </span>
                      )}
                      {acc.role === 'learner' && (
                        <button
                          type="button"
                          onClick={() => {
                            setStaffName(acc.name);
                            setStaffEmail(acc.email);
                            setStaffErr('');
                            setShowAddStaff(true);
                            setAdminTab('staff');
                          }}
                          className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold min-h-[36px] transition-colors"
                        >
                          Appoint sub-admin
                        </button>
                      )}
                      {acc.role === 'instructor' && (
                        <button
                          type="button"
                          onClick={() => onRevokeInstructor(acc)}
                          className="px-3 py-1.5 rounded-xl border border-red-200 bg-white hover:bg-red-50 text-red-700 text-xs font-semibold min-h-[36px] transition-colors"
                        >
                          Revoke instructor
                        </button>
                      )}
                      {acc.role === 'sub_admin' && (
                        <>
                          <button
                            type="button"
                            onClick={() => setAdminTab('staff')}
                            className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold min-h-[36px] transition-colors"
                          >
                            Edit permissions
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveSubAdmin(acc)}
                            className="px-3 py-1.5 rounded-xl border border-red-200 bg-white hover:bg-red-50 text-red-700 text-xs font-semibold min-h-[36px] transition-colors"
                          >
                            Remove sub-admin
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 text-sm text-slate-600">
              No matching users found.
            </div>
          )}
        </div>
      )}
    </div>
  );
};
