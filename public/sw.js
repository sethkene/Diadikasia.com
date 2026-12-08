/* Diadikasia Web Push Service Worker */

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sanitizeChatUserId(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return UUID_REGEX.test(trimmed) ? trimmed : '';
}

function buildSafeChatPath(chatUserId, messageId) {
  const safeId = sanitizeChatUserId(chatUserId);
  if (!safeId) return '/';
  const params = new URLSearchParams();
  params.set('chat', safeId);
  if (typeof messageId === 'number' && Number.isFinite(messageId)) {
    params.set('msg', String(messageId));
  }
  return '/?' + params.toString();
}

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json() || {};
    } catch {
      try {
        const text = event.data.text();
        if (text) payload = { body: text };
      } catch {
        payload = {};
      }
    }
  }

  const rawData =
    payload && typeof payload.data === 'object' && payload.data !== null
      ? payload.data
      : {};

  const chatUserId = sanitizeChatUserId(rawData.chatUserId);
  const messageId =
    typeof rawData.messageId === 'number' && Number.isFinite(rawData.messageId)
      ? rawData.messageId
      : null;

  const title =
    typeof payload.title === 'string' && payload.title.trim()
      ? payload.title.trim().slice(0, 120)
      : 'New message on Diadikasia';

  const body =
    typeof payload.body === 'string' && payload.body.trim()
      ? payload.body.trim().slice(0, 240)
      : 'You have received a new direct message.';

  const tag =
    typeof payload.tag === 'string' && payload.tag.trim()
      ? payload.tag.trim().slice(0, 100)
      : messageId !== null
      ? 'diadikasia-chat-' + messageId
      : chatUserId
      ? 'diadikasia-chat-' + chatUserId
      : 'diadikasia-chat';

  const targetUrl = buildSafeChatPath(chatUserId, messageId);

  const options = {
    body,
    icon: '/assets/icons/icon-192.png',
    badge: '/assets/icons/icon-192.png',
    tag,
    renotify: true,
    data: {
      url: targetUrl,
      chatUserId,
      messageId,
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const data =
    event.notification &&
    typeof event.notification.data === 'object' &&
    event.notification.data !== null
      ? event.notification.data
      : {};

  const chatUserId = sanitizeChatUserId(data.chatUserId);
  const messageId =
    typeof data.messageId === 'number' && Number.isFinite(data.messageId)
      ? data.messageId
      : null;
  const targetPath = buildSafeChatPath(chatUserId, messageId);
  const targetAbsoluteUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        const sameOriginClients = windowClients.filter((client) => {
          try {
            return new URL(client.url).origin === self.location.origin;
          } catch {
            return false;
          }
        });

        const preferredClient =
          sameOriginClients.find((client) => client.focused) ||
          sameOriginClients[0];

        if (preferredClient) {
          preferredClient.postMessage({
            type: 'DIADIKASIA_OPEN_CHAT',
            chatUserId,
            messageId,
            url: targetPath,
          });
          if ('focus' in preferredClient) {
            return preferredClient.focus();
          }
          return preferredClient;
        }

        if (self.clients.openWindow) {
          return self.clients.openWindow(targetAbsoluteUrl);
        }
        return undefined;
      }),
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  const applicationServerKey =
    event.oldSubscription &&
    event.oldSubscription.options &&
    event.oldSubscription.options.applicationServerKey;

  if (!applicationServerKey) return;

  event.waitUntil(
    self.registration.pushManager
      .subscribe({
        userVisibleOnly: true,
        applicationServerKey,
      })
      .then(async () => {
        const windowClients = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        });
        for (const client of windowClients) {
          client.postMessage({ type: 'DIADIKASIA_PUSH_SUBSCRIPTION_CHANGED' });
        }
      })
      .catch(() => {
        // Subscription renewal will happen when the user next opens the app
      }),
  );
});
