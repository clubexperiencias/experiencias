import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { NewsletterService } from '../../core/services/newsletter.service';
import { ProvidersComponent } from './providers.component';

describe('ProvidersComponent', () => {
  let component: ProvidersComponent;
  let fixture: ComponentFixture<ProvidersComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProvidersComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(ProvidersComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create the component and display main heading', () => {
    expect(component).toBeTruthy();
    const heading = fixture.nativeElement.querySelector('.section-main-title');
    expect(heading).toBeTruthy();
    expect(heading.textContent).toContain('Sé Parte de EXPERIENCIAS.CLUB');
  });

  it('should not contain Panel de Gestión in the benefits', () => {
    const text = fixture.nativeElement.textContent;
    expect(text).not.toContain('Panel de Gestión');
  });

  it('should link back to root / from the header logo', () => {
    const brandLink = fixture.nativeElement.querySelector('.brand');
    expect(brandLink.getAttribute('routerlink') || brandLink.getAttribute('href')).toBe('/');
  });

  it('should allow submitting provider registration', async () => {
    const newsletter = TestBed.inject(NewsletterService);
    vi.spyOn(newsletter, 'submitProviderApplication').mockResolvedValue({ success: true });

    component.authenticatedMember.set({
      id: 'socio-test-1',
      email: 'prestador@experiencias.club',
      fullName: 'Prestador Test',
      position: 1,
      createdAt: new Date(),
      status: 'confirmed',
      source: 'google',
    });
    component.providerAgency.set('Catamarca Aventura');
    component.providerName.set('Prestador Test');
    component.providerEmail.set('prestador@experiencias.club');
    await component.submitProvider();
    fixture.detectChanges();

    expect(component.providerSuccess()).toBe(true);
    const successBanner = fixture.nativeElement.querySelector('.provider-success-banner');
    expect(successBanner).toBeTruthy();
  });

  it('should open the exact tiers modal from waitlist when clicking Niveles de Socio', () => {
    component.openModal('tiers');
    fixture.detectChanges();

    const tiersGrid = fixture.nativeElement.querySelector('.tiers-modal-card .tiers-grid');
    expect(tiersGrid).toBeTruthy();
    expect(tiersGrid.textContent).toContain('Socio Emergente');
    expect(tiersGrid.textContent).toContain('Socio Pleno');
    expect(tiersGrid.textContent).toContain('Socio Fundador');
  });

  it('should render website or social media field in provider form when authenticated', () => {
    const member = {
      id: 'socio-test-1',
      email: 'prestador@experiencias.club',
      fullName: 'Prestador Test',
      position: 1,
      createdAt: new Date(),
      status: 'confirmed' as const,
      source: 'google',
    };
    (component.newsletter as any)._currentMember.set(member);
    component.authenticatedMember.set(member);
    fixture.detectChanges();

    const websiteInput = fixture.nativeElement.querySelector('#p-page-website');
    expect(websiteInput).toBeTruthy();
  });

  it('should render breadcrumb with Prestadores link and active NIVEL 1: EMERGENTES', () => {
    const breadcrumb = fixture.nativeElement.querySelector('.breadcrumb-bar');
    expect(breadcrumb).toBeTruthy();

    expect(component.breadcrumbs).toEqual([
      { label: 'Inicio', url: '/' },
      { label: 'Prestadores', url: '/prestadores' },
      { label: 'NIVEL 1: EMERGENTES' },
    ]);

    const links = breadcrumb.querySelectorAll('.bc-link');
    expect(links.length).toBeGreaterThanOrEqual(1);
    const hrefs = Array.from(links).map(
      (a: any) => a.getAttribute('routerlink') || a.getAttribute('href'),
    );
    expect(hrefs).toContain('/prestadores');

    const currents = breadcrumb.querySelectorAll('.bc-current');
    const currentText = Array.from(currents)
      .map((el: any) => el.textContent || '')
      .join(' ');
    expect(currentText).toContain('NIVEL 1: EMERGENTES');
  });
});
