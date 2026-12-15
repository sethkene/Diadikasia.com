import {
  isSupabaseConfigured,
  supabase,
  supabaseConfigError,
} from '../lib/supabase';
import type {
  ChatMessage,
  ChatMessageReaction,
  ChatReactionEmoji,
  ChatReplyRef,
  Friend,
} from '../types';

export const CHAT_REACTION_OPTIONS: ReadonlyArray<{
  emoji: ChatReactionEmoji;
  label: string;
}> = [
  { emoji: '🩺', label: 'Clinical / Noted' },
  { emoji: '❤️', label: 'Appreciate' },
  { emoji: '👍', label: 'Agreed' },
  { emoji: '🙌', label: 'Well done' },
  { emoji: '😂', label: 'Haha' },
  { emoji: '❓', label: 'Question' },
];

export const CHAT_QUICK_EDIT_WINDOW_MS = 5 * 60 * 1000;
export const MAX_CHAT_MESSAGE_LENGTH = 4000;

export function isSupportedChatReaction(
  value: unknown,
): value is ChatReactionEmoji {
  return (
    value === '🩺' ||
    value === '❤️' ||
    value === '👍' ||
    value === '🙌' ||
    value === '😂' ||
    value === '❓'
  );
}

const REPLY_META_PREFIX = 'reply:v1:';
const MAX_REPLY_SENDER_LEN = 60;
const MAX_REPLY_PREVIEW_LEN = 160;

function sanitizeSingleLine(raw: string, maxLen: number): string {
  const collapsed = raw.replace(/\s+/g, ' ').trim();
  if (collapsed.length <= maxLen) return collapsed;
  return `${collapsed.slice(0, maxLen - 1).trimEnd()}…`;
}

export function serializeReplyMetadata(
  replyTo?: ChatReplyRef,
): string | null {
  if (!replyTo) return null;
  const preview = sanitizeSingleLine(replyTo.text || '', MAX_REPLY_PREVIEW_LEN);
  if (!preview) return null;
  const senderName = sanitizeSingleLine(
    replyTo.senderName || 'Message',
    MAX_REPLY_SENDER_LEN,
  );
  const payload: {
    id?: number;
    sid?: string;
    name: string;
    preview: string;
  } = {
    name: senderName,
    preview,
  };
  if (
    typeof replyTo.messageId === 'number' &&
    Number.isFinite(replyTo.messageId)
  ) {
    payload.id = replyTo.messageId;
  }
  if (isValidUuid(replyTo.senderId)) {
    payload.sid = replyTo.senderId;
  }
  return `${REPLY_META_PREFIX}${JSON.stringify(payload)}`;
}

export function parseReplyMetadata(
  raw: string | null | undefined,
): ChatReplyRef | undefined {
  if (!raw || typeof raw !== 'string' || !raw.startsWith(REPLY_META_PREFIX)) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(raw.slice(REPLY_META_PREFIX.length)) as {
      id?: unknown;
      sid?: unknown;
      name?: unknown;
      preview?: unknown;
    };
    if (!parsed || typeof parsed !== 'object') return undefined;
    const preview =
      typeof parsed.preview === 'string'
        ? sanitizeSingleLine(parsed.preview, MAX_REPLY_PREVIEW_LEN)
        : '';
    if (!preview) return undefined;
    const senderName =
      typeof parsed.name === 'string' && parsed.name.trim()
        ? sanitizeSingleLine(parsed.name, MAX_REPLY_SENDER_LEN)
        : 'Message';
    const messageId =
      typeof parsed.id === 'number' && Number.isFinite(parsed.id)
        ? parsed.id
        : undefined;
    const senderId =
      typeof parsed.sid === 'string' && isValidUuid(parsed.sid)
        ? parsed.sid
        : undefined;
    return {
      messageId,
      senderId,
      senderName,
      text: preview,
    };
  } catch {
    return undefined;
  }
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(val: string | undefined | null): val is string {
  return typeof val === 'string' && UUID_REGEX.test(val.trim());
}

export interface ChatMessageRow {
  id: number;
  sender_id: string;
  recipient_id: string;
  msg_type: 'text' | 'invite' | 'remind' | 'post';
  body: string | null;
  procedure_id: number | null;
  reel_id: number | null;
  scheduled_for: string | null;
  invite_status: 'pending' | 'accepted' | null;
  delivered_at?: string | null;
  read_at: string | null;
  edited_at?: string | null;
  edit_count?: number | null;
  deleted_at?: string | null;
  created_at: string;
}

export interface ChatReactionRow {
  message_id: number;
  user_id: string;
  emoji: string;
  created_at?: string;
}

const CHAT_SELECT_COLS_BASE =
  'id, sender_id, recipient_id, msg_type, body, procedure_id, reel_id, scheduled_for, invite_status, read_at, created_at';

const CHAT_SELECT_COLS_FULL =
  'id, sender_id, recipient_id, msg_type, body, procedure_id, reel_id, scheduled_for, invite_status, delivered_at, read_at, edited_at, edit_count, deleted_at, created_at';

let chatSchemaTier: 'full' | 'base' = 'full';
let chatReactionsTableAvailable = true;

function isMissingChatUpgradeSchemaError(rawError: unknown): boolean {
  const code =
    typeof rawError === 'object' &&
    rawError !== null &&
    'code' in rawError &&
    typeof (rawError as { code?: unknown }).code === 'string'
      ? (rawError as { code: string }).code
      : '';
  const msg =
    typeof rawError === 'object' &&
    rawError !== null &&
    'message' in rawError &&
    typeof (rawError as { message?: unknown }).message === 'string'
      ? (rawError as { message: string }).message.toLowerCase()
      : '';

  if (code === '42703' || code === 'PGRST204' || code === '42P01' || code === 'PGRST205') {
    return true;
  }

  return (
    (msg.includes('delivered_at') ||
      msg.includes('edited_at') ||
      msg.includes('edit_count') ||
      msg.includes('deleted_at') ||
      msg.includes('chat_message_reactions')) &&
    (msg.includes('does not exist') ||
      msg.includes('could not find') ||
      msg.includes('schema cache'))
  );
}

async function runWithChatSchemaFallback<T>(
  runner: (
    columns: string,
  ) => PromiseLike<{ data: T | null; error: { code?: string; message: string } | null }>,
): Promise<{ data: T | null; error: { code?: string; message: string } | null }> {
  const tiers: Array<'full' | 'base'> =
    chatSchemaTier === 'full' ? ['full', 'base'] : ['base'];

  let lastRes: {
    data: T | null;
    error: { code?: string; message: string } | null;
  } = { data: null, error: null };

  for (const tier of tiers) {
    lastRes = await runner(
      tier === 'full' ? CHAT_SELECT_COLS_FULL : CHAT_SELECT_COLS_BASE,
    );
    if (!lastRes.error) {
      chatSchemaTier = tier;
      return lastRes;
    }
    if (tier === 'full' && isMissingChatUpgradeSchemaError(lastRes.error)) {
      continue;
    }
    return lastRes;
  }

  return lastRes;
}

export function mapChatRowToMessage(
  row: ChatMessageRow,
  currentUserId: string,
  reactions?: ChatMessageReaction[],
): ChatMessage | null {
  const deliveredAt = row.delivered_at ?? (row.read_at ? row.read_at : null);
  const base = {
    id: row.id,
    senderId: row.sender_id,
    recipientId: row.recipient_id,
    createdAt: row.created_at,
    deliveredAt,
    readAt: row.read_at,
    editedAt: row.edited_at ?? null,
    editCount: typeof row.edit_count === 'number' ? row.edit_count : 0,
    deletedAt: row.deleted_at ?? null,
    ...(reactions && reactions.length > 0 ? { reactions } : {}),
    me: row.sender_id === currentUserId,
  };

  if (row.msg_type === 'text') {
    const replyTo = row.deleted_at
      ? undefined
      : parseReplyMetadata(row.scheduled_for);
    return {
      ...base,
      type: 'text',
      text: row.deleted_at ? '' : row.body ?? '',
      ...(replyTo ? { replyTo } : {}),
    };
  }

  if (row.msg_type === 'remind') {
    if (typeof row.procedure_id !== 'number') return null;
    return {
      ...base,
      type: 'remind',
      vid: row.procedure_id,
    };
  }

  if (row.msg_type === 'post') {
    if (typeof row.reel_id !== 'number') return null;
    return {
      ...base,
      type: 'post',
      pid: row.reel_id,
    };
  }

  if (row.msg_type === 'invite') {
    if (typeof row.procedure_id !== 'number') return null;
    return {
      ...base,
      type: 'invite',
      vid: row.procedure_id,
      when: row.scheduled_for || '',
      note: row.deleted_at ? '' : row.body || '',
      status: row.invite_status === 'accepted' ? 'accepted' : 'pending',
    };
  }

  return null;
}

async function fetchReactionsByMessageIds(
  messageIds: number[],
): Promise<Record<number, ChatMessageReaction[]>> {
  if (
    !isSupabaseConfigured ||
    !supabase ||
    !chatReactionsTableAvailable ||
    messageIds.length === 0
  ) {
    return {};
  }

  const { data, error } = await supabase
    .from('chat_message_reactions')
    .select('message_id, user_id, emoji, created_at')
    .in('message_id', messageIds)
    .order('created_at', { ascending: true });

  if (error) {
    if (isMissingChatUpgradeSchemaError(error)) {
      chatReactionsTableAvailable = false;
    }
    return {};
  }

  const byMsg: Record<number, ChatMessageReaction[]> = {};
  for (const row of (data || []) as ChatReactionRow[]) {
    if (!isSupportedChatReaction(row.emoji)) continue;
    if (!byMsg[row.message_id]) {
      byMsg[row.message_id] = [];
    }
    byMsg[row.message_id].push({
      userId: row.user_id,
      emoji: row.emoji,
      createdAt: row.created_at,
    });
  }
  return byMsg;
}

export async function fetchAllChatsFromSupabase(
  currentUserId: string,
  friends: Friend[],
): Promise<{
  chats: Record<string, ChatMessage[]>;
  unreadCounts: Record<string, number>;
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { chats: {}, unreadCounts: {} };
  }
  if (!isValidUuid(currentUserId)) {
    return {
      chats: {},
      unreadCounts: {},
      error: 'Please sign in to load your messages.',
    };
  }

  const friendById = new Map<string, Friend>();
  for (const f of friends) {
    if (f.id) friendById.set(f.id, f);
  }

  if (friendById.size === 0) {
    return { chats: {}, unreadCounts: {} };
  }

  const { data, error } = await runWithChatSchemaFallback((columns) =>
    supabase!
      .from('chat_messages')
      .select(columns)
      .or(`sender_id.eq.${currentUserId},recipient_id.eq.${currentUserId}`)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true }),
  );

  if (error) {
    return { chats: {}, unreadCounts: {}, error: error.message };
  }

  const rows = (data || []) as unknown as ChatMessageRow[];
  const messageIds = rows.map((r) => r.id);
  const reactionsByMsg = await fetchReactionsByMessageIds(messageIds);

  const chats: Record<string, ChatMessage[]> = {};
  const unreadCounts: Record<string, number> = {};

  for (const row of rows) {
    const otherUserId =
      row.sender_id === currentUserId ? row.recipient_id : row.sender_id;
    const friend = friendById.get(otherUserId);
    if (!friend) continue;

    const mapped = mapChatRowToMessage(
      row,
      currentUserId,
      reactionsByMsg[row.id],
    );
    if (!mapped) continue;

    if (!chats[friend.name]) {
      chats[friend.name] = [];
    }
    chats[friend.name].push(mapped);

    if (row.recipient_id === currentUserId && !row.read_at && !row.deleted_at) {
      unreadCounts[friend.name] = (unreadCounts[friend.name] || 0) + 1;
    }
  }

  return { chats, unreadCounts };
}

export async function fetchConversationMessagesFromSupabase(
  currentUserId: string,
  friendUserId: string,
): Promise<{
  messages: ChatMessage[];
  unreadCount: number;
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { messages: [], unreadCount: 0 };
  }
  if (!isValidUuid(currentUserId) || !isValidUuid(friendUserId)) {
    return {
      messages: [],
      unreadCount: 0,
      error: 'Invalid conversation participant.',
    };
  }

  const { data, error } = await runWithChatSchemaFallback((columns) =>
    supabase!
      .from('chat_messages')
      .select(columns)
      .or(
        `and(sender_id.eq.${currentUserId},recipient_id.eq.${friendUserId}),and(sender_id.eq.${friendUserId},recipient_id.eq.${currentUserId})`,
      )
      .order('created_at', { ascending: true })
      .order('id', { ascending: true }),
  );

  if (error) {
    return { messages: [], unreadCount: 0, error: error.message };
  }

  const rows = (data || []) as unknown as ChatMessageRow[];
  const reactionsByMsg = await fetchReactionsByMessageIds(
    rows.map((r) => r.id),
  );

  const messages: ChatMessage[] = [];
  let unreadCount = 0;

  for (const row of rows) {
    const mapped = mapChatRowToMessage(
      row,
      currentUserId,
      reactionsByMsg[row.id],
    );
    if (!mapped) continue;
    messages.push(mapped);
    if (row.recipient_id === currentUserId && !row.read_at && !row.deleted_at) {
      unreadCount += 1;
    }
  }

  return { messages, unreadCount };
}

export interface SendChatMessageInput {
  senderId: string;
  recipientId: string;
  msgType: 'text' | 'invite' | 'remind' | 'post';
  body?: string;
  procedureId?: number;
  reelId?: number;
  scheduledFor?: string;
  replyTo?: ChatReplyRef;
}

export async function sendChatMessageInSupabase(
  input: SendChatMessageInput,
): Promise<{
  message?: ChatMessage;
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }
  if (!isValidUuid(input.senderId) || !isValidUuid(input.recipientId)) {
    return { error: 'Please sign in and select a confirmed friend to message.' };
  }
  if (input.senderId === input.recipientId) {
    return { error: 'You cannot send messages to yourself.' };
  }

  let cleanBody: string | null = null;
  if (input.msgType === 'text') {
    const trimmed = (input.body || '').trim();
    if (!trimmed) {
      return { error: 'Enter a message before sending.' };
    }
    if (trimmed.length > MAX_CHAT_MESSAGE_LENGTH) {
      return {
        error: `Messages must be ${MAX_CHAT_MESSAGE_LENGTH} characters or shorter.`,
      };
    }
    cleanBody = trimmed;
  } else if (input.msgType === 'invite') {
    const trimmedNote = (input.body || '').trim();
    cleanBody = trimmedNote || null;
  }

  const payload = {
    sender_id: input.senderId,
    recipient_id: input.recipientId,
    msg_type: input.msgType,
    body: cleanBody,
    procedure_id:
      input.msgType === 'invite' || input.msgType === 'remind'
        ? input.procedureId ?? null
        : null,
    reel_id: input.msgType === 'post' ? input.reelId ?? null : null,
    scheduled_for:
      input.msgType === 'invite'
        ? input.scheduledFor || null
        : input.msgType === 'text'
        ? serializeReplyMetadata(input.replyTo)
        : null,
    invite_status: input.msgType === 'invite' ? ('pending' as const) : null,
  };

  const { data, error } = await runWithChatSchemaFallback((columns) =>
    supabase!.from('chat_messages').insert(payload).select(columns).single(),
  );

  if (error || !data) {
    const code = (error as { code?: string } | null)?.code;
    if (code === '42501') {
      return {
        error: 'You can only send messages to confirmed friends.',
      };
    }
    return { error: error?.message || 'Unable to send message.' };
  }

  const row = data as unknown as ChatMessageRow;
  const mapped = mapChatRowToMessage(row, input.senderId);
  if (!mapped) {
    return { error: 'Sent message could not be parsed.' };
  }

  // Non-blocking Web Push dispatch via Edge Function (server validates sender,
  // enforces admin privacy, deduplicates by messageId, and cleans expired endpoints).
  void supabase.functions
    .invoke('send-chat-push', {
      body: { messageId: row.id },
    })
    .catch(() => {
      // Push delivery is best-effort and must never block chat messaging
    });

  return { message: mapped };
}

export async function markMessagesAsDeliveredInSupabase(
  currentUserId: string,
  senderId?: string,
): Promise<{
  updatedIds: number[];
  deliveredAt?: string;
}> {
  if (
    !isSupabaseConfigured ||
    !supabase ||
    chatSchemaTier === 'base' ||
    !isValidUuid(currentUserId)
  ) {
    return { updatedIds: [] };
  }

  let query = supabase
    .from('chat_messages')
    .update({ delivered_at: new Date().toISOString() })
    .eq('recipient_id', currentUserId)
    .is('delivered_at', null);

  if (senderId && isValidUuid(senderId)) {
    query = query.eq('sender_id', senderId);
  }

  const { data, error } = await query.select('id, delivered_at');
  if (error) {
    if (isMissingChatUpgradeSchemaError(error)) {
      chatSchemaTier = 'base';
    }
    return { updatedIds: [] };
  }

  const rows = (data || []) as Array<{ id: number; delivered_at: string | null }>;
  return {
    updatedIds: rows.map((r) => r.id),
    deliveredAt: rows[0]?.delivered_at || undefined,
  };
}

export async function markConversationAsReadInSupabase(
  currentUserId: string,
  friendUserId: string,
): Promise<{
  updatedIds: number[];
  readAt?: string;
  deliveredAt?: string;
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { updatedIds: [] };
  }
  if (!isValidUuid(currentUserId) || !isValidUuid(friendUserId)) {
    return { updatedIds: [], error: 'Invalid conversation participant.' };
  }

  const nowIso = new Date().toISOString();
  const selectCols =
    chatSchemaTier === 'full' ? 'id, read_at, delivered_at' : 'id, read_at';

  const { data, error } = await supabase
    .from('chat_messages')
    .update({ read_at: nowIso })
    .eq('sender_id', friendUserId)
    .eq('recipient_id', currentUserId)
    .is('read_at', null)
    .select(selectCols);

  if (error) {
    if (chatSchemaTier === 'full' && isMissingChatUpgradeSchemaError(error)) {
      chatSchemaTier = 'base';
      return markConversationAsReadInSupabase(currentUserId, friendUserId);
    }
    return { updatedIds: [], error: error.message };
  }

  const rows = (data || []) as unknown as Array<{
    id: number;
    read_at: string | null;
    delivered_at?: string | null;
  }>;
  return {
    updatedIds: rows.map((r) => r.id),
    readAt: rows[0]?.read_at || undefined,
    deliveredAt: rows[0]?.delivered_at || rows[0]?.read_at || undefined,
  };
}

export async function editChatMessageInSupabase(
  messageId: number,
  senderId: string,
  nextBody: string,
): Promise<{
  text?: string;
  editedAt?: string;
  editCount?: number;
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }
  if (!isValidUuid(senderId) || !Number.isFinite(messageId)) {
    return { error: 'Invalid message reference.' };
  }

  const trimmed = nextBody.trim();
  if (!trimmed) {
    return { error: 'Edited message cannot be empty.' };
  }
  if (trimmed.length > MAX_CHAT_MESSAGE_LENGTH) {
    return {
      error: `Messages must be ${MAX_CHAT_MESSAGE_LENGTH} characters or shorter.`,
    };
  }

  const { data, error } = await supabase
    .from('chat_messages')
    .update({ body: trimmed })
    .eq('id', messageId)
    .eq('sender_id', senderId)
    .eq('msg_type', 'text')
    .is('deleted_at', null)
    .select('id, body, edited_at, edit_count')
    .maybeSingle();

  if (error) {
    if (
      isMissingChatUpgradeSchemaError(error) ||
      error.message.toLowerCase().includes('only the message recipient') ||
      error.message.toLowerCase().includes('cannot modify immutable')
    ) {
      return {
        error:
          'Editing messages requires running migration 20261215_015_chat_interactions_and_delivery.sql in Supabase.',
      };
    }
    return { error: error.message };
  }

  if (!data) {
    return { error: 'This message could not be edited.' };
  }

  const row = data as {
    id: number;
    body: string | null;
    edited_at: string | null;
    edit_count: number | null;
  };
  return {
    text: row.body ?? trimmed,
    editedAt: row.edited_at || new Date().toISOString(),
    editCount: typeof row.edit_count === 'number' ? row.edit_count : 1,
  };
}

export async function deleteChatMessageInSupabase(
  messageId: number,
  senderId: string,
): Promise<{
  deletedAt?: string;
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }
  if (!isValidUuid(senderId) || !Number.isFinite(messageId)) {
    return { error: 'Invalid message reference.' };
  }

  const { data, error } = await supabase
    .from('chat_messages')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', messageId)
    .eq('sender_id', senderId)
    .is('deleted_at', null)
    .select('id, deleted_at')
    .maybeSingle();

  if (error) {
    if (
      isMissingChatUpgradeSchemaError(error) ||
      error.message.toLowerCase().includes('only the message recipient') ||
      error.message.toLowerCase().includes('cannot modify immutable')
    ) {
      return {
        error:
          'Deleting messages requires running migration 20261215_015_chat_interactions_and_delivery.sql in Supabase.',
      };
    }
    return { error: error.message };
  }

  if (!data) {
    return { error: 'This message could not be deleted.' };
  }

  const row = data as { id: number; deleted_at: string | null };
  return {
    deletedAt: row.deleted_at || new Date().toISOString(),
  };
}

export async function toggleChatMessageReactionInSupabase(
  messageId: number,
  userId: string,
  emoji: ChatReactionEmoji,
  currentUserEmoji?: ChatReactionEmoji | null,
): Promise<{
  activeEmoji: ChatReactionEmoji | null;
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { activeEmoji: currentUserEmoji ?? null, error: supabaseConfigError };
  }
  if (!isValidUuid(userId) || !Number.isFinite(messageId)) {
    return {
      activeEmoji: currentUserEmoji ?? null,
      error: 'Invalid reaction target.',
    };
  }
  if (!isSupportedChatReaction(emoji)) {
    return {
      activeEmoji: currentUserEmoji ?? null,
      error: 'Unsupported reaction.',
    };
  }

  // Toggle off if tapping the exact same active reaction
  if (currentUserEmoji === emoji) {
    const { error } = await supabase
      .from('chat_message_reactions')
      .delete()
      .eq('message_id', messageId)
      .eq('user_id', userId);

    if (error) {
      if (isMissingChatUpgradeSchemaError(error)) {
        chatReactionsTableAvailable = false;
        return {
          activeEmoji: currentUserEmoji,
          error:
            'Reactions require running migration 20261215_015_chat_interactions_and_delivery.sql in Supabase.',
        };
      }
      return { activeEmoji: currentUserEmoji, error: error.message };
    }

    return { activeEmoji: null };
  }

  const { error } = await supabase.from('chat_message_reactions').upsert(
    {
      message_id: messageId,
      user_id: userId,
      emoji,
    },
    { onConflict: 'message_id,user_id' },
  );

  if (error) {
    if (isMissingChatUpgradeSchemaError(error)) {
      chatReactionsTableAvailable = false;
      return {
        activeEmoji: currentUserEmoji ?? null,
        error:
          'Reactions require running migration 20261215_015_chat_interactions_and_delivery.sql in Supabase.',
      };
    }
    return { activeEmoji: currentUserEmoji ?? null, error: error.message };
  }

  chatReactionsTableAvailable = true;
  return { activeEmoji: emoji };
}

export async function acceptStudyInviteInSupabase(
  messageId: number,
  currentUserId: string,
): Promise<{
  readAt?: string;
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }
  if (!isValidUuid(currentUserId)) {
    return { error: 'Please sign in to respond to study invites.' };
  }

  const { data, error } = await supabase
    .from('chat_messages')
    .update({
      invite_status: 'accepted',
      read_at: new Date().toISOString(),
    })
    .eq('id', messageId)
    .eq('recipient_id', currentUserId)
    .eq('msg_type', 'invite')
    .eq('invite_status', 'pending')
    .select('id, read_at');

  if (error) {
    return { error: error.message };
  }
  if (!data || data.length === 0) {
    return { error: 'This study invitation could not be accepted.' };
  }

  const first = data[0] as { id: number; read_at: string | null };
  return { readAt: first.read_at || undefined };
}

export function subscribeToChatMessages(
  currentUserId: string,
  callbacks: {
    onInsert: (row: ChatMessageRow) => void;
    onUpdate: (row: ChatMessageRow) => void;
    onReactionChange?: (event: {
      eventType: 'INSERT' | 'UPDATE' | 'DELETE';
      messageId: number;
      userId: string;
      emoji?: ChatReactionEmoji;
      createdAt?: string;
    }) => void;
  },
): () => void {
  if (!isSupabaseConfigured || !supabase || !isValidUuid(currentUserId)) {
    return () => {};
  }

  const client = supabase;
  const channel = client.channel(`chat-live-${currentUserId}`);

  channel.on(
    'postgres_changes',
    { event: 'INSERT', schema: 'public', table: 'chat_messages' },
    (payload) => {
      const row = payload.new as ChatMessageRow | undefined;
      if (
        row &&
        (row.sender_id === currentUserId || row.recipient_id === currentUserId)
      ) {
        callbacks.onInsert(row);
      }
    },
  );

  channel.on(
    'postgres_changes',
    { event: 'UPDATE', schema: 'public', table: 'chat_messages' },
    (payload) => {
      const row = payload.new as ChatMessageRow | undefined;
      if (
        row &&
        (row.sender_id === currentUserId || row.recipient_id === currentUserId)
      ) {
        callbacks.onUpdate(row);
      }
    },
  );

  if (callbacks.onReactionChange) {
    const onReaction = callbacks.onReactionChange;
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'chat_message_reactions' },
      (payload) => {
        if (payload.eventType === 'DELETE') {
          const oldRow = payload.old as Partial<ChatReactionRow> | undefined;
          if (
            oldRow &&
            typeof oldRow.message_id === 'number' &&
            typeof oldRow.user_id === 'string'
          ) {
            onReaction({
              eventType: 'DELETE',
              messageId: oldRow.message_id,
              userId: oldRow.user_id,
            });
          }
          return;
        }

        const newRow = payload.new as Partial<ChatReactionRow> | undefined;
        if (
          newRow &&
          typeof newRow.message_id === 'number' &&
          typeof newRow.user_id === 'string' &&
          isSupportedChatReaction(newRow.emoji)
        ) {
          onReaction({
            eventType: payload.eventType === 'UPDATE' ? 'UPDATE' : 'INSERT',
            messageId: newRow.message_id,
            userId: newRow.user_id,
            emoji: newRow.emoji,
            createdAt: newRow.created_at,
          });
        }
      },
    );
  }

  channel.subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}
