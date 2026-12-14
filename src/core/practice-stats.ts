export interface DailyPracticeStats {
  version: 1;
  days: Record<string, number>;
}

export interface PracticeSummary {
  day: number;
  week: number;
  month: number;
  year: number;
}

export const emptyPracticeStats = (): DailyPracticeStats => ({version: 1, days: {}});

const dateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export function addPracticeInterval(stats: DailyPracticeStats, startMs: number, endMs: number): DailyPracticeStats {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return stats;
  const result: DailyPracticeStats = {version: 1, days: {...stats.days}};
  let cursor = startMs;
  while (cursor < endMs) {
    const date = new Date(cursor);
    const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
    const segmentEnd = Math.min(endMs, next);
    const seconds = Math.max(0, Math.floor((segmentEnd - cursor) / 1000));
    if (seconds) {
      const key = dateKey(date);
      result.days[key] = (result.days[key] ?? 0) + seconds;
    }
    cursor = segmentEnd;
  }
  return result;
}

function startOfWeek(date: Date) {
  const day = date.getDay();
  const offset = day === 0 ? 6 : day - 1;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - offset).getTime();
}

export function summarizePractice(stats: DailyPracticeStats, nowMs = Date.now()): PracticeSummary {
  const now = new Date(nowMs);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const week = startOfWeek(now);
  const month = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const year = new Date(now.getFullYear(), 0, 1).getTime();
  let summary = {day: 0, week: 0, month: 0, year: 0};
  for (const [key, seconds] of Object.entries(stats.days)) {
    const [y, m, d] = key.split('-').map(Number);
    const stamp = new Date(y, m - 1, d).getTime();
    if (stamp === today) summary.day += seconds;
    if (stamp >= week && stamp <= today) summary.week += seconds;
    if (stamp >= month && stamp <= today) summary.month += seconds;
    if (stamp >= year && stamp <= today) summary.year += seconds;
  }
  return summary;
}

export const formatPracticeHours = (seconds: number) => `${(Math.max(0, seconds) / 3600).toFixed(1)} 小时`;

export const currentPracticeDateKey = (nowMs = Date.now()) => dateKey(new Date(nowMs));
