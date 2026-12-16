import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Copyright,
  ExternalLink,
  EyeOff,
  Flag,
  Globe,
  LogOut,
  Moon,
  Plus,
  RotateCcw,
  Settings,
  Shield,
  Sun,
  Trash2,
  UserCheck,
  UserPlus,
  Video,
  X,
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
  SubmissionStatus,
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
import type { AppTheme } from '../utils/theme';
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
  takenDownVideos?: ProcedureVideo[];
  savedVideos: ProcedureVideo[];
  extraViews: Record<number, number>;
  completedStepsMap: Record<number, boolean[]>;
  shareEnabled: boolean;
  onToggleShare: (enabled: boolean) => void;
  theme?: AppTheme;
  onChangeTheme?: (theme: AppTheme) => void;
  onClearRejectedSubmission?: (submissionId: number) => void;
  onClearAllRejectedSubmissions?: (submissionIds: number[]) => void;
  busyProcedureId?: number | null;
  onTakeDownProcedure?: (
    procedureId: number,
    reason: string,
  ) => Promise<boolean> | boolean | void;
  onRestoreProcedure?: (
    procedureId: number,
  ) => Promise<boolean> | boolean | void;
  onDeleteProcedure?: (
    procedureId: number,
  ) => Promise<boolean> | boolean | void;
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
  onOpenContributeExternal?: () => void;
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

type ProfileSection = 'saved' | 'submissions' | 'settings' | 'admin' | 'moderation';
type SubmissionFilter = 'all' | SubmissionStatus;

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

function getDefaultSectionForRole(role: UserProfile['role']): ProfileSection {
  if (role === 'admin') return 'admin';
  if (role === 'sub_admin') return 'moderation';
  return 'saved';
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  accounts,
  applications,
  submissions,
  reports,
  posts,
  videos,
  takenDownVideos = [],
  savedVideos,
  extraViews,
  completedStepsMap,
  shareEnabled,
  onToggleShare,
  theme = 'light',
  onChangeTheme,
  onClearRejectedSubmission,
  onClearAllRejectedSubmissions,
  busyProcedureId = null,
  onTakeDownProcedure,
  onRestoreProcedure,
  onDeleteProcedure,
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
  onOpenContributeExternal,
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
  const [section, setSection] = useState<ProfileSection>(() =>
    getDefaultSectionForRole(user.role),
  );
  const [submissionFilter, setSubmissionFilter] =
    useState<SubmissionFilter>('all');
  const [adminTab, setAdminTab] = useState<AdminSection>('applications');
  const [libraryFilter, setLibraryFilter] = useState<'live' | 'taken_down'>(
    'live',
  );
  const [myLibraryFilter, setMyLibraryFilter] = useState<'live' | 'taken_down'>(
    'live',
  );
  const [confirmProcAction, setConfirmProcAction] = useState<{
    id: number;
    mode: 'takedown' | 'delete';
    scope: string;
  } | null>(null);
  const [procTakedownReason, setProcTakedownReason] = useState('');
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
  const lastRoleRef = useRef<UserProfile['role']>(user.role);

  useEffect(() => {
    return subscribeAvatarRegistry(() => {
      setAvatarRegistryTick((t) => t + 1);
    });
  }, []);

  useEffect(() => {
    setTitleDraft(user.clinicalTitle || '');
  }, [user.clinicalTitle]);

  useEffect(() => {
    if (lastRoleRef.current !== user.role) {
      lastRoleRef.current = user.role;
      setSection(getDefaultSectionForRole(user.role));
    }
  }, [user.role]);

  useEffect(() => {
    if (user.role !== 'admin') {
      if (adminTab !== 'applications') {
        setAdminTab('applications');
      }
      return;
    }
    if (requestedAdminTab) {
      setSection('admin');
      setAdminTab(requestedAdminTab);
      onClearRequestedAdminTab?.();
    }
  }, [requestedAdminTab, user.role, adminTab, onClearRequestedAdminTab]);

  useEffect(() => {
    if (highlightedFeedbackId && user.role !== 'admin') {
      setSection('settings');
    }
  }, [highlightedFeedbackId, user.role]);

  const hasCurrentAvatar = Boolean(
    resolveAvatarUrl({ userId: user.id, avatarUrl: user.avatarUrl }),
  );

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

  const mySubmissions = useMemo(
    () =>
      submissions.filter(
        (s) =>
          s.submittedByEmail?.toLowerCase() === user.email.toLowerCase() ||
          s.instructor.toLowerCase().includes(user.name.toLowerCase()),
      ),
    [submissions, user.email, user.name],
  );

  const rejectedSubmissionIds = useMemo(
    () => mySubmissions.filter((s) => s.status === 'rej').map((s) => s.id),
    [mySubmissions],
  );

  const filteredSubmissions = useMemo(() => {
    if (submissionFilter === 'all') return mySubmissions;
    return mySubmissions.filter((s) => s.status === submissionFilter);
  }, [mySubmissions, submissionFilter]);

  const canUploadVideos =
    user.role === 'instructor' || user.role === 'admin';
  const canEmbedExternal =
    user.role === 'admin' ||
    (user.role === 'sub_admin' && Boolean(user.permissions?.canReviewVideos));
  const showSubmissionsTab =
    canUploadVideos || canEmbedExternal || mySubmissions.length > 0;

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

  const avatarBgClass =
    user.role === 'admin'
      ? 'bg-teal-600 text-white'
      : user.role === 'sub_admin'
      ? 'bg-slate-800 text-white'
      : 'bg-teal-600 text-white';

  const sectionTabs = useMemo(() => {
    const tabs: Array<{
      id: ProfileSection;
      label: string;
      icon: React.ReactNode;
    }> = [
      {
        id: 'saved',
        label: `Saved videos (${savedVideos.length})`,
        icon: <Bookmark className="w-3.5 h-3.5 shrink-0" />,
      },
    ];

    if (showSubmissionsTab) {
      tabs.push({
        id: 'submissions',
        label: `Submissions (${mySubmissions.length})`,
        icon: <Video className="w-3.5 h-3.5 shrink-0" />,
      });
    }

    tabs.push({
      id: 'settings',
      label: 'Settings',
      icon: <Settings className="w-3.5 h-3.5 shrink-0" />,
    });

    if (user.role === 'admin') {
      tabs.unshift({
        id: 'admin',
        label: `Admin (${pendingApps.length + pendingVideosCount + openReports.length})`,
        icon: <Shield className="w-3.5 h-3.5 shrink-0" />,
      });
    } else if (user.role === 'sub_admin') {
      tabs.unshift({
        id: 'moderation',
        label: `Moderation (${pendingVideosCount + openReports.length})`,
        icon: <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />,
      });
    }

    return tabs;
  }, [
    savedVideos.length,
    showSubmissionsTab,
    mySubmissions.length,
    user.role,
    pendingApps.length,
    pendingVideosCount,
    openReports.length,
  ]);

  const renderReportedPostsList = () => (
    <div className="space-y-3">
      {openReports.length > 0 ? (
        openReports.map((rep) => {
          const post = posts.find((p) => p.id === rep.postId);
          return (
            <div
              key={rep.id}
              className="social-surface border rounded-2xl p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-red-700 dark:text-red-300 flex items-center gap-1.5">
                    <Flag className="w-3.5 h-3.5" />
                    <span>{rep.reason}</span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Reported by {rep.reportedBy} · {rep.reportedAt}
                  </div>
                </div>
              </div>

              {post ? (
                <div className="social-surface-subtle border rounded-xl p-3">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Post by {post.by} · {post.role}
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-200 mt-1">
                    {post.caption ||
                      (post.kind === 'practice'
                        ? 'Practice milestone post'
                        : 'Media post')}
                  </p>
                </div>
              ) : (
                <div className="text-xs text-slate-500 dark:text-slate-400">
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
                  className="px-3.5 py-2 rounded-xl border border-teal-900/15 dark:border-teal-300/20 bg-white/80 dark:bg-[#0e2433] hover:bg-white dark:hover:bg-[#143246] text-slate-800 dark:text-slate-200 text-xs font-semibold min-h-[38px] transition-colors"
                >
                  Dismiss report
                </button>
              </div>
            </div>
          );
        })
      ) : (
        <div className="social-surface border border-dashed rounded-2xl p-6">
          <div className="font-bold text-sm text-slate-900 dark:text-slate-100">
            No open reported posts
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
            When users report a community Reel, it appears here for moderation.
          </p>
        </div>
      )}
    </div>
  );

  const savedTitle = user.clinicalTitle || '';
  const cleanedDraft = sanitizeClinicalTitle(titleDraft);
  const hasTitleChanges = cleanedDraft !== savedTitle;

  const subAdminPerms = user.permissions || {
    canReviewVideos: false,
    canModeratePosts: false,
  };

  return (
    <div className="space-y-5">
      {/* Harmonized Unified Profile Header */}
      <section className="social-surface border rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-4 min-w-0">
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
                  hasCurrentAvatar
                    ? 'Change profile picture'
                    : 'Add profile picture'
                }
                title={
                  hasCurrentAvatar
                    ? 'Change profile picture'
                    : 'Add profile picture'
                }
                className="group relative block rounded-full focus:outline-none focus:ring-2 focus:ring-teal-500 focus:ring-offset-2 disabled:opacity-70"
              >
                <UserAvatar
                  name={user.name}
                  userId={user.id}
                  avatarUrl={user.avatarUrl}
                  sizeClass="w-16 h-16 text-lg"
                  bgClass={avatarBgClass}
                  className="transition-opacity group-hover:opacity-90"
                >
                  {onUploadAvatar && (
                    <span className="absolute -right-0.5 -bottom-0.5 w-6 h-6 rounded-full flex items-center justify-center shadow-xs border-2 bg-white dark:bg-[#0c202e] border-white dark:border-[#0c202e] text-teal-700 dark:text-teal-300 ring-1 ring-teal-900/15 dark:ring-teal-300/20">
                      <Camera className="w-3.5 h-3.5" />
                    </span>
                  )}
                </UserAvatar>
              </button>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center flex-wrap gap-x-2.5 gap-y-1">
                <h1 className="font-display font-bold text-lg text-slate-900 dark:text-slate-100 truncate">
                  {user.name}
                </h1>
                {user.role === 'instructor' && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Verified Instructor</span>
                  </span>
                )}
                {user.role === 'admin' && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-300">
                    <Shield className="w-3.5 h-3.5 shrink-0" />
                    <span>Supreme Admin</span>
                  </span>
                )}
                {user.role === 'sub_admin' && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-300">
                    <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Sub-Admin Staff</span>
                  </span>
                )}
                {user.role === 'learner' && savedTitle && (
                  <span className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                    {savedTitle}
                  </span>
                )}
              </div>

              <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {user.email}
              </div>

              {(onUploadAvatar || onRemoveAvatar) && (
                <div className="mt-1.5 space-y-1">
                  <div className="flex items-center flex-wrap gap-x-3 gap-y-1">
                    {onUploadAvatar && (
                      <button
                        type="button"
                        disabled={avatarBusy}
                        onClick={() => avatarInputRef.current?.click()}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-300 hover:text-teal-800 dark:hover:text-teal-200 transition-colors disabled:opacity-60"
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
                        className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-300 transition-colors disabled:opacity-60"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  {avatarError && (
                    <p
                      role="alert"
                      className="text-xs font-medium text-red-600 dark:text-red-300"
                    >
                      {avatarError}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canUploadVideos && (
              <button
                type="button"
                onClick={onOpenContribute}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold min-h-[42px] transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Add video</span>
              </button>
            )}
            {canEmbedExternal && onOpenContributeExternal && (
              <button
                type="button"
                onClick={onOpenContributeExternal}
                className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold min-h-[42px] transition-colors ${
                  canUploadVideos
                    ? 'border border-teal-600/35 dark:border-teal-300/30 bg-teal-50/85 dark:bg-teal-500/15 hover:bg-teal-100/80 dark:hover:bg-teal-500/25 text-teal-800 dark:text-teal-200'
                    : 'bg-teal-600 hover:bg-teal-700 text-white'
                }`}
              >
                <Globe className="w-4 h-4" />
                <span>Add external video</span>
              </button>
            )}
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-teal-900/15 dark:border-teal-300/20 bg-white/75 dark:bg-[#0d2433]/80 hover:bg-white dark:hover:bg-[#133245] text-slate-800 dark:text-slate-100 text-xs font-semibold min-h-[42px] transition-colors"
            >
              <LogOut className="w-4 h-4 text-slate-500 dark:text-slate-300" />
              <span>Sign out</span>
            </button>
          </div>
        </div>

        {(user.qualifications || user.youtubeHandle) && (
          <div className="mt-4 pt-3.5 border-t border-teal-900/10 dark:border-teal-300/15 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-700 dark:text-slate-200">
            {user.qualifications && (
              <div>
                <span className="text-slate-500 dark:text-slate-400">
                  Qualifications:
                </span>{' '}
                {user.qualifications}
              </div>
            )}
            {user.youtubeHandle && (
              <div>
                <span className="text-slate-500 dark:text-slate-400">
                  YouTube:
                </span>{' '}
                <a
                  href={formatYoutubeHref(user.youtubeHandle)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-teal-700 dark:text-teal-300 hover:underline inline-flex items-center gap-1 font-medium"
                >
                  {user.youtubeHandle}
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Organized Profile Section Tabs */}
      <nav
        aria-label="Profile sections"
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar social-surface border p-1.5 rounded-xl w-full sm:w-fit"
      >
        {sectionTabs.map((tab) => {
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 min-h-[38px] transition-colors tabular-nums ${
                active
                  ? 'bg-teal-700 dark:bg-teal-500 text-white dark:text-slate-950 shadow-xs'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-teal-900/5 dark:hover:bg-teal-300/10'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* SECTION 1: SAVED VIDEOS (All in one place) */}
      {section === 'saved' && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-teal-900/80 dark:text-teal-200/85">
              Saved videos ({savedVideos.length})
            </h2>
          </div>

          {savedVideos.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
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
            <div className="social-surface border border-dashed rounded-2xl p-8 text-center">
              <div className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                No saved videos yet
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 max-w-md mx-auto">
                Tap Save on any procedure video to keep it organized here for
                quick revision.
              </p>
            </div>
          )}
        </section>
      )}

      {/* SECTION 2: SUBMITTED VIDEOS (All in one place + clear rejected history) */}
      {section === 'submissions' && (
        <section className="space-y-4">
          {(canUploadVideos || canEmbedExternal) && (
            <div className="social-surface border rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                  Submit a clinical procedure video
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  {canUploadVideos && canEmbedExternal
                    ? 'Upload a clinical procedure video or embed an approved external link (YouTube, Vimeo, and more) for review.'
                    : canEmbedExternal
                    ? 'Add an embeddable external video link (YouTube, Vimeo, and more) to the clinical review workflow.'
                    : 'Upload a clinical procedure for review. You can also credit the original owner when sharing pilot videos.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {canUploadVideos && (
                  <button
                    type="button"
                    onClick={onOpenContribute}
                    className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold min-h-[42px] shrink-0 transition-colors"
                  >
                    <Video className="w-4 h-4" />
                    <span>Add a clinical video</span>
                  </button>
                )}
                {canEmbedExternal && onOpenContributeExternal && (
                  <button
                    type="button"
                    onClick={onOpenContributeExternal}
                    className={`inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-semibold min-h-[42px] shrink-0 transition-colors ${
                      canUploadVideos
                        ? 'border border-teal-600/35 dark:border-teal-300/30 bg-teal-50/85 dark:bg-teal-500/15 hover:bg-teal-100/80 dark:hover:bg-teal-500/25 text-teal-800 dark:text-teal-200'
                        : 'bg-teal-600 hover:bg-teal-700 text-white'
                    }`}
                  >
                    <Globe className="w-4 h-4" />
                    <span>Add external video</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {(() => {
            const isOwnVideo = (v: ProcedureVideo) =>
              user.id
                ? v.authorId === user.id
                : v.instructor.toLowerCase().includes(user.name.toLowerCase());
            const myLive = videos.filter(isOwnVideo);
            const myTakenDown = takenDownVideos.filter(isOwnVideo);
            if (myLive.length === 0 && myTakenDown.length === 0) return null;
            const showingTakenDown = myLibraryFilter === 'taken_down';
            const displayed = showingTakenDown ? myTakenDown : myLive;
            const isStaffReviewer =
              user.role === 'admin' ||
              (user.role === 'sub_admin' &&
                Boolean(user.permissions?.canReviewVideos));

            return (
              <div className="social-surface border rounded-2xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                      Your published procedures
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      Take down to hide temporarily without losing learner
                      progress, or delete permanently.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setMyLibraryFilter('live')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors tabular-nums ${
                        myLibraryFilter === 'live'
                          ? 'bg-teal-700 dark:bg-teal-500 border-teal-700 dark:border-teal-500 text-white dark:text-slate-950'
                          : 'social-surface-subtle text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      Live ({myLive.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setMyLibraryFilter('taken_down')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors tabular-nums ${
                        myLibraryFilter === 'taken_down'
                          ? 'bg-amber-600 border-amber-600 text-white'
                          : 'social-surface-subtle text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      Taken down ({myTakenDown.length})
                    </button>
                  </div>
                </div>

                {displayed.length > 0 ? (
                  <div className="space-y-2.5">
                    {displayed.map((v) => {
                      const isBusy = busyProcedureId === v.id;
                      const canRestoreSelf =
                        isStaffReviewer ||
                        !v.takenDownBy ||
                        v.takenDownBy === user.id;
                      const isConfirmingHere =
                        confirmProcAction?.id === v.id &&
                        confirmProcAction.scope === 'mine';

                      return (
                        <div
                          key={v.id}
                          className="p-3 rounded-xl social-surface-subtle border space-y-2.5"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {v.title}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                {v.discipline === 'nursing'
                                  ? 'Nursing'
                                  : 'Surgical'}{' '}
                                · {v.category} · {v.region}
                              </div>
                              {showingTakenDown && v.takedownReason && (
                                <div className="text-[11px] text-amber-800 dark:text-amber-300 mt-1">
                                  Reason: {v.takedownReason}
                                </div>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => onOpenVideo(v.id)}
                                className="px-2.5 py-1.5 rounded-lg border border-teal-900/15 dark:border-teal-300/20 bg-white/80 dark:bg-[#0e2433] hover:bg-white dark:hover:bg-[#143246] text-xs font-semibold text-teal-700 dark:text-teal-300 min-h-[34px]"
                              >
                                View
                              </button>
                              {showingTakenDown ? (
                                canRestoreSelf && onRestoreProcedure ? (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void onRestoreProcedure(v.id)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold min-h-[34px]"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>{isBusy ? 'Restoring…' : 'Restore'}</span>
                                  </button>
                                ) : (
                                  <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300 px-1.5">
                                    Admin taken down
                                  </span>
                                )
                              ) : (
                                onTakeDownProcedure && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => {
                                      setProcTakedownReason('');
                                      setConfirmProcAction(
                                        isConfirmingHere &&
                                          confirmProcAction.mode === 'takedown'
                                          ? null
                                          : {
                                              id: v.id,
                                              mode: 'takedown',
                                              scope: 'mine',
                                            },
                                      );
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300/80 dark:border-amber-400/35 bg-amber-50/80 dark:bg-amber-950/40 hover:bg-amber-100/80 text-amber-900 dark:text-amber-200 text-xs font-semibold min-h-[34px]"
                                  >
                                    <EyeOff className="w-3 h-3" />
                                    <span>Take down</span>
                                  </button>
                                )
                              )}
                              {onDeleteProcedure && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    setConfirmProcAction(
                                      isConfirmingHere &&
                                        confirmProcAction.mode === 'delete'
                                        ? null
                                        : {
                                            id: v.id,
                                            mode: 'delete',
                                            scope: 'mine',
                                          },
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-300/70 dark:border-red-400/35 bg-red-50/80 dark:bg-red-950/40 hover:bg-red-100/80 text-red-700 dark:text-red-300 text-xs font-semibold min-h-[34px]"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Delete</span>
                                </button>
                              )}
                            </div>
                          </div>

                          {isConfirmingHere &&
                            confirmProcAction.mode === 'takedown' &&
                            onTakeDownProcedure && (
                              <div className="rounded-xl border border-amber-300/70 dark:border-amber-400/30 bg-amber-50/80 dark:bg-amber-950/40 p-3 space-y-2">
                                <div className="text-xs font-semibold text-amber-950 dark:text-amber-200">
                                  Hide “{v.title}” from the Procedures library?
                                </div>
                                <input
                                  type="text"
                                  value={procTakedownReason}
                                  onChange={(e) =>
                                    setProcTakedownReason(e.target.value)
                                  }
                                  maxLength={500}
                                  placeholder="Optional reason (e.g., updating steps)"
                                  className="w-full border border-amber-300 dark:border-amber-400/35 bg-white dark:bg-[#091924] text-slate-900 dark:text-slate-100 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                                />
                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setConfirmProcAction(null)}
                                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={async () => {
                                      const ok = await onTakeDownProcedure(
                                        v.id,
                                        procTakedownReason,
                                      );
                                      if (ok !== false) {
                                        setConfirmProcAction(null);
                                        setProcTakedownReason('');
                                      }
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs font-semibold"
                                  >
                                    {isBusy
                                      ? 'Taking down…'
                                      : 'Confirm take down'}
                                  </button>
                                </div>
                              </div>
                            )}

                          {isConfirmingHere &&
                            confirmProcAction.mode === 'delete' &&
                            onDeleteProcedure && (
                              <div className="rounded-xl border border-red-300/70 dark:border-red-400/30 bg-red-50/80 dark:bg-red-950/40 p-3 space-y-2">
                                <div className="text-xs font-semibold text-red-900 dark:text-red-200">
                                  Permanently delete “{v.title}”? This removes
                                  the video, comments, and uploaded files and
                                  cannot be undone.
                                </div>
                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setConfirmProcAction(null)}
                                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={async () => {
                                      const ok = await onDeleteProcedure(v.id);
                                      if (ok !== false) {
                                        setConfirmProcAction(null);
                                      }
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold"
                                  >
                                    {isBusy
                                      ? 'Deleting…'
                                      : 'Delete permanently'}
                                  </button>
                                </div>
                              </div>
                            )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {showingTakenDown
                      ? 'You have no taken-down procedure videos.'
                      : 'You have no live published procedures right now.'}
                  </p>
                )}
              </div>
            );
          })()}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {(
                [
                  ['all', `All (${mySubmissions.length})`],
                  [
                    'pending',
                    `Pending (${mySubmissions.filter((s) => s.status === 'pending').length})`,
                  ],
                  [
                    'ok',
                    `Published (${mySubmissions.filter((s) => s.status === 'ok').length})`,
                  ],
                  [
                    'chg',
                    `Changes (${mySubmissions.filter((s) => s.status === 'chg').length})`,
                  ],
                  [
                    'rej',
                    `Rejected (${rejectedSubmissionIds.length})`,
                  ],
                ] as Array<[SubmissionFilter, string]>
              ).map(([filterId, label]) => (
                <button
                  key={filterId}
                  type="button"
                  onClick={() => setSubmissionFilter(filterId)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors tabular-nums ${
                    submissionFilter === filterId
                      ? 'bg-teal-700 dark:bg-teal-500 border-teal-700 dark:border-teal-500 text-white dark:text-slate-950'
                      : 'social-surface text-slate-700 dark:text-slate-200 hover:border-teal-600/40'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {rejectedSubmissionIds.length > 0 &&
              onClearAllRejectedSubmissions && (
                <button
                  type="button"
                  onClick={() =>
                    onClearAllRejectedSubmissions(rejectedSubmissionIds)
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-300/70 dark:border-red-400/35 bg-red-50/80 dark:bg-red-950/40 hover:bg-red-100/80 dark:hover:bg-red-950/70 text-red-700 dark:text-red-300 text-xs font-semibold transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    Clear rejected ({rejectedSubmissionIds.length})
                  </span>
                </button>
              )}
          </div>

          {filteredSubmissions.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredSubmissions.map((s) => (
                <div
                  key={s.id}
                  className="social-surface border rounded-2xl p-4 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-semibold text-sm text-slate-900 dark:text-slate-100 min-w-0">
                        {s.title}
                      </div>
                      {s.status === 'rej' && onClearRejectedSubmission && (
                        <button
                          type="button"
                          onClick={() => onClearRejectedSubmission(s.id)}
                          title="Clear rejected submission from history"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 shrink-0 transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Clear</span>
                        </button>
                      )}
                    </div>

                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {s.discipline === 'nursing' ? 'Nursing' : 'Surgical'} ·{' '}
                      {s.category} · {s.region}
                    </div>

                    {s.credit?.ownerName && (
                      <div className="mt-1.5 flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        <Copyright className="w-3 h-3 text-teal-600 dark:text-teal-300 shrink-0" />
                        <span className="truncate">
                          Credit:{' '}
                          <span className="font-medium text-slate-700 dark:text-slate-200">
                            {s.credit.ownerName}
                          </span>
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="pt-2.5 border-t border-teal-900/10 dark:border-teal-300/15 space-y-1.5">
                    {(() => {
                      const matchedTakenDown =
                        s.status === 'ok'
                          ? takenDownVideos.find((v) => v.submissionId === s.id)
                          : undefined;
                      if (matchedTakenDown) {
                        return (
                          <span className="text-xs font-bold text-amber-700 dark:text-amber-300">
                            Taken down
                          </span>
                        );
                      }
                      return (
                        <span
                          className={`text-xs font-bold ${
                            s.status === 'ok'
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : s.status === 'rej'
                              ? 'text-red-700 dark:text-red-300'
                              : 'text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {STATUS_LABELS[s.status]}
                        </span>
                      );
                    })()}
                    {s.note && s.status !== 'pending' && (
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Reviewer note: {s.note}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="social-surface border border-dashed rounded-2xl p-8 text-center">
              <div className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                {submissionFilter === 'all'
                  ? 'No submitted videos yet'
                  : 'No submissions match this status'}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                {submissionFilter === 'all'
                  ? 'Videos you submit appear here with their clinical review status.'
                  : 'Switch filters above to view your other submissions.'}
              </p>
            </div>
          )}
        </section>
      )}

      {/* SECTION 3: SETTINGS (Appearance, Identity, Notifications, Teaching, Feedback) */}
      {section === 'settings' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-6 space-y-5">
            {/* Appearance: Light / Dark mode */}
            {onChangeTheme && (
              <div className="social-surface border rounded-2xl p-5 space-y-3">
                <div>
                  <h2 className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                    Appearance
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    Switch between the clinical daylight theme and dark mode for
                    low-light study.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => onChangeTheme('light')}
                    aria-pressed={theme === 'light'}
                    className={`flex items-center gap-2.5 p-3 rounded-xl border text-left transition-all min-h-[52px] ${
                      theme === 'light'
                        ? 'bg-teal-600/12 border-teal-600 text-teal-900 dark:text-teal-100 ring-1 ring-teal-600/30'
                        : 'social-surface-subtle text-slate-700 dark:text-slate-300 hover:border-teal-600/40'
                    }`}
                  >
                    <span
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        theme === 'light'
                          ? 'bg-teal-600 text-white'
                          : 'bg-white/80 dark:bg-[#0c202e] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Sun className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold">Light mode</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Clinical daylight
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onChangeTheme('dark')}
                    aria-pressed={theme === 'dark'}
                    className={`flex items-center gap-2.5 p-3 rounded-xl border text-left transition-all min-h-[52px] ${
                      theme === 'dark'
                        ? 'bg-teal-400/15 border-teal-400 text-teal-100 ring-1 ring-teal-400/30'
                        : 'social-surface-subtle text-slate-700 dark:text-slate-300 hover:border-teal-600/40'
                    }`}
                  >
                    <span
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        theme === 'dark'
                          ? 'bg-teal-400 text-slate-950'
                          : 'bg-slate-800 text-teal-200'
                      }`}
                    >
                      <Moon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold">Dark mode</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Low-light study
                      </div>
                    </div>
                  </button>
                </div>
              </div>
            )}

            {/* Learner Clinical Title */}
            {user.role === 'learner' && onUpdateClinicalTitle && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSaveClinicalTitle(titleDraft);
                }}
                className="social-surface border rounded-2xl p-5 space-y-3"
              >
                <div>
                  <label
                    htmlFor="clinical-title-input"
                    className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 block"
                  >
                    Clinical title (optional)
                  </label>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mt-1">
                    Pick a quick tag or type your own title to display on Reels
                    and Friends, or leave blank to show your name only.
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
                            : 'social-surface-subtle text-slate-700 dark:text-slate-200 hover:border-teal-500'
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
                    className="w-full border border-teal-900/15 dark:border-teal-300/20 bg-white/90 dark:bg-[#091924] rounded-xl px-3.5 py-2.5 min-h-[42px] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>Shown beside your name when set</span>
                    <span>
                      {titleDraft.length}/{MAX_CLINICAL_TITLE_LENGTH}
                    </span>
                  </div>
                </div>

                {titleError && (
                  <p
                    className="text-xs font-medium text-red-600 dark:text-red-300"
                    role="alert"
                  >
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
                      className="px-4 py-2.5 rounded-xl border border-teal-900/15 dark:border-teal-300/20 bg-white/80 dark:bg-[#0e2433] hover:bg-white dark:hover:bg-[#143246] disabled:opacity-50 text-xs font-semibold text-slate-700 dark:text-slate-200 min-h-[40px] transition-colors"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </form>
            )}

            {/* Learner Instructor Application */}
            {user.role === 'learner' && (
              <div className="social-surface border rounded-2xl p-5 space-y-3">
                <div className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                  Teach on Diadikasia
                </div>

                {myApplication?.status === 'pending' ? (
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-amber-700 dark:text-amber-300">
                      Instructor application pending verification
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      An admin is reviewing your qualifications before enabling
                      video uploads on your profile.
                    </p>
                    <div className="social-surface-subtle border rounded-xl p-3 text-xs text-slate-700 dark:text-slate-200 space-y-1">
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">
                          Full name:
                        </span>{' '}
                        {myApplication.fullName}
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">
                          Qualifications:
                        </span>{' '}
                        {myApplication.qualifications}
                      </div>
                      {myApplication.youtubeHandle && (
                        <div>
                          <span className="text-slate-500 dark:text-slate-400">
                            YouTube:
                          </span>{' '}
                          {myApplication.youtubeHandle}
                        </div>
                      )}
                    </div>
                  </div>
                ) : myApplication?.status === 'declined' ? (
                  <div className="space-y-2.5">
                    <div className="text-xs font-bold text-red-700 dark:text-red-300">
                      Application not approved
                    </div>
                    {myApplication.decisionNote && (
                      <p className="text-xs text-slate-600 dark:text-slate-300">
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
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Want to contribute clinical procedure videos? Apply with
                      your full name, qualifications, and YouTube handle for
                      admin verification.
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
            )}

            {/* Practice Preferences */}
            <div className="social-surface border rounded-2xl p-5 space-y-3">
              <div className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                Study & Reels preferences
              </div>
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={shareEnabled}
                  onChange={(e) => onToggleShare(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-teal-600 shrink-0"
                />
                <span className="text-xs text-slate-700 dark:text-slate-200 leading-snug">
                  Show brief practice score pop-ups in Reels (on by default;
                  turn off to keep scores private).
                </span>
              </label>
            </div>

            {/* Push Notifications */}
            <WebPushSettingsCard onToast={onToast} />
          </div>

          <div className="lg:col-span-6 space-y-5">
            {onSubmitFeedback && (
              <FeedbackCentreSection
                items={myFeedback}
                loading={myFeedbackLoading}
                error={myFeedbackError}
                onRetry={onRetryMyFeedback}
                onSubmit={onSubmitFeedback}
                highlightedFeedbackId={highlightedFeedbackId}
                onClearHighlight={onClearFeedbackHighlight}
              />
            )}
          </div>
        </section>
      )}

      {/* SECTION 4: SUB-ADMIN MODERATION WORKSPACE */}
      {section === 'moderation' && user.role === 'sub_admin' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 space-y-4">
            <div className="social-surface border rounded-2xl p-5 space-y-2.5 text-xs">
              <div className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                Assigned access controls
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-300">
                  Approve & review videos
                </span>
                <span
                  className={`font-semibold ${
                    subAdminPerms.canReviewVideos
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-slate-400'
                  }`}
                >
                  {subAdminPerms.canReviewVideos ? 'Permitted' : 'Not permitted'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-300">
                  Take down reported posts
                </span>
                <span
                  className={`font-semibold ${
                    subAdminPerms.canModeratePosts
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-slate-400'
                  }`}
                >
                  {subAdminPerms.canModeratePosts
                    ? 'Permitted'
                    : 'Not permitted'}
                </span>
              </div>
            </div>

            {!subAdminPerms.canReviewVideos &&
              !subAdminPerms.canModeratePosts && (
                <div className="social-surface border rounded-2xl p-5 text-sm text-slate-600 dark:text-slate-300">
                  No moderation permissions are currently assigned to your staff
                  account. Ask the Supreme Admin to grant video review or post
                  moderation access.
                </div>
              )}

            {subAdminPerms.canReviewVideos && (
              <div className="social-surface border rounded-2xl p-5 space-y-3">
                <div className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                  Video review queue
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Approve, request changes, or reject clinical procedure videos
                  submitted by verified instructors.
                </p>
                <div className="space-y-2">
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
                  {canEmbedExternal && onOpenContributeExternal && (
                    <button
                      type="button"
                      onClick={onOpenContributeExternal}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-teal-600/35 dark:border-teal-300/30 bg-teal-50/85 dark:bg-teal-500/15 hover:bg-teal-100/80 dark:hover:bg-teal-500/25 text-teal-800 dark:text-teal-200 text-xs font-semibold min-h-[42px] transition-colors"
                    >
                      <Globe className="w-4 h-4" />
                      <span>Add external video</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {subAdminPerms.canReviewVideos && (
              <div className="social-surface border rounded-2xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                    Procedure library
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setLibraryFilter('live')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors tabular-nums ${
                        libraryFilter === 'live'
                          ? 'bg-teal-700 dark:bg-teal-500 border-teal-700 dark:border-teal-500 text-white dark:text-slate-950'
                          : 'social-surface-subtle text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      Live ({videos.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setLibraryFilter('taken_down')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors tabular-nums ${
                        libraryFilter === 'taken_down'
                          ? 'bg-amber-600 border-amber-600 text-white'
                          : 'social-surface-subtle text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      Taken down ({takenDownVideos.length})
                    </button>
                  </div>
                </div>
                {(() => {
                  const list =
                    libraryFilter === 'taken_down' ? takenDownVideos : videos;
                  if (list.length === 0) {
                    return (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {libraryFilter === 'taken_down'
                          ? 'No taken-down procedures.'
                          : 'No published procedures loaded yet.'}
                      </p>
                    );
                  }
                  return (
                    <div className="space-y-2 max-h-80 overflow-y-auto pr-0.5">
                      {list.map((v) => {
                        const isBusy = busyProcedureId === v.id;
                        const isConfirmingHere =
                          confirmProcAction?.id === v.id &&
                          confirmProcAction.scope === 'subadmin';
                        return (
                          <div
                            key={v.id}
                            className="p-2.5 rounded-xl social-surface-subtle border space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {v.title}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                  {v.discipline === 'nursing'
                                    ? 'Nursing'
                                    : 'Surgical'}{' '}
                                  · {v.category} · {v.region}
                                </div>
                                {libraryFilter === 'taken_down' &&
                                  v.takedownReason && (
                                    <div className="text-[11px] text-amber-800 dark:text-amber-300 mt-0.5">
                                      Reason: {v.takedownReason}
                                    </div>
                                  )}
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onOpenVideo(v.id)}
                                className="px-2.5 py-1 rounded-lg border border-teal-900/15 dark:border-teal-300/20 bg-white/80 dark:bg-[#0e2433] text-[11px] font-semibold text-teal-700 dark:text-teal-300"
                              >
                                View
                              </button>
                              {libraryFilter === 'taken_down' ? (
                                onRestoreProcedure && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void onRestoreProcedure(v.id)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-[11px] font-semibold"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>
                                      {isBusy ? 'Restoring…' : 'Restore'}
                                    </span>
                                  </button>
                                )
                              ) : (
                                onTakeDownProcedure && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => {
                                      setProcTakedownReason('');
                                      setConfirmProcAction(
                                        isConfirmingHere &&
                                          confirmProcAction.mode === 'takedown'
                                          ? null
                                          : {
                                              id: v.id,
                                              mode: 'takedown',
                                              scope: 'subadmin',
                                            },
                                      );
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-300/80 dark:border-amber-400/35 bg-amber-50/80 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 text-[11px] font-semibold"
                                  >
                                    <EyeOff className="w-3 h-3" />
                                    <span>Take down</span>
                                  </button>
                                )
                              )}
                              {onDeleteProcedure && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    setConfirmProcAction(
                                      isConfirmingHere &&
                                        confirmProcAction.mode === 'delete'
                                        ? null
                                        : {
                                            id: v.id,
                                            mode: 'delete',
                                            scope: 'subadmin',
                                          },
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-300/70 dark:border-red-400/35 bg-red-50/80 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-[11px] font-semibold"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Delete</span>
                                </button>
                              )}
                            </div>

                            {isConfirmingHere &&
                              confirmProcAction.mode === 'takedown' &&
                              onTakeDownProcedure && (
                                <div className="rounded-lg border border-amber-300/70 dark:border-amber-400/30 bg-amber-50/80 dark:bg-amber-950/40 p-2.5 space-y-2">
                                  <input
                                    type="text"
                                    value={procTakedownReason}
                                    onChange={(e) =>
                                      setProcTakedownReason(e.target.value)
                                    }
                                    maxLength={500}
                                    placeholder="Optional takedown reason"
                                    className="w-full border border-amber-300 dark:border-amber-400/35 bg-white dark:bg-[#091924] text-slate-900 dark:text-slate-100 rounded-lg px-2.5 py-1.5 text-xs"
                                  />
                                  <div className="flex justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setConfirmProcAction(null)}
                                      className="px-2 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={async () => {
                                        const ok = await onTakeDownProcedure(
                                          v.id,
                                          procTakedownReason,
                                        );
                                        if (ok !== false) {
                                          setConfirmProcAction(null);
                                          setProcTakedownReason('');
                                        }
                                      }}
                                      className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold"
                                    >
                                      {isBusy ? 'Working…' : 'Confirm'}
                                    </button>
                                  </div>
                                </div>
                              )}

                            {isConfirmingHere &&
                              confirmProcAction.mode === 'delete' &&
                              onDeleteProcedure && (
                                <div className="rounded-lg border border-red-300/70 dark:border-red-400/30 bg-red-50/80 dark:bg-red-950/40 p-2.5 space-y-2">
                                  <div className="text-[11px] font-semibold text-red-900 dark:text-red-200">
                                    Delete permanently? This cannot be undone.
                                  </div>
                                  <div className="flex justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setConfirmProcAction(null)}
                                      className="px-2 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={async () => {
                                        const ok = await onDeleteProcedure(v.id);
                                        if (ok !== false) {
                                          setConfirmProcAction(null);
                                        }
                                      }}
                                      className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold"
                                    >
                                      {isBusy ? 'Deleting…' : 'Delete'}
                                    </button>
                                  </div>
                                </div>
                              )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 space-y-3">
            {subAdminPerms.canModeratePosts && (
              <>
                <h2 className="text-xs font-bold uppercase tracking-wider text-teal-900/80 dark:text-teal-200/85 px-0.5">
                  Reported posts ({openReports.length} open)
                </h2>
                {renderReportedPostsList()}
              </>
            )}
          </div>
        </section>
      )}

      {/* SECTION 5: SUPREME ADMIN WORKSPACE */}
      {section === 'admin' && user.role === 'admin' && (
        <section className="space-y-5">
          {/* Admin Sub-Navigation */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar social-surface border p-1 rounded-xl w-full sm:w-fit">
            {(
              [
                ['applications', `Applications (${pendingApps.length})`],
                [
                  'instructors',
                  `Instructors (${approvedInstructors.length})`,
                ],
                ['staff', `Sub-Admins (${subAdmins.length})`],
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
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 min-h-[36px] transition-colors tabular-nums ${
                  adminTab === id
                    ? 'bg-slate-900 dark:bg-teal-500 text-white dark:text-slate-950 shadow-xs'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-teal-900/5 dark:hover:bg-teal-300/10'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Admin Tab 1: Instructor Applications */}
          {adminTab === 'applications' && (
            <div className="space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-teal-900/80 dark:text-teal-200/85 px-0.5">
                Pending instructor applications ({pendingApps.length})
              </h2>

              {pendingApps.length > 0 ? (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {pendingApps.map((app) => (
                    <div
                      key={app.id}
                      className="social-surface border rounded-2xl p-5 space-y-3"
                    >
                      <div>
                        <div className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                          {app.fullName}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {app.email} · Applied {app.submittedAt}
                        </div>
                      </div>

                      <div className="social-surface-subtle border rounded-xl p-3.5 space-y-1.5 text-xs">
                        <div>
                          <span className="font-semibold text-slate-600 dark:text-slate-400">
                            Qualifications:
                          </span>{' '}
                          <span className="text-slate-900 dark:text-slate-100">
                            {app.qualifications}
                          </span>
                        </div>
                        <div>
                          <span className="font-semibold text-slate-600 dark:text-slate-400">
                            YouTube handle:
                          </span>{' '}
                          {app.youtubeHandle ? (
                            <a
                              href={formatYoutubeHref(app.youtubeHandle)}
                              target="_blank"
                              rel="noreferrer"
                              className="text-teal-700 dark:text-teal-300 hover:underline inline-flex items-center gap-1 font-medium"
                            >
                              {app.youtubeHandle}
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : (
                            <span className="text-slate-500 dark:text-slate-400">
                              Not provided
                            </span>
                          )}
                        </div>
                        {app.note && (
                          <div>
                            <span className="font-semibold text-slate-600 dark:text-slate-400">
                              Background:
                            </span>{' '}
                            <span className="text-slate-800 dark:text-slate-200">
                              {app.note}
                            </span>
                          </div>
                        )}
                      </div>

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
                        className="w-full border border-teal-900/15 dark:border-teal-300/20 bg-white/85 dark:bg-[#091924] text-slate-900 dark:text-slate-100 rounded-xl px-3.5 py-2 min-h-[40px] text-xs focus:outline-none focus:ring-2 focus:ring-teal-500"
                      />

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
                          className="px-4 py-2.5 rounded-xl border border-teal-900/15 dark:border-teal-300/20 bg-white/80 dark:bg-[#0e2433] hover:bg-white dark:hover:bg-[#143246] text-slate-800 dark:text-slate-200 text-xs font-semibold min-h-[40px] transition-colors"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="social-surface border border-dashed rounded-2xl p-6">
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    No pending applications
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                    New instructor verification requests appear here.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Admin Tab 2: Approved Instructors */}
          {adminTab === 'instructors' && (
            <div className="space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-teal-900/80 dark:text-teal-200/85 px-0.5">
                Verified clinical instructors ({approvedInstructors.length})
              </h2>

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
                        className="social-surface border rounded-2xl p-5 flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center gap-3 min-w-0">
                            <UserAvatar
                              name={inst.name}
                              userId={inst.id}
                              avatarUrl={inst.avatarUrl}
                              sizeClass="w-11 h-11 text-sm"
                            />
                            <div className="min-w-0">
                              <div className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 truncate flex items-center gap-1.5">
                                <span>{inst.name}</span>
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                {inst.email}
                              </div>
                            </div>
                          </div>

                          {inst.qualifications && (
                            <div className="text-xs text-slate-700 dark:text-slate-200 pt-1">
                              {inst.qualifications}
                            </div>
                          )}

                          <div className="flex items-center flex-wrap gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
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
                                  className="text-teal-700 dark:text-teal-300 hover:underline inline-flex items-center gap-1"
                                >
                                  {inst.youtubeHandle}
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="pt-3 border-t border-teal-900/10 dark:border-teal-300/15 flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                            Upload portal active
                          </span>
                          <button
                            type="button"
                            onClick={() => onRevokeInstructor(inst)}
                            className="text-xs font-semibold text-red-700 dark:text-red-300 hover:underline py-1"
                          >
                            Revoke permission
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="social-surface border border-dashed rounded-2xl p-6 text-sm text-slate-600 dark:text-slate-300">
                  No instructors have been approved yet.
                </div>
              )}
            </div>
          )}

          {/* Admin Tab 3: Sub-Admin Staff */}
          {adminTab === 'staff' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="text-xs font-bold uppercase tracking-wider text-teal-900/80 dark:text-teal-200/85">
                    Sub-admin staff access control ({subAdmins.length})
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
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
                  className="social-surface border rounded-2xl p-5 space-y-3 max-w-xl"
                >
                  <div className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                    Appoint sub-admin staff
                  </div>
                  {staffErr && (
                    <p
                      className="text-xs font-medium text-red-700 dark:text-red-300"
                      role="alert"
                    >
                      {staffErr}
                    </p>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="staff-name"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                      >
                        Full name
                      </label>
                      <input
                        id="staff-name"
                        type="text"
                        value={staffName}
                        onChange={(e) => setStaffName(e.target.value)}
                        placeholder="e.g. Dr. Kenji Mori"
                        className="w-full border border-teal-900/15 dark:border-teal-300/20 bg-white/90 dark:bg-[#091924] text-slate-900 dark:text-slate-100 rounded-xl px-3 py-2 min-h-[42px] text-sm"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="staff-email"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                      >
                        Email
                      </label>
                      <input
                        id="staff-email"
                        type="email"
                        value={staffEmail}
                        onChange={(e) => setStaffEmail(e.target.value)}
                        placeholder="staff@diadikasia.org"
                        className="w-full border border-teal-900/15 dark:border-teal-300/20 bg-white/90 dark:bg-[#091924] text-slate-900 dark:text-slate-100 rounded-xl px-3 py-2 min-h-[42px] text-sm"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-4 pt-1">
                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={staffCanReview}
                        onChange={(e) => setStaffCanReview(e.target.checked)}
                        className="w-4 h-4 accent-teal-600"
                      />
                      <span>Approve & review videos</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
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
                      className="social-surface border rounded-2xl p-5 space-y-4"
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
                            <div className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                              {staff.name}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {staff.email}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveSubAdmin(staff)}
                          className="text-xs font-semibold text-red-700 dark:text-red-300 hover:underline shrink-0"
                        >
                          Remove
                        </button>
                      </div>

                      <div className="space-y-2.5 pt-2 border-t border-teal-900/10 dark:border-teal-300/15">
                        <label className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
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
                            <div className="font-semibold text-xs text-slate-900 dark:text-slate-100">
                              Approve & review videos
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Allows approving, requesting changes, or rejecting
                              submitted procedure videos.
                            </div>
                          </div>
                        </label>

                        <label className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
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
                            <div className="font-semibold text-xs text-slate-900 dark:text-slate-100">
                              Take down reported posts
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Allows reviewing reported community Reels and
                              removing unsafe or inappropriate posts.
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

          {/* Admin Tab 4: Video Review Queue & Reported Posts */}
          {adminTab === 'moderation' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-5 space-y-4">
                <div className="social-surface border rounded-2xl p-5 space-y-3">
                  <div className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                    Clinical video review queue
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Review procedure submissions from verified instructors
                    before they publish to members.
                  </p>
                  <div className="space-y-2">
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
                    {canEmbedExternal && onOpenContributeExternal && (
                      <button
                        type="button"
                        onClick={onOpenContributeExternal}
                        className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-teal-600/35 dark:border-teal-300/30 bg-teal-50/85 dark:bg-teal-500/15 hover:bg-teal-100/80 dark:hover:bg-teal-500/25 text-teal-800 dark:text-teal-200 text-xs font-semibold min-h-[42px] transition-colors"
                      >
                        <Globe className="w-4 h-4" />
                        <span>Add external video</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="social-surface border rounded-2xl p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                      Procedure library
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setLibraryFilter('live')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors tabular-nums ${
                          libraryFilter === 'live'
                            ? 'bg-teal-700 dark:bg-teal-500 border-teal-700 dark:border-teal-500 text-white dark:text-slate-950'
                            : 'social-surface-subtle text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        Live ({videos.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setLibraryFilter('taken_down')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors tabular-nums ${
                          libraryFilter === 'taken_down'
                            ? 'bg-amber-600 border-amber-600 text-white'
                            : 'social-surface-subtle text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        Taken down ({takenDownVideos.length})
                      </button>
                    </div>
                  </div>
                  {(() => {
                    const list =
                      libraryFilter === 'taken_down' ? takenDownVideos : videos;
                    if (list.length === 0) {
                      return (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {libraryFilter === 'taken_down'
                            ? 'No taken-down procedures right now.'
                            : 'No published procedures loaded yet.'}
                        </p>
                      );
                    }
                    return (
                      <div className="space-y-2 max-h-80 overflow-y-auto pr-0.5">
                        {list.map((v) => {
                          const isBusy = busyProcedureId === v.id;
                          const isConfirmingHere =
                            confirmProcAction?.id === v.id &&
                            confirmProcAction.scope === 'admin';
                          return (
                            <div
                              key={v.id}
                              className="p-2.5 rounded-xl social-surface-subtle border space-y-2"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {v.title}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                  {v.discipline === 'nursing'
                                    ? 'Nursing'
                                    : 'Surgical'}{' '}
                                  · {v.category} · {v.region}
                                </div>
                                {libraryFilter === 'taken_down' &&
                                  v.takedownReason && (
                                    <div className="text-[11px] text-amber-800 dark:text-amber-300 mt-0.5">
                                      Reason: {v.takedownReason}
                                    </div>
                                  )}
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => onOpenVideo(v.id)}
                                  className="px-2.5 py-1 rounded-lg border border-teal-900/15 dark:border-teal-300/20 bg-white/80 dark:bg-[#0e2433] hover:bg-white dark:hover:bg-[#143246] text-[11px] font-semibold text-teal-700 dark:text-teal-300"
                                >
                                  View
                                </button>
                                {libraryFilter === 'taken_down' ? (
                                  onRestoreProcedure && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() =>
                                        void onRestoreProcedure(v.id)
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-[11px] font-semibold"
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                      <span>
                                        {isBusy ? 'Restoring…' : 'Restore'}
                                      </span>
                                    </button>
                                  )
                                ) : (
                                  onTakeDownProcedure && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => {
                                        setProcTakedownReason('');
                                        setConfirmProcAction(
                                          isConfirmingHere &&
                                            confirmProcAction.mode ===
                                              'takedown'
                                            ? null
                                            : {
                                                id: v.id,
                                                mode: 'takedown',
                                                scope: 'admin',
                                              },
                                        );
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-300/80 dark:border-amber-400/35 bg-amber-50/80 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 text-[11px] font-semibold"
                                    >
                                      <EyeOff className="w-3 h-3" />
                                      <span>Take down</span>
                                    </button>
                                  )
                                )}
                                {onDeleteProcedure && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      setConfirmProcAction(
                                        isConfirmingHere &&
                                          confirmProcAction.mode === 'delete'
                                          ? null
                                          : {
                                              id: v.id,
                                              mode: 'delete',
                                              scope: 'admin',
                                            },
                                      )
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-300/70 dark:border-red-400/35 bg-red-50/80 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-[11px] font-semibold"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    <span>Delete</span>
                                  </button>
                                )}
                              </div>

                              {isConfirmingHere &&
                                confirmProcAction.mode === 'takedown' &&
                                onTakeDownProcedure && (
                                  <div className="rounded-lg border border-amber-300/70 dark:border-amber-400/30 bg-amber-50/80 dark:bg-amber-950/40 p-2.5 space-y-2">
                                    <input
                                      type="text"
                                      value={procTakedownReason}
                                      onChange={(e) =>
                                        setProcTakedownReason(e.target.value)
                                      }
                                      maxLength={500}
                                      placeholder="Optional takedown reason"
                                      className="w-full border border-amber-300 dark:border-amber-400/35 bg-white dark:bg-[#091924] text-slate-900 dark:text-slate-100 rounded-lg px-2.5 py-1.5 text-xs"
                                    />
                                    <div className="flex justify-end gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setConfirmProcAction(null)
                                        }
                                        className="px-2 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                                      >
                                        Cancel
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={async () => {
                                          const ok = await onTakeDownProcedure(
                                            v.id,
                                            procTakedownReason,
                                          );
                                          if (ok !== false) {
                                            setConfirmProcAction(null);
                                            setProcTakedownReason('');
                                          }
                                        }}
                                        className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold"
                                      >
                                        {isBusy ? 'Working…' : 'Confirm'}
                                      </button>
                                    </div>
                                  </div>
                                )}

                              {isConfirmingHere &&
                                confirmProcAction.mode === 'delete' &&
                                onDeleteProcedure && (
                                  <div className="rounded-lg border border-red-300/70 dark:border-red-400/30 bg-red-50/80 dark:bg-red-950/40 p-2.5 space-y-2">
                                    <div className="text-[11px] font-semibold text-red-900 dark:text-red-200">
                                      Permanently delete this procedure? This
                                      cannot be undone.
                                    </div>
                                    <div className="flex justify-end gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setConfirmProcAction(null)
                                        }
                                        className="px-2 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                                      >
                                        Cancel
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={async () => {
                                          const ok = await onDeleteProcedure(
                                            v.id,
                                          );
                                          if (ok !== false) {
                                            setConfirmProcAction(null);
                                          }
                                        }}
                                        className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold"
                                      >
                                        {isBusy ? 'Deleting…' : 'Delete'}
                                      </button>
                                    </div>
                                  </div>
                                )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              </div>

              <div className="lg:col-span-7 space-y-3">
                <h2 className="text-xs font-bold uppercase tracking-wider text-teal-900/80 dark:text-teal-200/85 px-0.5">
                  Reported community posts ({openReports.length} open)
                </h2>
                {renderReportedPostsList()}
              </div>
            </div>
          )}

          {/* Admin Tab 5: Feedback Management */}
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

          {/* Admin Tab 6: User Management */}
          {adminTab === 'users' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="social-surface border rounded-2xl p-4">
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Admins
                  </div>
                  <div className="font-display font-bold text-xl text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
                    {admins.length}
                  </div>
                </div>
                <div className="social-surface border rounded-2xl p-4">
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Sub-Admins
                  </div>
                  <div className="font-display font-bold text-xl text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
                    {subAdmins.length}
                  </div>
                </div>
                <div className="social-surface border rounded-2xl p-4">
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Instructors
                  </div>
                  <div className="font-display font-bold text-xl text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
                    {approvedInstructors.length}
                  </div>
                </div>
                <div className="social-surface border rounded-2xl p-4">
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Members
                  </div>
                  <div className="font-display font-bold text-xl text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
                    {learners.length}
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="text-xs font-bold uppercase tracking-wider text-teal-900/80 dark:text-teal-200/85 px-0.5">
                  Registered users ({filteredUsers.length})
                </h2>
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search by name, email, or role"
                  className="w-full sm:w-72 border border-teal-900/15 dark:border-teal-300/20 bg-white/85 dark:bg-[#091924] text-slate-900 dark:text-slate-100 rounded-xl px-3.5 py-2 min-h-[40px] text-xs focus:outline-none focus:ring-2 focus:ring-teal-500"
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
                        className="social-surface border rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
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
                            <div className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                              {acc.name}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {acc.email} ·{' '}
                              <span className="font-semibold text-teal-700 dark:text-teal-300">
                                {roleDisplay}
                              </span>
                            </div>
                            {acc.qualifications && (
                              <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate mt-0.5">
                                {acc.qualifications}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {acc.role === 'admin' && (
                            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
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
                              className="px-3 py-1.5 rounded-xl border border-teal-900/15 dark:border-teal-300/20 bg-white/80 dark:bg-[#0e2433] hover:bg-white dark:hover:bg-[#143246] text-slate-800 dark:text-slate-200 text-xs font-semibold min-h-[36px] transition-colors"
                            >
                              Appoint sub-admin
                            </button>
                          )}
                          {acc.role === 'instructor' && (
                            <button
                              type="button"
                              onClick={() => onRevokeInstructor(acc)}
                              className="px-3 py-1.5 rounded-xl border border-red-300/70 dark:border-red-400/35 bg-white/80 dark:bg-red-950/30 hover:bg-red-50 dark:hover:bg-red-950/60 text-red-700 dark:text-red-300 text-xs font-semibold min-h-[36px] transition-colors"
                            >
                              Revoke instructor
                            </button>
                          )}
                          {acc.role === 'sub_admin' && (
                            <>
                              <button
                                type="button"
                                onClick={() => setAdminTab('staff')}
                                className="px-3 py-1.5 rounded-xl border border-teal-900/15 dark:border-teal-300/20 bg-white/80 dark:bg-[#0e2433] hover:bg-white dark:hover:bg-[#143246] text-slate-800 dark:text-slate-200 text-xs font-semibold min-h-[36px] transition-colors"
                              >
                                Edit permissions
                              </button>
                              <button
                                type="button"
                                onClick={() => onRemoveSubAdmin(acc)}
                                className="px-3 py-1.5 rounded-xl border border-red-300/70 dark:border-red-400/35 bg-white/80 dark:bg-red-950/30 hover:bg-red-50 dark:hover:bg-red-950/60 text-red-700 dark:text-red-300 text-xs font-semibold min-h-[36px] transition-colors"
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
                <div className="social-surface border border-dashed rounded-2xl p-6 text-sm text-slate-600 dark:text-slate-300">
                  No matching users found.
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
