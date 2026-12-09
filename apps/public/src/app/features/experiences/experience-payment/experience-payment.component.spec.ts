import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { ExperiencePaymentComponent } from './experience-payment.component';
import { ProviderStoreService } from '../../../core/services/provider-store.service';
import { ExperienceService } from '../../../core/services/experience.service';
import { NewsletterService } from '../../../core/services/newsletter.service';
import { NotificationService } from '../../../core/services/notification.service';
import { AdminStoreService } from '../../../core/services/admin-store.service';
import { DiscountService } from '../../../core/services/discount.service';
import { Experience } from '../../../core/models/experience.model';

const MOCK_LODGING_EXP: Experience = {
  id: 'exp-hosp-1',
  slug: 'cabana-del-valle',
  title: 'Cabaña del Valle',
  shortTitle: 'Cabaña del Valle',
  description: 'Hermosa cabaña equipada para disfrutar de la tranquilidad.',
  category: 'hospedajes',
  region: 'Valle Central y Ambato',
  meetingPoint: 'Ruta 4 km 18',
  difficulty: 'Baja',
  durationDays: 1,
  durationLabel: 'Noches',
  priceArs: 45000,
  priceUsd: 35,
  maxSpotsPerGroup: 4,
  altitudeMeters: 850,
  isExclusiveClub: false,
  dates: [],
  status: 'publicada',
  coverImage: '/assets/images/kayak.jpg',
  galleryImages: [],
  highlights: ['Tranquilidad'],
  included: ['Ropa blanca', 'Desayuno'],
  providerName: 'Hostería Catamarca',
  providerId: 'prov-1',
  mpConnected: true,
};

describe('ExperiencePaymentComponent - Lodging Stay Date Handling and Submission', () => {
  let component: ExperiencePaymentComponent;
  let fixture: ComponentFixture<ExperiencePaymentComponent>;
  let expService: ExperienceService;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [ExperiencePaymentComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: { get: () => 'cabana-del-valle' },
              queryParamMap: { get: () => null },
            },
            paramMap: of({ get: () => 'cabana-del-valle' }),
            queryParamMap: of({ get: () => null }),
          },
        },
        ProviderStoreService,
        ExperienceService,
        NewsletterService,
        NotificationService,
        AdminStoreService,
        DiscountService,
      ],
    }).compileComponents();

    expService = TestBed.inject(ExperienceService);
    vi.spyOn(expService, 'getExperienceBySlug').mockReturnValue(MOCK_LODGING_EXP);
    vi.spyOn(expService, 'getPublishedExperienceBySlug').mockReturnValue(MOCK_LODGING_EXP);

    fixture = TestBed.createComponent(ExperiencePaymentComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('should initialize a default valid stay for lodging', () => {
    expect(component.isLodging()).toBe(true);
    expect(component.checkInDate()).toBeTruthy();
    expect(component.checkOutDate()).toBeTruthy();
    expect(component.form.controls.date.value).toContain('al');
    expect(component.form.controls.date.valid).toBe(true);
  });

  it('should clear and invalidate form.controls.date when check-in is cleared', () => {
    component.onCheckInInput('');

    expect(component.checkInDate()).toBe('');
    expect(component.form.controls.date.value).toBe('');
    expect(component.form.controls.date.invalid).toBe(true);
    expect(component.form.controls.date.errors?.['required']).toBe(true);
    expect(component.canSubmit()).toBe(false);
  });

  it('should clear and invalidate form.controls.date when check-out is cleared', () => {
    component.onCheckOutInput('');

    expect(component.checkOutDate()).toBe('');
    expect(component.form.controls.date.value).toBe('');
    expect(component.form.controls.date.invalid).toBe(true);
    expect(component.form.controls.date.errors?.['required']).toBe(true);
    expect(component.canSubmit()).toBe(false);
  });

  it('should clear and invalidate form.controls.date when check-out is before or equal to check-in', () => {
    component.checkInDate.set('2026-12-10');
    component.onCheckOutInput('2026-12-05');

    expect(component.isCheckOutValid()).toBe(false);
    expect(component.selectedNights()).toBe(0);
    expect(component.form.controls.date.value).toBe('');
    expect(component.form.controls.date.invalid).toBe(true);
    expect(component.form.controls.date.errors?.['invalidCheckOut']).toBe(true);
    expect(component.canSubmit()).toBe(false);

    component.onCheckOutInput('2026-12-10');
    expect(component.isCheckOutValid()).toBe(false);
    expect(component.selectedNights()).toBe(0);
    expect(component.form.controls.date.value).toBe('');
    expect(component.form.controls.date.invalid).toBe(true);
    expect(component.form.controls.date.errors?.['invalidCheckOut']).toBe(true);
  });

  it('should format and validate form.controls.date when both endpoints form a valid stay', () => {
    component.checkInDate.set('2026-12-10');
    component.checkOutDate.set('2026-12-13');
    component.syncLodgingDateForm();

    expect(component.isCheckOutValid()).toBe(true);
    expect(component.selectedNights()).toBe(3);
    expect(component.form.controls.date.value).toBe('2026-12-10 al 2026-12-13 (3 noches)');
    expect(component.form.controls.date.valid).toBe(true);
  });

  it('should recalculate unavailableNights and clear stale errors when participants count changes', () => {
    const store = TestBed.inject(ProviderStoreService);
    vi.spyOn(store, 'isStayAvailable').mockImplementation((_, __, ___, participants) => {
      if ((participants ?? 1) > 2) {
        return { available: false, unavailableNights: ['2026-12-10'] };
      }
      return { available: true, unavailableNights: [] };
    });

    component.checkInDate.set('2026-12-10');
    component.checkOutDate.set('2026-12-13');
    component.form.controls.participants.setValue(4);

    expect(component.form.controls.date.errors?.['unavailableNights']).toEqual(['2026-12-10']);
    expect(component.submitError()).toContain('2026-12-10');

    component.form.controls.participants.setValue(2);

    expect(component.form.controls.date.errors).toBeNull();
    expect(component.submitError()).toBeNull();
  });

  it('should block submit() and set submitError when stay dates are incomplete or invalid', async () => {
    component.checkInDate.set('');
    component.checkOutDate.set('2026-12-13');
    (component as any).syncLodgingDateForm();

    await component.submit();

    expect(component.submitError()).toBe(
      'Por favor seleccioná las fechas de check-in y check-out de la estadía.',
    );
    expect(component.submitting()).toBe(false);
  });

  it('should block submit() and set checkout error when checkout is before or equal to check-in', async () => {
    component.checkInDate.set('2026-12-10');
    component.checkOutDate.set('2026-12-08');
    (component as any).syncLodgingDateForm();

    await component.submit();

    expect(component.submitError()).toBe(
      'La fecha de check-out debe ser posterior a la fecha de check-in.',
    );
    expect(component.submitting()).toBe(false);
  });

  it('should block submitMercadoPago() and set submitError when stay dates are incomplete', async () => {
    component.checkInDate.set('2026-12-10');
    component.checkOutDate.set('');
    (component as any).syncLodgingDateForm();

    await component.submitMercadoPago();

    expect(component.submitError()).toBe(
      'Por favor seleccioná las fechas de check-in y check-out de la estadía.',
    );
    expect(component.submitting()).toBe(false);
  });

  it('should block submitMercadoPago() and set checkout error when checkout is before or equal to check-in', async () => {
    component.checkInDate.set('2026-12-10');
    component.checkOutDate.set('2026-12-10');
    (component as any).syncLodgingDateForm();

    await component.submitMercadoPago();

    expect(component.submitError()).toBe(
      'La fecha de check-out debe ser posterior a la fecha de check-in.',
    );
    expect(component.submitting()).toBe(false);
  });

  it('should pass stayLength and calculate lodging subtotal based on stay length when submitting transfer', async () => {
    component.checkInDate.set('2026-12-10');
    component.checkOutDate.set('2026-12-13');
    (component as any).syncLodgingDateForm();

    expect(component.selectedNights()).toBe(3);
    expect(component.subtotal()).toBe(45000 * 3);

    const newsletter = TestBed.inject(NewsletterService);
    vi.spyOn(newsletter, 'getAuthenticatedMember').mockResolvedValue({
      email: 'test@example.com',
      fullName: 'Test User',
      tier: 'emergente',
    } as any);
    vi.spyOn(newsletter, 'updateMemberProfile').mockResolvedValue({ success: true } as any);

    const store = TestBed.inject(ProviderStoreService);
    const submitTransferSpy = vi.spyOn(store, 'submitTransfer').mockResolvedValue({
      id: 'sub-123',
      experienceId: 'exp-hosp-1',
      experienceTitle: 'Cabaña del Valle',
      date: '2026-12-10 al 2026-12-13 (3 noches)',
      participants: 2,
      stayLength: 3,
      amountArs: 135000,
      fullName: 'Test User',
      email: 'test@example.com',
      dni: '12345678',
      phone: '12345678',
      status: 'pending',
      receiptUrl: 'https://example.com/receipt.png',
      createdAt: '2026-12-01',
    } as any);

    component.form.patchValue({
      fullName: 'Test User',
      email: 'test@example.com',
      dni: '12345678',
      phone: '12345678',
      participants: 2,
    });
    component.receiptFile.set(new File(['dummy'], 'receipt.png', { type: 'image/png' }));

    await component.submit();

    expect(submitTransferSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        experienceId: 'exp-hosp-1',
        stayLength: 3,
        participants: 2,
      }),
    );
  });





  it('should compute and render USD equivalent for transfer and total', () => {
    // Ensure auth is marked ready so checkout shell renders
    component.authReady.set(true);
    fixture.detectChanges();

    // Total is calculated from stay dates or base price (e.g., 45000 * 2 nights = 90000)
    expect(component.total()).toBeGreaterThan(0);
    const expectedUsd = Math.round(component.total() / (component.usdExchangeRate() || 1000));
    expect(component.totalUsd()).toBe(expectedUsd);

    const compiled = fixture.nativeElement as HTMLElement;
    const usdEquivalentEl = compiled.querySelector('.pay-usd-equivalent');
    expect(usdEquivalentEl).toBeTruthy();
    expect(usdEquivalentEl?.textContent).toContain(`o \$${expectedUsd} USD`);
    expect(usdEquivalentEl?.textContent).toContain('(extranjeros)');

    const usdSubEl = compiled.querySelector('.pay-usd-sub');
    expect(usdSubEl).toBeTruthy();
    expect(usdSubEl?.textContent).toContain(`o \$${expectedUsd} USD`);
    expect(usdSubEl?.textContent).toContain('(extranjeros)');
  });

  it('should sanitize technical storage RLS errors in submit() and show a friendly message', async () => {
    const newsletter = TestBed.inject(NewsletterService);
    vi.spyOn(newsletter, 'getAuthenticatedMember').mockResolvedValue({
      email: 'test@example.com',
      fullName: 'Test User',
      tier: 'emergente',
    } as any);
    vi.spyOn(newsletter, 'updateMemberProfile').mockResolvedValue({ success: true } as any);

    component.form.setValue({
      date: '2026-12-10 al 2026-12-13 (3 noches)',
      fullName: 'Test User',
      email: 'test@example.com',
      dni: '12345678',
      phone: '12345678',
      participants: 2,
    });
    component.checkInDate.set('2026-12-10');
    component.checkOutDate.set('2026-12-13');
    component.receiptFile.set(new File(['dummy'], 'receipt.png', { type: 'image/png' }));

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => { });
    const store = TestBed.inject(ProviderStoreService);
    vi.spyOn(store, 'submitTransfer').mockRejectedValue(
      new Error('No se pudo subir el archivo a Supabase Storage: new row violates row-level security policy'),
    );

    await component.submit();

    expect(component.submitError()).toBe(
      'No pudimos registrar tu comprobante en este momento. Por favor, intentá de nuevo más tarde o comunicate con el Club.',
    );
    expect(consoleErrorSpy).toHaveBeenCalled();
    expect(component.submitting()).toBe(false);
  });

  it('should call /api/mercadopago with create-preference and resolved providerId', async () => {
    const newsletter = TestBed.inject(NewsletterService);
    vi.spyOn(newsletter, 'getAuthenticatedMember').mockResolvedValue({
      email: 'test@example.com',
      fullName: 'Test User',
      tier: 'emergente',
    } as any);
    vi.spyOn(newsletter, 'updateMemberProfile').mockResolvedValue({ success: true } as any);

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (url.includes('/api/mercadopago')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ init_point: 'https://mercadopago.com/init' }),
        } as any);
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve([]),
      } as any);
    });

    const store = TestBed.inject(ProviderStoreService);
    vi.spyOn(store, 'submitMercadoPagoPending').mockResolvedValue(true as any);

    component.form.setValue({
      date: '2026-12-10 al 2026-12-13 (3 noches)',
      fullName: 'Test User',
      email: 'test@example.com',
      dni: '12345678',
      phone: '12345678',
      participants: 2,
    });
    component.checkInDate.set('2026-12-10');
    component.checkOutDate.set('2026-12-13');

    const originalLocation = window.location;
    Object.defineProperty(window, 'location', {
      writable: true,
      configurable: true,
      value: { ...originalLocation, href: '', pathname: '/experiencias/cabana-del-valle/pago' },
    });

    try {
      await component.submitMercadoPago();
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/mercadopago',
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('"action":"create-preference"'),
        }),
      );
      const requestBody = JSON.parse(fetchSpy.mock.calls[0][1]?.body as string);
      expect(requestBody.providerId).toBe('prov-1');
      expect(window.location.href).toBe('https://mercadopago.com/init');
    } finally {
      Object.defineProperty(window, 'location', {
        writable: true,
        configurable: true,
        value: originalLocation,
      });
    }
  });

  it('should support open dates with weekday options and promo packs for non-lodging', () => {
    const promoExp: Experience = {
      id: 'exp-promo-kayak',
      slug: 'promo-2x1-hidropedales-y-kayaks',
      title: 'Promo 2x1 hidropedales y kayaks',
      category: 'expediciones',
      priceArs: 16000,
      dates: [],
      pricingPacks: [
        {
          id: 'pack-2x1',
          label: 'Promo 2x1',
          seats: 2,
          totalPriceArs: 16000,
          validWeekdays: [1, 2, 3, 4, 5],
          active: true,
        },
      ],
      status: 'publicada',
      providerId: 'prov-kayak',
    } as any;

    vi.spyOn(expService, 'getExperienceBySlug').mockReturnValue(promoExp);
    vi.spyOn(expService, 'getPublishedExperienceBySlug').mockReturnValue(promoExp);

    const router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const testFixture = TestBed.createComponent(ExperiencePaymentComponent);
    const testComponent = testFixture.componentInstance;
    testComponent.authReady.set(true);
    testFixture.detectChanges();

    expect(testComponent.hasNoFixedDates()).toBe(true);
    expect(testComponent.openDateOptions().length).toBe(2);
    expect(testComponent.openDateOptions()[0].value).toBe('A coordinar (Lunes a Viernes)');
    expect(testComponent.openDateOptions()[1].value).toBe('A coordinar (Fines de semana y feriados)');
    expect(testComponent.form.controls.date.value).toBe('A coordinar (Lunes a Viernes)');

    // In weekday mode, Promo 2x1 is available and auto-selected
    expect(testComponent.availablePacksForSelectedDate().length).toBe(1);
    expect(testComponent.selectedPricingPack()?.id).toBe('pack-2x1');
    expect(testComponent.form.controls.participants.value).toBe(2);
    expect(testComponent.total()).toBe(16000);

    // Explicit choice of individual tariff must not be overridden by auto-selection effect
    testComponent.selectPricingPack(null);
    testFixture.detectChanges();
    expect(testComponent.selectedPricingPack()).toBeNull();
    testComponent.form.controls.participants.setValue(1);
    testFixture.detectChanges();
    expect(testComponent.selectedPricingPack()).toBeNull();
    expect(testComponent.form.controls.participants.value).toBe(1);
    expect(testComponent.total()).toBe(16000);

    // Setting 2 participants with individual tariff calculates 2 * priceArs = 32000
    testComponent.form.controls.participants.setValue(2);
    testFixture.detectChanges();
    expect(testComponent.total()).toBe(32000);

    // Re-selecting the promo pack explicitly should restore pack price
    const promoPack = testComponent.availablePacksForSelectedDate()[0];
    testComponent.selectPricingPack(promoPack);
    testFixture.detectChanges();
    expect(testComponent.selectedPricingPack()?.id).toBe('pack-2x1');
    expect(testComponent.form.controls.participants.value).toBe(2);
    expect(testComponent.total()).toBe(16000);

    // Switching to weekend mode
    testComponent.selectOpenDateOption('A coordinar (Fines de semana y feriados)');
    expect(testComponent.availablePacksForSelectedDate().length).toBe(0);
    expect(testComponent.selectedPricingPack()).toBeNull();

    // Switching back to weekday mode
    testComponent.selectOpenDateOption('A coordinar (Lunes a Viernes)');
    expect(testComponent.availablePacksForSelectedDate().length).toBe(1);

    // Form validity for submission
    testComponent.form.patchValue({
      fullName: 'Cliente Ejemplo',
      email: 'cliente@test.com',
      dni: '12345678',
      phone: '3834123456',
    });
    testComponent.receiptFile.set(new File(['dummy'], 'recibo.jpg', { type: 'image/jpeg' }));
    expect(testComponent.canSubmit()).toBe(true);

    // Verify open-date tiles in DOM when user is authenticated and auth is ready
    testComponent.authReady.set(true);
    testComponent.checkoutMember.set({ id: 'm-1', email: 'test@example.com' } as any);
    testFixture.detectChanges();

    const openDateButtons = testFixture.nativeElement.querySelectorAll('.pay-open-date-tile');
    expect(openDateButtons.length).toBe(2);
    expect(openDateButtons[0].disabled).toBe(false);

    testComponent.submitting.set(true);
    testFixture.detectChanges();
    expect(openDateButtons[0].disabled).toBe(true);
    expect(openDateButtons[1].disabled).toBe(true);
  });

  it('should preserve compatible weekday or weekend date selection when selecting a pack with [1, 6] validWeekdays', () => {
    const mixedPackExp: Experience = {
      id: 'exp-mixed-pack',
      slug: 'cabana-del-valle',
      title: 'Paseo en kayak',
      category: 'expediciones',
      priceArs: 15000,
      dates: [],
      pricingPacks: [
        {
          id: 'pack-mixed',
          label: 'Pack Mixto',
          seats: 2,
          totalPriceArs: 25000,
          validWeekdays: [1, 6],
          active: true,
        },
      ],
      status: 'publicada',
      providerId: 'prov-kayak',
    } as any;

    vi.spyOn(expService, 'getExperienceBySlug').mockReturnValue(mixedPackExp);
    vi.spyOn(expService, 'getPublishedExperienceBySlug').mockReturnValue(mixedPackExp);

    const router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const testFixture = TestBed.createComponent(ExperiencePaymentComponent);
    const testComponent = testFixture.componentInstance;
    testComponent.authReady.set(true);
    testFixture.detectChanges();

    const mixedPack = mixedPackExp.pricingPacks![0];

    // 1. Current date option is weekend: selecting pack should preserve weekend option
    testComponent.form.controls.date.setValue('A coordinar (Fines de semana y feriados)');
    testComponent.selectPricingPack(mixedPack);
    expect(testComponent.form.controls.date.value).toBe('A coordinar (Fines de semana y feriados)');

    // 2. Current date option is weekday: selecting pack should preserve weekday option
    testComponent.form.controls.date.setValue('A coordinar (Lunes a Viernes)');
    testComponent.selectPricingPack(mixedPack);
    expect(testComponent.form.controls.date.value).toBe('A coordinar (Lunes a Viernes)');

    // 3. For a weekday-only pack ([1, 2, 3]), selecting it from weekend should change to weekday
    const weekdayOnlyPack = {
      ...mixedPack,
      id: 'pack-weekday-only',
      validWeekdays: [1, 2, 3],
    };
    testComponent.form.controls.date.setValue('A coordinar (Fines de semana y feriados)');
    testComponent.selectPricingPack(weekdayOnlyPack);
    expect(testComponent.form.controls.date.value).toBe('A coordinar (Lunes a Viernes)');
  });

  it('should paginate dateOptions by weeks and reveal more on loadMoreWeeks', () => {
    const dates = [
      '2099-01-01',
      '2099-01-03',
      '2099-01-10',
      '2099-01-18',
    ];
    const paginatedExp = {
      ...MOCK_LODGING_EXP,
      category: 'paseos-en-barco' as any,
      dates,
    };
    const expService = TestBed.inject(ExperienceService);
    vi.spyOn(expService, 'getPublishedExperienceBySlug').mockReturnValue(paginatedExp);

    const testFixture = TestBed.createComponent(ExperiencePaymentComponent);
    const testComponent = testFixture.componentInstance;
    testComponent.authReady.set(true);
    testFixture.detectChanges();

    expect(testComponent.visibleWeeksCount()).toBe(1);
    expect(testComponent.visibleDateOptions().map((o: any) => o.date)).toEqual(['2099-01-01', '2099-01-03']);
    expect(testComponent.hasMoreWeeks()).toBe(true);

    testComponent.loadMoreWeeks();
    expect(testComponent.visibleDateOptions().map((o: any) => o.date)).toEqual(['2099-01-01', '2099-01-03', '2099-01-10']);
    expect(testComponent.hasMoreWeeks()).toBe(true);

    testComponent.loadMoreWeeks();
    expect(testComponent.visibleDateOptions().map((o: any) => o.date)).toEqual([
      '2099-01-01',
      '2099-01-03',
      '2099-01-10',
      '2099-01-18',
    ]);
    expect(testComponent.hasMoreWeeks()).toBe(false);
  });

  it('should block booking, blur payment/data sections, and show provider profile link when blockBookingWithoutDates is true and no dates exist', () => {
    const blockedExp: Experience = {
      id: 'exp-blocked-kayak',
      slug: 'cabana-del-valle',
      title: 'Kayak Sin Fechas',
      category: 'expediciones',
      priceArs: 20000,
      dates: [],
      blockBookingWithoutDates: true,
      status: 'publicada',
      providerId: 'prov-1',
      providerSlug: 'guia-aventura',
    } as any;

    vi.spyOn(expService, 'getExperienceBySlug').mockReturnValue(blockedExp);
    vi.spyOn(expService, 'getPublishedExperienceBySlug').mockReturnValue(blockedExp);

    const router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const testFixture = TestBed.createComponent(ExperiencePaymentComponent);
    const testComponent = testFixture.componentInstance;
    testComponent.authReady.set(true);
    testFixture.detectChanges();

    expect(testComponent.isBookingBlocked()).toBe(true);
    expect(testComponent.hasNoFixedDates()).toBe(false);
    expect(testComponent.canSubmit()).toBe(false);
    expect(testComponent.providerProfileRoute()).toBe('/prestadores/guia-aventura');

    const el = testFixture.nativeElement as HTMLElement;
    const blockedNotice = el.querySelector('.pay-no-dates-blocked');
    expect(blockedNotice).toBeTruthy();
    expect(blockedNotice?.textContent).toContain('No hay fechas disponibles próximas');

    const providerBtn = el.querySelector('.pay-provider-profile-btn');
    expect(providerBtn).toBeTruthy();
    expect(providerBtn?.textContent).toContain('Visitar perfil del prestador');

    const blurredSections = el.querySelectorAll('.pay-section-blurred');
    expect(blurredSections.length).toBeGreaterThanOrEqual(2);
  });

  it('should read blockBookingWithoutDates from liveExp and fall back to storeExp when live value is undefined', () => {
    const providerStore = TestBed.inject(ProviderStoreService);
    const liveExpWithFlag = {
      id: 'exp-live-flag',
      slug: 'exp-live-flag',
      title: 'Live Flag Exp',
      category: 'expediciones',
      priceArs: 15000,
      dates: [],
      blockBookingWithoutDates: true,
      status: 'publicada',
    } as any;

    const storeExpFallback = {
      id: 'exp-live-flag',
      slug: 'exp-live-flag',
      blockBookingWithoutDates: false,
    } as any;

    vi.spyOn(expService, 'getPublishedExperienceBySlug').mockReturnValue(liveExpWithFlag);
    vi.spyOn(providerStore, 'getExperienceBySlug').mockReturnValue(storeExpFallback);

    const testFixture = TestBed.createComponent(ExperiencePaymentComponent);
    const testComponent = testFixture.componentInstance;
    expect(testComponent.experience()?.blockBookingWithoutDates).toBe(true);

    const liveExpWithoutFlag = { ...liveExpWithFlag, blockBookingWithoutDates: undefined };
    const storeExpWithFlag = { ...storeExpFallback, blockBookingWithoutDates: true };
    vi.spyOn(expService, 'getPublishedExperienceBySlug').mockReturnValue(liveExpWithoutFlag);
    vi.spyOn(providerStore, 'getExperienceBySlug').mockReturnValue(storeExpWithFlag);

    const testFixture2 = TestBed.createComponent(ExperiencePaymentComponent);
    const testComponent2 = testFixture2.componentInstance;
    expect(testComponent2.experience()?.blockBookingWithoutDates).toBe(true);
  });

  it('should group timed slots by day and show Section 1.5 horario subbox when selecting a timed day', () => {
    const timedExp = {
      id: 'exp-timed',
      slug: 'cabana-del-valle',
      title: 'Kayak Multi Horario',
      category: 'expediciones',
      priceArs: 25000,
      maxSpotsPerGroup: 10,
      dates: ['2099-05-10 09:00', '2099-05-10 16:00', '2099-05-11'],
      status: 'publicada',
    } as any;

    vi.spyOn(expService, 'getExperienceBySlug').mockReturnValue(timedExp);
    vi.spyOn(expService, 'getPublishedExperienceBySlug').mockReturnValue(timedExp);

    const testFixture = TestBed.createComponent(ExperiencePaymentComponent);
    const testComponent = testFixture.componentInstance;
    testComponent.authReady.set(true);
    testFixture.detectChanges();

    // 2 unique days (2099-05-10 and 2099-05-11), not 3 duplicated tiles
    expect(testComponent.visibleDayOptions().map((d) => d.datePart)).toEqual([
      '2099-05-10',
      '2099-05-11',
    ]);
    expect(testComponent.selectedDayTimedSlots().length).toBe(0);

    // Selecting the day with horarios auto-selects 09:00 and shows the 1.5 subbox
    testComponent.selectDay('2099-05-10');
    testFixture.detectChanges();
    expect(testComponent.form.controls.date.value).toBe('2099-05-10 09:00');
    expect(testComponent.selectedDayTimedSlots().map((s) => s.timePart)).toEqual([
      '09:00',
      '16:00',
    ]);
    const el = testFixture.nativeElement as HTMLElement;
    expect(el.querySelector('.pay-time-subbox')).toBeTruthy();
    expect(el.querySelector('.pay-substep-index')?.textContent?.trim()).toBe('1.5');

    // Switching horario inside 1.5 updates form.controls.date
    testComponent.selectDate('2099-05-10 16:00');
    testFixture.detectChanges();
    expect(testComponent.form.controls.date.value).toBe('2099-05-10 16:00');

    // Selecting a date without horarios hides the 1.5 subbox
    testComponent.selectDay('2099-05-11');
    testFixture.detectChanges();
    expect(testComponent.form.controls.date.value).toBe('2099-05-11');
    expect(el.querySelector('.pay-time-subbox')).toBeNull();
  });

  it('should pre-select date and horario when ?date= query param is present', () => {
    const route = TestBed.inject(ActivatedRoute) as any;
    route.snapshot.queryParamMap = { get: (k: string) => (k === 'date' ? '2099-05-10' : null) };
    route.queryParamMap = of({ get: (k: string) => (k === 'date' ? '2099-05-10' : null) });

    const timedExp = {
      id: 'exp-query-date',
      slug: 'cabana-del-valle',
      title: 'Kayak Query Date',
      category: 'expediciones',
      priceArs: 25000,
      maxSpotsPerGroup: 10,
      dates: ['2099-04-01', '2099-05-10 09:00', '2099-05-10 16:00'],
      status: 'publicada',
    } as any;

    vi.spyOn(expService, 'getExperienceBySlug').mockReturnValue(timedExp);
    vi.spyOn(expService, 'getPublishedExperienceBySlug').mockReturnValue(timedExp);

    const testFixture = TestBed.createComponent(ExperiencePaymentComponent);
    const testComponent = testFixture.componentInstance;
    testComponent.authReady.set(true);
    testFixture.detectChanges();

    expect(testComponent.form.controls.date.value).toBe('2099-05-10 09:00');
    expect(testComponent.selectedDayPart()).toBe('2099-05-10');
    expect(testComponent.visibleDayOptions().some((d) => d.datePart === '2099-05-10')).toBe(true);
    expect(testComponent.selectedDayTimedSlots().length).toBe(2);
  });

  it('should expose untimed departure alongside timed slots on a mixed day and allow returning to it', () => {
    const mixedExp = {
      id: 'exp-mixed-day',
      slug: 'cabana-del-valle',
      title: 'Travesía Mixta',
      category: 'expediciones',
      priceArs: 28000,
      maxSpotsPerGroup: 10,
      dates: ['2099-06-15', '2099-06-15 09:00', '2099-06-15 15:00'],
      status: 'publicada',
    } as any;

    vi.spyOn(expService, 'getExperienceBySlug').mockReturnValue(mixedExp);
    vi.spyOn(expService, 'getPublishedExperienceBySlug').mockReturnValue(mixedExp);

    const testFixture = TestBed.createComponent(ExperiencePaymentComponent);
    const testComponent = testFixture.componentInstance;
    testComponent.authReady.set(true);
    testFixture.detectChanges();

    testComponent.selectDay('2099-06-15');
    testFixture.detectChanges();
    expect(testComponent.selectedDayTimedSlots().map((s) => s.date)).toEqual([
      '2099-06-15',
      '2099-06-15 09:00',
      '2099-06-15 15:00',
    ]);
    const tileLabels = Array.from(
      (testFixture.nativeElement as HTMLElement).querySelectorAll('.pay-time-slot-hour'),
    ).map((el) => el.textContent?.trim());
    expect(tileLabels).toEqual(['Sin horario fijo', '09:00 hs', '15:00 hs']);

    testComponent.selectDate('2099-06-15 09:00');
    expect(testComponent.form.controls.date.value).toBe('2099-06-15 09:00');

    testComponent.selectDate('2099-06-15');
    expect(testComponent.form.controls.date.value).toBe('2099-06-15');
  });

  it('should blur sections 2 and 3 until section 1 is completed and unlock them upon selecting a date', () => {
    const fixedExp = {
      id: 'exp-blur-steps',
      slug: 'cabana-del-valle',
      title: 'Travesía Pasos',
      category: 'expediciones',
      priceArs: 28000,
      maxSpotsPerGroup: 10,
      dates: ['2099-06-15', '2099-06-16'],
      status: 'publicada',
    } as any;

    vi.spyOn(expService, 'getExperienceBySlug').mockReturnValue(fixedExp);
    vi.spyOn(expService, 'getPublishedExperienceBySlug').mockReturnValue(fixedExp);

    const testFixture = TestBed.createComponent(ExperiencePaymentComponent);
    const testComponent = testFixture.componentInstance;
    testComponent.authReady.set(true);
    testFixture.detectChanges();

    expect(testComponent.isStep1Complete()).toBe(false);
    expect(testComponent.isSteps2And3Locked()).toBe(true);
    const blurredBefore = (testFixture.nativeElement as HTMLElement).querySelectorAll(
      'section.pay-section-blurred',
    );
    expect(blurredBefore.length).toBe(2);

    testComponent.selectDay('2099-06-15');
    testFixture.detectChanges();

    expect(testComponent.isStep1Complete()).toBe(true);
    expect(testComponent.isSteps2And3Locked()).toBe(false);
    const blurredAfter = (testFixture.nativeElement as HTMLElement).querySelectorAll(
      'section.pay-section-blurred',
    );
    expect(blurredAfter.length).toBe(0);
  });

  it('should keep payment sections locked when the default lodging stay is unavailable, and unlock when available', () => {
    const store = TestBed.inject(ProviderStoreService);

    // Default stay is available -> sections 2 & 3 unlocked
    expect(component.isLodging()).toBe(true);
    expect(component.isStep1Complete()).toBe(true);
    expect(component.isSteps2And3Locked()).toBe(false);

    // Default stay night is unavailable without touching date inputs
    const todayCheckIn = component.checkInDate();
    vi.spyOn(store, 'isStayAvailable').mockReturnValue({
      available: false,
      unavailableNights: [todayCheckIn],
    });

    const closedFixture = TestBed.createComponent(ExperiencePaymentComponent);
    const closedComp = closedFixture.componentInstance;
    closedFixture.detectChanges();

    expect(closedComp.isLodging()).toBe(true);
    expect(closedComp.form.controls.date.hasError('unavailableNights')).toBe(false);
    expect(closedComp.isStep1Complete()).toBe(false);
    expect(closedComp.isSteps2And3Locked()).toBe(true);
  });

  it('should show transfer details loader while resolving provider accountHolder and then render the real holder name', async () => {
    const store = TestBed.inject(ProviderStoreService);
    const expWithCbu: Experience = {
      ...MOCK_LODGING_EXP,
      id: 'exp-hidro-loader',
      slug: 'cabana-del-valle',
      providerId: 'prov-hidro-remote',
      providerSlug: 'alquileres-kayak',
      providerName: 'Alquileres de Kayak e hidropedales',
      providerCbuAlias: '3840200500000056402423',
      providerCuitDni: '20-38628297-9',
      providerBankName: 'Uala Bank S.A.U',
    };

    vi.spyOn(expService, 'getExperienceBySlug').mockReturnValue(expWithCbu);
    vi.spyOn(expService, 'getPublishedExperienceBySlug').mockReturnValue(expWithCbu);
    vi.spyOn(expService, 'hasPrivilegedSession').mockReturnValue(true);

    let resolveProvider!: (p: any) => void;
    vi.spyOn(store, 'getPublicProvider').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveProvider = resolve;
        }),
    );

    const loaderFixture = TestBed.createComponent(ExperiencePaymentComponent);
    const loaderComp = loaderFixture.componentInstance;
    loaderComp.authReady.set(true);
    loaderComp.paymentMethod.set('transfer');
    loaderFixture.detectChanges();
    loaderFixture.detectChanges();

    expect(loaderComp.isLoadingTransferDetails()).toBe(true);
    expect(loaderFixture.nativeElement.querySelector('.pay-transfer-loading')).toBeTruthy();

    resolveProvider({
      id: 'prov-hidro-remote',
      email: 'patricio@club.com',
      name: 'Patricio Facundo Díaz Tillar',
      agency: 'Alquileres de Kayak e hidropedales',
      slug: 'alquileres-kayak',
      accountHolder: 'Patricio Facundo Díaz Tillar',
    });
    await new Promise((r) => setTimeout(r, 0));
    loaderFixture.detectChanges();

    expect(loaderComp.isLoadingTransferDetails()).toBe(false);
    expect(loaderFixture.nativeElement.querySelector('.pay-transfer-loading')).toBeNull();
    expect(loaderComp.transferDestination.accountHolder).toBe('Patricio Facundo Díaz Tillar');
  });

  it('should redirect /:slug/pago back to /:slug when the experience is past', () => {
    const router = TestBed.inject(Router);
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const pastExp: Experience = {
      ...MOCK_LODGING_EXP,
      id: 'exp-past-redirect',
      slug: 'cabana-del-valle',
      category: 'expediciones',
      displayLocation: 'pasadas',
      dates: ['2020-01-01'],
      datesOnRequest: false,
      blockBookingWithoutDates: true,
    };
    vi.spyOn(expService, 'getExperienceBySlug').mockReturnValue(pastExp);
    vi.spyOn(expService, 'getPublishedExperienceBySlug').mockReturnValue(pastExp);

    const pastFixture = TestBed.createComponent(ExperiencePaymentComponent);
    pastFixture.detectChanges();
    TestBed.flushEffects();

    expect(navigateSpy).toHaveBeenCalledWith(
      ['/experiencias', 'cabana-del-valle'],
      expect.objectContaining({ replaceUrl: true }),
    );
  });

  it('should preserve displayLocation=pasadas on checkout model, redirect, and block transfer and Mercado Pago even when future dates exist', async () => {
    const router = TestBed.inject(Router);
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const pastWithFutureDates: Experience = {
      ...MOCK_LODGING_EXP,
      id: 'exp-past-future-dates',
      slug: 'cabana-del-valle',
      category: 'expediciones',
      displayLocation: 'pasadas',
      dates: ['2099-08-15', '2099-08-22'],
      datesOnRequest: false,
      blockBookingWithoutDates: false,
    };
    vi.spyOn(expService, 'getExperienceBySlug').mockReturnValue(pastWithFutureDates);
    vi.spyOn(expService, 'getPublishedExperienceBySlug').mockReturnValue(pastWithFutureDates);
    const submitTransferSpy = vi.spyOn(TestBed.inject(ProviderStoreService), 'submitTransfer');

    const pastFixture = TestBed.createComponent(ExperiencePaymentComponent);
    const pastComp = pastFixture.componentInstance;
    pastFixture.detectChanges();
    TestBed.flushEffects();

    expect(pastComp.experience()?.displayLocation).toBe('pasadas');
    expect(pastComp.isBookingBlocked()).toBe(true);
    expect(navigateSpy).toHaveBeenCalledWith(
      ['/experiencias', 'cabana-del-valle'],
      expect.objectContaining({ replaceUrl: true }),
    );

    await pastComp.submit();
    expect(pastComp.submitError()).toContain('ya finalizó');
    expect(submitTransferSpy).not.toHaveBeenCalled();

    pastComp.submitError.set(null);
    await pastComp.submitMercadoPago();
    expect(pastComp.submitError()).toContain('ya finalizó');
  });

  it('should preserve Mercado Pago payment_id return verification and confirmation on a past experience without redirecting away, while still blocking new bookings', async () => {
    const router = TestBed.inject(Router);
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const pastExp: Experience = {
      ...MOCK_LODGING_EXP,
      id: 'exp-past-mp-return',
      slug: 'cabana-del-valle',
      category: 'expediciones',
      displayLocation: 'pasadas',
      dates: ['2020-01-01'],
      datesOnRequest: false,
      blockBookingWithoutDates: true,
    };
    vi.spyOn(expService, 'getExperienceBySlug').mockReturnValue(pastExp);
    vi.spyOn(expService, 'getPublishedExperienceBySlug').mockReturnValue(pastExp);

    const originalPath = window.location.pathname + window.location.search;
    window.history.replaceState(
      {},
      '',
      '/experiencias/cabana-del-valle/pago?payment_id=987654321&status=approved',
    );

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        verified: true,
        status: 'approved',
        amountArs: 35000,
        booking: {
          id: 'bk-mp-1',
          reference: 'MP-987654321',
          experience_id: 'exp-past-mp-return',
          experience_title: 'Cabaña del Valle',
          selected_date: '2020-01-01',
          participants: 1,
          full_name: 'Socio Verificado',
          email: 'socio@test.com',
          dni: '30111222',
          phone: '3834000000',
        },
      }),
    } as any);

    try {
      const mpFixture = TestBed.createComponent(ExperiencePaymentComponent);
      const mpComp = mpFixture.componentInstance;
      vi.spyOn((mpComp as any).newsletter, 'getAuthenticatedMember').mockResolvedValue(null);
      vi.spyOn((mpComp as any).store, 'getAuthToken').mockResolvedValue(null);
      vi.spyOn((mpComp as any).adminStore, 'loadClubProfile').mockResolvedValue(undefined);
      mpFixture.detectChanges();
      TestBed.flushEffects();

      // Must NOT redirect away before/during async MP verification
      expect(navigateSpy).not.toHaveBeenCalled();
      expect(window.location.search).toContain('payment_id=987654321');

      await (mpComp as any).initializeCheckout();
      mpFixture.detectChanges();
      TestBed.flushEffects();

      expect(navigateSpy).not.toHaveBeenCalled();
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/mercadopago',
        expect.objectContaining({ method: 'POST' }),
      );
      expect(mpComp.confirmation()?.mpPaymentId).toBe('987654321');
      expect(mpComp.isBookingBlocked()).toBe(true);

      await mpComp.submit();
      expect(mpComp.submitError()).toContain('ya finalizó');
    } finally {
      fetchSpy.mockRestore();
      window.history.replaceState({}, '', originalPath || '/');
    }
  });

  it('should disable Aplicar discount button until at least one non-space character is entered and cap input at 15 characters', () => {
    const discountSvc = TestBed.inject(DiscountService);
    discountSvc.hasLoadedDiscounts.set(true);
    discountSvc.loading.set(false);
    (discountSvc as any)._discounts.set([]);

    const discFixture = TestBed.createComponent(ExperiencePaymentComponent);
    const discComp = discFixture.componentInstance;
    discComp.authReady.set(true);
    discFixture.detectChanges();

    const inputEl = discFixture.nativeElement.querySelector('#pay-discount') as HTMLInputElement | null;
    const applyBtn = discFixture.nativeElement.querySelector('.pay-discount-apply') as HTMLButtonElement | null;

    expect(inputEl).toBeTruthy();
    expect(applyBtn).toBeTruthy();
    expect(inputEl?.getAttribute('maxlength')).toBe('15');
    expect(applyBtn?.disabled).toBe(true);

    // Whitespace-only keeps button disabled
    discComp.onDiscountInput('   ');
    discFixture.detectChanges();
    expect(applyBtn?.disabled).toBe(true);

    // Non-empty enables button and clamps to 15 chars
    discComp.onDiscountInput('CODIGODEDESCUENTOLARGO123');
    discFixture.detectChanges();
    expect(discComp.discountInput()).toBe('CODIGODEDESCUEN');
    expect(discComp.discountInput().length).toBe(15);
    expect(applyBtn?.disabled).toBe(false);
  });

  it('should preserve redemption of an existing active legacy coupon longer than 15 characters in checkout', async () => {
    const discountSvc = TestBed.inject(DiscountService);
    const legacyCode = 'VERANOCATAMARCA2026';
    discountSvc.hasLoadedDiscounts.set(true);
    discountSvc.loading.set(false);
    (discountSvc as any)._discounts.set([
      {
        id: 'disc-legacy-long',
        code: legacyCode,
        name: 'Verano Catamarca Legacy',
        discountType: 'percentage',
        discountValue: 10,
        scope: 'general',
        isAutomatic: false,
        minAmountArs: 0,
        active: true,
        usesCount: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ]);
    const validateSpy = vi.spyOn(discountSvc, 'validateDiscount').mockResolvedValue({
      valid: true,
      discountArs: 5000,
      discount: (discountSvc as any)._discounts()[0],
    });

    const discFixture = TestBed.createComponent(ExperiencePaymentComponent);
    const discComp = discFixture.componentInstance;
    discComp.authReady.set(true);
    discFixture.detectChanges();

    const inputEl = discFixture.nativeElement.querySelector('#pay-discount') as HTMLInputElement | null;
    expect(inputEl?.getAttribute('maxlength')).toBe(String(legacyCode.length));

    discComp.onDiscountInput(legacyCode);
    expect(discComp.discountInput()).toBe(legacyCode);

    await discComp.applyDiscount();
    expect(validateSpy).toHaveBeenCalledWith(
      legacyCode,
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
    );
    expect(discComp.appliedDiscount()?.code).toBe(legacyCode);
  });

  it('should not truncate a legacy coupon code in checkout while the discount cache is not yet loaded', async () => {
    const discountSvc = TestBed.inject(DiscountService);
    const legacyCode = 'VERANOCATAMARCA2026';
    discountSvc.hasLoadedDiscounts.set(false);
    discountSvc.loading.set(true);
    (discountSvc as any)._discounts.set([]);

    const validateSpy = vi.spyOn(discountSvc, 'validateDiscount').mockResolvedValue({
      valid: true,
      discountArs: 5000,
      discount: {
        id: 'disc-legacy-unloaded',
        code: legacyCode,
        name: 'Verano Catamarca Legacy',
        discountType: 'percentage',
        discountValue: 10,
        scope: 'general',
        isAutomatic: false,
        minAmountArs: 0,
        active: true,
        usesCount: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });

    const discFixture = TestBed.createComponent(ExperiencePaymentComponent);
    const discComp = discFixture.componentInstance;
    discComp.authReady.set(true);
    discFixture.detectChanges();

    const inputEl = discFixture.nativeElement.querySelector('#pay-discount') as HTMLInputElement | null;
    expect(discComp.effectiveDiscountCodeMaxLength()).toBeNull();
    expect(inputEl?.getAttribute('maxlength')).toBeNull();

    discComp.onDiscountInput(legacyCode);
    expect(discComp.discountInput()).toBe(legacyCode);

    await discComp.applyDiscount();
    expect(validateSpy).toHaveBeenCalledWith(
      legacyCode,
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
    );
    expect(discComp.appliedDiscount()?.code).toBe(legacyCode);
  });

  it('should sequentially pulse each available date for 1s and + Más fechas for 2s in a loop until a date is selected', () => {
    vi.useFakeTimers();
    try {
      const multiWeekExp: Experience = {
        ...MOCK_LODGING_EXP,
        id: 'exp-anim-dates',
        slug: 'cabana-del-valle',
        category: 'expediciones',
        dates: ['2099-07-01', '2099-07-03', '2099-07-15'],
      };
      vi.spyOn(expService, 'getExperienceBySlug').mockReturnValue(multiWeekExp);
      vi.spyOn(expService, 'getPublishedExperienceBySlug').mockReturnValue(multiWeekExp);

      const animFixture = TestBed.createComponent(ExperiencePaymentComponent);
      const animComp = animFixture.componentInstance;
      animComp.authReady.set(true);
      animFixture.detectChanges();
      TestBed.flushEffects();

      // Week 1 shows 2099-07-01, 2099-07-03, plus __load_more__ (because 2099-07-15 is in a later week)
      expect(animComp.pulsingDateKey()).toBe('2099-07-01');

      // After 1s -> advances to second date
      vi.advanceTimersByTime(1000);
      expect(animComp.pulsingDateKey()).toBe('2099-07-03');

      // After 1s -> advances to + Más fechas card
      vi.advanceTimersByTime(1000);
      expect(animComp.pulsingDateKey()).toBe('__load_more__');

      // After 1s on + Más fechas -> STILL pulsing (2s duration)
      vi.advanceTimersByTime(1000);
      expect(animComp.pulsingDateKey()).toBe('__load_more__');

      // After 2nd second on + Más fechas -> loops back to first date
      vi.advanceTimersByTime(1000);
      expect(animComp.pulsingDateKey()).toBe('2099-07-01');

      // Selecting a date immediately stops the attention animation
      animComp.selectDay('2099-07-01');
      animFixture.detectChanges();
      TestBed.flushEffects();
      expect(animComp.pulsingDateKey()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
