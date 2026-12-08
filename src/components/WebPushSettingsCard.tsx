import React, { useCallback, useEffect, useState } from 'react';
import { Bell, BellOff, Share, Smartphone } from 'lucide-react';
import {
  disableWebPushForUser,
  enableWebPushForUser,
  getWebPushState,
  type WebPushStateSnapshot,
} from '../services/push';

interface WebPushSettingsCardProps {
  onToast?: (msg: string) => void;
}

export const WebPushSettingsCard: React.FC<WebPushSettingsCardProps> = ({
  onToast,
}) => {
  const [snapshot, setSnapshot] = useState<WebPushStateSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const refreshState = useCallback(async () => {
    const next = await getWebPushState();
    setSnapshot(next);
  }, []);

  useEffect(() => {
    void refreshState();
  }, [refreshState]);

  if (!snapshot || snapshot.status === 'native') {
    return null;
  }

  const handleEnable = async () => {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await enableWebPushForUser();
      setSnapshot(res.snapshot);
      if (res.error) {
        setErrorMsg(res.error);
      } else {
        onToast?.('Direct message notifications enabled on this device.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async () => {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await disableWebPushForUser({ unsubscribeBrowser: true });
      setSnapshot(res.snapshot);
      if (res.error) {
        setErrorMsg(res.error);
      } else {
        onToast?.('Direct message notifications turned off on this device.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          {snapshot.status === 'enabled' ? (
            <Bell className="w-4 h-4 text-teal-600 mt-0.5 shrink-0" />
          ) : (
            <BellOff className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
          )}
          <div className="min-w-0">
            <div className="font-display font-bold text-sm text-slate-900">
              Chat push notifications
            </div>
            <p className="text-xs text-slate-600 mt-0.5 leading-snug">
              Receive alerts on this device when a confirmed friend sends you a
              direct message.
            </p>
          </div>
        </div>

        {snapshot.status === 'enabled' && (
          <span className="text-[11px] font-semibold text-emerald-700 shrink-0">
            Active
          </span>
        )}
      </div>

      {snapshot.status === 'ios_needs_install' && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5 text-xs text-slate-700">
          <div className="font-semibold text-slate-900 flex items-center gap-1.5">
            <Smartphone className="w-3.5 h-3.5 text-teal-600 shrink-0" />
            <span>Install to Home Screen for iPhone alerts</span>
          </div>
          <p className="leading-relaxed">
            iPhone Safari enables Web Push notifications only after adding the
            app to your Home Screen:
          </p>
          <ol className="list-decimal pl-4 space-y-1 text-slate-700">
            <li>
              Tap <span className="inline-flex items-center gap-0.5 font-semibold"><Share className="w-3 h-3" /> Share</span> in Safari.
            </li>
            <li>
              Select <span className="font-semibold">Add to Home Screen</span>.
            </li>
            <li>
              Open <span className="font-semibold">Diadikasia</span> from your
              Home Screen icon, then return here to enable alerts.
            </li>
          </ol>
        </div>
      )}

      {snapshot.status === 'unsupported' && (
        <p className="text-xs text-slate-500 leading-snug">
          Push notifications are not supported in this browser. Try Chrome on
          Android/desktop or Safari on macOS/iOS Home Screen.
        </p>
      )}

      {snapshot.status === 'missing_vapid_key' && (
        <p className="text-xs text-amber-700 leading-snug">
          Push notifications are not configured yet (missing{' '}
          <code className="font-mono text-[11px]">VITE_VAPID_PUBLIC_KEY</code>
          ).
        </p>
      )}

      {snapshot.status === 'invalid_vapid_key' && (
        <p className="text-xs text-red-700 leading-snug" role="alert">
          {snapshot.vapidError ||
            'VITE_VAPID_PUBLIC_KEY is invalid. Expected an uncompressed 65-byte P-256 public key.'}
        </p>
      )}

      {snapshot.status === 'denied' && (
        <p className="text-xs text-red-700 leading-snug">
          Notifications are currently blocked by your browser. Allow
          notifications for this site in browser settings, then reload.
        </p>
      )}

      {errorMsg && (
        <p className="text-xs font-medium text-red-700" role="alert">
          {errorMsg}
        </p>
      )}

      {snapshot.status === 'ready' && (
        <button
          type="button"
          onClick={() => void handleEnable()}
          disabled={busy}
          className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold min-h-[40px] transition-colors"
        >
          <Bell className="w-3.5 h-3.5" />
          <span>{busy ? 'Enabling…' : 'Enable notifications on this device'}</span>
        </button>
      )}

      {snapshot.status === 'enabled' && (
        <button
          type="button"
          onClick={() => void handleDisable()}
          disabled={busy}
          className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-800 text-xs font-semibold min-h-[40px] transition-colors"
        >
          <BellOff className="w-3.5 h-3.5 text-slate-500" />
          <span>{busy ? 'Updating…' : 'Turn off on this device'}</span>
        </button>
      )}
    </div>
  );
};
