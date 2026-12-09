import { TestBed } from '@angular/core/testing';
import { ProviderStoreService } from './provider-store.service';
import { ExperienceService } from './experience.service';
import { SUPABASE_CLIENT } from '../supabase/supabase.client';
import { BANK_TRANSFER_DESTINATION, ProviderExperience, ProviderUser } from '../models/bank-transfer.model';
import { Experience, ExperienceAlbumPhoto } from '../models/experience.model';

describe('ProviderStoreService - Payment & Proposal Persistence', () => {
  let store: ProviderStoreService;
  let expService: ExperienceService;
  let mockSupabase: any;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('CATAMARCA_SUPABASE_URL', 'https://prod-project.supabase.co');
    localStorage.setItem(
      'CATAMARCA_SUPABASE_ANON_KEY',
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.valid_anon_key_for_tests_123456789',
    );

    mockSupabase = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnThis(),
        insert: vi.fn().mockResolvedValue({ data: [], error: null }),
        upsert: vi.fn().mockResolvedValue({ data: [], error: null }),
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: [], error: null }),
        }),
        in: vi.fn().mockReturnThis(),
        ilike: vi.fn().mockReturnThis(),
        order: vi.fn().mockResolvedValue({ data: [], error: null }),
      }),
      rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
        onAuthStateChange: vi.fn().mockReturnValue({
          data: { subscription: { unsubscribe: vi.fn() } },
        }),
      },
      storage: {
        from: vi.fn().mockReturnValue({
          upload: vi.fn().mockResolvedValue({ data: { path: 'receipts/test.jpg' }, error: null }),
          getPublicUrl: vi.fn().mockReturnValue({ data: { publicUrl: 'https://cdn.test/receipt.jpg' } }),
          createSignedUrl: vi.fn().mockResolvedValue({ data: { signedUrl: 'https://cdn.test/signed.jpg' }, error: null }),
        }),
      },
    };

    TestBed.configureTestingModule({
      providers: [
        ProviderStoreService,
        ExperienceService,
        { provide: SUPABASE_CLIENT, useValue: mockSupabase },
      ],
    });

    store = TestBed.inject(ProviderStoreService);
    expService = TestBed.inject(ExperienceService);
  });

  describe('getPublicPaymentDetails', () => {
    it('should return official club payment destination for official club experiences', () => {
      const clubExp: Partial<ProviderExperience> = {
        slug: 'kayak',
        providerSlug: 'club-de-experiencias',
        providerName: 'Club de Experiencias',
        providerEmail: 'admin@experiencias.club',
      };

      const payment = store.getPublicPaymentDetails(clubExp as ProviderExperience);

      expect(payment.isOfficialClub).toBe(true);
      expect(payment.cbu).toBe('EXPERIENCIAS.CLUB.MP');
    });

    it('should return fallback club destination and hide private identifiers for anonymous visitors on third-party experiences', () => {
      vi.spyOn(expService, 'hasPrivilegedSession').mockReturnValue(false);

      const thirdPartyExp: Partial<ProviderExperience> = {
        slug: 'cabalgata-alturas',
        providerSlug: 'guia-pedro',
        providerName: 'Pedro Guía',
        providerEmail: 'pedro@andes.com',
        providerCbuAlias: 'PEDRO.PRIVADO.MP',
        providerCuitDni: '20-11223344-5',
        providerBankName: 'Banco Privado',
      };

      const payment = store.getPublicPaymentDetails(thirdPartyExp as ProviderExperience);

      expect(payment.isOfficialClub).toBe(true);
      expect(payment.cbu).toBe(BANK_TRANSFER_DESTINATION.cbu);
      expect(payment.cbu).not.toBe('PEDRO.PRIVADO.MP');
      expect(payment.taxId).toBe(BANK_TRANSFER_DESTINATION.taxId);
      expect(payment.taxId).not.toBe('20-11223344-5');
    });

    it('should expose provider settlement destination when session is privileged', () => {
      vi.spyOn(expService, 'hasPrivilegedSession').mockReturnValue(true);

      const thirdPartyExp: Partial<ProviderExperience> = {
        slug: 'cabalgata-alturas',
        providerSlug: 'guia-pedro',
        providerName: 'Pedro Guía',
        providerEmail: 'pedro@andes.com',
        providerCbuAlias: 'PEDRO.PRIVADO.MP',
        providerCuitDni: '20-11223344-5',
        providerBankName: 'Banco Privado',
      };

      const payment = store.getPublicPaymentDetails(thirdPartyExp as ProviderExperience);

      expect(payment.isOfficialClub).toBe(false);
      expect(payment.cbu).toBe('PEDRO.PRIVADO.MP');
      expect(payment.taxId).toBe('20-11223344-5');
      expect(payment.entity).toBe('Banco Privado');
    });
  });

  describe('TransferSubmission status handling in submitTransfer and loadStoredSubmissions', () => {
    it('should assign pendiente status to newly created transfer payments', async () => {
      const exp: Partial<ProviderExperience> = {
        id: 'exp-kayak-test',
        slug: 'kayak-en-el-jumeal',
        title: 'Kayak en El Jumeal',
        status: 'publicada',
        priceArs: 15000,
        dates: ['2026-11-20'],
        capacityPerDate: 10,
      };
      (store as any)._experiences.set([exp]);

      const file = new File(['dummy-content'], 'comprobante.jpg', { type: 'image/jpeg' });
      const sub = await store.submitTransfer({
        experienceId: 'exp-kayak-test',
        date: '2026-11-20',
        participants: 1,
        fullName: 'Juan Pérez',
        email: 'juan@test.com',
        dni: '38123456',
        phone: '+5493834112233',
        receiptFile: file,
      });

      expect(sub.status).toBe('pendiente');
    });

    it('should throw and reject transfer when submit_experience_transfer RPC returns invalid_date status', async () => {
      const exp: Partial<ProviderExperience> = {
        id: 'exp-kayak-test-date',
        slug: 'kayak-en-el-jumeal',
        title: 'Kayak en El Jumeal',
        status: 'publicada',
        priceArs: 15000,
        dates: ['2026-11-20'],
        capacityPerDate: 10,
      };
      (store as any)._experiences.set([exp]);
      mockSupabase.rpc.mockResolvedValueOnce({
        data: { status: 'invalid_date', message: 'La fecha seleccionada no está disponible.' },
        error: null,
      });

      const file = new File(['dummy-content'], 'comprobante.jpg', { type: 'image/jpeg' });
      await expect(
        store.submitTransfer({
          experienceId: 'exp-kayak-test-date',
          date: '2026-11-20',
          participants: 1,
          fullName: 'Juan Pérez',
          email: 'juan@test.com',
          dni: '38123456',
          phone: '+5493834112233',
          receiptFile: file,
        }),
      ).rejects.toThrow('La fecha elegida no está disponible.');

      expect(store.submissions().length).toBe(0);
    });

    it('should fallback to direct insert when RPC returns invalid_date for coordination date variants', async () => {
      let insertedPayload: any = null;
      mockSupabase.from = vi.fn((table: string) => {
        if (table === 'pagos_transferencias') {
          return {
            insert: vi.fn((payload: any) => {
              insertedPayload = payload;
              return Promise.resolve({ error: null });
            }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        };
      });

      const exp: Partial<ProviderExperience> = {
        id: 'exp-fallback-coord',
        slug: 'exp-fallback-coord',
        title: 'Exp Fallback Coord',
        status: 'publicada',
        priceArs: 20000,
        dates: ['2020-01-01'], // Past date, but not blocked
        datesOnRequest: false,
        blockBookingWithoutDates: false,
        capacityPerDate: 10,
        pricingPacks: [
          {
            id: 'pack-wkd',
            label: 'Promo Días Hábiles',
            seats: 1,
            totalPriceArs: 20000,
            active: true,
            validWeekdays: [1, 2, 3, 4, 5],
          },
        ],
      };
      (store as any)._experiences.set([exp]);
      mockSupabase.rpc.mockResolvedValueOnce({
        data: { status: 'invalid_date', message: 'La fecha seleccionada no está disponible.' },
        error: null,
      });

      const file = new File(['dummy-content'], 'comprobante.jpg', { type: 'image/jpeg' });
      const sub = await store.submitTransfer({
        experienceId: 'exp-fallback-coord',
        date: 'A coordinar (Lunes a Viernes)',
        participants: 1,
        pricingPackId: 'pack-wkd',
        fullName: 'Juan Pérez',
        email: 'juan@test.com',
        dni: '38123456',
        phone: '+5493834112233',
        receiptFile: file,
      });

      expect(sub.status).toBe('pendiente');
      expect(insertedPayload).toBeDefined();
      expect(insertedPayload.selected_date).toBe('A coordinar (Lunes a Viernes)');
    });

    it('should reject coordination date when experience has no upcoming dates and blockBookingWithoutDates is true', async () => {
      const exp: Partial<ProviderExperience> = {
        id: 'exp-blocked-no-upcoming',
        slug: 'exp-blocked-no-upcoming',
        title: 'Exp Blocked No Upcoming',
        status: 'publicada',
        priceArs: 25000,
        dates: ['2020-01-01'], // Past date, no upcoming dates
        datesOnRequest: false,
        blockBookingWithoutDates: true,
        capacityPerDate: 10,
      };
      (store as any)._experiences.set([exp]);

      const rpcSpy = mockSupabase.rpc;
      rpcSpy.mockClear();

      const file = new File(['dummy'], 'rec.jpg', { type: 'image/jpeg' });
      await expect(
        store.submitTransfer({
          experienceId: 'exp-blocked-no-upcoming',
          date: 'A coordinar',
          participants: 1,
          fullName: 'Juan Pérez',
          email: 'juan@test.com',
          dni: '38123456',
          phone: '+5493834112233',
          receiptFile: file,
        }),
      ).rejects.toThrow('La modalidad a coordinar no está disponible para esta experiencia.');

      expect(rpcSpy).not.toHaveBeenCalled();
    });

    it('should allow weekday-restricted pricing packs when dates are empty and date is generic A coordinar', async () => {
      const exp: Partial<ProviderExperience> = {
        id: 'exp-pack-test',
        slug: 'exp-pack-test',
        title: 'Exp Pack Test',
        status: 'publicada',
        priceArs: 20000,
        dates: [],
        datesOnRequest: true,
        capacityPerDate: 10,
        pricingPacks: [
          {
            id: 'pack-weekday',
            label: 'Promo Días Hábiles',
            seats: 2,
            totalPriceArs: 30000,
            active: true,
            validWeekdays: [1, 2, 3, 4, 5],
          },
        ],
      };
      (store as any)._experiences.set([exp]);

      const file = new File(['dummy'], 'rec.jpg', { type: 'image/jpeg' });
      const sub = await store.submitTransfer({
        experienceId: 'exp-pack-test',
        date: 'A coordinar',
        participants: 2,
        pricingPackId: 'pack-weekday',
        fullName: 'Juan Pérez',
        email: 'juan@test.com',
        dni: '38123456',
        phone: '+5493834112233',
        receiptFile: file,
      });

      expect(sub.status).toBe('pendiente');
    });

    it('should reject weekday-restricted pricing packs when coordination date specifies weekends', async () => {
      const exp: Partial<ProviderExperience> = {
        id: 'exp-pack-test-2',
        slug: 'exp-pack-test-2',
        title: 'Exp Pack Test 2',
        status: 'publicada',
        priceArs: 20000,
        dates: [],
        datesOnRequest: true,
        capacityPerDate: 10,
        pricingPacks: [
          {
            id: 'pack-weekday',
            label: 'Promo Días Hábiles',
            seats: 2,
            totalPriceArs: 30000,
            active: true,
            validWeekdays: [1, 2, 3, 4, 5],
          },
        ],
      };
      (store as any)._experiences.set([exp]);

      const file = new File(['dummy'], 'rec.jpg', { type: 'image/jpeg' });
      await expect(
        store.submitTransfer({
          experienceId: 'exp-pack-test-2',
          date: 'A coordinar (Fines de semana y feriados)',
          participants: 2,
          pricingPackId: 'pack-weekday',
          fullName: 'Juan Pérez',
          email: 'juan@test.com',
          dni: '38123456',
          phone: '+5493834112233',
          receiptFile: file,
        }),
      ).rejects.toThrow('El pack promocional seleccionado no es válido para esta fecha o cantidad de cupos.');
    });

    it('should preserve pendiente, aprobado, and rechazado statuses on loadStoredSubmissions without promoting unreviewed receipts', () => {
      const stored = [
        { id: 'sub-p1', amountArs: 10000, status: 'pendiente' },
        { id: 'sub-a1', amountArs: 20000, status: 'aprobado' },
        { id: 'sub-r1', amountArs: 30000, status: 'rechazado' },
        { id: 'sub-u1', amountArs: 40000, status: 'otro_o_vacio' },
      ];
      localStorage.setItem('catamarca_provider_submissions_v5', JSON.stringify(stored));

      const loaded = (store as any).loadStoredSubmissions();

      expect(loaded.find((s: any) => s.id === 'sub-p1')?.status).toBe('pendiente');
      expect(loaded.find((s: any) => s.id === 'sub-a1')?.status).toBe('aprobado');
      expect(loaded.find((s: any) => s.id === 'sub-r1')?.status).toBe('rechazado');
      expect(loaded.find((s: any) => s.id === 'sub-u1')?.status).toBe('pendiente');
    });

    it('should calculate confirmedRevenue using only approved submissions in providerStats', () => {
      const mockExp: Partial<ProviderExperience> = {
        id: 'exp-stats-1',
        providerId: 'prov-current',
        status: 'publicada',
      };
      (store as any)._experiences.set([mockExp]);
      (store as any)._currentProvider.set({ id: 'prov-current', email: 'prov@test.com' });

      (store as any)._submissions.set([
        { id: 'sub-1', experienceId: 'exp-stats-1', amountArs: 10000, participants: 2, status: 'aprobado', submittedAt: '2026-11-08T00:00:00.000Z' },
        { id: 'sub-2', experienceId: 'exp-stats-1', amountArs: 15000, participants: 3, status: 'pendiente', submittedAt: '2026-11-08T00:00:00.000Z' },
        { id: 'sub-3', experienceId: 'exp-stats-1', amountArs: 20000, participants: 4, status: 'rechazado', submittedAt: '2026-11-08T00:00:00.000Z' },
      ]);

      const stats = store.providerStats();
      expect(stats.confirmedRevenue).toBe(10000);
      expect(stats.pendingRevenue).toBe(15000);
      expect(stats.totalEnrolled).toBe(2);
      expect(stats.pendingReceiptsCount).toBe(1);
    });
  });

  describe('submitExperienceRequest - banking isolation', () => {
    it('should not persist private banking identifiers into public experiencias row', async () => {
      let insertedExpPayload: any = null;
      let prestadoresUpdatePayload: any = null;

      mockSupabase.from = vi.fn((table: string) => {
        if (table === 'experiencias') {
          return {
            upsert: vi.fn((payload: any) => {
              insertedExpPayload = payload;
              return Promise.resolve({ error: null });
            }),
          };
        }
        if (table === 'prestadores') {
          return {
            update: vi.fn((payload: any) => {
              prestadoresUpdatePayload = payload;
              return {
                eq: vi.fn().mockReturnValue({
                  select: vi.fn().mockResolvedValue({ data: [{ email: 'test@provider.com' }], error: null }),
                  then: (resolve: any) => resolve({ data: [{ email: 'test@provider.com' }], error: null }),
                }),
              };
            }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
        };
      });

      await store.submitExperienceRequest({
        providerId: 'prov-test',
        providerName: 'Test Provider',
        providerAgency: 'Agency Test',
        providerEmail: 'test@provider.com',
        providerPhone: '+5493834112233',
        providerCbuAlias: 'ALIAS.ISOLATED.MP',
        providerCuitDni: '20-99887766-5',
        providerBankName: 'Private Bank',
        title: 'Travesía Protegida',
        kicker: 'EXPERIENCIA',
        subheading: 'Subheading',
        region: 'Puna y Salares',
        difficulty: 'Baja',
        duration: '3 horas',
        capacity: 10,
        season: 'Todo el año',
        dates: '2026-12-01',
        priceArs: 50000,
        itinerary: 'Itinerario',
        meetingPoint: 'Punto',
        includedServices: 'Servicios',
        participantRequirements: 'Requisitos',
      });

      expect(insertedExpPayload).toBeDefined();
      expect(insertedExpPayload.provider_cbu_alias).toBeUndefined();
      expect(insertedExpPayload.provider_cuit_dni).toBeUndefined();
      expect(insertedExpPayload.provider_bank_name).toBeUndefined();

      expect(prestadoresUpdatePayload).toBeDefined();
      expect(prestadoresUpdatePayload.cbu_alias).toBe('ALIAS.ISOLATED.MP');
      expect(prestadoresUpdatePayload.cuit_dni).toBe('20-99887766-5');
      expect(prestadoresUpdatePayload.bank_name).toBe('Private Bank');
    });

    it('should copy booking flags into proposal notes and preserve them through approval', async () => {
      let insertedExpPayload: any = null;
      let createdExpCatalog: any = null;

      vi.spyOn(expService, 'createExperience').mockImplementation(async (exp: any) => {
        createdExpCatalog = exp;
      });

      mockSupabase.from = vi.fn((table: string) => {
        if (table === 'experiencias') {
          return {
            upsert: vi.fn((payload: any) => {
              insertedExpPayload = payload;
              return Promise.resolve({ error: null });
            }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        };
      });

      const req = await store.submitExperienceRequest({
        providerId: 'prov-booking-flags',
        providerName: 'Booking Flags Provider',
        providerAgency: 'Agency Flags',
        providerEmail: 'flags@provider.com',
        title: 'Travesía Sin Fechas',
        kicker: 'EXPERIENCIA',
        subheading: 'Subheading',
        region: 'Puna y Salares',
        difficulty: 'Baja',
        duration: '3 horas',
        capacity: 10,
        season: 'Todo el año',
        dates: 'A coordinar',
        datesOnRequest: false,
        blockBookingWithoutDates: true,
        priceArs: 50000,
        itinerary: 'Itinerario',
        meetingPoint: 'Punto',
        includedServices: 'Servicios',
        participantRequirements: 'Requisitos',
      });

      expect(insertedExpPayload).toBeDefined();
      const parsedNotes = JSON.parse(insertedExpPayload.notes);
      expect(parsedNotes.block_booking_without_dates).toBe(true);
      expect(parsedNotes.dates_on_request).toBe(false);

      const approved = await store.approveExperienceRequest(req.id);
      expect(approved).toBe(true);
      expect(createdExpCatalog).toBeDefined();
      expect(createdExpCatalog.blockBookingWithoutDates).toBe(true);
      expect(createdExpCatalog.datesOnRequest).toBe(false);
      const approvedParsedNotes = JSON.parse(createdExpCatalog.notes);
      expect(approvedParsedNotes.block_booking_without_dates).toBe(true);
      expect(approvedParsedNotes.dates_on_request).toBe(false);
    });

    it('should forward blockBookingWithoutDates and datesOnRequest in saveExperienceChanges for live experience and proposal branch', async () => {
      let updatedCatalogPayload: any = null;
      vi.spyOn(expService, 'getExperienceById').mockImplementation((id: string) => {
        if (id === 'exp-live-flags') {
          return {
            id: 'exp-live-flags',
            slug: 'exp-live-flags',
            title: 'Live Flags',
            category: 'expediciones',
            dates: [],
            priceArs: 10000,
          } as any;
        }
        return undefined;
      });
      vi.spyOn(expService, 'updateExperience').mockImplementation(async (payload: any) => {
        updatedCatalogPayload = payload;
      });

      // 1. Live experience branch
      await store.saveExperienceChanges('exp-live-flags', {
        title: 'Live Flags Updated',
        datesOnRequest: false,
        blockBookingWithoutDates: true,
      });

      expect(updatedCatalogPayload).toBeDefined();
      expect(updatedCatalogPayload.id).toBe('exp-live-flags');
      expect(updatedCatalogPayload.datesOnRequest).toBe(false);
      expect(updatedCatalogPayload.blockBookingWithoutDates).toBe(true);

      // 2. Proposal-only branch
      let updatedProposalPayload: any = null;
      mockSupabase.from = vi.fn((table: string) => {
        if (table === 'experiencias') {
          return {
            update: vi.fn((payload: any) => {
              updatedProposalPayload = payload;
              return {
                eq: vi.fn().mockReturnValue({
                  select: vi.fn().mockResolvedValue({ data: [{ id: 'req-prop-flags' }], error: null }),
                }),
              };
            }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        };
      });

      // Populate an experience request in store
      (store as any)._experienceRequests.set([
        {
          id: 'req-prop-flags',
          slug: 'req-prop-flags',
          title: 'Proposal Flags',
          subheading: 'Sub',
          category: 'expediciones',
          region: 'Puna',
          difficulty: 'Baja',
          duration: '2h',
          altitude: '1000m',
          priceArs: 20000,
          capacity: 8,
          dates: 'A coordinar',
          coverImage: 'img.jpg',
          datesOnRequest: true,
          blockBookingWithoutDates: false,
          notes: JSON.stringify({ initial_slug: 'req-prop-flags' }),
          status: 'pendiente',
        },
      ]);

      await store.saveExperienceChanges('req-prop-flags', {
        datesOnRequest: false,
        blockBookingWithoutDates: true,
      });

      expect(updatedProposalPayload).toBeDefined();
      expect(updatedProposalPayload.notes).toBeDefined();
      const parsedPropNotes = JSON.parse(updatedProposalPayload.notes);
      expect(parsedPropNotes.dates_on_request).toBe(false);
      expect(parsedPropNotes.block_booking_without_dates).toBe(true);
      expect(parsedPropNotes.initial_slug).toBe('req-prop-flags');
    });

    it('should read banking fields from prestadores table during approval flow', async () => {
      let createdExpCatalog: any = null;
      vi.spyOn(expService, 'createExperience').mockImplementation(async (exp: any) => {
        createdExpCatalog = exp;
      });

      mockSupabase.from = vi.fn((table: string) => {
        if (table === 'prestadores') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    cbu_alias: 'PRESTADORES.BANK.ALIAS',
                    cuit_dni: '20-12345678-9',
                    bank_name: 'Banco Prestadores',
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'experiencias') {
          return {
            upsert: vi.fn().mockResolvedValue({ error: null }),
            update: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ error: null }),
            }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
        };
      });

      // Submit proposal first (in memory requests list)
      const req = await store.submitExperienceRequest({
        providerId: 'prov-approval-test',
        providerName: 'Approval Test',
        providerAgency: 'Agency Approval',
        providerEmail: 'approval@provider.com',
        providerPhone: '+5493834999999',
        title: 'Travesía Aprobación',
        kicker: 'EXPERIENCIA',
        subheading: 'Subheading',
        region: 'Valle Central',
        difficulty: 'Baja',
        duration: '2 horas',
        capacity: 8,
        season: 'Todo el año',
        dates: '2026-11-20',
        priceArs: 40000,
        itinerary: 'Itinerario',
        meetingPoint: 'Punto',
        includedServices: 'Servicios',
        participantRequirements: 'Requisitos',
      });

      const ok = await store.approveExperienceRequest(req.id);
      expect(ok).toBe(true);
      expect(createdExpCatalog).toBeDefined();
      expect(req.slug).toBeDefined();
      expect(createdExpCatalog.slug).toBe(req.slug);
      expect(createdExpCatalog.publicUrl).toBe(`https://experiencias.club/experiencias/${req.slug}`);
      expect(createdExpCatalog.providerCbuAlias).toBe('PRESTADORES.BANK.ALIAS');
      expect(createdExpCatalog.providerCuitDni).toBe('20-12345678-9');
      expect(createdExpCatalog.providerBankName).toBe('Banco Prestadores');
    });

    it('should generate a slug with stable id suffix and fallback for empty titles', async () => {
      let insertedExpPayload: any = null;
      mockSupabase.from = vi.fn((table: string) => {
        if (table === 'experiencias') {
          return {
            upsert: vi.fn((payload: any) => {
              insertedExpPayload = payload;
              return Promise.resolve({ error: null });
            }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
        };
      });

      const req = await store.submitExperienceRequest({
        providerId: 'prov-slug-test',
        providerName: 'Slug Test',
        providerAgency: 'Agency',
        providerEmail: 'slug@provider.com',
        title: '!!! ??? ---',
        kicker: 'EXPERIENCIA',
        subheading: 'Subheading',
        region: 'Valle Central',
        difficulty: 'Baja',
        duration: '2 horas',
        capacity: 8,
        season: 'Todo el año',
        dates: '2026-11-20',
        priceArs: 40000,
        itinerary: 'Itinerario',
        meetingPoint: 'Punto',
        includedServices: 'Servicios',
        participantRequirements: 'Requisitos',
      });

      expect(req.slug).toBeDefined();
      expect(req.slug).toMatch(/^experiencia-[a-z0-9]+$/);
      expect(insertedExpPayload.slug).toBe(req.slug);
    });

    it('should use stored slug and custom publicUrl in approveExperienceRequest', async () => {
      let createdExpCatalog: any = null;
      vi.spyOn(expService, 'createExperience').mockImplementation(async (exp: any) => {
        createdExpCatalog = exp;
      });

      const req = await store.submitExperienceRequest({
        providerId: 'prov-stored-slug',
        providerName: 'Stored Slug',
        providerAgency: 'Agency',
        providerEmail: 'stored@provider.com',
        title: 'Travesía Especial',
        kicker: 'EXPERIENCIA',
        subheading: 'Subheading',
        region: 'Valle Central',
        difficulty: 'Baja',
        duration: '2 horas',
        capacity: 8,
        season: 'Todo el año',
        dates: '2026-11-20',
        priceArs: 40000,
        itinerary: 'Itinerario',
        meetingPoint: 'Punto',
        includedServices: 'Servicios',
        participantRequirements: 'Requisitos',
      });

      expect(req.slug).toBeDefined();
      const customUrl = 'https://external-partner.com/experiences/custom-url-test';
      const ok = await store.approveExperienceRequest(req.id, customUrl);
      expect(ok).toBe(true);
      expect(createdExpCatalog.slug).toBe(req.slug);
      expect(createdExpCatalog.publicUrl).toBe(customUrl);
    });

    it('should build internal publicUrl from routePrefix and final generatedSlug when supplied URL is internal or conflicting', async () => {
      const existingCatalogExp = {
        id: 'exp-different-id',
        slug: 'travesia-conflict',
        title: 'Travesía Existente',
        status: 'publicada',
      } as any;
      vi.spyOn(expService, 'experiences').mockReturnValue([existingCatalogExp]);
      let createdExpCatalog: any = null;
      vi.spyOn(expService, 'createExperience').mockImplementation(async (exp: any) => {
        createdExpCatalog = exp;
      });

      const req = await store.submitExperienceRequest({
        providerId: 'prov-col-test',
        providerName: 'Col Test',
        providerAgency: 'Agency',
        providerEmail: 'col@provider.com',
        title: 'Travesía Conflict',
        slug: 'travesia-conflict',
        kicker: 'EXPERIENCIA',
        subheading: 'Subheading',
        region: 'Valle Central',
        difficulty: 'Baja',
        duration: '2 horas',
        capacity: 8,
        season: 'Todo el año',
        dates: '2026-11-20',
        priceArs: 40000,
        itinerary: 'Itinerario',
        meetingPoint: 'Punto',
        includedServices: 'Servicios',
        participantRequirements: 'Requisitos',
      } as any);

      // Supplied public URL has conflicting original slug 'travesia-conflict'
      const conflictingUrl = 'https://experiencias.club/experiencias/travesia-conflict';
      const ok = await store.approveExperienceRequest(req.id, conflictingUrl);
      expect(ok).toBe(true);
      expect(createdExpCatalog.slug).toBe('travesia-conflict-2');
      // Must build from final generatedSlug, not retain the conflicting supplied URL
      expect(createdExpCatalog.publicUrl).toBe('https://experiencias.club/experiencias/travesia-conflict-2');
    });

    it('should not treat matching slug as identity in approveExperienceRequest and should suffix collision', async () => {
      const existingCatalogExp = {
        id: 'exp-different-id',
        slug: 'travesia-conflict',
        title: 'Travesía Existente',
        status: 'publicada',
      } as any;
      vi.spyOn(expService, 'experiences').mockReturnValue([existingCatalogExp]);
      let createdExpCatalog: any = null;
      vi.spyOn(expService, 'createExperience').mockImplementation(async (exp: any) => {
        createdExpCatalog = exp;
      });

      const req = await store.submitExperienceRequest({
        providerId: 'prov-new',
        providerName: 'New Provider',
        providerAgency: 'Agency',
        providerEmail: 'new@provider.com',
        title: 'Travesía Conflicto',
        slug: 'travesia-conflict',
        kicker: 'EXPERIENCIA',
        subheading: 'Subheading',
        region: 'Valle Central',
        difficulty: 'Baja',
        duration: '2 horas',
        capacity: 8,
        season: 'Todo el año',
        dates: '2026-11-20',
        priceArs: 40000,
        itinerary: 'Itinerario',
        meetingPoint: 'Punto',
        includedServices: 'Servicios',
        participantRequirements: 'Requisitos',
      } as any);

      const ok = await store.approveExperienceRequest(req.id);
      expect(ok).toBe(true);
      expect(createdExpCatalog).toBeDefined();
      expect(createdExpCatalog.id).not.toBe('exp-different-id');
      expect(createdExpCatalog.slug).toBe('travesia-conflict-2');
    });

    it('should reserve other experiences historical initialSlug and slugAliases against reuse upon approval', async () => {
      const existingCatalogExp = {
        id: 'exp-different-id',
        slug: 'travesia-renamed',
        initialSlug: 'travesia-historica',
        slugAliases: ['travesia-alias-viejo'],
        title: 'Travesía Existente',
        status: 'publicada',
      } as any;
      vi.spyOn(expService, 'experiences').mockReturnValue([existingCatalogExp]);
      let createdExpCatalog: any = null;
      vi.spyOn(expService, 'createExperience').mockImplementation(async (exp: any) => {
        createdExpCatalog = exp;
      });

      // 1. Propuesta con slug que colisiona con el initialSlug de otra experiencia
      const req1 = await store.submitExperienceRequest({
        providerId: 'prov-new',
        providerName: 'New Provider',
        providerAgency: 'Agency',
        providerEmail: 'new@provider.com',
        title: 'Travesía Histórica',
        slug: 'travesia-historica',
        kicker: 'EXPERIENCIA',
        subheading: 'Subheading',
        region: 'Valle Central',
        difficulty: 'Baja',
        duration: '2 horas',
        capacity: 8,
        season: 'Todo el año',
        dates: '2026-11-20',
        priceArs: 40000,
        itinerary: 'Itinerario',
        meetingPoint: 'Punto',
        includedServices: 'Servicios',
        participantRequirements: 'Requisitos',
      } as any);

      const ok1 = await store.approveExperienceRequest(req1.id);
      expect(ok1).toBe(true);
      expect(createdExpCatalog).toBeDefined();
      expect(createdExpCatalog.slug).toBe('travesia-historica-2');

      // 2. Propuesta con slug que colisiona con un slugAlias de otra experiencia
      const req2 = await store.submitExperienceRequest({
        providerId: 'prov-new',
        providerName: 'New Provider',
        providerAgency: 'Agency',
        providerEmail: 'new@provider.com',
        title: 'Travesía Alias Viejo',
        slug: 'travesia-alias-viejo',
        kicker: 'EXPERIENCIA',
        subheading: 'Subheading',
        region: 'Valle Central',
        difficulty: 'Baja',
        duration: '2 horas',
        capacity: 8,
        season: 'Todo el año',
        dates: '2026-11-20',
        priceArs: 40000,
        itinerary: 'Itinerario',
        meetingPoint: 'Punto',
        includedServices: 'Servicios',
        participantRequirements: 'Requisitos',
      } as any);

      const ok2 = await store.approveExperienceRequest(req2.id);
      expect(ok2).toBe(true);
      expect(createdExpCatalog).toBeDefined();
      expect(createdExpCatalog.slug).toBe('travesia-alias-viejo-2');
    });

    it('should reuse existing experience by same ID in approveExperienceRequest', async () => {
      const reqId = 'req-same-id-test';
      const existingCatalogExp = {
        id: reqId,
        slug: 'travesia-existing-id',
        title: 'Travesía Existente Mismo ID',
        status: 'pendiente',
      } as any;
      vi.spyOn(expService, 'experiences').mockReturnValue([existingCatalogExp]);
      let updatedExpCatalog: any = null;
      vi.spyOn(expService, 'updateExperience').mockImplementation(async (exp: any) => {
        updatedExpCatalog = exp;
      });

      (store as any)._experienceRequests.update((list: any) => [
        {
          id: reqId,
          slug: 'travesia-existing-id',
          title: 'Travesía Existente Mismo ID',
          providerEmail: 'same@provider.com',
          status: 'pendiente',
          createdAt: new Date().toISOString(),
          difficulty: 'Baja',
          duration: '2 horas',
          priceArs: 40000,
          capacity: 8,
          dates: '2026-11-20',
          subheading: 'Desc',
        },
        ...list,
      ]);

      const ok = await store.approveExperienceRequest(reqId);
      expect(ok).toBe(true);
      expect(updatedExpCatalog).toBeDefined();
      expect(updatedExpCatalog.id).toBe(reqId);
      expect(updatedExpCatalog.slug).toBe('travesia-existing-id');
    });

    it('should take non-update createExperience path when matchedExistingExp is only in provider store and not in ExperienceService', async () => {
      const reqId = 'req-provider-store-only';
      const providerStoreExp = {
        id: reqId,
        slug: 'req-provider-store-only-slug',
        title: 'Solo en Provider Store',
        status: 'pendiente',
      } as any;
      (store as any)._experiences.set([providerStoreExp]);
      vi.spyOn(expService, 'experiences').mockReturnValue([]);

      const updateSpy = vi.spyOn(expService, 'updateExperience');
      let createdExp: any = null;
      const createSpy = vi.spyOn(expService, 'createExperience').mockImplementation(async (exp: any) => {
        createdExp = exp;
      });

      (store as any)._experienceRequests.update((list: any) => [
        {
          id: reqId,
          slug: 'req-provider-store-only-slug',
          title: 'Solo en Provider Store',
          providerEmail: 'prov@test.com',
          status: 'pendiente',
          createdAt: new Date().toISOString(),
          difficulty: 'Baja',
          duration: '2 horas',
          priceArs: 40000,
          capacity: 8,
          dates: '2026-11-20',
          subheading: 'Desc',
        },
        ...list,
      ]);

      const ok = await store.approveExperienceRequest(reqId);
      expect(ok).toBe(true);
      expect(updateSpy).not.toHaveBeenCalled();
      expect(createSpy).toHaveBeenCalled();
      expect(createdExp).toBeDefined();
      expect(createdExp.id).toBe(reqId);
      expect(createdExp.status).toBe('publicada');
    });

    it('should rollback local state, save requests, and return false when expService.updateExperience fails during rejection', async () => {
      const testExp = {
        id: 'req-fail-test',
        slug: 'req-fail-test-slug',
        title: 'Fallo Rechazo',
        status: 'pendiente' as const,
      } as any;
      vi.spyOn(expService, 'experiences').mockReturnValue([testExp]);
      vi.spyOn(expService, 'updateExperience').mockRejectedValue(new Error('Remote update error'));

      const saveSpy = vi.spyOn(store as any, 'saveRequests');

      const req = await store.submitExperienceRequest({
        providerId: 'prov-fail-test',
        providerName: 'Fail Test',
        providerAgency: 'Agency',
        providerEmail: 'fail@provider.com',
        title: 'Fallo Rechazo',
        kicker: 'EXPERIENCIA',
        subheading: 'Subheading',
        region: 'Valle Central',
        difficulty: 'Baja',
        duration: '2 horas',
        capacity: 8,
        season: 'Todo el año',
        dates: '2026-11-20',
        priceArs: 40000,
        itinerary: 'Itinerario',
        meetingPoint: 'Punto',
        includedServices: 'Servicios',
        participantRequirements: 'Requisitos',
      });

      (store as any)._experienceRequests.update((list: any[]) =>
        list.map((r) => (r.id === req.id ? { ...r, id: 'req-fail-test', status: 'pendiente' } : r)),
      );

      const result = await store.rejectExperienceRequest('req-fail-test');

      expect(result).toBe(false);
      const restored = store.experienceRequests().find((r) => r.id === 'req-fail-test');
      expect(restored?.status).toBe('pendiente');
      expect(saveSpy).toHaveBeenCalled();
    });

    it('should update existing remote row and reload instead of calling createExperience when remoteRow exists', async () => {
      let updatedPayload: any = null;
      let updatedId: string | null = null;

      mockSupabase.from = vi.fn((table: string) => {
        if (table === 'experiencias') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn((_field: string, val: any) => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: val, slug: 'remote-slug-test', status: 'pendiente' },
                  error: null,
                }),
              })),
            })),
            update: vi.fn((payload: any) => ({
              eq: vi.fn((_field: string, val: any) => {
                updatedPayload = payload;
                updatedId = val;
                return Promise.resolve({ data: [], error: null });
              }),
            })),
            upsert: vi.fn().mockResolvedValue({ error: null }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
        };
      });

      const createSpy = vi.spyOn(expService, 'createExperience').mockResolvedValue(undefined);
      const reloadSpy = vi.spyOn(expService, 'reloadFromSupabase').mockResolvedValue(true);

      const req = await store.submitExperienceRequest({
        providerId: 'prov-remote-test',
        providerName: 'Remote Test',
        providerAgency: 'Agency',
        providerEmail: 'remote@provider.com',
        title: 'Travesía Remota',
        kicker: 'EXPERIENCIA',
        subheading: 'Subheading',
        region: 'Valle Central',
        difficulty: 'Baja',
        duration: '2 horas',
        capacity: 8,
        season: 'Todo el año',
        dates: '2026-11-20',
        priceArs: 40000,
        itinerary: 'Itinerario',
        meetingPoint: 'Punto',
        includedServices: 'Servicios',
        participantRequirements: 'Requisitos',
      });

      const ok = await store.approveExperienceRequest(
        req.id,
        'https://experiencias.club/experiencias/custom-remote',
        ['2026-12-01'],
      );
      expect(ok).toBe(true);
      expect(createSpy).not.toHaveBeenCalled();
      expect(reloadSpy).toHaveBeenCalled();
      expect(updatedId).toBe(req.id);
      expect(updatedPayload).toBeDefined();
      expect(updatedPayload.status).toBe('publicada');
      expect(updatedPayload.slug).toBe(req.slug);
      expect(updatedPayload.public_url).toBe(`https://experiencias.club/experiencias/${req.slug}`);
      expect(updatedPayload.dates).toEqual(['2026-12-01']);
    });

    it('should parse initialSlug and slugAliases from row.notes in loadProposalsFromSupabase and preserve original initial_slug upon approval of remote-only row', async () => {
      const remoteProposalRow = {
        id: 'remote-prop-123',
        title: 'Travesía Volcánica',
        slug: 'travesia-volcanica-nueva',
        provider_id: 'prov-remote-1',
        provider_name: 'Guía Remoto',
        provider_agency: 'Volcanes SA',
        provider_email: 'guia@volcanes.com',
        status: 'pendiente',
        notes: JSON.stringify({
          initial_slug: 'travesia-volcanica-original',
          slug_aliases: ['alias-volcanica-antigua'],
          text: 'Notas del prestador',
        }),
      };

      let updatedId: string | undefined;
      let updatedPayload: any = null;

      mockSupabase.from.mockImplementation((table: string) => {
        if (table === 'experiencias') {
          return {
            select: vi.fn().mockImplementation((fields?: string) => {
              if (fields && fields.includes('status') && !fields.includes('*')) {
                return {
                  eq: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockResolvedValue({ data: remoteProposalRow, error: null }),
                  }),
                };
              }
              return {
                in: vi.fn().mockReturnValue({
                  order: vi.fn().mockResolvedValue({ data: [remoteProposalRow], error: null }),
                  ilike: vi.fn().mockReturnValue({
                    order: vi.fn().mockResolvedValue({ data: [remoteProposalRow], error: null }),
                  }),
                }),
                order: vi.fn().mockResolvedValue({ data: [remoteProposalRow], error: null }),
                eq: vi.fn().mockReturnValue({
                  order: vi.fn().mockResolvedValue({ data: [remoteProposalRow], error: null }),
                }),
              };
            }),
            update: vi.fn().mockImplementation((payload: any) => ({
              eq: vi.fn().mockImplementation((_col: string, val: string) => {
                updatedId = val;
                updatedPayload = payload;
                return Promise.resolve({ error: null });
              }),
            })),
          };
        }
        if (table === 'prestadores') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
              }),
            }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
          order: vi.fn().mockResolvedValue({ data: [], error: null }),
        };
      });

      vi.spyOn(expService, 'reloadFromSupabase').mockResolvedValue(true);

      await store.loadProposalsFromSupabase();

      const loadedReq = store.experienceRequests().find((r) => r.id === 'remote-prop-123');
      expect(loadedReq).toBeDefined();
      expect(loadedReq?.initialSlug).toBe('travesia-volcanica-original');
      expect(loadedReq?.slugAliases).toEqual(['alias-volcanica-antigua']);

      const ok = await store.approveExperienceRequest('remote-prop-123');
      expect(ok).toBe(true);
      expect(updatedPayload).toBeDefined();
      const updatedNotes = JSON.parse(updatedPayload.notes);
      expect(updatedNotes.initial_slug).toBe('travesia-volcanica-original');
      expect(updatedNotes.slug_aliases).toContain('alias-volcanica-antigua');
    });
  });

  describe('getProviderBySlug', () => {
    const sampleProviders = [
      {
        id: 'prov-001',
        name: 'Guía Andino',
        agency: 'Aconquija Expediciones',
        slug: 'aconquija',
        email: 'aconquija@test.com',
      },
      {
        id: 'prov-002',
        name: 'Aconquija Guía',
        agency: 'Otra Agencia',
        slug: 'aconquija-guia',
        email: 'guia@test.com',
      },
      {
        id: 'aconquija-guia-raw',
        name: 'Tercer Prestador',
        agency: 'Tercera Agencia',
        slug: 'tercero',
        email: 'andino@test.com',
      },
    ];

    beforeEach(() => {
      (store as any)._providers.set(sampleProviders);
    });

    it('should prioritize exact slug match in first pass over agency/name fallbacks', () => {
      const found = store.getProviderBySlug('aconquija');
      expect(found?.id).toBe('prov-001');
    });

    it('should prioritize exact ID match in first pass', () => {
      const found = store.getProviderBySlug('prov-002');
      expect(found?.name).toBe('Aconquija Guía');
    });

    it('should resolve agency fallback in second pass when no exact slug or ID matches', () => {
      const found = store.getProviderBySlug('aconquija-expediciones');
      expect(found?.id).toBe('prov-001');
    });

    it('should resolve name fallback in second pass when no exact slug or ID matches', () => {
      const found = store.getProviderBySlug('guia-andino');
      expect(found?.id).toBe('prov-001');
    });

    it('should NOT match email local-part', () => {
      const found = store.getProviderBySlug('andino');
      expect(found).toBeUndefined();
    });
  });

  describe('adminUpdateProvider - remote notes preservation', () => {
    it('should preserve remote notes and pausedByBajaExpIds when updating unrelated provider fields', async () => {
      const existingProvider = {
        id: 'prov-001',
        name: 'Guía Juan',
        email: 'juan@test.com',
        phone: '12345',
        status: 'aprobado' as const,
        notes: '',
      };
      (store as any)._providers.set([existingProvider]);

      const remoteNotesJson = JSON.stringify({
        pausedByBajaExpIds: ['exp-1', 'exp-2'],
        text: 'Nota previa',
      });

      let capturedPayload: any = null;
      mockSupabase.from = vi.fn().mockImplementation((table: string) => {
        if (table === 'prestadores') {
          return {
            select: vi.fn().mockImplementation((cols: string) => {
              if (cols === 'notes') {
                return {
                  eq: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockResolvedValue({
                      data: { notes: remoteNotesJson },
                      error: null,
                    }),
                  }),
                };
              }
              return {
                eq: vi.fn().mockResolvedValue({ data: [{ id: 'prov-001' }], error: null }),
              };
            }),
            update: vi.fn().mockImplementation((payload: any) => {
              capturedPayload = payload;
              return {
                eq: vi.fn().mockReturnValue({
                  select: vi.fn().mockResolvedValue({
                    data: [{ id: 'prov-001' }],
                    error: null,
                  }),
                }),
              };
            }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
        };
      });

      const res = await store.adminUpdateProvider('juan@test.com', {
        phone: '5493834001122',
      });

      expect(res.success).toBe(true);
      expect(capturedPayload).toBeTruthy();
      expect(capturedPayload.phone).toBe('5493834001122');
      expect(capturedPayload.notes).toBeUndefined();
      const updated = store.allProviders().find((p) => p.email === 'juan@test.com');
      expect(updated?.notes).toBe(remoteNotesJson);
    });

    it('should treat updates.notes as full new value without merging missing remote keys when caller loaded remote notes', async () => {
      const initialNotesJson = JSON.stringify({
        pausedByBajaExpIds: ['exp-1'],
        extraKey: 'toDelete',
        text: 'nota original',
      });
      const existingProvider = {
        id: 'prov-002',
        name: 'Guía Maria',
        email: 'maria@test.com',
        phone: '12345',
        status: 'aprobado' as const,
        notes: initialNotesJson,
      };
      (store as any)._providers.set([existingProvider]);

      let capturedPayload: any = null;
      mockSupabase.from = vi.fn().mockImplementation((table: string) => {
        if (table === 'prestadores') {
          return {
            select: vi.fn().mockImplementation((cols: string) => {
              if (cols === 'notes') {
                return {
                  eq: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockResolvedValue({
                      data: { notes: initialNotesJson },
                      error: null,
                    }),
                  }),
                };
              }
              return {
                eq: vi.fn().mockResolvedValue({ data: [{ id: 'prov-002' }], error: null }),
              };
            }),
            update: vi.fn().mockImplementation((payload: any) => {
              capturedPayload = payload;
              return {
                eq: vi.fn().mockReturnValue({
                  select: vi.fn().mockResolvedValue({
                    data: [{ id: 'prov-002' }],
                    error: null,
                  }),
                }),
              };
            }),
          };
        }
        return { select: vi.fn().mockReturnThis() };
      });

      // El caller envía una actualización explícita que eliminó pausedByBajaExpIds y extraKey
      const newNotesObj = { text: 'nota modificada' };
      const res = await store.adminUpdateProvider('maria@test.com', {
        notes: JSON.stringify(newNotesObj),
      });

      expect(res.success).toBe(true);
      expect(capturedPayload).toBeTruthy();
      const savedNotes = JSON.parse(capturedPayload.notes);
      expect(savedNotes).toEqual({ text: 'nota modificada' });
      expect(savedNotes.pausedByBajaExpIds).toBeUndefined();
      expect(savedNotes.extraKey).toBeUndefined();
    });

    it('should preserve pausedByBajaExpIds via shouldPreserveBajaIds only when caller had not loaded remote notes', async () => {
      const existingProvider = {
        id: 'prov-003',
        name: 'Guía Pedro',
        email: 'pedro@test.com',
        phone: '12345',
        status: 'aprobado' as const,
        notes: '', // local notes NO tenía pausedByBajaExpIds
      };
      (store as any)._providers.set([existingProvider]);

      const remoteNotesJson = JSON.stringify({
        pausedByBajaExpIds: ['exp-3', 'exp-4'],
        text: 'remoto',
      });

      let capturedPayload: any = null;
      mockSupabase.from = vi.fn().mockImplementation((table: string) => {
        if (table === 'prestadores') {
          return {
            select: vi.fn().mockImplementation((cols: string) => {
              if (cols === 'notes') {
                return {
                  eq: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockResolvedValue({
                      data: { notes: remoteNotesJson },
                      error: null,
                    }),
                  }),
                };
              }
              return {
                eq: vi.fn().mockResolvedValue({ data: [{ id: 'prov-003' }], error: null }),
              };
            }),
            update: vi.fn().mockImplementation((payload: any) => {
              capturedPayload = payload;
              return {
                eq: vi.fn().mockReturnValue({
                  select: vi.fn().mockResolvedValue({
                    data: [{ id: 'prov-003' }],
                    error: null,
                  }),
                }),
              };
            }),
          };
        }
        return { select: vi.fn().mockReturnThis() };
      });

      const res = await store.adminUpdateProvider('pedro@test.com', {
        notes: JSON.stringify({ text: 'nueva nota desde formulario ciego' }),
      });

      expect(res.success).toBe(true);
      expect(capturedPayload).toBeTruthy();
      const savedNotes = JSON.parse(capturedPayload.notes);
      expect(savedNotes.text).toBe('nueva nota desde formulario ciego');
      expect(savedNotes.pausedByBajaExpIds).toEqual(['exp-3', 'exp-4']);
    });

    it('should notify onProviderUpdated hook when provider is updated', async () => {
      const existingProvider = {
        id: 'prov-hook-1',
        name: 'Guía Hook',
        email: 'hook@test.com',
        phone: '12345',
        status: 'aprobado' as const,
        notes: '',
      };
      (store as any)._providers.set([existingProvider]);

      let notifiedProvider: any = null;
      let notifiedUpdates: any = null;
      store.onProviderUpdated = (prov, updates) => {
        notifiedProvider = prov;
        notifiedUpdates = updates;
      };

      mockSupabase.from = vi.fn().mockImplementation((table: string) => {
        if (table === 'prestadores') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { notes: '' },
                  error: null,
                }),
              }),
            }),
            update: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                select: vi.fn().mockResolvedValue({
                  data: [{ id: 'prov-hook-1' }],
                  error: null,
                }),
              }),
            }),
          };
        }
        return { update: vi.fn().mockReturnThis(), eq: vi.fn().mockResolvedValue({ error: null }) };
      });

      const res = await store.adminUpdateProvider('hook@test.com', {
        mpConnected: true,
        mpCollectorId: 'HOOK-COLLECTOR-123',
      });

      expect(res.success).toBe(true);
      expect(notifiedProvider).toBeTruthy();
      expect(notifiedProvider.email).toBe('hook@test.com');
      expect(notifiedUpdates.mpConnected).toBe(true);
      expect(notifiedUpdates.mpCollectorId).toBe('HOOK-COLLECTOR-123');
    });
  });

  describe('loadProviderNotes', () => {
    it('should query Supabase for remote notes and update local provider when found', async () => {
      const prov = {
        id: 'prov-notes-1',
        name: 'Guía Test',
        email: 'guia-notes@test.com',
        phone: '123',
        status: 'aprobado' as const,
        notes: 'local note',
      };
      (store as any)._providers.set([prov]);

      mockSupabase.from = vi.fn().mockImplementation((table: string) => {
        if (table === 'prestadores') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { notes: JSON.stringify({ pausedByBajaExpIds: ['exp-99'], text: 'remote' }) },
                  error: null,
                }),
              }),
            }),
          };
        }
        return { select: vi.fn().mockReturnThis() };
      });

      const notes = await store.loadProviderNotes('guia-notes@test.com');
      expect(notes).toBe(JSON.stringify({ pausedByBajaExpIds: ['exp-99'], text: 'remote' }));
      const updated = store.allProviders().find((p) => p.email === 'guia-notes@test.com');
      expect(updated?.notes).toBe(notes);
    });

    it('should return null when remote lookup fails or notes not found', async () => {
      mockSupabase.from = vi.fn().mockImplementation((table: string) => {
        if (table === 'prestadores') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: null,
                  error: { message: 'Not found' },
                }),
              }),
            }),
          };
        }
        return { select: vi.fn().mockReturnThis() };
      });

      const notes = await store.loadProviderNotes('inexistente@test.com');
      expect(notes).toBeNull();
    });
  });

  describe('loadProposalsFromSupabase - provider refresh and approval recognition', () => {
    it('should query published status and map remote status "publicada" to "aprobada", preserving approved requests', async () => {
      // Local proposals before refresh: an approved request from this provider and one from another provider
      const localApprovedReq: any = {
        id: 'prop-approved-local',
        title: 'Trekking Antofagasta',
        providerEmail: 'guia@test.com',
        status: 'aprobada',
        createdAt: '2026-10-01T10:00:00.000Z',
      };
      const otherProviderReq: any = {
        id: 'prop-other',
        title: 'Cabalgata Belén',
        providerEmail: 'otro@test.com',
        status: 'pendiente',
        createdAt: '2026-10-02T10:00:00.000Z',
      };
      (store as any)._experienceRequests.set([localApprovedReq, otherProviderReq]);

      let capturedStatuses: string[] = [];
      mockSupabase.from = vi.fn().mockImplementation((table: string) => {
        if (table === 'experiencias') {
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockImplementation((col: string, values: string[]) => {
                capturedStatuses = values;
                return {
                  ilike: vi.fn().mockReturnValue({
                    order: vi.fn().mockResolvedValue({
                      data: [
                        {
                          id: 'remote-pub-1',
                          title: 'Volcán Galán 4x4',
                          provider_email: 'guia@test.com',
                          status: 'publicada',
                          created_at: '2026-10-05T10:00:00.000Z',
                        },
                        {
                          id: 'remote-pend-1',
                          title: 'Ruta del Adobe',
                          provider_email: 'guia@test.com',
                          status: 'pendiente',
                          created_at: '2026-10-06T10:00:00.000Z',
                        },
                      ],
                      error: null,
                    }),
                  }),
                };
              }),
            }),
          };
        }
        if (table === 'prestadores') {
          return {
            select: vi.fn().mockResolvedValue({ data: [], error: null }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
        };
      });

      await store.loadProposalsFromSupabase('guia@test.com');

      expect(capturedStatuses).toContain('publicada');
      expect(capturedStatuses).toContain('pendiente');
      expect(capturedStatuses).toContain('rechazada');

      const all = store.experienceRequests();
      // remote-pub-1 should be mapped to status: 'aprobada'
      const remotePub = all.find((r) => r.id === 'remote-pub-1');
      expect(remotePub).toBeTruthy();
      expect(remotePub?.status).toBe('aprobada');

      // remote-pend-1 should remain 'pendiente'
      const remotePend = all.find((r) => r.id === 'remote-pend-1');
      expect(remotePend).toBeTruthy();
      expect(remotePend?.status).toBe('pendiente');

      // localApprovedReq from same provider should be preserved
      const preservedLocal = all.find((r) => r.id === 'prop-approved-local');
      expect(preservedLocal).toBeTruthy();
      expect(preservedLocal?.status).toBe('aprobada');

      // otherProviderReq from different provider should also be preserved
      const preservedOther = all.find((r) => r.id === 'prop-other');
      expect(preservedOther).toBeTruthy();
    });

    it('should exclude IDs in mappedIds from others collection to prevent duplicate requests when matched by providerId', async () => {
      const activeProvider: ProviderUser = {
        id: 'prov-assigned-uuid',
        name: 'Guía Transferido',
        email: 'nuevo@guia.com',
        slug: 'guia-transferido',
      } as ProviderUser;

      (store as any)._currentProvider.set(activeProvider);

      // In local store, we had a request with old email 'viejo@guia.com'
      const localOtherRequest = {
        id: 'req-matched-by-id',
        title: 'Travesía Histórica',
        slug: 'travesia-historica',
        providerEmail: 'viejo@guia.com',
        providerId: 'prov-assigned-uuid',
        status: 'pendiente',
        createdAt: '2026-10-01T10:00:00.000Z',
      } as any;

      const unrelatedOtherRequest = {
        id: 'req-unrelated',
        title: 'Otra Aventura',
        slug: 'otra-aventura',
        providerEmail: 'otro@guia.com',
        providerId: 'prov-unrelated',
        status: 'pendiente',
        createdAt: '2026-09-01T10:00:00.000Z',
      } as any;

      (store as any)._experienceRequests.set([localOtherRequest, unrelatedOtherRequest]);

      // Supabase returns the experience matched via or(provider_email, provider_id)
      const remoteData = [
        {
          id: 'req-matched-by-id',
          title: 'Travesía Histórica Actualizada',
          slug: 'travesia-historica',
          provider_id: 'prov-assigned-uuid',
          provider_email: 'nuevo@guia.com',
          status: 'publicada',
          created_at: '2026-10-01T10:00:00.000Z',
        },
      ];

      mockSupabase.from.mockImplementation((table: string) => {
        if (table === 'experiencias') {
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockReturnValue({
                or: vi.fn().mockReturnValue({
                  order: vi.fn().mockResolvedValue({ data: remoteData, error: null }),
                }),
              }),
            }),
          };
        }
        return { select: vi.fn().mockReturnThis() };
      });

      await store.loadProposalsFromSupabase('nuevo@guia.com');

      const requests = store.experienceRequests();
      // Should only contain 2 items, NOT 3 (no duplication of req-matched-by-id)
      expect(requests.length).toBe(2);
      const matchedEntries = requests.filter((r) => r.id === 'req-matched-by-id');
      expect(matchedEntries.length).toBe(1);
      expect(matchedEntries[0].title).toBe('Travesía Histórica Actualizada');
      expect(matchedEntries[0].status).toBe('aprobada');
      expect(requests.some((r) => r.id === 'req-unrelated')).toBe(true);
    });

    it('should include "publicada" and exclude "oculta" in statusFilter during global query so deleted/oculta rows are not loaded into _experienceRequests', async () => {
      let capturedStatuses: string[] = [];
      mockSupabase.from = vi.fn().mockImplementation((table: string) => {
        if (table === 'experiencias') {
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockImplementation((col: string, values: string[]) => {
                capturedStatuses = values;
                return {
                  order: vi.fn().mockResolvedValue({
                    data: [
                      {
                        id: 'global-pub-1',
                        title: 'Experiencia Oficial Aprobada',
                        provider_email: 'oficial@test.com',
                        status: 'publicada',
                        created_at: '2026-10-10T10:00:00.000Z',
                      },
                      {
                        id: 'global-paused-1',
                        title: 'Experiencia Aprobada Pausada',
                        provider_email: 'pausado@test.com',
                        status: 'oculta',
                        created_at: '2026-10-10T11:00:00.000Z',
                      },
                      {
                        id: 'global-pend-1',
                        title: 'Experiencia Nueva',
                        provider_email: 'otro@test.com',
                        status: 'pendiente',
                        created_at: '2026-10-11T10:00:00.000Z',
                      },
                      {
                        id: 'direct-created-1',
                        title: 'Experiencia Creada Directamente',
                        provider_email: '',
                        status: 'publicada',
                        created_at: '2026-10-12T10:00:00.000Z',
                      },
                      {
                        id: 'direct-created-paused',
                        title: 'Experiencia Directa Pausada',
                        provider_email: null,
                        status: 'oculta',
                        created_at: '2026-10-12T11:00:00.000Z',
                      },
                    ],
                    error: null,
                  }),
                };
              }),
            }),
          };
        }
        if (table === 'prestadores') {
          return {
            select: vi.fn().mockResolvedValue({ data: [], error: null }),
          };
        }
        return { select: vi.fn().mockReturnThis() };
      });

      await store.loadProposalsFromSupabase();

      expect(capturedStatuses).toEqual(['pendiente', 'rechazada', 'publicada']);
      const requests = store.experienceRequests();
      const approved = requests.find((r) => r.id === 'global-pub-1');
      expect(approved).toBeTruthy();
      expect(approved?.status).toBe('aprobada');
      const pausedApproved = requests.find((r) => r.id === 'global-paused-1');
      expect(pausedApproved).toBeUndefined();
      const direct1 = requests.find((r) => r.id === 'direct-created-1');
      expect(direct1).toBeUndefined();
      const directPaused = requests.find((r) => r.id === 'direct-created-paused');
      expect(directPaused).toBeUndefined();
    });

    it('should assign isCover to the matching cover_image in synthesized album and preserve existing album cover flags', async () => {
      mockSupabase.from.mockImplementation((table: string) => {
        if (table === 'experiencias') {
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockReturnValue({
                order: vi.fn().mockResolvedValue({
                  data: [
                    {
                      id: 'row-synth-album',
                      slug: 'row-synth-album',
                      title: 'Album Sintetizado',
                      provider_email: 'guia@test.com',
                      status: 'publicada',
                      cover_image: '/assets/images/foto-cover-2.jpg',
                      gallery_images: [
                        '/assets/images/foto-0.jpg',
                        '/assets/images/foto-cover-2.jpg',
                        '/assets/images/foto-3.jpg',
                      ],
                      album_photos: null,
                      created_at: '2026-10-12T10:00:00.000Z',
                    },
                    {
                      id: 'row-existing-album',
                      slug: 'row-existing-album',
                      title: 'Album Existente',
                      provider_email: 'guia@test.com',
                      status: 'publicada',
                      cover_image: '/assets/images/otra-portada.jpg',
                      gallery_images: ['/assets/images/g1.jpg'],
                      album_photos: [
                        { id: 'ap1', url: '/assets/images/a1.jpg', isCover: false, title: 'A1' },
                        { id: 'ap2', url: '/assets/images/a2.jpg', isCover: true, title: 'A2' },
                      ],
                      created_at: '2026-10-12T10:00:00.000Z',
                    },
                  ],
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'prestadores') {
          return {
            select: vi.fn().mockResolvedValue({ data: [], error: null }),
          };
        }
        return { select: vi.fn().mockReturnThis() };
      });

      await store.loadProposalsFromSupabase();

      const requests = store.experienceRequests();
      const synth = requests.find((r) => r.id === 'row-synth-album');
      expect(synth).toBeTruthy();
      expect(synth?.albumPhotos?.length).toBe(3);
      // Foto 0 no es cover
      expect(synth?.albumPhotos?.[0].isCover).toBe(false);
      // Foto 1 coincide con cover_image -> isCover es true
      expect(synth?.albumPhotos?.[1].isCover).toBe(true);
      expect(synth?.albumPhotos?.[1].url).toBe('/assets/images/foto-cover-2.jpg');
      // Foto 2 no es cover
      expect(synth?.albumPhotos?.[2].isCover).toBe(false);

      // Fila con álbum existente: preserva las flags originales
      const existing = requests.find((r) => r.id === 'row-existing-album');
      expect(existing).toBeTruthy();
      expect(existing?.albumPhotos?.[0].isCover).toBe(false);
      expect(existing?.albumPhotos?.[1].isCover).toBe(true);
    });

    it('should track concurrent proposal loads and only clear isLoadingProposals when the last load settles', async () => {
      let resolveFirst!: (val: any) => void;
      let resolveEarlyError!: (val: any) => void;
      let rejectThird!: (err: any) => void;
      let callCount = 0;

      mockSupabase.from.mockImplementation((table: string) => {
        if (table === 'experiencias') {
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockReturnValue({
                order: vi.fn().mockImplementation(() => {
                  callCount += 1;
                  if (callCount === 1) {
                    return new Promise((resolve) => {
                      resolveFirst = resolve;
                    });
                  }
                  if (callCount === 2) {
                    return new Promise((resolve) => {
                      resolveEarlyError = resolve;
                    });
                  }
                  return new Promise((_resolve, reject) => {
                    rejectThird = reject;
                  });
                }),
              }),
            }),
          };
        }
        if (table === 'prestadores') {
          return {
            select: vi.fn().mockResolvedValue({ data: [], error: null }),
          };
        }
        return { select: vi.fn().mockReturnThis() };
      });

      const load1 = store.loadProposalsFromSupabase();
      const load2 = store.loadProposalsFromSupabase();
      const load3 = store.loadProposalsFromSupabase();
      expect(store.isLoadingProposals()).toBe(true);

      // Second load returns early with expError — still 2 active loads
      resolveEarlyError({ data: null, error: { message: 'db error' } });
      await load2;
      expect(store.isLoadingProposals()).toBe(true);

      // Third load throws — still 1 active load
      rejectThird(new Error('network failure'));
      await load3;
      expect(store.isLoadingProposals()).toBe(true);

      // First load resolves — last active load settles, clears loading flag
      resolveFirst({ data: [], error: null });
      await load1;
      expect(store.isLoadingProposals()).toBe(false);
    });
  });

  describe('Transferred Experiences & Mercado Pago Linking in Provider Portal', () => {
    it('should include live catalog experiences transferred to current provider in providerExperiences()', () => {
      const activeProvider: ProviderUser = {
        id: 'prov-transferred-1',
        name: 'Carlos Guía',
        email: 'carlos@guia.com',
        slug: 'carlos-guia',
        mpConnected: true,
        mpCollectorId: 'MP-COLLECTOR-777',
      } as ProviderUser;

      (store as any)._currentProvider.set(activeProvider);

      const catalogExperience = {
        id: 'exp-kayak-transferred',
        slug: 'kayak-en-las-pirquitas',
        title: 'Kayak en Las Pirquitas',
        status: 'publicada',
        providerId: 'prov-transferred-1',
        providerEmail: 'carlos@guia.com',
        providerName: 'Carlos Guía',
        isClubExperience: false,
      } as any;

      vi.spyOn(expService, 'experiences').mockReturnValue([catalogExperience]);

      const exps = store.providerExperiences();
      expect(exps.length).toBe(1);
      expect(exps[0].id).toBe('exp-kayak-transferred');
      expect(exps[0].providerId).toBe('prov-transferred-1');
      expect(exps[0].mpConnected).toBe(true);
      expect(exps[0].mpCollectorId).toBe('MP-COLLECTOR-777');
    });

    it('should link provider MP credentials to retrieved experiences when experience does not have MP set', () => {
      const activeProvider: ProviderUser = {
        id: 'prov-transferred-2',
        name: 'Guía MP',
        email: 'guia@mp.com',
        slug: 'guia-mp',
        mpConnected: true,
        mpCollectorId: 'MP-COLLECTOR-888',
      } as ProviderUser;

      (store as any)._currentProvider.set(activeProvider);

      const catalogExperience = {
        id: 'exp-trekking-transferred',
        slug: 'trekking-ancasti',
        title: 'Trekking Ancasti',
        status: 'publicada',
        providerId: 'prov-transferred-2',
        providerEmail: 'guia@mp.com',
        isClubExperience: false,
      } as any;

      vi.spyOn(expService, 'getExperienceBySlug').mockReturnValue(catalogExperience);

      const exp = store.getExperienceBySlug('trekking-ancasti');
      expect(exp).toBeTruthy();
      expect(exp?.mpConnected).toBe(true);
      expect(exp?.mpCollectorId).toBe('MP-COLLECTOR-888');
    });
  });

  describe('updateExperienceAlbum - provider ownership resolution', () => {
    it('should authorize updating album when experience has no providerId but matches provider email despite generated ID', () => {
      const activeProvider: ProviderUser = {
        id: 'prov-uuid-1234',
        name: 'Guía Carlos',
        email: 'carlos@guia.com',
        slug: 'guia-carlos',
      } as ProviderUser;

      (store as any)._currentProvider.set(activeProvider);

      const catalogExperience: Experience = {
        id: 'exp-without-provider-id',
        slug: 'cabalgata-ambato',
        title: 'Cabalgata en Ambato',
        status: 'publicada',
        providerEmail: 'carlos@guia.com',
        providerName: 'Guía Carlos',
        isClubExperience: false,
        coverImage: '/cover.jpg',
        galleryImages: [],
        albumPhotos: [],
      } as any;

      vi.spyOn(expService, 'getExperienceById').mockReturnValue(catalogExperience);
      vi.spyOn(expService, 'updateExperience').mockResolvedValue(undefined as any);

      const newPhotos: ExperienceAlbumPhoto[] = [
        { id: 'photo-1', url: '/photo-1.jpg', isCover: true, order: 1 },
      ];

      const result = store.updateExperienceAlbum('exp-without-provider-id', newPhotos);

      expect(result).toBeDefined();
      expect(result.albumPhotos).toEqual(newPhotos);
      expect(result.coverImage).toBe('/photo-1.jpg');
    });

    it('should reject updating album when experience belongs to an unrelated provider', () => {
      const activeProvider: ProviderUser = {
        id: 'prov-uuid-1234',
        name: 'Guía Carlos',
        email: 'carlos@guia.com',
        slug: 'guia-carlos',
      } as ProviderUser;

      (store as any)._currentProvider.set(activeProvider);

      const otherExperience: Experience = {
        id: 'exp-other-prov',
        slug: 'trekking-ancasti',
        title: 'Trekking Ancasti',
        status: 'publicada',
        providerId: 'prov-other-999',
        providerEmail: 'other@guia.com',
        providerName: 'Otro Guía',
        isClubExperience: false,
        coverImage: '/other.jpg',
        galleryImages: [],
        albumPhotos: [],
      } as any;

      vi.spyOn(expService, 'getExperienceById').mockReturnValue(otherExperience);

      const newPhotos: ExperienceAlbumPhoto[] = [
        { id: 'photo-1', url: '/photo-1.jpg', isCover: true, order: 1 },
      ];

      expect(() => store.updateExperienceAlbum('exp-other-prov', newPhotos)).toThrow(
        'No tenés permisos para modificar el álbum de esta experiencia.',
      );
    });
  });

  describe('providerExperiences - live catalog merge moderation status preservation', () => {
    it('should preserve local status when existing record moderation request is pending so providerStats reflects it', () => {
      const activeProvider: ProviderUser = {
        id: 'prov-mod-1',
        name: 'Guía Moderación',
        email: 'mod@guia.com',
        slug: 'guia-mod',
      } as ProviderUser;

      (store as any)._currentProvider.set(activeProvider);

      const localExp: ProviderExperience = {
        id: 'exp-mod-pending',
        slug: 'exp-mod-pending',
        title: 'Exp Con Moderación Pendiente',
        status: 'pendiente_ocultar',
        providerId: 'prov-mod-1',
        providerEmail: 'mod@guia.com',
        moderation: {
          action: 'ocultar',
          status: 'pendiente',
          requestedAt: '2026-11-20T10:00:00.000Z',
        },
      } as any;

      (store as any)._experiences.set([localExp]);

      const liveCatalogExp: Experience = {
        id: 'exp-mod-pending',
        slug: 'exp-mod-pending',
        title: 'Exp Con Moderación Pendiente (Live)',
        status: 'publicada',
        providerId: 'prov-mod-1',
        providerEmail: 'mod@guia.com',
        isClubExperience: false,
      } as any;

      vi.spyOn(expService, 'experiences').mockReturnValue([liveCatalogExp]);

      const merged = store.providerExperiences();
      expect(merged.length).toBe(1);
      // Status should be preserved as 'pendiente_ocultar'
      expect(merged[0].status).toBe('pendiente_ocultar');
      expect(merged[0].moderation?.status).toBe('pendiente');
      // Catalog title and fields should still be updated
      expect(merged[0].title).toBe('Exp Con Moderación Pendiente (Live)');

      // providerStats() must reflect the pending moderation count
      const stats = store.providerStats();
      expect(stats.pendingModerationCount).toBe(1);
      expect(stats.publishedCount).toBe(0);
    });

    it('should use catalog status when existing record moderation request is NOT pending', () => {
      const activeProvider: ProviderUser = {
        id: 'prov-mod-2',
        name: 'Guía Aprobada',
        email: 'aprobada@guia.com',
        slug: 'guia-aprobada',
      } as ProviderUser;

      (store as any)._currentProvider.set(activeProvider);

      const localExp: ProviderExperience = {
        id: 'exp-mod-approved',
        slug: 'exp-mod-approved',
        title: 'Exp Con Moderación Aprobada',
        status: 'pendiente_publicacion',
        providerId: 'prov-mod-2',
        providerEmail: 'aprobada@guia.com',
        moderation: {
          action: 'publicar',
          status: 'aprobada',
          requestedAt: '2026-11-20T10:00:00.000Z',
        },
      } as any;

      (store as any)._experiences.set([localExp]);

      const liveCatalogExp: Experience = {
        id: 'exp-mod-approved',
        slug: 'exp-mod-approved',
        title: 'Exp Con Moderación Aprobada (Live)',
        status: 'publicada',
        providerId: 'prov-mod-2',
        providerEmail: 'aprobada@guia.com',
        isClubExperience: false,
      } as any;

      vi.spyOn(expService, 'experiences').mockReturnValue([liveCatalogExp]);

      const merged = store.providerExperiences();
      expect(merged.length).toBe(1);
      // Since moderation is 'aprobada', status should be catalog status 'publicada'
      expect(merged[0].status).toBe('publicada');

      const stats = store.providerStats();
      expect(stats.pendingModerationCount).toBe(0);
      expect(stats.publishedCount).toBe(1);
    });
  });

  describe('getPublicPaymentDetails - accountHolder resolution', () => {
    it('should prefer provider accountHolder/name over experience agency providerName', () => {
      vi.spyOn(expService, 'hasPrivilegedSession').mockReturnValue(true);

      const exp: Partial<Experience> = {
        id: 'exp-hidro-1',
        slug: 'promo-2x1-hidropedales',
        providerId: 'prov-patricio',
        providerName: 'Alquileres de Kayak e hidropedales',
        providerCbuAlias: '3840200500000056402423',
        providerCuitDni: '20-38628297-9',
        providerBankName: 'Uala Bank S.A.U',
      };

      const provider = {
        id: 'prov-patricio',
        email: 'patricio@club.com',
        name: 'Patricio Facundo Díaz Tillar',
        agency: 'Alquileres de Kayak e hidropedales',
        accountHolder: 'Patricio Facundo Díaz Tillar',
      } as ProviderUser;

      const details = store.getPublicPaymentDetails(exp as Experience, provider);
      expect(details.accountHolder).toBe('Patricio Facundo Díaz Tillar');
      expect(details.cbu).toBe('3840200500000056402423');
      expect(details.taxId).toBe('20-38628297-9');
      expect(details.entity).toBe('Uala Bank S.A.U');
    });

    it('should load account_holder in getPublicProvider only for a privileged session and fall back cleanly when no row is returned', async () => {
      const publicProfileRow = {
        id: '11111111-2222-3333-4444-555555555555',
        email: 'patricio@club.com',
        name: 'Patricio Facundo Díaz Tillar',
        agency: 'Alquileres de Kayak e hidropedales',
        slug: 'alquileres-kayak',
        active: true,
        status: 'aprobado',
      };

      const makeChain = (result: any) => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        or: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue(result),
      });

      // 1. Privileged session with privileged account_holder row returned (UUID takes priority, no .or())
      vi.spyOn(expService, 'hasPrivilegedSession').mockReturnValue(true);
      const prestadoresUuidChain = makeChain({
        data: { account_holder: 'Patricio Titular Privilegiado' },
        error: null,
      });
      mockSupabase.from.mockImplementation((table: string) => {
        if (table === 'perfiles_publicos') {
          return makeChain({ data: publicProfileRow, error: null });
        }
        if (table === 'prestadores') {
          return prestadoresUuidChain;
        }
        return makeChain({ data: null, error: null });
      });

      const privilegedProv = await store.getPublicProvider('alquileres-kayak');
      expect(privilegedProv?.accountHolder).toBe('Patricio Titular Privilegiado');
      expect(prestadoresUuidChain.eq).toHaveBeenCalledWith('id', publicProfileRow.id);
      expect(prestadoresUuidChain.eq).not.toHaveBeenCalledWith('email', expect.anything());
      expect(prestadoresUuidChain.eq).not.toHaveBeenCalledWith('slug', expect.anything());
      expect(prestadoresUuidChain.or).not.toHaveBeenCalled();

      // 1b. Non-UUID id falls back to email filter only (no .or())
      const prestadoresEmailChain = makeChain({
        data: { account_holder: 'Titular Por Email' },
        error: null,
      });
      mockSupabase.from.mockImplementation((table: string) => {
        if (table === 'perfiles_publicos') {
          return makeChain({
            data: { ...publicProfileRow, id: 'prov-synthetic-id' },
            error: null,
          });
        }
        if (table === 'prestadores') {
          return prestadoresEmailChain;
        }
        return makeChain({ data: null, error: null });
      });

      const emailFallbackProv = await store.getPublicProvider('alquileres-kayak');
      expect(emailFallbackProv?.accountHolder).toBe('Titular Por Email');
      expect(prestadoresEmailChain.eq).toHaveBeenCalledWith('email', publicProfileRow.email);
      expect(prestadoresEmailChain.eq).not.toHaveBeenCalledWith('id', expect.anything());
      expect(prestadoresEmailChain.eq).not.toHaveBeenCalledWith('slug', expect.anything());
      expect(prestadoresEmailChain.or).not.toHaveBeenCalled();

      // 1c. Non-UUID id and missing email falls back to slug filter only (no .or())
      const prestadoresSlugChain = makeChain({
        data: { account_holder: 'Titular Por Slug' },
        error: null,
      });
      mockSupabase.from.mockImplementation((table: string) => {
        if (table === 'perfiles_publicos') {
          return makeChain({
            data: { ...publicProfileRow, id: 'prov-synthetic-id', email: '' },
            error: null,
          });
        }
        if (table === 'prestadores') {
          return prestadoresSlugChain;
        }
        return makeChain({ data: null, error: null });
      });

      const slugFallbackProv = await store.getPublicProvider('alquileres-kayak');
      expect(slugFallbackProv?.accountHolder).toBe('Titular Por Slug');
      expect(prestadoresSlugChain.eq).toHaveBeenCalledWith('slug', publicProfileRow.slug);
      expect(prestadoresSlugChain.eq).not.toHaveBeenCalledWith('id', expect.anything());
      expect(prestadoresSlugChain.eq).not.toHaveBeenCalledWith('email', expect.anything());
      expect(prestadoresSlugChain.or).not.toHaveBeenCalled();

      // 2. Privileged session when prestadores returns no row (RLS) -> fallback preserved
      mockSupabase.from.mockImplementation((table: string) => {
        if (table === 'perfiles_publicos') {
          return makeChain({ data: publicProfileRow, error: null });
        }
        return makeChain({ data: null, error: null });
      });

      const fallbackProv = await store.getPublicProvider('alquileres-kayak');
      expect(fallbackProv?.accountHolder).toBeUndefined();
      expect(fallbackProv?.name).toBe('Patricio Facundo Díaz Tillar');

      // 3. Anonymous session -> never queries prestadores for account_holder and omits it
      vi.spyOn(expService, 'hasPrivilegedSession').mockReturnValue(false);
      const fromSpy = vi.fn().mockImplementation((table: string) => {
        if (table === 'perfiles_publicos') {
          return makeChain({ data: publicProfileRow, error: null });
        }
        return makeChain({
          data: { account_holder: 'Should Not Be Exposed' },
          error: null,
        });
      });
      mockSupabase.from = fromSpy;

      const anonProv = await store.getPublicProvider('alquileres-kayak');
      expect(anonProv?.accountHolder).toBeUndefined();
      expect(fromSpy).not.toHaveBeenCalledWith('prestadores');
    });
  });

  describe('saveExperienceChanges - provider slug change cooldown (7 days)', () => {
    it('should allow changing slug once, record slugChangedAt, and block a second change within 7 days', async () => {
      const updateExpSpy = vi.spyOn(expService, 'updateExperience').mockResolvedValue(undefined as any);
      vi.spyOn(expService, 'getExperienceById').mockReturnValue({
        id: 'exp-slug-1',
        slug: 'caminata-abc123',
        title: 'Caminata',
        description: 'Descripción de caminata',
        region: 'Valle Central y Ambato',
        difficulty: 'Baja',
        durationDays: 1,
        durationLabel: '3 horas',
        altitudeMeters: 850,
        priceArs: 10000,
        priceUsd: 10,
        maxSpotsPerGroup: 12,
        coverImage: '/assets/images/kayak-club-de-experiencias.jpg',
        galleryImages: [],
        highlights: [],
        included: [],
        isExclusiveClub: false,
      } as any);

      (store as any)._experiences.set([
        {
          id: 'exp-slug-1',
          slug: 'caminata-abc123',
          title: 'Caminata',
          description: 'Descripción de caminata',
          region: 'Valle Central y Ambato',
          meetingPoint: 'Dique',
          difficulty: 'Baja',
          durationLabel: '3 horas',
          priceArs: 10000,
          capacityPerDate: 12,
          dates: [],
          status: 'publicada',
          providerId: 'prov-1',
          providerName: 'Prestador',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ]);

      // 1st change -> succeeds and stamps slugChangedAt
      const updated = await store.saveExperienceChanges('exp-slug-1', {
        slug: 'caminata-el-jumeal',
      });
      expect(updated.slug).toBe('caminata-el-jumeal');
      expect(updated.slugChangedAt).toBeTruthy();
      expect(updated.slugAliases).toContain('caminata-abc123');
      expect(updateExpSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'exp-slug-1',
          slug: 'caminata-el-jumeal',
          slugChangedAt: updated.slugChangedAt,
        }),
      );

      // 2nd change immediately -> blocked by 7-day cooldown
      await expect(
        store.saveExperienceChanges('exp-slug-1', { slug: 'otro-slug-nuevo' }),
      ).rejects.toThrow(/una sola vez cada 7 días/i);

      // Unrelated edit (e.g. priceArs) during cooldown -> still succeeds
      const priceUpdated = await store.saveExperienceChanges('exp-slug-1', {
        slug: 'caminata-el-jumeal',
        priceArs: 12000,
      });
      expect(priceUpdated.priceArs).toBe(12000);
      expect(priceUpdated.slug).toBe('caminata-el-jumeal');
    });

    it('should use the latest valid slugChangedAt across previousExp, expMatchBefore, and proposalBefore while allowing unrelated edits', async () => {
      vi.spyOn(expService, 'updateExperience').mockResolvedValue(undefined as any);
      const now = Date.now();
      const tenDaysAgo = new Date(now - 10 * 24 * 60 * 60 * 1000).toISOString();
      const oneDayAgo = new Date(now - 24 * 60 * 60 * 1000).toISOString();

      vi.spyOn(expService, 'getExperienceById').mockReturnValue({
        id: 'exp-slug-2',
        slug: 'caminata-reciente',
        slugChangedAt: oneDayAgo,
        title: 'Caminata',
        description: 'Descripción de caminata',
        region: 'Valle Central y Ambato',
        difficulty: 'Baja',
        durationDays: 1,
        durationLabel: '3 horas',
        altitudeMeters: 850,
        priceArs: 10000,
        priceUsd: 10,
        maxSpotsPerGroup: 12,
        coverImage: '/assets/images/kayak-club-de-experiencias.jpg',
        galleryImages: [],
        highlights: [],
        included: [],
        isExclusiveClub: false,
      } as any);

      (store as any)._experiences.set([
        {
          id: 'exp-slug-2',
          slug: 'caminata-reciente',
          slugChangedAt: tenDaysAgo,
          title: 'Caminata',
          description: 'Descripción de caminata',
          region: 'Valle Central y Ambato',
          meetingPoint: 'Dique',
          difficulty: 'Baja',
          durationLabel: '3 horas',
          priceArs: 10000,
          capacityPerDate: 12,
          dates: [],
          status: 'publicada',
          providerId: 'prov-1',
          providerName: 'Prestador',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ]);

      // Even though previousExp.slugChangedAt is 10 days old, expMatchBefore.slugChangedAt is 1 day old -> must block slug rename
      await expect(
        store.saveExperienceChanges('exp-slug-2', { slug: 'caminata-bloqueada' }),
      ).rejects.toThrow(/una sola vez cada 7 días/i);

      // Invalid previousExp.slugChangedAt should also be ignored in favor of valid newer proposalBefore.slugChangedAt
      (store as any)._experiences.update((list: any[]) =>
        list.map((e) => (e.id === 'exp-slug-2' ? { ...e, slugChangedAt: 'not-a-valid-date' } : e)),
      );
      vi.spyOn(expService, 'getExperienceById').mockReturnValue(undefined);
      (store as any)._experienceRequests.set([
        {
          id: 'exp-slug-2',
          slug: 'caminata-reciente',
          slugChangedAt: oneDayAgo,
          status: 'approved',
        },
      ]);

      await expect(
        store.saveExperienceChanges('exp-slug-2', { slug: 'caminata-bloqueada-2' }),
      ).rejects.toThrow(/una sola vez cada 7 días/i);

      // Unrelated edit during cooldown must still succeed
      const fromSpy = vi.spyOn((store as any).supabase, 'from').mockReturnValue({
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            select: vi.fn().mockResolvedValue({ data: [{ id: 'exp-slug-2' }], error: null }),
          }),
        }),
      } as any);
      try {
        const updated = await store.saveExperienceChanges('exp-slug-2', {
          title: 'Caminata Actualizada',
        });
        expect(updated.title).toBe('Caminata Actualizada');
        expect(updated.slug).toBe('caminata-reciente');

        // Proposal cooldown timestamp must remain intact after an unrelated title edit
        const proposalAfterTitleEdit = (store as any)
          ._experienceRequests()
          .find((r: any) => r.id === 'exp-slug-2');
        expect(proposalAfterTitleEdit.slugChangedAt).toBe(oneDayAgo);

        // Same slug rename must STILL be rejected after the title edit
        await expect(
          store.saveExperienceChanges('exp-slug-2', { slug: 'caminata-bloqueada-2' }),
        ).rejects.toThrow(/una sola vez cada 7 días/i);
      } finally {
        fromSpy.mockRestore();
      }
    });

    it('should restore slug_changed_at and slug_aliases in proposal notes on failed rename rollback while preserving concurrent unrelated note changes', async () => {
      const priorChangedAt = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();
      (store as any)._experiences.set([
        {
          id: 'exp-slug-rollback',
          slug: 'slug-original',
          slugAliases: ['alias-previo'],
          slugChangedAt: priorChangedAt,
          title: 'Caminata Original',
          description: 'Descripción',
          region: 'Valle Central y Ambato',
          meetingPoint: 'Dique',
          difficulty: 'Baja',
          durationLabel: '3 horas',
          priceArs: 10000,
          capacityPerDate: 12,
          dates: [],
          status: 'publicada',
          providerId: 'prov-1',
          providerName: 'Prestador',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ]);
      (store as any)._experienceRequests.set([
        {
          id: 'exp-slug-rollback',
          slug: 'slug-original',
          slugAliases: ['alias-previo'],
          slugChangedAt: priorChangedAt,
          status: 'aprobada',
          notes: JSON.stringify({
            unrelated_key: 'valor-inicial',
            slug_changed_at: priorChangedAt,
            slug_aliases: ['alias-previo'],
          }),
        },
      ]);

      vi.spyOn(expService, 'getExperienceById').mockReturnValue({
        id: 'exp-slug-rollback',
        slug: 'slug-original',
        slugAliases: ['alias-previo'],
        slugChangedAt: priorChangedAt,
      } as any);

      vi.spyOn(expService, 'updateExperience').mockImplementation(async () => {
        // Simulate a concurrent edit to an unrelated key in proposal.notes while save is in flight
        (store as any)._experienceRequests.update((list: any[]) =>
          list.map((r) => {
            if (r.id !== 'exp-slug-rollback') return r;
            const parsed = JSON.parse(r.notes);
            return {
              ...r,
              notes: JSON.stringify({
                ...parsed,
                unrelated_key: 'valor-concurrente',
                concurrent_extra: true,
              }),
            };
          }),
        );
        throw new Error('Remote update failed');
      });

      await expect(
        store.saveExperienceChanges('exp-slug-rollback', { slug: 'slug-fallido' }),
      ).rejects.toThrow('Remote update failed');

      const rolledBackProposal = (store as any)
        ._experienceRequests()
        .find((r: any) => r.id === 'exp-slug-rollback');
      expect(rolledBackProposal.slug).toBe('slug-original');
      expect(rolledBackProposal.slugChangedAt).toBe(priorChangedAt);
      expect(rolledBackProposal.slugAliases).toEqual(['alias-previo']);

      const restoredNotes = JSON.parse(rolledBackProposal.notes);
      expect(restoredNotes.slug_changed_at).toBe(priorChangedAt);
      expect(restoredNotes.slug_aliases).toEqual(['alias-previo']);
      expect(restoredNotes.unrelated_key).toBe('valor-concurrente');
      expect(restoredNotes.concurrent_extra).toBe(true);
    });
  });

  describe('past experiences (displayLocation = pasadas) booking block', () => {
    it('should block submitTransfer and submitMercadoPagoPending for a published pasadas experience even when future dates exist', async () => {
      vi.spyOn(expService, 'getExperienceById').mockReturnValue({
        id: 'exp-past-future',
        slug: 'exp-past-future',
        title: 'Experiencia Pasada con Fechas',
        description: 'Descripción',
        region: 'Valle Central y Ambato',
        difficulty: 'Baja',
        durationDays: 1,
        durationLabel: '3 horas',
        altitudeMeters: 850,
        priceArs: 15000,
        priceUsd: 15,
        maxSpotsPerGroup: 10,
        dates: ['2099-08-15'],
        displayLocation: 'pasadas',
        status: 'publicada',
        coverImage: '/assets/images/kayak-club-de-experiencias.jpg',
        galleryImages: [],
        highlights: [],
        included: [],
        isExclusiveClub: false,
      } as any);

      const receipt = new File(['dummy'], 'comprobante.jpg', { type: 'image/jpeg' });
      await expect(
        store.submitTransfer({
          experienceId: 'exp-past-future',
          date: '2099-08-15',
          participants: 1,
          fullName: 'Socio Test',
          email: 'socio@test.com',
          dni: '30111222',
          phone: '3834000000',
          receiptFile: receipt,
        }),
      ).rejects.toThrow(/ya finalizó/i);

      await expect(
        store.submitMercadoPagoPending({
          experienceId: 'exp-past-future',
          date: '2099-08-15',
          participants: 1,
          amountArs: 16800,
          baseAmountArs: 15000,
          surchargeArs: 1800,
          fullName: 'Socio Test',
          email: 'socio@test.com',
          dni: '30111222',
          phone: '3834000000',
          reference: 'MP-PAST-1',
        }),
      ).rejects.toThrow(/ya finalizó/i);
    });
  });
});

