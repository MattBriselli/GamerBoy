export interface DailyStreakSummary {
  current: number;
  best: number;
}

export interface MonthlyMedalInfo {
  tier: 'gold' | 'silver' | 'bronze' | 'none';
  icon: string;
  label: string;
  nextTarget: number | null;
  nextLabel: string | null;
}

function parseDateParts(dateStr: string): [number, number, number] | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return [year, month, day];
}

function toDayNumber(dateStr: string): number | null {
  const parts = parseDateParts(dateStr);
  if (!parts) return null;
  const [year, month, day] = parts;
  const utcMs = Date.UTC(year, month - 1, day);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return Math.floor(utcMs / 86_400_000);
}

function fromDayNumber(dayNum: number): string {
  const d = new Date(dayNum * 86_400_000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Computes consecutive Daily Challenge completion streaks from YYYY-MM-DD strings.
 * Keeps `current` alive if today isn't completed yet as long as yesterday is completed.
 */
export function computeDailyChallengeStreak(
  completedDates: string[],
  todayStr: string
): DailyStreakSummary {
  const todayNum = toDayNumber(todayStr);
  if (todayNum === null || completedDates.length === 0) {
    return { current: 0, best: 0 };
  }

  const uniqueDayNums = Array.from(
    new Set(
      completedDates
        .map(toDayNumber)
        .filter((n): n is number => n !== null && n <= todayNum)
    )
  ).sort((a, b) => a - b);

  if (uniqueDayNums.length === 0) {
    return { current: 0, best: 0 };
  }

  let best = 1;
  let run = 1;
  for (let i = 1; i < uniqueDayNums.length; i++) {
    if (uniqueDayNums[i] === uniqueDayNums[i - 1] + 1) {
      run += 1;
      if (run > best) best = run;
    } else {
      run = 1;
    }
  }

  const daySet = new Set(uniqueDayNums);
  let anchor = todayNum;
  if (!daySet.has(todayNum)) {
    anchor = todayNum - 1;
  }

  let current = 0;
  while (daySet.has(anchor)) {
    current += 1;
    anchor -= 1;
  }

  return { current, best };
}

/**
 * Monthly Daily Challenge medal progression:
 *  - Bronze: 10+ crowns
 *  - Silver: 20+ crowns
 *  - Gold:   All days in the month
 */
export function getMonthlyMedal(
  completedCount: number,
  daysInMonth: number
): MonthlyMedalInfo {
  const safeDays = Math.max(28, daysInMonth);
  const safeDone = Math.max(0, completedCount);

  if (safeDone >= safeDays) {
    return {
      tier: 'gold',
      icon: '🥇',
      label: 'Gold Crown',
      nextTarget: null,
      nextLabel: null,
    };
  }
  if (safeDone >= 20) {
    return {
      tier: 'silver',
      icon: '🥈',
      label: 'Silver Crown',
      nextTarget: safeDays,
      nextLabel: 'Gold',
    };
  }
  if (safeDone >= 10) {
    return {
      tier: 'bronze',
      icon: '🥉',
      label: 'Bronze Crown',
      nextTarget: 20,
      nextLabel: 'Silver',
    };
  }
  return {
    tier: 'none',
    icon: '👑',
    label: 'Monthly Goal',
    nextTarget: 10,
    nextLabel: 'Bronze',
  };
}

/**
 * Finds the most recent uncompleted Daily Challenge date within the past `lookbackDays`
 * (including today, excluding `justCompletedDate`), so winning a Daily Challenge can
 * seamlessly offer the next missed daily board.
 */
export function findNextUncompletedDailyDate(
  completedDates: string[],
  todayStr: string,
  justCompletedDate?: string,
  lookbackDays = 30
): string | null {
  const todayNum = toDayNumber(todayStr);
  if (todayNum === null) return null;

  const done = new Set(completedDates);
  if (justCompletedDate) {
    done.add(justCompletedDate);
  }

  for (let offset = 0; offset <= lookbackDays; offset++) {
    const candidate = fromDayNumber(todayNum - offset);
    if (!done.has(candidate)) {
      return candidate;
    }
  }
  return null;
}
