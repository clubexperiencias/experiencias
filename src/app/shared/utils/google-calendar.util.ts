/**
 * Genera un enlace oficial de Google Calendar (action=TEMPLATE) para que
 * socios y prestadores puedan agendar una experiencia comprada o en revisión
 * directamente en su calendario sin requerir OAuth adicional.
 */

export interface GoogleCalendarEventInput {
  title: string;
  date?: string | null; // YYYY-MM-DD [HH:mm], DD/MM/YYYY [HH:mm], o texto en español
  location?: string | null;
  details?: string | null;
  durationDays?: number;
  durationHours?: number;
}

interface ParsedCalendarDateTime {
  year: number;
  month: number;
  day: number;
  hour?: number;
  minute?: number;
}

function formatYmdCompact(year: number, month: number, day: number): string {
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}${m}${d}`;
}

function formatYmdHmsCompact(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): string {
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  return `${formatYmdCompact(year, month, day)}T${hh}${mm}00`;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

function parseOptionalTime(raw: string): { hour: number; minute: number } | null {
  const match = /(?:^|[\sT·,-])(\d{1,2}):(\d{2})(?:\s*(?:hs?|hrs?))?(?:\b|$)/i.exec(raw);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

const SPANISH_MONTHS: Record<string, number> = {
  enero: 1,
  ene: 1,
  febrero: 2,
  feb: 2,
  marzo: 3,
  mar: 3,
  abril: 4,
  abr: 4,
  mayo: 5,
  may: 5,
  junio: 6,
  jun: 6,
  julio: 7,
  jul: 7,
  agosto: 8,
  ago: 8,
  septiembre: 9,
  sep: 9,
  setiembre: 9,
  octubre: 10,
  oct: 10,
  noviembre: 11,
  nov: 11,
  diciembre: 12,
  dic: 12,
};

function parseFlexibleDateTime(raw?: string | null): ParsedCalendarDateTime | null {
  if (!raw) return null;
  const trimmed = raw.trim();

  // 1. ISO YYYY-MM-DD [HH:mm] o YYYY-MM-DDTHH:mm
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})(.*)$/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (!isValidCalendarDate(year, month, day)) return null;
    const time = parseOptionalTime(isoMatch[4] || '');
    return time ? { year, month, day, ...time } : { year, month, day };
  }

  // 2. DD/MM/YYYY [HH:mm]
  const dmyMatch = /(\d{1,2})\/(\d{1,2})\/(\d{4})(.*)/.exec(trimmed);
  if (dmyMatch) {
    const year = Number(dmyMatch[3]);
    const month = Number(dmyMatch[2]);
    const day = Number(dmyMatch[1]);
    if (!isValidCalendarDate(year, month, day)) return null;
    const time = parseOptionalTime(dmyMatch[4] || '');
    return time ? { year, month, day, ...time } : { year, month, day };
  }

  // 3. Español: "25 de noviembre de 2026 [· 09:30 hs]" o "25 nov 2026"
  const normalized = trimmed
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const esMatch = /(\d{1,2})\s+(?:de\s+)?([a-z]+)(?:\s+(?:de\s+)?(\d{4}))?(.*)/.exec(normalized);
  if (esMatch) {
    const day = Number(esMatch[1]);
    const month = SPANISH_MONTHS[esMatch[2]];
    const year = esMatch[3] ? Number(esMatch[3]) : new Date().getFullYear();
    if (month && isValidCalendarDate(year, month, day)) {
      const time = parseOptionalTime(esMatch[4] || '');
      return time ? { year, month, day, ...time } : { year, month, day };
    }
  }

  return null;
}

function buildDatesParam(
  rawDate?: string | null,
  durationDays = 1,
  durationHours = 2,
): string | null {
  const parsed = parseFlexibleDateTime(rawDate);
  if (!parsed) return null;
  const { year, month, day, hour, minute } = parsed;

  if (hour !== undefined && minute !== undefined && durationDays <= 1) {
    const durationMinutes = Math.max(15, Math.round((durationHours > 0 ? durationHours : 2) * 60));
    const startStr = formatYmdHmsCompact(year, month, day, hour, minute);
    const endDate = new Date(Date.UTC(year, month - 1, day, hour, minute + durationMinutes));
    const endStr = formatYmdHmsCompact(
      endDate.getUTCFullYear(),
      endDate.getUTCMonth() + 1,
      endDate.getUTCDate(),
      endDate.getUTCHours(),
      endDate.getUTCMinutes(),
    );
    return `${startStr}/${endStr}`;
  }

  const startStr = formatYmdCompact(year, month, day);
  const endDate = new Date(Date.UTC(year, month - 1, day + Math.max(1, durationDays)));
  const endStr = formatYmdCompact(
    endDate.getUTCFullYear(),
    endDate.getUTCMonth() + 1,
    endDate.getUTCDate(),
  );
  return `${startStr}/${endStr}`;
}

export function buildGoogleCalendarUrl(input: GoogleCalendarEventInput): string {
  const params = new URLSearchParams();
  params.set('action', 'TEMPLATE');
  params.set('text', (input.title || 'Experiencia · Experiencias Club').trim());

  const datesParam = buildDatesParam(input.date, input.durationDays || 1, input.durationHours || 2);
  if (datesParam) {
    params.set('dates', datesParam);
  }

  if (input.details?.trim()) {
    params.set('details', input.details.trim());
  }

  if (input.location?.trim()) {
    params.set('location', input.location.trim());
  }

  params.set('ctz', 'America/Argentina/Buenos_Aires');

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
