import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CalendarPlus,
  Check,
  Link2,
  Mic,
  MoreHorizontal,
  Pencil,
  Reply,
  Send,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  ChatMessage,
  ChatReactionEmoji,
  ChatReplyRef,
  Friend,
  FriendRequestItem,
  PersonCandidate,
  ProcedureVideo,
  ReelPost,
  VoiceNoteDraft,
} from '../types';
import { formatVoiceDuration } from '../services/chat';
import type {
  FriendChatActivity,
  FriendChatActivityKind,
  OutgoingChatActivityState,
} from '../services/presence';
import { triggerHaptic } from '../utils/native';
import {
  ChatMessageActionSheet,
  DeliveryPulseIndicator,
  MessageReactionBar,
  getDeliveryStage,
  getEditBadgeInfo,
  isBeyondQuickEditWindow,
} from './ChatMessageWidgets';
import {
  VoiceNoteBubblePlayer,
  VoiceNoteRecorderBar,
} from './ChatVoiceWidgets';
import { UserAvatar } from './UserAvatar';

const SWIPE_LOCK_PX = 8;
const SWIPE_TRIGGER_PX = 52;
const SWIPE_MAX_PX = 76;
const LONG_PRESS_MS = 420;
const LONG_PRESS_CANCEL_PX = 10;

interface SwipeableMessageRowProps {
  isMe: boolean;
  highlighted: boolean;
  disableSwipe?: boolean;
  onReply: () => void;
  onOpenActions: () => void;
  rowRef?: (el: HTMLDivElement | null) => void;
  children: React.ReactNode;
}

const SwipeableMessageRow: React.FC<SwipeableMessageRowProps> = ({
  isMe,
  highlighted,
  disableSwipe = false,
  onReply,
  onOpenActions,
  rowRef,
  children,
}) => {
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isPressing, setIsPressing] = useState(false);
  const longPressTimerRef = useRef<number | null>(null);
  const gestureRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    axis: 'none' | 'x' | 'y';
    triggered: boolean;
    longPressFired: boolean;
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    axis: 'none',
    triggered: false,
    longPressFired: false,
  });

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearLongPressTimer();
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, textarea')) return;

    clearLongPressTimer();
    gestureRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      axis: 'none',
      triggered: false,
      longPressFired: false,
    };
    setIsPressing(true);

    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      const g = gestureRef.current;
      if (g.pointerId === null || g.axis !== 'none') return;
      g.longPressFired = true;
      setIsPressing(false);
      setIsDragging(false);
      setDragX(0);
      void triggerHaptic('medium');
      onOpenActions();
    }, LONG_PRESS_MS);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (g.pointerId !== e.pointerId) return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;

    if (Math.hypot(dx, dy) > LONG_PRESS_CANCEL_PX) {
      clearLongPressTimer();
      setIsPressing(false);
    }

    if (g.longPressFired || disableSwipe) return;

    if (g.axis === 'none') {
      if (Math.abs(dy) > SWIPE_LOCK_PX && Math.abs(dy) >= Math.abs(dx)) {
        g.axis = 'y';
        return;
      }
      if (dx > SWIPE_LOCK_PX && dx > Math.abs(dy)) {
        g.axis = 'x';
        clearLongPressTimer();
        setIsPressing(false);
        setIsDragging(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore pointer capture failures
        }
      } else {
        return;
      }
    }

    if (g.axis !== 'x') return;

    const clamped =
      dx <= 0
        ? 0
        : dx <= SWIPE_TRIGGER_PX
        ? dx
        : Math.min(
            SWIPE_MAX_PX,
            SWIPE_TRIGGER_PX + (dx - SWIPE_TRIGGER_PX) * 0.35,
          );
    setDragX(clamped);

    if (!g.triggered && clamped >= SWIPE_TRIGGER_PX) {
      g.triggered = true;
      void triggerHaptic('light');
    }
  };

  const finishGesture = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (g.pointerId !== e.pointerId) return;
    clearLongPressTimer();
    const shouldReply = g.triggered && !g.longPressFired && !disableSwipe;
    g.pointerId = null;
    g.axis = 'none';
    g.triggered = false;
    g.longPressFired = false;
    setIsPressing(false);
    setIsDragging(false);
    setDragX(0);
    if (shouldReply) {
      onReply();
    }
  };

  const progress = Math.min(1, dragX / SWIPE_TRIGGER_PX);
  const reachedThreshold = dragX >= SWIPE_TRIGGER_PX;

  return (
    <div
      ref={rowRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishGesture}
      onPointerCancel={finishGesture}
      onContextMenu={(e) => {
        const target = e.target as HTMLElement | null;
        if (target?.closest('a, input, textarea')) return;
        e.preventDefault();
        clearLongPressTimer();
        setIsPressing(false);
        onOpenActions();
      }}
      className={`group/msg relative w-full touch-pan-y select-none sm:select-auto [-webkit-touch-callout:none] rounded-2xl transition-colors duration-300 ${
        highlighted ? 'bg-teal-100/75 dark:bg-teal-400/20 -mx-2 px-2 py-1' : ''
      }`}
    >
      {/* Left swipe-reveal reply indicator */}
      {!disableSwipe && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute left-1 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center transition-colors duration-150 ${
            reachedThreshold
              ? 'bg-teal-600 text-white shadow-sm'
              : 'bg-slate-200/90 dark:bg-slate-700/90 text-slate-600 dark:text-slate-200'
          }`}
          style={{
            opacity: dragX > 4 ? Math.min(1, dragX / 32) : 0,
            transform: `translateY(-50%) scale(${
              reachedThreshold ? 1.08 : 0.65 + 0.35 * progress
            })`,
          }}
        >
          <Reply className="w-4 h-4" />
        </div>
      )}

      {/* Sliding row content */}
      <div
        className={`w-full flex items-center gap-1.5 ${
          isMe ? 'flex-row-reverse justify-start' : 'flex-row justify-start'
        }`}
        style={{
          transform:
            dragX > 0
              ? `translateX(${dragX}px)`
              : isPressing
              ? 'scale(0.985)'
              : undefined,
          transition: isDragging
            ? 'none'
            : 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        {children}

        <div className="flex items-center gap-1 shrink-0 opacity-0 group-hover/msg:opacity-100 group-focus-within/msg:opacity-100 transition-opacity">
          {!disableSwipe && (
            <button
              type="button"
              onClick={onReply}
              aria-label="Reply to message"
              title="Reply (or swipe right)"
              className="w-8 h-8 rounded-full bg-white/95 dark:bg-[#102636] border border-slate-200 dark:border-teal-300/20 text-slate-500 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-200 hover:border-teal-300 flex items-center justify-center shadow-2xs"
            >
              <Reply className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onOpenActions}
            aria-label="Message actions"
            title="Message actions (or long press)"
            className="w-8 h-8 rounded-full bg-white/95 dark:bg-[#102636] border border-slate-200 dark:border-teal-300/20 text-slate-500 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-200 hover:border-teal-300 flex items-center justify-center shadow-2xs"
          >
            <MoreHorizontal className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};

function formatMessageTime(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  const timeStr = date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
  if (isSameDay) return timeStr;
  const dayStr = date.toLocaleDateString([], {
    day: 'numeric',
    month: 'short',
  });
  return `${dayStr}, ${timeStr}`;
}

const TypingDots: React.FC<{ tone?: 'teal' | 'rose' }> = ({
  tone = 'teal',
}) => {
  const colorClass =
    tone === 'rose'
      ? 'bg-rose-500 dark:bg-rose-400'
      : 'bg-teal-600 dark:bg-teal-300';
  return (
    <span
      className="inline-flex items-center gap-[3px] shrink-0"
      aria-hidden="true"
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${colorClass} animate-bounce`}
      />
      <span
        className={`w-1.5 h-1.5 rounded-full ${colorClass} animate-bounce [animation-delay:150ms]`}
      />
      <span
        className={`w-1.5 h-1.5 rounded-full ${colorClass} animate-bounce [animation-delay:300ms]`}
      />
    </span>
  );
};

function getActivityStatusLabel(
  kind: FriendChatActivityKind,
  variant: 'header' | 'list' | 'bubble',
  firstName?: string,
): string {
  const who = firstName || 'Friend';
  if (kind === 'recording') {
    return variant === 'bubble'
      ? `${who} is recording a voice note…`
      : 'Recording voice note…';
  }
  if (kind === 'replying') {
    if (variant === 'header') return 'Replying to your message…';
    if (variant === 'bubble') return `${who} is replying…`;
    return 'Replying…';
  }
  return variant === 'bubble' ? `${who} is typing…` : 'Typing…';
}

interface FriendsViewProps {
  friends: Friend[];
  discoverPeople: PersonCandidate[];
  sentRequests: string[];
  incomingRequests?: FriendRequestItem[];
  outgoingRequests?: FriendRequestItem[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  discoverLoading?: boolean;
  discoverError?: string | null;
  onRetryDiscover?: () => void;
  busyIds?: Set<string>;
  chats: Record<string, ChatMessage[]>;
  unreadCounts: Record<string, number>;
  chatLoading?: boolean;
  chatError?: string | null;
  onRetryChat?: (friendName: string) => void;
  chatSending?: boolean;
  busyChatMsgIds?: Set<number>;
  onAcceptInvite?: (friendName: string, messageId: number) => void;
  videos: ProcedureVideo[];
  posts: ReelPost[];
  activeChat: string | null;
  onSelectChat: (friendName: string | null) => void;
  onAddFriend: (name: string, person?: PersonCandidate) => void;
  onAcceptRequest?: (requestId: number) => void;
  onDeclineRequest?: (requestId: number) => void;
  onCancelRequest?: (requestId: number) => void;
  onCopyInviteLink: () => void;
  onSendMessage: (
    friendName: string,
    text: string,
    replyTo?: ChatReplyRef,
  ) => Promise<boolean> | boolean | void;
  onSendVoiceNote?: (
    friendName: string,
    draft: VoiceNoteDraft,
    replyTo?: ChatReplyRef,
  ) => Promise<boolean> | boolean | void;
  onMarkVoicePlayed?: (friendName: string, messageId: number) => void;
  onTranscribeVoiceNote?: (
    friendName: string,
    messageId: number,
  ) => Promise<{ transcript?: string; error?: string }>;
  transcribingMsgIds?: Set<number>;
  onEditMessage?: (
    friendName: string,
    messageId: number,
    nextText: string,
  ) => Promise<boolean> | boolean | void;
  onDeleteMessage?: (
    friendName: string,
    messageId: number,
  ) => Promise<boolean> | boolean | void;
  onToggleReaction?: (
    friendName: string,
    messageId: number,
    emoji: ChatReactionEmoji,
  ) => Promise<boolean> | boolean | void;
  onCopyMessageText?: (text: string) => void;
  onOpenStudyInvite: () => void;
  onSendReminder: (friendName: string, messageIndex: number) => void;
  onOpenProfile: (name: string, authorId?: string) => void;
  friendActivities?: Record<string, FriendChatActivity>;
  onChatActivityChange?: (
    friendName: string,
    state: OutgoingChatActivityState,
  ) => void;
  currentUserId?: string;
  currentUserName?: string;
  isAdministrativeAccount?: boolean;
}

export const FriendsView: React.FC<FriendsViewProps> = ({
  friends,
  discoverPeople,
  sentRequests,
  incomingRequests = [],
  outgoingRequests = [],
  loading = false,
  error = null,
  onRetry,
  discoverLoading = false,
  discoverError = null,
  onRetryDiscover,
  busyIds,
  chats,
  unreadCounts,
  chatLoading = false,
  chatError = null,
  onRetryChat,
  chatSending = false,
  busyChatMsgIds,
  onAcceptInvite,
  videos,
  posts,
  activeChat,
  onSelectChat,
  onAddFriend,
  onAcceptRequest,
  onDeclineRequest,
  onCancelRequest,
  onCopyInviteLink,
  onSendMessage,
  onSendVoiceNote,
  onMarkVoicePlayed,
  onTranscribeVoiceNote,
  transcribingMsgIds,
  onEditMessage,
  onDeleteMessage,
  onToggleReaction,
  onCopyMessageText,
  onOpenStudyInvite,
  onSendReminder,
  onOpenProfile,
  friendActivities = {},
  onChatActivityChange,
  currentUserId,
  currentUserName,
  isAdministrativeAccount = false,
}) => {
  const [friendQuery, setFriendQuery] = useState('');
  const [draftMsg, setDraftMsg] = useState('');
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [activeAudioKey, setActiveAudioKey] = useState<string | null>(null);
  const [replyTarget, setReplyTarget] = useState<ChatReplyRef | null>(null);
  const [editingTarget, setEditingTarget] = useState<{
    messageId: number;
    originalText: string;
    createdAt?: string;
  } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [actionSheetMsgKey, setActionSheetMsgKey] = useState<string | null>(
    null,
  );
  const [highlightedMsgKey, setHighlightedMsgKey] = useState<string | null>(
    null,
  );
  const desktopMessagesEndRef = useRef<HTMLDivElement | null>(null);
  const mobileMessagesEndRef = useRef<HTMLDivElement | null>(null);
  const desktopInputRef = useRef<HTMLInputElement | null>(null);
  const mobileInputRef = useRef<HTMLInputElement | null>(null);
  const messageRowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const highlightTimerRef = useRef<number | null>(null);
  const typingIdleTimerRef = useRef<number | null>(null);
  const prevActivityChatRef = useRef<string | null>(null);
  const onChatActivityChangeRef = useRef(onChatActivityChange);
  onChatActivityChangeRef.current = onChatActivityChange;

  const clearTypingIdleTimer = () => {
    if (typingIdleTimerRef.current !== null) {
      window.clearTimeout(typingIdleTimerRef.current);
      typingIdleTimerRef.current = null;
    }
  };

  const emitChatActivity = (
    friendName: string | null,
    state: OutgoingChatActivityState,
  ) => {
    if (!friendName || isAdministrativeAccount) return;
    onChatActivityChangeRef.current?.(friendName, state);
  };

  const stopTypingBroadcast = (friendName: string | null) => {
    clearTypingIdleTimer();
    emitChatActivity(friendName, 'idle');
  };

  const signalDraftActivity = (
    friendName: string | null,
    nextValue: string,
    hasReplyTarget: boolean,
    isEditing: boolean,
  ) => {
    if (!friendName || isAdministrativeAccount) return;
    if (isEditing || !nextValue.trim()) {
      stopTypingBroadcast(friendName);
      return;
    }
    emitChatActivity(friendName, hasReplyTarget ? 'replying' : 'typing');
    clearTypingIdleTimer();
    typingIdleTimerRef.current = window.setTimeout(() => {
      typingIdleTimerRef.current = null;
      emitChatActivity(friendName, 'idle');
    }, 3500);
  };

  const q = friendQuery.trim().toLowerCase();
  const searchResults = q
    ? discoverPeople.filter((person) => {
        const matchesQuery = person.name.toLowerCase().includes(q);
        if (!matchesQuery) return false;
        const alreadyFriend = friends.some((f) =>
          f.id && person.id ? f.id === person.id : f.name === person.name,
        );
        return !alreadyFriend;
      })
    : [];

  const sortedFriends = useMemo(() => {
    const getLatestMessageMeta = (friendName: string) => {
      const list = chats[friendName] || [];
      let latestTs = 0;
      let latestId = 0;
      for (const msg of list) {
        if (msg.createdAt) {
          const parsed = Date.parse(msg.createdAt);
          if (!Number.isNaN(parsed) && parsed > latestTs) {
            latestTs = parsed;
          }
        }
        if (typeof msg.id === 'number' && msg.id > latestId) {
          latestId = msg.id;
        }
      }
      const unread = unreadCounts[friendName] || 0;
      const hasMessages = list.length > 0;
      return {
        hasActivity: hasMessages || unread > 0,
        latestTs,
        latestId,
        unread,
      };
    };

    return friends
      .map((friend, index) => ({
        friend,
        index,
        meta: getLatestMessageMeta(friend.name),
      }))
      .sort((a, b) => {
        if (a.meta.hasActivity !== b.meta.hasActivity) {
          return a.meta.hasActivity ? -1 : 1;
        }
        if (a.meta.latestTs !== b.meta.latestTs) {
          return b.meta.latestTs - a.meta.latestTs;
        }
        if (a.meta.latestId !== b.meta.latestId) {
          return b.meta.latestId - a.meta.latestId;
        }
        if ((a.meta.unread > 0) !== (b.meta.unread > 0)) {
          return a.meta.unread > 0 ? -1 : 1;
        }
        return a.index - b.index;
      })
      .map((entry) => entry.friend);
  }, [friends, chats, unreadCounts]);

  const selectedFriend = activeChat
    ? friends.find((f) => f.name === activeChat)
    : undefined;
  const activeMessages = activeChat ? chats[activeChat] || [] : [];
  const lastOutgoingIdx = (() => {
    for (let i = activeMessages.length - 1; i >= 0; i -= 1) {
      if (activeMessages[i]?.me && !activeMessages[i]?.deletedAt) return i;
    }
    return -1;
  })();

  const actionSheetMsg = useMemo(() => {
    if (!actionSheetMsgKey) return null;
    for (let i = 0; i < activeMessages.length; i += 1) {
      const m = activeMessages[i];
      if (String(m.id ?? i) === actionSheetMsgKey) {
        return m;
      }
    }
    return null;
  }, [actionSheetMsgKey, activeMessages]);

  const selectedFriendActivity = selectedFriend?.id
    ? friendActivities[selectedFriend.id]
    : undefined;

  useEffect(() => {
    if (
      prevActivityChatRef.current &&
      prevActivityChatRef.current !== activeChat
    ) {
      stopTypingBroadcast(prevActivityChatRef.current);
    }
    prevActivityChatRef.current = activeChat;
    setReplyTarget(null);
    setEditingTarget(null);
    setRecordingVoice(false);
    setActiveAudioKey(null);
    setActionSheetMsgKey(null);
    setHighlightedMsgKey(null);
  }, [activeChat]);

  useEffect(() => {
    if (!activeChat || isAdministrativeAccount) return;
    if (!recordingVoice) {
      emitChatActivity(activeChat, 'idle');
      return;
    }
    clearTypingIdleTimer();
    emitChatActivity(activeChat, 'recording');
    const keepAlive = window.setInterval(() => {
      emitChatActivity(activeChat, 'recording');
    }, 2500);
    return () => {
      window.clearInterval(keepAlive);
      emitChatActivity(activeChat, 'idle');
    };
  }, [activeChat, recordingVoice, isAdministrativeAccount]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) {
        window.clearTimeout(highlightTimerRef.current);
      }
      stopTypingBroadcast(prevActivityChatRef.current);
    };
  }, []);

  useEffect(() => {
    const mobileEnd = mobileMessagesEndRef.current;
    const desktopEnd = desktopMessagesEndRef.current;
    if (mobileEnd && mobileEnd.offsetParent !== null) {
      mobileEnd.scrollIntoView({ behavior: 'smooth', block: 'end' });
    } else if (desktopEnd && desktopEnd.offsetParent !== null) {
      desktopEnd.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [activeChat, activeMessages.length, Boolean(selectedFriendActivity)]);

  const focusVisibleComposer = () => {
    window.requestAnimationFrame(() => {
      const mobileInput = mobileInputRef.current;
      const desktopInput = desktopInputRef.current;
      if (mobileInput && mobileInput.offsetParent !== null) {
        mobileInput.focus();
      } else if (desktopInput && desktopInput.offsetParent !== null) {
        desktopInput.focus();
      }
    });
  };

  const getMessagePreviewText = (m: ChatMessage): string => {
    if (m.deletedAt) return 'This message was deleted';
    if (m.type === 'text') return m.text;
    if (m.type === 'voice') {
      return `Voice note · ${formatVoiceDuration(m.durationSec)}`;
    }
    if (m.type === 'post') {
      const post = posts.find((p) => p.id === m.pid);
      return `Shared reel: ${
        post?.caption || (post?.kind === 'practice' ? 'Practice result' : 'Reel')
      }`;
    }
    if (m.type === 'invite') {
      const video = videos.find((v) => v.id === m.vid);
      return `Study invite: ${video?.title || 'Procedure study'}${
        m.when ? ` · ${m.when}` : ''
      }`;
    }
    const video = videos.find((v) => v.id === m.vid);
    return `Reminder: ${video?.title || 'Procedure study'}`;
  };

  const buildReplyRef = (m: ChatMessage, friend: Friend): ChatReplyRef => {
    const senderName = m.me ? currentUserName || 'You' : friend.name;
    const preview = getMessagePreviewText(m);
    return {
      messageId: m.id,
      senderId: m.senderId ?? (m.me ? currentUserId : friend.id),
      senderName,
      text: preview.replace(/\s+/g, ' ').trim(),
    };
  };

  const resolveReplyAuthorLabel = (
    ref: ChatReplyRef,
    friend: Friend,
  ): string => {
    if (currentUserId && ref.senderId) {
      return ref.senderId === currentUserId ? 'You' : friend.name;
    }
    if (
      currentUserName &&
      ref.senderName.trim().toLowerCase() ===
        currentUserName.trim().toLowerCase()
    ) {
      return 'You';
    }
    return ref.senderName;
  };

  const handleStartReply = (m: ChatMessage, friend: Friend) => {
    if (m.deletedAt) return;
    setEditingTarget(null);
    setReplyTarget(buildReplyRef(m, friend));
    if (draftMsg.trim() && !recordingVoice) {
      signalDraftActivity(activeChat, draftMsg, true, false);
    }
    focusVisibleComposer();
  };

  const handleStartEdit = (m: ChatMessage) => {
    if (!m.me || m.type !== 'text' || m.deletedAt || typeof m.id !== 'number') {
      return;
    }
    stopTypingBroadcast(activeChat);
    setReplyTarget(null);
    setRecordingVoice(false);
    setEditingTarget({
      messageId: m.id,
      originalText: m.text,
      createdAt: m.createdAt,
    });
    setDraftMsg(m.text);
    focusVisibleComposer();
  };

  const handleCancelEdit = () => {
    setEditingTarget(null);
    setDraftMsg('');
  };

  const handleJumpToQuotedMessage = (
    ref: ChatReplyRef,
    isMobileOverlay: boolean,
  ) => {
    const prefix = isMobileOverlay ? 'm' : 'd';
    let targetMsgKey: string | null = null;

    if (typeof ref.messageId === 'number') {
      const found = activeMessages.find((item) => item.id === ref.messageId);
      if (found) {
        targetMsgKey = String(found.id);
      }
    }

    if (!targetMsgKey) {
      const normalized = ref.text.trim().toLowerCase();
      const idx = activeMessages.findIndex(
        (item) =>
          item.type === 'text' &&
          !item.deletedAt &&
          item.text.replace(/\s+/g, ' ').trim().toLowerCase() === normalized,
      );
      if (idx >= 0) {
        targetMsgKey = String(activeMessages[idx].id ?? idx);
      }
    }

    if (!targetMsgKey) return;
    const rowEl = messageRowRefs.current.get(`${prefix}:${targetMsgKey}`);
    if (!rowEl) return;

    rowEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedMsgKey(targetMsgKey);
    if (highlightTimerRef.current) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedMsgKey(null);
    }, 1400);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftMsg.trim();
    if (!activeChat || !trimmed) return;

    if (editingTarget) {
      if (savingEdit) return;
      if (trimmed === editingTarget.originalText.trim()) {
        setEditingTarget(null);
        setDraftMsg('');
        return;
      }
      if (!onEditMessage) {
        setEditingTarget(null);
        setDraftMsg('');
        return;
      }
      setSavingEdit(true);
      try {
        const result = await onEditMessage(
          activeChat,
          editingTarget.messageId,
          trimmed,
        );
        if (result !== false) {
          setEditingTarget(null);
          setDraftMsg('');
        }
      } finally {
        setSavingEdit(false);
      }
      return;
    }

    if (chatSending) return;
    stopTypingBroadcast(activeChat);
    const attachedReply = replyTarget || undefined;
    const result = await onSendMessage(activeChat, trimmed, attachedReply);
    if (result !== false) {
      setDraftMsg('');
      setReplyTarget(null);
    }
  };

  const handleSendVoice = async (draft: VoiceNoteDraft) => {
    if (!activeChat || !onSendVoiceNote || chatSending) return false;
    const attachedReply = replyTarget || undefined;
    const result = await onSendVoiceNote(activeChat, draft, attachedReply);
    if (result !== false) {
      setRecordingVoice(false);
      setReplyTarget(null);
      return true;
    }
    return false;
  };

  const renderMessageMeta = (
    m: ChatMessage,
    isLastOutgoing: boolean,
    lightTone: boolean,
  ) => {
    const timeLabel = formatMessageTime(m.createdAt);
    const editBadge = getEditBadgeInfo(m);
    const showDelivery = Boolean(m.me && m.id !== undefined && !m.deletedAt);
    if (!timeLabel && !editBadge && !showDelivery) return null;

    return (
      <div
        className={`mt-1 flex items-center justify-end gap-1.5 text-[10px] ${
          lightTone ? 'text-teal-100' : 'text-slate-400 dark:text-slate-400'
        }`}
      >
        {editBadge && (
          <span
            title={editBadge.tooltip}
            className={
              editBadge.isLateEdit
                ? lightTone
                  ? 'font-semibold text-amber-200'
                  : 'font-semibold text-teal-700 dark:text-teal-300'
                : 'italic opacity-85'
            }
          >
            {editBadge.label}
          </span>
        )}
        {timeLabel && <span className="tabular-nums">{timeLabel}</span>}
        {showDelivery && (
          <DeliveryPulseIndicator
            stage={getDeliveryStage(m)}
            onTealBubble={lightTone}
            showLabel={isLastOutgoing}
          />
        )}
      </div>
    );
  };

  const renderMessage = (
    m: ChatMessage,
    idx: number,
    friend: Friend,
    isLastOutgoing: boolean,
    isMobileOverlay: boolean,
  ) => {
    const msgKey = String(m.id ?? idx);
    const refKey = `${isMobileOverlay ? 'm' : 'd'}:${msgKey}`;
    const registerRowRef = (el: HTMLDivElement | null) => {
      if (el) {
        messageRowRefs.current.set(refKey, el);
      } else {
        messageRowRefs.current.delete(refKey);
      }
    };
    const isHighlighted = highlightedMsgKey === msgKey;

    if (m.type === 'remind') {
      const video = videos.find((v) => v.id === m.vid);
      const timeLabel = formatMessageTime(m.createdAt);
      return (
        <div
          key={msgKey}
          className="text-xs text-slate-500 dark:text-slate-400 text-center my-2 px-3"
        >
          <span>
            {m.me ? 'Reminder sent' : `${friend.name.split(' ')[0]} sent a reminder`} for “
            {video?.title || 'procedure'}”.
            {!friend.online && m.me && ' They will get it as a notification.'}
          </span>
          {timeLabel && (
            <span className="ml-1.5 text-[10px] text-slate-400 tabular-nums">
              {timeLabel}
            </span>
          )}
        </div>
      );
    }

    if (m.deletedAt) {
      return (
        <SwipeableMessageRow
          key={msgKey}
          isMe={m.me}
          highlighted={isHighlighted}
          disableSwipe
          rowRef={registerRowRef}
          onReply={() => {}}
          onOpenActions={() => setActionSheetMsgKey(msgKey)}
        >
          <div className="max-w-[80%] w-fit px-3.5 py-2 rounded-2xl border border-dashed border-teal-900/15 dark:border-teal-300/20 bg-white/70 dark:bg-[#0e2230]/80 text-xs italic text-slate-500 dark:text-slate-400">
            <div>This message was deleted</div>
            {renderMessageMeta(m, false, false)}
          </div>
        </SwipeableMessageRow>
      );
    }

    const renderReactions = () =>
      m.reactions &&
      m.reactions.length > 0 &&
      m.id !== undefined &&
      onToggleReaction ? (
        <MessageReactionBar
          reactions={m.reactions}
          currentUserId={currentUserId}
          alignRight={m.me}
          onToggleReaction={(emoji) => {
            void triggerHaptic('light');
            void onToggleReaction(friend.name, m.id!, emoji);
          }}
        />
      ) : null;

    if (m.type === 'text') {
      const replyAuthor = m.replyTo
        ? resolveReplyAuthorLabel(m.replyTo, friend)
        : '';

      return (
        <SwipeableMessageRow
          key={msgKey}
          isMe={m.me}
          highlighted={isHighlighted}
          rowRef={registerRowRef}
          onReply={() => handleStartReply(m, friend)}
          onOpenActions={() => setActionSheetMsgKey(msgKey)}
        >
          <div
            className={`max-w-[82%] flex flex-col ${
              m.me ? 'items-end' : 'items-start'
            }`}
          >
            <div
              className={`w-fit px-3.5 py-2.5 rounded-2xl text-sm ${
                m.me
                  ? 'bg-teal-600 text-white rounded-br-xs'
                  : 'bg-white/95 dark:bg-[#122b3d] border border-teal-900/10 dark:border-teal-300/15 text-slate-900 dark:text-slate-100 rounded-bl-xs'
              }`}
            >
              {m.replyTo && (
                <button
                  type="button"
                  onClick={() =>
                    handleJumpToQuotedMessage(m.replyTo!, isMobileOverlay)
                  }
                  className={`w-full text-left rounded-xl px-2.5 py-1.5 mb-2 transition-colors border ${
                    m.me
                      ? 'bg-teal-700/55 hover:bg-teal-700/75 border-white/15 text-teal-50'
                      : 'bg-teal-50/75 dark:bg-[#0b1d2a] hover:bg-teal-100/70 dark:hover:bg-[#153145] border-teal-900/10 dark:border-teal-300/15 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <div
                    className={`flex items-center gap-1 text-[11px] font-bold truncate ${
                      m.me ? 'text-teal-100' : 'text-teal-700 dark:text-teal-300'
                    }`}
                  >
                    <Reply className="w-3 h-3 shrink-0" />
                    <span className="truncate">{replyAuthor}</span>
                  </div>
                  <div
                    className={`text-xs line-clamp-2 mt-0.5 break-words ${
                      m.me ? 'text-white/90' : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {m.replyTo.text}
                  </div>
                </button>
              )}
              <div className="whitespace-pre-wrap break-words">{m.text}</div>
              {renderMessageMeta(m, isLastOutgoing, m.me)}
            </div>
            {renderReactions()}
          </div>
        </SwipeableMessageRow>
      );
    }

    if (m.type === 'voice') {
      const replyAuthor = m.replyTo
        ? resolveReplyAuthorLabel(m.replyTo, friend)
        : '';
      const audioKey = `${isMobileOverlay ? 'm' : 'd'}:${msgKey}`;
      const isTranscribing = Boolean(
        m.id !== undefined && transcribingMsgIds?.has(m.id),
      );

      return (
        <SwipeableMessageRow
          key={msgKey}
          isMe={m.me}
          highlighted={isHighlighted}
          rowRef={registerRowRef}
          onReply={() => handleStartReply(m, friend)}
          onOpenActions={() => setActionSheetMsgKey(msgKey)}
        >
          <div
            className={`max-w-[86%] flex flex-col ${
              m.me ? 'items-end' : 'items-start'
            }`}
          >
            <div
              className={`w-fit max-w-full px-3 py-2.5 rounded-2xl text-sm ${
                m.me
                  ? 'bg-teal-600 text-white rounded-br-xs'
                  : 'bg-white/95 dark:bg-[#122b3d] border border-teal-900/10 dark:border-teal-300/15 text-slate-900 dark:text-slate-100 rounded-bl-xs'
              }`}
            >
              {m.replyTo && (
                <button
                  type="button"
                  onClick={() =>
                    handleJumpToQuotedMessage(m.replyTo!, isMobileOverlay)
                  }
                  className={`w-full text-left rounded-xl px-2.5 py-1.5 mb-2 transition-colors border ${
                    m.me
                      ? 'bg-teal-700/55 hover:bg-teal-700/75 border-white/15 text-teal-50'
                      : 'bg-teal-50/75 dark:bg-[#0b1d2a] hover:bg-teal-100/70 dark:hover:bg-[#153145] border-teal-900/10 dark:border-teal-300/15 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <div
                    className={`flex items-center gap-1 text-[11px] font-bold truncate ${
                      m.me ? 'text-teal-100' : 'text-teal-700 dark:text-teal-300'
                    }`}
                  >
                    <Reply className="w-3 h-3 shrink-0" />
                    <span className="truncate">{replyAuthor}</span>
                  </div>
                  <div
                    className={`text-xs line-clamp-2 mt-0.5 break-words ${
                      m.me ? 'text-white/90' : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {m.replyTo.text}
                  </div>
                </button>
              )}

              <VoiceNoteBubblePlayer
                message={m}
                audioKey={audioKey}
                activeAudioKey={activeAudioKey}
                onActivateAudio={setActiveAudioKey}
                onMarkPlayed={
                  onMarkVoicePlayed
                    ? (messageId) => onMarkVoicePlayed(friend.name, messageId)
                    : undefined
                }
                onTranscribe={
                  onTranscribeVoiceNote && m.id !== undefined
                    ? () => onTranscribeVoiceNote(friend.name, m.id!)
                    : undefined
                }
                transcribing={isTranscribing}
              />

              {renderMessageMeta(m, isLastOutgoing, m.me)}
            </div>
            {renderReactions()}
          </div>
        </SwipeableMessageRow>
      );
    }

    if (m.type === 'post') {
      const post = posts.find((p) => p.id === m.pid);
      return (
        <SwipeableMessageRow
          key={msgKey}
          isMe={m.me}
          highlighted={isHighlighted}
          rowRef={registerRowRef}
          onReply={() => handleStartReply(m, friend)}
          onOpenActions={() => setActionSheetMsgKey(msgKey)}
        >
          <div
            className={`max-w-[85%] flex flex-col ${
              m.me ? 'items-end' : 'items-start'
            }`}
          >
            <div className="w-fit border border-teal-500/60 dark:border-teal-400/35 bg-teal-50 dark:bg-[#11293a] rounded-2xl p-3">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Shared a reel
              </div>
              <div className="font-semibold text-sm text-slate-900 dark:text-slate-100 mt-0.5">
                {post?.caption ||
                  (post?.kind === 'practice' ? 'Practice result' : 'Reel')}
              </div>
              {post && (
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  by {post.by}
                </div>
              )}
              {renderMessageMeta(m, isLastOutgoing, false)}
            </div>
            {renderReactions()}
          </div>
        </SwipeableMessageRow>
      );
    }

    const video = videos.find((v) => v.id === m.vid);
    const inviteBusy = Boolean(m.id && busyChatMsgIds?.has(m.id));
    return (
      <SwipeableMessageRow
        key={msgKey}
        isMe={m.me}
        highlighted={isHighlighted}
        rowRef={registerRowRef}
        onReply={() => handleStartReply(m, friend)}
        onOpenActions={() => setActionSheetMsgKey(msgKey)}
      >
        <div
          className={`max-w-[86%] flex flex-col ${
            m.me ? 'items-end' : 'items-start'
          }`}
        >
          <div className="w-fit border border-teal-500/60 dark:border-teal-400/35 bg-teal-50 dark:bg-[#11293a] rounded-2xl p-3.5">
            <div className="text-xs font-medium text-teal-800 dark:text-teal-300">
              Study session
            </div>
            <div className="font-bold text-sm text-slate-900 dark:text-slate-100 mt-0.5">
              {video?.title || 'Procedure study'}
            </div>
            <div className="text-xs text-slate-700 dark:text-slate-300 mt-0.5">
              {m.when}
            </div>
            {m.note && (
              <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                {m.note}
              </div>
            )}
            <div
              className={`text-xs font-bold mt-2 ${
                m.status === 'accepted'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {m.status === 'accepted'
                ? 'Accepted'
                : m.me
                ? `Waiting for ${friend.name.split(' ')[0]}`
                : 'Invitation for you'}
            </div>
            {!m.me && m.status === 'pending' && m.id && onAcceptInvite && (
              <div className="mt-2">
                <button
                  type="button"
                  disabled={inviteBusy}
                  onClick={() => onAcceptInvite(friend.name, m.id!)}
                  className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold min-h-[34px]"
                >
                  {inviteBusy ? 'Accepting…' : 'Accept invite'}
                </button>
              </div>
            )}
            {m.me && m.status === 'pending' && (
              <div className="mt-1">
                <button
                  type="button"
                  onClick={() => onSendReminder(friend.name, idx)}
                  className="text-xs font-semibold text-teal-700 dark:text-teal-300 hover:text-teal-800 py-1"
                >
                  Send a reminder
                </button>
                {!friend.online && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    They are offline. They will see this as a notification if
                    notifications are on.
                  </div>
                )}
              </div>
            )}
            {renderMessageMeta(m, isLastOutgoing, false)}
          </div>
          {renderReactions()}
        </div>
      </SwipeableMessageRow>
    );
  };

  const renderChatPanel = (friend: Friend, isMobileOverlay: boolean) => {
    const friendActivity = friend.id ? friendActivities[friend.id] : undefined;
    const isFriendOnline = Boolean(friend.online || friendActivity);

    return (
      <div
        className={
          isMobileOverlay
            ? 'fixed inset-0 z-30 bg-[#edf6f7] dark:bg-[#081722] flex flex-col'
            : 'social-surface border rounded-2xl flex flex-col h-[560px] overflow-hidden'
        }
      >
        <div className="bg-white/75 dark:bg-[#0c202e]/90 border-b border-teal-900/10 dark:border-teal-300/15 px-4 py-2.5 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onSelectChat(null)}
            className={`${
              isMobileOverlay ? 'inline-flex' : 'lg:hidden inline-flex'
            } items-center gap-1 text-sm font-semibold text-teal-700 dark:text-teal-300 min-h-[40px]`}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenProfile(friend.name, friend.id)}
            className="min-w-0 flex-1 lg:flex-initial flex items-center gap-2.5 text-left group"
          >
            <UserAvatar
              name={friend.name}
              userId={friend.id}
              avatarUrl={friend.avatarUrl}
              sizeClass="w-9 h-9 text-xs"
            >
              {(isFriendOnline || friend.lastSeen) && (
                <span
                  title={isFriendOnline ? 'Online' : 'Offline'}
                  className={`absolute right-0 bottom-0 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-[#0c202e] ${
                    isFriendOnline ? 'bg-emerald-500' : 'bg-slate-400'
                  }`}
                />
              )}
            </UserAvatar>
            <div className="min-w-0">
              <div className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 truncate group-hover:text-teal-700 dark:group-hover:text-teal-300 group-hover:underline">
                {friend.name}
              </div>
              {friendActivity ? (
                <div
                  className={`text-xs truncate flex items-center gap-1.5 font-semibold ${
                    friendActivity.kind === 'recording'
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-teal-600 dark:text-teal-300'
                  }`}
                >
                  {friendActivity.kind === 'recording' ? (
                    <Mic className="w-3 h-3 shrink-0 animate-pulse" />
                  ) : (
                    <TypingDots />
                  )}
                  <span className="truncate">
                    {getActivityStatusLabel(friendActivity.kind, 'header')}
                  </span>
                </div>
              ) : isFriendOnline || friend.lastSeen || friend.role ? (
                <div
                  className={`text-xs truncate ${
                    isFriendOnline
                      ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {isFriendOnline
                    ? 'Online'
                    : friend.lastSeen
                    ? `Last seen ${friend.lastSeen}`
                    : friend.role}
                </div>
              ) : null}
            </div>
          </button>

        <button
          type="button"
          onClick={onOpenStudyInvite}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 dark:text-teal-200 bg-teal-600/10 dark:bg-teal-400/15 hover:bg-teal-600/15 dark:hover:bg-teal-400/25 px-3 py-2 rounded-xl min-h-[40px] shrink-0 transition-colors"
        >
          <CalendarPlus className="w-4 h-4" />
          <span>Study invite</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 space-y-2.5 bg-teal-950/[0.025] dark:bg-[#071520]/55">
        {chatError && (
          <div className="rounded-xl border border-red-200 dark:border-red-400/30 bg-red-50/80 dark:bg-red-950/40 p-3 text-xs text-red-800 dark:text-red-200 flex items-center justify-between gap-2">
            <span>{chatError}</span>
            {onRetryChat && (
              <button
                type="button"
                onClick={() => onRetryChat(friend.name)}
                className="font-semibold text-teal-700 dark:text-teal-300 hover:underline shrink-0"
              >
                Retry
              </button>
            )}
          </div>
        )}

        {chatLoading && activeMessages.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-8">
            Loading messages…
          </p>
        ) : activeMessages.length > 0 ? (
          activeMessages.map((m, i) =>
            renderMessage(m, i, friend, i === lastOutgoingIdx, isMobileOverlay),
          )
        ) : !chatError ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-8">
            Say hello, or invite them to study together.
          </p>
        ) : null}
        {friendActivity && (
          <div
            className="flex justify-start"
            role="status"
            aria-live="polite"
          >
            <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-xs bg-white/95 dark:bg-[#122b3d] border border-teal-900/10 dark:border-teal-300/15 px-3.5 py-2.5 shadow-2xs">
              {friendActivity.kind === 'recording' ? (
                <Mic className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400 animate-pulse shrink-0" />
              ) : (
                <TypingDots />
              )}
              <span className="text-xs font-medium text-slate-600 dark:text-slate-200">
                {getActivityStatusLabel(
                  friendActivity.kind,
                  'bubble',
                  friend.name.split(' ')[0],
                )}
              </span>
            </div>
          </div>
        )}
        <div
          ref={isMobileOverlay ? mobileMessagesEndRef : desktopMessagesEndRef}
        />
      </div>

      {editingTarget ? (
        <div className="bg-white/75 dark:bg-[#0b1d2a]/90 border-t border-teal-900/10 dark:border-teal-300/15 px-3 pt-2.5 pb-1 shrink-0">
          <div className="social-surface-subtle border rounded-xl px-3 py-2 flex items-center gap-2.5">
            <Pencil className="w-4 h-4 text-teal-600 dark:text-teal-300 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-xs font-bold text-teal-700 dark:text-teal-300">
                <span>Editing message</span>
                <span className="font-normal text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {isBeyondQuickEditWindow(editingTarget.createdAt)
                    ? 'Over 5 min · will show Edited'
                    : 'Within 5 min · no Edited label'}
                </span>
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 truncate mt-0.5">
                {editingTarget.originalText}
              </div>
            </div>
            <button
              type="button"
              onClick={handleCancelEdit}
              aria-label="Cancel editing"
              className="w-8 h-8 rounded-lg hover:bg-teal-900/10 dark:hover:bg-teal-300/15 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 flex items-center justify-center shrink-0 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : replyTarget ? (
        <div className="bg-white/70 dark:bg-[#0b1d2a]/90 border-t border-teal-900/10 dark:border-teal-300/15 px-3 pt-2.5 pb-1 shrink-0">
          <div className="social-surface-subtle border rounded-xl px-3 py-2 flex items-center gap-2.5">
            <Reply className="w-4 h-4 text-teal-600 dark:text-teal-300 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-teal-700 dark:text-teal-300 truncate">
                Replying to {resolveReplyAuthorLabel(replyTarget, friend)}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 truncate mt-0.5">
                {replyTarget.text}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setReplyTarget(null);
                if (draftMsg.trim() && !recordingVoice) {
                  signalDraftActivity(activeChat, draftMsg, false, false);
                }
              }}
              aria-label="Cancel reply"
              className="w-8 h-8 rounded-lg hover:bg-teal-900/10 dark:hover:bg-teal-300/15 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 flex items-center justify-center shrink-0 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : null}

      {recordingVoice && !editingTarget && onSendVoiceNote ? (
        <VoiceNoteRecorderBar
          sending={chatSending}
          onCancel={() => setRecordingVoice(false)}
          onSend={handleSendVoice}
        />
      ) : (
        <form
          onSubmit={handleSend}
          className="bg-white/80 dark:bg-[#0c202e]/95 border-t border-teal-900/10 dark:border-teal-300/15 p-3 flex items-center gap-2 shrink-0"
        >
          <input
            ref={isMobileOverlay ? mobileInputRef : desktopInputRef}
            type="text"
            value={draftMsg}
            onChange={(e) => {
              const nextVal = e.target.value;
              setDraftMsg(nextVal);
              signalDraftActivity(
                activeChat,
                nextVal,
                Boolean(replyTarget),
                Boolean(editingTarget),
              );
            }}
            onBlur={() => {
              if (!recordingVoice) {
                stopTypingBroadcast(activeChat);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                if (editingTarget) {
                  e.preventDefault();
                  handleCancelEdit();
                } else if (replyTarget) {
                  e.preventDefault();
                  setReplyTarget(null);
                  if (draftMsg.trim() && !recordingVoice) {
                    signalDraftActivity(activeChat, draftMsg, false, false);
                  }
                }
              }
            }}
            disabled={chatSending || savingEdit}
            placeholder={
              editingTarget
                ? 'Update your message…'
                : replyTarget
                ? `Reply to ${resolveReplyAuthorLabel(replyTarget, friend)}…`
                : 'Message'
            }
            className="flex-1 border border-teal-900/15 dark:border-teal-300/20 bg-white/90 dark:bg-[#091924] text-slate-900 dark:text-slate-100 rounded-xl px-3.5 py-2.5 min-h-[44px] text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:opacity-60"
          />

          {!editingTarget && !draftMsg.trim() && onSendVoiceNote ? (
            <button
              type="button"
              disabled={chatSending}
              onClick={() => {
                void triggerHaptic('light');
                setActiveAudioKey(null);
                setRecordingVoice(true);
              }}
              aria-label="Record voice note"
              title="Record a voice note (up to 5 minutes)"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white font-semibold text-sm min-h-[44px] shrink-0 transition-colors"
            >
              <Mic className="w-4 h-4" />
              <span className="hidden sm:inline">Voice</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={chatSending || savingEdit || !draftMsg.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white font-semibold text-sm min-h-[44px] transition-colors"
            >
              {editingTarget ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>{savingEdit ? 'Saving…' : 'Save'}</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>{chatSending ? 'Sending…' : 'Send'}</span>
                </>
              )}
            </button>
          )}
        </form>
      )}
    </div>
    );
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left column: Add friend + Friends list */}
      <div className="lg:col-span-5 space-y-5">
        {isAdministrativeAccount ? (
          <div className="social-surface border rounded-2xl p-4 space-y-1.5">
            <div className="text-xs font-bold uppercase tracking-wider text-teal-800/80 dark:text-teal-300/85">
              Account privacy active
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Administrative accounts are private across Diadikasia and do not
              appear in member directories or send and receive friend requests.
            </p>
          </div>
        ) : (
        <div className="social-surface border rounded-2xl p-4">
          <label
            htmlFor="friend-search"
            className="block text-xs font-bold uppercase tracking-wider text-teal-900/75 dark:text-teal-200/85 mb-2"
          >
            Add a friend
          </label>
          <input
            id="friend-search"
            type="text"
            value={friendQuery}
            onChange={(e) => setFriendQuery(e.target.value)}
            placeholder="Search by name"
            className="w-full border border-teal-900/15 dark:border-teal-300/20 bg-white/85 dark:bg-[#091924] text-slate-900 dark:text-slate-100 rounded-xl px-3.5 py-2.5 min-h-[44px] text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
          />

          {q && (
            <div className="mt-3 space-y-2">
              {discoverLoading ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Searching people…
                </p>
              ) : discoverError ? (
                <div className="rounded-xl border border-red-200 dark:border-red-400/30 bg-red-50/70 dark:bg-red-950/40 p-2.5 text-xs text-red-800 dark:text-red-200 flex items-center justify-between gap-2">
                  <span>{discoverError}</span>
                  {onRetryDiscover && (
                    <button
                      type="button"
                      onClick={onRetryDiscover}
                      className="font-semibold text-teal-700 dark:text-teal-300 hover:underline shrink-0"
                    >
                      Retry
                    </button>
                  )}
                </div>
              ) : searchResults.length > 0 ? (
                searchResults.map((person) => {
                  const outgoingReq = outgoingRequests.find((r) =>
                    person.id ? r.userId === person.id : r.name === person.name,
                  );
                  const incomingReq = incomingRequests.find((r) =>
                    person.id ? r.userId === person.id : r.name === person.name,
                  );
                  const isSent =
                    Boolean(outgoingReq) || sentRequests.includes(person.name);
                  const isBusy = Boolean(
                    (person.id && busyIds?.has(`add:${person.id}`)) ||
                      (outgoingReq && busyIds?.has(`req:${outgoingReq.id}`)) ||
                      (incomingReq && busyIds?.has(`req:${incomingReq.id}`)),
                  );

                  return (
                    <div
                      key={person.id || person.name}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-xl social-surface-subtle border"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenProfile(person.name, person.id)}
                        className="min-w-0 flex items-center gap-2.5 text-left group"
                      >
                        <UserAvatar
                          name={person.name}
                          userId={person.id}
                          avatarUrl={person.avatarUrl}
                          sizeClass="w-10 h-10 text-xs"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate group-hover:text-teal-700 dark:group-hover:text-teal-300 group-hover:underline">
                            {person.name}
                          </div>
                          {person.role && (
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {person.role}
                            </div>
                          )}
                        </div>
                      </button>

                      {incomingReq && onAcceptRequest && onDeclineRequest ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onAcceptRequest(incomingReq.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold min-h-[34px]"
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onDeclineRequest(incomingReq.id)}
                            className="px-2.5 py-1.5 rounded-lg border border-teal-900/15 dark:border-teal-300/20 bg-white/80 dark:bg-[#0e2433] hover:bg-white dark:hover:bg-[#143246] disabled:opacity-60 text-slate-700 dark:text-slate-200 text-xs font-semibold min-h-[34px]"
                          >
                            Decline
                          </button>
                        </div>
                      ) : isSent ? (
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            Requested
                          </span>
                          {outgoingReq && onCancelRequest && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => onCancelRequest(outgoingReq.id)}
                              className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-red-700 dark:hover:text-red-300 disabled:opacity-60"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onAddFriend(person.name, person)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold min-h-[36px] shrink-0"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>{isBusy ? 'Sending…' : 'Add friend'}</span>
                        </button>
                      )}
                    </div>
                  );
                })
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No one found. Invite them with a link below.
                </p>
              )}
            </div>
          )}

          {outgoingRequests.length > 0 && (
            <div className="mt-3 pt-3 border-t border-teal-900/10 dark:border-teal-300/15 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-teal-900/70 dark:text-teal-200/80">
                Sent requests ({outgoingRequests.length})
              </div>
              {outgoingRequests.map((req) => {
                const isBusy = Boolean(busyIds?.has(`req:${req.id}`));
                return (
                  <div
                    key={req.id}
                    className="flex items-center justify-between gap-2 p-2 rounded-xl social-surface-subtle border"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProfile(req.name, req.userId)}
                      className="min-w-0 flex items-center gap-2.5 text-left group"
                    >
                      <UserAvatar
                        name={req.name}
                        userId={req.userId}
                        avatarUrl={req.avatarUrl}
                        sizeClass="w-9 h-9 text-xs"
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-xs text-slate-900 dark:text-slate-100 truncate group-hover:text-teal-700 dark:group-hover:text-teal-300 group-hover:underline">
                          {req.name}
                        </div>
                        {req.role && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {req.role}
                          </div>
                        )}
                      </div>
                    </button>
                    {onCancelRequest && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onCancelRequest(req.id)}
                        className="px-2.5 py-1 rounded-lg border border-teal-900/15 dark:border-teal-300/20 bg-white/80 dark:bg-[#0e2433] hover:bg-white dark:hover:bg-[#143246] disabled:opacity-60 text-xs font-semibold text-slate-700 dark:text-slate-200 shrink-0"
                      >
                        {isBusy ? 'Cancelling…' : 'Cancel'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={onCopyInviteLink}
            className="mt-3 w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-teal-900/15 dark:border-teal-300/20 bg-white/75 dark:bg-[#0d2433]/80 hover:bg-white dark:hover:bg-[#133245] text-sm font-semibold text-slate-800 dark:text-slate-100 min-h-[44px] transition-colors"
          >
            <Link2 className="w-4 h-4 text-teal-700 dark:text-teal-300" />
            <span>Invite someone who isn’t on Diadikasia</span>
          </button>
        </div>
        )}

        {incomingRequests.length > 0 && (
          <div className="social-surface border rounded-2xl p-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-teal-900/75 dark:text-teal-200/85 mb-2.5">
              Friend requests ({incomingRequests.length})
            </h2>
            <div className="space-y-2">
              {incomingRequests.map((req) => {
                const isBusy = Boolean(busyIds?.has(`req:${req.id}`));
                return (
                  <div
                    key={req.id}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-xl social-surface-subtle border"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProfile(req.name, req.userId)}
                      className="min-w-0 flex items-center gap-2.5 text-left group"
                    >
                      <UserAvatar
                        name={req.name}
                        userId={req.userId}
                        avatarUrl={req.avatarUrl}
                        sizeClass="w-10 h-10 text-xs"
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate group-hover:text-teal-700 dark:group-hover:text-teal-300 group-hover:underline">
                          {req.name}
                        </div>
                        {req.role && (
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {req.role}
                          </div>
                        )}
                      </div>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {onAcceptRequest && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onAcceptRequest(req.id)}
                          className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold min-h-[36px]"
                        >
                          Accept
                        </button>
                      )}
                      {onDeclineRequest && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onDeclineRequest(req.id)}
                          className="px-3 py-1.5 rounded-lg border border-teal-900/15 dark:border-teal-300/20 bg-white/80 dark:bg-[#0e2433] hover:bg-white dark:hover:bg-[#143246] disabled:opacity-60 text-slate-800 dark:text-slate-200 text-xs font-semibold min-h-[36px]"
                        >
                          Decline
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-teal-900/80 dark:text-teal-200/85 mb-2.5 px-0.5">
            Friends ({friends.length})
          </h2>
          {loading ? (
            <div className="space-y-2.5">
              {[0, 1].map((idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-3 p-3.5 rounded-2xl border social-surface animate-pulse"
                >
                  <div className="w-11 h-11 rounded-full bg-teal-900/10 dark:bg-teal-300/15 shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-32 bg-teal-900/10 dark:bg-teal-300/15 rounded" />
                    <div className="h-3 w-24 bg-teal-900/10 dark:bg-teal-300/15 rounded" />
                  </div>
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="social-surface border border-red-300/60 dark:border-red-400/30 rounded-2xl p-4">
              <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                Unable to load friends
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                {error}
              </p>
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="mt-3 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold text-xs min-h-[38px]"
                >
                  Retry
                </button>
              )}
            </div>
          ) : friends.length === 0 ? (
            <div className="social-surface border rounded-2xl p-4 text-xs text-slate-600 dark:text-slate-300">
              No confirmed friends yet. Search by name above or share an invite
              link to connect.
            </div>
          ) : (
            <div className="space-y-2.5">
              {sortedFriends.map((friend) => {
                const list = chats[friend.name] || [];
                const lastMsg = list[list.length - 1];
                const unread = unreadCounts[friend.name] || 0;
                const isSelected = activeChat === friend.name;
                const friendActivity = friend.id
                  ? friendActivities[friend.id]
                  : undefined;
                const isFriendOnline = Boolean(friend.online || friendActivity);

                const preview = !lastMsg
                  ? 'No messages yet'
                  : lastMsg.deletedAt
                  ? 'This message was deleted'
                  : lastMsg.type === 'voice'
                  ? `Voice note · ${formatVoiceDuration(lastMsg.durationSec)}`
                  : lastMsg.type === 'invite'
                  ? 'Study invite'
                  : lastMsg.type === 'post'
                  ? 'Shared a reel'
                  : lastMsg.type === 'remind'
                  ? 'Reminder'
                  : lastMsg.text;

                const lastTime = formatMessageTime(lastMsg?.createdAt);

                return (
                  <button
                    key={friend.id || friend.name}
                    type="button"
                    onClick={() => onSelectChat(friend.name)}
                    className={`w-full flex items-center gap-3 p-3.5 rounded-2xl border text-left transition-all ${
                      isSelected
                        ? 'bg-teal-600/12 dark:bg-teal-400/16 border-teal-600/55 dark:border-teal-400/50 backdrop-blur-md shadow-xs'
                        : 'social-surface hover:border-teal-700/30 dark:hover:border-teal-300/30'
                    }`}
                  >
                    <UserAvatar
                      name={friend.name}
                      userId={friend.id}
                      avatarUrl={friend.avatarUrl}
                      sizeClass="w-11 h-11 text-sm"
                    >
                      {(isFriendOnline || friend.lastSeen) && (
                        <span
                          title={isFriendOnline ? 'Online' : 'Offline'}
                          className={`absolute right-0 bottom-0 w-3 h-3 rounded-full border-2 border-white dark:border-[#0d212f] ${
                            isFriendOnline ? 'bg-emerald-500' : 'bg-slate-400'
                          }`}
                        />
                      )}
                    </UserAvatar>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                          {friend.name}
                        </div>
                        {lastTime && (
                          <span
                            className={`text-[10px] shrink-0 tabular-nums ${
                              unread > 0
                                ? 'font-bold text-teal-700 dark:text-teal-300'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {lastTime}
                          </span>
                        )}
                      </div>
                      {(isFriendOnline || friend.lastSeen || friend.role) && (
                        <div
                          className={`text-xs ${
                            isFriendOnline
                              ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {isFriendOnline
                            ? 'Online'
                            : friend.lastSeen
                            ? `Last seen ${friend.lastSeen}`
                            : friend.role}
                        </div>
                      )}
                      {friendActivity ? (
                        <div
                          className={`flex items-center gap-1.5 text-xs mt-0.5 font-semibold ${
                            friendActivity.kind === 'recording'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-teal-700 dark:text-teal-300'
                          }`}
                        >
                          {friendActivity.kind === 'recording' ? (
                            <Mic className="w-3 h-3 shrink-0 animate-pulse" />
                          ) : (
                            <TypingDots />
                          )}
                          <span className="truncate">
                            {getActivityStatusLabel(
                              friendActivity.kind,
                              'list',
                            )}
                          </span>
                        </div>
                      ) : (
                        <div
                          className={`flex items-center gap-1.5 text-xs mt-0.5 ${
                            lastMsg?.deletedAt
                              ? 'italic text-slate-500 dark:text-slate-400'
                              : unread > 0
                              ? 'font-semibold text-slate-900 dark:text-slate-100'
                              : 'text-slate-600 dark:text-slate-300/85'
                          }`}
                        >
                          {lastMsg &&
                            lastMsg.me &&
                            !lastMsg.deletedAt &&
                            lastMsg.id !== undefined && (
                              <DeliveryPulseIndicator
                                stage={getDeliveryStage(lastMsg)}
                              />
                            )}
                          <span className="truncate">{preview}</span>
                        </div>
                      )}
                    </div>
                    {unread > 0 && (
                      <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-rose-600 text-white text-[11px] font-bold flex items-center justify-center tabular-nums">
                        {unread}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right column on Desktop: Inline Chat */}
      <div className="hidden lg:block lg:col-span-7">
        {selectedFriend ? (
          renderChatPanel(selectedFriend, false)
        ) : (
          <div className="social-surface border border-dashed rounded-2xl p-10 text-center h-[560px] flex flex-col items-center justify-center">
            <div className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
              Select a friend to message or schedule a study session
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5 max-w-sm">
              You can send procedure study invites, reminders, and share
              community reels directly with friends.
            </p>
          </div>
        )}
      </div>

      {/* Mobile full-screen chat overlay */}
      {selectedFriend && (
        <div className="lg:hidden">{renderChatPanel(selectedFriend, true)}</div>
      )}

      {/* Long-press / context-menu message action sheet */}
      {selectedFriend && actionSheetMsg && (
        <ChatMessageActionSheet
          message={actionSheetMsg}
          friend={selectedFriend}
          currentUserId={currentUserId}
          previewText={getMessagePreviewText(actionSheetMsg)}
          onClose={() => setActionSheetMsgKey(null)}
          onReact={(emoji) => {
            if (actionSheetMsg.id !== undefined && onToggleReaction) {
              void triggerHaptic('light');
              void onToggleReaction(selectedFriend.name, actionSheetMsg.id, emoji);
            }
          }}
          onReply={() => handleStartReply(actionSheetMsg, selectedFriend)}
          onEdit={() => handleStartEdit(actionSheetMsg)}
          onCopy={() => {
            if (actionSheetMsg.deletedAt) return;
            if (actionSheetMsg.type === 'text') {
              onCopyMessageText?.(actionSheetMsg.text);
            } else if (
              actionSheetMsg.type === 'voice' &&
              actionSheetMsg.transcript
            ) {
              onCopyMessageText?.(actionSheetMsg.transcript);
            }
          }}
          onDelete={() => {
            if (actionSheetMsg.id !== undefined && onDeleteMessage) {
              void onDeleteMessage(selectedFriend.name, actionSheetMsg.id);
            }
          }}
        />
      )}
    </div>
  );
};
