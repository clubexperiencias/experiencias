import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FaqComponent } from './faq.component';

describe('FaqComponent', () => {
  let component: FaqComponent;
  let fixture: ComponentFixture<FaqComponent>;

  beforeEach(async () => {
    vi.useFakeTimers();
    await TestBed.configureTestingModule({
      imports: [FaqComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(FaqComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should create the component', () => {
    expect(component).toBeTruthy();
  });

  it('should toggle and auto-close the manifesto after 16s', () => {
    fixture.detectChanges();
    expect(component.showManifesto()).toBe(false);

    component.toggleManifesto();
    fixture.detectChanges();
    expect(component.showManifesto()).toBe(true);

    const manifestoCard = fixture.nativeElement.querySelector('.manifesto-card');
    expect(manifestoCard).toBeTruthy();
    expect(manifestoCard.textContent).toContain('Donde termina el asfalto, empieza la pertenencia');

    // Advance 16 seconds
    vi.advanceTimersByTime(16000);
    fixture.detectChanges();
    expect(component.showManifesto()).toBe(false);
  });

  it('should manually close the manifesto and cancel timer', () => {
    fixture.detectChanges();
    component.toggleManifesto();
    expect(component.showManifesto()).toBe(true);

    component.closeManifesto();
    expect(component.showManifesto()).toBe(false);
    expect((component as any).manifestoTimer).toBeNull();

    vi.advanceTimersByTime(20000);
    expect(component.showManifesto()).toBe(false);
  });

  it('should not render a construction notice banner on /faq', () => {
    fixture.detectChanges();
    vi.advanceTimersByTime(1000);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.is-construction-toast')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Plataforma en Construcción');
  });

  it('should inject FAQPage JSON-LD structured data on init and remove it on destroy', () => {
    fixture.detectChanges();
    const script = document.getElementById('faq-page-jsonld') as HTMLScriptElement | null;
    expect(script).toBeTruthy();
    expect(script?.type).toBe('application/ld+json');

    const parsed = JSON.parse(script?.textContent || '{}');
    expect(parsed['@type']).toBe('FAQPage');
    expect(Array.isArray(parsed.mainEntity)).toBe(true);
    expect(parsed.mainEntity.length).toBe(component.faqs.length);

    fixture.destroy();
    expect(document.getElementById('faq-page-jsonld')).toBeNull();
  });
});
