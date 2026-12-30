export type RecordDirection = 'higher' | 'lower';

export interface PersonalRecordSpec {
  /** Stable identifier (e.g. 'score', 'time', 'moves', 'streak') */
  key: string;
  /** Full player-facing label (e.g. 'High Score', 'Fastest Time', 'Fewest Moves') */
  label: string;
  /** Compact tag for individual stat tiles (e.g. 'NEW BEST', 'FASTEST', 'FEWEST') */
  shortLabel?: string;
  /** Emoji or symbol prefix (e.g. '★', '⚡', '🎯', '🔥') */
  icon: string;
  /** Whether a higher or lower numeric value is better */
  direction: RecordDirection;
  /** Previous all-time best before this run, or null/undefined if none recorded yet */
  previousBest: number | null | undefined;
  /** Metric value achieved on the just-completed run */
  currentValue: number;
  /**
   * Optional minimum valid value for a run to qualify as a record
   * (e.g. 1 for score/moves, 2 for streaks). Defaults to 0.
   */
  minValid?: number;
  /** Formats the metric value for display (defaults to String(n)) */
  formatValue?: (n: number) => string;
  /** Formats the positive improvement delta when beating a prior record */
  formatDelta?: (improvement: number) => string;
}

export interface PersonalRecordHit {
  key: string;
  label: string;
  shortLabel: string;
  icon: string;
  direction: RecordDirection;
  previousBest: number | null;
  newValue: number;
  /** Positive improvement over previousBest, or null when setting a first-ever record */
  improvement: number | null;
  isFirstRecord: boolean;
  formattedValue: string;
  /** Human-readable delta like "+45", "14s faster", "6 fewer" (null on first record) */
  deltaLabel: string | null;
}

/** Formats seconds as MM:SS (e.g. 01:42). */
export function formatRecordDuration(totalSeconds: number): string {
  const safe =
    Number.isFinite(totalSeconds) && totalSeconds > 0
      ? Math.floor(totalSeconds)
      : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/** Formats a positive time improvement cleanly (e.g. "14s faster" or "1m 12s faster"). */
export function formatDurationImprovement(secondsSaved: number): string {
  if (!Number.isFinite(secondsSaved) || secondsSaved <= 0) return '';
  const safe = Math.round(secondsSaved);
  if (safe <= 0) return '<1s faster';
  if (safe < 60) return `${safe}s faster`;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return secs > 0 ? `${mins}m ${secs}s faster` : `${mins}m faster`;
}

/** Compact positive time improvement for narrow stat tiles (e.g. "-14s" or "-1m 12s"). */
export function formatCompactDurationImprovement(secondsSaved: number): string {
  if (!Number.isFinite(secondsSaved) || secondsSaved <= 0) return '';
  const safe = Math.round(secondsSaved);
  if (safe <= 0) return '-<1s';
  if (safe < 60) return `-${safe}s`;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return secs > 0 ? `-${mins}m ${secs}s` : `-${mins}m`;
}

/** Formats a YYYY-MM-DD local date into a compact label like "Dec 29" (or "Dec 29 '25" for prior years). */
export function formatShortRecordDate(
  dateStr: string | null | undefined,
  referenceYear: number = new Date().getFullYear()
): string | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const probe = new Date(y, m - 1, d);
  if (
    probe.getFullYear() !== y ||
    probe.getMonth() !== m - 1 ||
    probe.getDate() !== d
  ) {
    return null;
  }
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const base = `${months[m - 1]} ${d}`;
  return y !== referenceYear ? `${base} '${String(y).slice(-2)}` : base;
}

/**
 * Evaluates a list of game metrics against prior all-time personal bests and
 * returns every metric that set a new all-time record (higher or lower).
 *
 * Designed for reuse across all GamerBoy games (high score, min time, min moves,
 * best streak, longest combo, etc.).
 */
export function evaluatePersonalRecords(
  specs: PersonalRecordSpec[]
): PersonalRecordHit[] {
  const hits: PersonalRecordHit[] = [];

  for (const spec of specs) {
    const val = spec.currentValue;
    if (!Number.isFinite(val)) continue;
    const minValid = spec.minValid ?? (spec.direction === 'higher' ? 1 : 0);
    if (val < minValid) continue;

    const rawPrev = spec.previousBest;
    const hasPrior =
      typeof rawPrev === 'number' &&
      Number.isFinite(rawPrev) &&
      (spec.direction === 'higher'
        ? minValid > 0
          ? rawPrev > 0
          : rawPrev >= minValid
        : rawPrev >= minValid);

    let isRecord = false;
    let improvement: number | null = null;

    if (!hasPrior) {
      // Never flag a 0-vs-0 tie as a new first record when caller passed numeric 0 with minValid <= 0
      if (typeof rawPrev === 'number' && Number.isFinite(rawPrev) && val === rawPrev) {
        continue;
      }
      isRecord = true;
    } else if (spec.direction === 'higher' && val > (rawPrev as number)) {
      isRecord = true;
      improvement = val - (rawPrev as number);
    } else if (spec.direction === 'lower' && val < (rawPrev as number)) {
      isRecord = true;
      improvement = (rawPrev as number) - val;
    }

    if (!isRecord) continue;

    const formattedValue = spec.formatValue ? spec.formatValue(val) : String(val);
    let deltaLabel: string | null = null;
    if (improvement !== null && improvement > 0) {
      const rawDelta = spec.formatDelta
        ? spec.formatDelta(improvement)
        : spec.direction === 'higher'
        ? `+${improvement}`
        : `-${improvement}`;
      deltaLabel = rawDelta && rawDelta.trim().length > 0 ? rawDelta : null;
    }

    hits.push({
      key: spec.key,
      label: spec.label,
      shortLabel: spec.shortLabel ?? 'NEW BEST',
      icon: spec.icon,
      direction: spec.direction,
      previousBest: hasPrior ? (rawPrev as number) : null,
      newValue: val,
      improvement,
      isFirstRecord: !hasPrior,
      formattedValue,
      deltaLabel,
    });
  }

  return hits;
}

/**
 * Formats a concise single-line share summary for broken personal bests.
 * Returns null if records is empty.
 */
export function formatPersonalRecordsShareLine(
  hits: PersonalRecordHit[]
): string | null {
  if (hits.length === 0) return null;
  const beaten = hits.filter((h) => !h.isFirstRecord);
  if (beaten.length === 0 && hits.length >= 2) {
    return '★ Set my first all-time personal bests!';
  }
  const summary = hits
    .map((h) => `${h.label} (${h.formattedValue})`)
    .join(', ');
  return `★ New All-Time Best: ${summary}`;
}
