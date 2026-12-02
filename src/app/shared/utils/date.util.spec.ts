import {
  advanceVisibleWeeks,
  combineDateAndTime,
  computeMaxWeeksBetween,
  computeWeekCutoffIso,
  extractDatePart,
  extractTimePart,
  getLocalTodayIso,
  isValidDateKey,
  isValidDateOrDateTimeKey,
  isValidTimeSlot,
} from './date.util';

describe('date.util', () => {
  it('should format local calendar components as YYYY-MM-DD', () => {
    const sample = new Date(2026, 10, 5, 23, 45, 0); // 5 Nov 2026 23:45 local
    expect(getLocalTodayIso(sample)).toBe('2026-11-05');
  });

  it('should parse and combine date and optional time slots', () => {
    expect(isValidTimeSlot('09:30')).toBe(true);
    expect(isValidTimeSlot('23:59')).toBe(true);
    expect(isValidTimeSlot('24:00')).toBe(false);
    expect(isValidDateKey('2028-02-29')).toBe(true);
    expect(isValidDateKey('2026-02-29')).toBe(false);
    expect(isValidDateKey('2026-02-31')).toBe(false);
    expect(isValidDateKey('2026-13-01')).toBe(false);
    expect(isValidDateOrDateTimeKey('2026-12-15')).toBe(true);
    expect(isValidDateOrDateTimeKey('2026-12-15 09:00')).toBe(true);
    expect(isValidDateOrDateTimeKey('2028-02-29 14:30')).toBe(true);
    expect(isValidDateOrDateTimeKey('2026-02-29 14:30')).toBe(false);
    expect(isValidDateOrDateTimeKey('2026-04-31 09:00')).toBe(false);
    expect(isValidDateOrDateTimeKey('2026-12-15 25:00')).toBe(false);
    expect(extractDatePart('2026-12-15 16:30')).toBe('2026-12-15');
    expect(extractTimePart('2026-12-15 16:30')).toBe('16:30');
    expect(extractTimePart('2026-12-15')).toBeNull();
    expect(combineDateAndTime('2026-12-15', '09:00')).toBe('2026-12-15 09:00');
    expect(combineDateAndTime('2026-12-15', '')).toBe('2026-12-15');
  });

  it('should compute week cutoff in pure UTC calendar without timezone drift', () => {
    expect(computeWeekCutoffIso('2026-01-01', 1)).toBe('2026-01-08');
    expect(computeWeekCutoffIso('2026-01-01 09:00', 1)).toBe('2026-01-08');
    expect(computeWeekCutoffIso('2026-03-01', 2)).toBe('2026-03-15');
    expect(computeWeekCutoffIso('2026-12-28', 1)).toBe('2027-01-04');
  });

  it('should compute max weeks between first and last date', () => {
    expect(computeMaxWeeksBetween('2026-01-01', '2026-01-01')).toBe(1);
    expect(computeMaxWeeksBetween('2026-01-01 09:00', '2026-01-08 16:00')).toBe(2);
    expect(computeMaxWeeksBetween('2026-01-01', '2028-06-01')).toBeGreaterThan(100);
  });

  it('should advance visible weeks past 100 weeks to reveal distant dates and terminate cleanly', () => {
    const dates = ['2027-01-01 09:00', '2027-01-01 16:00', '2029-06-01 10:00'];
    const next = advanceVisibleWeeks(dates, 1);
    expect(next).toBeGreaterThan(100);
    const cutoff = computeWeekCutoffIso(dates[0], next);
    expect(dates.filter((d) => extractDatePart(d) < cutoff)).toEqual(dates);
    // Repeated call terminates without advancing further once all dates are visible
    expect(advanceVisibleWeeks(dates, next)).toBe(next);
  });
});
