import React, { useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Info,
  Pencil,
  Reply,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ChatMessage,
  ChatMessageReaction,
  ChatReactionEmoji,
  Friend,
} from '../types';
import {
  CHAT_QUICK_EDIT_WINDOW_MS,
  CHAT_REACTION_OPTIONS,
} from '../services/chat';

export type DeliveryStage = 'sent' | 'reached' | 'viewed' | 'listened';

export function getDeliveryStage(message: ChatMessage): DeliveryStage {
  if (message.type === 'voice' && message.playedAt) return 'listened';
  if (message.readAt) return 'viewed';
  if (message.deliveredAt) return 'reached';
  return 'sent';
}

export function getDeliveryStageLabel(stage: DeliveryStage): string {
  if (stage === 'listened') return 'Listened';
  if (stage === 'viewed') return 'Viewed';
  if (stage === 'reached') return 'Reached';
  return 'Sent';
}

export function formatShortClock(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDetailedTimestamp(iso?: string | null): string {
  if (!iso) return 'Pending';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Pending';
  const now = new Date();
  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  const timeStr = date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
  if (isSameDay) return `Today, ${timeStr}`;
  const dayStr = date.toLocaleDateString([], {
    day: 'numeric',
    month: 'short',
  });
  return `${dayStr}, ${timeStr}`;
}

export interface EditBadgeInfo {
  label: string;
  isLateEdit: boolean;
  tooltip: string;
}

/**
 * Hides the "Edited" label for quick typo fixes made within 5 minutes of
 * sending, and displays "Edited · HH:MM" for edits made 5 minutes or later.
 */
export function getEditBadgeInfo(message: ChatMessage): EditBadgeInfo | null {
  if (!message.editedAt || message.deletedAt) return null;
  const createdMs = message.createdAt ? Date.parse(message.createdAt) : NaN;
  const editedMs = Date.parse(message.editedAt);
  const diffMs =
    !Number.isNaN(createdMs) && !Number.isNaN(editedMs)
      ? Math.max(0, editedMs - createdMs)
      : 0;
  const isLateEdit = diffMs >= CHAT_QUICK_EDIT_WINDOW_MS;
  if (!isLateEdit) return null;

  const editClock = formatShortClock(message.editedAt);
  return {
    label: editClock ? `Edited · ${editClock}` : 'Edited',
    isLateEdit: true,
    tooltip: `Edited after 5 minutes (${formatDetailedTimestamp(message.editedAt)})`,
  };
}

export function isBeyondQuickEditWindow(createdAt?: string): boolean {
  if (!createdAt) return false;
  const createdMs = Date.parse(createdAt);
  if (Number.isNaN(createdMs)) return false;
  return Date.now() - createdMs >= CHAT_QUICK_EDIT_WINDOW_MS;
}

/**
 * Diadikasia's signature clinical delivery indicator:
 * - Sent: single hollow signal ring
 * - Reached: concentric double signal ring (arrived on friend's device)
 * - Viewed: crisp mini ECG pulse wave (read in conversation)
 */
export const DeliveryPulseIndicator: React.FC<{
  stage: DeliveryStage;
  onTealBubble?: boolean;
  showLabel?: boolean;
}> = ({ stage, onTealBubble = false, showLabel = false }) => {
  const label = getDeliveryStageLabel(stage);

  const colorClass =
    stage === 'listened'
      ? onTealBubble
        ? 'text-emerald-200'
        : 'text-emerald-600 dark:text-emerald-300'
      : stage === 'viewed'
      ? onTealBubble
        ? 'text-cyan-200'
        : 'text-teal-600 dark:text-teal-300'
      : onTealBubble
      ? 'text-teal-100/90'
      : 'text-slate-400 dark:text-slate-400';

  return (
    <span
      title={label}
      aria-label={label}
      className={`inline-flex items-center gap-1 shrink-0 ${colorClass}`}
    >
      {stage === 'sent' && (
        <svg
          viewBox="0 0 14 14"
          className="w-3.5 h-3.5"
          fill="none"
          aria-hidden="true"
        >
          <circle
            cx="7"
            cy="7"
            r="3.2"
            stroke="currentColor"
            strokeWidth="1.5"
          />
        </svg>
      )}

      {stage === 'reached' && (
        <svg
          viewBox="0 0 14 14"
          className="w-3.5 h-3.5"
          fill="none"
          aria-hidden="true"
        >
          <circle
            cx="7"
            cy="7"
            r="5"
            stroke="currentColor"
            strokeWidth="1.35"
            opacity="0.82"
          />
          <circle cx="7" cy="7" r="2.1" fill="currentColor" />
        </svg>
      )}

      {stage === 'viewed' && (
        <svg
          viewBox="0 0 18 14"
          className="w-4 h-3.5"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M1 7.2H4.2L6.1 2.6L8.7 11.4L10.9 5.3L12.3 7.2H17"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}

      {stage === 'listened' && (
        <svg
          viewBox="0 0 18 14"
          className="w-4 h-3.5"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M3.5 9.2V7A5.5 5.5 0 0 1 14.5 7V9.2"
            stroke="currentColor"
            strokeWidth="1.55"
            strokeLinecap="round"
          />
          <rect
            x="2.2"
            y="8"
            width="2.6"
            height="4"
            rx="1.1"
            fill="currentColor"
          />
          <rect
            x="13.2"
            y="8"
            width="2.6"
            height="4"
            rx="1.1"
            fill="currentColor"
          />
        </svg>
      )}

      {showLabel && (
        <span className="font-semibold leading-none">{label}</span>
      )}
    </span>
  );
};

/**
 * Compact interactive reaction strip positioned neatly beneath a message bubble.
 */
export const MessageReactionBar: React.FC<{
  reactions: ChatMessageReaction[];
  currentUserId?: string;
  alignRight: boolean;
  onToggleReaction: (emoji: ChatReactionEmoji) => void;
}> = ({ reactions, currentUserId, alignRight, onToggleReaction }) => {
  if (!reactions || reactions.length === 0) return null;

  const grouped = new Map<
    ChatReactionEmoji,
    { emoji: ChatReactionEmoji; count: number; mine: boolean }
  >();

  for (const r of reactions) {
    const existing = grouped.get(r.emoji);
    const isMine = Boolean(currentUserId && r.userId === currentUserId);
    if (existing) {
      existing.count += 1;
      if (isMine) existing.mine = true;
    } else {
      grouped.set(r.emoji, { emoji: r.emoji, count: 1, mine: isMine });
    }
  }

  const items = Array.from(grouped.values());

  return (
    <div
      className={`flex items-center flex-wrap gap-1 mt-1 ${
        alignRight ? 'justify-end' : 'justify-start'
      }`}
    >
      {items.map((item) => (
        <button
          key={item.emoji}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleReaction(item.emoji);
          }}
          aria-pressed={item.mine}
          title={item.mine ? 'Tap to remove reaction' : 'Tap to react'}
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-xl border text-xs transition-transform active:scale-95 ${
            item.mine
              ? 'bg-teal-600/15 dark:bg-teal-400/20 border-teal-500/50 text-teal-900 dark:text-teal-100 font-semibold'
              : 'bg-white/95 dark:bg-[#102636] border-teal-900/12 dark:border-teal-300/18 text-slate-700 dark:text-slate-200'
          }`}
        >
          <span className="text-[13px] leading-none">{item.emoji}</span>
          {item.count > 1 && (
            <span className="text-[11px] tabular-nums leading-none">
              {item.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
};

interface ChatMessageActionSheetProps {
  message: ChatMessage;
  friend: Friend;
  currentUserId?: string;
  previewText: string;
  onClose: () => void;
  onReact: (emoji: ChatReactionEmoji) => void;
  onReply: () => void;
  onEdit: () => void;
  onCopy: () => void;
  onDelete: () => void;
}

export const ChatMessageActionSheet: React.FC<ChatMessageActionSheetProps> = ({
  message,
  friend,
  currentUserId,
  previewText,
  onClose,
  onReact,
  onReply,
  onEdit,
  onCopy,
  onDelete,
}) => {
  const [showInfo, setShowInfo] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isDeleted = Boolean(message.deletedAt);
  const canEdit = Boolean(
    message.me && message.type === 'text' && !isDeleted && message.id !== undefined,
  );
  const canDelete = Boolean(message.me && !isDeleted && message.id !== undefined);
  const canCopy = Boolean(
    !isDeleted &&
      ((message.type === 'text' && message.text.trim()) ||
        (message.type === 'voice' && Boolean(message.transcript?.trim()))),
  );
  const copyLabel =
    message.type === 'voice' ? 'Copy transcript' : 'Copy text';
  const canReact = Boolean(!isDeleted && message.id !== undefined);
  const myReaction =
    message.reactions?.find((r) => currentUserId && r.userId === currentUserId)
      ?.emoji ?? null;
  const editBadge = getEditBadgeInfo(message);
  const deliveryStage = getDeliveryStage(message);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Message actions"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-sm bg-white dark:bg-[#0d202e] border-t sm:border border-teal-900/15 dark:border-teal-300/20 rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom,0px)]"
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-600" />
        </div>

        {/* Focused message preview */}
        <div className="px-4 pt-3 pb-3 border-b border-slate-100 dark:border-slate-800/80 flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold text-teal-700 dark:text-teal-300">
              {message.me ? 'Your message' : friend.name}
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-200 line-clamp-2 mt-0.5 break-words">
              {isDeleted ? 'This message was deleted' : previewText}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close message actions"
            className="w-9 h-9 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Quick clinical & everyday reactions */}
        {canReact && !showInfo && (
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800/80">
            <div className="grid grid-cols-6 gap-1.5">
              {CHAT_REACTION_OPTIONS.map((opt) => {
                const selected = myReaction === opt.emoji;
                return (
                  <button
                    key={opt.emoji}
                    type="button"
                    onClick={() => {
                      onReact(opt.emoji);
                      onClose();
                    }}
                    title={selected ? `Remove ${opt.label}` : opt.label}
                    aria-label={opt.label}
                    aria-pressed={selected}
                    className={`h-11 rounded-xl flex items-center justify-center text-xl transition-transform active:scale-90 ${
                      selected
                        ? 'bg-teal-600/15 dark:bg-teal-400/20 ring-2 ring-teal-500'
                        : 'bg-slate-100/80 dark:bg-slate-800/70 hover:bg-teal-50 dark:hover:bg-slate-700/80'
                    }`}
                  >
                    <span>{opt.emoji}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {showInfo ? (
          <div className="p-4 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                Message timeline
              </h3>
              <button
                type="button"
                onClick={() => setShowInfo(false)}
                className="text-xs font-semibold text-teal-700 dark:text-teal-300 hover:underline"
              >
                Back to actions
              </button>
            </div>

            {message.me && (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 dark:border-slate-800/70">
                  <span className="inline-flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                    <DeliveryPulseIndicator stage="sent" />
                    <span>Sent</span>
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                    {formatDetailedTimestamp(message.createdAt)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 dark:border-slate-800/70">
                  <span className="inline-flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                    <DeliveryPulseIndicator stage="reached" />
                    <span>Reached</span>
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                    {message.deliveredAt || message.readAt
                      ? formatDetailedTimestamp(
                          message.deliveredAt || message.readAt,
                        )
                      : 'Waiting for device'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 dark:border-slate-800/70">
                  <span className="inline-flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                    <DeliveryPulseIndicator stage="viewed" />
                    <span>Viewed</span>
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                    {message.readAt
                      ? formatDetailedTimestamp(message.readAt)
                      : deliveryStage === 'reached'
                      ? 'Not opened yet'
                      : 'Not viewed yet'}
                  </span>
                </div>

                {message.type === 'voice' && (
                  <div className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 dark:border-slate-800/70">
                    <span className="inline-flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                      <DeliveryPulseIndicator stage="listened" />
                      <span>Listened</span>
                    </span>
                    <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                      {message.playedAt
                        ? formatDetailedTimestamp(message.playedAt)
                        : 'Not played yet'}
                    </span>
                  </div>
                )}
              </div>
            )}

            {!message.me && (
              <div className="flex items-center justify-between gap-2 text-xs py-1.5 border-b border-slate-100 dark:border-slate-800/70">
                <span className="inline-flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  <span>Received</span>
                </span>
                <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                  {formatDetailedTimestamp(message.createdAt)}
                </span>
              </div>
            )}

            {editBadge && (
              <div className="flex items-center justify-between gap-2 text-xs py-1.5 border-b border-slate-100 dark:border-slate-800/70">
                <span className="inline-flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                  <Pencil className="w-3.5 h-3.5 text-teal-600 dark:text-teal-300" />
                  <span>
                    {editBadge.isLateEdit
                      ? 'Revised after 5 min'
                      : 'Edited within 5 min'}
                  </span>
                </span>
                <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                  {formatDetailedTimestamp(message.editedAt)}
                </span>
              </div>
            )}

            {message.reactions && message.reactions.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Reactions
                </div>
                {message.reactions.map((r) => (
                  <div
                    key={`${r.userId}-${r.emoji}`}
                    className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-200"
                  >
                    <span>
                      {currentUserId && r.userId === currentUserId
                        ? 'You'
                        : friend.name}
                    </span>
                    <span className="text-base">{r.emoji}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="p-2 space-y-1">
            {!isDeleted && (
              <button
                type="button"
                onClick={() => {
                  onReply();
                  onClose();
                }}
                className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/80 min-h-[46px] transition-colors"
              >
                <Reply className="w-4 h-4 text-teal-600 dark:text-teal-300 shrink-0" />
                <span>Reply</span>
              </button>
            )}

            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  onEdit();
                  onClose();
                }}
                className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/80 min-h-[46px] transition-colors"
              >
                <span className="inline-flex items-center gap-3">
                  <Pencil className="w-4 h-4 text-teal-600 dark:text-teal-300 shrink-0" />
                  <span>Edit message</span>
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isBeyondQuickEditWindow(message.createdAt)
                    ? 'Shows Edited'
                    : 'Quiet edit (< 5 min)'}
                </span>
              </button>
            )}

            {canCopy && (
              <button
                type="button"
                onClick={() => {
                  onCopy();
                  onClose();
                }}
                className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/80 min-h-[46px] transition-colors"
              >
                <Copy className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                <span>{copyLabel}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowInfo(true)}
              className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/80 min-h-[46px] transition-colors"
            >
              <span className="inline-flex items-center gap-3">
                <Info className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                <span>Message info</span>
              </span>
              {message.me && (
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <DeliveryPulseIndicator stage={deliveryStage} showLabel />
                </span>
              )}
            </button>

            {canDelete && !confirmDelete && (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 min-h-[46px] transition-colors"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>Delete message</span>
              </button>
            )}

            {canDelete && confirmDelete && (
              <div className="rounded-xl border border-red-200 dark:border-red-400/30 bg-red-50/80 dark:bg-red-950/40 p-3 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-red-800 dark:text-red-200">
                  Delete for both people?
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800 min-h-[34px]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDelete();
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold min-h-[34px]"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
