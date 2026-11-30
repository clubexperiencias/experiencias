import '@angular/compiler';
import { createEnvironmentInjector, runInInjectionContext, EnvironmentInjector } from '@angular/core';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AdminReceiptModalComponent } from './admin-receipt-modal.component';
import { AdminStoreService } from '../../../core/services/admin-store.service';
import { ExperienceService } from '../../../core/services/experience.service';
import { TransferSubmission } from '../../../core/models/bank-transfer.model';

describe('AdminReceiptModalComponent Logic', () => {
  let component: AdminReceiptModalComponent;
  let mockAdminStore: any;
  let mockExperienceService: any;

  const mockSubmission: TransferSubmission = {
    id: 'sub-123',
    reference: 'KAY-7DTG',
    experienceId: 'exp-1',
    experienceTitle: 'Promo 2x1 hidropedales y kayaks',
    fullName: 'Gonzalo Gramaglia',
    dni: '40662411',
    email: 'gonzagramaglia@gmail.com',
    phone: '3515490431',
    date: '2026-11-25',
    participants: 1,
    amountArs: 16000,
    status: 'pendiente',
    submittedAt: '2026-11-25T12:00:00Z',
    receipt: {
      url: 'https://example.com/receipt.jpg',
      fileName: 'receipt.jpg',
      storageKey: 'receipt.jpg',
    },
  };

  beforeEach(() => {
    mockAdminStore = {
      reviewSubmission: vi.fn().mockResolvedValue(true),
      getSignedReceiptUrl: vi.fn().mockResolvedValue('https://example.com/receipt.jpg'),
      clubProfile: vi.fn().mockReturnValue({ name: 'Club de Experiencias' }),
      providerStore: { providers: vi.fn().mockReturnValue([]) },
    };

    mockExperienceService = {
      experiences: vi.fn().mockReturnValue([
        {
          id: 'exp-1',
          slug: 'promo-2x1-hidropedales-y-kayaks',
          title: 'Promo 2x1 hidropedales y kayaks',
          providerName: 'Guías del Lago',
          providerSlug: 'guias-del-lago',
        },
      ]),
    };

    const injector = createEnvironmentInjector(
      [
        { provide: AdminStoreService, useValue: mockAdminStore },
        { provide: ExperienceService, useValue: mockExperienceService },
      ],
      { get: () => null } as any
    );

    runInInjectionContext(injector, () => {
      component = new AdminReceiptModalComponent();
    });
    component.currentSub.set(mockSubmission);
  });

  it('should detect pdf files accurately', () => {
    expect(component.isPdf('application/pdf', 'file.pdf')).toBe(true);
    expect(component.isPdf('', 'document.pdf')).toBe(true);
    expect(component.isPdf('image/jpeg', 'photo.jpg')).toBe(false);
  });

  it('should format whatsapp link with custom message and argentinian phone without arrow icon text', () => {
    const link = component.getReservationWhatsappLink(mockSubmission);
    expect(link).toContain('https://wa.me/5493515490431?text=');
    expect(link).toContain('Gonzalo%20Gramaglia');
    expect(link).toContain('KAY-7DTG');
  });

  it('should call reviewSubmission with rechazado and emit statusChanged and closed on confirmBaja', async () => {
    const statusChangedSpy = vi.spyOn(component.statusChanged, 'emit');
    const closedSpy = vi.spyOn(component.closed, 'emit');

    component.rejectionReason.set('Comprobante ilegible o borroso.');
    await component.confirmBaja('sub-123');

    expect(mockAdminStore.reviewSubmission).toHaveBeenCalledWith(
      'sub-123',
      'rechazado',
      'Comprobante ilegible o borroso.',
    );
    expect(statusChangedSpy).toHaveBeenCalledWith({
      id: 'sub-123',
      status: 'rechazado',
      reason: 'Comprobante ilegible o borroso.',
    });
    expect(closedSpy).toHaveBeenCalled();
  });

  it('should generate public experience URL and provider info with external links', () => {
    const expUrl = component.getExperiencePublicUrl(mockSubmission);
    expect(expUrl).toContain('/experiencias/promo-2x1-hidropedales-y-kayaks');

    const provInfo = component.getSubmissionProviderInfo(mockSubmission);
    expect(provInfo.name).toBe('Guías del Lago');
    expect(provInfo.url).toContain('/prestadores/guias-del-lago');
  });

  it('should emit closed on close and onEscape', () => {
    const closedSpy = vi.spyOn(component.closed, 'emit');
    component.close();
    expect(closedSpy).toHaveBeenCalledTimes(1);

    component.onEscape();
    expect(closedSpy).toHaveBeenCalledTimes(2);
  });
});
