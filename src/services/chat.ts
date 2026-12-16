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
export const VOICE_NOTE_BUCKET = 'chat-voice-notes';
export const MAX_VOICE_NOTE_DURATION_SEC = 300; // 5 minutes
export const MAX_VOICE_NOTE_BYTES = 10 * 1024 * 1024; // 10 MB
export const DEFAULT_VOICE_WAVEFORM_BARS = 32;

export function formatVoiceDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function normalizeWaveformPeaks(
  raw: unknown,
  barCount = DEFAULT_VOICE_WAVEFORM_BARS,
): number[] {
  const source: number[] = Array.isArray(raw)
    ? raw
        .map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN))
        .filter((v) => !Number.isNaN(v))
    : [];

  if (source.length === 0) {
    return Array.from({ length: barCount }, (_, i) => {
      const wave = 0.25 + 0.55 * Math.abs(Math.sin((i + 1) * 0.52));
      return Number(wave.toFixed(2));
    });
  }

  if (source.length === barCount) {
    return source.map((v) => Number(Math.min(1, Math.max(0.1, v)).toFixed(2)));
  }

  const out: number[] = [];
  for (let i = 0; i < barCount; i += 1) {
    const start = Math.floor((i * source.length) / barCount);
    const end = Math.max(
      start + 1,
      Math.floor(((i + 1) * source.length) / barCount),
    );
    let peak = 0;
    for (let j = start; j < end && j < source.length; j += 1) {
      if (source[j] > peak) peak = source[j];
    }
    out.push(Number(Math.min(1, Math.max(0.1, peak)).toFixed(2)));
  }
  return out;
}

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
  msg_type: 'text' | 'invite' | 'remind' | 'post' | 'voice';
  body: string | null;
  procedure_id: number | null;
  reel_id: number | null;
  scheduled_for: string | null;
  invite_status: 'pending' | 'accepted' | null;
  delivered_at?: string | null;
  read_at: string | null;
  played_at?: string | null;
  edited_at?: string | null;
  edit_count?: number | null;
  deleted_at?: string | null;
  audio_path?: string | null;
  audio_mime?: string | null;
  audio_duration_sec?: number | null;
  audio_waveform?: unknown;
  audio_transcript?: string | null;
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

const CHAT_SELECT_COLS_VOICE =
  'id, sender_id, recipient_id, msg_type, body, procedure_id, reel_id, scheduled_for, invite_status, delivered_at, read_at, played_at, edited_at, edit_count, deleted_at, audio_path, audio_mime, audio_duration_sec, audio_waveform, audio_transcript, created_at';

type ChatSchemaTier = 'voice' | 'full' | 'base';
let chatSchemaTier: ChatSchemaTier = 'voice';
let chatReactionsTableAvailable = true;

function isMissingChatVoiceSchemaError(rawError: unknown): boolean {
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

  if (code === '42703' || code === 'PGRST204') {
    return (
      msg.includes('audio_path') ||
      msg.includes('audio_mime') ||
      msg.includes('audio_duration_sec') ||
      msg.includes('audio_waveform') ||
      msg.includes('played_at') ||
      msg.includes('audio_transcript')
    );
  }

  return (
    (msg.includes('audio_path') ||
      msg.includes('audio_mime') ||
      msg.includes('audio_duration_sec') ||
      msg.includes('audio_waveform') ||
      msg.includes('played_at') ||
      msg.includes('audio_transcript') ||
      msg.includes('chat_messages_msg_type_check')) &&
    (msg.includes('does not exist') ||
      msg.includes('could not find') ||
      msg.includes('schema cache') ||
      msg.includes('violates check constraint'))
  );
}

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
  const tiers: ChatSchemaTier[] =
    chatSchemaTier === 'voice'
      ? ['voice', 'full', 'base']
      : chatSchemaTier === 'full'
      ? ['full', 'base']
      : ['base'];

  let lastRes: {
    data: T | null;
    error: { code?: string; message: string } | null;
  } = { data: null, error: null };

  for (const tier of tiers) {
    const columns =
      tier === 'voice'
        ? CHAT_SELECT_COLS_VOICE
        : tier === 'full'
        ? CHAT_SELECT_COLS_FULL
        : CHAT_SELECT_COLS_BASE;
    lastRes = await runner(columns);
    if (!lastRes.error) {
      chatSchemaTier = tier;
      return lastRes;
    }
    if (tier === 'voice' && isMissingChatVoiceSchemaError(lastRes.error)) {
      continue;
    }
    if (
      (tier === 'voice' || tier === 'full') &&
      isMissingChatUpgradeSchemaError(lastRes.error)
    ) {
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
  const deliveredAt =
    row.delivered_at ?? (row.read_at ? row.read_at : row.played_at ?? null);
  const readAt = row.read_at ?? row.played_at ?? null;
  const base = {
    id: row.id,
    senderId: row.sender_id,
    recipientId: row.recipient_id,
    createdAt: row.created_at,
    deliveredAt,
    readAt,
    playedAt: row.played_at ?? null,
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

  if (row.msg_type === 'voice') {
    const replyTo = row.deleted_at
      ? undefined
      : parseReplyMetadata(row.scheduled_for);
    const rawDuration =
      typeof row.audio_duration_sec === 'number' &&
      Number.isFinite(row.audio_duration_sec)
        ? Math.min(
            MAX_VOICE_NOTE_DURATION_SEC,
            Math.max(1, Math.round(row.audio_duration_sec)),
          )
        : 1;
    return {
      ...base,
      type: 'voice',
      audioPath: row.deleted_at ? null : row.audio_path ?? null,
      audioMime: row.deleted_at ? null : row.audio_mime ?? null,
      durationSec: rawDuration,
      waveform: normalizeWaveformPeaks(row.audio_waveform),
      transcript: row.deleted_at ? null : row.audio_transcript ?? null,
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
    chatSchemaTier !== 'base' ? 'id, read_at, delivered_at' : 'id, read_at';

  const { data, error } = await supabase
    .from('chat_messages')
    .update({ read_at: nowIso })
    .eq('sender_id', friendUserId)
    .eq('recipient_id', currentUserId)
    .is('read_at', null)
    .select(selectCols);

  if (error) {
    if (chatSchemaTier !== 'base' && isMissingChatUpgradeSchemaError(error)) {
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
  audioPath?: string | null,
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

  // Best-effort removal of private voice note audio file after soft-deleting row
  if (
    typeof audioPath === 'string' &&
    audioPath.trim() &&
    !audioPath.includes('..') &&
    !audioPath.toLowerCase().startsWith('http')
  ) {
    const cleanPath = audioPath.trim();
    voiceSignedUrlCache.delete(cleanPath);
    void supabase.storage
      .from(VOICE_NOTE_BUCKET)
      .remove([cleanPath])
      .catch(() => {
        // Non-fatal storage cleanup error
      });
  }

  const row = data as { id: number; deleted_at: string | null };
  return {
    deletedAt: row.deleted_at || new Date().toISOString(),
  };
}

// =====================================================================
// Voice Notes: Signed URLs, Upload, Listened Receipts & Transcription
// =====================================================================

const VOICE_SIGNED_URL_TTL_SEC = 3600;
const VOICE_SIGNED_URL_CACHE_MS = 50 * 60 * 1000;
const voiceSignedUrlCache = new Map<string, { url: string; expiresAt: number }>();

export function clearVoiceNoteUrlCache(): void {
  voiceSignedUrlCache.clear();
}

export async function resolveVoiceNoteUrl(audioPath: string): Promise<{
  url?: string;
  error?: string;
}> {
  const cleanPath = audioPath.trim();
  if (!cleanPath || cleanPath.includes('..')) {
    return { error: 'Invalid voice note path.' };
  }
  if (
    cleanPath.startsWith('blob:') ||
    cleanPath.startsWith('https://') ||
    cleanPath.startsWith('http://')
  ) {
    return { url: cleanPath };
  }

  const cached = voiceSignedUrlCache.get(cleanPath);
  if (cached && cached.expiresAt > Date.now()) {
    return { url: cached.url };
  }

  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }

  const { data, error } = await supabase.storage
    .from(VOICE_NOTE_BUCKET)
    .createSignedUrl(cleanPath, VOICE_SIGNED_URL_TTL_SEC);

  if (error || !data?.signedUrl) {
    return {
      error: error?.message || 'Unable to load this voice note.',
    };
  }

  voiceSignedUrlCache.set(cleanPath, {
    url: data.signedUrl,
    expiresAt: Date.now() + VOICE_SIGNED_URL_CACHE_MS,
  });
  return { url: data.signedUrl };
}

function resolveVoiceAudioFormat(rawMime: string): {
  contentType: string;
  ext: string;
} {
  const base = (rawMime || '').split(';')[0].trim().toLowerCase();
  if (base === 'audio/mp4' || base === 'audio/m4a' || base === 'audio/x-m4a') {
    return { contentType: 'audio/mp4', ext: 'm4a' };
  }
  if (base === 'audio/aac') {
    return { contentType: 'audio/aac', ext: 'aac' };
  }
  if (base === 'audio/ogg') {
    return { contentType: 'audio/ogg', ext: 'ogg' };
  }
  if (base === 'audio/mpeg' || base === 'audio/mp3') {
    return { contentType: 'audio/mpeg', ext: 'mp3' };
  }
  if (base === 'audio/wav' || base === 'audio/x-wav') {
    return { contentType: 'audio/wav', ext: 'wav' };
  }
  return { contentType: 'audio/webm', ext: 'webm' };
}

export interface SendVoiceNoteInput {
  senderId: string;
  recipientId: string;
  blob: Blob;
  mimeType: string;
  durationSec: number;
  waveform: number[];
  replyTo?: ChatReplyRef;
}

export async function sendVoiceNoteInSupabase(
  input: SendVoiceNoteInput,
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
    return { error: 'You cannot send voice notes to yourself.' };
  }
  if (!input.blob || input.blob.size === 0) {
    return { error: 'Recorded voice note is empty. Please try again.' };
  }
  if (input.blob.size > MAX_VOICE_NOTE_BYTES) {
    return { error: 'Voice note is too large (maximum 10 MB).' };
  }

  const clampedDuration = Math.min(
    MAX_VOICE_NOTE_DURATION_SEC,
    Math.max(1, Math.round(input.durationSec)),
  );
  const waveform = normalizeWaveformPeaks(input.waveform);
  const { contentType, ext } = resolveVoiceAudioFormat(
    input.mimeType || input.blob.type,
  );
  const uniqueSuffix =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const storagePath = `${input.senderId}/${input.recipientId}/${Date.now()}-${uniqueSuffix}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(VOICE_NOTE_BUCKET)
    .upload(storagePath, input.blob, {
      contentType,
      upsert: false,
    });

  if (uploadError) {
    const lower = uploadError.message.toLowerCase();
    if (lower.includes('bucket not found') || lower.includes('not found')) {
      return {
        error:
          'Voice notes require running migration 20261216_017_chat_voice_notes.sql in Supabase first.',
      };
    }
    if (lower.includes('row-level security') || lower.includes('policy')) {
      return {
        error:
          'You can only send voice notes to confirmed friends (make sure migration 017 is applied).',
      };
    }
    return { error: uploadError.message || 'Unable to upload voice note.' };
  }

  const payload = {
    sender_id: input.senderId,
    recipient_id: input.recipientId,
    msg_type: 'voice' as const,
    body: null,
    procedure_id: null,
    reel_id: null,
    scheduled_for: serializeReplyMetadata(input.replyTo),
    invite_status: null,
    audio_path: storagePath,
    audio_mime: contentType,
    audio_duration_sec: clampedDuration,
    audio_waveform: waveform,
  };

  const { data, error } = await supabase
    .from('chat_messages')
    .insert(payload)
    .select(CHAT_SELECT_COLS_VOICE)
    .single();

  if (error || !data) {
    // Clean up orphaned upload if DB insert failed
    void supabase.storage
      .from(VOICE_NOTE_BUCKET)
      .remove([storagePath])
      .catch(() => {});

    if (isMissingChatVoiceSchemaError(error)) {
      return {
        error:
          'Voice notes require running migration 20261216_017_chat_voice_notes.sql in Supabase first.',
      };
    }
    const code = (error as { code?: string } | null)?.code;
    if (code === '42501') {
      return { error: 'You can only send voice notes to confirmed friends.' };
    }
    return { error: error?.message || 'Unable to send voice note.' };
  }

  chatSchemaTier = 'voice';
  const row = data as unknown as ChatMessageRow;
  const mapped = mapChatRowToMessage(row, input.senderId);
  if (!mapped) {
    return { error: 'Sent voice note could not be parsed.' };
  }

  // Pre-warm signed URL so the sender can play back immediately
  const signedRes = await resolveVoiceNoteUrl(storagePath);
  const enriched: ChatMessage =
    mapped.type === 'voice' && signedRes.url
      ? { ...mapped, audioUrl: signedRes.url }
      : mapped;

  void supabase.functions
    .invoke('send-chat-push', {
      body: { messageId: row.id },
    })
    .catch(() => {});

  return { message: enriched };
}

export async function markVoiceNoteAsPlayedInSupabase(
  messageId: number,
  currentUserId: string,
): Promise<{
  playedAt?: string;
  readAt?: string;
  deliveredAt?: string;
  error?: string;
}> {
  if (
    !isSupabaseConfigured ||
    !supabase ||
    chatSchemaTier !== 'voice' ||
    !isValidUuid(currentUserId) ||
    !Number.isFinite(messageId)
  ) {
    return {};
  }

  const { data, error } = await supabase
    .from('chat_messages')
    .update({ played_at: new Date().toISOString() })
    .eq('id', messageId)
    .eq('recipient_id', currentUserId)
    .eq('msg_type', 'voice')
    .is('played_at', null)
    .is('deleted_at', null)
    .select('id, played_at, read_at, delivered_at')
    .maybeSingle();

  if (error) {
    if (isMissingChatVoiceSchemaError(error)) {
      chatSchemaTier = 'full';
      return {};
    }
    return { error: error.message };
  }

  if (!data) return {};
  const row = data as {
    id: number;
    played_at: string | null;
    read_at: string | null;
    delivered_at: string | null;
  };
  return {
    playedAt: row.played_at || undefined,
    readAt: row.read_at || undefined,
    deliveredAt: row.delivered_at || undefined,
  };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read audio recording.'));
    reader.readAsDataURL(blob);
  });
}

export async function transcribeVoiceNote(params: {
  messageId?: number;
  audioBlob?: Blob;
  mimeType?: string;
}): Promise<{
  transcript?: string;
  cached?: boolean;
  error?: string;
}> {
  try {
    if (isSupabaseConfigured && supabase) {
      if (typeof params.messageId !== 'number' || !Number.isFinite(params.messageId)) {
        return { error: 'Invalid voice note reference.' };
      }

      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) {
        return { error: 'Please sign in to transcribe voice notes.' };
      }

      const response = await fetch('/api/chat/transcribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ messageId: params.messageId }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        transcript?: string;
        cached?: boolean;
        error?: string;
      };

      if (!response.ok) {
        return {
          error:
            payload.error ||
            'Unable to transcribe this voice note right now.',
        };
      }

      return {
        transcript: payload.transcript || '',
        cached: Boolean(payload.cached),
      };
    }

    // Offline / local demo fallback
    if (!params.audioBlob) {
      return {
        error: 'Audio data is unavailable for transcription on this session.',
      };
    }
    const audioBase64 = await blobToBase64(params.audioBlob);
    const response = await fetch('/api/chat/transcribe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        audioBase64,
        mimeType: params.mimeType || params.audioBlob.type || 'audio/webm',
      }),
    });

    const payload = (await response.json().catch(() => ({}))) as {
      transcript?: string;
      cached?: boolean;
      error?: string;
    };

    if (!response.ok) {
      return {
        error:
          payload.error || 'Unable to transcribe this voice note right now.',
      };
    }

    return {
      transcript: payload.transcript || '',
      cached: Boolean(payload.cached),
    };
  } catch {
    return {
      error: 'Network error while transcribing voice note. Please try again.',
    };
  }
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
