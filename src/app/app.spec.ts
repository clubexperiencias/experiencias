import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes)],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should scroll to top on navigation', async () => {
    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    await router.navigate(['/']);
    await fixture.whenStable();
    expect(scrollToSpy).toHaveBeenCalled();
    scrollToSpy.mockRestore();
  });

  it('should dynamically create and update route-specific canonical links', async () => {
    document.querySelectorAll('link[rel="canonical"]').forEach((el) => el.remove());

    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);

    await router.navigate(['/faq']);
    await fixture.whenStable();

    const canonicalEl = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    expect(canonicalEl).toBeTruthy();
    expect(canonicalEl?.getAttribute('href')).toBe(new URL('/faq', window.location.origin).href);

    await router.navigate(['/experiencias']);
    await fixture.whenStable();
    expect(canonicalEl?.getAttribute('href')).toBe(
      new URL('/experiencias', window.location.origin).href,
    );
  });
});
