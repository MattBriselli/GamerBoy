import {
  configureDailyReminderHandler,
  hasDailyReminderPermission,
  syncDailyReminder as coreSyncDailyReminder,
  type ReminderToggleResult,
} from '@gamerboy/core';

export { configureDailyReminderHandler, hasDailyReminderPermission };
export type { ReminderToggleResult };

export function syncDailyReminder(
  enable: boolean
): Promise<ReminderToggleResult> {
  return coreSyncDailyReminder(enable, {
    title: '👑 Daily Solitaire Challenge',
    body: 'Your winnable Daily Deal is ready — keep your streak alive!',
    hour: 19,
    minute: 0,
    androidChannelId: 'daily-challenge',
    androidChannelName: 'Daily Challenge Reminders',
  });
}
