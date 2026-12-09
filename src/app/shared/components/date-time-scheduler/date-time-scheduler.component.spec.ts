import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DateTimeSchedulerComponent, groupScheduledDates } from './date-time-scheduler.component';

describe('DateTimeSchedulerComponent', () => {
  let component: DateTimeSchedulerComponent;
  let fixture: ComponentFixture<DateTimeSchedulerComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DateTimeSchedulerComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(DateTimeSchedulerComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('groups timed and untimed entries by unique day sorted chronologically', () => {
    const grouped = groupScheduledDates(
      ['2099-12-21', '2099-12-20 15:00', '2099-12-20 09:00', '2020-01-01'],
      '2026-12-01',
    );

    expect(grouped.map((g) => g.datePart)).toEqual(['2020-01-01', '2099-12-20', '2099-12-21']);
    expect(grouped[0].isPast).toBe(true);
    expect(grouped[1].isPast).toBe(false);
    expect(grouped[1].times).toEqual(['09:00', '15:00']);
    expect(grouped[2].times).toEqual([]);
  });

  it('emits dates with pending times and replaces bare untimed entry when adding a time inline', () => {
    const emitted: string[][] = [];
    component.datesChange.subscribe((val) => emitted.push(val));

    component.newDate.set('2099-12-20');
    component.togglePendingTimePreset('09:00');
    component.togglePendingTimePreset('15:00');
    component.addDate();

    expect(emitted[0]).toEqual(['2099-12-20 09:00', '2099-12-20 15:00']);

    fixture.componentRef.setInput('dates', ['2099-12-21']);
    fixture.detectChanges();
    component.addTimeToDay('2099-12-21', '11:00');

    expect(emitted[1]).toEqual(['2099-12-21 11:00']);
  });

  it('applies pending times across all existing days while preserving existing timed slots', () => {
    fixture.componentRef.setInput('dates', ['2099-12-20 09:00', '2099-12-21']);
    fixture.detectChanges();

    let result: string[] | undefined;
    component.datesChange.subscribe((val) => (result = val));

    component.pendingTimes.set(['17:00']);
    component.applyPendingTimesToAllDates();

    expect(result).toEqual(['2099-12-20 09:00', '2099-12-20 17:00', '2099-12-21 17:00']);
  });

  it('rejects past dates and duplicate slots', () => {
    component.newDate.set('2020-01-01');
    component.addDate();
    expect(component.displayedError()).toBe('No podés agregar una fecha anterior a hoy.');

    fixture.componentRef.setInput('dates', ['2099-12-20 09:00']);
    fixture.detectChanges();
    component.addTimeToDay('2099-12-20', '09:00');
    expect(component.displayedError()).toBe('Ese horario ya está agregado para esta fecha.');

    component.newDate.set('2099-12-20');
    component.pendingTimes.set([]);
    component.newTime.set('');
    component.addDate();
    expect(component.displayedError()).toBe(
      'Esa fecha ya tiene horarios cargados. Sumá un horario o quitá los existentes.',
    );
  });

  it('renders a removable Sin horario fijo pill on mixed days alongside timed pills', () => {
    fixture.componentRef.setInput('dates', ['2099-12-20', '2099-12-20 09:00']);
    fixture.detectChanges();

    const pills = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('.dts-day-time-pill'),
    );
    expect(pills.length).toBe(2);
    expect(pills[0].textContent).toContain('Sin horario fijo');
    expect(pills[1].textContent).toContain('09:00 hs');

    let emitted: string[] | undefined;
    component.datesChange.subscribe((val) => (emitted = val));

    const removeBtn = pills[0].querySelector('.dts-day-time-remove') as HTMLButtonElement;
    removeBtn.click();
    expect(emitted).toEqual(['2099-12-20 09:00']);
  });

  it('rejects adding times to past days and skips past days during bulk apply while keeping them removable', () => {
    fixture.componentRef.setInput('dates', ['2020-01-01', '2099-12-20']);
    fixture.detectChanges();

    const emitted: string[][] = [];
    component.datesChange.subscribe((val) => emitted.push(val));

    // Direct inline add on past day is rejected
    component.addTimeToDay('2020-01-01', '10:00');
    expect(component.displayedError()).toBe('No podés agregar horarios a una fecha pasada.');
    expect(emitted.length).toBe(0);

    // Bulk apply skips past day (keeps it intact) and applies only to future day
    component.pendingTimes.set(['17:00']);
    component.applyPendingTimesToAllDates();
    expect(emitted[0]).toEqual(['2020-01-01', '2099-12-20 17:00']);

    // Past day remains removable
    component.removeDay('2020-01-01');
    expect(emitted[1]).toEqual(['2099-12-20']);
  });

  it('automatically adds a date when picked from the calendar picker by default', () => {
    const emitted: string[][] = [];
    component.datesChange.subscribe((val) => emitted.push(val));

    const inputEl = fixture.nativeElement.querySelector('input[type="date"]') as HTMLInputElement;
    inputEl.value = '2099-12-25';
    inputEl.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(emitted[0]).toEqual(['2099-12-25']);
    expect(component.newDate()).toBe('');
  });
});
