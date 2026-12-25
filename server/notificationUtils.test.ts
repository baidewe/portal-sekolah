import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_NOTIFICATION_PREFS,
  isWithinQuietHours,
  resolveDeliveryAudioMode,
  resolveUniqueRecipientIds,
  normalizeHhMm,
} from './notificationUtils';

function wibEpochMs(hour: number, minute: number): number {
  // WIB = UTC+7 -> UTC hour = hour - 7
  return Date.UTC(2026, 11, 25, hour - 7, minute, 0);
}

test('isWithinQuietHours handles overnight quiet window 21:00-06:00 WIB accurately', () => {
  assert.equal(isWithinQuietHours(DEFAULT_NOTIFICATION_PREFS, wibEpochMs(21, 0)), true);
  assert.equal(isWithinQuietHours(DEFAULT_NOTIFICATION_PREFS, wibEpochMs(23, 30)), true);
  assert.equal(isWithinQuietHours(DEFAULT_NOTIFICATION_PREFS, wibEpochMs(2, 15)), true);
  assert.equal(isWithinQuietHours(DEFAULT_NOTIFICATION_PREFS, wibEpochMs(5, 59)), true);
  assert.equal(isWithinQuietHours(DEFAULT_NOTIFICATION_PREFS, wibEpochMs(6, 0)), false);
  assert.equal(isWithinQuietHours(DEFAULT_NOTIFICATION_PREFS, wibEpochMs(13, 30)), false);
  assert.equal(isWithinQuietHours(DEFAULT_NOTIFICATION_PREFS, wibEpochMs(20, 59)), false);
});

test('isWithinQuietHours returns false when quietEnabled is disabled', () => {
  const prefs = { ...DEFAULT_NOTIFICATION_PREFS, quietEnabled: false };
  assert.equal(isWithinQuietHours(prefs, wibEpochMs(23, 45)), false);
});

test('resolveDeliveryAudioMode routes to silent channel during quiet hours or when sound disabled', () => {
  const quietMode = resolveDeliveryAudioMode('urgent', DEFAULT_NOTIFICATION_PREFS, wibEpochMs(22, 30));
  assert.equal(quietMode.silent, true);
  assert.equal(quietMode.channelId, 'eduos_silent_v1');

  const daytimeUrgent = resolveDeliveryAudioMode('urgent', DEFAULT_NOTIFICATION_PREFS, wibEpochMs(9, 0));
  assert.equal(daytimeUrgent.silent, false);
  assert.equal(daytimeUrgent.channelId, 'eduos_urgent_v1');
  assert.equal(daytimeUrgent.soundName, 'eduos_chime_urgent');

  const daytimeSoft = resolveDeliveryAudioMode('soft', DEFAULT_NOTIFICATION_PREFS, wibEpochMs(9, 0));
  assert.equal(daytimeSoft.silent, false);
  assert.equal(daytimeSoft.channelId, 'eduos_general_v1');
  assert.equal(daytimeSoft.soundName, 'eduos_chime_soft');

  const mutedDaytime = resolveDeliveryAudioMode(
    'soft',
    { ...DEFAULT_NOTIFICATION_PREFS, soundEnabled: false },
    wibEpochMs(10, 0),
  );
  assert.equal(mutedDaytime.silent, true);
  assert.equal(mutedDaytime.channelId, 'eduos_silent_v1');
});

test('resolveUniqueRecipientIds deduplicates and excludes actor', () => {
  const list = resolveUniqueRecipientIds(['u1', 'u2', 'u1', '', null, 'u3'], 'u2');
  assert.deepEqual(list, ['u1', 'u3']);
});

test('normalizeHhMm formats valid times and falls back on invalid inputs', () => {
  assert.equal(normalizeHhMm('7:05', '06:00'), '07:05');
  assert.equal(normalizeHhMm('21:30', '21:00'), '21:30');
  assert.equal(normalizeHhMm('25:99', '21:00'), '21:00');
  assert.equal(normalizeHhMm('invalid', '06:00'), '06:00');
});
