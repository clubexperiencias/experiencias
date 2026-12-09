import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AdminExperiencesComponent } from './admin-experiences.component';
import { AdminStoreService } from '../../../core/services/admin-store.service';
import { Experience } from '../../../core/models/experience.model';
import { ProviderUser } from '../../../core/models/bank-transfer.model';
import { signal } from '@angular/core';

describe('AdminExperiencesComponent - Mercado Pago Precedence', () => {
  let component: AdminExperiencesComponent;
  let fixture: ComponentFixture<AdminExperiencesComponent>;
  let mockAdminStore: {
    providerStore: {
      providers: ReturnType<typeof signal<ProviderUser[]>>;
      experienceRequests: ReturnType<typeof signal<any[]>>;
      loadProposalsFromSupabase: () => Promise<void>;
      experiences?: ReturnType<typeof signal<any[]>>;
      reloadFromStorage?: () => void;
    };
    clubProfile: ReturnType<typeof signal<any>>;
    allRegisteredProviders?: ReturnType<typeof signal<ProviderUser[]>>;
    loadAllApplications?: () => Promise<void>;
    experiences: ReturnType<typeof signal<Experience[]>>;
    members: ReturnType<typeof signal<any[]>>;
    loadAllMembers: () => Promise<void>;
    approveExperienceRequest?: (id: string, publicUrl?: string, dates?: string[]) => Promise<boolean>;
    rejectExperienceRequest?: (id: string) => Promise<boolean>;
    usdExchangeRate?: ReturnType<typeof signal<number>>;
  };

  const sampleConnectedProvider: ProviderUser = {
    id: 'prov-1-uuid',
    name: 'Patricio Diaz',
    email: 'patricio@kayak.com',
    slug: 'patricio-catamarca',
    mpConnected: true,
    mpCollectorId: '123456789',
    mpNickname: 'PATRICIO_MP',
  } as ProviderUser;

  const sampleDisconnectedProvider: ProviderUser = {
    id: 'prov-2-uuid',
    name: 'Juan Perez',
    email: 'juan@trekking.com',
    slug: 'juan-trekking',
    mpConnected: false,
    mpCollectorId: '',
    mpNickname: '',
  } as ProviderUser;

  beforeEach(async () => {
    mockAdminStore = {
      providerStore: {
        providers: signal<ProviderUser[]>([sampleConnectedProvider, sampleDisconnectedProvider]),
        experienceRequests: signal<any[]>([]),
        loadProposalsFromSupabase: () => Promise.resolve(),
        experiences: signal<any[]>([]),
        reloadFromStorage: () => {},
      },
      clubProfile: signal({
        name: 'Club de Experiencias',
        phone: '123',
        cbuAlias: 'club.cbu',
        cuitDni: '30-12345678-9',
        bankName: 'Banco Nacion',
      }),
      allRegisteredProviders: signal<ProviderUser[]>([sampleConnectedProvider, sampleDisconnectedProvider]),
      loadAllApplications: () => Promise.resolve(),
      experiences: signal<Experience[]>([]),
      members: signal<any[]>([]),
      loadAllMembers: () => Promise.resolve(),
      usdExchangeRate: signal(1200),
      approveExperienceRequest: () => Promise.resolve(true),
      rejectExperienceRequest: () => Promise.resolve(true),
    };

    await TestBed.configureTestingModule({
      imports: [AdminExperiencesComponent],
      providers: [
        provideRouter([{ path: '**', component: AdminExperiencesComponent }]),
        { provide: AdminStoreService, useValue: mockAdminStore },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AdminExperiencesComponent);
    component = fixture.componentInstance;
    (component as any).experienceService.remoteLoadPromise = Promise.resolve(true);
  });

  describe('getExpMpConnected', () => {
    it('should return true for club experiences by default', () => {
      const clubExp: Partial<Experience> = {
        id: 'club-exp-1',
        slug: 'kayak-club',
        isClubExperience: true,
      };
      expect(component.getExpMpConnected(clubExp as Experience)).toBe(true);
    });

    it('should return false for club experiences if mpConnected is explicitly false', () => {
      const clubExp: Partial<Experience> = {
        id: 'club-exp-1',
        slug: 'kayak-club',
        isClubExperience: true,
        mpConnected: false,
      };
      expect(component.getExpMpConnected(clubExp as Experience)).toBe(false);
    });

    it('should return true when provider is connected and experience does not disable it', () => {
      const exp: Partial<Experience> = {
        id: 'exp-1',
        slug: 'kayak-salida',
        providerId: 'prov-1-uuid',
      };
      expect(component.getExpMpConnected(exp as Experience)).toBe(true);
    });

    it('should return false when provider is disconnected, even if exp.mpConnected is true (server gate alignment)', () => {
      const exp: Partial<Experience> = {
        id: 'exp-2',
        slug: 'trekking-salida',
        providerId: 'prov-2-uuid',
        mpConnected: true,
      };
      // Provider is NOT connected, so server and checkout cannot accept MP
      expect(component.getExpMpConnected(exp as Experience)).toBe(false);
    });

    it('should return false when provider is connected but experience explicitly disables it', () => {
      const exp: Partial<Experience> = {
        id: 'exp-3',
        slug: 'kayak-privada',
        providerId: 'prov-1-uuid',
        mpConnected: false,
      };
      expect(component.getExpMpConnected(exp as Experience)).toBe(false);
    });

    it('should resolve provider by slug and return provider connection state', () => {
      const exp: Partial<Experience> = {
        id: 'exp-4',
        slug: 'kayak-salida-slug',
        providerSlug: 'patricio-catamarca',
      };
      expect(component.getExpMpConnected(exp as Experience)).toBe(true);
    });

    it('should fallback to exp.mpConnected if provider cannot be resolved', () => {
      const exp: Partial<Experience> = {
        id: 'exp-5',
        slug: 'external-salida',
        providerId: 'unknown-id',
        mpConnected: true,
      };
      expect(component.getExpMpConnected(exp as Experience)).toBe(true);
    });
  });

  describe('getExpMpCollectorId and getExpMpNickname', () => {
    it('should return CLUB-OFICIAL collector ID and Club name for club experiences', () => {
      const clubExp: Partial<Experience> = {
        id: 'club-exp-1',
        isClubExperience: true,
      };
      expect(component.getExpMpCollectorId(clubExp as Experience)).toBe('CLUB-OFICIAL');
      expect(component.getExpMpNickname(clubExp as Experience)).toBe('Club de Experiencias');
    });

    it('should return provider collector ID and nickname when resolved from provider', () => {
      const exp: Partial<Experience> = {
        id: 'exp-1',
        providerId: 'prov-1-uuid',
      };
      expect(component.getExpMpCollectorId(exp as Experience)).toBe('123456789');
      expect(component.getExpMpNickname(exp as Experience)).toBe('PATRICIO_MP');
    });
  });

  describe('openEditModal - date extraction', () => {
    it('should extract dates from comma-separated cached value inside an array element', () => {
      const exp: Partial<Experience> = {
        id: 'exp-dates-1',
        slug: 'exp-dates-1',
        title: 'Exp Con Fechas Coma',
        dates: ['2026-11-20, 2026-11-25'],
      };
      component.openEditModal(exp as Experience);
      expect(component.editScheduledDates()).toEqual(['2026-11-20', '2026-11-25']);
      expect(component.editDatesRaw()).toBe('2026-11-20, 2026-11-25');
    });

    it('should preserve standard ISO dates array', () => {
      const exp: Partial<Experience> = {
        id: 'exp-dates-2',
        slug: 'exp-dates-2',
        title: 'Exp ISO Dates',
        dates: ['2026-12-01', '2026-12-15'],
      };
      component.openEditModal(exp as Experience);
      expect(component.editScheduledDates()).toEqual(['2026-12-01', '2026-12-15']);
      expect(component.editDatesRaw()).toBe('2026-12-01, 2026-12-15');
    });

    it('should handle dates as a single comma-separated string', () => {
      const exp: any = {
        id: 'exp-dates-3',
        slug: 'exp-dates-3',
        title: 'Exp String Dates',
        dates: '2026-11-10, 2026-11-18',
      };
      component.openEditModal(exp as Experience);
      expect(component.editScheduledDates()).toEqual(['2026-11-10', '2026-11-18']);
      expect(component.editDatesRaw()).toBe('2026-11-10, 2026-11-18');
    });

    it('should fallback to empty list and "A coordinar" when dates are absent or unscheduled', () => {
      const exp: Partial<Experience> = {
        id: 'exp-dates-4',
        slug: 'exp-dates-4',
        title: 'Exp Sin Fechas',
        dates: ['A coordinar'],
      };
      component.openEditModal(exp as Experience);
      expect(component.editScheduledDates()).toEqual([]);
      expect(component.editDatesRaw()).toBe('A coordinar');
    });
  });

  describe('delete confirmation modal', () => {
    it('should display the selected record ID alongside its title and route', () => {
      const exp: Partial<Experience> = {
        id: 'exp-delete-999',
        slug: 'kayak-sunset-del-valle',
        title: 'Kayak Sunset del Valle',
      };
      component.openDeleteModal(exp as Experience);
      fixture.detectChanges();

      const modal = fixture.nativeElement.querySelector('.confirm-delete-modal-dialog');
      expect(modal).toBeTruthy();

      const targetTitle = modal.querySelector('.target-title');
      expect(targetTitle?.textContent).toContain('Kayak Sunset del Valle');

      const targetId = modal.querySelector('.target-id');
      expect(targetId?.textContent).toContain('exp-delete-999');
      expect(targetId?.textContent).toContain('/experiencias/kayak-sunset-del-valle');
    });
  });

  describe('duration dropdown', () => {
    it('should have duration dropdown options matching provider form', () => {
      expect(component.durationOptions).toContain('4 horas (Media jornada)');
      expect(component.durationOptions).toContain('8 horas (Jornada completa)');
      expect(component.durationOptions).toContain('1 hora');
    });

    it('should initialize create modal with 4 horas (Media jornada)', () => {
      component.openCreateModal();
      expect(component.editDurationLabel()).toBe('4 horas (Media jornada)');
    });
  });

  describe('web section / category dropdown', () => {
    it('should have category options including expediciones and hospedajes', () => {
      expect(component.categoryOptions.some((c) => c.value === 'expediciones')).toBe(true);
      expect(component.categoryOptions.some((c) => c.value === 'hospedajes')).toBe(true);
    });

    it('should initialize create modal with expediciones by default', () => {
      component.openCreateModal();
      expect(component.editCategory()).toBe('expediciones');
    });

    it('should load experience category when editing an existing lodging', () => {
      const exp: Partial<Experience> = {
        id: 'hosp-1',
        slug: 'refugio-puna',
        title: 'Refugio Puna',
        category: 'hospedajes',
      };
      component.openEditModal(exp as Experience);
      expect(component.editCategory()).toBe('hospedajes');
    });
  });

  describe('proposal resolution without catalog record', () => {
    it('should resolve pending proposal from providerStore when not in catalog', async () => {
      const route = (component as any).route;
      vi.spyOn(route.snapshot.paramMap, 'get').mockReturnValue('travesia-sierra-puna');
      const proposal = {
        id: 'req-pending-only-1',
        slug: 'travesia-sierra-puna',
        title: 'Travesía Sierra Puna',
        subheading: 'Aventura única',
        region: 'Catamarca',
        difficulty: 'Moderada',
        duration: '1 día',
        priceArs: 50000,
        capacity: 10,
        dates: '2026-12-01',
        status: 'pendiente',
        providerName: 'Guía Juan',
        providerEmail: 'juan@test.com',
      };
      mockAdminStore.providerStore.experienceRequests.set([proposal]);

      await (component as any).syncRouteState('/admin/experiencias/travesia-sierra-puna', 'travesia-sierra-puna');

      expect(component.notFound()).toBe(false);
      expect(component.isRouteDetailMode()).toBe(true);
      const editing = component.editingExperience();
      expect(editing).toBeTruthy();
      expect(editing?.id).toBe('req-pending-only-1');
      expect(editing?.slug).toBe('travesia-sierra-puna');
      expect(editing?.status).toBe('pendiente');
    });

    it('should resolve pending proposal by request ID when slug is not matched in catalog', async () => {
      const route = (component as any).route;
      vi.spyOn(route.snapshot.paramMap, 'get').mockReturnValue('req-uuid-12345');
      const proposal = {
        id: 'req-uuid-12345',
        title: 'Cabalgata en la Puna',
        subheading: 'Cabalgata increíble',
        region: 'Catamarca',
        difficulty: 'Baja',
        duration: '2 horas',
        priceArs: 30000,
        capacity: 8,
        status: 'pendiente',
      };
      mockAdminStore.providerStore.experienceRequests.set([proposal]);

      await (component as any).syncRouteState('/admin/experiencias/req-uuid-12345', 'req-uuid-12345');

      expect(component.notFound()).toBe(false);
      expect(component.editingExperience()?.id).toBe('req-uuid-12345');
    });

    it('should resolve providerPhone in initialExperience from matching request for external proposal', () => {
      const proposal = {
        id: 'req-ext-1',
        slug: 'exp-ext-1',
        title: 'Travesía Externa',
        providerName: 'Carlos Guía',
        providerPhone: '+5493834112233',
        status: 'pendiente',
      };
      mockAdminStore.providerStore.experienceRequests.set([proposal]);

      const exp: Partial<Experience> = {
        id: 'req-ext-1',
        slug: 'exp-ext-1',
        title: 'Travesía Externa',
        providerName: 'Carlos Guía',
      };

      component.openEditModal(exp as Experience);
      const initExp = component.initialExperience();
      expect(initExp).toBeTruthy();
      expect(initExp?.providerPhone).toBe('+5493834112233');
      expect(component.editProviderPhone()).toBe('+5493834112233');
    });

    it('should not overwrite resolved phone when onSaveAdminExperience receives an untouched empty phone', async () => {
      const proposal = {
        id: 'req-ext-2',
        slug: 'exp-ext-2',
        title: 'Travesía Externa 2',
        providerName: 'Carlos Guía',
        providerPhone: '+5493834998877',
        status: 'pendiente',
      };
      mockAdminStore.providerStore.experienceRequests.set([proposal]);

      const exp: Partial<Experience> = {
        id: 'req-ext-2',
        slug: 'exp-ext-2',
        title: 'Travesía Externa 2',
        providerName: 'Carlos Guía',
      };

      component.openEditModal(exp as Experience);
      expect(component.editProviderPhone()).toBe('+5493834998877');

      vi.spyOn(component as any, 'saveExperience').mockReturnValue(Promise.resolve());

      await component.onSaveAdminExperience({
        payload: {
          title: 'Travesía Externa 2',
          slug: 'exp-ext-2',
          description: 'Desc',
          category: 'expediciones',
          region: 'Catamarca',
          meetingPoint: 'Plaza',
          meetingPointUrl: '',
          itinerary: '',
          difficulty: 'Moderada',
          durationLabel: '1 día',
          altitudeMeters: 850,
          capacityPerDate: 10,
          priceArs: 50000,
          dates: ['2026-12-01'],
          pricingPacks: [],
          coverImage: '',
          videoUrl: '',
          albumPhotos: [],
          includedServices: '',
          participantRequirements: '',
          highlights: [],
          providerName: 'Carlos Guía',
          providerPhone: '', // Untouched empty field
        } as any,
      });

      expect(component.editProviderPhone()).toBe('+5493834998877');
    });
  });

  describe('saveExperience providerStore propagation', () => {
    it('should use saved experience record values when propagating to providerStore', async () => {
      const updatePublicUrlSpy = vi.fn();
      const updateExpSpy = vi.fn();
      (mockAdminStore.providerStore as any).updateExperiencePublicUrl = updatePublicUrlSpy;
      (mockAdminStore.providerStore as any).updateExperience = updateExpSpy;

      const expService = (component as any).experienceService;
      vi.spyOn(expService, 'updateExperience').mockResolvedValue(undefined);
      vi.spyOn(expService, 'reloadFromSupabase').mockResolvedValue(undefined);

      const savedExperience = {
        id: 'exp-test-1',
        title: 'Hospedaje de Montaña',
        slug: 'hospedaje-montana-actualizado',
        category: 'hospedajes',
        publicUrl: 'https://experiencias.club/experiencias/hospedajes/hospedaje-montana-actualizado',
        detailRoute: '/experiencias/hospedajes/hospedaje-montana-actualizado',
        priceArs: 25000,
        coverImage: 'https://img.jpg',
        galleryImages: [],
        shortTitle: 'Hospedaje',
        description: 'Descripción completa del hospedaje',
        region: 'Oeste y Puna',
        meetingPoint: 'Plaza Principal',
        durationLabel: 'Día completo',
        difficulty: 'Baja',
        altitudeMeters: 1200,
        included: ['Desayuno'],
        highlights: [],
        capacityPerDate: 4,
        status: 'publicada',
        isClubExperience: true,
      } as unknown as Experience;
      vi.spyOn(expService, 'getExperienceById').mockReturnValue(savedExperience);

      component.openEditModal(savedExperience);
      component.editDatesRaw.set('A coordinar');
      component.editIncludedRaw.set('Desayuno');

      await (component as any).saveExperience();

      expect(updatePublicUrlSpy).toHaveBeenCalledWith(
        'exp-test-1',
        'https://experiencias.club/experiencias/hospedajes/hospedaje-montana-actualizado',
      );
      expect(updateExpSpy).toHaveBeenCalledWith('exp-test-1', {
        slug: 'hospedaje-montana-actualizado',
        publicUrl: 'https://experiencias.club/experiencias/hospedajes/hospedaje-montana-actualizado',
        detailRoute: '/experiencias/hospedajes/hospedaje-montana-actualizado',
      });
    });
  });

  describe('saveExperience - external experience and explicit Club override', () => {
    it('should override external-experience classification when Club is explicitly selected', async () => {
      const expService = (component as any).experienceService;
      const updateExpSpy = vi.spyOn(expService, 'updateExperience').mockResolvedValue(undefined);
      vi.spyOn(expService, 'reloadFromSupabase').mockResolvedValue(undefined);

      const externalExp = {
        id: 'exp-ext-1',
        title: 'Cabalgata en la Quebrada',
        slug: 'cabalgata-quebrada',
        description: 'Recorrido guiado por los senderos de montaña',
        region: 'Valle Central y Ambato',
        meetingPoint: 'Plaza Principal',
        category: 'expediciones',
        priceArs: 40000,
        providerId: 'prov-juan-uuid',
        providerName: 'Juan Perez',
        providerEmail: 'juan@trekking.com',
        providerPhone: '+5493834112233',
        providerCbuAlias: 'JUAN.CBU',
        providerCuitDni: '20-12345678-9',
        providerBankName: 'Banco Nación',
        isClubExperience: false,
        mpConnected: true,
        mpCollectorId: 'MP_EXT_123',
        coverImage: 'https://img.jpg',
        dates: ['2026-12-01'],
      } as unknown as Experience;

      component.openEditModal(externalExp);
      component.editDatesRaw.set('A coordinar');
      component.editProviderName.set('Club de Experiencias');

      await component.saveExperience();

      expect(updateExpSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          isClubExperience: true,
          providerId: null,
          providerName: 'Club de Experiencias',
          mpConnected: true,
          mpCollectorId: 'CLUB-OFICIAL',
        }),
      );
    });

    it('should NOT reclassify external experience as Club when provider name is blank', async () => {
      const expService = (component as any).experienceService;
      const updateExpSpy = vi.spyOn(expService, 'updateExperience').mockResolvedValue(undefined);
      vi.spyOn(expService, 'reloadFromSupabase').mockResolvedValue(undefined);

      const externalExp = {
        id: 'exp-ext-2',
        title: 'Travesía Dunas Fiambalá',
        slug: 'travesia-dunas',
        description: 'Recorrido por las dunas más altas de Sudamérica',
        region: 'Oeste y Puna',
        meetingPoint: 'Termas de Fiambalá',
        category: 'expediciones',
        priceArs: 50000,
        providerId: 'prov-1-uuid',
        providerName: 'Patricio Diaz',
        providerEmail: 'patricio@kayak.com',
        providerPhone: '+5493834112233',
        providerCbuAlias: 'PATRICIO.CBU',
        providerCuitDni: '20-12345678-9',
        providerBankName: 'Banco Galicia',
        isClubExperience: false,
        mpConnected: true,
        mpCollectorId: '123456789',
        coverImage: 'https://img.jpg',
        dates: ['2026-12-01'],
      } as unknown as Experience;

      component.openEditModal(externalExp);
      component.editDatesRaw.set('A coordinar');
      component.editProviderName.set('');

      await component.saveExperience();

      expect(updateExpSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          isClubExperience: false,
          providerId: 'prov-1-uuid',
        }),
      );
    });

    it('should preserve providerId and resolve selected provider by ID first in onSaveAdminExperience', async () => {
      const expService = (component as any).experienceService;
      const updateExpSpy = vi.spyOn(expService, 'updateExperience').mockResolvedValue(undefined);
      vi.spyOn(expService, 'reloadFromSupabase').mockResolvedValue(undefined);

      const externalExp = {
        id: 'exp-ext-3',
        title: 'Travesía Fiambalá Extrema',
        slug: 'travesia-fiambala-extrema',
        description: 'Recorrido guiado',
        region: 'Oeste y Puna',
        meetingPoint: 'Fiambalá',
        category: 'expediciones',
        priceArs: 60000,
        providerId: 'prov-2-uuid',
        providerName: 'Juan Perez',
        providerEmail: 'juan@trekking.com',
        providerPhone: '+5493834112233',
        providerCbuAlias: 'JUAN.CBU',
        providerCuitDni: '20-12345678-9',
        providerBankName: 'Banco Nación',
        isClubExperience: false,
        mpConnected: false,
        coverImage: 'https://img.jpg',
        dates: ['2026-12-01'],
      } as unknown as Experience;

      component.openEditModal(externalExp);

      await component.onSaveAdminExperience({
        payload: {
          title: 'Travesía Fiambalá Extrema',
          shortTitle: 'Travesía Fiambalá Extrema',
          slug: 'travesia-fiambala-extrema',
          description: 'Recorrido guiado',
          category: 'expediciones',
          region: 'Oeste y Puna',
          meetingPoint: 'Fiambalá',
          meetingPointUrl: 'https://maps.google.com',
          difficulty: 'Moderada',
          durationLabel: 'Día completo',
          altitudeMeters: 1500,
          priceArs: 60000,
          capacityPerDate: 10,
          dates: ['2026-12-01'],
          pricingPacks: [],
          coverImage: 'https://img.jpg',
          videoUrl: '',
          albumPhotos: [],
          galleryImages: [],
          included: [],
          includedServices: '',
          highlights: [],
          participantRequirements: '',
          itinerary: '',
          providerId: 'prov-1-uuid',
          providerName: 'Patricio Diaz',
          providerPhone: '+5493834998877',
          providerCbuAlias: 'PATRICIO.CBU',
          providerCuitDni: '20-99887766-5',
          providerBankName: 'Banco Galicia',
        },
      });

      expect(component.editProviderId()).toBe('prov-1-uuid');
      expect(updateExpSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          providerId: 'prov-1-uuid',
          providerSlug: 'patricio-catamarca',
          providerEmail: 'patricio@kayak.com',
          isClubExperience: false,
        }),
      );
    });

    it('should switch provider to custom and clear old provider info without retaining old slug/email/id', async () => {
      const expService = (component as any).experienceService;
      const updateExpSpy = vi.spyOn(expService, 'updateExperience').mockResolvedValue(undefined);
      vi.spyOn(expService, 'reloadFromSupabase').mockResolvedValue(undefined);

      const externalExp = {
        id: 'exp-ext-prev',
        title: 'Travesía Kayak',
        slug: 'travesia-kayak',
        description: 'Recorrido',
        region: 'Valle Central',
        meetingPoint: 'Dique',
        category: 'expediciones',
        priceArs: 40000,
        providerId: 'prov-1-uuid',
        providerName: 'Patricio Diaz',
        providerSlug: 'patricio-catamarca',
        providerEmail: 'patricio@kayak.com',
        providerPhone: '+5493834998877',
        providerCbuAlias: 'PATRICIO.CBU',
        providerCuitDni: '20-99887766-5',
        providerBankName: 'Banco Galicia',
        isClubExperience: false,
        mpConnected: false,
        coverImage: 'https://img.jpg',
        dates: ['2026-12-01'],
      } as unknown as Experience;

      component.openEditModal(externalExp);

      await component.onSaveAdminExperience({
        payload: {
          title: 'Travesía Kayak',
          shortTitle: 'Travesía Kayak',
          slug: 'travesia-kayak',
          description: 'Recorrido',
          category: 'expediciones',
          region: 'Valle Central',
          meetingPoint: 'Dique',
          meetingPointUrl: 'https://maps.google.com',
          difficulty: 'Moderada',
          durationLabel: 'Día completo',
          altitudeMeters: 800,
          priceArs: 40000,
          capacityPerDate: 10,
          dates: ['2026-12-01'],
          pricingPacks: [],
          coverImage: 'https://img.jpg',
          videoUrl: '',
          albumPhotos: [],
          galleryImages: [],
          included: [],
          includedServices: '',
          highlights: [],
          participantRequirements: '',
          itinerary: '',
          providerId: undefined, // custom provider selected
          providerName: 'Guías del Valle',
          providerPhone: '+5493834556677',
          providerCbuAlias: 'VALLE.CBU',
          providerCuitDni: '20-33445566-7',
          providerBankName: 'Banco Nación',
          isClubExperience: false,
        },
      });

      expect(component.editProviderId()).toBe('');
      expect(updateExpSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          providerName: 'Guías del Valle',
          providerSlug: 'guias-del-valle',
          providerId: null,
          isClubExperience: false,
        }),
      );
    });

    it('should explicitly clear providerId (set to null) when a registered provider is cleared or unassigned', async () => {
      const expService = (component as any).experienceService;
      const updateExpSpy = vi.spyOn(expService, 'updateExperience').mockResolvedValue(undefined);
      vi.spyOn(expService, 'reloadFromSupabase').mockResolvedValue(undefined);

      const existingExpWithProvider = {
        id: 'exp-with-prov',
        title: 'Travesía con Guía',
        slug: 'travesia-guia',
        description: 'Detalle',
        region: 'Catamarca',
        meetingPoint: 'Base',
        category: 'expediciones',
        priceArs: 30000,
        providerId: 'prov-old-uuid',
        providerName: 'Guía Anterior',
        providerEmail: 'anterior@guia.com',
        providerPhone: '+5493834111222',
        providerCbuAlias: 'OLD.CBU',
        providerCuitDni: '20-11111111-2',
        providerBankName: 'Banco Nación',
        isClubExperience: false,
        coverImage: 'https://img.jpg',
        dates: ['2026-12-01'],
      } as unknown as Experience;

      component.openEditModal(existingExpWithProvider);
      component.editDatesRaw.set('A coordinar');
      component.editProviderName.set('Prestador No Registrado');
      component.editProviderId.set('');
      component.activeFormSelectedProviderId.set('custom');

      await component.saveExperience();

      expect(updateExpSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          providerName: 'Prestador No Registrado',
          providerId: null,
          isClubExperience: false,
        }),
      );
    });

    it('should default missing mpConnected to false and mpCollectorId to empty when provider is resolved', async () => {
      const expService = (component as any).experienceService;
      const updateExpSpy = vi.spyOn(expService, 'updateExperience').mockResolvedValue(undefined);
      vi.spyOn(expService, 'reloadFromSupabase').mockResolvedValue(undefined);

      const externalExp = {
        id: 'exp-ext-4',
        title: 'Travesía Valle Viejo',
        slug: 'travesia-valle-viejo',
        description: 'Recorrido guiado',
        region: 'Valle Central y Ambato',
        meetingPoint: 'Plaza Valle Viejo',
        category: 'expediciones',
        priceArs: 45000,
        providerId: 'prov-2-uuid',
        providerName: 'Juan Perez',
        providerEmail: 'juan@trekking.com',
        providerPhone: '+5493834112233',
        providerCbuAlias: 'JUAN.CBU',
        providerCuitDni: '20-12345678-9',
        providerBankName: 'Banco Nación',
        isClubExperience: false,
        mpConnected: true,
        mpCollectorId: 'LEAKED_COLLECTOR_ID',
        coverImage: 'https://img.jpg',
        dates: ['2026-12-01'],
      } as unknown as Experience;

      component.openEditModal(externalExp);
      component.editDatesRaw.set('A coordinar');
      component.editMpConnected.set(true);
      component.editMpCollectorId.set('LEAKED_COLLECTOR_ID');

      await component.saveExperience();

      expect(updateExpSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          providerId: 'prov-2-uuid',
          isClubExperience: false,
          mpConnected: false,
          mpCollectorId: '',
        }),
      );
    });

    it('should use existing editMpConnected and editMpCollectorId when no provider is resolved', async () => {
      const expService = (component as any).experienceService;
      const updateExpSpy = vi.spyOn(expService, 'updateExperience').mockResolvedValue(undefined);
      vi.spyOn(expService, 'reloadFromSupabase').mockResolvedValue(undefined);

      const customExp = {
        id: 'exp-ext-5',
        title: 'Travesía Guía Independiente',
        slug: 'travesia-guia-independiente',
        description: 'Recorrido guiado',
        region: 'Valle Central y Ambato',
        meetingPoint: 'Plaza Central',
        category: 'expediciones',
        priceArs: 45000,
        providerName: 'Guía Desconocido Sin Perfil',
        providerEmail: 'desconocido@aventura.com',
        providerPhone: '+5493834112233',
        providerCbuAlias: 'CUSTOM.CBU',
        providerCuitDni: '20-12345678-9',
        providerBankName: 'Banco Nación',
        isClubExperience: false,
        mpConnected: true,
        mpCollectorId: 'CUSTOM_COLLECTOR_ID',
        coverImage: 'https://img.jpg',
        dates: ['2026-12-01'],
      } as unknown as Experience;

      component.openEditModal(customExp);
      component.editDatesRaw.set('A coordinar');
      component.editMpConnected.set(true);
      component.editMpCollectorId.set('CUSTOM_COLLECTOR_ID');

      await component.saveExperience();

      expect(updateExpSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          isClubExperience: false,
          mpConnected: true,
          mpCollectorId: 'CUSTOM_COLLECTOR_ID',
        }),
      );
    });

    it('should omit slug from updateExperience when approving and publishing a proposal', async () => {
      const expService = (component as any).experienceService;
      let capturedPayload: any = null;
      vi.spyOn(expService, 'updateExperience').mockImplementation((p: any) => {
        capturedPayload = p;
        return Promise.resolve();
      });
      vi.spyOn(expService, 'reloadFromSupabase').mockResolvedValue(undefined);

      const pendingProposalExp = {
        id: 'prop-123',
        title: 'Travesía Volcanes',
        slug: 'travesia-volcanes-prop',
        description: 'Descripción de la travesía',
        region: 'Oeste y Puna',
        meetingPoint: 'Plaza Principal',
        durationLabel: '4 horas',
        priceArs: 50000,
        status: 'pendiente',
        coverImage: 'https://img.jpg',
        dates: ['2026-12-01'],
        providerName: 'Guía Volcanes',
        providerPhone: '+5493834112233',
        providerCbuAlias: 'volcanes.alias',
        providerCuitDni: '20-12345678-9',
        providerBankName: 'Banco Nación',
      } as unknown as Experience;

      mockAdminStore.providerStore.experienceRequests.set([
        {
          id: 'prop-123',
          slug: 'travesia-volcanes-prop',
          title: 'Travesía Volcanes',
          providerName: 'Guía Volcanes',
          providerPhone: '+5493834112233',
          providerCbuAlias: 'volcanes.alias',
          providerCuitDni: '20-12345678-9',
          providerBankName: 'Banco Nación',
          status: 'pendiente',
        },
      ]);
      const approveSpy = vi.spyOn((component as any).adminStore, 'approveExperienceRequest').mockResolvedValue(true);

      component.openEditModal(pendingProposalExp);
      component.editStatus.set('publicada');
      component.editDatesRaw.set('2026-12-01');

      await component.saveExperience();

      expect(approveSpy).toHaveBeenCalled();
      expect(capturedPayload).toBeDefined();
      expect(capturedPayload.id).toBe('prop-123');
      expect(capturedPayload.slug).toBeUndefined();
      expect(capturedPayload.status).toBe('publicada');
    });

    it('should update currentAdminMpInfo when onAdminProviderChange is called', () => {
      const exp = {
        id: 'exp-1',
        title: 'Travesía',
        isClubExperience: false,
        mpConnected: false,
        mpCollectorId: '',
      } as Experience;
      component.openEditModal(exp);

      expect(component.currentAdminMpInfo().connected).toBe(false);

      component.onAdminProviderChange({ providerId: 'club', isClub: true });
      expect(component.currentAdminMpInfo().connected).toBe(true);
      expect(component.currentAdminMpInfo().collectorId).toBe('CLUB_MP_OFICIAL');

      component.onAdminProviderChange({ providerId: 'prov-1-uuid', isClub: false });
      expect(component.currentAdminMpInfo().connected).toBe(true);
      expect(component.currentAdminMpInfo().collectorId).toBe('123456789');

      component.onAdminProviderChange({ providerId: 'custom', isClub: false });
      expect(component.currentAdminMpInfo().connected).toBe(false);
      expect(component.currentAdminMpInfo().collectorId).toBe('');
    });

    it('should preserve editMpConnected and editMpCollectorId when provider is unchanged, and update on reassignment', () => {
      const exp = {
        id: 'exp-custom-mp',
        title: 'Experiencia con MP Custom',
        isClubExperience: false,
        mpConnected: true,
        mpCollectorId: 'CUSTOM-OVERRIDE-ID',
      } as Experience;
      component.openEditModal(exp);

      expect(component.editMpConnected()).toBe(true);
      expect(component.editMpCollectorId()).toBe('CUSTOM-OVERRIDE-ID');

      // 1. Unchanged provider: should preserve settings
      component.onAdminProviderChange({ providerId: 'custom', isClub: false });
      expect(component.editMpConnected()).toBe(true);
      expect(component.editMpCollectorId()).toBe('CUSTOM-OVERRIDE-ID');

      // 2. Reassignment to connected provider: should use target provider's settings
      component.onAdminProviderChange({ providerId: 'prov-1-uuid', isClub: false });
      expect(component.editMpConnected()).toBe(true);
      expect(component.editMpCollectorId()).toBe('123456789');

      // 3. Reassignment to disconnected provider: should clear settings
      component.onAdminProviderChange({ providerId: 'prov-2-uuid', isClub: false });
      expect(component.editMpConnected()).toBe(false);
      expect(component.editMpCollectorId()).toBe('');

      // 4. Reassignment to Club: should set official club settings
      component.onAdminProviderChange({ providerId: 'club', isClub: true });
      expect(component.editMpConnected()).toBe(true);
      expect(component.editMpCollectorId()).toBe('CLUB-OFICIAL');

      // 5. Reselection of original provider: should restore original settings
      component.onAdminProviderChange({ providerId: 'custom', isClub: false });
      expect(component.editMpConnected()).toBe(true);
      expect(component.editMpCollectorId()).toBe('CUSTOM-OVERRIDE-ID');
    });
  });

  describe('syncRouteState - canonical slug redirection for proposals', () => {
    it('should redirect when proposal canonical slug uniquely resolves to the same proposal', async () => {
      const router = (component as any).router;
      const navigateSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
      const route = (component as any).route;
      vi.spyOn(route.snapshot.paramMap, 'get').mockReturnValue('req-unique-1');

      const proposal = {
        id: 'req-unique-1',
        title: 'Travesía Nocturna',
        slug: 'travesia-nocturna',
        status: 'propuesta',
      };
      mockAdminStore.providerStore.experienceRequests.set([proposal]);

      await (component as any).syncRouteState('/admin/experiencias/req-unique-1', 'req-unique-1');

      expect(navigateSpy).toHaveBeenCalledWith(
        expect.stringContaining('/travesia-nocturna'),
        { replaceUrl: true },
      );
    });

    it('should NOT redirect when canonical slug is ambiguous across multiple proposals', async () => {
      const router = (component as any).router;
      const navigateSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
      const route = (component as any).route;
      vi.spyOn(route.snapshot.paramMap, 'get').mockReturnValue('req-ambig-1');

      const proposal1 = {
        id: 'req-ambig-1',
        title: 'Travesía Duplicada',
        slug: 'travesia-duplicada',
        status: 'propuesta',
      };
      const proposal2 = {
        id: 'req-ambig-2',
        title: 'Travesía Duplicada',
        slug: 'travesia-duplicada',
        status: 'propuesta',
      };
      mockAdminStore.providerStore.experienceRequests.set([proposal1, proposal2]);

      await (component as any).syncRouteState('/admin/experiencias/req-ambig-1', 'req-ambig-1');

      expect(navigateSpy).not.toHaveBeenCalled();
    });

    it('should NOT redirect when canonical slug resolves to an existing published experience', async () => {
      const router = (component as any).router;
      const navigateSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
      const route = (component as any).route;
      vi.spyOn(route.snapshot.paramMap, 'get').mockReturnValue('req-conflict-1');

      const proposal = {
        id: 'req-conflict-1',
        title: 'Kayak Conflicto',
        slug: 'kayak-conflicto',
        status: 'propuesta',
      };
      mockAdminStore.providerStore.experienceRequests.set([proposal]);

      const expService = (component as any).experienceService;
      vi.spyOn(expService, 'getExperienceBySlug').mockImplementation(((s: string) => {
        if (s === 'kayak-conflicto') {
          return { id: 'exp-different-id', slug: 'kayak-conflicto' } as Experience;
        }
        return undefined;
      }) as any);

      await (component as any).syncRouteState('/admin/experiencias/req-conflict-1', 'req-conflict-1');

      expect(navigateSpy).not.toHaveBeenCalled();
    });

    it('should abort syncRouteState if active route slug changes or becomes null while loadProposalsFromSupabase runs', async () => {
      component.editingExperience.set(null);
      const openModalSpy = vi.spyOn(component, 'openEditModal');
      const route = (component as any).route;
      const paramGetSpy = vi.spyOn(route.snapshot.paramMap, 'get').mockReturnValue('req-delayed-1');

      let resolveProposals: () => void = () => {};
      mockAdminStore.providerStore.loadProposalsFromSupabase = () =>
        new Promise<void>((resolve) => {
          resolveProposals = resolve;
        });

      const syncPromise = (component as any).syncRouteState('/admin/experiencias/req-delayed-1', 'req-delayed-1');

      // User navigates away to list route (no slug param)
      paramGetSpy.mockReturnValue(null);
      resolveProposals();
      await syncPromise;

      expect(component.editingExperience()).toBeNull();
      expect(openModalSpy).not.toHaveBeenCalled();
    });

    it('should preserve form Mercado Pago settings when matched provider is application-only without mp credentials', async () => {
      const expService = (component as any).experienceService;
      let savedPayload: any = null;
      vi.spyOn(expService, 'updateExperience').mockImplementation(async (payload: any) => {
        savedPayload = payload;
        return payload;
      });
      vi.spyOn(expService, 'reloadFromSupabase').mockResolvedValue(undefined);

      const appOnlyProvider = {
        id: 'app-provider-1',
        name: 'Guía Nuevo',
        agency: 'Aventuras App',
        email: 'nuevo@app.com',
        role: 'prestador',
        cbuAlias: 'AL.ALIAS.APP',
        cuitDni: '20123456789',
        bankName: 'Banco App',
        phone: '1122334455',
      } as unknown as ProviderUser;

      (component as any).adminStore.allRegisteredProviders = signal([appOnlyProvider]);
      mockAdminStore.providerStore.providers = signal([]);

      const expToEdit = {
        id: 'exp-mp-preserve',
        title: 'Travesía Form MP',
        slug: 'travesia-form-mp',
        description: 'Recorrido guiado',
        region: 'Valle Central',
        meetingPoint: 'Plaza Central',
        category: 'expediciones',
        priceArs: 25000,
        providerId: 'app-provider-1',
        providerName: 'Aventuras App',
        providerPhone: '1122334455',
        providerCbuAlias: 'AL.ALIAS.APP',
        providerCuitDni: '20123456789',
        providerBankName: 'Banco App',
        isClubExperience: false,
        mpConnected: true,
        mpCollectorId: 'COLLECTOR-12345',
        coverImage: 'https://img.jpg',
        dates: ['2026-12-01'],
      } as unknown as Experience;

      component.openEditModal(expToEdit);
      component.editDatesRaw.set('A coordinar');
      component.editMpConnected.set(true);
      component.editMpCollectorId.set('COLLECTOR-12345');

      await component.saveExperience();

      expect(savedPayload).toBeTruthy();
      expect(savedPayload.mpConnected).toBe(true);
      expect(savedPayload.mpCollectorId).toBe('COLLECTOR-12345');
    });

    it('should use synchronized provider record from registeredProviders instead of stale providerStore.providers on saveExperience', async () => {
      const expService = (component as any).experienceService;
      let savedPayload: any = null;
      vi.spyOn(expService, 'updateExperience').mockImplementation(async (payload: any) => {
        savedPayload = payload;
        return payload;
      });
      vi.spyOn(expService, 'reloadFromSupabase').mockResolvedValue(undefined);

      const staleCachedProvider = {
        id: 'provider-sync-1',
        name: 'Guía Stale',
        agency: 'Aventuras Stale',
        email: 'guia@sync.com',
        role: 'prestador',
        mpConnected: false,
        mpCollectorId: '',
      } as unknown as ProviderUser;

      const syncedMergedProvider = {
        id: 'provider-sync-1',
        name: 'Guía Stale',
        agency: 'Aventuras Stale',
        email: 'guia@sync.com',
        role: 'prestador',
        mpConnected: true,
        mpCollectorId: 'COLLECTOR-SYNCED-999',
      } as unknown as ProviderUser;

      mockAdminStore.providerStore.providers = signal([staleCachedProvider]);
      (component as any).adminStore.allRegisteredProviders = signal([syncedMergedProvider]);

      const expToEdit = {
        id: 'exp-sync-test',
        title: 'Travesía Sync Test',
        slug: 'travesia-sync-test',
        description: 'Recorrido guiado sync',
        region: 'Valle Central',
        meetingPoint: 'Plaza Central',
        category: 'expediciones',
        priceArs: 25000,
        providerId: 'provider-sync-1',
        providerName: 'Guía Stale',
        providerEmail: 'guia@sync.com',
        providerPhone: '1122334455',
        providerCbuAlias: 'GUIA.CBU',
        providerCuitDni: '20123456789',
        providerBankName: 'Banco Nación',
        isClubExperience: false,
        mpConnected: false,
        coverImage: 'https://img.jpg',
        dates: ['2026-12-01'],
      } as unknown as Experience;

      component.openEditModal(expToEdit);
      component.editDatesRaw.set('A coordinar');

      await component.saveExperience();

      expect(savedPayload).toBeTruthy();
      expect(savedPayload.mpConnected).toBe(true);
      expect(savedPayload.mpCollectorId).toBe('COLLECTOR-SYNCED-999');
    });
  });

  describe('detailFavoritedMembers and loadExperienceFavorites', () => {
    it('should initialize with empty favorites list and loading false', () => {
      expect(component.detailFavoritedMembers()).toEqual([]);
      expect(component.isLoadingDetailFavorites()).toBe(false);
    });

    it('should clear detailFavoritedMembers on openCreateModal and closeEditModal', () => {
      component.detailFavoritedMembers.set([
        {
          name: 'Socio Test',
          email: 'test@socio.com',
          tier: 'activo',
        },
      ]);
      expect(component.detailFavoritedMembers().length).toBe(1);

      component.openCreateModal();
      expect(component.detailFavoritedMembers().length).toBe(0);

      component.detailFavoritedMembers.set([
        {
          name: 'Socio Test',
          email: 'test@socio.com',
          tier: 'activo',
        },
      ]);
      component.closeEditModal();
      expect(component.detailFavoritedMembers().length).toBe(0);
    });

    it('should query experiencias_favoritas and match with adminStore.members()', async () => {
      const mockMembers = [
        {
          id: 'socio-uuid-1',
          fullName: 'Gonzalo Socio',
          email: 'gonzalo@club.com',
          phone: '+5493834123456',
          membershipTier: 'fundador',
          position: 12,
          avatarUrl: 'https://avatar.png',
        },
      ];
      mockAdminStore.members.set(mockMembers as any);

      const fakeFrom = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          in: vi.fn().mockReturnValue({
            order: vi.fn().mockResolvedValue({
              data: [
                {
                  id: 'fav-1',
                  socio_id: 'socio-uuid-1',
                  socio_email: 'gonzalo@club.com',
                  experience_id: 'kayak',
                  created_at: '2026-11-20T12:00:00Z',
                },
              ],
              error: null,
            }),
          }),
        }),
      });

      (component as any).supabase = { from: fakeFrom };

      const exp = {
        id: 'exp-kayak-1',
        slug: 'kayak',
        title: 'Promo 2x1 hidropedales y kayaks',
      } as Experience;

      await component.loadExperienceFavorites(exp);

      expect(fakeFrom).toHaveBeenCalledWith('experiencias_favoritas');
      const list = component.detailFavoritedMembers();
      expect(list.length).toBe(1);
      expect(list[0].name).toBe('Gonzalo Socio');
      expect(list[0].email).toBe('gonzalo@club.com');
      expect(list[0].tier).toBe('fundador');
      expect(list[0].memberNumber).toBe(12);
      expect(list[0].phone).toBe('+5493834123456');
      expect(list[0].favoritedAt).toBe('2026-11-20T12:00:00Z');
    });

    it('should handle zero favorites in experiencias_favoritas cleanly', async () => {
      const fakeFrom = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          in: vi.fn().mockReturnValue({
            order: vi.fn().mockResolvedValue({
              data: [],
              error: null,
            }),
          }),
        }),
      });

      (component as any).supabase = { from: fakeFrom };

      const exp = {
        id: 'exp-kayak-1',
        slug: 'kayak',
        title: 'Promo 2x1 hidropedales y kayaks',
      } as Experience;

      await component.loadExperienceFavorites(exp);

      expect(component.detailFavoritedMembers()).toEqual([]);
      expect(component.detailFavoritesError()).toBeNull();
      expect(component.isLoadingDetailFavorites()).toBe(false);
    });

    it('should set distinct error state on database query error', async () => {
      const fakeFrom = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          in: vi.fn().mockReturnValue({
            order: vi.fn().mockResolvedValue({
              data: null,
              error: { message: 'Database connection failed' },
            }),
          }),
        }),
      });

      (component as any).supabase = { from: fakeFrom };

      const exp = {
        id: 'exp-error-test',
        slug: 'error-exp',
        title: 'Exp Error Test',
      } as Experience;

      await component.loadExperienceFavorites(exp);

      expect(component.detailFavoritedMembers()).toEqual([]);
      expect(component.detailFavoritesError()).toBe('Database connection failed');
      expect(component.isLoadingDetailFavorites()).toBe(false);
    });

    it('should set distinct error state when an exception is thrown', async () => {
      const fakeFrom = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          in: vi.fn().mockReturnValue({
            order: vi.fn().mockRejectedValue(new Error('Network offline')),
          }),
        }),
      });

      (component as any).supabase = { from: fakeFrom };

      const exp = {
        id: 'exp-exception-test',
        slug: 'exception-exp',
        title: 'Exp Exception Test',
      } as Experience;

      await component.loadExperienceFavorites(exp);

      expect(component.detailFavoritedMembers()).toEqual([]);
      expect(component.detailFavoritesError()).toBe('Network offline');
      expect(component.isLoadingDetailFavorites()).toBe(false);
    });

    it('should clear detailFavoritesError on openCreateModal and closeEditModal', () => {
      component.detailFavoritesError.set('Previous error');

      component.openCreateModal();
      expect(component.detailFavoritesError()).toBeNull();

      component.detailFavoritesError.set('Another error');
      component.closeEditModal();
      expect(component.detailFavoritesError()).toBeNull();
    });

    it('should invalidate prior in-flight requests when a new load starts', async () => {
      mockAdminStore.members.set([
        { id: 'socio-1', email: 'first@club.com', fullName: 'First' },
        { id: 'socio-2', email: 'second@club.com', fullName: 'Second' },
      ] as any);

      let resolveFirst!: (value: any) => void;
      const firstPromise = new Promise((resolve) => {
        resolveFirst = resolve;
      });

      const exp1 = { id: 'exp-1', slug: 'slug-1' } as Experience;
      const exp2 = { id: 'exp-2', slug: 'slug-2' } as Experience;

      let callCount = 0;
      const fakeFrom = vi.fn().mockImplementation((table: string) => {
        if (table === 'experiencias_favoritas') {
          callCount++;
          if (callCount === 1) {
            return {
              select: vi.fn().mockReturnValue({
                in: vi.fn().mockReturnValue({
                  order: vi.fn().mockReturnValue(firstPromise),
                }),
              }),
            };
          }
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockReturnValue({
                order: vi.fn().mockResolvedValue({
                  data: [
                    {
                      id: 'fav-2',
                      socio_id: 'socio-2',
                      socio_email: 'second@club.com',
                      experience_id: 'exp-2',
                      created_at: '2026-11-21T12:00:00Z',
                    },
                  ],
                  error: null,
                }),
              }),
            }),
          };
        }
        return {
          select: vi.fn().mockReturnValue({
            order: vi.fn().mockResolvedValue({ data: [], error: null }),
          }),
        };
      });

      (component as any).supabase = { from: fakeFrom };

      // Start first load (slow)
      const p1 = component.loadExperienceFavorites(exp1);

      // Start second load (fast)
      await component.loadExperienceFavorites(exp2);

      expect(component.detailFavoritedMembers().length).toBe(1);
      expect(component.detailFavoritedMembers()[0].email).toBe('second@club.com');

      // Now first load finishes late with old data
      resolveFirst({
        data: [
          {
            id: 'fav-1',
            socio_id: 'socio-1',
            socio_email: 'first@club.com',
            experience_id: 'exp-1',
            created_at: '2026-11-20T12:00:00Z',
          },
        ],
        error: null,
      });

      await p1;

      // detailFavoritedMembers must still belong to second load
      expect(component.detailFavoritedMembers().length).toBe(1);
      expect(component.detailFavoritedMembers()[0].email).toBe('second@club.com');
      expect(component.isLoadingDetailFavorites()).toBe(false);
    });

    it('should invalidate pending requests and clear loading state when closeEditModal or openCreateModal is called', async () => {
      mockAdminStore.members.set([{ id: 'socio-1', email: 'test@club.com' }] as any);

      let resolveQuery!: (value: any) => void;
      const queryPromise = new Promise((resolve) => {
        resolveQuery = resolve;
      });

      const fakeFrom = vi.fn().mockImplementation((table: string) => {
        if (table === 'experiencias_favoritas') {
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockReturnValue({
                order: vi.fn().mockReturnValue(queryPromise),
              }),
            }),
          };
        }
        return {
          select: vi.fn().mockReturnValue({
            order: vi.fn().mockResolvedValue({ data: [], error: null }),
          }),
        };
      });

      (component as any).supabase = { from: fakeFrom };

      const exp = { id: 'exp-in-flight', slug: 'in-flight' } as Experience;
      const p = component.loadExperienceFavorites(exp);

      expect(component.isLoadingDetailFavorites()).toBe(true);

      component.closeEditModal();

      expect(component.isLoadingDetailFavorites()).toBe(false);
      expect(component.detailFavoritedMembers()).toEqual([]);

      // Resolving query late must not modify state
      resolveQuery({
        data: [{ id: 'fav-late', socio_email: 'late@club.com', experience_id: 'exp-in-flight' }],
        error: null,
      });

      await p;

      expect(component.detailFavoritedMembers()).toEqual([]);
      expect(component.isLoadingDetailFavorites()).toBe(false);
    });
  });

  describe('upcomingDates and pastDatesHistory', () => {
    it('excludes past dates from upcomingDates and lists only past dates with at least 1 registered member in pastDatesHistory', () => {
      const exp = {
        id: 'exp-kayak-hist',
        slug: 'kayak-hist',
        title: 'Kayak Dique',
        dates: ['2020-01-01', '2020-01-05 09:00', '2099-12-20', '2099-12-21 15:00'],
      } as Experience;

      (mockAdminStore as any).submissions = signal([
        {
          id: 'sub-1',
          experienceId: 'exp-kayak-hist',
          experienceTitle: 'Kayak Dique',
          date: '2020-01-05 09:00',
          participants: 2,
          fullName: 'Ana Pérez',
          email: 'ana@club.com',
          status: 'aprobado',
        },
        {
          id: 'sub-2',
          experienceId: 'exp-kayak-hist',
          experienceTitle: 'Kayak Dique',
          date: '2020-01-01',
          participants: 1,
          fullName: 'Rechazado Test',
          email: 'rej@club.com',
          status: 'rechazado',
        },
        {
          id: 'sub-3',
          experienceId: 'exp-kayak-hist',
          experienceTitle: 'Kayak Dique',
          date: '2099-12-20',
          participants: 1,
          fullName: 'Socio Futuro',
          email: 'futuro@club.com',
          status: 'aprobado',
        },
      ]);

      component.editingExperience.set(exp);

      expect(component.upcomingDates()).toEqual(['2099-12-20', '2099-12-21 15:00']);
      expect(component.pastDatesHistory()).toEqual([
        {
          dateKey: '2020-01-05 09:00',
          datePart: '2020-01-05',
          timePart: '09:00',
          participantsCount: 2,
          bookingsCount: 1,
          memberNames: ['Ana Pérez'],
        },
      ]);
    });

    it('does not let matching title override a conflicting experienceId, while still matching legacy records without experienceId', () => {
      const exp = {
        id: 'exp-kayak-alpha',
        slug: 'kayak-alpha',
        title: 'Kayak Dique',
        dates: [],
      } as unknown as Experience;

      (mockAdminStore as any).submissions = signal([
        {
          id: 'sub-conflict',
          experienceId: 'exp-kayak-other',
          experienceTitle: 'Kayak Dique',
          date: '2020-02-10',
          participants: 3,
          fullName: 'Otro Prestador',
          email: 'otro@club.com',
          status: 'aprobado',
        },
        {
          id: 'sub-legacy-no-id',
          experienceId: '',
          experienceTitle: 'Kayak Dique',
          date: '2020-02-12',
          participants: 1,
          fullName: 'Socio Legacy',
          email: 'legacy@club.com',
          status: 'aprobado',
        },
      ]);

      component.editingExperience.set(exp);

      expect(component.pastDatesHistory()).toEqual([
        {
          dateKey: '2020-02-12',
          datePart: '2020-02-12',
          timePart: null,
          participantsCount: 1,
          bookingsCount: 1,
          memberNames: ['Socio Legacy'],
        },
      ]);
    });

    it('includes completed lodging stay ranges and excludes ongoing or future stays in pastDatesHistory', () => {
      const lodgingExp = {
        id: 'exp-cabana-puna',
        slug: 'cabana-puna',
        title: 'Cabaña en la Puna',
        category: 'hospedajes',
        dates: [],
      } as unknown as Experience;

      (mockAdminStore as any).submissions = signal([
        {
          id: 'stay-completed',
          experienceId: 'exp-cabana-puna',
          experienceTitle: 'Cabaña en la Puna',
          date: '2020-05-10 al 2020-05-13 (3 noches)',
          participants: 2,
          fullName: 'Laura Díaz',
          email: 'laura@club.com',
          status: 'aprobado',
        },
        {
          id: 'stay-completed-1-night',
          experienceId: 'exp-cabana-puna',
          experienceTitle: 'Cabaña en la Puna',
          date: '2020-06-01 al 2020-06-02 (1 noche)',
          participants: 1,
          fullName: 'Juan Soto',
          email: 'juan@club.com',
          status: 'pendiente',
        },
        {
          id: 'stay-ongoing',
          experienceId: 'exp-cabana-puna',
          experienceTitle: 'Cabaña en la Puna',
          date: '2020-01-01 al 2099-12-31 (29219 noches)',
          participants: 2,
          fullName: 'Huésped Activo',
          email: 'activo@club.com',
          status: 'aprobado',
        },
        {
          id: 'stay-future',
          experienceId: 'exp-cabana-puna',
          experienceTitle: 'Cabaña en la Puna',
          date: '2099-12-10 al 2099-12-13 (3 noches)',
          participants: 4,
          fullName: 'Huésped Futuro',
          email: 'futuro@club.com',
          status: 'aprobado',
        },
        {
          id: 'stay-invalid-range',
          experienceId: 'exp-cabana-puna',
          experienceTitle: 'Cabaña en la Puna',
          date: '2020-05-15 al 2020-05-10 (5 noches)',
          participants: 1,
          fullName: 'Rango Inválido',
          email: 'invalido@club.com',
          status: 'aprobado',
        },
      ]);

      component.editingExperience.set(lodgingExp);

      expect(component.pastDatesHistory()).toEqual([
        {
          dateKey: '2020-06-01 al 2020-06-02 (1 noche)',
          datePart: '2020-06-01',
          endDatePart: '2020-06-02',
          nightsCount: 1,
          timePart: null,
          participantsCount: 1,
          bookingsCount: 1,
          memberNames: ['Juan Soto'],
        },
        {
          dateKey: '2020-05-10 al 2020-05-13 (3 noches)',
          datePart: '2020-05-10',
          endDatePart: '2020-05-13',
          nightsCount: 3,
          timePart: null,
          participantsCount: 2,
          bookingsCount: 1,
          memberNames: ['Laura Díaz'],
        },
      ]);
    });
  });

  describe('USD price display and catalog/edit loaders', () => {
    it('computes display USD dynamically from priceArs and exchange rate instead of stale 70 USD default', () => {
      mockAdminStore.usdExchangeRate!.set(1000);
      expect(
        component.getDisplayPriceUsd({ priceArs: 10000, priceUsd: 70 }),
      ).toBe(10);

      mockAdminStore.usdExchangeRate!.set(1250);
      expect(
        component.getDisplayPriceUsd({ priceArs: 10000, priceUsd: 70 }),
      ).toBe(8);
    });

    it('renders catalog refresh loader bar when reloading existing list and route loader when resolving edit route', () => {
      mockAdminStore.usdExchangeRate!.set(1000);
      const expSvc = (component as any).experienceService;
      expSvc._experiences.set([
        {
          id: 'exp-caminata',
          slug: 'caminata-cruz',
          title: 'Caminata a la Cruz',
          description: 'Caminata guiada',
          region: 'Valle Central y Ambato',
          difficulty: 'Baja',
          durationDays: 1,
          durationLabel: '3 horas',
          altitudeMeters: 850,
          priceArs: 10000,
          priceUsd: 70,
          maxSpotsPerGroup: 12,
          coverImage: '/assets/images/kayak-club-de-experiencias.jpg',
          galleryImages: [],
          highlights: [],
          included: [],
          status: 'publicada',
          isExclusiveClub: true,
        } as Experience,
      ]);
      expSvc._isLoading.set(true);
      fixture.detectChanges();

      const refreshBar = fixture.nativeElement.querySelector('.catalog-refresh-bar') as HTMLElement | null;
      expect(refreshBar).toBeTruthy();
      expect(refreshBar?.textContent).toContain('Actualizando catálogo de experiencias');

      const usdCell = fixture.nativeElement.querySelector('.usd-label') as HTMLElement | null;
      expect(usdCell?.textContent?.trim()).toBe('o $10 USD');

      component.isResolvingRoute.set(true);
      component.isResolvingEdit.set(true);
      fixture.detectChanges();

      const routeLoader = fixture.nativeElement.querySelector('.route-loading-card') as HTMLElement | null;
      expect(routeLoader).toBeTruthy();
      expect(routeLoader?.textContent).toContain('Cargando editor de experiencia');
    });

    it('should wait for initial remoteLoadPromise before opening cached experience in edit mode and fall back to cache on remote failure', async () => {
      const expSvc = (component as any).experienceService;
      const baseExp: Experience = {
        id: 'exp-sync-1',
        slug: 'caminata-sync',
        title: 'Título Cacheado Viejo',
        description: 'Descripción vieja',
        region: 'Valle Central y Ambato',
        difficulty: 'Baja',
        durationDays: 1,
        durationLabel: '3 horas',
        altitudeMeters: 850,
        priceArs: 10000,
        priceUsd: 10,
        maxSpotsPerGroup: 10,
        coverImage: '/assets/images/kayak-club-de-experiencias.jpg',
        galleryImages: [],
        highlights: [],
        included: [],
        status: 'publicada',
        isExclusiveClub: true,
      };
      expSvc._experiences.set([baseExp]);
      expSvc._hasRemoteExperiences.set(false);

      let resolveRemote!: (ok: boolean) => void;
      expSvc.remoteLoadPromise = new Promise<boolean>((resolve) => {
        resolveRemote = resolve;
      });

      const routeSpy = vi.spyOn((component as any).route.snapshot.paramMap, 'get').mockReturnValue('caminata-sync');
      const updateSpy = vi.spyOn(expSvc, 'updateExperience').mockResolvedValue(undefined);
      const openSpy = vi.spyOn(component, 'openEditModal');

      try {
        const syncPromise = (component as any).syncRouteState('/experiencias/caminata-sync/editar', 'caminata-sync');

        expect(component.isResolvingRoute()).toBe(true);
        expect(openSpy).not.toHaveBeenCalled();

        // Attempting to save while route sync is in flight must be ignored
        component.editTitle.set('Título Cacheado Viejo');
        await component.saveExperience();
        expect(updateSpy).not.toHaveBeenCalled();

        // Remote catalog finishes syncing with updated title
        expSvc._experiences.set([{ ...baseExp, title: 'Título Fresco Remoto', priceArs: 25000 }]);
        expSvc._hasRemoteExperiences.set(true);
        resolveRemote(true);
        await syncPromise;

        expect(component.isResolvingRoute()).toBe(false);
        expect(openSpy).toHaveBeenCalledWith(expect.objectContaining({ title: 'Título Fresco Remoto', priceArs: 25000 }));
        expect(component.editTitle()).toBe('Título Fresco Remoto');

        // Local fallback is preserved if remoteLoadPromise fails
        openSpy.mockClear();
        expSvc._hasRemoteExperiences.set(false);
        expSvc.remoteLoadPromise = Promise.reject(new Error('Network offline'));
        await (component as any).syncRouteState('/experiencias/caminata-sync/editar', 'caminata-sync');

        expect(component.isResolvingRoute()).toBe(false);
        expect(openSpy).toHaveBeenCalledWith(expect.objectContaining({ slug: 'caminata-sync' }));
      } finally {
        routeSpy.mockRestore();
        updateSpy.mockRestore();
        openSpy.mockRestore();
      }
    });
  });
});

