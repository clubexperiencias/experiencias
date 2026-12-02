/**
 * Utilidades puras de fechas locales, horarios opcionales (YYYY-MM-DD[ HH:mm])
 * y ventanas semanales de calendario.
 * Evitan desfases de zona horaria (ej. UTC-3 después de las 21:00) y saltos DST.
 */

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_ONLY_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_OR_DATETIME_REGEX = /^(\d{4}-\d{2}-\d{2})(?: ([01]\d|2[0-3]):[0-5]\d)?$/;

function isRealCalendarDate(datePart: string): boolean {
  const [y, m, d] = datePart.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const candidate = new Date(Date.UTC(y, m - 1, d));
  return (
    candidate.getUTCFullYear() === y &&
    candidate.getUTCMonth() === m - 1 &&
    candidate.getUTCDate() === d
  );
}

/** Valida un horario en formato 24h `HH:mm`. */
export function isValidTimeSlot(value?: string | null): boolean {
  if (!value) return false;
  return TIME_ONLY_REGEX.test(value.trim());
}

/** Valida una fecha calendario real `YYYY-MM-DD`. */
export function isValidDateKey(value?: string | null): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  return DATE_ONLY_REGEX.test(trimmed) && isRealCalendarDate(trimmed);
}

/** Valida una fecha calendario real `YYYY-MM-DD` o con horario `YYYY-MM-DD HH:mm`. */
export function isValidDateOrDateTimeKey(value?: string | null): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  const match = DATE_OR_DATETIME_REGEX.exec(trimmed);
  return Boolean(match && isRealCalendarDate(match[1]));
}

/** Extrae la parte de fecha `YYYY-MM-DD` desde `YYYY-MM-DD` o `YYYY-MM-DD HH:mm`. */
export function extractDatePart(value: string): string {
  const trimmed = (value || '').trim();
  const match = DATE_OR_DATETIME_REGEX.exec(trimmed);
  return match ? match[1] : trimmed.slice(0, 10);
}

/** Extrae la parte horaria `HH:mm` si está presente, o `null` en fechas sin horario. */
export function extractTimePart(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  const match = /^(\d{4}-\d{2}-\d{2}) (([01]\d|2[0-3]):[0-5]\d)$/.exec(trimmed);
  return match ? match[2] : null;
}

/** Combina una fecha `YYYY-MM-DD` con un horario opcional `HH:mm`. */
export function combineDateAndTime(dateIso: string, time?: string | null): string {
  const base = extractDatePart(dateIso);
  const cleanTime = (time || '').trim();
  if (cleanTime && TIME_ONLY_REGEX.test(cleanTime)) {
    return `${base} ${cleanTime}`;
  }
  return base;
}

/**
 * Devuelve la fecha local actual (o de `date`) en formato YYYY-MM-DD
 * utilizando los componentes del calendario local en lugar de UTC.
 */
export function getLocalTodayIso(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Suma `weeks` semanas (bloques de 7 días) a una fecha calendario YYYY-MM-DD (o YYYY-MM-DD HH:mm)
 * manteniendo toda la aritmética en UTC puro para evitar desfases DST/TZ.
 */
export function computeWeekCutoffIso(startDateStr: string, weeks: number): string {
  const [y, m, d] = extractDatePart(startDateStr).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + weeks * 7)).toISOString().slice(0, 10);
}

/**
 * Calcula la cantidad máxima de semanas necesarias para cubrir desde
 * `firstDateStr` hasta `lastDateStr` (inclusive) en calendario UTC puro.
 */
export function computeMaxWeeksBetween(firstDateStr: string, lastDateStr: string): number {
  const [y1, m1, d1] = extractDatePart(firstDateStr).split('-').map(Number);
  const [y2, m2, d2] = extractDatePart(lastDateStr).split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.max(1, Math.ceil((t2 - t1) / WEEK_MS) + 1);
}

/**
 * Avanza `currentWeeks` sobre un arreglo de fechas YYYY-MM-DD (o YYYY-MM-DD HH:mm) ordenadas
 * hasta revelar al menos una fecha oculta adicional o alcanzar todas las fechas.
 */
export function advanceVisibleWeeks(sortedDates: readonly string[], currentWeeks: number): number {
  if (sortedDates.length === 0) return currentWeeks;
  const firstDateStr = sortedDates[0];
  const lastDateStr = sortedDates[sortedDates.length - 1];
  const maxWeeks = computeMaxWeeksBetween(firstDateStr, lastDateStr);

  let nextWeeks = currentWeeks;
  const prevCutoff = computeWeekCutoffIso(firstDateStr, nextWeeks);
  const prevCount = sortedDates.filter((d) => extractDatePart(d) < prevCutoff).length;

  while (nextWeeks < maxWeeks) {
    nextWeeks++;
    const nextCutoff = computeWeekCutoffIso(firstDateStr, nextWeeks);
    const nextCount = sortedDates.filter((d) => extractDatePart(d) < nextCutoff).length;
    if (nextCount > prevCount || nextCount >= sortedDates.length) {
      break;
    }
  }

  return nextWeeks;
}
