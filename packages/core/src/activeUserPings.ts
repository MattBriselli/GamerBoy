import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { GAMERBOY_TELEMETRY_ENDPOINT } from './telemetry';

export type ActiveUserPingType = 'dau_ping' | 'wau_ping' | 'mau_ping';

const OWNER_FLAG_KEY = 'owner_device_flag';
const LAST_DAU_KEY = 'last_dau_day';
const LAST_WAU_KEY = 'last_wau_week';
const LAST_MAU_KEY = 'last_mau_month';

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
  try {
    return (await AsyncStorage.getItem(OWNER_FLAG_KEY)) === '1';
  } catch {
    return false;
  }
}

export async function setOwnerDevice(enabled: boolean): Promise<void> {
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

/**
 * Returns only the ping names due right now (at most once per UTC day/week/month).
 * Stores zero user IDs or device IDs; only the last pinged period keys on-device.
 */
export async function consumeDueActivePings(
  now = new Date()
): Promise<ActiveUserPingType[]> {
  const { day, week, month } = utcPeriodKeys(now);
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
    return [];
  }

  const due: ActiveUserPingType[] = [];
  if (lastD !== day) due.push('dau_ping');
  if (lastW !== week) due.push('wau_ping');
  if (lastM !== month) due.push('mau_ping');

  if (due.length > 0) {
    try {
      await Promise.all([
        lastD !== day
          ? AsyncStorage.setItem(LAST_DAU_KEY, day)
          : Promise.resolve(),
        lastW !== week
          ? AsyncStorage.setItem(LAST_WAU_KEY, week)
          : Promise.resolve(),
        lastM !== month
          ? AsyncStorage.setItem(LAST_MAU_KEY, month)
          : Promise.resolve(),
      ]);
    } catch {
      // Non-fatal storage error
    }
  }

  return due;
}

function shouldSkipActivePings(): boolean {
  if (typeof fetch !== 'function') return true;
  if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') {
    return true;
  }
  if (
    Platform.OS === 'web' &&
    typeof navigator !== 'undefined' &&
    navigator.webdriver === true
  ) {
    return true;
  }
  return false;
}

let inFlightPing: Promise<void> | null = null;

/**
 * Sends at-most-once-per-period zero-ID active user pings (DAU/WAU/MAU) on app open/foreground.
 */
export async function sendGamerBoyActiveUserPings(
  app = 'gb-solitaire'
): Promise<void> {
  if (shouldSkipActivePings()) return;
  if (inFlightPing) return inFlightPing;

  inFlightPing = (async () => {
    try {
      const due = await consumeDueActivePings();
      if (due.length === 0) return;
      const owner = await isOwnerDevice();
      await fetch(GAMERBOY_TELEMETRY_ENDPOINT, {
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
      }).catch(() => {
        // Offline-safe, non-blocking
      });
    } finally {
      inFlightPing = null;
    }
  })();

  return inFlightPing;
}
