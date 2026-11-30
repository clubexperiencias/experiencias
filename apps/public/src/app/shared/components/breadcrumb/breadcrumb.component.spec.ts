import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { BreadcrumbComponent } from './breadcrumb.component';

describe('BreadcrumbComponent', () => {
  let component: BreadcrumbComponent;
  let fixture: ComponentFixture<BreadcrumbComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BreadcrumbComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(BreadcrumbComponent);
    component = fixture.componentInstance;
  });

  it('should render breadcrumb with #FFCC00 yellow background and proper links', () => {
    fixture.componentRef.setInput('items', [
      { label: 'Inicio', url: '/' },
      { label: 'Socios', url: '/socios' },
      { label: 'Nivel 2: Plenos' },
    ]);
    fixture.detectChanges();

    const bar = fixture.nativeElement.querySelector('.breadcrumb-bar');
    expect(bar).toBeTruthy();

    const links = fixture.nativeElement.querySelectorAll('.bc-link');
    expect(links.length).toBe(1);
    expect(links[0].getAttribute('routerlink') || links[0].getAttribute('href')).toBe('/socios');

    const currentElements = fixture.nativeElement.querySelectorAll('.bc-current');
    expect(currentElements.length).toBe(2);
    expect(currentElements[0].textContent).toContain('Inicio');
    expect(currentElements[1].textContent).toContain('Nivel 2: Plenos');
  });

  it('should not render a home icon in the breadcrumb', () => {
    fixture.componentRef.setInput('items', [
      { label: 'Inicio', url: '/' },
      { label: 'Experiencias' },
    ]);
    fixture.detectChanges();

    const homeIcon = fixture.nativeElement.querySelector('.bc-icon');
    expect(homeIcon).toBeNull();
  });

  it('should render National Geographic style mega-menu on all breadcrumb items including the last one', () => {
    fixture.componentRef.setInput('items', [
      { label: 'Inicio', url: '/' },
      { label: 'Experiencias' },
    ]);
    fixture.detectChanges();

    const wrappers = fixture.nativeElement.querySelectorAll('.bc-step-wrapper');
    expect(wrappers.length).toBe(2);

    // Primer item (Inicio): tiene menú desplegable
    expect(wrappers[0].classList.contains('has-dropdown')).toBe(true);
    const firstMenu = wrappers[0].querySelector('.natgeo-mega-menu');
    expect(firstMenu).toBeTruthy();
    const topics = firstMenu.querySelectorAll('.natgeo-topic-link');
    expect(topics.length).toBeGreaterThan(0);

    // Segundo item (Experiencias, último de la ruta): también tiene menú desplegable
    expect(wrappers[1].classList.contains('has-dropdown')).toBe(true);
    const secondMenu = wrappers[1].querySelector('.natgeo-mega-menu');
    expect(secondMenu).toBeTruthy();
  });

  it('should activate mega-menu on Inicio even when it is the only breadcrumb item', () => {
    fixture.componentRef.setInput('items', [{ label: 'Inicio' }]);
    fixture.detectChanges();

    const wrappers = fixture.nativeElement.querySelectorAll('.bc-step-wrapper');
    expect(wrappers.length).toBe(1);
    expect(wrappers[0].classList.contains('has-dropdown')).toBe(true);
    expect(wrappers[0].querySelector('.natgeo-mega-menu')).toBeTruthy();
  });

  it('should use recommendedCard in mega-menu', () => {
    fixture.componentRef.setInput('items', [
      { label: 'Inicio', url: '/' },
      { label: 'Experiencias' },
    ]);
    fixture.detectChanges();

    const img = fixture.nativeElement.querySelector('app-menu-card .menu-card-img');
    expect(img).toBeTruthy();
    expect(img.getAttribute('src')).toContain('kayak-club-de-experiencias.jpg');
  });

  it('should invoke backAction when back button is clicked and stop default navigation if true', () => {
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'url', 'get').mockReturnValue('/experiencias/pago');
    const routerSpy = vi.spyOn(router, 'navigateByUrl');

    fixture.componentRef.setInput('items', [
      { label: 'Inicio', url: '/' },
      { label: 'Experiencias', url: '/experiencias' },
      { label: 'Pago' },
    ]);
    const mockBackAction = vi.fn().mockReturnValue(true);
    fixture.componentRef.setInput('backAction', mockBackAction);
    fixture.detectChanges();

    const backBtn = fixture.nativeElement.querySelector('.desktop-floating-back-btn');
    expect(backBtn).toBeTruthy();

    backBtn.click();
    expect(mockBackAction).toHaveBeenCalledTimes(1);
    expect(routerSpy).not.toHaveBeenCalled();
  });

  it('should use general exploration menu for provider NIVEL 2: PLENOS instead of member tier links', () => {
    fixture.componentRef.setInput('items', [
      { label: 'Inicio', url: '/' },
      { label: 'Prestadores', url: '/prestadores' },
      { label: 'NIVEL 2: PLENOS' },
    ]);
    fixture.detectChanges();

    const data = component.getNextStepsData({ label: 'NIVEL 2: PLENOS' });
    expect(data.kicker).toBe('Explorar');
    expect(data.steps.some((s) => s.url === '/socios/plenos')).toBe(false);
  });

  it('should retain member-tier links for member Nivel 2: Plenos', () => {
    fixture.componentRef.setInput('items', [
      { label: 'Inicio', url: '/' },
      { label: 'Socios', url: '/socios' },
      { label: 'Nivel 2: Plenos' },
    ]);
    fixture.detectChanges();

    const data = component.getNextStepsData({ label: 'Nivel 2: Plenos' });
    expect(data.kicker).toBe('Socios');
    expect(data.steps.some((s) => s.url === '/socios/plenos')).toBe(true);
  });
});
