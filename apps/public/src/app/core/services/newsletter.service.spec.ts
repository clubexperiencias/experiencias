import { TestBed } from '@angular/core/testing';
import { NewsletterService } from './newsletter.service';
import { SUPABASE_CLIENT } from '../supabase/supabase.client';

describe('NewsletterService - recordWaitlistProspect', () => {
  let service: NewsletterService;
  let mockSupabase: any;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('CATAMARCA_SUPABASE_URL', 'https://prod-project.supabase.co');
    localStorage.setItem(
      'CATAMARCA_SUPABASE_ANON_KEY',
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.valid_anon_key_for_tests_123456789',
    );

    mockSupabase = {
      rpc: vi.fn(),
      from: vi.fn().mockReturnValue({
        upsert: vi.fn(),
      }),
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
        onAuthStateChange: vi.fn().mockReturnValue({
          data: { subscription: { unsubscribe: vi.fn() } },
        }),
      },
    };

    TestBed.configureTestingModule({
      providers: [
        NewsletterService,
        { provide: SUPABASE_CLIENT, useValue: mockSupabase },
      ],
    });

    service = TestBed.inject(NewsletterService);
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('should succeed when RPC succeeds', async () => {
    mockSupabase.rpc.mockResolvedValue({ data: null, error: null });

    const result = await service.recordWaitlistProspect('prospect@example.com');

    expect(result.success).toBe(true);
    expect(result.email).toBe('prospect@example.com');
    expect(service.errorMessage()).toBeNull();
    expect(service.lastProspectEmail()).toBe('prospect@example.com');
  });

  it('should succeed when RPC fails but fallback socios upsert succeeds', async () => {
    mockSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'RPC not available' } });
    const upsertSpy = vi.fn().mockResolvedValue({ data: null, error: null });
    mockSupabase.from.mockReturnValue({ upsert: upsertSpy });

    const result = await service.recordWaitlistProspect('prospect@example.com');

    expect(result.success).toBe(true);
    expect(result.email).toBe('prospect@example.com');
    expect(upsertSpy).toHaveBeenCalledWith(
      { email: 'prospect@example.com', membership_tier: 'waitlist' },
      { onConflict: 'email', ignoreDuplicates: true },
    );
    expect(service.errorMessage()).toBeNull();
    expect(service.lastProspectEmail()).toBe('prospect@example.com');
  });

  it('should fail and surface error message when both RPC and fallback upsert fail', async () => {
    mockSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'RPC not found' } });
    const upsertSpy = vi.fn().mockResolvedValue({
      data: null,
      error: { message: 'Network connection failed' },
    });
    mockSupabase.from.mockReturnValue({ upsert: upsertSpy });

    const result = await service.recordWaitlistProspect('prospect@example.com');

    expect(result.success).toBe(false);
    expect(result.email).toBe('prospect@example.com');
    expect(result.message).toBeTruthy();
    expect(service.errorMessage()).toBe(result.message);
    expect(service.lastProspectEmail()).toBe('');
  });

  it('should fail and surface error message when Supabase throws an exception', async () => {
    mockSupabase.rpc.mockRejectedValue(new Error('Fatal connection timeout'));

    const result = await service.recordWaitlistProspect('prospect@example.com');

    expect(result.success).toBe(false);
    expect(result.email).toBe('prospect@example.com');
    expect(result.message).toBeTruthy();
    expect(service.errorMessage()).toBe(result.message);
    expect(service.lastProspectEmail()).toBe('');
  });
});

describe('NewsletterService - submitProviderApplication', () => {
  let service: NewsletterService;
  let mockSupabase: any;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('CATAMARCA_SUPABASE_URL', 'https://prod-project.supabase.co');
    localStorage.setItem(
      'CATAMARCA_SUPABASE_ANON_KEY',
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.valid_anon_key_for_tests_123456789',
    );

    mockSupabase = {
      from: vi.fn(),
      rpc: vi.fn().mockResolvedValue({ data: { status: 'unregistered' }, error: null }),
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
        onAuthStateChange: vi.fn().mockReturnValue({
          data: { subscription: { unsubscribe: vi.fn() } },
        }),
      },
    };

    TestBed.configureTestingModule({
      providers: [
        NewsletterService,
        { provide: SUPABASE_CLIENT, useValue: mockSupabase },
      ],
    });

    service = TestBed.inject(NewsletterService);
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('should use insert on prestadores rather than upsert', async () => {
    const insertSpy = vi.fn().mockResolvedValue({ data: null, error: null });
    const upsertSpy = vi.fn();
    mockSupabase.from.mockReturnValue({
      insert: insertSpy,
      upsert: upsertSpy,
    });

    const res = await service.submitProviderApplication({
      fullName: 'Guía Juan',
      category: 'guia_montaña',
      region: 'Puna',
      email: 'juan@guia.com',
      phone: '3834123456',
      website: 'https://guiajuan.com',
      description: 'Guía de alta montaña',
    });

    expect(res.success).toBe(true);
    expect(mockSupabase.from).toHaveBeenCalledWith('prestadores');
    expect(insertSpy).toHaveBeenCalledWith({
      email: 'juan@guia.com',
      name: 'Guía Juan',
      phone: '3834123456',
      category: 'guia_montaña',
      region: 'Puna',
      website: 'https://guiajuan.com',
      description: 'Guía de alta montaña',
      status: 'pendiente',
      active: false,
    });
    expect(upsertSpy).not.toHaveBeenCalled();
  });

  it('should return failure when insert on prestadores fails', async () => {
    const insertSpy = vi.fn().mockResolvedValue({ data: null, error: { message: 'RLS violation' } });
    mockSupabase.from.mockReturnValue({
      insert: insertSpy,
    });

    const res = await service.submitProviderApplication({
      fullName: 'Guía Juan',
      category: 'guia_montaña',
      region: 'Puna',
      email: 'juan@guia.com',
      phone: '3834123456',
      website: 'https://guiajuan.com',
      description: 'Guía de alta montaña',
    });

    expect(res.success).toBe(false);
  });

  it('should securely detect existing pending application via RPC without SELECT or upsert', async () => {
    mockSupabase.rpc.mockResolvedValue({ data: { status: 'pending' }, error: null });
    const insertSpy = vi.fn();
    mockSupabase.from.mockReturnValue({ insert: insertSpy });

    const res = await service.submitProviderApplication({
      fullName: 'Guía Existente',
      category: 'guia_montaña',
      region: 'Puna',
      email: 'pendiente@guia.com',
      phone: '3834123456',
      website: '',
      description: '',
    });

    expect(res.success).toBe(false);
    expect(res.alreadyRegistered).toBe(true);
    expect(res.message).toContain('revisión');
    expect(mockSupabase.rpc).toHaveBeenCalledWith('check_provider_status', {
      p_email: 'pendiente@guia.com',
    });
    expect(insertSpy).not.toHaveBeenCalled();
  });

  it('should securely detect existing approved provider via RPC without SELECT or upsert', async () => {
    mockSupabase.rpc.mockResolvedValue({ data: { status: 'approved' }, error: null });
    const insertSpy = vi.fn();
    mockSupabase.from.mockReturnValue({ insert: insertSpy });

    const res = await service.submitProviderApplication({
      fullName: 'Guía Aprobado',
      category: 'guia_montaña',
      region: 'Puna',
      email: 'aprobado@guia.com',
      phone: '3834123456',
      website: '',
      description: '',
    });

    expect(res.success).toBe(false);
    expect(res.alreadyRegistered).toBe(true);
    expect(res.message).toContain('ya pertenece a un prestador');
    expect(insertSpy).not.toHaveBeenCalled();
  });

  it('should securely detect inactive/dado_de_baja provider via RPC', async () => {
    mockSupabase.rpc.mockResolvedValue({ data: { status: 'inactive' }, error: null });
    const insertSpy = vi.fn();
    mockSupabase.from.mockReturnValue({ insert: insertSpy });

    const res = await service.submitProviderApplication({
      fullName: 'Guía Inactivo',
      category: 'guia_montaña',
      region: 'Puna',
      email: 'baja@guia.com',
      phone: '3834123456',
      website: '',
      description: '',
    });

    expect(res.success).toBe(false);
    expect(res.alreadyRegistered).toBe(true);
    expect(res.message).toContain('dada de baja');
    expect(insertSpy).not.toHaveBeenCalled();
  });

  it('should handle duplicate key constraint on insert securely without throwing', async () => {
    const insertSpy = vi.fn().mockResolvedValue({
      data: null,
      error: { code: '23505', message: 'duplicate key value violates unique constraint prestadores_email_key' },
    });
    mockSupabase.from.mockReturnValue({ insert: insertSpy });

    const res = await service.submitProviderApplication({
      fullName: 'Guía Juan',
      category: 'guia_montaña',
      region: 'Puna',
      email: 'juan@guia.com',
      phone: '3834123456',
      website: '',
      description: '',
    });

    expect(res.success).toBe(false);
    expect(res.alreadyRegistered).toBe(true);
    expect(res.message).toContain('Ya existe una postulación o registro');
  });

  it('should handle invalid_email from fallback RPC and return rpcRes.message', async () => {
    const insertSpy = vi.fn().mockResolvedValue({
      data: null,
      error: { code: '42501', message: 'permission denied for table prestadores' },
    });
    mockSupabase.from.mockReturnValue({ insert: insertSpy });
    mockSupabase.rpc.mockImplementation((name: string) => {
      if (name === 'check_provider_status') {
        return Promise.resolve({ data: { status: 'unregistered' }, error: null });
      }
      if (name === 'submit_provider_application') {
        return Promise.resolve({
          data: {
            success: false,
            error: 'invalid_email',
            message: 'El correo electrónico ingresado no es válido.',
          },
          error: null,
        });
      }
      return Promise.resolve({ data: null, error: null });
    });

    const res = await service.submitProviderApplication({
      fullName: 'Guía Juan',
      category: 'guia_montaña',
      region: 'Puna',
      email: 'invalid-email',
      phone: '3834123456',
      website: '',
      description: '',
    });

    expect(res.success).toBe(false);
    expect(res.message).toBe('El correo electrónico ingresado no es válido.');
  });

  it('should log rpcErr and rpcRes on fallback failure and not claim data is correct', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const paError = { code: '42501', message: 'permission denied for table prestadores' };
    const insertSpy = vi.fn().mockResolvedValue({
      data: null,
      error: paError,
    });
    mockSupabase.from.mockReturnValue({ insert: insertSpy });
    const rpcErr = { code: 'P0001', message: 'Custom RPC failure' };
    mockSupabase.rpc.mockImplementation((name: string) => {
      if (name === 'check_provider_status') {
        return Promise.resolve({ data: { status: 'unregistered' }, error: null });
      }
      if (name === 'submit_provider_application') {
        return Promise.resolve({ data: null, error: rpcErr });
      }
      return Promise.resolve({ data: null, error: null });
    });

    const res = await service.submitProviderApplication({
      fullName: 'Guía Juan',
      category: 'guia_montaña',
      region: 'Puna',
      email: 'juan@guia.com',
      phone: '3834123456',
      website: '',
      description: '',
    });

    expect(res.success).toBe(false);
    expect(res.message).not.toContain('Tus datos ingresados son correctos');
    expect(res.message).not.toContain('no presentan errores');
    expect(warnSpy).toHaveBeenCalledWith(
      '[Supabase] Error guardando postulación de prestador en prestadores:',
      paError,
      { rpcErr, rpcRes: null },
    );
  });
});

describe('NewsletterService - registerSocio promotion update flow', () => {
  let service: NewsletterService;
  let mockSupabase: any;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('CATAMARCA_SUPABASE_URL', 'https://prod-project.supabase.co');
    localStorage.setItem(
      'CATAMARCA_SUPABASE_ANON_KEY',
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.valid_anon_key_for_tests_123456789',
    );

    mockSupabase = {
      from: vi.fn(),
      rpc: vi.fn().mockResolvedValue({ data: null, error: { message: 'RPC not available' } }),
      auth: {
        getSession: vi.fn().mockResolvedValue({
          data: { session: { user: { email: 'waitlist@example.com' } } },
        }),
        onAuthStateChange: vi.fn().mockReturnValue({
          data: { subscription: { unsubscribe: vi.fn() } },
        }),
      },
    };

    TestBed.configureTestingModule({
      providers: [
        NewsletterService,
        { provide: SUPABASE_CLIENT, useValue: mockSupabase },
      ],
    });

    service = TestBed.inject(NewsletterService);
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('should reset loading state and return failure when update returns error', async () => {
    const existingWaitlist = {
      id: 'socio-123',
      email: 'waitlist@example.com',
      full_name: 'Existing Waitlist',
      dni: '12345678',
      phone: '3834000000',
      membership_tier: 'waitlist',
      position: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    mockSupabase.from.mockImplementation((table: string) => {
      if (table === 'socios') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({ data: existingWaitlist, error: null }),
            }),
          }),
          update: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              select: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: null,
                  error: { message: 'RLS check_socio_update_permissions failed' },
                }),
              }),
            }),
          }),
        };
      }
      return {};
    });

    const res = await service.registerSocio({
      email: 'waitlist@example.com',
      fullName: 'Promoted Member',
      dni: '12345678',
      phone: '3834000000',
    });

    expect(res.success).toBe(false);
    expect(res.message).toContain('RLS check_socio_update_permissions failed');
    expect(service.isLoading()).toBe(false);
  });

  it('should reset loading state and return failure when update returns no row', async () => {
    const existingWaitlist = {
      id: 'socio-123',
      email: 'waitlist@example.com',
      full_name: 'Existing Waitlist',
      dni: '12345678',
      phone: '3834000000',
      membership_tier: 'waitlist',
      position: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    mockSupabase.from.mockImplementation((table: string) => {
      if (table === 'socios') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({ data: existingWaitlist, error: null }),
            }),
          }),
          update: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              select: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: null,
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      return {};
    });

    const res = await service.registerSocio({
      email: 'waitlist@example.com',
      fullName: 'Promoted Member',
      dni: '12345678',
      phone: '3834000000',
    });

    expect(res.success).toBe(false);
    expect(res.message).toContain('No se pudo actualizar el registro de socio');
    expect(service.isLoading()).toBe(false);
  });

  it('should map returned row directly and report success when update succeeds', async () => {
    const existingWaitlist = {
      id: 'socio-123',
      email: 'waitlist@example.com',
      full_name: 'Existing Waitlist',
      dni: '12345678',
      phone: '3834000000',
      membership_tier: 'waitlist',
      position: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const promotedSocio = {
      id: 'socio-123',
      email: 'waitlist@example.com',
      full_name: 'Promoted Member',
      dni: '12345678',
      phone: '3834000000',
      membership_tier: 'emergente',
      position: 101,
      created_at: existingWaitlist.created_at,
      updated_at: new Date().toISOString(),
    };

    mockSupabase.from.mockImplementation((table: string) => {
      if (table === 'socios') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({ data: existingWaitlist, error: null }),
            }),
          }),
          update: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              select: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: promotedSocio,
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      return {};
    });

    const res = await service.registerSocio({
      email: 'waitlist@example.com',
      fullName: 'Promoted Member',
      dni: '12345678',
      phone: '3834000000',
    });

    expect(res.success).toBe(true);
    expect(res.socio?.position).toBe(101);
    expect(res.socio?.membershipTier).toBe('emergente');
    expect(res.socio?.fullName).toBe('Promoted Member');
    expect(service.isLoading()).toBe(false);
  });

  it('should use ignoreDuplicates: true in isAuthenticated fallback upsert', async () => {
    const upsertSpy = vi.fn().mockResolvedValue({ data: null, error: null });
    mockSupabase.auth.getSession.mockResolvedValue({
      data: {
        session: {
          user: { id: 'usr-123', email: 'active-socio@example.com' },
        },
      },
    });
    mockSupabase.rpc.mockImplementation((fn: string) => {
      if (fn === 'record_waitlist_email') {
        return Promise.resolve({ error: { message: 'RPC failure' } });
      }
      if (fn === 'get_socio_by_session_or_token') {
        return Promise.resolve({
          data: {
            status: 'ok',
            socio: {
              id: 'socio-1',
              email: 'active-socio@example.com',
              membership_tier: 'activo',
            },
          },
          error: null,
        });
      }
      return Promise.resolve({ data: null, error: null });
    });
    mockSupabase.from.mockReturnValue({ upsert: upsertSpy });

    const authed = await service.isAuthenticated();

    expect(authed).toBe(true);
    expect(upsertSpy).toHaveBeenCalledWith(
      { email: 'active-socio@example.com', membership_tier: 'emergente' },
      { onConflict: 'email', ignoreDuplicates: true },
    );
  });

  describe('onAuthStateChange login flow - socio update result check', () => {
    beforeEach(() => {
      localStorage.setItem('CATAMARCA_SUPABASE_URL', 'https://prod-project.supabase.co');
      localStorage.setItem(
        'CATAMARCA_SUPABASE_ANON_KEY',
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.valid_anon_key_for_tests_123456789',
      );
    });

    it('should NOT persist promotion or report success when socios update write fails with error', async () => {
      let authCallback: ((event: string, session: any) => Promise<void>) | null = null;
      mockSupabase.auth.onAuthStateChange.mockImplementation((cb: any) => {
        authCallback = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      });

      const existingRemoteSocio = {
        id: 'socio-existing-1',
        email: 'member@example.com',
        full_name: 'Waitlist Member',
        membership_tier: 'waitlist',
        auth_user_id: null,
      };

      mockSupabase.rpc.mockImplementation((fn: string) => {
        if (fn === 'record_waitlist_email') {
          return Promise.resolve({ error: { message: 'RPC not available' } });
        }
        if (fn === 'get_socio_by_session_or_token') {
          return Promise.resolve({ data: null, error: { message: 'RPC not available' } });
        }
        return Promise.resolve({ data: null, error: null });
      });

      const updateSpy = vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: null,
              error: { message: 'database write failure' },
            }),
          }),
        }),
      });

      mockSupabase.from.mockImplementation((table: string) => {
        if (table === 'socios') {
          return {
            upsert: vi.fn().mockResolvedValue({ error: null }),
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: existingRemoteSocio, error: null }),
              }),
            }),
            update: updateSpy,
          };
        }
        return {
          select: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
          }),
        };
      });

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          NewsletterService,
          { provide: SUPABASE_CLIENT, useValue: mockSupabase },
        ],
      });
      const testService = TestBed.inject(NewsletterService);

      testService.markGoogleLoginPending();

      // Wait a tick for async constructor init to register onAuthStateChange listener
      await new Promise((resolve) => setTimeout(resolve, 0));

      await authCallback!('SIGNED_IN', {
        user: { id: 'auth-uid-456', email: 'member@example.com' },
      });

      // Update was attempted with select('*')
      expect(updateSpy).toHaveBeenCalledWith(
        expect.objectContaining({ auth_user_id: 'auth-uid-456', membership_tier: 'emergente' }),
      );

      // But on failure, membership_tier should NOT be promoted to emergente
      expect(testService.currentMember()?.membershipTier).toBe('waitlist');
      // Login success flag was NOT set
      expect(testService.consumeLoginSuccessFlag()).toBe(false);
    });

    it('should persist promotion and report success when socios update write succeeds', async () => {
      let authCallback: ((event: string, session: any) => Promise<void>) | null = null;
      mockSupabase.auth.onAuthStateChange.mockImplementation((cb: any) => {
        authCallback = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      });

      const existingRemoteSocio = {
        id: 'socio-existing-2',
        email: 'member2@example.com',
        full_name: 'Waitlist Member 2',
        membership_tier: 'waitlist',
        auth_user_id: null,
      };

      const updatedRemoteSocio = {
        ...existingRemoteSocio,
        membership_tier: 'emergente',
        auth_user_id: 'auth-uid-789',
        position: 125,
      };

      mockSupabase.rpc.mockImplementation((fn: string) => {
        if (fn === 'record_waitlist_email') {
          return Promise.resolve({ error: { message: 'RPC not available' } });
        }
        if (fn === 'get_socio_by_session_or_token') {
          return Promise.resolve({ data: null, error: { message: 'RPC not available' } });
        }
        return Promise.resolve({ data: null, error: null });
      });

      mockSupabase.from.mockImplementation((table: string) => {
        if (table === 'socios') {
          return {
            upsert: vi.fn().mockResolvedValue({ error: null }),
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: existingRemoteSocio, error: null }),
              }),
            }),
            update: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                select: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: updatedRemoteSocio,
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        return {
          select: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
          }),
        };
      });

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          NewsletterService,
          { provide: SUPABASE_CLIENT, useValue: mockSupabase },
        ],
      });
      const testService = TestBed.inject(NewsletterService);

      testService.markGoogleLoginPending();

      // Wait a tick for async constructor init to register onAuthStateChange listener
      await new Promise((resolve) => setTimeout(resolve, 0));

      await authCallback!('SIGNED_IN', {
        user: { id: 'auth-uid-789', email: 'member2@example.com' },
      });

      // On write success, member is promoted to emergente and receives database-assigned position
      expect(testService.currentMember()?.membershipTier).toBe('emergente');
      expect(testService.currentMember()?.authUserId).toBe('auth-uid-789');
      expect(testService.currentMember()?.position).toBe(125);
      // Login success flag was set
      expect(testService.consumeLoginSuccessFlag()).toBe(true);
    });

    it('should preserve existing member number when update database row does not have a position', async () => {
      let authCallback: ((event: string, session: any) => Promise<void>) | null = null;
      mockSupabase.auth.onAuthStateChange.mockImplementation((cb: any) => {
        authCallback = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      });

      const existingRemoteSocio = {
        id: 'socio-existing-3',
        email: 'member3@example.com',
        full_name: 'Existing Member',
        membership_tier: 'waitlist',
        auth_user_id: null,
        position: 42,
      };

      const updatedRemoteSocio = {
        ...existingRemoteSocio,
        membership_tier: 'emergente',
        auth_user_id: 'auth-uid-333',
        position: null, // DB update returns null position
      };

      mockSupabase.rpc.mockImplementation((fn: string) => {
        if (fn === 'record_waitlist_email') {
          return Promise.resolve({ error: { message: 'RPC not available' } });
        }
        if (fn === 'get_socio_by_session_or_token') {
          return Promise.resolve({ data: null, error: { message: 'RPC not available' } });
        }
        return Promise.resolve({ data: null, error: null });
      });

      mockSupabase.from.mockImplementation((table: string) => {
        if (table === 'socios') {
          return {
            upsert: vi.fn().mockResolvedValue({ error: null }),
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: existingRemoteSocio, error: null }),
              }),
            }),
            update: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                select: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: updatedRemoteSocio,
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        return {
          select: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
          }),
        };
      });

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          NewsletterService,
          { provide: SUPABASE_CLIENT, useValue: mockSupabase },
        ],
      });
      const testService = TestBed.inject(NewsletterService);

      testService.markGoogleLoginPending();

      await new Promise((resolve) => setTimeout(resolve, 0));

      await authCallback!('SIGNED_IN', {
        user: { id: 'auth-uid-333', email: 'member3@example.com' },
      });

      // Existing member number 42 is preserved
      expect(testService.currentMember()?.membershipTier).toBe('emergente');
      expect(testService.currentMember()?.position).toBe(42);
      expect(testService.consumeLoginSuccessFlag()).toBe(true);
    });
  });

  describe('calculateNextSocioPosition', () => {
    it('should start at 100 when entries list is empty', () => {
      (service as any)._entries.set([]);
      expect((service as any).calculateNextSocioPosition()).toBe(100);
    });

    it('should allocate next sequential position from valid positions < 500', () => {
      (service as any)._entries.set([
        { id: '1', position: 100 },
        { id: '2', position: 105 },
      ]);
      expect((service as any).calculateNextSocioPosition()).toBe(106);
    });

    it('should consider occupied positions >= 500 and not reuse 500 when reached', () => {
      (service as any)._entries.set([
        { id: '1', position: 499 },
        { id: '2', position: 500 },
      ]);
      // 499 + 1 = 500, but 500 is occupied, so it advances to 501
      expect((service as any).calculateNextSocioPosition()).toBe(501);
    });

    it('should skip occupied values above 499 when sequential reaches them', () => {
      (service as any)._entries.set([
        { id: '1', position: 499 },
        { id: '2', position: 500 },
        { id: '3', position: 501 },
      ]);
      expect((service as any).calculateNextSocioPosition()).toBe(502);
    });
  });
});

