import { SimpleChange } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ExperienceFormComponent } from './experience-form.component';

describe('ExperienceFormComponent - isLodging & calculatedUsd reactivity', () => {
  let component: ExperienceFormComponent;
  let fixture: ComponentFixture<ExperienceFormComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ExperienceFormComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(ExperienceFormComponent);
    component = fixture.componentInstance;
    component.usdExchangeRate = 1300;
    fixture.detectChanges();
  });

  describe('isLodging signal derived from valueChanges', () => {
    it('should be false initially for expediciones', () => {
      expect(component.isLodging()).toBe(false);
    });

    it('should update to true when category control changes to hospedajes', () => {
      component.form.controls.category.setValue('hospedajes');
      expect(component.isLodging()).toBe(true);
    });

    it('should update to false when category control changes from hospedajes to expediciones', () => {
      component.form.controls.category.setValue('hospedajes');
      expect(component.isLodging()).toBe(true);

      component.form.controls.category.setValue('expediciones');
      expect(component.isLodging()).toBe(false);
    });

    it('should update template labels dynamically when category changes', () => {
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('Nivel de exigencia física / Dificultad *');
      expect(el.textContent).toContain('Duración estimada *');

      component.form.controls.category.setValue('hospedajes');
      fixture.detectChanges();

      expect(el.textContent).toContain('Tipo de Alojamiento / Accesibilidad *');
      expect(el.textContent).toContain('Estadía mínima sugerida *');
      expect(el.textContent).not.toContain('Nivel de exigencia física / Dificultad *');
    });
  });

  describe('calculatedUsd signal derived from valueChanges', () => {
    it('should calculate initial USD estimate based on default priceArs (65000 / 1300 = 50)', () => {
      expect(component.calculatedUsd()).toBe(50);
    });

    it('should update calculatedUsd when priceArs changes', () => {
      component.form.controls.priceArs.setValue(130000);
      expect(component.calculatedUsd()).toBe(100);

      component.form.controls.priceArs.setValue(260000);
      expect(component.calculatedUsd()).toBe(200);
    });

    it('should update template USD display dynamically when price changes', () => {
      component.form.controls.priceArs.setValue(130000);
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('~$100 USD');
    });

    it('should dynamically update calculatedUsd when admin exchange rate changes (e.g. 1000)', () => {
      component.usdExchangeRate = 1000;
      component.form.controls.priceArs.setValue(65000);
      fixture.detectChanges();

      expect(component.calculatedUsd()).toBe(65);
      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('~$65 USD');
    });

    it('should fall back to 1000 if rate is non-positive or non-finite', () => {
      component.usdExchangeRate = Infinity;
      expect(component.currentUsdRate()).toBe(1000);

      component.usdExchangeRate = 0;
      expect(component.currentUsdRate()).toBe(1000);

      component.usdExchangeRate = -500;
      expect(component.currentUsdRate()).toBe(1000);
    });
  });

  describe('album photos & cover count', () => {
    it('should include cover image in totalAlbumCount when cover is uploaded or set', () => {
      expect(component.totalAlbumCount()).toBe(0);

      component.coverImageUrl.set('https://example.com/cover.jpg');
      expect(component.totalAlbumCount()).toBe(1);

      component.albumPhotos.set([
        { id: '1', url: 'https://example.com/1.jpg', order: 1, isFeatured: true },
        { id: '2', url: 'https://example.com/2.jpg', order: 2, isFeatured: false },
      ]);
      expect(component.totalAlbumCount()).toBe(3);

      component.coverImageUrl.set('');
      expect(component.totalAlbumCount()).toBe(2);

      // When cover is already present in albumPhotos, it should not be counted twice
      component.coverImageUrl.set('https://example.com/cover.jpg');
      component.albumPhotos.set([
        { id: '1', url: 'https://example.com/cover.jpg', order: 1, isFeatured: false, isCover: true },
        { id: '2', url: 'https://example.com/2.jpg', order: 2, isFeatured: false },
      ]);
      expect(component.totalAlbumCount()).toBe(2);
    });

    it('should compute coverCount as 1 when coverImageUrl is set or an album photo has isCover, else 0', () => {
      expect(component.coverCount()).toBe(0);

      component.coverImageUrl.set('https://example.com/cover.jpg');
      expect(component.coverCount()).toBe(1);

      component.coverImageUrl.set('');
      expect(component.coverCount()).toBe(0);

      component.albumPhotos.set([
        { id: '1', url: 'https://example.com/cover.jpg', order: 1, isFeatured: false, isCover: true },
      ]);
      expect(component.coverCount()).toBe(1);
    });

    it('should render Portada, Destacadas, and Otras pills, and omit Total pill in the template', () => {
      component.coverImageUrl.set('https://example.com/cover.jpg');
      component.albumPhotos.set([
        { id: '1', url: 'https://example.com/1.jpg', order: 1, isFeatured: true },
        { id: '2', url: 'https://example.com/2.jpg', order: 2, isFeatured: true },
        { id: '3', url: 'https://example.com/3.jpg', order: 3, isFeatured: false },
      ]);
      fixture.detectChanges();

      const pills = Array.from(fixture.nativeElement.querySelectorAll('.album-counter-pill')) as HTMLElement[];
      const texts = pills.map((p) => p.textContent?.trim().replace(/\s+/g, ' '));

      expect(texts).toContain('Portada: 1 / 1');
      expect(texts).toContain('Destacadas: 2 / 2');
      expect(texts).toContain('Otras: 1 / 9');
      expect(texts.some((t) => t?.startsWith('Total:'))).toBe(false);
    });
  });

  describe('populateForm reactivity', () => {
    it('should update isLodging and calculatedUsd when populateForm is called', () => {
      component.populateForm({
        category: 'hospedajes',
        priceArs: 390000,
        title: 'Cabaña en la Quebrada',
      });

      expect(component.isLodging()).toBe(true);
      expect(component.calculatedUsd()).toBe(300);
    });
  });

  describe('duration options & normalization', () => {
    it('should include 15 a 30 minutos (Express), 30 minutos, 30 a 45 minutos, and 1 hora', () => {
      expect(component.durationOptions).toContain('15 a 30 minutos (Express)');
      expect(component.durationOptions).toContain('30 minutos');
      expect(component.durationOptions).toContain('30 a 45 minutos');
      expect(component.durationOptions).toContain('1 hora');
    });

    it('should include 1 a 2 horas and not 1 a 2 horas (Paseo express)', () => {
      expect(component.durationOptions).toContain('1 a 2 horas');
      expect(component.durationOptions).not.toContain('1 a 2 horas (Paseo express)');
    });

    it('should automatically normalize legacy "1 a 2 horas (Paseo express)" to "1 a 2 horas"', () => {
      component.populateForm({
        durationLabel: '1 a 2 horas (Paseo express)',
      });
      expect(component.form.controls.durationLabel.value).toBe('1 a 2 horas');
    });
  });

  describe('provider transfer dropdown and auto-population', () => {
    const mockProviders = [
      {
        id: 'prov-patricio',
        name: 'Patricio Diaz',
        agency: 'Catamarca Kayak',
        email: 'patricio@kayak.com',
        phone: '+54 9 383 4112233',
        cbuAlias: 'PATRICIO.KAYAK.MP',
        cuitDni: '20-33445566-7',
        bankName: 'Mercado Pago',
        mpConnected: true,
        mpCollectorId: 'MP-PATRICIO-COLLECTOR',
        mpNickname: 'Patricio MP',
      },
      {
        id: 'prov-juan',
        name: 'Juan Perez',
        agency: 'Trekking Puna',
        email: 'juan@puna.com',
        phone: '+54 9 383 4998877',
        cbuAlias: 'JUAN.TREKKING.BNA',
        cuitDni: '20-11223344-5',
        bankName: 'Banco Nación',
        mpConnected: false,
        mpCollectorId: '',
        mpNickname: '',
      },
    ] as any[];

    const mockClubProfile = {
      name: 'Club de Experiencias',
      phone: '+54 9 383 4000000',
      cbuAlias: 'CLUB.OFICIAL.BNA',
      cuitDni: '30-12345678-9',
      bankName: 'Banco Nación Oficial',
      email: 'admin@experiencias.club',
    };

    beforeEach(() => {
      fixture.componentRef.setInput('mode', 'admin');
      fixture.componentRef.setInput('registeredProviders', mockProviders);
      fixture.componentRef.setInput('clubProfile', mockClubProfile);
      fixture.detectChanges();
    });

    it('should render provider selector dropdown in admin mode', () => {
      const selectEl = fixture.nativeElement.querySelector('#providerSelector');
      expect(selectEl).toBeTruthy();
      expect(selectEl.textContent).toContain('Cuenta Oficial del Club de Experiencias');
      expect(selectEl.textContent).toContain('Catamarca Kayak');
      expect(selectEl.textContent).toContain('Trekking Puna');
      expect(selectEl.textContent).toContain('Prestador manual / Personalizado');
    });

    it('should auto-populate provider form fields when selecting a registered provider', () => {
      component.onSelectProvider('prov-patricio');
      fixture.detectChanges();

      expect(component.selectedProviderId()).toBe('prov-patricio');
      expect(component.isClubExperience).toBe(false);
      expect(component.form.controls.providerName.value).toBe('Catamarca Kayak');
      expect(component.form.controls.providerPhone.value).toBe('+54 9 383 4112233');
      expect(component.form.controls.providerCbuAlias.value).toBe('PATRICIO.KAYAK.MP');
      expect(component.form.controls.providerCuitDni.value).toBe('20-33445566-7');
      expect(component.form.controls.providerBankName.value).toBe('Mercado Pago');
    });

    it('should auto-populate club credentials when selecting the official club option', () => {
      component.onSelectProvider('club');
      fixture.detectChanges();

      expect(component.selectedProviderId()).toBe('club');
      expect(component.isClubExperience).toBe(true);
      expect(component.form.controls.providerName.value).toBe('Club de Experiencias');
      expect(component.form.controls.providerPhone.value).toBe('+54 9 383 4000000');
      expect(component.form.controls.providerCbuAlias.value).toBe('CLUB.OFICIAL.BNA');
      expect(component.form.controls.providerCuitDni.value).toBe('30-12345678-9');
      expect(component.form.controls.providerBankName.value).toBe('Banco Nación Oficial');
    });

    it('should auto-detect matching provider when populating form from an existing experience', () => {
      component.populateForm({
        title: 'Travesía Kayak',
        providerId: 'prov-patricio',
        providerName: 'Catamarca Kayak',
      });

      expect(component.selectedProviderId()).toBe('prov-patricio');
      expect(component.isClubExperience).toBe(false);
    });

    it('should auto-detect club when populating form from a club experience', () => {
      component.populateForm({
        title: 'Expedición Oficial',
        isClubExperience: true,
        providerName: 'Club de Experiencias',
      });

      expect(component.selectedProviderId()).toBe('club');
    });

    it('should lock provider fields when a registered provider or club is selected, and unlock when custom is selected', () => {
      component.onSelectProvider('prov-patricio');
      fixture.detectChanges();
      expect(component.isProviderFieldsLocked()).toBe(true);

      const nameInput = fixture.nativeElement.querySelector('#providerName');
      const phoneInput = fixture.nativeElement.querySelector('#providerPhone');
      const cbuInput = fixture.nativeElement.querySelector('#providerCbuAlias');
      const cuitInput = fixture.nativeElement.querySelector('#providerCuitDni');
      const bankInput = fixture.nativeElement.querySelector('#providerBankName');

      expect(nameInput.hasAttribute('readonly')).toBe(true);
      expect(phoneInput.hasAttribute('readonly')).toBe(true);
      expect(cbuInput.hasAttribute('readonly')).toBe(true);
      expect(cuitInput.hasAttribute('readonly')).toBe(true);
      expect(bankInput.hasAttribute('readonly')).toBe(true);

      component.onSelectProvider('custom');
      fixture.detectChanges();
      expect(component.isProviderFieldsLocked()).toBe(false);
      expect(nameInput.hasAttribute('readonly')).toBe(false);
      expect(phoneInput.hasAttribute('readonly')).toBe(false);
      expect(cbuInput.hasAttribute('readonly')).toBe(false);
      expect(cuitInput.hasAttribute('readonly')).toBe(false);
      expect(bankInput.hasAttribute('readonly')).toBe(false);
    });

    it('should not overwrite user-selected provider when registeredProviders changes', () => {
      component.onSelectProvider('prov-juan');
      expect(component.selectedProviderId()).toBe('prov-juan');

      const updatedProviders = [
        ...mockProviders,
        {
          id: 'prov-new',
          name: 'Nuevo Guia',
          agency: 'Nueva Agencia',
          email: 'nuevo@guia.com',
          phone: '+54 9 383 1234567',
        },
      ];

      fixture.componentRef.setInput('registeredProviders', updatedProviders);
      component.ngOnChanges({
        registeredProviders: new SimpleChange(mockProviders, updatedProviders, false),
      });

      expect(component.selectedProviderId()).toBe('prov-juan');
      expect(component.form.controls.providerName.value).toBe('Trekking Puna');
    });

    it('should preserve selected provider ID and corresponding filled fields when registeredProviders list updates', () => {
      component.onSelectProvider('prov-patricio');
      component.form.controls.providerPhone.setValue('+54 9 383 9998888');

      const updatedProviders = mockProviders.map((p) =>
        p.id === 'prov-patricio' ? { ...p, phone: '+54 9 383 0000000' } : p
      );

      fixture.componentRef.setInput('registeredProviders', updatedProviders);
      component.ngOnChanges({
        registeredProviders: new SimpleChange(mockProviders, updatedProviders, false),
      });

      expect(component.selectedProviderId()).toBe('prov-patricio');
      expect(component.form.controls.providerPhone.value).toBe('+54 9 383 9998888');
      expect(component.form.controls.providerName.value).toBe('Catamarca Kayak');
    });

    it('should sync provider from initialExperience on registeredProviders change when no provider was selected', () => {
      component.initialExperience = {
        title: 'Travesía Kayak',
        providerId: 'prov-patricio',
        providerName: 'Catamarca Kayak',
      } as any;
      component.selectedProviderId.set('custom');

      component.ngOnChanges({
        registeredProviders: new SimpleChange([], mockProviders, false),
      });

      expect(component.selectedProviderId()).toBe('prov-patricio');
      expect(component.form.controls.providerName.value).toBe('Catamarca Kayak');
    });

    it('should re-sync provider when initialExperience changes', () => {
      component.onSelectProvider('prov-patricio');
      expect(component.selectedProviderId()).toBe('prov-patricio');

      const newExp = {
        title: 'Expedición Puna',
        providerId: 'prov-juan',
        providerName: 'Trekking Puna',
        providerPhone: '+54 9 383 4998877',
      } as any;
      component.initialExperience = newExp;

      component.ngOnChanges({
        initialExperience: new SimpleChange(null, newExp, false),
      });

      expect(component.selectedProviderId()).toBe('prov-juan');
      expect(component.form.controls.providerName.value).toBe('Trekking Puna');
    });

    it('should search all registeredProviders for exact provider ID match first before falling back to name/email/slug', () => {
      const providers = [
        {
          id: 'prov-imposter',
          name: 'Impostor',
          agency: 'Catamarca Kayak',
          email: 'imposter@kayak.com',
        },
        {
          id: 'prov-real',
          name: 'Real Guide',
          agency: 'Otra Agencia',
          email: 'real@guia.com',
        },
      ] as any[];

      fixture.componentRef.setInput('registeredProviders', providers);

      component.populateForm({
        title: 'Travesía Especial en Kayak',
        description: 'Una bajada increíble por los ríos y diques de Catamarca para disfrutar en familia',
        durationLabel: '2 horas',
        meetingPoint: 'Dique El Jumeal',
        providerId: 'prov-real',
        providerName: 'Catamarca Kayak',
      });

      expect(component.selectedProviderId()).toBe('prov-real');

      let emittedPayload: any = null;
      component.saveExperience.subscribe((event) => {
        emittedPayload = event.payload;
      });

      component.onSubmit();
      expect(emittedPayload).toBeTruthy();
      expect(emittedPayload.providerId).toBe('prov-real');
      expect(emittedPayload.providerEmail).toBe('real@guia.com');
    });

    it('should match provider B when providers share an agency and the experience has provider B ID', () => {
      const providersWithSharedAgency = [
        {
          id: 'prov-a',
          name: 'Guía Uno',
          agency: 'Catamarca Kayak Expediciones',
          email: 'guia1@kayak.com',
        },
        {
          id: 'prov-b',
          name: 'Guía Dos',
          agency: 'Catamarca Kayak Expediciones',
          email: 'guia2@kayak.com',
        },
      ] as any[];

      fixture.componentRef.setInput('registeredProviders', providersWithSharedAgency);

      component.populateForm({
        title: 'Travesía Dique El Jumeal',
        description: 'Recorrido en kayak por el dique con guías experimentados y equipo completo',
        durationLabel: '2 horas',
        meetingPoint: 'Dique El Jumeal',
        providerId: 'prov-b',
        providerName: 'Catamarca Kayak Expediciones',
      });

      expect(component.selectedProviderId()).toBe('prov-b');

      let emittedPayload: any = null;
      component.saveExperience.subscribe((event) => {
        emittedPayload = event.payload;
      });

      component.onSubmit();
      expect(emittedPayload).toBeTruthy();
      expect(emittedPayload.providerId).toBe('prov-b');
      expect(emittedPayload.providerEmail).toBe('guia2@kayak.com');
    });

    it('should keep Mercado Pago panel in sync with current form provider selection and emit providerChange', () => {
      let emittedChange: any = null;
      component.providerChange.subscribe((change) => {
        emittedChange = change;
      });

      // 1. Select prov-patricio (which has mpConnected: true)
      component.onSelectProvider('prov-patricio');
      fixture.detectChanges();

      expect(emittedChange).toEqual({
        providerId: 'prov-patricio',
        isClub: false,
        mpInfo: {
          connected: true,
          collectorId: 'MP-PATRICIO-COLLECTOR',
          nickname: 'Patricio MP',
        },
      });
      expect(component.activeMpInfo().connected).toBe(true);
      expect(component.activeMpInfo().collectorId).toBe('MP-PATRICIO-COLLECTOR');

      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('Cuenta Vinculada');
      expect(el.textContent).toContain('MP-PATRICIO-COLLECTOR');
      expect(el.textContent).toContain('Patricio MP');

      // 2. Switch to prov-juan (which has mpConnected: false)
      component.onSelectProvider('prov-juan');
      fixture.detectChanges();

      expect(emittedChange.providerId).toBe('prov-juan');
      expect(emittedChange.mpInfo.connected).toBe(false);
      expect(component.activeMpInfo().connected).toBe(false);
      expect(el.textContent).toContain('No Vinculada');
      expect(el.textContent).toContain('No asignado');

      // 3. Select club
      component.onSelectProvider('club');
      fixture.detectChanges();

      expect(emittedChange.providerId).toBe('club');
      expect(emittedChange.isClub).toBe(true);
      expect(component.activeMpInfo().connected).toBe(true);
      expect(component.activeMpInfo().collectorId).toBe('CLUB_MP_OFICIAL');
      expect(el.textContent).toContain('Acreditación instantánea a la cuenta oficial del Club');
    });

    it('should search all registeredProviders for exact provider ID match first before falling back to name/email/slug', () => {
      const providers = [
        {
          id: 'prov-imposter',
          name: 'Impostor',
          agency: 'Catamarca Kayak',
          email: 'imposter@kayak.com',
        },
        {
          id: 'prov-real',
          name: 'Real Guide',
          agency: 'Otra Agencia',
          email: 'real@guia.com',
        },
      ] as any[];

      fixture.componentRef.setInput('registeredProviders', providers);

      component.populateForm({
        title: 'Travesía Especial en Kayak',
        description: 'Una bajada increíble por los ríos y diques de Catamarca para disfrutar en familia',
        durationLabel: '2 horas',
        meetingPoint: 'Dique El Jumeal',
        providerId: 'prov-real',
        providerName: 'Catamarca Kayak',
      });

      expect(component.selectedProviderId()).toBe('prov-real');

      let emittedPayload: any = null;
      component.saveExperience.subscribe((event) => {
        emittedPayload = event.payload;
      });

      component.onSubmit();
      expect(emittedPayload).toBeTruthy();
      expect(emittedPayload.providerId).toBe('prov-real');
      expect(emittedPayload.providerEmail).toBe('real@guia.com');
    });

    it('should keep Mercado Pago panel in sync with current form provider selection and emit providerChange', () => {
      let emittedChange: any = null;
      component.providerChange.subscribe((change) => {
        emittedChange = change;
      });

      // 1. Select prov-patricio (which has mpConnected: true)
      component.onSelectProvider('prov-patricio');
      fixture.detectChanges();

      expect(emittedChange).toEqual({
        providerId: 'prov-patricio',
        isClub: false,
        mpInfo: {
          connected: true,
          collectorId: 'MP-PATRICIO-COLLECTOR',
          nickname: 'Patricio MP',
        },
      });
      expect(component.activeMpInfo().connected).toBe(true);
      expect(component.activeMpInfo().collectorId).toBe('MP-PATRICIO-COLLECTOR');

      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('Cuenta Vinculada');
      expect(el.textContent).toContain('MP-PATRICIO-COLLECTOR');
      expect(el.textContent).toContain('Patricio MP');

      // 2. Switch to prov-juan (which has mpConnected: false)
      component.onSelectProvider('prov-juan');
      fixture.detectChanges();

      expect(emittedChange.providerId).toBe('prov-juan');
      expect(emittedChange.mpInfo.connected).toBe(false);
      expect(component.activeMpInfo().connected).toBe(false);
      expect(el.textContent).toContain('No Vinculada');
      expect(el.textContent).toContain('No asignado');

      // 3. Select club
      component.onSelectProvider('club');
      fixture.detectChanges();

      expect(emittedChange.providerId).toBe('club');
      expect(emittedChange.isClub).toBe(true);
      expect(component.activeMpInfo().connected).toBe(true);
      expect(component.activeMpInfo().collectorId).toBe('CLUB_MP_OFICIAL');
      expect(el.textContent).toContain('Acreditación instantánea a la cuenta oficial del Club');
    });
  });

  describe('Recurring dates generator', () => {
    it('should toggle recurring generator open and closed', () => {
      expect(component.showRecurringGenerator()).toBe(false);
      component.toggleRecurringGenerator();
      expect(component.showRecurringGenerator()).toBe(true);
      component.toggleRecurringGenerator();
      expect(component.showRecurringGenerator()).toBe(false);
    });

    it('should select presets correctly', () => {
      component.selectDayPreset('weekend');
      expect(component.recurringSelectedDays()).toEqual([6, 0]);

      component.selectDayPreset('fri-sun');
      expect(component.recurringSelectedDays()).toEqual([5, 6, 0]);

      component.selectDayPreset('weekdays');
      expect(component.recurringSelectedDays()).toEqual([1, 2, 3, 4, 5]);

      component.selectDayPreset('all');
      expect(component.recurringSelectedDays()).toEqual([1, 2, 3, 4, 5, 6, 0]);
    });

    it('should toggle individual day selections', () => {
      component.recurringSelectedDays.set([6, 0]);
      component.toggleDay(5); // add Friday
      expect(component.recurringSelectedDays()).toContain(5);

      component.toggleDay(6); // remove Saturday
      expect(component.recurringSelectedDays()).not.toContain(6);
    });

    it('should compute matching preview dates within date range', () => {
      component.recurringStartDate.set('2026-12-01'); // Tuesday
      component.recurringEndDate.set('2026-12-14'); // Monday (2 weeks)
      component.selectDayPreset('weekend'); // Saturdays (6) and Sundays (0)

      const generated = component.previewGeneratedDates();
      // Saturdays: 2026-12-05, 2026-12-12
      // Sundays: 2026-12-06, 2026-12-13
      expect(generated).toEqual(['2026-12-05', '2026-12-06', '2026-12-12', '2026-12-13']);
    });

    it('should merge generated dates into dates signal without duplicates', () => {
      component.dates.set(['2026-12-05', '2026-12-25']);
      component.recurringStartDate.set('2026-12-01');
      component.recurringEndDate.set('2026-12-07');
      component.selectDayPreset('weekend'); // 2026-12-05, 2026-12-06

      component.applyRecurringDates();

      expect(component.dates()).toEqual(['2026-12-05', '2026-12-06', '2026-12-25']);
      expect(component.showRecurringGenerator()).toBe(false);
    });

    it('should clear all dates when clearAllDates is confirmed', () => {
      vi.spyOn(window, 'confirm').mockReturnValue(true);
      component.dates.set(['2026-12-01', '2026-12-02']);
      component.clearAllDates();
      expect(component.dates()).toEqual([]);
    });

    it('should filter past dates on populateForm and clearPastDates', () => {
      component.populateForm({
        id: 'exp-past',
        title: 'Test Exp',
        priceArs: 10000,
        dates: ['2020-01-01', '2020-01-02', '2099-12-31'],
        pricingPacks: [
          {
            id: 'pack-1',
            label: '2x1',
            seats: 2,
            totalPriceArs: 15000,
            validWeekdays: [],
            validDates: ['2020-01-01', '2099-12-31'],
            active: true,
          },
        ],
      } as any);

      expect(component.dates()).toEqual(['2099-12-31']);
      expect(component.pricingPacks()[0].validDates).toEqual(['2099-12-31']);

      component.dates.set(['2020-05-10', '2099-12-31']);
      expect(component.hasPastDates()).toBe(true);
      expect(component.pastDatesCount()).toBe(1);

      component.clearPastDates();
      expect(component.dates()).toEqual(['2099-12-31']);
      expect(component.hasPastDates()).toBe(false);
    });

    it('should preserve date restriction when all dates are in the past and pack has no weekdays', () => {
      component.populateForm({
        id: 'exp-past-dates-only',
        title: 'Exp Con Fechas Pasadas Exclusivas',
        priceArs: 10000,
        dates: ['2020-01-01', '2020-01-02'],
        pricingPacks: [
          {
            id: 'pack-past-only',
            label: 'Pack Pasado',
            seats: 2,
            totalPriceArs: 15000,
            validWeekdays: [],
            validDates: ['2020-01-01'],
            active: true,
          },
          {
            id: 'pack-weekday',
            label: 'Pack Dias Habiles',
            seats: 3,
            totalPriceArs: 20000,
            validWeekdays: [1, 2, 3],
            validDates: ['2020-01-01'],
            active: true,
          },
        ],
      } as any);

      // Pack with only past dates and no weekdays preserves validDates so it does not become unrestricted for all departures
      expect(component.pricingPacks()[0].validDates).toEqual(['2020-01-01']);
      // Weekday-restricted pack retains validWeekdays and clears expired dates
      expect(component.pricingPacks()[1].validDates).toEqual([]);
      expect(component.pricingPacks()[1].validWeekdays).toEqual([1, 2, 3]);

      // Verify clearPastDates also preserves expired date restriction for dates-only pack
      component.pricingPacks.set([
        {
          id: 'pack-past-only-2',
          label: 'Pack Pasado 2',
          seats: 2,
          totalPriceArs: 15000,
          validWeekdays: [],
          validDates: ['2020-01-01'],
        },
      ]);
      component.dates.set(['2020-01-01']);
      component.clearPastDates();
      expect(component.pricingPacks()[0].validDates).toEqual(['2020-01-01']);
    });

    it('should reject adding a past date in addDate', () => {
      component.newDate.set('2020-01-01');
      component.addDate();
      expect(component.datesError()).toBe('No podés agregar una fecha anterior a hoy.');
      expect(component.dates()).not.toContain('2020-01-01');
    });

    it('should display all scheduled dates immediately without weekly pagination in the editor', () => {
      component.dates.set(['2026-01-01', '2028-06-01']);
      expect(component.visibleDates()).toEqual(['2026-01-01', '2028-06-01']);
      expect(component.groupedVisibleDates().map((d) => d.datePart)).toEqual([
        '2026-01-01',
        '2028-06-01',
      ]);
      expect(component.hasMoreFormDates()).toBe(false);
    });

    it('should add multiple time slots to the same date via pendingTimes and newTime', () => {
      component.dates.set([]);
      component.addPendingTime('09:00');
      component.addPendingTime('16:30');
      component.newDate.set('2099-12-20');
      component.addDate();

      expect(component.dates()).toEqual(['2099-12-20 09:00', '2099-12-20 16:30']);
      expect(component.datesError()).toBeNull();

      // Adding another distinct time to the same date works without duplicate error
      component.clearPendingTimes();
      component.newDate.set('2099-12-20');
      component.newTime.set('19:00');
      component.addDate();

      expect(component.dates()).toEqual([
        '2099-12-20 09:00',
        '2099-12-20 16:30',
        '2099-12-20 19:00',
      ]);
    });

    it('should generate recurring date-time combinations when recurringTimes are configured', () => {
      component.recurringStartDate.set('2099-12-05'); // Sábado
      component.recurringEndDate.set('2099-12-06'); // Domingo
      component.recurringSelectedDays.set([6, 0]);
      component.recurringTimes.set(['09:00', '15:00']);

      expect(component.previewGeneratedDates()).toEqual([
        '2099-12-05 09:00',
        '2099-12-05 15:00',
        '2099-12-06 09:00',
        '2099-12-06 15:00',
      ]);
    });

    it('should preserve future date-time slots and filter past ones in populateForm', () => {
      component.populateForm({
        id: 'exp-times',
        title: 'Kayak Multi Turno',
        dates: ['2020-01-01 09:00', '2099-12-20 09:00', '2099-12-20 16:00'],
      });

      expect(component.dates()).toEqual(['2099-12-20 09:00', '2099-12-20 16:00']);
    });

    it('should group visible dates by day, add inline horarios replacing bare days, and apply pending times to all dates', () => {
      component.dates.set(['2099-12-20', '2099-12-21']);
      expect(component.groupedVisibleDates().length).toBe(2);

      // Adding a time inline to a bare day replaces the untimed entry cleanly
      component.addTimeToDay('2099-12-20', '10:00');
      expect(component.dates()).toEqual(['2099-12-20 10:00', '2099-12-21']);

      // Applying pending times to all scheduled days adds them across every unique day
      component.pendingTimes.set(['16:00']);
      component.applyPendingTimesToAllDates();
      expect(component.dates()).toEqual([
        '2099-12-20 10:00',
        '2099-12-20 16:00',
        '2099-12-21 16:00',
      ]);

      // Removing a whole day removes all its time slots
      component.removeDay('2099-12-20');
      expect(component.dates()).toEqual(['2099-12-21 16:00']);
    });
  });

  describe('Portal adaptation & consistency', () => {
    it('should adapt adminSaveButtonLabel according to form status and create mode', () => {
      component.mode = 'admin';
      component.isCreateMode = true;
      component.form.controls.status.setValue('publicada');
      expect(component.adminSaveButtonLabel()).toBe('Publicar Experiencia en la Web');

      component.form.controls.status.setValue('borrador');
      expect(component.adminSaveButtonLabel()).toBe('Guardar como Borrador');

      component.form.controls.status.setValue('oculta');
      expect(component.adminSaveButtonLabel()).toBe('Guardar como Oculta / Pausada');

      component.isCreateMode = false;
      component.form.controls.status.setValue('publicada');
      expect(component.adminSaveButtonLabel()).toBe('Guardar y Publicar en la Web');

      component.form.controls.status.setValue('oculta');
      expect(component.adminSaveButtonLabel()).toBe('Guardar Cambios (Pausada)');
    });

    it('should compute providerProfileLink', () => {
      expect(component.providerProfileLink()).toBeDefined();
      expect(typeof component.providerProfileLink()).toBe('string');
    });

    it('should display section 1 legend adapted to portal mode', () => {
      component.mode = 'provider';
      fixture.detectChanges();
      let el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('1. Información General');
      expect(el.textContent).not.toContain('1. Información General & Ruta Web');

      component.mode = 'admin';
      fixture.detectChanges();
      el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('1. Información General & Ruta Web');
    });

    it('should toggle and populate blockBookingWithoutDates correctly', () => {
      component.populateForm({
        ...component.initialExperience,
        blockBookingWithoutDates: true,
      } as any);
      expect(component.blockBookingWithoutDates()).toBe(true);
      expect(component.datesOnRequest()).toBe(false);

      component.toggleBlockBookingWithoutDates(false);
      expect(component.blockBookingWithoutDates()).toBe(false);
      expect(component.datesOnRequest()).toBe(true);

      component.toggleBlockBookingWithoutDates(true);
      expect(component.blockBookingWithoutDates()).toBe(true);
      expect(component.datesOnRequest()).toBe(false);
    });

    it('should restore datesOnRequest and blockBookingWithoutDates independently from stored values', () => {
      component.populateForm({
        datesOnRequest: true,
        blockBookingWithoutDates: true,
      } as any);
      expect(component.datesOnRequest()).toBe(true);
      expect(component.blockBookingWithoutDates()).toBe(true);

      component.populateForm({
        datesOnRequest: false,
        blockBookingWithoutDates: false,
      } as any);
      expect(component.datesOnRequest()).toBe(false);
      expect(component.blockBookingWithoutDates()).toBe(false);
    });

    it('should initialize datesOnRequest as true and blockBookingWithoutDates as false by default and after resetForm', () => {
      expect(component.datesOnRequest()).toBe(true);
      expect(component.blockBookingWithoutDates()).toBe(false);

      component.toggleBlockBookingWithoutDates(true);
      expect(component.datesOnRequest()).toBe(false);
      expect(component.blockBookingWithoutDates()).toBe(true);

      component.dateTimeScheduler?.newDate.set('2099-12-20');
      component.dateTimeScheduler?.pendingTimes.set(['09:00']);
      component.dateTimeScheduler?.internalError.set('Error temporal');

      component.resetForm();
      expect(component.datesOnRequest()).toBe(true);
      expect(component.blockBookingWithoutDates()).toBe(false);
      expect(component.dateTimeScheduler?.newDate()).toBe('');
      expect(component.dateTimeScheduler?.pendingTimes()).toEqual([]);
      expect(component.dateTimeScheduler?.internalError()).toBeNull();
    });

    it('should not render a separate tagline input and should submit description without tagline', () => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('#tagline')).toBeNull();
      expect(fixture.nativeElement.querySelector('#description')).toBeTruthy();

      component.form.patchValue({
        title: 'Caminata al Perilago El Jumeal',
        category: 'expediciones',
        region: component.regions[0],
        description:
          'Una caminata de dificultad baja por el perilago del Dique El Jumeal con guía habilitado. Incluye bastones, refrigerio regional y parada fotográfica en miradores panorámicos durante toda la tarde.',
        difficulty: 'Baja',
        durationLabel: '3 horas',
        meetingPoint: 'Dique El Jumeal',
        priceArs: 25000,
        capacityPerDate: 10,
      });

      let emittedPayload: any = null;
      component.saveExperience.subscribe((e) => {
        emittedPayload = e.payload;
      });

      component.onSubmit();

      expect(emittedPayload).toBeTruthy();
      expect(emittedPayload.description).toBe(
        'Una caminata de dificultad baja por el perilago del Dique El Jumeal con guía habilitado. Incluye bastones, refrigerio regional y parada fotográfica en miradores panorámicos durante toda la tarde.',
      );
      expect('tagline' in emittedPayload).toBe(false);
    });

    it('should hide slug input when provider is creating, and show editable slug with 7-day warning or readonly cooldown when editing', () => {
      // 1. Provider create mode -> no slug field
      fixture.componentRef.setInput('mode', 'provider');
      fixture.componentRef.setInput('isCreateMode', true);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('#slug')).toBeNull();

      // 2. Provider edit mode without recent change -> editable slug + 7-day warning
      fixture.componentRef.setInput('isCreateMode', false);
      component.populateForm({
        title: 'Caminata a la Cruz',
        slug: 'caminata-a-la-cruz-abc123',
        description: 'Caminata guiada de dificultad baja por el perilago del Dique El Jumeal.',
      });
      fixture.detectChanges();

      const slugInput = fixture.nativeElement.querySelector('#slug') as HTMLInputElement | null;
      expect(slugInput).toBeTruthy();
      expect(slugInput?.disabled).toBe(false);
      expect(fixture.nativeElement.textContent).toContain('una sola vez cada 7 días');

      // 3. Provider edit mode within 7-day cooldown -> disabled slug + last updated and next available dates
      const twoDaysAgoDate = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
      const nextAllowedDate = new Date(twoDaysAgoDate.getTime() + 7 * 24 * 60 * 60 * 1000);
      const formatDate = (d: Date) =>
        `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;

      component.populateForm({
        title: 'Caminata a la Cruz',
        slug: 'caminata-la-cruz',
        slugChangedAt: twoDaysAgoDate.toISOString(),
        description: 'Caminata guiada de dificultad baja por el perilago del Dique El Jumeal.',
      });
      fixture.detectChanges();

      const lockedSlugInput = fixture.nativeElement.querySelector('#slug') as HTMLInputElement | null;
      expect(lockedSlugInput?.disabled).toBe(true);
      expect(component.form.controls.slug.disabled).toBe(true);
      expect(fixture.nativeElement.textContent).toContain(
        `Última actualización: ${formatDate(twoDaysAgoDate)}`,
      );
      expect(fixture.nativeElement.textContent).toContain(
        `Podrás volver a actualizarlo a partir del ${formatDate(nextAllowedDate)}`,
      );
    });

    it('should automatically re-enable the slug control once the 7-day cooldown expires and clean up the timer on destroy', () => {
      vi.useFakeTimers();
      try {
        const now = new Date('2026-12-09T12:00:00.000Z');
        vi.setSystemTime(now);

        fixture.componentRef.setInput('mode', 'provider');
        fixture.componentRef.setInput('isCreateMode', false);
        fixture.detectChanges();

        // Cooldown expires in 5 seconds
        const almostSevenDaysAgo = new Date(
          now.getTime() - (7 * 24 * 60 * 60 * 1000 - 5000),
        );
        component.populateForm({
          title: 'Caminata a la Cruz',
          slug: 'caminata-la-cruz',
          slugChangedAt: almostSevenDaysAgo.toISOString(),
          description: 'Caminata guiada de dificultad baja por el perilago del Dique El Jumeal.',
        });
        fixture.detectChanges();

        expect(component.isProviderSlugLocked).toBe(true);
        expect(component.form.controls.slug.disabled).toBe(true);

        // Before deadline: still disabled
        vi.advanceTimersByTime(4000);
        expect(component.isProviderSlugLocked).toBe(true);
        expect(component.form.controls.slug.disabled).toBe(true);

        // After deadline: automatically enabled
        vi.advanceTimersByTime(1100);
        fixture.detectChanges();
        expect(component.isProviderSlugLocked).toBe(false);
        expect(component.form.controls.slug.disabled).toBe(false);

        // Re-lock and verify destroy cleans up pending timer
        const futureCooldownStart = new Date(Date.now() - (7 * 24 * 60 * 60 * 1000 - 5000));
        component.populateForm({
          title: 'Caminata a la Cruz',
          slug: 'caminata-la-cruz',
          slugChangedAt: futureCooldownStart.toISOString(),
          description: 'Caminata guiada de dificultad baja por el perilago del Dique El Jumeal.',
        });
        expect(component.form.controls.slug.disabled).toBe(true);

        const clearSpy = vi.spyOn(globalThis, 'clearTimeout');
        fixture.destroy();
        expect(clearSpy).toHaveBeenCalled();
        clearSpy.mockRestore();
      } finally {
        vi.useRealTimers();
      }
    });
  });
});

