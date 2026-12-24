import { Platform } from 'react-native';
import {
  AndroidImportance,
  cancelAllScheduledNotificationsAsync,
  getPermissionsAsync,
  IosAuthorizationStatus,
  requestPermissionsAsync,
  SchedulableTriggerInputTypes,
  scheduleNotificationAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from 'expo-notifications';

const ANDROID_CHANNEL_ID = 'daily-challenge';

let handlerConfigured = false;

export function configureDailyReminderHandler(): void {
  if (Platform.OS === 'web' || handlerConfigured) return;
  handlerConfigured = true;
  setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

export interface ReminderToggleResult {
  enabled: boolean;
  permissionDenied?: boolean;
}

export async function hasDailyReminderPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const existing = await getPermissionsAsync();
    return Boolean(
      existing.granted ||
        existing.ios?.status === IosAuthorizationStatus.PROVISIONAL
    );
  } catch {
    return false;
  }
}

/**
 * Schedules or cancels the local 7:00 PM Daily Challenge streak reminder.
 * Safe no-op on Web.
 */
export async function syncDailyReminder(
  enable: boolean
): Promise<ReminderToggleResult> {
  if (Platform.OS === 'web') {
    return { enabled: false };
  }

  configureDailyReminderHandler();

  try {
    await cancelAllScheduledNotificationsAsync();
  } catch {
    // Non-fatal
  }

  if (!enable) {
    return { enabled: false };
  }

  try {
    if (Platform.OS === 'android') {
      await setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
        name: 'Daily Challenge Reminders',
        importance: AndroidImportance.DEFAULT,
      });
    }

    const existing = await getPermissionsAsync();
    let granted =
      existing.granted ||
      existing.ios?.status === IosAuthorizationStatus.PROVISIONAL;

    if (!granted) {
      const requested = await requestPermissionsAsync({
        ios: {
          allowAlert: true,
          allowBadge: false,
          allowSound: true,
        },
      });
      granted =
        requested.granted ||
        requested.ios?.status === IosAuthorizationStatus.PROVISIONAL;
    }

    if (!granted) {
      return { enabled: false, permissionDenied: true };
    }

    await scheduleNotificationAsync({
      content: {
        title: '👑 Daily Solitaire Challenge',
        body: 'Your winnable Daily Deal is ready — keep your streak alive!',
        sound: true,
      },
      trigger: {
        type: SchedulableTriggerInputTypes.DAILY,
        hour: 19,
        minute: 0,
        ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}),
      },
    });

    return { enabled: true };
  } catch {
    return { enabled: false };
  }
}
