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
  /** Stable identifier so canceling daily reminders never wipes unrelated app notifications. */
  identifier?: string;
  androidChannelId?: string;
  androidChannelName?: string;
}

const DEFAULT_REMINDER_ID = 'gamerboy-daily-reminder';

interface ScheduledNotificationLike {
  identifier?: string;
  content?: {
    title?: string | null;
    data?: Record<string, unknown> | null;
  };
}

interface ExpoNotificationsModule {
  AndroidImportance: { DEFAULT: number };
  IosAuthorizationStatus: { PROVISIONAL: number };
  SchedulableTriggerInputTypes: { DAILY: string };
  cancelAllScheduledNotificationsAsync: () => Promise<void>;
  cancelScheduledNotificationAsync?: (identifier: string) => Promise<void>;
  getAllScheduledNotificationsAsync?: () => Promise<ScheduledNotificationLike[]>;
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
    identifier?: string;
    content: {
      title: string;
      body: string;
      sound: boolean;
      data?: Record<string, unknown>;
    };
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
let reminderSyncChain: Promise<unknown> = Promise.resolve();
let reminderSyncSeq = 0;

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

async function cancelOwnedDailyReminders(
  mod: ExpoNotificationsModule,
  identifier: string,
  title: string
): Promise<void> {
  if (typeof mod.cancelScheduledNotificationAsync === 'function') {
    try {
      await mod.cancelScheduledNotificationAsync(identifier);
    } catch {
      // Non-fatal
    }
    // Also clean up any legacy UUID-keyed daily reminders with matching tag or title
    if (typeof mod.getAllScheduledNotificationsAsync === 'function') {
      try {
        const scheduled = await mod.getAllScheduledNotificationsAsync();
        for (const item of scheduled ?? []) {
          const itemId = item?.identifier;
          if (!itemId || itemId === identifier) continue;
          const isOwned =
            item?.content?.data?.gbDailyReminder === true ||
            item?.content?.title === title;
          if (isOwned) {
            await mod.cancelScheduledNotificationAsync(itemId).catch(() => {});
          }
        }
      } catch {
        // Non-fatal
      }
    }
    return;
  }

  try {
    await mod.cancelAllScheduledNotificationsAsync();
  } catch {
    // Non-fatal
  }
}

/**
 * Schedules or cancels a local Daily Challenge streak reminder (default 7:00 PM).
 * Serialized with a monotonic sequence guard so rapid ON -> OFF toggles never leave
 * a zombie notification scheduled. Safe no-op on Web and when unavailable.
 */
export function syncDailyReminder(
  enable: boolean,
  config: DailyReminderConfig
): Promise<ReminderToggleResult> {
  if (Platform.OS === 'web') {
    return Promise.resolve({ enabled: false });
  }

  const seq = ++reminderSyncSeq;
  const run = async (): Promise<ReminderToggleResult> => {
    const mod = await loadNotifications();
    if (!mod) {
      return { enabled: false };
    }

    configureDailyReminderHandler();
    const identifier = config.identifier ?? DEFAULT_REMINDER_ID;

    await cancelOwnedDailyReminders(mod, identifier, config.title);

    if (!enable || seq !== reminderSyncSeq) {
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

      if (seq !== reminderSyncSeq) {
        return { enabled: false };
      }

      const existing = await mod.getPermissionsAsync();
      let granted =
        existing.granted ||
        existing.ios?.status === mod.IosAuthorizationStatus.PROVISIONAL;

      if (!granted && seq === reminderSyncSeq) {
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

      if (seq !== reminderSyncSeq) {
        return { enabled: false };
      }

      if (!granted) {
        return { enabled: false, permissionDenied: true };
      }

      await mod.scheduleNotificationAsync({
        identifier,
        content: {
          title: config.title,
          body: config.body,
          sound: true,
          data: { gbDailyReminder: true },
        },
        trigger: {
          type: mod.SchedulableTriggerInputTypes.DAILY,
          hour: config.hour ?? 19,
          minute: config.minute ?? 0,
          ...(Platform.OS === 'android' ? { channelId } : {}),
        },
      });

      if (seq !== reminderSyncSeq) {
        await cancelOwnedDailyReminders(mod, identifier, config.title);
        return { enabled: false };
      }

      return { enabled: true };
    } catch {
      return { enabled: false };
    }
  };

  const task = reminderSyncChain.then(run, run);
  reminderSyncChain = task.then(
    () => undefined,
    () => undefined
  );
  return task;
}
