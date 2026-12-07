import { buildGoogleCalendarUrl } from './google-calendar.util';

describe('buildGoogleCalendarUrl', () => {
  it('builds an all-day event for date-only ISO input', () => {
    const url = new URL(
      buildGoogleCalendarUrl({
        title: 'Trekking Antofagasta',
        date: '2026-12-15',
      }),
    );

    expect(url.searchParams.get('dates')).toBe('20261215/20261216');
    expect(url.searchParams.get('ctz')).toBe('America/Argentina/Buenos_Aires');
  });

  it('builds a timed event with default 2-hour duration for ISO date + time', () => {
    const url = new URL(
      buildGoogleCalendarUrl({
        title: 'Kayak en el dique',
        date: '2026-12-15 09:30',
      }),
    );

    expect(url.searchParams.get('dates')).toBe('20261215T093000/20261215T113000');
  });

  it('builds a timed event from Spanish date label with hs suffix and custom duration', () => {
    const url = new URL(
      buildGoogleCalendarUrl({
        title: 'Astroturismo Nocturno',
        date: 'martes 15 de diciembre de 2026 · 23:00 hs',
        durationHours: 2.5,
      }),
    );

    expect(url.searchParams.get('dates')).toBe('20261215T230000/20261216T013000');
  });

  it('omits dates parameter for invalid calendar dates like Feb 31', () => {
    const url = new URL(
      buildGoogleCalendarUrl({
        title: 'Fecha inválida',
        date: '2026-02-31 10:00',
      }),
    );

    expect(url.searchParams.get('dates')).toBeNull();
  });

  it('keeps multi-day all-day range when durationDays > 1', () => {
    const url = new URL(
      buildGoogleCalendarUrl({
        title: 'Estancia de 3 noches',
        date: '2026-12-20',
        durationDays: 3,
      }),
    );

    expect(url.searchParams.get('dates')).toBe('20261220/20261223');
  });
});
