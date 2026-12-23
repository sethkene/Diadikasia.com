export type ScreenMode = 'splash' | 'auth' | 'app';
export type AuthMode = 'in' | 'up';
export type MainTab = 'home' | 'explore' | 'reels' | 'friends' | 'me';
export type Discipline = 'nursing' | 'surgical';
export type Region = 'African' | 'European' | 'Asian';
export type RegionFilter = 'All' | Region;
export type DetailTab = 'watch' | 'practice';
export type ReelsFeedTab = 'for_you' | 'friends';

export type UserRole = 'learner' | 'instructor' | 'sub_admin' | 'admin';

export interface StaffPermissions {
  canReviewVideos: boolean;
  canModeratePosts: boolean;
}

export interface UserProfile {
  id?: string;
  email: string;
  name: string;
  role: UserRole;
  avatarUrl?: string;
  clinicalTitle?: string;
  qualifications?: string;
  youtubeHandle?: string;
  approvedAt?: string;
  permissions?: StaffPermissions;
  sharePracticePopups?: boolean;
}

export interface InstructorApplication {
  id: number;
  email: string;
  fullName: string;
  qualifications: string;
  youtubeHandle: string;
  note: string;
  submittedAt: string;
  status: 'pending' | 'approved' | 'declined';
  decisionNote?: string;
}

export interface ReportedPost {
  id: number;
  postId: number;
  reason: string;
  reportedBy: string;
  reportedAt: string;
  status: 'open' | 'removed' | 'dismissed';
}

export type ExternalVideoProvider =
  | 'youtube'
  | 'vimeo'
  | 'brightcove'
  | 'dailymotion'
  | 'loom'
  | 'wistia'
  | 'vidyard'
  | 'cloudflare_stream'
  | 'panopto'
  | 'kaltura'
  | 'streamable';

export type ContributeMode = 'upload' | 'external';

export interface VideoCredit {
  ownerName: string;
  sourceUrl?: string;
}

export interface ProcedureVideo {
  id: number;
  submissionId?: number;
  authorId?: string;
  discipline: Discipline;
  category: string;
  title: string;
  description?: string;
  instructor: string;
  organization: string;
  credit?: VideoCredit;
  region: Region;
  duration: string;
  steps: string[];
  hue: number;
  views: number;
  likes: number;
  daysAgo: number;
  storagePath?: string;
  thumbnailPath?: string;
  thumbnailUrl?: string;
  videoUrl?: string;
  externalVideoUrl?: string;
  videoProvider?: ExternalVideoProvider;
  externalVideoId?: string;
  isExternalVideo?: boolean;
  isPublished?: boolean;
  takenDownAt?: string | null;
  takenDownBy?: string | null;
  takedownReason?: string | null;
}

export interface CommentItem {
  id?: number;
  authorId?: string;
  name: string;
  text: string;
  ago: string;
}

export type ReelFilterPreset =
  | 'original'
  | 'bright_lab'
  | 'clinical_crisp'
  | 'crisp_notes'
  | 'warm_study'
  | 'diadikasia_teal'
  | 'mono_clean';

export type VideoQualityPreset = 'data_saver' | 'standard';

export interface ReelPost {
  id: number;
  authorId?: string;
  kind: 'video' | 'photo' | 'practice';
  by: string;
  role: string;
  org: string;
  reg: string;
  bio: string;
  verified: boolean;
  genre: string;
  discipline?: Discipline | 'general';
  category?: string;
  caption?: string;
  hue: number;
  ago: string;
  views: number;
  likes: number;
  practiceClicks?: number;
  comments: CommentItem[];
  url?: string;
  mediaPath?: string;
  isImage?: boolean;
  filterPreset?: ReelFilterPreset;
  isRemoved?: boolean;
  createdAt?: string;
  vid?: number;
  tries?: number;
  revealed?: boolean;
}

export interface ReelSignals {
  dwellMsByPost: Record<number, number>;
  fastSkipsByPost: Record<number, number>;
  notInterestedPostIds: number[];
  notInterestedGenres: Record<string, number>;
  categoryAffinity: Record<string, number>;
  disciplineAffinity: Record<Discipline, number>;
  practiceConversions: number[];
}

export interface PracticeMilestone {
  id: number;
  userName: string;
  procedureTitle: string;
  vid: number;
  category: string;
  points: number;
  scoreText: string;
  createdAt: number;
}

export interface Friend {
  id?: string;
  friendshipId?: number;
  name: string;
  avatarUrl?: string;
  online: boolean;
  lastSeen?: string;
  role: string;
  qualifications?: string;
}

export interface PersonCandidate {
  id?: string;
  name: string;
  avatarUrl?: string;
  role: string;
  qualifications?: string;
}

export interface FriendRequestItem {
  id: number;
  requesterId: string;
  addresseeId: string;
  userId: string;
  name: string;
  avatarUrl?: string;
  role: string;
  qualifications?: string;
  direction: 'incoming' | 'outgoing';
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
}

export type ChatReactionEmoji = '🩺' | '❤️' | '👍' | '🙌' | '😂' | '❓';

export interface ChatMessageReaction {
  userId: string;
  emoji: ChatReactionEmoji;
  createdAt?: string;
}

export interface ChatReplyRef {
  messageId?: number;
  senderId?: string;
  senderName: string;
  text: string;
}

export interface VoiceNoteDraft {
  blob: Blob;
  mimeType: string;
  durationSec: number;
  waveform: number[];
  previewUrl?: string;
}

export interface ChatMessageBase {
  id?: number;
  senderId?: string;
  recipientId?: string;
  createdAt?: string;
  deliveredAt?: string | null;
  readAt?: string | null;
  playedAt?: string | null;
  editedAt?: string | null;
  editCount?: number;
  deletedAt?: string | null;
  reactions?: ChatMessageReaction[];
  me: boolean;
}

export type ChatMessage =
  | (ChatMessageBase & {
      type: 'text';
      text: string;
      replyTo?: ChatReplyRef;
    })
  | (ChatMessageBase & {
      type: 'voice';
      audioPath?: string | null;
      audioUrl?: string | null;
      audioMime?: string | null;
      durationSec: number;
      waveform: number[];
      transcript?: string | null;
      replyTo?: ChatReplyRef;
    })
  | (ChatMessageBase & {
      type: 'remind';
      vid: number;
    })
  | (ChatMessageBase & {
      type: 'post';
      pid: number;
    })
  | (ChatMessageBase & {
      type: 'invite';
      vid: number;
      when: string;
      note: string;
      status: 'pending' | 'accepted';
    });

export interface NotificationItem {
  id: number;
  recipientId?: string;
  actorId?: string;
  type: 'invite' | 'req' | 'remind' | 'feedback_new' | 'feedback_update';
  from: string;
  vid?: number;
  when?: string;
  status: 'pending' | 'accepted' | 'declined' | 'done' | 'seen';
  readAt?: string | null;
  chatMessageId?: number;
  feedbackId?: number;
  createdAt?: string;
}

export type FeedbackCategory =
  | 'suggestions'
  | 'complaints'
  | 'technical'
  | 'safety';

export type FeedbackStatus =
  | 'received'
  | 'under_review'
  | 'resolved'
  | 'closed';

export interface FeedbackInternalNote {
  id: number;
  feedbackId: number;
  authorId?: string;
  authorName: string;
  note: string;
  statusAtTime: FeedbackStatus;
  createdAt: string;
}

export interface FeedbackItem {
  id: number;
  referenceNumber: string;
  userId?: string | null;
  submitterName?: string;
  submitterEmail?: string;
  category: FeedbackCategory;
  subject: string;
  message: string;
  isAnonymous: boolean;
  attachmentPath?: string;
  attachmentName?: string;
  attachmentUrl?: string;
  status: FeedbackStatus;
  adminResponse?: string;
  respondedAt?: string;
  resolvedAt?: string;
  createdAt: string;
  updatedAt: string;
  internalNotes?: FeedbackInternalNote[];
}

export type SubmissionStatus = 'pending' | 'ok' | 'chg' | 'rej';

export interface SubmissionItem {
  id: number;
  submittedByEmail?: string;
  discipline: Discipline;
  category: string;
  title: string;
  description?: string;
  instructor: string;
  organization: string;
  credit?: VideoCredit;
  region: Region;
  duration: string;
  url: string;
  externalVideoUrl?: string;
  videoProvider?: ExternalVideoProvider;
  externalVideoId?: string;
  isExternalVideo?: boolean;
  thumbnailPath?: string;
  thumbnailUrl?: string;
  steps: string[];
  checks: boolean[];
  note: string;
  err: string;
  status: SubmissionStatus;
}

export interface NextQuestion {
  promptIdx: number;
  rightIdx: number;
  options: number[];
}

export interface PracticeSession {
  vid: number;
  tooFew?: boolean;
  shuffled: number[];
  nextQuestions: NextQuestion[];
  missingIdx: number;
  missingOptions: number[];
  part: 1 | 2 | 3 | 4;
  selectedOrder: number[];
  tries: number;
  orderOk: boolean;
  revealed: boolean;
  questionIdx: number;
  questionPick: number | null;
  missingPick: number | null;
  missedSteps: number[];
  firstTry: {
    order: boolean | null;
    nextQ: boolean[];
    missing: boolean | null;
  };
  reflection: string;
  feedbackMsg: string;
  feedbackGood: boolean;
  posted?: boolean;
}

export interface ContributeForm {
  mode: ContributeMode;
  externalUrl: string;
  description: string;
  steps: string[];
  url: string;
  name: string;
  genState: 0 | 1 | 2;
  discipline: Discipline;
  category: string;
  region: Region;
  title: string;
  by: string;
  org: string;
  hasCredit: boolean;
  creditOwner: string;
  creditUrl: string;
  ownsRights: boolean;
  patientConsent: boolean;
  errors: string[];
}

export interface NewPostForm {
  kind: 'video' | 'photo' | 'rec';
  caption: string;
  genre: string;
  discipline: Discipline | 'general';
  linkedVid: number | '';
  confirmed: boolean;
  url: string;
  name: string;
  isImg: boolean;
  filterPreset: ReelFilterPreset;
  originalBytes?: number;
  compressedBytes?: number;
  durationSec?: number;
  qualityPreset?: VideoQualityPreset;
  err: string;
}

export interface InviteForm {
  vid: number;
  when: string;
  note: string;
  err: string;
}

export type SheetState =
  | { kind: 'comments'; target: 'post' | 'video'; id: number }
  | { kind: 'profile'; by: string; authorId?: string }
  | { kind: 'newpost' }
  | { kind: 'notifications' }
  | { kind: 'invite' }
  | { kind: 'share'; postId: number }
  | { kind: 'report'; postId: number };
