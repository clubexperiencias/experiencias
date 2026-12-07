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
  });
});
