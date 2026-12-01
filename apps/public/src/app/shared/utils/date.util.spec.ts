import {
  advanceVisibleWeeks,
  computeMaxWeeksBetween,
  computeWeekCutoffIso,
  getLocalTodayIso,
} from './date.util';

describe('date.util', () => {
  it('should format local calendar components as YYYY-MM-DD', () => {
    const sample = new Date(2026, 10, 5, 23, 45, 0); // 5 Nov 2026 23:45 local
    expect(getLocalTodayIso(sample)).toBe('2026-11-05');
  });

  it('should compute week cutoff in pure UTC calendar without timezone drift', () => {
    expect(computeWeekCutoffIso('2026-01-01', 1)).toBe('2026-01-08');
    expect(computeWeekCutoffIso('2026-03-01', 2)).toBe('2026-03-15');
    expect(computeWeekCutoffIso('2026-12-28', 1)).toBe('2027-01-04');
  });

  it('should compute max weeks between first and last date', () => {
    expect(computeMaxWeeksBetween('2026-01-01', '2026-01-01')).toBe(1);
    expect(computeMaxWeeksBetween('2026-01-01', '2026-01-08')).toBe(2);
    expect(computeMaxWeeksBetween('2026-01-01', '2028-06-01')).toBeGreaterThan(100);
  });

  it('should advance visible weeks past 100 weeks to reveal distant dates and terminate cleanly', () => {
    const dates = ['2027-01-01', '2029-06-01'];
    const next = advanceVisibleWeeks(dates, 1);
    expect(next).toBeGreaterThan(100);
    const cutoff = computeWeekCutoffIso(dates[0], next);
    expect(dates.filter((d) => d < cutoff)).toEqual(dates);
    // Repeated call terminates without advancing further once all dates are visible
    expect(advanceVisibleWeeks(dates, next)).toBe(next);
  });
});
