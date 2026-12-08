import {
  isSupabaseConfigured,
  supabase,
  supabaseConfigError,
} from '../lib/supabase';
import { isNativeApp } from '../utils/native';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PENDING_CHAT_STORAGE_KEY = 'diadikasia_pending_chat_user_v1';

export type WebPushStatus =
  | 'native'
  | 'unsupported'
  | 'ios_needs_install'
  | 'missing_vapid_key'
  | 'invalid_vapid_key'
  | 'denied'
  | 'enabled'
  | 'ready';

export interface WebPushStateSnapshot {
  status: WebPushStatus;
  permission: NotificationPermission | 'unsupported';
  iosDevice: boolean;
  standalonePwa: boolean;
  hasSubscription: boolean;
  vapidConfigured: boolean;
  vapidError?: string;
}

export function isValidChatUserId(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

export function getVapidPublicKey(): string {
  const raw = import.meta.env.VITE_VAPID_PUBLIC_KEY;
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().replace(/^['"]|['"]$/g, '').trim();
  if (!cleaned || cleaned.includes('YOUR_VAPID_PUBLIC_KEY')) return '';
  return cleaned;
}

export function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iphone|ipad|ipod/i.test(ua)) return true;
  // iPadOS 13+ reports Macintosh in userAgent with multi-touch support
  return (
    navigator.platform === 'MacIntel' &&
    typeof navigator.maxTouchPoints === 'number' &&
    navigator.maxTouchPoints > 1
  );
}

export function isStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false;
  const displayModeStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone =
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return displayModeStandalone || iosStandalone;
}

export function isBrowserWebPushSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  return (
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

function detectPushPlatform(): 'android_web' | 'ios_pwa' | 'desktop_web' | 'web' {
  if (isIOSDevice() && isStandalonePWA()) return 'ios_pwa';
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  if (/android/i.test(ua)) return 'android_web';
  if (ua && !/mobile|tablet/i.test(ua)) return 'desktop_web';
  return 'web';
}

export function urlBase64ToUint8Array(
  base64String: string,
): Uint8Array<ArrayBuffer> {
  const normalized = base64String.trim().replace(/\s+/g, '');
  const padding = '='.repeat((4 - (normalized.length % 4)) % 4);
  const base64 = (normalized + padding)
    .replace(/-/g, '+')
    .replace(/_/g, '/');

  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function decodeAndValidateVapidPublicKey(vapidPublicKey: string): {
  applicationServerKey?: Uint8Array<ArrayBuffer>;
  error?: string;
} {
  const normalized = vapidPublicKey.trim().replace(/\s+/g, '');
  if (!normalized) {
    return {
      error: 'Web Push public key (VITE_VAPID_PUBLIC_KEY) is not configured.',
    };
  }

  if (!/^[A-Za-z0-9\-_]+={0,2}$/.test(normalized)) {
    return {
      error:
        'VITE_VAPID_PUBLIC_KEY contains invalid characters. Expected a Base64URL-encoded uncompressed P-256 public key.',
    };
  }

  try {
    const keyBytes = urlBase64ToUint8Array(normalized);
    if (keyBytes.byteLength !== 65 || keyBytes[0] !== 0x04) {
      const firstByteHex =
        keyBytes.byteLength > 0
          ? `0x${keyBytes[0].toString(16).padStart(2, '0')}`
          : 'none';
      return {
        error: `Invalid VITE_VAPID_PUBLIC_KEY: decoded ${keyBytes.byteLength} bytes starting with ${firstByteHex}; expected an uncompressed 65-byte P-256 key starting with 0x04 (87 Base64URL characters starting with "B"). Check your environment variable / Secrets.`,
      };
    }
    return { applicationServerKey: keyBytes };
  } catch {
    return {
      error:
        'Unable to decode VITE_VAPID_PUBLIC_KEY as Base64URL. Verify the full public key is configured.',
    };
  }
}

function uint8ArraysEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

async function ensureServiceWorkerRegistration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration('/');
  if (!existing) {
    await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  }
  return navigator.serviceWorker.ready;
}

async function getExistingPushSubscription(): Promise<PushSubscription | null> {
  if (!isBrowserWebPushSupported()) return null;
  try {
    const registration = await navigator.serviceWorker.getRegistration('/');
    if (!registration) return null;
    return await registration.pushManager.getSubscription();
  } catch {
    return null;
  }
}

async function persistSubscriptionToSupabase(
  subscription: PushSubscription,
): Promise<{ error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: supabaseConfigError };
  }

  const json = subscription.toJSON();
  const endpoint = (json.endpoint || subscription.endpoint || '').trim();
  const p256dh = (json.keys?.p256dh || '').trim();
  const authKey = (json.keys?.auth || '').trim();

  if (!endpoint || !p256dh || !authKey) {
    return {
      error: 'Browser push subscription is missing required encryption keys.',
    };
  }

  const { error } = await supabase.rpc('register_push_subscription', {
    p_endpoint: endpoint,
    p_p256dh: p256dh,
    p_auth_key: authKey,
    p_platform: detectPushPlatform(),
    p_user_agent:
      typeof navigator !== 'undefined'
        ? (navigator.userAgent || '').slice(0, 300)
        : '',
  });

  if (error) {
    return { error: error.message };
  }
  return {};
}

export async function getWebPushState(): Promise<WebPushStateSnapshot> {
  const iosDevice = isIOSDevice();
  const standalonePwa = isStandalonePWA();
  const vapidConfigured = getVapidPublicKey().length > 0;

  if (isNativeApp()) {
    return {
      status: 'native',
      permission: 'unsupported',
      iosDevice,
      standalonePwa,
      hasSubscription: false,
      vapidConfigured,
    };
  }

  // On iOS/iPadOS Safari, Web Push APIs are unavailable until installed to Home Screen.
  // Never attempt permission prompts from a regular Safari browser tab.
  if (iosDevice && !standalonePwa) {
    return {
      status: 'ios_needs_install',
      permission: 'Notification' in window ? Notification.permission : 'default',
      iosDevice,
      standalonePwa,
      hasSubscription: false,
      vapidConfigured,
    };
  }

  if (!isBrowserWebPushSupported()) {
    return {
      status: 'unsupported',
      permission: 'unsupported',
      iosDevice,
      standalonePwa,
      hasSubscription: false,
      vapidConfigured,
    };
  }

  const permission = Notification.permission;
  const vapidPublicKey = getVapidPublicKey();
  if (!vapidPublicKey) {
    return {
      status: 'missing_vapid_key',
      permission,
      iosDevice,
      standalonePwa,
      hasSubscription: false,
      vapidConfigured: false,
    };
  }

  const decodedKey = decodeAndValidateVapidPublicKey(vapidPublicKey);
  if (!decodedKey.applicationServerKey) {
    return {
      status: 'invalid_vapid_key',
      permission,
      iosDevice,
      standalonePwa,
      hasSubscription: false,
      vapidConfigured: false,
      vapidError: decodedKey.error,
    };
  }

  if (permission === 'denied') {
    return {
      status: 'denied',
      permission,
      iosDevice,
      standalonePwa,
      hasSubscription: false,
      vapidConfigured: true,
    };
  }

  const existingSub = await getExistingPushSubscription();
  const enabled = permission === 'granted' && existingSub !== null;

  return {
    status: enabled ? 'enabled' : 'ready',
    permission,
    iosDevice,
    standalonePwa,
    hasSubscription: existingSub !== null,
    vapidConfigured: true,
  };
}

export async function enableWebPushForUser(): Promise<{
  snapshot: WebPushStateSnapshot;
  error?: string;
}> {
  if (isNativeApp()) {
    return {
      snapshot: await getWebPushState(),
      error: 'Web Push is only available in the web browser or installed PWA.',
    };
  }

  if (isIOSDevice() && !isStandalonePWA()) {
    return {
      snapshot: await getWebPushState(),
      error:
        'On iPhone and iPad, add Diadikasia to your Home Screen first, then open it from the Home Screen icon to enable notifications.',
    };
  }

  if (!isBrowserWebPushSupported()) {
    return {
      snapshot: await getWebPushState(),
      error: 'This browser does not support Web Push notifications.',
    };
  }

  const vapidPublicKey = getVapidPublicKey();
  const decodedKey = decodeAndValidateVapidPublicKey(vapidPublicKey);
  if (!decodedKey.applicationServerKey) {
    return {
      snapshot: await getWebPushState(),
      error:
        decodedKey.error ||
        'Web Push public key (VITE_VAPID_PUBLIC_KEY) is not configured.',
    };
  }
  const applicationServerKey = decodedKey.applicationServerKey;

  if (!isSupabaseConfigured || !supabase) {
    return {
      snapshot: await getWebPushState(),
      error: supabaseConfigError,
    };
  }

  try {
    const registration = await ensureServiceWorkerRegistration();

    let permission = Notification.permission;
    if (permission === 'default') {
      permission = await Notification.requestPermission();
    }

    if (permission !== 'granted') {
      return {
        snapshot: await getWebPushState(),
        error:
          permission === 'denied'
            ? 'Notification permission was blocked in browser settings.'
            : 'Notification permission was not granted.',
      };
    }

    let subscription = await registration.pushManager.getSubscription();
    if (subscription?.options?.applicationServerKey) {
      const existingKey = new Uint8Array(
        subscription.options.applicationServerKey,
      );
      if (!uint8ArraysEqual(existingKey, applicationServerKey)) {
        await subscription.unsubscribe();
        subscription = null;
      }
    }

    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey,
      });
    }

    const saveRes = await persistSubscriptionToSupabase(subscription);
    if (saveRes.error) {
      return {
        snapshot: await getWebPushState(),
        error: saveRes.error,
      };
    }

    return { snapshot: await getWebPushState() };
  } catch (err) {
    return {
      snapshot: await getWebPushState(),
      error:
        err instanceof Error
          ? err.message
          : 'Unable to enable push notifications.',
    };
  }
}

export async function disableWebPushForUser(options?: {
  unsubscribeBrowser?: boolean;
}): Promise<{
  snapshot: WebPushStateSnapshot;
  error?: string;
}> {
  const unsubscribeBrowser = options?.unsubscribeBrowser ?? true;

  if (isNativeApp() || !isBrowserWebPushSupported()) {
    return { snapshot: await getWebPushState() };
  }

  try {
    const existing = await getExistingPushSubscription();
    if (existing) {
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase.rpc('unregister_push_subscription', {
          p_endpoint: existing.endpoint,
        });
        if (error) {
          return {
            snapshot: await getWebPushState(),
            error: error.message,
          };
        }
      }
      if (unsubscribeBrowser) {
        await existing.unsubscribe();
      }
    }

    return { snapshot: await getWebPushState() };
  } catch (err) {
    return {
      snapshot: await getWebPushState(),
      error:
        err instanceof Error
          ? err.message
          : 'Unable to disable push notifications.',
    };
  }
}

export async function syncExistingPushSubscription(): Promise<void> {
  if (
    isNativeApp() ||
    !isSupabaseConfigured ||
    !supabase ||
    !isBrowserWebPushSupported() ||
    (isIOSDevice() && !isStandalonePWA()) ||
    !getVapidPublicKey()
  ) {
    return;
  }

  if (Notification.permission !== 'granted') return;

  try {
    await ensureServiceWorkerRegistration();
    const existing = await getExistingPushSubscription();
    if (!existing) return;
    await persistSubscriptionToSupabase(existing);
  } catch {
    // Silent background sync must never interrupt app startup
  }
}

export function storePendingChatUser(userId: string): void {
  if (!isValidChatUserId(userId)) return;
  try {
    localStorage.setItem(PENDING_CHAT_STORAGE_KEY, userId.trim());
  } catch {
    // ignore storage errors
  }
}

export function readPendingChatUser(): string | null {
  try {
    const val = localStorage.getItem(PENDING_CHAT_STORAGE_KEY);
    return isValidChatUserId(val) ? val.trim() : null;
  } catch {
    return null;
  }
}

export function clearPendingChatUser(): void {
  try {
    localStorage.removeItem(PENDING_CHAT_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function capturePendingChatFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const url = new URL(window.location.href);
    const chatParam = url.searchParams.get('chat');
    const hasChatParam = url.searchParams.has('chat');
    const hasMsgParam = url.searchParams.has('msg');

    let captured: string | null = null;
    if (isValidChatUserId(chatParam)) {
      captured = chatParam.trim();
      storePendingChatUser(captured);
    }

    if ((hasChatParam || hasMsgParam) && window.history?.replaceState) {
      url.searchParams.delete('chat');
      url.searchParams.delete('msg');
      const cleanRelative = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState(null, '', cleanRelative || '/');
    }

    return captured || readPendingChatUser();
  } catch {
    return readPendingChatUser();
  }
}
