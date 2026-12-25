import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

const GAMERBOY_TELEMETRY_ENDPOINT =
  'https://gamerboy-feedback.mattbriselli.workers.dev/telemetry/app';

export type ActiveUserPingType = 'dau_ping' | 'wau_ping' | 'mau_ping';

const OWNER_FLAG_KEY = 'owner_device_flag';
const LAST_DAU_KEY = 'last_dau_day';
const LAST_WAU_KEY = 'last_wau_week';
const LAST_MAU_KEY = 'last_mau_month';

let cachedOwnerFlag: boolean | null = null;

export function utcPeriodKeys(now = new Date()): {
  day: string;
  week: string;
  month: string;
} {
  const day = now.toISOString().slice(0, 10); // YYYY-MM-DD
  const month = day.slice(0, 7); // YYYY-MM
  const d = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const wk = Math.ceil(((d.getTime() - yearStart.getTime()) / 864e5 + 1) / 7);
  const week = `${d.getUTCFullYear()}-W${String(wk).padStart(2, '0')}`;
  return { day, week, month };
}

export async function isOwnerDevice(): Promise<boolean> {
  if (cachedOwnerFlag !== null) return cachedOwnerFlag;
  try {
    const val = (await AsyncStorage.getItem(OWNER_FLAG_KEY)) === '1';
    cachedOwnerFlag = val;
    return val;
  } catch {
    return false;
  }
}

export async function setOwnerDevice(enabled: boolean): Promise<void> {
  cachedOwnerFlag = enabled;
  try {
    if (enabled) {
      await AsyncStorage.setItem(OWNER_FLAG_KEY, '1');
    } else {
      await AsyncStorage.removeItem(OWNER_FLAG_KEY);
    }
  } catch {
    // Non-fatal storage error
  }
}

async function getDueActivePings(
  now = new Date()
): Promise<{
  due: ActiveUserPingType[];
  periods: { day: string; week: string; month: string };
}> {
  const periods = utcPeriodKeys(now);
  let lastD: string | null = null;
  let lastW: string | null = null;
  let lastM: string | null = null;
  try {
    [lastD, lastW, lastM] = await Promise.all([
      AsyncStorage.getItem(LAST_DAU_KEY),
      AsyncStorage.getItem(LAST_WAU_KEY),
      AsyncStorage.getItem(LAST_MAU_KEY),
    ]);
  } catch {
    return { due: [], periods };
  }

  const due: ActiveUserPingType[] = [];
  if (lastD !== periods.day) due.push('dau_ping');
  if (lastW !== periods.week) due.push('wau_ping');
  if (lastM !== periods.month) due.push('mau_ping');
  return { due, periods };
}

async function markActivePingsSent(
  due: ActiveUserPingType[],
  periods: { day: string; week: string; month: string }
): Promise<void> {
  if (due.length === 0) return;
  try {
    await Promise.all([
      due.includes('dau_ping')
        ? AsyncStorage.setItem(LAST_DAU_KEY, periods.day)
        : Promise.resolve(),
      due.includes('wau_ping')
        ? AsyncStorage.setItem(LAST_WAU_KEY, periods.week)
        : Promise.resolve(),
      due.includes('mau_ping')
        ? AsyncStorage.setItem(LAST_MAU_KEY, periods.month)
        : Promise.resolve(),
    ]);
  } catch {
    // Non-fatal storage error
  }
}

/**
 * Returns only the ping names due right now (at most once per UTC day/week/month)
 * and marks them consumed. Kept for backwards compatibility.
 */
export async function consumeDueActivePings(
  now = new Date()
): Promise<ActiveUserPingType[]> {
  const { due, periods } = await getDueActivePings(now);
  await markActivePingsSent(due, periods);
  return due;
}

function shouldSkipActivePings(): boolean {
  if (typeof fetch !== 'function') return true;
  if (typeof __DEV__ !== 'undefined' && __DEV__) return true;
  if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') {
    return true;
  }
  // Active user pings are mobile-only (worker ignores non-ios/android platforms)
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') {
    return true;
  }
  return false;
}

let inFlightPing: Promise<void> | null = null;

/**
 * Sends at-most-once-per-period zero-ID active user pings (DAU/WAU/MAU) on app open/foreground.
 * Period keys are only marked consumed after a 2xx response so offline sessions retry later.
 */
export async function sendGamerBoyActiveUserPings(
  app = 'gb-solitaire'
): Promise<void> {
  if (shouldSkipActivePings()) return;
  if (inFlightPing) return inFlightPing;

  inFlightPing = (async () => {
    try {
      const { due, periods } = await getDueActivePings();
      if (due.length === 0) return;
      const owner = await isOwnerDevice();
      const controller =
        typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 8_000) : null;
      try {
        const res = await fetch(GAMERBOY_TELEMETRY_ENDPOINT, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            events: due.map((type) => ({
              type,
              app,
              platform: Platform.OS,
              isOwner: owner,
            })),
          }),
          ...(controller ? { signal: controller.signal } : {}),
        });
        if (res.ok) {
          await markActivePingsSent(due, periods);
        }
      } finally {
        if (timer) clearTimeout(timer);
      }
    } catch {
      // Offline-safe, non-blocking: will retry next foreground once online
    } finally {
      inFlightPing = null;
    }
  })();

  return inFlightPing;
}
