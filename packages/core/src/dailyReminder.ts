import { Platform } from 'react-native';

export interface ReminderToggleResult {
  enabled: boolean;
  permissionDenied?: boolean;
}

export interface DailyReminderConfig {
  title: string;
  body: string;
  hour?: number;
  minute?: number;
  androidChannelId?: string;
  androidChannelName?: string;
}

interface ExpoNotificationsModule {
  AndroidImportance: { DEFAULT: number };
  IosAuthorizationStatus: { PROVISIONAL: number };
  SchedulableTriggerInputTypes: { DAILY: string };
  cancelAllScheduledNotificationsAsync: () => Promise<void>;
  getPermissionsAsync: () => Promise<{
    granted?: boolean;
    ios?: { status?: number };
  }>;
  requestPermissionsAsync: (permissions: {
    ios: { allowAlert: boolean; allowBadge: boolean; allowSound: boolean };
  }) => Promise<{
    granted?: boolean;
    ios?: { status?: number };
  }>;
  scheduleNotificationAsync: (request: {
    content: { title: string; body: string; sound: boolean };
    trigger: {
      type: string;
      hour: number;
      minute: number;
      channelId?: string;
    };
  }) => Promise<string>;
  setNotificationChannelAsync: (
    channelId: string,
    channel: { name: string; importance: number }
  ) => Promise<unknown>;
  setNotificationHandler: (handler: {
    handleNotification: () => Promise<{
      shouldPlaySound: boolean;
      shouldSetBadge: boolean;
      shouldShowBanner: boolean;
      shouldShowList: boolean;
    }>;
  }) => void;
}

let notificationsPromise: Promise<ExpoNotificationsModule | null> | null = null;
let notificationsMissing = false;
let handlerConfigured = false;

async function loadNotifications(): Promise<ExpoNotificationsModule | null> {
  if (notificationsMissing || Platform.OS === 'web') return null;
  if (notificationsPromise) return notificationsPromise;
  notificationsPromise = (async () => {
    try {
      const mod = (await import(
        'expo-notifications'
      )) as unknown as ExpoNotificationsModule;
      if (!mod || typeof mod.scheduleNotificationAsync !== 'function') {
        notificationsMissing = true;
        return null;
      }
      return mod;
    } catch {
      notificationsMissing = true;
      return null;
    }
  })();
  return notificationsPromise;
}

export function configureDailyReminderHandler(): void {
  if (Platform.OS === 'web' || handlerConfigured) return;
  handlerConfigured = true;
  void (async () => {
    const mod = await loadNotifications();
    if (!mod) return;
    try {
      mod.setNotificationHandler({
        handleNotification: async () => ({
          shouldPlaySound: true,
          shouldSetBadge: false,
          shouldShowBanner: true,
          shouldShowList: true,
        }),
      });
    } catch {
      // Non-fatal
    }
  })();
}

export async function hasDailyReminderPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const mod = await loadNotifications();
  if (!mod) return false;
  try {
    const existing = await mod.getPermissionsAsync();
    return Boolean(
      existing.granted ||
        existing.ios?.status === mod.IosAuthorizationStatus.PROVISIONAL
    );
  } catch {
    return false;
  }
}

/**
 * Schedules or cancels a local Daily Challenge streak reminder (default 7:00 PM).
 * Safe no-op on Web and if `expo-notifications` is unavailable.
 */
export async function syncDailyReminder(
  enable: boolean,
  config: DailyReminderConfig
): Promise<ReminderToggleResult> {
  if (Platform.OS === 'web') {
    return { enabled: false };
  }

  const mod = await loadNotifications();
  if (!mod) {
    return { enabled: false };
  }

  configureDailyReminderHandler();

  try {
    await mod.cancelAllScheduledNotificationsAsync();
  } catch {
    // Non-fatal
  }

  if (!enable) {
    return { enabled: false };
  }

  const channelId = config.androidChannelId ?? 'daily-challenge';
  const channelName = config.androidChannelName ?? 'Daily Challenge Reminders';

  try {
    if (Platform.OS === 'android') {
      await mod.setNotificationChannelAsync(channelId, {
        name: channelName,
        importance: mod.AndroidImportance.DEFAULT,
      });
    }

    const existing = await mod.getPermissionsAsync();
    let granted =
      existing.granted ||
      existing.ios?.status === mod.IosAuthorizationStatus.PROVISIONAL;

    if (!granted) {
      const requested = await mod.requestPermissionsAsync({
        ios: {
          allowAlert: true,
          allowBadge: false,
          allowSound: true,
        },
      });
      granted =
        requested.granted ||
        requested.ios?.status === mod.IosAuthorizationStatus.PROVISIONAL;
    }

    if (!granted) {
      return { enabled: false, permissionDenied: true };
    }

    await mod.scheduleNotificationAsync({
      content: {
        title: config.title,
        body: config.body,
        sound: true,
      },
      trigger: {
        type: mod.SchedulableTriggerInputTypes.DAILY,
        hour: config.hour ?? 19,
        minute: config.minute ?? 0,
        ...(Platform.OS === 'android' ? { channelId } : {}),
      },
    });

    return { enabled: true };
  } catch {
    return { enabled: false };
  }
}
