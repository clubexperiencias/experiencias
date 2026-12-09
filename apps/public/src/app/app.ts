import { Component, DestroyRef, EnvironmentInjector, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { Meta, Title } from '@angular/platform-browser';
import { filter } from 'rxjs';

const DEFAULT_PAGE_METADATA = {
  section: 'Expediciones y travesías en Catamarca',
  description:
    'EXPERIENCIAS.CLUB: expediciones andinas y travesías náuticas en Catamarca con prestadores locales habilitados. Descubrí tu próxima experiencia.',
  image: '/assets/images/catamarca-style.png',
  imageAlt: 'EXPERIENCIAS.CLUB — Expediciones y travesías en Catamarca',
};

@Component({
  imports: [RouterOutlet],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  protected readonly title = signal('EXPERIENCIAS.CLUB · Catamarca');
  private readonly router = inject(Router);
  private readonly meta = inject(Meta);
  private readonly pageTitle = inject(Title);
  private readonly envInjector = inject(EnvironmentInjector);
  private readonly destroyRef = inject(DestroyRef);
  private isDestroyed = false;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.isDestroyed = true;
    });

    if (typeof window !== 'undefined') {
      void this.handleAuthRedirectReturn();
      void this.initializeGoogleOneTap();
    }

    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe((event) => {
        if (typeof window !== 'undefined') {
          window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
          document.body.scrollTop = 0;
          document.documentElement.scrollTop = 0;
          void this.initializeGoogleOneTap();
        }
        this.updatePageMetadata(event.urlAfterRedirects);
      });

    const initialUrl =
      this.router.url === '/' && typeof window !== 'undefined' && window.location?.pathname
        ? window.location.pathname
        : this.router.url;
    this.updatePageMetadata(initialUrl);

    if (typeof document !== 'undefined') {
      const updateSpanishValidity = (event: Event) => {
        const target = event.target;
        if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) {
          return;
        }
        target.setCustomValidity('');
        const val = target.value.trim();

        if (target.validity.valueMissing) {
          target.setCustomValidity('Por favor, completá este campo.');
          return;
        }

        if (target instanceof HTMLInputElement && target.type === 'email' && val) {
          if (!val.includes('@')) {
            target.setCustomValidity(
              `Por favor, incluí un '@' en la dirección de correo electrónico. A '${val}' le falta un '@'.`,
            );
            return;
          }
          const [localPart, domainPart] = val.split('@');
          if (!localPart) {
            target.setCustomValidity(
              `Por favor, ingresá texto antes de '@'. '${val}' está incompleto.`,
            );
            return;
          }
          if (!domainPart) {
            target.setCustomValidity(
              `Por favor, ingresá la parte que sigue a '@'. '${val}' está incompleto.`,
            );
            return;
          }
          if (target.validity.typeMismatch || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val)) {
            target.setCustomValidity(
              'Por favor, ingresá una dirección de correo electrónico válida.',
            );
          }
        }
      };

      document.addEventListener('input', updateSpanishValidity, true);
      document.addEventListener('invalid', updateSpanishValidity, true);
    }
  }

  private async initializeGoogleOneTap(): Promise<void> {
    if (typeof window === 'undefined' || this.isDestroyed) return;
    try {
      const { GoogleOneTapService } = await import('./core/services/google-one-tap.service');
      if (this.isDestroyed) return;
      await this.envInjector.get(GoogleOneTapService).initializeOneTap();
    } catch {
      // Ignore lazy-load failures during test teardown or offline boot
    }
  }

  private async handleAuthRedirectReturn(): Promise<void> {
    if (typeof window === 'undefined' || this.isDestroyed) return;
    try {
      const { NewsletterService } = await import('./core/services/newsletter.service');
      if (this.isDestroyed) return;
      const newsletter = this.envInjector.get(NewsletterService);
      // No redirigir en el inicio de la app antes de confirmar el estado autenticado
      const authenticated = await newsletter.isAuthenticated();
      if (this.isDestroyed) return;
      if (authenticated) {
        newsletter.checkAndNavigateReturnUrl();
      } else {
        newsletter.clearAuthReturnUrl();
      }
    } catch {
      // Ignore auth check failures during teardown or offline boot
    }
  }

  private updatePageMetadata(url: string): void {
    const isBrowser = typeof window !== 'undefined';
    const host = isBrowser ? window.location.hostname.toLowerCase() : '';
    const search = isBrowser ? window.location.search.toLowerCase() : '';
    const isLocalHost = host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local');

    const storedPortal = isBrowser ? (sessionStorage.getItem('detected_portal') || '') : '';
    if (isBrowser) {
      if (search.includes('portal=admin') || search.includes('admin=true')) {
        sessionStorage.setItem('detected_portal', 'admin');
      } else if (search.includes('portal=prestador') || search.includes('prestador=true')) {
        sessionStorage.setItem('detected_portal', 'prestador');
      }
    }

    const isAdminHost =
      host.startsWith('admin.') ||
      host.includes('admin.experiencias') ||
      url.startsWith('/admin') ||
      (isLocalHost && (search.includes('portal=admin') || search.includes('admin=true') || storedPortal === 'admin'));

    const isProviderHost =
      host.startsWith('prestadores.') ||
      host.includes('prestadores.experiencias') ||
      url.startsWith('/prestadores/panel') ||
      url.startsWith('/prestadores/login') ||
      (isLocalHost && (search.includes('portal=prestador') || search.includes('prestador=true')));

    const metadata = this.getPageMetadata(url);
    let title = `EXPERIENCIAS.CLUB | ${metadata.section}`;
    let themeColor = '#0d0f14';

    if (isAdminHost) {
      title = 'Portal de Admin | EXPERIENCIAS.CLUB';
      themeColor = '#ff5f00';
    } else if (isProviderHost) {
      title = 'Portal de Prestadores | EXPERIENCIAS.CLUB';
      themeColor = '#00388f';
    }

    if (isBrowser) {
      const iconLinks = document.querySelectorAll<HTMLLinkElement>("link[rel*='icon']");
      let iconBase = '';
      if (isAdminHost) {
        iconBase = '/assets/favicons/admin';
      } else if (isProviderHost) {
        iconBase = '/assets/favicons/prestadores';
      }

      iconLinks.forEach((link) => {
        const sizes = link.getAttribute('sizes');
        const rel = link.getAttribute('rel');
        if (rel === 'apple-touch-icon') {
          link.href = iconBase ? `${iconBase}/apple-touch-icon.png` : '/apple-touch-icon.png';
        } else if (sizes === '32x32') {
          link.href = iconBase ? `${iconBase}/favicon-32x32.png` : '/favicon-32x32.png';
        } else if (sizes === '16x16') {
          link.href = iconBase ? `${iconBase}/favicon-16x16.png` : '/favicon-16x16.png';
        } else {
          link.href = iconBase ? `${iconBase}/favicon.ico` : '/favicon.ico';
        }
      });
    }

    const cleanPath = (url.split('?')[0].split('#')[0] || '/').replace(/\/+$/, '') || '/';
    const canonicalUrl =
      typeof window !== 'undefined'
        ? new URL(cleanPath, window.location.origin).href
        : `https://experiencias.club${cleanPath}`;

    if (isBrowser) {
      let canonicalEl = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
      if (!canonicalEl) {
        canonicalEl = document.createElement('link');
        canonicalEl.setAttribute('rel', 'canonical');
        document.head.appendChild(canonicalEl);
      }
      canonicalEl.setAttribute('href', canonicalUrl);
    }

    const absoluteUrl = canonicalUrl;
    const absoluteImage =
      typeof window !== 'undefined'
        ? new URL(metadata.image, window.location.origin).href
        : metadata.image;

    this.pageTitle.setTitle(title);
    this.meta.updateTag({ name: 'theme-color', content: themeColor });
    this.meta.updateTag({ name: 'description', content: metadata.description });
    this.meta.updateTag({ property: 'og:title', content: title });
    this.meta.updateTag({ property: 'og:description', content: metadata.description });
    this.meta.updateTag({ property: 'og:image', content: absoluteImage });
    this.meta.updateTag({ property: 'og:image:alt', content: metadata.imageAlt });
    this.meta.updateTag({ property: 'og:url', content: absoluteUrl });
    this.meta.updateTag({ name: 'twitter:title', content: title });
    this.meta.updateTag({ name: 'twitter:description', content: metadata.description });
    this.meta.updateTag({ name: 'twitter:image', content: absoluteImage });
    this.meta.updateTag({ name: 'twitter:image:alt', content: metadata.imageAlt });
  }

  private getPageMetadata(url: string): typeof DEFAULT_PAGE_METADATA {
    const isBrowser = typeof window !== 'undefined';
    const host = isBrowser ? window.location.hostname.toLowerCase() : '';
    const search = isBrowser ? window.location.search.toLowerCase() : '';
    const isLocalHost = host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local');

    const isAdminHost =
      host.startsWith('admin.') ||
      host.includes('admin.experiencias') ||
      (isLocalHost && (search.includes('portal=admin') || search.includes('admin=true')));
    const path = url.split('?')[0].split('#')[0];

    if (isAdminHost) {
      return {
        section: 'Administración Central',
        description:
          'Supervisión de socios, lista de espera y conciliación de transferencias en admin.experiencias.club.',
        image: '/assets/images/logo-admin-experiencias-club.png',
        imageAlt: 'Administración EXPERIENCIAS.CLUB',
      };
    }
    if (path.startsWith('/prestadores')) {
      return {
        section: 'Comunidad de Prestadores & Guías Locales',
        description: 'Sumate como guía o prestador de expediciones en Catamarca.',
        image: '/assets/images/laguna_blanca.jpg',
        imageAlt: 'Prestadores de Experiencias Catamarca',
      };
    }
    if (path.startsWith('/socios/emergentes') || path === '/emergentes') {
      return {
        section: 'Socio Emergente',
        description: 'Activá tu cuenta de socio emergente en EXPERIENCIAS.CLUB.',
        image: '/assets/images/catamarca-style.png',
        imageAlt: 'Socio Emergente · EXPERIENCIAS.CLUB',
      };
    }
    if (path.startsWith('/comprobantes')) {
      return {
        section: 'Conciliación de Comprobantes de Pago',
        description: 'Validación y control de transferencias bancarias de expediciones.',
        image: '/assets/images/logo-admin-experiencias-club.png',
        imageAlt: 'Comprobantes de Pago EXPERIENCIAS.CLUB',
      };
    }
    if (path.startsWith('/prestador')) {
      return {
        section: 'Portal de prestadores',
        description:
          'Gestioná tus experiencias, fechas, comprobantes e inscriptos desde el portal de prestadores.',
        image: '/assets/images/logo-club-experiencias.png',
        imageAlt: 'Portal de prestadores · EXPERIENCIAS.CLUB',
      };
    }
    if (path.startsWith('/socios')) {
      return {
        section: 'Comunidad de Socios',
        description: 'Conocé la comunidad de socios y reservá experiencias en Catamarca en EXPERIENCIAS.CLUB.',
        image: '/assets/images/catamarca-style.png',
        imageAlt: 'Socios de EXPERIENCIAS.CLUB',
      };
    }
    return DEFAULT_PAGE_METADATA;
  }
}
