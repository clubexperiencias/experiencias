/**
 * Utilidades puras de fechas locales y ventanas semanales de calendario (YYYY-MM-DD).
 * Evitan desfases de zona horaria (ej. UTC-3 después de las 21:00) y saltos DST.
 */

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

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
 * Suma `weeks` semanas (bloques de 7 días) a una fecha calendario YYYY-MM-DD
 * manteniendo toda la aritmética en UTC puro para evitar desfases DST/TZ.
 */
export function computeWeekCutoffIso(startDateStr: string, weeks: number): string {
  const [y, m, d] = startDateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + weeks * 7)).toISOString().slice(0, 10);
}

/**
 * Calcula la cantidad máxima de semanas necesarias para cubrir desde
 * `firstDateStr` hasta `lastDateStr` (inclusive) en calendario UTC puro.
 */
export function computeMaxWeeksBetween(firstDateStr: string, lastDateStr: string): number {
  const [y1, m1, d1] = firstDateStr.split('-').map(Number);
  const [y2, m2, d2] = lastDateStr.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.max(1, Math.ceil((t2 - t1) / WEEK_MS) + 1);
}

/**
 * Avanza `currentWeeks` sobre un arreglo de fechas YYYY-MM-DD ordenadas
 * hasta revelar al menos una fecha oculta adicional o alcanzar todas las fechas.
 */
export function advanceVisibleWeeks(sortedDates: readonly string[], currentWeeks: number): number {
  if (sortedDates.length === 0) return currentWeeks;
  const firstDateStr = sortedDates[0];
  const lastDateStr = sortedDates[sortedDates.length - 1];
  const maxWeeks = computeMaxWeeksBetween(firstDateStr, lastDateStr);

  let nextWeeks = currentWeeks;
  const prevCutoff = computeWeekCutoffIso(firstDateStr, nextWeeks);
  const prevCount = sortedDates.filter((d) => d < prevCutoff).length;

  while (nextWeeks < maxWeeks) {
    nextWeeks++;
    const nextCutoff = computeWeekCutoffIso(firstDateStr, nextWeeks);
    const nextCount = sortedDates.filter((d) => d < nextCutoff).length;
    if (nextCount > prevCount || nextCount >= sortedDates.length) {
      break;
    }
  }

  return nextWeeks;
}
