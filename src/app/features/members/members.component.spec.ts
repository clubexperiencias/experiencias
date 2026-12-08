import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal, WritableSignal } from '@angular/core';
import { vi } from 'vitest';
import { MembersComponent } from './members.component';
import { TestimoniosService } from '../../core/services/testimonios.service';

describe('MembersComponent (/socios)', () => {
  let component: MembersComponent;
  let fixture: ComponentFixture<MembersComponent>;
  let featuredSignal: WritableSignal<any[]>;
  let communitySignal: WritableSignal<any[]>;
  let isLoadingSignal: WritableSignal<boolean>;

  beforeEach(async () => {
    localStorage.clear();
    featuredSignal = signal<any[]>([]);
    communitySignal = signal<any[]>([]);
    isLoadingSignal = signal<boolean>(false);

    await TestBed.configureTestingModule({
      imports: [MembersComponent],
      providers: [
        provideRouter([]),
        {
          provide: TestimoniosService,
          useValue: {
            featuredTestimonios: featuredSignal,
            communityTestimonios: communitySignal,
            isLoading: isLoadingSignal,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(MembersComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create the component and display testimonials showcase and community wall titles', () => {
    expect(component).toBeTruthy();
    const headings = Array.from(
      fixture.nativeElement.querySelectorAll('.section-main-title'),
    ).map((el: any) => (el.textContent || '').trim());
    expect(headings).toContain('Experiencias en Primera Persona');
    expect(headings).toContain('Muro de Testimonios del Club');
  });

  it('should link to /socios/emergentes from the join community CTA button', () => {
    const joinBtn = fixture.nativeElement.querySelector('.join-cta-btn');
    expect(joinBtn).toBeTruthy();
    expect(joinBtn.getAttribute('routerlink') || joinBtn.getAttribute('href')).toBe(
      '/socios/emergentes',
    );
  });

  it('should link back to root / from the logo', () => {
    const brandLink = fixture.nativeElement.querySelector('.brand');
    expect(brandLink.getAttribute('routerlink') || brandLink.getAttribute('href')).toBe('/');
  });

  it('should link to /experiencias and /prestadores in the desktop nav', () => {
    const navLinks = fixture.nativeElement.querySelectorAll('.nav-actions a');
    const hrefs = Array.from(navLinks).map(
      (a: any) => a.getAttribute('routerlink') || a.getAttribute('href'),
    );
    expect(hrefs).toContain('/experiencias');
    expect(hrefs).toContain('/prestadores');
  });

  it('should preserve focus when keyboard-focused share card is replaced by arriving active testimonials', () => {
    vi.useFakeTimers();
    try {
      // Initially featuredTestimonios is empty, so share card is displayed
      fixture.detectChanges();
      const shareCard = fixture.nativeElement.querySelector('.showcase-add-card') as HTMLElement;
      expect(shareCard).toBeTruthy();

      // User focuses the share card via keyboard
      shareCard.focus();
      expect(document.activeElement).toBe(shareCard);

      // Active testimonial arrives
      featuredSignal.set([
        {
          id: 't-1',
          authorDisplay: 'Lucía M.',
          membershipTier: 'fundador',
          content: 'Una experiencia inolvidable en Catamarca.',
          createdAt: '2026-01-01',
        },
      ]);
      fixture.detectChanges();

      // Fast forward macro/microtasks
      vi.advanceTimersByTime(10);
      fixture.detectChanges();

      // Focus must not be lost to body; it should be on a valid element (the arriving active testimonial or stable target)
      expect(document.activeElement).not.toBe(document.body);
      const activeTestimonial = fixture.nativeElement.querySelector('.featured-testimonial');
      expect(
        document.activeElement === activeTestimonial ||
          fixture.nativeElement.contains(document.activeElement),
      ).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('should show empty-state card explaining no Pleno/Fundador testimonials exist yet and omit construction notice', () => {
    featuredSignal.set([]);
    fixture.detectChanges();

    const emptyCard = fixture.nativeElement.querySelector('.showcase-add-card');
    expect(emptyCard).toBeTruthy();
    expect(emptyCard.textContent).toContain('Aún no hay testimonios de Socios Plenos ni Fundadores');
    expect(fixture.nativeElement.querySelector('.is-construction-toast')).toBeFalsy();
  });

  it('should render the loader and skeleton preview in Experiencias en Primera Persona while loading', () => {
    isLoadingSignal.set(true);
    fixture.detectChanges();

    const loader = fixture.nativeElement.querySelector('.testimonials-loading-state');
    expect(loader).toBeTruthy();
    expect(loader.getAttribute('aria-busy')).toBe('true');

    const skeletonCards = loader.querySelectorAll('.skeleton-testimonial-card');
    expect(skeletonCards.length).toBeGreaterThanOrEqual(1);

    // When loading finishes and testimonials are available, loader is removed
    isLoadingSignal.set(false);
    featuredSignal.set([
      {
        id: 't-1',
        authorDisplay: 'Lucía M.',
        membershipTier: 'fundador',
        content: 'Una experiencia inolvidable.',
        createdAt: '2026-01-01',
      },
    ]);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.testimonials-loading-state')).toBeFalsy();
    expect(fixture.nativeElement.querySelector('.featured-carousel-wrap')).toBeTruthy();
  });
});
