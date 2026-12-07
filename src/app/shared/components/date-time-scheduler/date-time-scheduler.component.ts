import { Component, computed, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FechaPipe } from '../../pipes/format.pipes';
import {
  combineDateAndTime,
  extractDatePart,
  extractTimePart,
  getLocalTodayIso,
  isValidDateKey,
  isValidTimeSlot,
} from '../../utils/date.util';

export interface ScheduledDaySlot {
  key: string;
  time: string | null;
}

export interface ScheduledDayGroup {
  datePart: string;
  isPast: boolean;
  slots: ScheduledDaySlot[];
  times: string[];
}

export const QUICK_TIME_PRESETS: readonly string[] = ['09:00', '11:00', '15:00', '17:00'];

export function groupScheduledDates(
  dates: readonly string[],
  todayIso: string = getLocalTodayIso(),
): ScheduledDayGroup[] {
  const byDay = new Map<string, ScheduledDaySlot[]>();
  for (const entry of [...dates].sort()) {
    const datePart = extractDatePart(entry);
    const time = extractTimePart(entry);
    const list = byDay.get(datePart) || [];
    list.push({ key: entry, time });
    byDay.set(datePart, list);
  }

  return Array.from(byDay.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([datePart, slots]) => ({
      datePart,
      isPast: datePart < todayIso,
      slots,
      times: slots.map((s) => s.time).filter((t): t is string => Boolean(t)),
    }));
}

@Component({
  selector: 'app-date-time-scheduler',
  standalone: true,
  imports: [CommonModule, FechaPipe],
  templateUrl: './date-time-scheduler.component.html',
  styleUrls: ['./date-time-scheduler.component.css'],
})
export class DateTimeSchedulerComponent {
  readonly dates = input<string[]>([]);
  readonly allowTimes = input<boolean>(true);
  readonly autoAddOnPick = input<boolean>(false);
  readonly disabled = input<boolean>(false);
  readonly theme = input<'admin' | 'provider'>('admin');
  readonly pickerId = input<string>('dateSchedulerInput');
  readonly addButtonLabel = input<string>('Agregar fecha');
  readonly listHeading = input<string>('');
  readonly emptyMessage = input<string>('');
  readonly externalError = input<string | null>(null);

  readonly datesChange = output<string[]>();
  readonly toast = output<string>();

  readonly todayIso = getLocalTodayIso();
  readonly quickTimePresets = QUICK_TIME_PRESETS;

  readonly newDate = signal<string>('');
  readonly newTime = signal<string>('');
  readonly pendingTimes = signal<string[]>([]);
  readonly editingTimeDay = signal<string | null>(null);
  readonly inlineDayTimeInput = signal<string>('');
  readonly internalError = signal<string | null>(null);

  readonly displayedError = computed(() => this.internalError() || this.externalError());
  readonly groupedDates = computed<ScheduledDayGroup[]>(() =>
    groupScheduledDates(this.dates(), this.todayIso),
  );
  readonly uniqueScheduledDaysCount = computed(() => this.groupedDates().length);
  readonly futureScheduledDaysCount = computed(
    () => this.groupedDates().filter((d) => !d.isPast).length,
  );

  onDatePicked(val: string): void {
    if (val && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
      this.newDate.set(val);
      this.internalError.set(null);
      if (this.autoAddOnPick()) {
        this.addDate();
      }
    } else {
      this.newDate.set(val || '');
    }
  }

  onAddDateClick(dateInput?: HTMLInputElement): void {
    if (this.newDate().trim()) {
      this.addDate();
      return;
    }
    this.openDatePicker(dateInput);
  }

  openDatePicker(dateInput?: HTMLInputElement): void {
    if (!dateInput) return;
    if (typeof dateInput.showPicker === 'function') {
      try {
        dateInput.showPicker();
        return;
      } catch {
        // Fallback when showPicker is blocked by browser gesture policies
      }
    }
    dateInput.focus();
    dateInput.click();
  }

  addPendingTime(timeOverride?: string): void {
    const val = (timeOverride ?? this.newTime()).trim();
    if (!val) return;
    if (!isValidTimeSlot(val)) {
      this.internalError.set('Formato de horario inválido (usá HH:MM, ej. 09:00).');
      return;
    }
    this.internalError.set(null);
    this.pendingTimes.update((prev) =>
      prev.includes(val) ? prev : [...prev, val].sort(),
    );
    if (!timeOverride) {
      this.newTime.set('');
    }
  }

  removePendingTime(time: string): void {
    this.pendingTimes.update((prev) => prev.filter((t) => t !== time));
  }

  togglePendingTimePreset(time: string): void {
    if (this.pendingTimes().includes(time)) {
      this.removePendingTime(time);
    } else {
      this.addPendingTime(time);
    }
  }

  clearPendingTimes(): void {
    this.pendingTimes.set([]);
    this.newTime.set('');
  }

  addDate(): void {
    const d = this.newDate().trim();
    if (!d) return;
    if (!isValidDateKey(d)) {
      this.internalError.set('Formato de fecha inválido.');
      return;
    }
    if (d < this.todayIso) {
      this.internalError.set('No podés agregar una fecha anterior a hoy.');
      return;
    }

    const rawTimeInput = this.newTime().trim();
    if (this.allowTimes() && rawTimeInput && !isValidTimeSlot(rawTimeInput)) {
      this.internalError.set('Formato de horario inválido (usá HH:MM, ej. 09:00).');
      return;
    }

    const effectiveTimes = this.allowTimes()
      ? Array.from(
          new Set([
            ...this.pendingTimes(),
            ...(rawTimeInput ? [rawTimeInput] : []),
          ]),
        ).sort()
      : [];

    const candidates =
      effectiveTimes.length > 0
        ? effectiveTimes.map((t) => combineDateAndTime(d, t))
        : [d];

    const existing = this.dates();
    if (
      effectiveTimes.length === 0 &&
      existing.some((x) => extractDatePart(x) === d && Boolean(extractTimePart(x)))
    ) {
      this.internalError.set('Esa fecha ya tiene horarios cargados. Sumá un horario o quitá los existentes.');
      return;
    }

    const toAdd = candidates.filter((c) => !existing.includes(c));
    if (toAdd.length === 0) {
      this.internalError.set(
        effectiveTimes.length > 0
          ? 'Esa fecha con ese horario ya está agregada.'
          : 'Esa fecha ya está agregada.',
      );
      return;
    }

    this.internalError.set(null);
    const base = effectiveTimes.length > 0 ? existing.filter((x) => x !== d) : existing;
    const next = [...base, ...toAdd].sort();
    this.datesChange.emit(next);
    this.newDate.set('');
    this.newTime.set('');
  }

  removeDate(entry: string): void {
    const next = this.dates().filter((x) => x !== entry);
    this.datesChange.emit(next);
  }

  removeDay(datePart: string): void {
    const next = this.dates().filter((x) => extractDatePart(x) !== datePart);
    if (this.editingTimeDay() === datePart) {
      this.closeInlineTimeForDay();
    }
    this.datesChange.emit(next);
  }

  openInlineTimeForDay(datePart: string): void {
    if (this.editingTimeDay() === datePart) {
      this.closeInlineTimeForDay();
      return;
    }
    this.editingTimeDay.set(datePart);
    this.inlineDayTimeInput.set('');
    this.internalError.set(null);
  }

  closeInlineTimeForDay(): void {
    this.editingTimeDay.set(null);
    this.inlineDayTimeInput.set('');
  }

  addTimeToDay(datePart: string, timeOverride?: string): void {
    if (!this.allowTimes()) return;
    if (!isValidDateKey(datePart) || datePart < this.todayIso) {
      this.internalError.set('No podés agregar horarios a una fecha pasada.');
      return;
    }
    const cleanTime = (timeOverride ?? this.inlineDayTimeInput()).trim();
    if (!cleanTime) return;
    if (!isValidTimeSlot(cleanTime)) {
      this.internalError.set('Formato de horario inválido (usá HH:MM, ej. 09:00).');
      return;
    }
    const targetKey = combineDateAndTime(datePart, cleanTime);
    const existing = this.dates();
    if (existing.includes(targetKey)) {
      this.internalError.set('Ese horario ya está agregado para esta fecha.');
      return;
    }
    this.internalError.set(null);
    const withoutBareDay = existing.filter((x) => x !== datePart);
    const next = [...withoutBareDay, targetKey].sort();
    this.datesChange.emit(next);
    if (!timeOverride) {
      this.inlineDayTimeInput.set('');
    }
  }

  applyPendingTimesToAllDates(): void {
    if (!this.allowTimes()) return;
    const rawTimeInput = this.newTime().trim();
    const times = Array.from(
      new Set([
        ...this.pendingTimes(),
        ...(rawTimeInput && isValidTimeSlot(rawTimeInput) ? [rawTimeInput] : []),
      ]),
    ).sort();
    const existing = this.dates();
    if (times.length === 0 || existing.length === 0) return;

    const uniqueDays = Array.from(new Set(existing.map((d) => extractDatePart(d)))).sort();
    const futureDays = uniqueDays.filter((day) => day >= this.todayIso);
    if (futureDays.length === 0) {
      this.internalError.set('No hay fechas futuras para aplicar los horarios.');
      return;
    }

    const nextSet = new Set<string>();
    for (const day of uniqueDays) {
      if (day < this.todayIso) {
        // Preservar entradas pasadas intactas (siguen siendo removibles) sin sumar nuevos horarios
        for (const entry of existing) {
          if (extractDatePart(entry) === day) {
            nextSet.add(entry);
          }
        }
        continue;
      }
      for (const entry of existing) {
        if (extractDatePart(entry) === day && extractTimePart(entry)) {
          nextSet.add(entry);
        }
      }
      for (const t of times) {
        nextSet.add(combineDateAndTime(day, t));
      }
    }
    const next = Array.from(nextSet).sort();
    this.datesChange.emit(next);
    this.newTime.set('');
    this.internalError.set(null);
    this.toast.emit(`Se aplicaron los horarios a las ${futureDays.length} fecha(s) programadas.`);
  }

  resetDraftInputs(): void {
    this.newDate.set('');
    this.newTime.set('');
    this.pendingTimes.set([]);
    this.editingTimeDay.set(null);
    this.inlineDayTimeInput.set('');
    this.internalError.set(null);
  }
}
