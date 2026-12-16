import type { RealtimeChannel } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { UserRole } from '../types';
import { isAdministrativeRole } from './friends';

export type FriendChatActivityKind = 'typing' | 'replying' | 'recording';
export type OutgoingChatActivityState = FriendChatActivityKind | 'idle';

export interface FriendChatActivity {
  kind: FriendChatActivityKind;
  updatedAt: number;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(val: string | undefined | null): val is string {
  return typeof val === 'string' && UUID_REGEX.test(val.trim());
}

const PRESENCE_CHANNEL_NAME = 'diadikasia-presence-v1';
const HIDDEN_UNTRACK_GRACE_MS = 15_000;
const ACTIVITY_THROTTLE_MS = 1_800;
const MAX_ACTIVITY_CHANNELS = 25;

export const FRIEND_ACTIVITY_TTL_MS = 5_500;

export function formatLastSeenRelative(
  timestampMs: number,
  nowMs = Date.now(),
): string {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const date = new Date(timestampMs);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function getConversationRoomName(userA: string, userB: string): string {
  const [first, second] = userA < userB ? [userA, userB] : [userB, userA];
  return `chat-activity:${first}:${second}`;
}

/**
 * Subscribes the current non-administrative user to Supabase Realtime Presence
 * so confirmed friends see real-time Online / Last seen status across devices.
 * Administrative accounts are intentionally excluded to preserve account privacy.
 */
export function subscribeToOnlinePresence(
  currentUserId: string,
  currentUserRole: UserRole | undefined,
  callbacks: {
    onSync: (onlineUserIds: Set<string>, leftUserIds: string[]) => void;
  },
): () => void {
  if (
    !isSupabaseConfigured ||
    !supabase ||
    !isValidUuid(currentUserId) ||
    isAdministrativeRole(currentUserRole)
  ) {
    return () => {};
  }

  const client = supabase;
  let disposed = false;
  let isSubscribed = false;
  let isTracking = false;
  let hiddenTimer: number | null = null;

  const channel = client.channel(PRESENCE_CHANNEL_NAME, {
    config: {
      presence: {
        key: currentUserId,
      },
    },
  });

  const collectOnlineIds = (): Set<string> => {
    const state = channel.presenceState();
    const ids = new Set<string>();
    for (const [key, presences] of Object.entries(state)) {
      if (isValidUuid(key) && Array.isArray(presences) && presences.length > 0) {
        ids.add(key);
      }
    }
    return ids;
  };

  const emitSync = (leftUserIds: string[] = []) => {
    if (disposed) return;
    callbacks.onSync(collectOnlineIds(), leftUserIds);
  };

  const trackNow = async () => {
    if (disposed || !isSubscribed) return;
    if (hiddenTimer !== null) {
      window.clearTimeout(hiddenTimer);
      hiddenTimer = null;
    }
    try {
      await channel.track({
        online_at: new Date().toISOString(),
      });
      isTracking = true;
    } catch {
      // ignore transient track errors during reconnect
    }
  };

  const untrackNow = async () => {
    if (!isSubscribed || !isTracking) return;
    isTracking = false;
    try {
      await channel.untrack();
    } catch {
      // ignore
    }
  };

  channel.on('presence', { event: 'sync' }, () => {
    emitSync();
  });

  channel.on('presence', { event: 'join' }, () => {
    emitSync();
  });

  channel.on('presence', { event: 'leave' }, ({ key }) => {
    const onlineNow = collectOnlineIds();
    const leftIds =
      typeof key === 'string' && isValidUuid(key) && !onlineNow.has(key)
        ? [key]
        : [];
    emitSync(leftIds);
  });

  channel.subscribe((status) => {
    if (disposed) return;
    if (status === 'SUBSCRIBED') {
      isSubscribed = true;
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void trackNow();
      }
      emitSync();
    } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
      isSubscribed = false;
      isTracking = false;
    }
  });

  const handleVisibilityChange = () => {
    if (disposed) return;
    if (document.visibilityState === 'visible') {
      void trackNow();
    } else {
      if (hiddenTimer !== null) {
        window.clearTimeout(hiddenTimer);
      }
      hiddenTimer = window.setTimeout(() => {
        hiddenTimer = null;
        if (!disposed && document.visibilityState !== 'visible') {
          void untrackNow();
        }
      }, HIDDEN_UNTRACK_GRACE_MS);
    }
  };

  const handlePageHide = () => {
    void untrackNow();
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);
  }

  return () => {
    disposed = true;
    if (hiddenTimer !== null) {
      window.clearTimeout(hiddenTimer);
      hiddenTimer = null;
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
    }
    void untrackNow().finally(() => {
      void client.removeChannel(channel);
    });
  };
}

export interface ChatActivityManager {
  syncFriends: (friendIds: string[], activeFriendId?: string | null) => void;
  sendActivity: (friendId: string, state: OutgoingChatActivityState) => void;
  dispose: () => void;
}

function isValidActivityKind(value: unknown): value is FriendChatActivityKind {
  return value === 'typing' || value === 'replying' || value === 'recording';
}

/**
 * Manages isolated per-conversation Supabase Realtime Broadcast channels
 * (`chat-activity:<minUuid>:<maxUuid>`) so typing, replying, and voice
 * recording indicators are shared strictly between the two chat participants.
 */
export function createChatActivityManager(
  currentUserId: string,
  currentUserRole: UserRole | undefined,
  onFriendActivity: (
    friendId: string,
    activity: FriendChatActivity | null,
  ) => void,
): ChatActivityManager {
  const noop: ChatActivityManager = {
    syncFriends: () => {},
    sendActivity: () => {},
    dispose: () => {},
  };

  if (
    !isSupabaseConfigured ||
    !supabase ||
    !isValidUuid(currentUserId) ||
    isAdministrativeRole(currentUserRole)
  ) {
    return noop;
  }

  const client = supabase;
  let disposed = false;

  const channels = new Map<
    string,
    {
      channel: RealtimeChannel;
      subscribed: boolean;
      pendingState: OutgoingChatActivityState | null;
    }
  >();

  const lastSentByFriend = new Map<
    string,
    { state: OutgoingChatActivityState; at: number }
  >();

  const broadcastOnEntry = (
    friendId: string,
    entry: {
      channel: RealtimeChannel;
      subscribed: boolean;
      pendingState: OutgoingChatActivityState | null;
    },
    state: OutgoingChatActivityState,
  ) => {
    if (disposed) return;
    if (!entry.subscribed) {
      entry.pendingState = state;
      return;
    }
    entry.pendingState = null;
    void entry.channel
      .send({
        type: 'broadcast',
        event: 'chat_activity',
        payload: {
          senderId: currentUserId,
          state,
          sentAt: Date.now(),
        },
      })
      .catch(() => {
        // ignore transient network errors
      });
    lastSentByFriend.set(friendId, { state, at: Date.now() });
  };

  const ensureChannel = (friendId: string) => {
    const existing = channels.get(friendId);
    if (existing) return existing;

    const roomName = getConversationRoomName(currentUserId, friendId);
    const channel = client.channel(roomName, {
      config: {
        broadcast: { self: false },
      },
    });

    const entry = {
      channel,
      subscribed: false,
      pendingState: null as OutgoingChatActivityState | null,
    };

    channel.on('broadcast', { event: 'chat_activity' }, ({ payload }) => {
      if (disposed || !payload || typeof payload !== 'object') return;
      const data = payload as { senderId?: unknown; state?: unknown };
      // Strictly verify the broadcast came from this conversation's confirmed friend
      if (data.senderId !== friendId) return;

      if (data.state === 'idle') {
        onFriendActivity(friendId, null);
      } else if (isValidActivityKind(data.state)) {
        onFriendActivity(friendId, {
          kind: data.state,
          updatedAt: Date.now(),
        });
      }
    });

    channel.subscribe((status) => {
      if (disposed) return;
      if (status === 'SUBSCRIBED') {
        entry.subscribed = true;
        if (entry.pendingState) {
          broadcastOnEntry(friendId, entry, entry.pendingState);
        }
      } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
        entry.subscribed = false;
      }
    });

    channels.set(friendId, entry);
    return entry;
  };

  const syncFriends = (
    friendIds: string[],
    activeFriendId?: string | null,
  ) => {
    if (disposed) return;
    const validUnique: string[] = [];
    const seen = new Set<string>();

    if (
      activeFriendId &&
      isValidUuid(activeFriendId) &&
      activeFriendId !== currentUserId
    ) {
      validUnique.push(activeFriendId);
      seen.add(activeFriendId);
    }

    for (const id of friendIds) {
      if (
        validUnique.length >= MAX_ACTIVITY_CHANNELS ||
        !isValidUuid(id) ||
        id === currentUserId ||
        seen.has(id)
      ) {
        continue;
      }
      validUnique.push(id);
      seen.add(id);
    }

    // Remove channels for friends no longer in the prioritized set
    for (const [friendId, entry] of channels.entries()) {
      if (!seen.has(friendId)) {
        channels.delete(friendId);
        lastSentByFriend.delete(friendId);
        void client.removeChannel(entry.channel);
      }
    }

    // Ensure channels exist for each target friend
    for (const friendId of validUnique) {
      ensureChannel(friendId);
    }
  };

  const sendActivity = (
    friendId: string,
    state: OutgoingChatActivityState,
  ) => {
    if (disposed || !isValidUuid(friendId) || friendId === currentUserId) return;

    const now = Date.now();
    const prev = lastSentByFriend.get(friendId);

    if (state === 'idle') {
      // Avoid sending redundant idle broadcasts if already idle
      if (!prev || prev.state === 'idle') return;
    } else if (
      prev &&
      prev.state === state &&
      now - prev.at < ACTIVITY_THROTTLE_MS
    ) {
      return;
    }

    const entry = ensureChannel(friendId);
    broadcastOnEntry(friendId, entry, state);
  };

  const dispose = () => {
    if (disposed) return;
    // Notify any active conversation we went idle before disconnecting
    for (const [friendId, prev] of lastSentByFriend.entries()) {
      if (prev.state !== 'idle') {
        const entry = channels.get(friendId);
        if (entry?.subscribed) {
          void entry.channel
            .send({
              type: 'broadcast',
              event: 'chat_activity',
              payload: {
                senderId: currentUserId,
                state: 'idle',
                sentAt: Date.now(),
              },
            })
            .catch(() => {});
        }
      }
    }
    disposed = true;
    for (const entry of channels.values()) {
      void client.removeChannel(entry.channel);
    }
    channels.clear();
    lastSentByFriend.clear();
  };

  return {
    syncFriends,
    sendActivity,
    dispose,
  };
}
