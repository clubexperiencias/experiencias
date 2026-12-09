import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { FooterComponent } from './footer.component';
import { NewsletterService } from '../../../core/services/newsletter.service';

describe('FooterComponent', () => {
  let component: FooterComponent;
  let fixture: ComponentFixture<FooterComponent>;
  let newsletter: NewsletterService;
  let router: Router;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FooterComponent],
      providers: [
        provideRouter([
          { path: 'ingresar', component: FooterComponent },
          { path: 'experiencias/:slug/pago', component: FooterComponent },
        ]),
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    newsletter = TestBed.inject(NewsletterService);
    newsletter.resetCurrentSubscription();
    fixture = TestBed.createComponent(FooterComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create the component', () => {
    expect(component).toBeTruthy();
  });

  it('should render location text and provider links', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.location-place')?.textContent).toContain('Laguna Blanca');
    const providerLink = compiled.querySelector('.footer-provider-link');
    expect(providerLink).toBeTruthy();
    expect(providerLink?.getAttribute('href')).toBe('https://prestadores.experiencias.club');
    const becomeProviderLink = compiled.querySelector('.footer-become-provider-btn');
    expect(becomeProviderLink).toBeTruthy();
    expect(becomeProviderLink?.getAttribute('routerLink')).toBe('/prestadores/emergentes');
  });

  it('should render the black experiences CTA strip linking to /experiencias', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const ctaBar = compiled.querySelector('.footer-cta-bar');
    expect(ctaBar).toBeTruthy();
    expect(ctaBar?.textContent).not.toContain('Sin membresía activa');
    const ctaBtn = compiled.querySelector('.footer-cta-btn');
    expect(ctaBtn).toBeTruthy();
    expect(ctaBtn?.getAttribute('routerLink') || ctaBtn?.getAttribute('href')).toBe('/experiencias');
    expect(ctaBtn?.textContent).toContain('Explorar Experiencias');
  });

  it('should hide the experiences CTA strip when hideSessionBar is true', () => {
    fixture.componentRef.setInput('hideSessionBar', true);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.footer-cta-bar')).toBeNull();
  });

  it('should hide the experiences CTA strip on /pago routes', async () => {
    await router.navigateByUrl('/experiencias/kayak-jumeal/pago?ref=test');
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(component.shouldHideExperiencesBar).toBe(true);
    expect(compiled.querySelector('.footer-cta-bar')).toBeNull();
  });
});
