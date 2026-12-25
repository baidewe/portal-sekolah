import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  CheckCheck,
  Moon,
  Volume2,
  VolumeX,
  Settings2,
  Sparkles,
  AlertTriangle,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTenant } from '../../foundation/tenant/TenantContext';
import { useVirtualMode } from '../../contexts/VirtualModeContext';

interface InboxItem {
  id: string;
  category: string;
  tier: 'soft' | 'urgent';
  title: string;
  body: string;
  deepLink: string;
  isRead: boolean;
  createdAt: number;
}

interface NotifPrefs {
  quietEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  soundEnabled: boolean;
  tzOffsetMinutes: number;
}

const DEFAULT_PREFS: NotifPrefs = {
  quietEnabled: true,
  quietStart: '21:00',
  quietEnd: '06:00',
  soundEnabled: true,
  tzOffsetMinutes: 420,
};

interface EduOSNativeBridge {
  isNativeApp?: () => boolean;
  getAppVersion?: () => string;
  getFcmToken?: () => string;
  requestNotificationPermission?: () => boolean;
  syncUnreadBadge?: (count: number) => void;
  playTestChime?: (tier: string) => void;
}

function getNativeBridge(): EduOSNativeBridge | null {
  if (typeof window === 'undefined') return null;
  const b = (window as any).EduOSNative as EduOSNativeBridge | undefined;
  return b && typeof b.isNativeApp === 'function' && b.isNativeApp() ? b : null;
}

/**
 * Plays a subtle, elegant 2-note chime via Web Audio API for desktop/in-app fallback.
 */
function playWebChime(tier: 'soft' | 'urgent') {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = tier === 'urgent' ? [659.25, 880, 1046.5] : [523.25, 659.25];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(tier === 'urgent' ? 0.16 : 0.11, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.45);
    });
    setTimeout(() => {
      ctx.close().catch(() => null);
    }, 1000);
  } catch {
    // ignore autoplay restriction
  }
}

function isQuietNowLocal(prefs: NotifPrefs): boolean {
  if (!prefs.quietEnabled) return false;
  const now = new Date();
  const cur = now.getHours() * 60 + now.getMinutes();
  const parse = (s: string, fb: number) => {
    const m = s.match(/^(\d{1,2}):(\d{2})$/);
    return m ? Number(m[1]) * 60 + Number(m[2]) : fb;
  };
  const start = parse(prefs.quietStart, 21 * 60);
  const end = parse(prefs.quietEnd, 6 * 60);
  if (start === end) return false;
  return start < end ? cur >= start && cur < end : cur >= start || cur < end;
}

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} jam lalu`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay} hari lalu`;
}

function categoryMeta(cat: string): { label: string; cls: string } {
  switch (cat) {
    case 'piket':
      return { label: 'Guru Piket', cls: 'bg-rose-100 text-rose-800 border-rose-200' };
    case 'sop_absensi':
      return { label: 'SOP Absensi KS', cls: 'bg-rose-100 text-rose-800 border-rose-200' };
    case 'academic':
      return { label: 'Prota/Promes', cls: 'bg-indigo-100 text-indigo-800 border-indigo-200' };
    case 'schedule':
      return { label: 'Jadwal KBM/Ujian', cls: 'bg-blue-100 text-blue-800 border-blue-200' };
    case 'feedback':
      return { label: 'Feedback Siswa', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
    case 'announcement':
      return { label: 'Pengumuman KS', cls: 'bg-amber-100 text-amber-900 border-amber-200' };
    case 'task':
      return { label: 'Supervisi', cls: 'bg-purple-100 text-purple-800 border-purple-200' };
    default:
      return { label: 'Portal', cls: 'bg-gray-100 text-gray-700 border-gray-200' };
  }
}

export async function unregisterCurrentDeviceToken(): Promise<void> {
  try {
    const bridge = getNativeBridge();
    const token = bridge?.getFcmToken ? String(bridge.getFcmToken() || '').trim() : '';
    await fetch('/api/notifications/unregister-token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ fcmToken: token || undefined }),
    });
    if (bridge?.syncUnreadBadge) {
      bridge.syncUnreadBadge(0);
    }
  } catch {
    // non-blocking on logout
  }
}

export default function NotificationBellMenu() {
  const { profile, isPublicDemo } = useAuth();
  const { activeTenant } = useTenant();
  const { isVirtualMode } = useVirtualMode();

  const [open, setOpen] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [items, setItems] = useState<InboxItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [prefs, setPrefs] = useState<NotifPrefs>(DEFAULT_PREFS);
  const [fcmConfigured, setFcmConfigured] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [testingTier, setTestingTier] = useState<'soft' | 'urgent' | null>(null);
  const [statusMsg, setStatusMsg] = useState('');

  const lastSeenTopIdRef = useRef<string | null>(null);
  const registeredTokenRef = useRef<string>('');
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const registerFcmTokenIfAvailable = useCallback(
    async (explicitToken?: string) => {
      if (!profile?.uid || isPublicDemo || isVirtualMode) return;
      const bridge = getNativeBridge();
      const token = (explicitToken || bridge?.getFcmToken?.() || '').trim();
      if (!token || token.length < 20 || token === registeredTokenRef.current) return;
      try {
        const res = await fetch('/api/notifications/register-token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            fcmToken: token,
            tenantId: activeTenant?.id || 'default',
            platform: 'android',
            appVersion: bridge?.getAppVersion?.() || '',
          }),
        });
        if (res.ok) {
          registeredTokenRef.current = token;
        }
      } catch {
        // retry on next cycle
      }
    },
    [profile?.uid, activeTenant?.id, isPublicDemo, isVirtualMode],
  );

  const fetchInbox = useCallback(
    async (allowChime = false) => {
      if (!profile?.uid || isPublicDemo || isVirtualMode) return;
      try {
        const res = await fetch('/api/notifications/inbox?limit=30', {
          credentials: 'include',
        });
        if (!res.ok) return;
        const json = await res.json().catch(() => null);
        if (!json?.success) return;

        const nextItems: InboxItem[] = Array.isArray(json.items) ? json.items : [];
        const nextUnread = Number(json.unreadCount || 0);
        const nextPrefs: NotifPrefs = json.prefs ? { ...DEFAULT_PREFS, ...json.prefs } : DEFAULT_PREFS;

        setItems(nextItems);
        setUnreadCount(nextUnread);
        setPrefs(nextPrefs);
        setFcmConfigured(Boolean(json.fcmConfigured));

        const bridge = getNativeBridge();
        if (bridge?.syncUnreadBadge) {
          bridge.syncUnreadBadge(nextUnread);
        }

        const topUnread = nextItems.find((i) => !i.isRead);
        if (
          allowChime &&
          topUnread &&
          lastSeenTopIdRef.current &&
          topUnread.id !== lastSeenTopIdRef.current &&
          nextPrefs.soundEnabled &&
          !isQuietNowLocal(nextPrefs)
        ) {
          // Only play Web Audio chime when NOT already handled by native FCM push
          if (!bridge || !json.fcmConfigured) {
            playWebChime(topUnread.tier);
          }
        }
        if (topUnread) {
          lastSeenTopIdRef.current = topUnread.id;
        } else if (nextItems[0]) {
          lastSeenTopIdRef.current = nextItems[0].id;
        }
      } catch {
        // silent background check
      }
    },
    [profile?.uid, isPublicDemo, isVirtualMode],
  );

  // Initial load + Android native permission & FCM token registration
  useEffect(() => {
    if (!profile?.uid || isPublicDemo || isVirtualMode) return;
    const bridge = getNativeBridge();
    if (bridge?.requestNotificationPermission) {
      try {
        bridge.requestNotificationPermission();
      } catch {
        // ignore
      }
    }
    void registerFcmTokenIfAvailable();
    void fetchInbox(false);

    const onNativeToken = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      const tok = typeof detail === 'string' ? detail : detail?.token;
      if (tok) void registerFcmTokenIfAvailable(String(tok));
    };
    window.addEventListener('eduos-fcm-token', onNativeToken);

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchInbox(true);
        void registerFcmTokenIfAvailable();
      }
    }, 60_000);

    return () => {
      window.removeEventListener('eduos-fcm-token', onNativeToken);
      window.clearInterval(timer);
    };
  }, [profile?.uid, isPublicDemo, isVirtualMode, fetchInbox, registerFcmTokenIfAvailable]);

  // Close dropdown on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  if (!profile || isPublicDemo) return null;

  const handleMarkRead = async (id?: string, all = false) => {
    try {
      const res = await fetch('/api/notifications/mark-read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(all ? { all: true } : { id }),
      });
      const json = await res.json().catch(() => null);
      if (json?.success) {
        const nextUnread = Number(json.unreadCount || 0);
        setUnreadCount(nextUnread);
        setItems((prev) =>
          prev.map((it) => (all || it.id === id ? { ...it, isRead: true } : it)),
        );
        const bridge = getNativeBridge();
        if (bridge?.syncUnreadBadge) {
          bridge.syncUnreadBadge(nextUnread);
        }
      }
    } catch {
      // ignore
    }
  };

  const handleSavePrefs = async (next: NotifPrefs) => {
    setPrefs(next);
    setSavingPrefs(true);
    setStatusMsg('');
    try {
      const res = await fetch('/api/notifications/prefs', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          ...next,
          tzOffsetMinutes: -new Date().getTimezoneOffset(),
          tenantId: activeTenant?.id || 'default',
        }),
      });
      if (res.ok) {
        setStatusMsg('Pengaturan suara & jam tenang tersimpan.');
        setTimeout(() => setStatusMsg(''), 3000);
      }
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleTestChime = async (tier: 'soft' | 'urgent') => {
    setTestingTier(tier);
    setStatusMsg('');
    const bridge = getNativeBridge();
    if (bridge?.playTestChime) {
      try {
        bridge.playTestChime(tier);
      } catch {
        playWebChime(tier);
      }
    } else {
      playWebChime(tier);
    }
    try {
      const res = await fetch('/api/notifications/test-self', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ tier, tenantId: activeTenant?.id || 'default' }),
      });
      const json = await res.json().catch(() => null);
      if (json?.success) {
        setStatusMsg(
          json.fcmSentCount > 0
            ? 'Tes notif push & suara terkirim ke HP Anda!'
            : 'Tes notif masuk ke kotak masuk (suara diputar lokal).',
        );
        await fetchInbox(false);
      }
    } finally {
      setTestingTier(null);
    }
  };

  const isNative = Boolean(getNativeBridge());

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void fetchInbox(false);
        }}
        className="relative p-2 rounded-full text-gray-500 hover:text-blue-600 hover:bg-blue-50 transition-colors"
        title="Notifikasi & Jam Tenang"
        aria-label="Notifikasi"
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow-xs">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed sm:absolute right-3 sm:right-0 top-16 sm:top-auto sm:mt-2 w-[calc(100vw-24px)] sm:w-96 max-w-md bg-white rounded-2xl shadow-xl border border-gray-200 z-50 overflow-hidden">
          {/* Header */}
          <div className="px-4 py-3 bg-slate-50 border-b border-gray-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-blue-600" />
              <span className="font-bold text-sm text-gray-900">Notifikasi</span>
              {unreadCount > 0 && (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                  {unreadCount} baru
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => handleMarkRead(undefined, true)}
                  className="text-[11px] font-semibold text-blue-600 hover:bg-blue-50 px-2 py-1 rounded-lg inline-flex items-center gap-1"
                  title="Tandai semua dibaca"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Baca Semua
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowSettings((s) => !s)}
                className={`p-1.5 rounded-lg transition-colors ${
                  showSettings ? 'bg-blue-100 text-blue-700' : 'text-gray-500 hover:bg-gray-200/70'
                }`}
                title="Pengaturan Suara & Jam Tenang"
              >
                <Settings2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Quiet Hours & Sound Settings Drawer */}
          {showSettings && (
            <div className="p-4 bg-blue-50/50 border-b border-blue-100 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800 flex items-center gap-1.5">
                  {prefs.soundEnabled ? (
                    <Volume2 className="w-4 h-4 text-blue-600" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-gray-400" />
                  )}
                  Suara Notifikasi Elegan
                </span>
                <button
                  type="button"
                  disabled={savingPrefs}
                  onClick={() => handleSavePrefs({ ...prefs, soundEnabled: !prefs.soundEnabled })}
                  className={`px-2.5 py-1 rounded-full font-bold transition-colors ${
                    prefs.soundEnabled ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-600'
                  }`}
                >
                  {prefs.soundEnabled ? 'Aktif' : 'Senyap'}
                </button>
              </div>

              <div className="space-y-2 pt-2 border-t border-blue-100">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800 flex items-center gap-1.5">
                    <Moon className="w-4 h-4 text-indigo-600" />
                    Jam Tenang (Quiet Hours)
                  </span>
                  <button
                    type="button"
                    disabled={savingPrefs}
                    onClick={() => handleSavePrefs({ ...prefs, quietEnabled: !prefs.quietEnabled })}
                    className={`px-2.5 py-1 rounded-full font-bold transition-colors ${
                      prefs.quietEnabled ? 'bg-indigo-600 text-white' : 'bg-gray-200 text-gray-600'
                    }`}
                  >
                    {prefs.quietEnabled ? 'Aktif' : 'Nonaktif'}
                  </button>
                </div>

                {prefs.quietEnabled && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-gray-600 mb-0.5">Mulai Senyap</label>
                      <input
                        type="time"
                        value={prefs.quietStart}
                        onChange={(e) => handleSavePrefs({ ...prefs, quietStart: e.target.value })}
                        className="w-full border border-blue-200 rounded-lg px-2 py-1 bg-white text-xs font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-gray-600 mb-0.5">Selesai Senyap</label>
                      <input
                        type="time"
                        value={prefs.quietEnd}
                        onChange={(e) => handleSavePrefs({ ...prefs, quietEnd: e.target.value })}
                        className="w-full border border-blue-200 rounded-lg px-2 py-1 bg-white text-xs font-semibold"
                      />
                    </div>
                  </div>
                )}
                <p className="text-[11px] text-gray-500">
                  Saat Jam Tenang, notifikasi tetap masuk &amp; memperbarui angka badge tanpa membunyikan suara.
                </p>
              </div>

              <div className="flex flex-wrap gap-2 pt-2 border-t border-blue-100">
                <button
                  type="button"
                  disabled={testingTier !== null}
                  onClick={() => handleTestChime('soft')}
                  className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-blue-200 text-blue-700 font-bold hover:bg-blue-50 disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Tes Chime Lembut
                </button>
                <button
                  type="button"
                  disabled={testingTier !== null}
                  onClick={() => handleTestChime('urgent')}
                  className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-rose-200 text-rose-700 font-bold hover:bg-rose-50 disabled:opacity-50"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Tes Mendesak
                </button>
              </div>

              <div className="text-[10px] text-gray-500 flex items-center justify-between">
                <span>Mode Push Android: {fcmConfigured ? 'FCM Aktif (Instan)' : 'In-App Fallback'}</span>
                {isNative && <span className="text-emerald-700 font-bold">APK Android Terdeteksi</span>}
              </div>

              {statusMsg && (
                <div className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                  {statusMsg}
                </div>
              )}
            </div>
          )}

          {/* Notification List */}
          <div className="max-h-96 overflow-y-auto divide-y divide-gray-100">
            {items.length === 0 ? (
              <div className="p-8 text-center text-xs text-gray-500">
                Belum ada notifikasi masuk.
              </div>
            ) : (
              items.map((item) => {
                const meta = categoryMeta(item.category);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (!item.isRead) void handleMarkRead(item.id, false);
                    }}
                    className={`w-full text-left px-4 py-3 transition-colors hover:bg-slate-50 ${
                      !item.isRead ? 'bg-blue-50/40' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${meta.cls}`}>
                        {meta.label}
                      </span>
                      <span className="text-[10px] text-gray-400">
                        {formatRelativeTime(item.createdAt)}
                      </span>
                    </div>
                    <div className="flex items-start gap-2">
                      {!item.isRead && (
                        <span className="w-2 h-2 rounded-full bg-blue-600 mt-1.5 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-gray-900 leading-snug">
                          {item.title}
                        </div>
                        <p className="text-[11px] text-gray-600 mt-0.5 leading-relaxed">
                          {item.body}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
