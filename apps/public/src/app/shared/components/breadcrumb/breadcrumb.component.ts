import { Component, input, output, signal, inject, OnInit } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MenuCardComponent, RECOMMENDED_CARD } from './menu-card/menu-card.component';

export interface BreadcrumbNextStep {
  label: string;
  url: string;
}

export interface BreadcrumbNextStepsData {
  kicker: string;
  steps: BreadcrumbNextStep[];
  viewAllLabel?: string;
  viewAllUrl?: string;
}

export interface BreadcrumbItem {
  label: string;
  url?: string;
  nextStepsData?: BreadcrumbNextStepsData;
  mobileOnly?: boolean;
}

// Variable a nivel de módulo para persistir la supresión de hover en transiciones de Angular SPA
let globalSuppressBreadcrumbHover = false;

@Component({
  selector: 'app-breadcrumb',
  standalone: true,
  imports: [RouterLink, MatIconModule, MenuCardComponent],
  templateUrl: './breadcrumb.component.html',
  styleUrl: './breadcrumb.component.css',
})
export class BreadcrumbComponent implements OnInit {
  readonly recommendedCard = RECOMMENDED_CARD;

  private readonly router = inject(Router);

  readonly items = input<BreadcrumbItem[]>([]);
  readonly backAction = input<(() => boolean | void) | null>(null);
  readonly back = output<void>();
  readonly activeMobileIndex = signal<number | null>(null);
  readonly isHoverSuppressed = signal(false);
  private mobileTimer: ReturnType<typeof setTimeout> | null = null;
  private suppressionTimer: ReturnType<typeof setTimeout> | null = null;
  private initialMousePos: { x: number; y: number } | null = null;

  ngOnInit(): void {
    if (typeof window !== 'undefined') {
      const fromSession = sessionStorage.getItem('suppress_breadcrumb_hover');
      if (globalSuppressBreadcrumbHover || fromSession === 'true') {
        this.isHoverSuppressed.set(true);
        sessionStorage.removeItem('suppress_breadcrumb_hover');

        // Desactivar supresión automáticamente tras 2.5s por si el usuario no mueve el cursor
        this.suppressionTimer = setTimeout(() => {
          this.clearHoverSuppression();
        }, 2500);
      }
    }
  }

  clearHoverSuppression(): void {
    if (this.suppressionTimer) {
      clearTimeout(this.suppressionTimer);
      this.suppressionTimer = null;
    }
    this.isHoverSuppressed.set(false);
    globalSuppressBreadcrumbHover = false;
    this.initialMousePos = null;
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem('suppress_breadcrumb_hover');
    }
  }

  onBarMouseLeave(): void {
    this.clearHoverSuppression();
  }

  onBarMouseMove(event: MouseEvent): void {
    if (!this.isHoverSuppressed()) return;
    if (!this.initialMousePos) {
      this.initialMousePos = { x: event.clientX, y: event.clientY };
      return;
    }
    const dist = Math.hypot(
      event.clientX - this.initialMousePos.x,
      event.clientY - this.initialMousePos.y,
    );
    // Si el usuario mueve deliberadamente el cursor más de 20 píxeles, rehabilitamos el hover
    if (dist > 20) {
      this.clearHoverSuppression();
    }
  }

  isItemCurrentPage(item: BreadcrumbItem, last: boolean): boolean {
    if (!item.url) return last;
    const currentPath = (this.router.url || '').split('?')[0].split('#')[0];
    const itemPath = item.url.split('?')[0].split('#')[0];
    return itemPath === currentPath;
  }

  isNextItemMobileOnly(idx: number): boolean {
    const next = this.items()[idx + 1];
    return Boolean(next?.mobileOnly);
  }

  canShowNextSteps(item: BreadcrumbItem, first: boolean, last: boolean): boolean {
    if (item.url && !this.isItemCurrentPage(item, last)) {
      return false;
    }
    return true;
  }

  onItemClick(
    idx: number,
    item: BreadcrumbItem,
    first: boolean,
    last: boolean,
    event: MouseEvent,
  ): void {
    const isCurrentPage = this.isItemCurrentPage(item, last);

    // Si tiene URL y no es la página actual, navega directamente sin abrir el menú en mobile:
    if (item.url && !isCurrentPage) {
      this.closeMobileMenu();
      this.onLinkClick(item.url, event);
      return;
    }

    // En mobile, si tiene menú y el menú NO está abierto todavía, lo mostramos durante 3 segundos:
    if (
      this.isMobileOrTouch() &&
      this.canShowNextSteps(item, first, last) &&
      this.activeMobileIndex() !== idx
    ) {
      event.preventDefault();
      event.stopPropagation();
      this.openMenuForDuration(idx, 3000);
      return;
    }

    // Suprimir hover para que al cargar la nueva página no se abra el mega menú sobre el cursor estático
    globalSuppressBreadcrumbHover = true;
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('suppress_breadcrumb_hover', 'true');
    }

    // Si clickeas en un ítem donde ya estás, recargar la web:
    if (isCurrentPage) {
      event.preventDefault();
      this.closeMobileMenu();
      if (typeof window !== 'undefined') {
        window.location.reload();
      }
      return;
    }

    this.closeMobileMenu();
  }

  onLinkClick(targetUrl: string, event: MouseEvent): void {
    this.closeMobileMenu();
    const currentPath = (this.router.url || '').split('?')[0].split('#')[0];
    const targetPath = (targetUrl || '').split('?')[0].split('#')[0];

    // Suprimir hover para evitar que se abra el menú en la nueva página
    globalSuppressBreadcrumbHover = true;
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('suppress_breadcrumb_hover', 'true');
    }

    // Si se clickea un enlace a la página donde ya estás, recargar la web:
    if (currentPath === targetPath) {
      event.preventDefault();
      if (typeof window !== 'undefined') {
        window.location.reload();
      }
    }
  }

  onNextStepClick(step: BreadcrumbNextStep, event: MouseEvent): void {
    if (step.label === 'Volver atrás') {
      event.preventDefault();
      event.stopPropagation();
      this.closeMobileMenu();
      const previousItem = [...this.items()].reverse().find((item) => item.url);
      const previousUrl = previousItem?.url ?? '/';
      globalSuppressBreadcrumbHover = true;
      if (typeof window !== 'undefined') {
        sessionStorage.setItem('suppress_breadcrumb_hover', 'true');
      }
      void this.router.navigateByUrl(previousUrl);
      return;
    }

    this.onLinkClick(step.url, event);
  }

  openMenuForDuration(idx: number, ms: number = 3000): void {
    if (this.mobileTimer) {
      clearTimeout(this.mobileTimer);
    }
    this.activeMobileIndex.set(idx);
    this.mobileTimer = setTimeout(() => {
      this.activeMobileIndex.set(null);
    }, ms);
  }

  closeMobileMenu(): void {
    if (this.mobileTimer) {
      clearTimeout(this.mobileTimer);
      this.mobileTimer = null;
    }
    this.activeMobileIndex.set(null);
  }

  isMobileOrTouch(): boolean {
    if (typeof window === 'undefined') return false;
    return window.innerWidth <= 900 || 'ontouchstart' in window;
  }

  getNextStepsData(item: BreadcrumbItem): BreadcrumbNextStepsData {
    if (item.nextStepsData) {
      return item.nextStepsData;
    }

    const labelNorm = (item.label || '').toLowerCase().trim();
    const urlNorm = (item.url || '').toLowerCase().trim();

    // 1. INICIO
    if (labelNorm === 'inicio' || urlNorm === '/') {
      return {
        kicker: 'Explorar',
        steps: [
          { label: 'Experiencias & Expediciones', url: '/experiencias' },
          { label: 'Socios', url: '/socios' },
          { label: 'Mi Perfil de Socio', url: '/perfil' },
          { label: 'Volver al inicio', url: '/' },
        ],
      };
    }

    // 2. EXPERIENCIAS / CATÁLOGO
    if (labelNorm.includes('experiencia') || urlNorm === '/experiencias') {
      return {
        kicker: 'Expediciones',
        steps: [
          { label: 'Kayak & Sunset Dique El Jumeal', url: '/experiencias/kayak' },
          { label: 'Fotos de Travesías', url: '/experiencias/fotos' },
          { label: 'Volver atrás', url: '/' },
        ],
      };
    }

    // 3. KAYAK & SUNSET (o subpáginas de kayak)
    if (labelNorm.includes('kayak') || urlNorm === '/experiencias/kayak') {
      return {
        kicker: 'Travesía en Kayak',
        steps: [
          { label: 'Galería Fotográfica Oficial', url: '/experiencias/kayak/fotos' },
          { label: 'Catálogo de Experiencias', url: '/experiencias' },
          { label: 'Volver atrás', url: '/' },
        ],
      };
    }

    // 4. FOTOS O GALERÍA (General o Kayak)
    if (labelNorm.includes('foto') || labelNorm.includes('galería')) {
      return {
        kicker: 'Comunidad & Archivos',
        steps: [
          { label: 'Fotos de Travesías', url: '/experiencias/fotos' },
          { label: 'Travesía en Kayak', url: '/experiencias/kayak' },
          { label: 'Volver atrás', url: '/' },
        ],
      };
    }

    const isProviderContext =
      this.items().some(
        (b) =>
          (b.label || '').toLowerCase().includes('prestador') ||
          (b.url || '').toLowerCase().includes('/prestador'),
      ) ||
      urlNorm.includes('/prestador') ||
      (this.router.url || '').toLowerCase().includes('/prestador');

    // 5. SOCIOS / MEMBRESÍAS
    if (
      !isProviderContext &&
      (labelNorm.includes('socio') || labelNorm.includes('membres') || urlNorm === '/socios')
    ) {
      return {
        kicker: 'Membresías',
        steps: [
          { label: 'Nivel 3: Fundadores', url: '/socios/fundadores' },
          { label: 'Nivel 2: Plenos', url: '/socios/plenos' },
          { label: 'Nivel 1: Emergentes', url: '/socios/emergentes' },
          { label: 'Volver atrás', url: '/' },
        ],
      };
    }

    // 6. SOCIO FUNDADOR O PLENO O EMERGENTE
    if (
      !isProviderContext &&
      (labelNorm.includes('fundador') ||
        labelNorm.includes('activo') ||
        labelNorm.includes('pleno') ||
        labelNorm.includes('emergente') ||
        labelNorm.includes('nivel'))
    ) {
      return {
        kicker: 'Socios',
        steps: [
          { label: 'Nivel 3: Fundadores', url: '/socios/fundadores' },
          { label: 'Nivel 2: Plenos', url: '/socios/plenos' },
          { label: 'Nivel 1: Emergentes', url: '/socios/emergentes' },
          { label: 'Volver atrás', url: '/' },
        ],
      };
    }

    // 7. MI PERFIL O ACTIVIDADES
    if (
      labelNorm.includes('perfil') ||
      labelNorm.includes('actividad') ||
      urlNorm.includes('/perfil')
    ) {
      return {
        kicker: 'Socio',
        steps: [
          { label: 'Mis Actividades & Reservas', url: '/perfil/actividades' },
          { label: 'Socios', url: '/socios' },
          { label: 'Volver atrás', url: '/' },
        ],
      };
    }

    // Fallback general estilo Nat Geo
    return {
      kicker: 'Explorar',
      steps: [
        { label: 'Experiencias & Expediciones', url: '/experiencias' },
        { label: 'Socios', url: '/socios' },
        { label: 'Mi Perfil de Socio', url: '/perfil' },
        { label: 'Volver atrás', url: '/' },
      ],
    };
  }

  readonly supportWhatsappUrl =
    'https://wa.me/5493515490431?text=' +
    encodeURIComponent(
      'Hola! Tengo una duda y necesito asistencia con el Club de Experiencias, ¿me podrían ayudar?',
    );

  readonly instagramUrl = 'https://www.instagram.com/experiencias.club/';

  canShowBackButton(): boolean {
    const currentUrl = (this.router.url || '').split('?')[0].split('#')[0];
    if (!currentUrl || currentUrl === '/' || currentUrl === '') return false;
    const list = this.items().filter((item) => !item.mobileOnly);
    return list.length > 1;
  }

  goBack(): void {
    const customAction = this.backAction();
    if (customAction) {
      const handled = customAction();
      if (handled !== false) {
        return;
      }
    }
    this.back.emit();
    this.performDefaultGoBack();
  }

  performDefaultGoBack(): void {
    const list = this.items();
    // 1. Navegar al paso jerárquico anterior en el breadcrumb que tenga URL definida
    if (list && list.length > 1) {
      for (let i = list.length - 2; i >= 0; i--) {
        if (list[i]?.url) {
          this.router.navigateByUrl(list[i].url!);
          return;
        }
      }
    }

    // 2. Fallback: subir un nivel jerárquico en la URL de la ruta
    const currentUrl = this.router.url.split('?')[0].split('#')[0];
    const segments = currentUrl.split('/').filter(Boolean);
    if (segments.length > 1) {
      segments.pop();
      this.router.navigateByUrl('/' + segments.join('/'));
    } else {
      this.router.navigateByUrl('/');
    }
  }
}
