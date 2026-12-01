import '@angular/compiler';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { ActivityHistoryService } from './activity-history.service';
import { SUPABASE_CLIENT } from '../supabase/supabase.client';
import { StorageService } from './storage.service';

describe('ActivityHistoryService', () => {
  let service: ActivityHistoryService;
  let mockSupabase: any;
  let mockStorageService: any;

  beforeEach(() => {
    localStorage.clear();

    mockSupabase = {
      auth: {
        getSession: vi.fn().mockResolvedValue({
          data: { session: { user: { email: 'gonzagramaglia@gmail.com' } } },
        }),
        onAuthStateChange: vi.fn(),
      },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        order: vi.fn().mockResolvedValue({
          data: [
            {
              id: 'pay-1',
              reference: 'KAY-7DTG',
              experience_id: 'exp-kayak',
              experience_title: 'Promo 2x1 hidropedales y kayaks',
              selected_date: '2026-11-25',
              amount_ars: 16000,
              status: 'pendiente',
            },
          ],
          error: null,
        }),
        maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
      }),
    };

    mockStorageService = {
      getSignedReceiptUrl: vi.fn().mockResolvedValue('https://example.com/receipt.jpg'),
    };

    const injector = createEnvironmentInjector(
      [
        { provide: SUPABASE_CLIENT, useValue: mockSupabase },
        { provide: StorageService, useValue: mockStorageService },
      ],
      { get: () => null } as any
    );

    runInInjectionContext(injector, () => {
      service = new ActivityHistoryService();
    });
  });

  it('should expose isLoading signal', () => {
    expect(service.isLoading).toBeDefined();
    expect(typeof service.isLoading()).toBe('boolean');
  });

  it('should cache and reload activities from localStorage', () => {
    service.addActivity({
      id: 'act-1',
      slug: 'exp-kayak-kay-7dtg',
      userId: 'gonza@example.com',
      experienceId: 'exp-kayak',
      title: 'Promo 2x1 hidropedales y kayaks',
      region: 'Catamarca',
      altitude: '1500 msnm',
      coverImage: '/img.jpg',
      dateLabel: '25 de noviembre de 2026',
      status: 'confirmada',
      provider: { name: 'Club de Experiencias', category: 'Náutica', contactPhone: '' },
      receipt: {
        receiptNumber: 'KAY-7DTG',
        transactionId: 'tx-1',
        gateway: 'custom',
        gatewayDisplayName: 'Transferencia',
        amountArs: 16000,
        amountUsd: 12,
        paidAt: '2026-11-25',
        paymentMethodSummary: 'Transferencia',
        payerEmail: 'gonza@example.com',
        payerName: 'Gonzalo Gramaglia',
        authCode: 'KAY-7DTG',
        status: 'aprobado',
      },
      memoriesCount: 0,
      memoryPhotos: [],
    });

    const cached = localStorage.getItem('catamarca_club_activity_history');
    expect(cached).toBeTruthy();
    expect(cached).toContain('Promo 2x1 hidropedales y kayaks');
    const parsed = JSON.parse(cached!);
    expect(parsed.account).toBe('gonzagramaglia@gmail.com');
  });

  it('should not expose cached activities from a different account', async () => {
    // Pre-seed cache belonging to user-a
    localStorage.setItem(
      'catamarca_club_activity_history',
      JSON.stringify({
        account: 'usera@example.com',
        activities: [
          {
            id: 'act-secret',
            slug: 'secret-activity',
            title: 'Secret Activity',
            receipt: { receiptNumber: 'SEC-1' },
          },
        ],
      }),
    );

    mockSupabase.auth.getSession.mockResolvedValueOnce({
      data: { session: { user: { email: 'userb@example.com' } } },
    });
    mockSupabase.from.mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({ data: [], error: null }),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    });

    const injector = createEnvironmentInjector(
      [
        { provide: SUPABASE_CLIENT, useValue: mockSupabase },
        { provide: StorageService, useValue: mockStorageService },
      ],
      { get: () => null } as any,
    );

    let newService!: ActivityHistoryService;
    runInInjectionContext(injector, () => {
      newService = new ActivityHistoryService();
    });

    // Before or while verification is in progress, activities should be empty
    expect(newService.activities()).toEqual([]);

    // Wait for resolution
    await Promise.resolve();
    await Promise.resolve();

    // User B should NOT see User A's cached activity
    expect(newService.activities()).toEqual([]);
  });

  it('should discard stale refresh results if a newer refresh has occurred', async () => {
    let authCallback: (() => void) | undefined;
    mockSupabase.auth.onAuthStateChange.mockImplementation((cb: () => void) => {
      authCallback = cb;
    });

    let resolveFirstPayments!: (val: any) => void;
    const firstPaymentsPromise = new Promise((resolve) => {
      resolveFirstPayments = resolve;
    });

    mockSupabase.auth.getSession.mockResolvedValueOnce({
      data: { session: { user: { email: 'usera@example.com' } } },
    });

    mockSupabase.from.mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockImplementation(() => firstPaymentsPromise),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    });

    const injector = createEnvironmentInjector(
      [
        { provide: SUPABASE_CLIENT, useValue: mockSupabase },
        { provide: StorageService, useValue: mockStorageService },
      ],
      { get: () => null } as any,
    );

    let newService!: ActivityHistoryService;
    runInInjectionContext(injector, () => {
      newService = new ActivityHistoryService();
    });

    // Let the first getSession resolve and start waiting for firstPaymentsPromise
    await Promise.resolve();
    await Promise.resolve();

    // Now user logs out (newer refresh)
    mockSupabase.auth.getSession.mockResolvedValueOnce({
      data: { session: null },
    });

    authCallback?.();
    await Promise.resolve();
    await Promise.resolve();

    expect(newService.activities()).toEqual([]);

    // Now first (stale) payments resolve with User A's data
    resolveFirstPayments({
      data: [
        {
          id: 'pay-stale',
          reference: 'STALE-1',
          experience_id: 'exp-1',
          selected_date: '2026-11-25',
          amount_ars: 10000,
          status: 'aprobado',
        },
      ],
      error: null,
    });

    await Promise.resolve();
    await Promise.resolve();

    // The stale refresh should have been discarded and not written into activities
    expect(newService.activities()).toEqual([]);
    const cached = localStorage.getItem('catamarca_club_activity_history');
    expect(cached).toBeNull();
  });
});
