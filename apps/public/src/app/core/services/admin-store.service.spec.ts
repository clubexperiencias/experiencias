import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AdminStoreService } from './admin-store.service';
import { ProviderStoreService } from './provider-store.service';
import { NotificationService } from './notification.service';
import { NewsletterService } from './newsletter.service';
import { ExperienceService } from './experience.service';
import { SUPABASE_CLIENT } from '../supabase/supabase.client';

describe('AdminStoreService - Provider Status Update Flow', () => {
  let adminStore: AdminStoreService;
  let mockSupabase: any;
  let mockNotification: any;
  let mockProviderStore: any;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('CATAMARCA_SUPABASE_URL', 'https://prod-project.supabase.co');
    localStorage.setItem(
      'CATAMARCA_SUPABASE_ANON_KEY',
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.valid_anon_key_for_tests_123456789',
    );

    mockSupabase = {
      from: vi.fn(),
      rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
        onAuthStateChange: vi.fn().mockReturnValue({
          data: { subscription: { unsubscribe: vi.fn() } },
        }),
      },
    };

    mockNotification = {
      notifyProviderApproved: vi.fn().mockResolvedValue({ success: true }),
    };

    mockProviderStore = {
      allProviders: vi.fn().mockReturnValue([]),
      providers: signal([]),
      experienceRequests: vi.fn().mockReturnValue([]),
      syncProviderStatusFromAdmin: vi.fn(),
      loadStoredProviders: vi.fn().mockReturnValue([]),
      reloadFromStorage: vi.fn(),
      syncClubProviderProfile: vi.fn(),
      isProviderDeleted: vi.fn().mockReturnValue(false),
      loadProposalsFromSupabase: vi.fn().mockResolvedValue(undefined),
    };

    TestBed.configureTestingModule({
      providers: [
        AdminStoreService,
        { provide: SUPABASE_CLIENT, useValue: mockSupabase },
        { provide: NotificationService, useValue: mockNotification },
        { provide: ProviderStoreService, useValue: mockProviderStore },
        { provide: NewsletterService, useValue: {} },
        {
          provide: ExperienceService,
          useValue: { getClubProfile: vi.fn(), syncClubExperiencesWithProfile: vi.fn() },
        },
      ],
    });

    adminStore = TestBed.inject(AdminStoreService);
  });

  it('should succeed and notify when exactly 1 row is updated in prestadores', async () => {
    let capturedOptions: any = null;
    const mockUpdateQuery = {
      eq: vi.fn().mockReturnThis(),
      then: vi.fn((resolve: any) => resolve({ data: [{ id: 'prov-1' }], count: 1, error: null })),
    };

    mockSupabase.from = vi.fn((table: string) => {
      if (table === 'prestadores') {
        return {
          update: vi.fn((payload: any, options: any) => {
            capturedOptions = options;
            return mockUpdateQuery;
          }),
        };
      }
      return {};
    });

    // Seed local application
    (adminStore as any)._applications.set([
      {
        id: 'prov-1',
        type: 'prestador',
        status: 'pendiente',
        email: 'guia@test.com',
        fullName: 'Guía Test',
      },
    ]);

    const result = await adminStore.updateApplicationStatus('prov-1', 'prestador', 'aprobado');

    expect(capturedOptions).toEqual({ count: 'exact' });
    expect(mockUpdateQuery.eq).toHaveBeenCalledWith('id', 'prov-1');
    expect(result).toBe(true);
    expect(mockNotification.notifyProviderApproved).toHaveBeenCalledWith({
      fullName: 'Guía Test',
      email: 'guia@test.com',
    });
    expect(mockProviderStore.syncProviderStatusFromAdmin).toHaveBeenCalled();
  });

  it('should fail and not notify when count is not 1 (e.g. 0 rows updated)', async () => {
    const mockUpdateQuery = {
      eq: vi.fn().mockReturnThis(),
      then: vi.fn((resolve: any) => resolve({ data: [], count: 0, error: null })),
    };

    mockSupabase.from = vi.fn((table: string) => {
      if (table === 'prestadores') {
        return {
          update: vi.fn().mockReturnValue(mockUpdateQuery),
        };
      }
      return {};
    });

    (adminStore as any)._applications.set([
      {
        id: 'prov-non-existent',
        type: 'prestador',
        status: 'pendiente',
        email: 'unknown@test.com',
        fullName: 'Desconocido',
      },
    ]);

    const result = await adminStore.updateApplicationStatus(
      'prov-non-existent',
      'prestador',
      'aprobado',
    );

    expect(result).toBe(false);
    expect(mockNotification.notifyProviderApproved).not.toHaveBeenCalled();
    expect(mockProviderStore.syncProviderStatusFromAdmin).not.toHaveBeenCalled();
  });

  it('should fail and not notify when Supabase returns an error', async () => {
    const mockUpdateQuery = {
      eq: vi.fn().mockReturnThis(),
      then: vi.fn((resolve: any) =>
        resolve({ data: null, count: null, error: { message: 'RLS violation' } }),
      ),
    };

    mockSupabase.from = vi.fn((table: string) => {
      if (table === 'prestadores') {
        return {
          update: vi.fn().mockReturnValue(mockUpdateQuery),
        };
      }
      return {};
    });

    (adminStore as any)._applications.set([
      {
        id: 'prov-err',
        type: 'prestador',
        status: 'pendiente',
        email: 'err@test.com',
        fullName: 'Error Test',
      },
    ]);

    const result = await adminStore.updateApplicationStatus('prov-err', 'prestador', 'aprobado');

    expect(result).toBe(false);
    expect(mockNotification.notifyProviderApproved).not.toHaveBeenCalled();
  });

  describe('loadAllMembers waitlist mapping', () => {
    it('should map waitlist members preserving dni, phone, and experiencesWishlist from RPC', async () => {
      mockSupabase.rpc = vi.fn().mockImplementation((fn: string) => {
        if (fn === 'get_admin_all_members') {
          return Promise.resolve({
            data: {
              socios: [],
              waitlist: [
                {
                  id: 'w-1',
                  email: 'prospecto@ejemplo.com',
                  fullName: 'Prospecto Completo',
                  dni: '30111222',
                  phone: '+5493834111222',
                  experiencesWishlist: ['exp-kayak', 'exp-cabalgata'],
                  experiencesOther: 'Trekking guiado',
                  googleLinked: false,
                  paymentsCount: 1,
                  createdAt: '2026-11-01T10:00:00Z',
                },
              ],
            },
            error: null,
          });
        }
        return Promise.resolve({ data: null, error: null });
      });

      await adminStore.loadAllMembers();

      const members = adminStore.members();
      expect(members.length).toBe(1);
      const w = members[0];
      expect(w.id).toBe('w-1');
      expect(w.type).toBe('waitlist');
      expect(w.dni).toBe('30111222');
      expect(w.phone).toBe('+5493834111222');
      expect(w.experiencesWishlist).toEqual(['exp-kayak', 'exp-cabalgata']);
      expect(w.experiencesOther).toBe('Trekking guiado');
      expect(w.converted).toBe(true);
    });

    it('should promote Google-linked waitlist members to socio emergente in admin portal', async () => {
      mockSupabase.rpc = vi.fn().mockImplementation((fn: string) => {
        if (fn === 'get_admin_all_members') {
          return Promise.resolve({
            data: {
              socios: [],
              waitlist: [
                {
                  id: 'w-google',
                  email: 'google-socio@ejemplo.com',
                  fullName: 'Socio Desde Google',
                  dni: null,
                  phone: null,
                  googleLinked: true,
                  paymentsCount: 0,
                  createdAt: '2026-11-01T10:00:00Z',
                },
              ],
            },
            error: null,
          });
        }
        return Promise.resolve({ data: null, error: null });
      });

      await adminStore.loadAllMembers();

      const members = adminStore.members();
      expect(members.length).toBe(1);
      const s = members[0];
      expect(s.id).toBe('w-google');
      expect(s.type).toBe('socio');
      expect(s.membershipTier).toBe('emergente');
      expect(s.googleLinked).toBe(true);
    });

    it('should fallback to placeholders and empty array when waitlist fields are missing or not an array', async () => {
      mockSupabase.rpc = vi.fn().mockImplementation((fn: string) => {
        if (fn === 'get_admin_all_members') {
          return Promise.resolve({
            data: {
              socios: [],
              waitlist: [
                {
                  id: 'w-2',
                  email: 'vacio@ejemplo.com',
                  fullName: '',
                  dni: null,
                  phone: undefined,
                  experiencesWishlist: 'invalid-string-not-array',
                  experiencesOther: null,
                  googleLinked: false,
                  paymentsCount: 0,
                  createdAt: '2026-11-02T10:00:00Z',
                },
              ],
            },
            error: null,
          });
        }
        return Promise.resolve({ data: null, error: null });
      });

      await adminStore.loadAllMembers();

      const members = adminStore.members();
      expect(members.length).toBe(1);
      const w = members[0];
      expect(w.id).toBe('w-2');
      expect(w.dni).toBe('—');
      expect(w.phone).toBe('—');
      expect(w.experiencesWishlist).toEqual([]);
      expect(w.converted).toBe(false);
    });
  });

  describe('AdminStoreService - updateMemberProfile rollback and fallback flow', () => {
    const sampleMember = {
      id: 'usr-1234-uuid',
      email: 'socio@club.com',
      fullName: 'Socio Original',
      dni: '35123456',
      phone: '+5493834111222',
      membershipTier: 'activo' as const,
      type: 'socio' as const,
      position: 1,
      googleLinked: false,
      converted: true,
      experiencesWishlist: [],
      experiencesOther: '',
      paymentsCount: 1,
      totalSpentArs: 10000,
      createdAt: '2026-01-01T00:00:00Z',
    };

    beforeEach(() => {
      // Seed _members via internal signal by loading or setting
      (adminStore as any)._members.set([sampleMember]);
      localStorage.setItem('admin_members_cache', JSON.stringify([sampleMember]));
    });

    it('should successfully update member and persist when Supabase update succeeds with count 1', async () => {
      const eqSpy = vi.fn().mockResolvedValue({ error: null, count: 1 });
      const updateSpy = vi.fn().mockReturnValue({ eq: eqSpy });
      mockSupabase.from.mockReturnValue({ update: updateSpy });

      const res = await adminStore.updateMemberProfile('usr-1234-uuid', {
        fullName: 'Socio Actualizado',
        phone: '+5493834999999',
      });

      expect(res.success).toBe(true);
      const updated = adminStore.getMemberById('usr-1234-uuid');
      expect(updated?.fullName).toBe('Socio Actualizado');
      expect(updated?.phone).toBe('+5493834999999');
      expect(updateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          full_name: 'Socio Actualizado',
          phone: '+5493834999999',
        }),
        { count: 'exact' },
      );
      expect(eqSpy).toHaveBeenCalledWith('id', 'usr-1234-uuid');
    });

    it('should rollback _members and localStorage when primary update returns an error and cannot retry', async () => {
      const eqSpy = vi.fn().mockResolvedValue({
        error: { code: '42501', message: 'permission denied' },
        count: 0,
      });
      const updateSpy = vi.fn().mockReturnValue({ eq: eqSpy });
      mockSupabase.from.mockReturnValue({ update: updateSpy });

      const res = await adminStore.updateMemberProfile('usr-1234-uuid', {
        fullName: 'Nombre Fallido',
      });

      expect(res.success).toBe(false);
      expect(res.error).toBe('permission denied');
      // Verificamos que se restauró el estado original
      const rolledBack = adminStore.getMemberById('usr-1234-uuid');
      expect(rolledBack?.fullName).toBe('Socio Original');
      const cached = JSON.parse(localStorage.getItem('admin_members_cache') || '[]');
      expect(cached[0].fullName).toBe('Socio Original');
    });

    it('should not retry by email on payload/constraint errors (e.g. 23505 unique violation) and rollback', async () => {
      const eqSpy = vi.fn().mockResolvedValue({
        error: { code: '23505', message: 'duplicate key value violates unique constraint' },
        count: 0,
      });
      const updateSpy = vi.fn().mockReturnValue({ eq: eqSpy });
      mockSupabase.from.mockReturnValue({ update: updateSpy });

      const res = await adminStore.updateMemberProfile('usr-1234-uuid', {
        email: 'existente@club.com',
      });

      expect(res.success).toBe(false);
      expect(res.error).toContain('duplicate key');
      // No debe haberse llamado una segunda vez a eq('email', ...)
      expect(eqSpy).toHaveBeenCalledTimes(1);
      expect(eqSpy).toHaveBeenCalledWith('id', 'usr-1234-uuid');

      // Estado restaurado
      expect(adminStore.getMemberById('usr-1234-uuid')?.email).toBe('socio@club.com');
    });

    it('should rollback when update returns count 0 and email fallback also yields count 0', async () => {
      const eqSpy = vi
        .fn()
        .mockResolvedValueOnce({ error: null, count: 0 }) // Primario por id
        .mockResolvedValueOnce({ error: null, count: 0 }); // Fallback por email
      const updateSpy = vi.fn().mockReturnValue({ eq: eqSpy });
      mockSupabase.from.mockReturnValue({ update: updateSpy });

      const res = await adminStore.updateMemberProfile('usr-1234-uuid', {
        fullName: 'No Existe en DB',
      });

      expect(res.success).toBe(false);
      expect(res.error).toContain('No se encontró el registro del socio');
      expect(eqSpy).toHaveBeenCalledTimes(2);

      // Estado restaurado
      expect(adminStore.getMemberById('usr-1234-uuid')?.fullName).toBe('Socio Original');
    });

    it('should succeed when primary ID query updates 0 rows but email fallback succeeds with count 1', async () => {
      const eqSpy = vi
        .fn()
        .mockResolvedValueOnce({ error: null, count: 0 }) // Primario por id no encontró nada
        .mockResolvedValueOnce({ error: null, count: 1 }); // Fallback por email encontró 1 fila
      const updateSpy = vi.fn().mockReturnValue({ eq: eqSpy });
      mockSupabase.from.mockReturnValue({ update: updateSpy });

      const res = await adminStore.updateMemberProfile('usr-1234-uuid', {
        fullName: 'Nombre Resuelto por Email',
      });

      expect(res.success).toBe(true);
      expect(eqSpy).toHaveBeenCalledTimes(2);
      expect(eqSpy).toHaveBeenNthCalledWith(1, 'id', 'usr-1234-uuid');
      expect(eqSpy).toHaveBeenNthCalledWith(2, 'email', 'socio@club.com');

      expect(adminStore.getMemberById('usr-1234-uuid')?.fullName).toBe('Nombre Resuelto por Email');
    });

    it('should invoke select(id) and rollback if returned rows array is empty', async () => {
      const selectSpy = vi.fn().mockResolvedValue({ error: null, data: [] });
      const eqSpy = vi.fn().mockReturnValue({ select: selectSpy });
      const updateSpy = vi.fn().mockReturnValue({ eq: eqSpy });
      mockSupabase.from.mockReturnValue({ update: updateSpy });

      const res = await adminStore.updateMemberProfile('usr-1234-uuid', {
        fullName: 'No Actualizado por Retorno Vacío',
      });

      expect(res.success).toBe(false);
      expect(selectSpy).toHaveBeenCalledWith('id');
      expect(adminStore.getMemberById('usr-1234-uuid')?.fullName).toBe('Socio Original');
      const cached = JSON.parse(localStorage.getItem('admin_members_cache') || '[]');
      expect(cached[0].fullName).toBe('Socio Original');
    });

    it('should invoke select(id) and succeed if returned rows array contains updated row', async () => {
      const selectSpy = vi.fn().mockResolvedValue({ error: null, data: [{ id: 'usr-1234-uuid' }] });
      const eqSpy = vi.fn().mockReturnValue({ select: selectSpy });
      const updateSpy = vi.fn().mockReturnValue({ eq: eqSpy });
      mockSupabase.from.mockReturnValue({ update: updateSpy });

      const res = await adminStore.updateMemberProfile('usr-1234-uuid', {
        fullName: 'Actualizado Con Select Id',
      });

      expect(res.success).toBe(true);
      expect(selectSpy).toHaveBeenCalledWith('id');
      expect(adminStore.getMemberById('usr-1234-uuid')?.fullName).toBe('Actualizado Con Select Id');
    });

    it('should rollback when an unhandled exception is thrown during persistence', async () => {
      mockSupabase.from.mockImplementation(() => {
        throw new Error('Crash de conexión');
      });

      const res = await adminStore.updateMemberProfile('usr-1234-uuid', {
        fullName: 'Nombre Crash',
      });

      expect(res.success).toBe(false);
      expect(res.error).toBe('Crash de conexión');
      expect(adminStore.getMemberById('usr-1234-uuid')?.fullName).toBe('Socio Original');
    });

    it('should derive type and position correctly from membershipTier and preserve payment-derived converted', async () => {
      const eqSpy = vi.fn().mockResolvedValue({ error: null, count: 1 });
      const updateSpy = vi.fn().mockReturnValue({ eq: eqSpy });
      mockSupabase.from.mockReturnValue({ update: updateSpy });

      // Transición a waitlist: debe derivar type = 'waitlist', position = undefined, payload position = null
      const resWaitlist = await adminStore.updateMemberProfile('usr-1234-uuid', {
        membershipTier: 'waitlist',
        converted: false as any, // Intento de alterar converted
      });

      expect(resWaitlist.success).toBe(true);
      const waitlistMember = adminStore.getMemberById('usr-1234-uuid');
      expect(waitlistMember?.type).toBe('waitlist');
      expect(waitlistMember?.position).toBeUndefined();
      // converted debe seguir siendo true (derivado de pagos)
      expect(waitlistMember?.converted).toBe(true);
      expect(updateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          membership_tier: 'waitlist',
          position: null,
        }),
        { count: 'exact' },
      );

      // Transición de vuelta a socio activo con número de socio
      const resActivo = await adminStore.updateMemberProfile('usr-1234-uuid', {
        membershipTier: 'activo',
        position: 42,
      });

      expect(resActivo.success).toBe(true);
      const activeMember = adminStore.getMemberById('usr-1234-uuid');
      expect(activeMember?.type).toBe('socio');
      expect(activeMember?.position).toBe(42);
      expect(activeMember?.converted).toBe(true);
      expect(updateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          membership_tier: 'activo',
          position: 42,
        }),
        { count: 'exact' },
      );
    });
  });

  describe('AdminStoreService - deleteMemberProfile', () => {
    const memberA = {
      id: 'usr-1111-uuid',
      email: 'shared@club.com',
      fullName: 'Socio A',
      dni: '35123456',
      phone: '+5493834111222',
      membershipTier: 'activo' as const,
      type: 'socio' as const,
      position: 1,
      googleLinked: false,
      converted: true,
      experiencesWishlist: [],
      experiencesOther: '',
      paymentsCount: 1,
      totalSpentArs: 10000,
      createdAt: '2026-01-01T00:00:00Z',
    };

    const memberB = {
      id: 'usr-2222-uuid',
      email: 'shared@club.com',
      fullName: 'Socio B',
      dni: '35999888',
      phone: '+5493834333444',
      membershipTier: 'activo' as const,
      type: 'socio' as const,
      position: 2,
      googleLinked: false,
      converted: true,
      experiencesWishlist: [],
      experiencesOther: '',
      paymentsCount: 1,
      totalSpentArs: 10000,
      createdAt: '2026-01-02T00:00:00Z',
    };

    beforeEach(() => {
      (adminStore as any)._members.set([memberA, memberB]);
      localStorage.setItem('admin_members_cache', JSON.stringify([memberA, memberB]));
    });

    it('should delete only the intended member from local state when members share email', async () => {
      const eqSpy = vi.fn().mockResolvedValue({ error: null, count: 1, data: [{ id: 'usr-1111-uuid' }] });
      const deleteSpy = vi.fn().mockReturnValue({ eq: eqSpy, select: vi.fn().mockReturnValue({ eq: eqSpy }) });
      mockSupabase.from.mockReturnValue({ delete: deleteSpy });

      const res = await adminStore.deleteMemberProfile('usr-1111-uuid');

      expect(res.success).toBe(true);
      expect(adminStore.getMemberById('usr-1111-uuid')).toBeUndefined();
      expect(adminStore.getMemberById('usr-2222-uuid')).toBeDefined();
      expect(adminStore.members().length).toBe(1);
    });

    it('should rollback local state if Supabase delete returns an error', async () => {
      const eqSpy = vi.fn().mockResolvedValue({ error: { message: 'DB constraint violation' } });
      const deleteSpy = vi.fn().mockReturnValue({ eq: eqSpy });
      mockSupabase.from.mockReturnValue({ delete: deleteSpy });

      const res = await adminStore.deleteMemberProfile('usr-1111-uuid');

      expect(res.success).toBe(false);
      expect(res.error).toBe('DB constraint violation');
      expect(adminStore.getMemberById('usr-1111-uuid')).toBeDefined();
      expect(adminStore.members().length).toBe(2);
    });

    it('should rollback local state if Supabase delete deletes 0 rows', async () => {
      const eqSpy = vi.fn().mockResolvedValue({ error: null, count: 0, data: [] });
      const deleteSpy = vi.fn().mockReturnValue({ eq: eqSpy });
      mockSupabase.from.mockReturnValue({ delete: deleteSpy });

      const res = await adminStore.deleteMemberProfile('usr-1111-uuid');

      expect(res.success).toBe(false);
      expect(res.error).toContain('No se encontró el registro');
      expect(adminStore.getMemberById('usr-1111-uuid')).toBeDefined();
      expect(adminStore.members().length).toBe(2);
    });

    it('should rollback local state if Supabase delete throws an exception', async () => {
      const eqSpy = vi.fn().mockRejectedValue(new Error('Network failure'));
      const deleteSpy = vi.fn().mockReturnValue({ eq: eqSpy });
      mockSupabase.from.mockReturnValue({ delete: deleteSpy });

      const res = await adminStore.deleteMemberProfile('usr-1111-uuid');

      expect(res.success).toBe(false);
      expect(res.error).toBe('Network failure');
      expect(adminStore.getMemberById('usr-1111-uuid')).toBeDefined();
      expect(adminStore.members().length).toBe(2);
    });
  });

  describe('USD Exchange Rate Management', () => {
    it('should normalize accepted rates once and synchronize signal, localStorage, and club profile', () => {
      adminStore.setUsdExchangeRate(1450.75);
      expect(adminStore.usdExchangeRate()).toBe(1451);
      expect(adminStore.clubProfile().usdExchangeRate).toBe(1451);
      expect(localStorage.getItem('catamarca_usd_exchange_rate_v1')).toBe('1451');
    });

    it('should reject non-finite and non-positive rates without mutating existing rate', () => {
      adminStore.setUsdExchangeRate(1350);
      expect(adminStore.usdExchangeRate()).toBe(1350);

      adminStore.setUsdExchangeRate(0);
      expect(adminStore.usdExchangeRate()).toBe(1350);

      adminStore.setUsdExchangeRate(-200);
      expect(adminStore.usdExchangeRate()).toBe(1350);

      adminStore.setUsdExchangeRate(NaN);
      expect(adminStore.usdExchangeRate()).toBe(1350);

      adminStore.setUsdExchangeRate(Infinity);
      expect(adminStore.usdExchangeRate()).toBe(1350);

      adminStore.setUsdExchangeRate(0.4);
      expect(adminStore.usdExchangeRate()).toBe(1350);
    });

    it('should consistently use validated rounded rate in signal, merged data, and notes on updateClubProfile success', async () => {
      let capturedPayload: any = null;
      (adminStore as any).supabase.from = vi.fn().mockReturnValue({
        update: vi.fn().mockImplementation((payload: any) => {
          capturedPayload = payload;
          return {
            eq: vi.fn().mockReturnValue({
              select: vi.fn().mockResolvedValue({ data: [{ ...payload, id: 'club-1' }], error: null }),
            }),
          };
        }),
      });

      const res = await adminStore.updateClubProfile({ usdExchangeRate: 1550.6 });
      expect(res.success).toBe(true);
      expect(adminStore.usdExchangeRate()).toBe(1551);
      expect(adminStore.clubProfile().usdExchangeRate).toBe(1551);
      const notes = JSON.parse(capturedPayload.notes);
      expect(notes.usd_exchange_rate).toBe(1551);
    });

    it('should keep USD exchange rate unchanged if updateClubProfile fails on database write', async () => {
      adminStore.setUsdExchangeRate(1300);
      expect(adminStore.usdExchangeRate()).toBe(1300);

      (adminStore as any).supabase.from = vi.fn().mockReturnValue({
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            select: vi.fn().mockResolvedValue({ data: null, error: { message: 'Database connection failed' } }),
          }),
        }),
      });

      const res = await adminStore.updateClubProfile({ usdExchangeRate: 1600 });
      expect(res.success).toBe(false);
      expect(adminStore.usdExchangeRate()).toBe(1300);
      expect(adminStore.clubProfile().usdExchangeRate).toBe(1300);
    });

    it('should persist editable address in notes, signal, and local storage on updateClubProfile', async () => {
      let capturedPayload: any = null;
      (adminStore as any).supabase.from = vi.fn().mockReturnValue({
        update: vi.fn().mockImplementation((payload: any) => {
          capturedPayload = payload;
          return {
            eq: vi.fn().mockReturnValue({
              select: vi.fn().mockResolvedValue({ data: [{ ...payload, id: 'club-1' }], error: null }),
            }),
          };
        }),
      });

      const res = await adminStore.updateClubProfile({ address: 'Av. Virgen del Valle 123, Catamarca' });
      expect(res.success).toBe(true);
      expect(adminStore.clubProfile().address).toBe('Av. Virgen del Valle 123, Catamarca');
      const parsedNotes = JSON.parse(capturedPayload.notes);
      expect(parsedNotes.address).toBe('Av. Virgen del Valle 123, Catamarca');

      const savedLocal = JSON.parse(localStorage.getItem('catamarca_club_official_profile_v1') || '{}');
      expect(savedLocal.address).toBe('Av. Virgen del Valle 123, Catamarca');
    });

    it('should restore editable address from remote notes on loadClubProfile and persist it in local storage', async () => {
      (adminStore as any).activeLoadClubProfilePromise = null;
      (adminStore as any).supabase.from = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: 'club-remote-1',
                name: 'Club de Experiencias',
                slug: 'club-de-experiencias',
                notes: JSON.stringify({
                  system: 'configuracion_club',
                  usd_exchange_rate: 1450,
                  address: 'Esquiu 456, San Fernando del Valle',
                }),
              },
              error: null,
            }),
          }),
        }),
      });

      await adminStore.loadClubProfile();
      expect(adminStore.clubProfile().address).toBe('Esquiu 456, San Fernando del Valle');
      expect(adminStore.clubProfile().usdExchangeRate).toBe(1450);

      const savedLocal = JSON.parse(localStorage.getItem('catamarca_club_official_profile_v1') || '{}');
      expect(savedLocal.address).toBe('Esquiu 456, San Fernando del Valle');
    });

    it('should clear activeLoadClubProfilePromise even if query fails synchronously and avoid caching settled promise', async () => {
      (adminStore as any).activeLoadClubProfilePromise = null;
      (adminStore as any).supabase.from = vi.fn().mockImplementation(() => {
        throw new Error('Synchronous query failure');
      });

      await adminStore.loadClubProfile();
      expect((adminStore as any).activeLoadClubProfilePromise).toBeNull();
      expect(adminStore.isLoadingClubProfile()).toBe(false);
    });

    it('should merge latest remote notes preserving free text, metadata, and pausedByBajaExpIds on updateClubProfile', async () => {
      let capturedPayload: any = null;
      const remoteNotesJson = JSON.stringify({
        system: 'legacy_system',
        customMeta: 'preserved_value',
        pausedByBajaExpIds: ['exp-1', 'exp-2'],
        text: 'Notas importantes del prestador oficial',
      });

      (adminStore as any).supabase.from = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { notes: remoteNotesJson },
              error: null,
            }),
          }),
        }),
        update: vi.fn().mockImplementation((payload: any) => {
          capturedPayload = payload;
          return {
            eq: vi.fn().mockReturnValue({
              select: vi.fn().mockResolvedValue({ data: [{ ...payload, id: 'club-1' }], error: null }),
            }),
          };
        }),
      });

      const res = await adminStore.updateClubProfile({
        usdExchangeRate: 1420,
        address: 'Nueva Sede Central',
      });

      expect(res.success).toBe(true);
      expect(capturedPayload).not.toBeNull();
      const parsedNotes = JSON.parse(capturedPayload.notes);
      expect(parsedNotes.system).toBe('configuracion_club');
      expect(parsedNotes.usd_exchange_rate).toBe(1420);
      expect(parsedNotes.address).toBe('Nueva Sede Central');
      expect(parsedNotes.customMeta).toBe('preserved_value');
      expect(parsedNotes.pausedByBajaExpIds).toEqual(['exp-1', 'exp-2']);
      expect(parsedNotes.text).toBe('Notas importantes del prestador oficial');
    });

    it('should preserve non-JSON free text in remote notes under text property when updating club profile', async () => {
      let capturedPayload: any = null;
      const rawTextNotes = 'Texto plano de notas ingresado previamente';

      (adminStore as any).supabase.from = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { notes: rawTextNotes },
              error: null,
            }),
          }),
        }),
        update: vi.fn().mockImplementation((payload: any) => {
          capturedPayload = payload;
          return {
            eq: vi.fn().mockReturnValue({
              select: vi.fn().mockResolvedValue({ data: [{ ...payload, id: 'club-1' }], error: null }),
            }),
          };
        }),
      });

      const res = await adminStore.updateClubProfile({
        usdExchangeRate: 1430,
      });

      expect(res.success).toBe(true);
      const parsedNotes = JSON.parse(capturedPayload.notes);
      expect(parsedNotes.text).toBe(rawTextNotes);
      expect(parsedNotes.usd_exchange_rate).toBe(1430);
      expect(parsedNotes.system).toBe('configuracion_club');
    });

    it('should remove address from notes when saving a blank address on updateClubProfile, preserving other notes fields', async () => {
      let capturedPayload: any = null;
      const remoteNotesJson = JSON.stringify({
        system: 'legacy_system',
        customMeta: 'preserved_value',
        pausedByBajaExpIds: ['exp-1'],
        address: 'Calle Anterior 123',
      });

      (adminStore as any).supabase.from = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { notes: remoteNotesJson },
              error: null,
            }),
          }),
        }),
        update: vi.fn().mockImplementation((payload: any) => {
          capturedPayload = payload;
          return {
            eq: vi.fn().mockReturnValue({
              select: vi.fn().mockResolvedValue({ data: [{ ...payload, id: 'club-1' }], error: null }),
            }),
          };
        }),
      });

      const res = await adminStore.updateClubProfile({
        address: '   ',
      });

      expect(res.success).toBe(true);
      expect(capturedPayload).not.toBeNull();
      const parsedNotes = JSON.parse(capturedPayload.notes);
      expect(parsedNotes.address).toBeUndefined();
      expect('address' in parsedNotes).toBe(false);
      expect(parsedNotes.system).toBe('configuracion_club');
      expect(parsedNotes.customMeta).toBe('preserved_value');
      expect(parsedNotes.pausedByBajaExpIds).toEqual(['exp-1']);
    });
  });

  describe('allRegisteredProviders - application match predicate', () => {
    it('should match only provider applications and not allow founder application to suppress provider application', () => {
      const providersSignal = signal<any[]>([
        {
          id: 'prov-1',
          name: 'Guía Dual',
          email: 'dual@test.com',
          phone: '',
          cbuAlias: '',
          cuitDni: '',
          bankName: '',
          agency: '',
          status: 'aprobado',
        },
      ]);
      mockProviderStore.providers = providersSignal;

      // Founder application comes FIRST, provider application comes SECOND
      (adminStore as any)._applications.set([
        {
          id: 'app-founder-1',
          type: 'fundador',
          fullName: 'Socio Fundador',
          email: 'dual@test.com',
          phone: '—',
          status: 'aprobado',
        },
        {
          id: 'app-prov-1',
          type: 'prestador',
          fullName: 'Guía Dual Completo',
          email: 'dual@test.com',
          phone: '+5493834112233',
          cbuAlias: 'dual.cbu.alias',
          cuitDni: '20-11223344-9',
          bankName: 'Banco Macro',
          agency: 'Aventuras Duales',
          status: 'aprobado',
        },
      ]);

      const registered = adminStore.allRegisteredProviders();
      const prov = registered.find((p) => p.email === 'dual@test.com');
      expect(prov).toBeDefined();
      expect(prov?.phone).toBe('+5493834112233');
      expect(prov?.cbuAlias).toBe('dual.cbu.alias');
      expect(prov?.cuitDni).toBe('20-11223344-9');
      expect(prov?.bankName).toBe('Banco Macro');
      expect(prov?.agency).toBe('Aventuras Duales');
    });

    it('should propagate mpConnected, mpCollectorId, and mpNickname to allRegisteredProviders', () => {
      (adminStore as any)._applications.set([
        {
          id: 'app-prov-mp',
          type: 'prestador',
          fullName: 'Guía con Mercado Pago',
          email: 'guiamp@test.com',
          phone: '+5493834999999',
          status: 'aprobado',
          mpConnected: true,
          mpCollectorId: 'MP-COLLECTOR-12345',
          mpNickname: 'Guia MP Oficial',
        },
      ]);

      const registered = adminStore.allRegisteredProviders();
      const prov = registered.find((p) => p.email === 'guiamp@test.com');
      expect(prov).toBeDefined();
      expect(prov?.mpConnected).toBe(true);
      expect(prov?.mpCollectorId).toBe('MP-COLLECTOR-12345');
      expect(prov?.mpNickname).toBe('Guia MP Oficial');
    });

    it('should prioritize provider live mpConnected over stale application mpConnected in allRegisteredProviders', () => {
      const mockProvStore = (adminStore as any).providerStore;
      mockProvStore.providers.set([
        {
          id: 'prov-live-mp',
          email: 'live@prestador.com',
          name: 'Prestador Live',
          status: 'aprobado',
          mpConnected: true,
          mpCollectorId: 'MP-LIVE-COLLECTOR',
          mpNickname: 'Live Nickname',
        },
      ]);

      (adminStore as any)._applications.set([
        {
          id: 'app-stale-mp',
          type: 'prestador',
          email: 'live@prestador.com',
          fullName: 'Prestador Live App',
          status: 'aprobado',
          mpConnected: false,
          mpCollectorId: 'MP-STALE-COLLECTOR',
          mpNickname: 'Stale Nickname',
        },
      ]);

      const registered = adminStore.allRegisteredProviders();
      const prov = registered.find((p) => p.email === 'live@prestador.com');
      expect(prov).toBeDefined();
      expect(prov?.mpConnected).toBe(true);
      expect(prov?.mpCollectorId).toBe('MP-LIVE-COLLECTOR');
      expect(prov?.mpNickname).toBe('Live Nickname');
    });

    it('should synchronize application mp fields when provider is updated', () => {
      const mockProvStore = (adminStore as any).providerStore;
      (adminStore as any)._applications.set([
        {
          id: 'app-sync-test',
          type: 'prestador',
          email: 'test-sync@prestador.com',
          fullName: 'Prestador Sync App',
          status: 'aprobado',
          mpConnected: false,
          mpCollectorId: '',
        },
      ]);

      expect(typeof mockProvStore.onProviderUpdated).toBe('function');
      mockProvStore.onProviderUpdated(
        { email: 'test-sync@prestador.com' },
        {
          mpConnected: true,
          mpCollectorId: 'COLLECTOR-SYNCED-123',
          mpNickname: 'Nickname Synced',
        },
      );

      const apps = (adminStore as any)._applications();
      const matchingApp = apps.find((a: any) => a.email === 'test-sync@prestador.com');
      expect(matchingApp).toBeDefined();
      expect(matchingApp.mpConnected).toBe(true);
      expect(matchingApp.mpCollectorId).toBe('COLLECTOR-SYNCED-123');
      expect(matchingApp.mpNickname).toBe('Nickname Synced');
    });

    describe('loadAllApplications - Mercado Pago synthetic collector ID rejection', () => {
      it('should reject synthetic collector ID in notes and keep mpConnected false', async () => {
        mockSupabase.from = vi.fn((table: string) => ({
          select: vi.fn().mockReturnValue({
            order: vi.fn().mockImplementation(() => {
              if (table === 'prestadores') {
                return Promise.resolve({
                  data: [
                    {
                      id: 'prov-synth-notes',
                      name: 'Synth Notes Provider',
                      email: 'synth-notes@test.com',
                      status: 'aprobado',
                      notes: JSON.stringify({
                        mp_connected: true,
                        mp_collector_id: 'mp-col-demo-123',
                        mp_nickname: 'Demo Collector',
                      }),
                    },
                  ],
                  error: null,
                });
              }
              return Promise.resolve({ data: [], error: null });
            }),
          }),
        }));

        await adminStore.loadAllApplications();

        const apps = (adminStore as any)._applications();
        const app = apps.find((a: any) => a.id === 'prov-synth-notes');
        expect(app).toBeDefined();
        expect(app.mpConnected).toBe(false);
        expect(app.mpCollectorId).toBeUndefined();
        expect(app.mpNickname).toBe('Demo Collector');
      });

      it('should reject synthetic collector ID in top-level fields and keep mpConnected false', async () => {
        mockSupabase.from = vi.fn((table: string) => ({
          select: vi.fn().mockReturnValue({
            order: vi.fn().mockImplementation(() => {
              if (table === 'prestadores') {
                return Promise.resolve({
                  data: [
                    {
                      id: 'prov-synth-top',
                      name: 'Synth Top Provider',
                      email: 'synth-top@test.com',
                      status: 'aprobado',
                      mp_connected: true,
                      mp_collector_id: 'mp-col-fallback-999',
                      mp_nickname: 'Demo Fallback',
                    },
                  ],
                  error: null,
                });
              }
              return Promise.resolve({ data: [], error: null });
            }),
          }),
        }));

        await adminStore.loadAllApplications();

        const apps = (adminStore as any)._applications();
        const app = apps.find((a: any) => a.id === 'prov-synth-top');
        expect(app).toBeDefined();
        expect(app.mpConnected).toBe(false);
        expect(app.mpCollectorId).toBeUndefined();
        expect(app.mpNickname).toBe('Demo Fallback');
      });

      it('should accept valid non-synthetic collector ID in notes or top-level and set mpConnected true', async () => {
        mockSupabase.from = vi.fn((table: string) => ({
          select: vi.fn().mockReturnValue({
            order: vi.fn().mockImplementation(() => {
              if (table === 'prestadores') {
                return Promise.resolve({
                  data: [
                    {
                      id: 'prov-valid-notes',
                      name: 'Valid Provider Notes',
                      email: 'valid-notes@test.com',
                      status: 'aprobado',
                      notes: JSON.stringify({
                        mp_connected: true,
                        mp_collector_id: '123456789',
                        mp_nickname: 'Valid MP',
                      }),
                    },
                    {
                      id: 'prov-valid-top',
                      name: 'Valid Provider Top',
                      email: 'valid-top@test.com',
                      status: 'aprobado',
                      mp_connected: true,
                      mp_collector_id: '987654321',
                      mp_nickname: 'Valid Top MP',
                    },
                  ],
                  error: null,
                });
              }
              return Promise.resolve({ data: [], error: null });
            }),
          }),
        }));

        await adminStore.loadAllApplications();

        const apps = (adminStore as any)._applications();
        const appNotes = apps.find((a: any) => a.id === 'prov-valid-notes');
        expect(appNotes).toBeDefined();
        expect(appNotes.mpConnected).toBe(true);
        expect(appNotes.mpCollectorId).toBe('123456789');
        expect(appNotes.mpNickname).toBe('Valid MP');

        const appTop = apps.find((a: any) => a.id === 'prov-valid-top');
        expect(appTop).toBeDefined();
        expect(appTop.mpConnected).toBe(true);
        expect(appTop.mpCollectorId).toBe('987654321');
        expect(appTop.mpNickname).toBe('Valid Top MP');
      });
    });
  });

  describe('sortMembersDesc', () => {
    it('should sort members with latest registrations and highest positions first', () => {
      const input: any[] = [
        { id: '1', position: 1, createdAt: '2024-01-01T00:00:00Z' },
        { id: '3', position: 3, createdAt: '2026-11-20T00:00:00Z' },
        { id: '2', position: 2, createdAt: '2025-06-01T00:00:00Z' },
        { id: '4', position: 4, createdAt: '2026-11-20T00:00:00Z' },
      ];

      const sorted = adminStore.sortMembersDesc(input);
      expect(sorted.map((m) => m.id)).toEqual(['4', '3', '2', '1']);
    });
  });

  describe('ensureMemberPositions', () => {
    it('should assign next sequential position to socios or Google-linked members without position', () => {
      const input: any[] = [
        { id: 'soc-1', type: 'socio', position: 101, googleLinked: true },
        { id: 'soc-missing-pos', type: 'socio', position: null, googleLinked: true, membershipTier: 'emergente' },
        { id: 'wl-unlinked', type: 'waitlist', position: null, googleLinked: false, membershipTier: 'waitlist' },
      ];

      const result = adminStore.ensureMemberPositions(input);
      expect(result[0].position).toBe(101);
      expect(result[1].position).toBe(102);
      expect(result[1].type).toBe('socio');
      expect(result[2].position).toBeFalsy();
    });

    it('should normalize outlier positions (>= 500) to the real correlative position sequence', () => {
      const input: any[] = [
        { id: 'soc-1', type: 'socio', position: 104, googleLinked: true },
        { id: 'soc-outlier', type: 'socio', position: 660, googleLinked: true, membershipTier: 'emergente' },
      ];

      const result = adminStore.ensureMemberPositions(input);
      expect(result[0].position).toBe(104);
      expect(result[1].position).toBe(105);
    });

    it('should consider occupied positions >= 500 and not reuse 500 when reached during allocation', () => {
      const input: any[] = [
        { id: 'soc-1', type: 'socio', position: 499, googleLinked: true },
        { id: 'non-socio-reserved', type: 'waitlist', position: 500, googleLinked: false, membershipTier: 'waitlist' },
        { id: 'soc-new', type: 'socio', position: null, googleLinked: true, membershipTier: 'emergente' },
      ];

      const result = adminStore.ensureMemberPositions(input);
      expect(result[0].position).toBe(499);
      expect(result[1].position).toBe(500);
      expect(result[2].position).toBe(501);
    });

    it('should consume and handle direct-table position update error and revert in-memory state', async () => {
      const updateSpy = vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ error: { message: 'Database write error' } }),
      });
      (adminStore as any).supabase = {
        from: (table: string) => {
          if (table === 'socios') return { update: updateSpy };
          return {};
        },
      };

      const input: any[] = [
        { id: 'soc-failed', type: 'socio', position: 660, googleLinked: true, membershipTier: 'emergente' },
      ];

      (adminStore as any)._members.set([{ ...input[0] }]);

      const result = adminStore.ensureMemberPositions(input);
      expect(result[0].position).toBe(100);

      // Wait for promise microtasks to settle
      await new Promise((resolve) => setTimeout(resolve, 10));

      const memberInStore = adminStore.members().find((m) => m.id === 'soc-failed');
      expect(memberInStore?.position).toBe(660);
    });
  });
});
