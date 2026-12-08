// Supabase Edge Function: send-chat-push
// Sends Web Push notifications (VAPID) to all active devices of a direct-message recipient.
//
// Required Edge Function Secrets:
//   SUPABASE_URL (auto-injected by Supabase)
//   SUPABASE_ANON_KEY (auto-injected by Supabase)
//   SUPABASE_SERVICE_ROLE_KEY (auto-injected by Supabase)
//   VAPID_PUBLIC_KEY
//   VAPID_PRIVATE_KEY
//   VAPID_SUBJECT (e.g. "mailto:support@diadikasia.org")
// Optional Secret (if also invoking from a Supabase Database Webhook):
//   PUSH_WEBHOOK_SECRET

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-push-webhook-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface ChatMessageRecord {
  id: number;
  sender_id: string;
  recipient_id: string;
  msg_type: 'text' | 'invite' | 'remind' | 'post';
  body: string | null;
}

interface PushSubscriptionRecord {
  id: number;
  endpoint: string;
  p256dh: string;
  auth_key: string;
  failure_count: number;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json',
    },
  });
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function formatPreview(raw: string | null, fallback: string): string {
  const cleaned = (raw || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return fallback;
  return cleaned.length > 140 ? `${cleaned.slice(0, 137)}...` : cleaned;
}

function buildNotificationContent(
  msg: ChatMessageRecord,
  senderName: string,
): { title: string; body: string } {
  if (msg.msg_type === 'invite') {
    return {
      title: `Study invite from ${senderName}`,
      body: formatPreview(
        msg.body,
        'Invited you to study a clinical procedure together.',
      ),
    };
  }
  if (msg.msg_type === 'remind') {
    return {
      title: `Study reminder from ${senderName}`,
      body: 'Sent you a clinical procedure study reminder.',
    };
  }
  if (msg.msg_type === 'post') {
    return {
      title: `${senderName} shared a Reel`,
      body: 'Shared a community Reel with you in chat.',
    };
  }
  return {
    title: senderName,
    body: formatPreview(msg.body, 'Sent you a direct message.'),
  };
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const vapidPublicKey = (Deno.env.get('VAPID_PUBLIC_KEY') || '').trim();
  const vapidPrivateKey = (Deno.env.get('VAPID_PRIVATE_KEY') || '').trim();
  const vapidSubject =
    (Deno.env.get('VAPID_SUBJECT') || '').trim() ||
    'mailto:support@diadikasia.org';
  const configuredWebhookSecret = (
    Deno.env.get('PUSH_WEBHOOK_SECRET') || ''
  ).trim();

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return jsonResponse(
      { error: 'Supabase environment variables are missing.' },
      500,
    );
  }

  let bodyJson: Record<string, unknown>;
  try {
    bodyJson = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  // Authenticate caller either by verified Supabase user JWT or optional DB Webhook secret
  let callerUserId: string | null = null;
  let authorizedByWebhook = false;

  const providedWebhookSecret = (
    req.headers.get('x-push-webhook-secret') || ''
  ).trim();
  if (
    configuredWebhookSecret &&
    providedWebhookSecret &&
    constantTimeEquals(configuredWebhookSecret, providedWebhookSecret)
  ) {
    authorizedByWebhook = true;
  } else {
    const authHeader = req.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData?.user?.id) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }
    callerUserId = userData.user.id;
  }

  // Extract messageId from either direct client invocation ({ messageId })
  // or a Supabase Database Webhook payload ({ record: { id } }).
  const rawRecord =
    bodyJson.record && typeof bodyJson.record === 'object'
      ? (bodyJson.record as Record<string, unknown>)
      : null;
  const rawMessageId =
    bodyJson.messageId ?? (rawRecord ? rawRecord.id : undefined);
  const messageId =
    typeof rawMessageId === 'number'
      ? rawMessageId
      : typeof rawMessageId === 'string' && /^\d+$/.test(rawMessageId.trim())
      ? Number(rawMessageId.trim())
      : NaN;

  if (!Number.isInteger(messageId) || messageId <= 0) {
    return jsonResponse({ error: 'Valid positive messageId is required.' }, 400);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Load authoritative chat message row
  const { data: msgRow, error: msgErr } = await adminClient
    .from('chat_messages')
    .select('id, sender_id, recipient_id, msg_type, body')
    .eq('id', messageId)
    .maybeSingle();

  if (msgErr) {
    return jsonResponse({ error: msgErr.message }, 500);
  }
  if (!msgRow) {
    return jsonResponse({ error: 'Chat message not found.' }, 404);
  }

  const msg = msgRow as ChatMessageRecord;

  // 2. Verify caller owns the message when invoked from client
  if (!authorizedByWebhook && callerUserId !== msg.sender_id) {
    return jsonResponse(
      { error: 'Forbidden: only the sender may trigger push delivery.' },
      403,
    );
  }

  if (msg.sender_id === msg.recipient_id) {
    return jsonResponse({ ok: true, skipped: true, reason: 'self_message' });
  }

  // 3. Enforce Administrative Account Privacy (admin/sub_admin do not participate in user chat)
  const { data: participantProfiles, error: profileErr } = await adminClient
    .from('profiles')
    .select('id, name, role')
    .in('id', [msg.sender_id, msg.recipient_id]);

  if (profileErr) {
    return jsonResponse({ error: profileErr.message }, 500);
  }

  const profiles = (participantProfiles || []) as Array<{
    id: string;
    name: string | null;
    role: string;
  }>;

  const senderProfile = profiles.find((p) => p.id === msg.sender_id);
  const recipientProfile = profiles.find((p) => p.id === msg.recipient_id);

  if (
    !senderProfile ||
    !recipientProfile ||
    senderProfile.role === 'admin' ||
    senderProfile.role === 'sub_admin' ||
    recipientProfile.role === 'admin' ||
    recipientProfile.role === 'sub_admin'
  ) {
    return jsonResponse({ ok: true, skipped: true });
  }

  // 4. Confirm active friendship exists between sender and recipient
  const { data: friendshipRow, error: friendshipErr } = await adminClient
    .from('friendships')
    .select('id')
    .eq('status', 'accepted')
    .or(
      `and(requester_id.eq.${msg.sender_id},addressee_id.eq.${msg.recipient_id}),and(requester_id.eq.${msg.recipient_id},addressee_id.eq.${msg.sender_id})`,
    )
    .limit(1)
    .maybeSingle();

  if (friendshipErr) {
    return jsonResponse({ error: friendshipErr.message }, 500);
  }
  if (!friendshipRow) {
    return jsonResponse({ error: 'Confirmed friendship required.' }, 403);
  }

  // 5. Ensure VAPID secrets exist before claiming delivery row
  if (!vapidPublicKey || !vapidPrivateKey) {
    return jsonResponse(
      { error: 'VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are not configured.' },
      503,
    );
  }

  // 6. Claim deduplication lock for this chat_message_id
  const { error: claimErr } = await adminClient
    .from('chat_push_deliveries')
    .insert({
      chat_message_id: msg.id,
      recipient_id: msg.recipient_id,
    });

  if (claimErr) {
    if ((claimErr as { code?: string }).code === '23505') {
      return jsonResponse({ ok: true, deduplicated: true });
    }
    return jsonResponse({ error: claimErr.message }, 500);
  }

  // 7. Fetch all active push subscriptions for the recipient (multi-device support)
  const { data: subsData, error: subsErr } = await adminClient
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth_key, failure_count')
    .eq('user_id', msg.recipient_id)
    .eq('is_active', true);

  if (subsErr) {
    return jsonResponse({ error: subsErr.message }, 500);
  }

  const subscriptions = (subsData || []) as PushSubscriptionRecord[];
  if (subscriptions.length === 0) {
    return jsonResponse({ ok: true, attempted: 0, sent: 0 });
  }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

  const senderName = (senderProfile.name || '').trim() || 'Diadikasia Friend';
  const { title, body } = buildNotificationContent(msg, senderName);
  const payload = JSON.stringify({
    title,
    body,
    tag: `diadikasia-chat-${msg.id}`,
    data: {
      url: `/?chat=${msg.sender_id}&msg=${msg.id}`,
      chatUserId: msg.sender_id,
      messageId: msg.id,
      msgType: msg.msg_type,
      senderName,
    },
  });

  let sentCount = 0;
  let expiredCleanedCount = 0;
  let failedCount = 0;
  const nowIso = new Date().toISOString();

  await Promise.allSettled(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth_key,
            },
          },
          payload,
          { TTL: 86400 },
        );

        sentCount += 1;
        await adminClient
          .from('push_subscriptions')
          .update({
            last_used_at: nowIso,
            failure_count: 0,
            last_error: null,
          })
          .eq('id', sub.id);
      } catch (err) {
        const statusCode =
          typeof (err as { statusCode?: unknown })?.statusCode === 'number'
            ? (err as { statusCode: number }).statusCode
            : 0;
        const errMessage =
          err instanceof Error
            ? err.message
            : typeof err === 'string'
            ? err
            : 'Push delivery failed';

        // 404 (Not Found) and 410 (Gone) indicate an expired or unsubscribed endpoint
        if (statusCode === 404 || statusCode === 410) {
          expiredCleanedCount += 1;
          await adminClient
            .from('push_subscriptions')
            .delete()
            .eq('id', sub.id);
          return;
        }

        failedCount += 1;
        const nextFailureCount = (sub.failure_count || 0) + 1;
        await adminClient
          .from('push_subscriptions')
          .update({
            failure_count: nextFailureCount,
            is_active: nextFailureCount < 10,
            last_error: errMessage.slice(0, 300),
          })
          .eq('id', sub.id);
      }
    }),
  );

  await adminClient
    .from('chat_push_deliveries')
    .update({
      attempted_count: subscriptions.length,
      sent_count: sentCount,
      expired_cleaned_count: expiredCleanedCount,
    })
    .eq('chat_message_id', msg.id);

  return jsonResponse({
    ok: true,
    attempted: subscriptions.length,
    sent: sentCount,
    expiredCleaned: expiredCleanedCount,
    failed: failedCount,
  });
});
