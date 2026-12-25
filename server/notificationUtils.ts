export type NotificationChannelTier = 'soft' | 'urgent';

export interface UserNotificationPrefs {
  quietEnabled: boolean;
  quietStart: string; // HH:MM
  quietEnd: string;   // HH:MM
  soundEnabled: boolean;
  tzOffsetMinutes: number; // default +420 (WIB / Asia/Jakarta)
}

export const DEFAULT_NOTIFICATION_PREFS: UserNotificationPrefs = {
  quietEnabled: true,
  quietStart: '21:00',
  quietEnd: '06:00',
  soundEnabled: true,
  tzOffsetMinutes: 420,
};

export function parseHhMmToMinutes(hhmm?: string | null, fallbackMinutes = 0): number {
  const m = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallbackMinutes;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h < 0 || h > 23 || min < 0 || min > 59) {
    return fallbackMinutes;
  }
  return h * 60 + min;
}

export function normalizeHhMm(hhmm: string | undefined | null, fallback: string): string {
  const m = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallback;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h < 0 || h > 23 || min < 0 || min > 59) {
    return fallback;
  }
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

/**
 * Evaluates whether `nowMs` (UTC epoch ms) falls inside the user's Quiet Hours window,
 * correctly supporting overnight ranges such as 21:00 -> 06:00.
 */
export function isWithinQuietHours(
  prefs: Pick<UserNotificationPrefs, 'quietEnabled' | 'quietStart' | 'quietEnd' | 'tzOffsetMinutes'>,
  nowMs: number = Date.now(),
): boolean {
  if (!prefs.quietEnabled) return false;
  const offsetMin = Number.isFinite(prefs.tzOffsetMinutes) ? prefs.tzOffsetMinutes : 420;
  const localDate = new Date(nowMs + offsetMin * 60_000);
  const currentMin = localDate.getUTCHours() * 60 + localDate.getUTCMinutes();

  const startMin = parseHhMmToMinutes(prefs.quietStart, 21 * 60);
  const endMin = parseHhMmToMinutes(prefs.quietEnd, 6 * 60);

  if (startMin === endMin) return false;
  if (startMin < endMin) {
    // Daytime range e.g. 12:00 -> 14:00
    return currentMin >= startMin && currentMin < endMin;
  }
  // Overnight range e.g. 21:00 -> 06:00
  return currentMin >= startMin || currentMin < endMin;
}

/**
 * Determines which Android notification channel & sound should be used for a push delivery.
 */
export function resolveDeliveryAudioMode(
  tier: NotificationChannelTier,
  prefs: UserNotificationPrefs,
  nowMs: number = Date.now(),
): {
  channelId: 'eduos_general_v1' | 'eduos_urgent_v1' | 'eduos_silent_v1';
  silent: boolean;
  soundName: 'eduos_chime_soft' | 'eduos_chime_urgent' | 'none';
} {
  if (!prefs.soundEnabled || isWithinQuietHours(prefs, nowMs)) {
    return {
      channelId: 'eduos_silent_v1',
      silent: true,
      soundName: 'none',
    };
  }
  if (tier === 'urgent') {
    return {
      channelId: 'eduos_urgent_v1',
      silent: false,
      soundName: 'eduos_chime_urgent',
    };
  }
  return {
    channelId: 'eduos_general_v1',
    silent: false,
    soundName: 'eduos_chime_soft',
  };
}

/**
 * Deduplicates and filters recipient user UIDs, removing empties and optional excluded actor UID.
 */
export function resolveUniqueRecipientIds(
  userIds: Array<string | null | undefined>,
  excludeUserId?: string | null,
): string[] {
  const excluded = excludeUserId ? String(excludeUserId).trim() : '';
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of userIds || []) {
    const uid = String(raw || '').trim();
    if (!uid || uid === excluded || seen.has(uid)) continue;
    seen.add(uid);
    out.push(uid);
  }
  return out;
}
