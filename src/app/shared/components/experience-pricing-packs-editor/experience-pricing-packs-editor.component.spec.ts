import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ExperiencePricingPacksEditorComponent } from './experience-pricing-packs-editor.component';
import { ExperiencePricingPack } from '../../../core/models/experience.model';

describe('ExperiencePricingPacksEditorComponent', () => {
  let component: ExperiencePricingPacksEditorComponent;
  let fixture: ComponentFixture<ExperiencePricingPacksEditorComponent>;

  const getLocalTodayIso = (): string => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const getLocalYesterdayIso = (): string => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ExperiencePricingPacksEditorComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(ExperiencePricingPacksEditorComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should initialize todayIso using local calendar components', () => {
    const expected = getLocalTodayIso();
    expect(component.todayIso).toBe(expected);
    expect(/^\d{4}-\d{2}-\d{2}$/.test(component.todayIso)).toBe(true);
  });

  it('should include today and exclude yesterday in sanitizedAvailableDates', () => {
    const today = getLocalTodayIso();
    const yesterday = getLocalYesterdayIso();

    fixture.componentRef.setInput('availableDates', [yesterday, today, '2099-01-01']);
    fixture.detectChanges();

    const sanitized = component.sanitizedAvailableDates();
    expect(sanitized).toContain(today);
    expect(sanitized).toContain('2099-01-01');
    expect(sanitized).not.toContain(yesterday);
  });

  it('should accept today and reject yesterday in onAddSpecificDate', () => {
    const today = getLocalTodayIso();
    const yesterday = getLocalYesterdayIso();

    const testPack: ExperiencePricingPack = {
      id: 'pack-1',
      label: 'Promo 2x1',
      seats: 2,
      totalPriceArs: 20000,
      validWeekdays: [],
      validDates: [],
      active: true,
    };
    fixture.componentRef.setInput('packs', [testPack]);
    fixture.detectChanges();

    let emittedPacks: ExperiencePricingPack[] | undefined;
    component.packsChange.subscribe((packs) => {
      emittedPacks = packs;
    });

    // 1. Try yesterday -> should be rejected and not emit
    const inputYesterday = { value: yesterday } as HTMLInputElement;
    component.onAddSpecificDate('pack-1', { target: inputYesterday } as any);
    expect(emittedPacks).toBeUndefined();
    expect(inputYesterday.value).toBe('');

    // 2. Try today -> should be accepted and emitted in validDates
    const inputToday = { value: today } as HTMLInputElement;
    component.onAddSpecificDate('pack-1', { target: inputToday } as any);
    expect(emittedPacks).toBeDefined();
    expect(emittedPacks![0].validDates).toContain(today);
    expect(inputToday.value).toBe('');
  });

  it('should advance visible weeks beyond 100 weeks to reveal distant dates in loadMoreDates', () => {
    // 2027-01-01 and 2029-06-01 are ~126 weeks apart (> 100 weeks) and both in the future
    fixture.componentRef.setInput('availableDates', ['2027-01-01', '2029-06-01']);
    const testPack: ExperiencePricingPack = {
      id: 'pack-distant',
      label: 'Promo Lejana',
      seats: 2,
      totalPriceArs: 20000,
      validWeekdays: [],
      validDates: [],
      active: true,
    };
    fixture.componentRef.setInput('packs', [testPack]);
    fixture.detectChanges();

    expect(component.getVisibleWeeks('pack-distant')).toBe(1);
    expect(component.hasMoreDatesForPack(testPack)).toBe(true);
    expect(component.getVisibleDatesForPack(testPack)).toEqual(['2027-01-01']);

    component.loadMoreDates('pack-distant');
    expect(component.getVisibleWeeks('pack-distant')).toBeGreaterThan(100);
    expect(component.getVisibleDatesForPack(testPack)).toEqual(['2027-01-01', '2029-06-01']);
    expect(component.hasMoreDatesForPack(testPack)).toBe(false);

    // Repeated call terminates without looping indefinitely when no dates remain
    const weeksAfter = component.getVisibleWeeks('pack-distant');
    component.loadMoreDates('pack-distant');
    expect(component.getVisibleWeeks('pack-distant')).toBe(weeksAfter);
  });
});
