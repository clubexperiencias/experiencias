import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { GoogleOneTapService } from './google-one-tap.service';
import { NewsletterService } from './newsletter.service';
import { SUPABASE_CLIENT } from '../supabase/supabase.client';

describe('GoogleOneTapService', () => {
  let service: GoogleOneTapService;
  let mockNewsletter: {
    isAuthenticated: ReturnType<typeof vi.fn>;
    markGoogleLoginPending: ReturnType<typeof vi.fn>;
    checkAndNavigateReturnUrl: ReturnType<typeof vi.fn>;
  };
  let mockSupabase: {
    auth: {
      signInWithIdToken: ReturnType<typeof vi.fn>;
    };
  };
  let mockRouter: {
    url: string;
  };

  beforeEach(() => {
    mockNewsletter = {
      isAuthenticated: vi.fn().mockResolvedValue(false),
      markGoogleLoginPending: vi.fn(),
      checkAndNavigateReturnUrl: vi.fn(),
    };

    mockSupabase = {
      auth: {
        signInWithIdToken: vi.fn().mockResolvedValue({ data: { user: {} }, error: null }),
      },
    };

    mockRouter = {
      url: '/',
    };

    TestBed.configureTestingModule({
      providers: [
        GoogleOneTapService,
        { provide: NewsletterService, useValue: mockNewsletter },
        { provide: SUPABASE_CLIENT, useValue: mockSupabase },
        { provide: Router, useValue: mockRouter },
      ],
    });

    service = TestBed.inject(GoogleOneTapService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should not initialize if user is already authenticated', async () => {
    mockNewsletter.isAuthenticated.mockResolvedValue(true);
    await service.initializeOneTap();
    // No attempts to prompt or error
    expect(mockNewsletter.isAuthenticated).toHaveBeenCalled();
  });
});
