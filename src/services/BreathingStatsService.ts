import type {BreathingStatsSummary, DailyBreathingPoint} from '../types.ts';

const STORAGE_KEY = 'maeum_sanctuary_daily_breathing_v1';
const KOREAN_WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;

/**
 * Tracks and persists the user's daily completed breathing meditation count
 * across sessions in localStorage and builds a 7-day visualization series.
 */
export class BreathingStatsService {
  private counts: Record<string, number> = {};

  constructor() {
    this.counts = this.loadCounts();
  }

  private getDateKey(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  private loadCounts(): Record<string, number> {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return {};
      }
      const clean: Record<string, number> = {};
      for (const [key, value] of Object.entries(
        parsed as Record<string, unknown>
      )) {
        if (
          /^\d{4}-\d{2}-\d{2}$/.test(key) &&
          typeof value === 'number' &&
          Number.isFinite(value) &&
          value >= 0
        ) {
          clean[key] = Math.floor(value);
        }
      }
      return clean;
    } catch {
      return {};
    }
  }

  private saveCounts(): void {
    try {
      // Keep the most recent 60 days to stay lightweight
      const keys = Object.keys(this.counts).sort().slice(-60);
      const trimmed: Record<string, number> = {};
      for (const k of keys) trimmed[k] = this.counts[k];
      this.counts = trimmed;
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
    } catch (error) {
      console.warn('Could not persist daily breathing stats:', error);
    }
  }

  incrementToday(): {
    series: DailyBreathingPoint[];
    summary: BreathingStatsSummary;
  } {
    const todayKey = this.getDateKey(new Date());
    this.counts[todayKey] = (this.counts[todayKey] ?? 0) + 1;
    this.saveCounts();
    return {
      series: this.getLast7Days(),
      summary: this.getSummary(),
    };
  }

  getLast7Days(): DailyBreathingPoint[] {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const points: DailyBreathingPoint[] = [];

    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date(today);
      d.setDate(today.getDate() - offset);
      const dateKey = this.getDateKey(d);
      const isToday = offset === 0;
      const dayLabel = isToday ? '오늘' : KOREAN_WEEKDAYS[d.getDay()];
      points.push({
        dateKey,
        dayLabel,
        count: this.counts[dateKey] ?? 0,
        isToday,
      });
    }

    return points;
  }

  getSummary(): BreathingStatsSummary {
    const series = this.getLast7Days();
    const todayCount = series[series.length - 1]?.count ?? 0;
    const weekTotal = series.reduce((sum, p) => sum + p.count, 0);

    // Count consecutive days with >= 1 completed breathing cycle ending today (or yesterday)
    const now = new Date();
    const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let streakDays = 0;

    if ((this.counts[this.getDateKey(cursor)] ?? 0) === 0) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while ((this.counts[this.getDateKey(cursor)] ?? 0) > 0 && streakDays < 60) {
      streakDays += 1;
      cursor.setDate(cursor.getDate() - 1);
    }

    return {todayCount, weekTotal, streakDays};
  }
}
