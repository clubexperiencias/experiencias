import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { vi } from 'vitest';
import { WaitlistComponent } from './waitlist.component';

describe('WaitlistComponent All Desktop Modals & Navigation', () => {
  let component: WaitlistComponent;
  let fixture: ComponentFixture<WaitlistComponent>;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [WaitlistComponent],
      providers: [provideRouter([{ path: 'ingresar', component: WaitlistComponent }])],
    }).compileComponents();

    fixture = TestBed.createComponent(WaitlistComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should link to /socios when clicking Niveles de Socio', () => {
    const sociosBtn = fixture.nativeElement.querySelector('.socios-nav-btn');
    expect(sociosBtn).toBeTruthy();
    expect(sociosBtn.getAttribute('routerlink') || sociosBtn.getAttribute('href')).toBe('/socios');
  });

  it('should link to /experiencias when clicking Experiencias', () => {
    const expBtn = fixture.nativeElement.querySelector('.exp-nav-btn');
    expect(expBtn).toBeTruthy();
    expect(expBtn.getAttribute('routerlink') || expBtn.getAttribute('href')).toBe('/experiencias');
  });

  it('should have a Convertirme en Prestador link in the footer pointing to /prestadores/emergentes', () => {
    const becomeProviderLink = fixture.nativeElement.querySelector('.footer-become-provider-btn') as HTMLElement;
    expect(becomeProviderLink).toBeTruthy();
    expect(
      becomeProviderLink.getAttribute('routerlink') || becomeProviderLink.getAttribute('href'),
    ).toBe('/prestadores/emergentes');
  });

  it('should show Iniciar Sesión button when not subscribed and link to /ingresar', () => {
    const loginBtn = fixture.nativeElement.querySelector('.login-nav-btn');
    expect(loginBtn).toBeTruthy();
    expect(loginBtn.textContent).toContain('Iniciar Sesión');
    expect(loginBtn.getAttribute('routerlink') || loginBtn.getAttribute('href')).toBe('/ingresar');
  });

  it('should show Mi Perfil in header and experiences CTA bar in footer when subscribed', () => {
    (component.newsletter as any)._currentMember.set({
      email: 'socio@experiencias.club',
      fullName: 'Socio Test',
      dni: '30123456',
      phone: '3834123456',
      tier: 'emergente',
    });
    fixture.detectChanges();

    const profileBtn = fixture.nativeElement.querySelector('.profile-btn') as HTMLElement;
    expect(profileBtn).toBeTruthy();
    expect(profileBtn.textContent).toContain('Mi Perfil');

    const footerCtaBtn = fixture.nativeElement.querySelector('.footer-cta-bar .footer-cta-btn') as HTMLElement;
    expect(footerCtaBtn).toBeTruthy();
    expect(footerCtaBtn.textContent).toContain('Explorar Experiencias');
    expect(footerCtaBtn.getAttribute('routerlink') || footerCtaBtn.getAttribute('href')).toBe('/experiencias');
  });

  it('should show Mi Perfil in mobile menu when subscribed', () => {
    (component.newsletter as any)._currentMember.set({
      email: 'socio@test.com',
      fullName: 'Socio Test',
      dni: '30123456',
      phone: '3834123456',
      tier: 'emergente',
    });
    fixture.detectChanges();

    component.mobileMenuOpen.set(true);
    fixture.detectChanges();

    const mobileProfileBtn = fixture.nativeElement.querySelector('.mobile-nav-panel .profile-cta-row') as HTMLElement;
    expect(mobileProfileBtn).toBeTruthy();
    expect(mobileProfileBtn.textContent).toContain('Mi Perfil');
  });

  it('should show email waitlist form and Google login CTA in hero when visitor is not subscribed', () => {
    expect(fixture.nativeElement.querySelector('#waitlist-email')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.btn-hero-google')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('#waitlist-member-welcome')).toBeNull();
  });

  it('should replace email/Google form with member welcome and direct CTAs when subscribed', () => {
    (component.newsletter as any)._currentMember.set({
      email: 'gonza@experiencias.club',
      fullName: 'Gonza Gramaglia',
      membershipTier: 'activo',
    });
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('#waitlist-email')).toBeNull();
    expect(fixture.nativeElement.querySelector('.btn-hero-google')).toBeNull();

    const welcomeBox = fixture.nativeElement.querySelector('#waitlist-member-welcome') as HTMLElement;
    expect(welcomeBox).toBeTruthy();
    expect(welcomeBox.textContent).toContain('Hola, Gonza! Te damos la bienvenida');
    expect(welcomeBox.textContent).not.toContain('Socio');

    const primaryBtn = welcomeBox.querySelector('.hero-member-primary-btn') as HTMLElement;
    const secondaryBtn = welcomeBox.querySelector('.hero-member-secondary-btn') as HTMLElement;
    expect(primaryBtn).toBeTruthy();
    expect(primaryBtn.textContent?.trim()).toBe('Explorá experiencias');
    expect(primaryBtn.querySelector('mat-icon')).toBeNull();
    expect(primaryBtn.getAttribute('routerlink') || primaryBtn.getAttribute('href')).toBe('/experiencias');
    expect(secondaryBtn).toBeTruthy();
    expect(secondaryBtn.textContent?.trim()).toBe('Andá a tu perfil');
    expect(secondaryBtn.querySelector('mat-icon')).toBeNull();
    expect(secondaryBtn.getAttribute('routerlink') || secondaryBtn.getAttribute('href')).toBe('/perfil');
  });

  it('should ignore inherited Object.prototype keys in legacy modal query param and only navigate for own keys', () => {
    const queryParams$ = new Subject<Record<string, unknown>>();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [WaitlistComponent],
      providers: [
        provideRouter([{ path: 'socios', component: WaitlistComponent }]),
        { provide: ActivatedRoute, useValue: { queryParams: queryParams$.asObservable() } },
      ],
    });

    const router = TestBed.inject(Router);
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const localFixture = TestBed.createComponent(WaitlistComponent);
    localFixture.detectChanges();

    queryParams$.next({ modal: '' });
    queryParams$.next({ modal: 'toString' });
    queryParams$.next({ modal: 'constructor' });
    queryParams$.next({ modal: '__proto__' });
    expect(navigateSpy).not.toHaveBeenCalled();

    queryParams$.next({ modal: 'tiers' });
    expect(navigateSpy).toHaveBeenCalledTimes(1);
    expect(navigateSpy).toHaveBeenCalledWith(['/socios'], { replaceUrl: true });
  });
});
