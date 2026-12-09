import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ExperiencesComponent } from './experiences.component';

describe('ExperiencesComponent (/experiencias)', () => {
  let component: ExperiencesComponent;
  let fixture: ComponentFixture<ExperiencesComponent>;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [ExperiencesComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(ExperiencesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    component.stopAutoplay();
    fixture.destroy();
  });

  it('should create the component and display main title and experience catalog items', () => {
    expect(component).toBeTruthy();
    const heading = fixture.nativeElement.querySelector('.section-main-title');
    expect(heading).toBeTruthy();
    expect(heading.textContent).toContain('Expediciones');

    const expCards = fixture.nativeElement.querySelectorAll('.exp-catalog-item');
    expect(expCards.length).toBeGreaterThanOrEqual(1);
  });

  it('should toggle technical details when clicking details button', () => {
    const mockExp = {
      id: 'test-exp-1',
      title: 'Kayak Test',
      slug: 'kayak-test',
      priceArs: 10000,
      priceUsd: 15,
      difficulty: 'Baja',
      region: 'Valle Central',
      coverImage: '/assets/images/kayak.jpg',
      status: 'publicada',
    } as any;
    component.toggleExperienceDetails(mockExp);
    fixture.detectChanges();

    expect(component.selectedExperience()?.id).toBe(mockExp.id);

    // Toggle off
    component.toggleExperienceDetails(mockExp);
    fixture.detectChanges();
    expect(component.selectedExperience()).toBeNull();
  });

  it('should link back to root / from the logo', () => {
    const brandLink = fixture.nativeElement.querySelector('.brand');
    expect(brandLink.getAttribute('routerlink') || brandLink.getAttribute('href')).toBe('/');
  });

  it('should link to /socios in the desktop nav', () => {
    const navLinks = fixture.nativeElement.querySelectorAll('.nav-actions a');
    const hrefs = Array.from(navLinks).map(
      (a: any) => a.getAttribute('routerlink') || a.getAttribute('href'),
    );
    expect(hrefs).toContain('/socios');
  });

  it('should map provider slug "club" alias to "club-de-experiencias" and preserve other slugs', () => {
    const expWithClub = {
      id: 'test-1',
      title: 'Test',
      providerSlug: 'club',
    } as any;
    expect(component.getProviderSlug(expWithClub)).toBe('club-de-experiencias');

    const expCustom = {
      id: 'test-2',
      title: 'Test 2',
      providerSlug: 'guia-montana',
    } as any;
    expect(component.getProviderSlug(expCustom)).toBe('guia-montana');
  });

  it('should include Ninguna in difficulty filter options', () => {
    const diffSelect: HTMLSelectElement = fixture.nativeElement.querySelector('#filter-difficulty');
    expect(diffSelect).toBeTruthy();
    const options = Array.from(diffSelect.options).map((opt) => opt.value);
    expect(options).toContain('Ninguna');
  });

  it('should not display difficulty stat when difficulty is Ninguna', () => {
    const exp = component.experienceService.publishedExperiences()[0];
    (component.experienceService as any)._experiences.set([
      {
        ...exp,
        id: 'test-ninguna',
        title: 'Expedición Ninguna',
        difficulty: 'Ninguna',
        isLocked: false,
        status: 'publicada',
      },
    ]);
    fixture.detectChanges();

    const catalogItems = fixture.nativeElement.querySelectorAll('.exp-catalog-item');
    expect(catalogItems.length).toBeGreaterThan(0);
    const metaRowText = catalogItems[0].querySelector('.exp-meta-row')?.textContent || '';
    expect(metaRowText).not.toContain('Dificultad');
  });

  it('should render filters and sort controls in expected order and sort by altitude, price, and antiquity correctly', () => {
    const selects = Array.from(
      fixture.nativeElement.querySelectorAll('.filter-stats-grid select'),
    ) as HTMLSelectElement[];
    expect(selects.map((s) => s.id)).toEqual([
      'filter-region',
      'filter-difficulty',
      'filter-duration',
      'sort-altitude',
      'sort-price',
      'sort-age',
    ]);

    const altitudeSelect: HTMLSelectElement = fixture.nativeElement.querySelector('#sort-altitude');
    const priceSelect: HTMLSelectElement = fixture.nativeElement.querySelector('#sort-price');
    const ageSelect: HTMLSelectElement = fixture.nativeElement.querySelector('#sort-age');
    expect(altitudeSelect).toBeTruthy();
    expect(priceSelect).toBeTruthy();
    expect(ageSelect).toBeTruthy();

    (component.experienceService as any)._experiences.set([
      {
        id: 'exp-low-old',
        title: 'Bajo y Antiguo',
        priceArs: 10000,
        altitudeMeters: 4200,
        createdAt: '2024-01-01T00:00:00Z',
        isLocked: false,
        status: 'publicada',
      },
      {
        id: 'exp-high-new',
        title: 'Alto y Nuevo',
        priceArs: 50000,
        altitudeMeters: 900,
        createdAt: '2026-11-01T00:00:00Z',
        isLocked: false,
        status: 'publicada',
      },
    ]);
    fixture.detectChanges();

    // Sort by altitude asc
    component.onSortAltitudeChange('asc');
    expect(component.filteredExperiences()[0].id).toBe('exp-high-new');

    // Sort by altitude desc
    component.onSortAltitudeChange('desc');
    expect(component.filteredExperiences()[0].id).toBe('exp-low-old');

    // Sort by price asc (should reset altitude sort)
    component.onSortPriceChange('asc');
    expect(component.sortAltitude()).toBe('todos');
    expect(component.filteredExperiences()[0].id).toBe('exp-low-old');

    // Sort by price desc
    component.onSortPriceChange('desc');
    expect(component.filteredExperiences()[0].id).toBe('exp-high-new');

    // Sort by age newest (should reset price and altitude sorts)
    component.onSortAgeChange('recientes');
    expect(component.sortPrice()).toBe('todos');
    expect(component.sortAltitude()).toBe('todos');
    expect(component.filteredExperiences()[0].id).toBe('exp-high-new');

    // Sort by age oldest
    component.onSortAgeChange('antiguas');
    expect(component.filteredExperiences()[0].id).toBe('exp-low-old');
  });

  it('should sort newly created experience as newest when created without explicit createdAt', async () => {
    (component.experienceService as any).supabase = {
      from: vi.fn().mockReturnValue({
        insert: vi.fn().mockResolvedValue({ error: null }),
        select: vi.fn().mockReturnValue({ maybeSingle: vi.fn().mockResolvedValue({ data: null }) }),
      }),
    };

    (component.experienceService as any)._experiences.set([
      {
        id: 'exp-older',
        title: 'Older Experience',
        priceArs: 20000,
        createdAt: '2025-01-01T00:00:00Z',
        isLocked: false,
        status: 'publicada',
      },
    ]);
    fixture.detectChanges();

    await component.experienceService.createExperience({
      id: 'exp-brand-new',
      slug: 'brand-new-exp',
      title: 'Brand New Exp',
      priceArs: 30000,
      status: 'publicada',
    } as any);

    fixture.detectChanges();
    component.onSortAgeChange('recientes');
    expect(component.filteredExperiences()[0].id).toBe('exp-brand-new');
  });

  it('should exclude no_listada experiences from pastExperiences while keeping ordinary unlocked past experiences visible', () => {
    (component.experienceService as any)._experiences.set([
      {
        id: 'exp-past-unlisted',
        slug: 'exp-past-unlisted',
        title: 'Unlisted Past Exp',
        priceArs: 15000,
        dates: ['2020-01-01'],
        datesOnRequest: false,
        blockBookingWithoutDates: true,
        displayLocation: 'no_listada',
        isLocked: false,
        status: 'publicada',
      },
      {
        id: 'exp-past-visible',
        slug: 'exp-past-visible',
        title: 'Visible Past Exp',
        priceArs: 15000,
        dates: ['2020-01-01'],
        datesOnRequest: false,
        blockBookingWithoutDates: true,
        displayLocation: 'pasadas',
        isLocked: false,
        status: 'publicada',
      },
      {
        id: 'exp-past-locked',
        slug: 'exp-past-locked',
        title: 'Locked Past Exp',
        priceArs: 15000,
        dates: ['2020-01-01'],
        datesOnRequest: false,
        blockBookingWithoutDates: true,
        displayLocation: 'pasadas',
        isLocked: true,
        status: 'publicada',
      },
    ]);
    fixture.detectChanges();

    expect(component.pastExperiences().map((e) => e.id)).toEqual(['exp-past-visible']);
  });
});
