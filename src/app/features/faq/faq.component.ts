import { Component, HostListener, signal, computed, OnInit, inject, DestroyRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, NavigationEnd, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { HeaderComponent } from '../../shared/components/header/header.component';
import { FooterComponent } from '../../shared/components/footer/footer.component';
import { FounderAdComponent } from '../../shared/components/founder-ad/founder-ad.component';
import {
  BreadcrumbComponent,
  BreadcrumbItem,
} from '../../shared/components/breadcrumb/breadcrumb.component';

export type FaqCategory = 'todas' | 'experiencias' | 'membresias' | 'reservas' | 'prestadores';

export interface FaqItem {
  id: string;
  category: FaqCategory;
  question: string;
  answer: string;
  highlight?: string;
}

@Component({
  selector: 'app-faq',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    FormsModule,
    MatIconModule,
    HeaderComponent,
    FooterComponent,
    BreadcrumbComponent,
    FounderAdComponent,
  ],
  templateUrl: './faq.component.html',
  styleUrl: './faq.component.css',
})
export class FaqComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly faqJsonLdId = 'faq-page-jsonld';

  readonly breadcrumbs: BreadcrumbItem[] = [
    { label: 'Inicio', url: '/' },
    { label: 'Preguntas Frecuentes' },
  ];

  // Manifiesto del Club (vista desplegable en /faq con auto-cierre de 16s)
  readonly showManifesto = signal(false);
  private manifestoTimer: any = null;

  // Notificación flotante: Plataforma en construcción (Estilo Toast Favoritos)
  readonly showConstructionNotice = signal(false);
  private constructionTimer: any = null;
  private previousActiveElement: HTMLElement | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.clearConstructionTimer();
      this.clearManifestoTimer();
      this.removeFaqJsonLd();
    });

    // Detectar navegaciones a '/faq' (incluso si el usuario ya está en '/faq')
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((e) => {
        const cleanUrl = (e.urlAfterRedirects || e.url || '').split('?')[0].split('#')[0];
        if (cleanUrl === '/faq') {
          this.triggerConstructionNotice();
        }
      });
  }

  clearManifestoTimer(): void {
    if (this.manifestoTimer) {
      clearTimeout(this.manifestoTimer);
      this.manifestoTimer = null;
    }
  }

  toggleManifesto(): void {
    const isOpening = !this.showManifesto();
    this.clearManifestoTimer();

    if (isOpening) {
      this.manifestoTimer = setTimeout(() => {
        if (this.showManifesto()) {
          this.closeManifesto();
        }
      }, 16000);
    }

    this.showManifesto.set(isOpening);
  }

  closeManifesto(): void {
    this.clearManifestoTimer();
    this.showManifesto.set(false);
  }

  ngOnInit(): void {
    this.triggerConstructionNotice();
    this.injectFaqJsonLd();
  }

  private injectFaqJsonLd(): void {
    if (typeof document === 'undefined') return;
    this.removeFaqJsonLd();
    const script = document.createElement('script');
    script.id = this.faqJsonLdId;
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: this.faqs.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer,
        },
      })),
    });
    document.head.appendChild(script);
  }

  private removeFaqJsonLd(): void {
    if (typeof document === 'undefined') return;
    document.getElementById(this.faqJsonLdId)?.remove();
  }

  triggerConstructionNotice(): void {
    this.clearConstructionTimer();
    this.showConstructionNotice.set(false);
    this.constructionTimer = setTimeout(() => {
      this.showConstructionNotice.set(true);
      this.constructionTimer = setTimeout(() => {
        this.showConstructionNotice.set(false);
        this.constructionTimer = null;
      }, 7000);
    }, 60);
  }

  onNoticeFocusIn(event?: FocusEvent): void {
    if (
      typeof document !== 'undefined' &&
      event?.relatedTarget instanceof HTMLElement
    ) {
      const notice = document.querySelector('.is-construction-toast');
      if (!notice || !notice.contains(event.relatedTarget)) {
        this.previousActiveElement = event.relatedTarget;
      }
    }
    this.pauseConstructionTimer();
  }

  onNoticeFocusOut(event?: FocusEvent): void {
    if (event?.currentTarget && event?.relatedTarget) {
      const currentTarget = event.currentTarget as HTMLElement;
      const nextTarget = event.relatedTarget as Node;
      if (currentTarget.contains(nextTarget)) {
        return;
      }
    }
    if (this.showConstructionNotice()) {
      this.resumeConstructionTimer();
    }
  }

  pauseConstructionTimer(): void {
    if (this.constructionTimer) {
      clearTimeout(this.constructionTimer);
      this.constructionTimer = null;
    }
  }

  resumeConstructionTimer(): void {
    this.pauseConstructionTimer();
    this.constructionTimer = setTimeout(() => {
      this.showConstructionNotice.set(false);
      this.constructionTimer = null;
    }, 7000);
  }

  dismissConstructionNotice(): void {
    this.restoreFocusToStableTarget();
    this.clearConstructionTimer();
    this.showConstructionNotice.set(false);
  }

  private restoreFocusToStableTarget(): void {
    if (typeof document === 'undefined') return;

    const noticeEl = document.querySelector('.is-construction-toast');
    const isFocusInside =
      noticeEl && document.activeElement && noticeEl.contains(document.activeElement);

    if (
      this.previousActiveElement &&
      typeof this.previousActiveElement.focus === 'function' &&
      document.contains(this.previousActiveElement) &&
      (!noticeEl || !noticeEl.contains(this.previousActiveElement))
    ) {
      this.previousActiveElement.focus();
      this.previousActiveElement = null;
      return;
    }

    if (isFocusInside) {
      const fallback =
        document.querySelector<HTMLElement>('.faq-search-input') ||
        document.querySelector<HTMLElement>('#faq-title') ||
        document.querySelector<HTMLElement>('.faq-main-content');

      if (fallback && typeof fallback.focus === 'function') {
        if (
          !fallback.hasAttribute('tabindex') &&
          fallback.tagName !== 'INPUT' &&
          fallback.tagName !== 'BUTTON'
        ) {
          fallback.setAttribute('tabindex', '-1');
        }
        fallback.focus();
      }
    }
  }

  private clearConstructionTimer(): void {
    if (this.constructionTimer) {
      clearTimeout(this.constructionTimer);
      this.constructionTimer = null;
    }
  }

  readonly mobileMenuOpen = signal(false);
  readonly selectedCategory = signal<FaqCategory>('todas');
  readonly searchQuery = signal('');
  readonly activeFaqId = signal<string | null>(null);

  readonly categories: { id: FaqCategory; label: string }[] = [
    { id: 'todas', label: 'Todas las preguntas' },
    { id: 'experiencias', label: 'Experiencias & Salidas' },
    { id: 'membresias', label: 'Membresías & Socios' },
    { id: 'reservas', label: 'Reservas & Pagos' },
    { id: 'prestadores', label: 'Prestadores & Guías' },
  ];

  readonly faqs: FaqItem[] = [
    {
      id: 'que-es-el-club',
      category: 'experiencias',
      question: '¿Qué es EXPERIENCIAS.CLUB y qué actividades puedo reservar?',
      answer:
        'Somos la plataforma local nacida en Catamarca que te conecta de forma directa con prestadores habilitados —sin intermediarios tradicionales— para vivir expediciones andinas en 4x4, travesías náuticas (kayak y Stand Up Paddle en el Dique El Jumeal), trekking, city tours y propuestas gastronómicas regionales. Podés elegir experiencias privadas para tu grupo o sumarte a salidas compartidas ya programadas.',
      highlight: 'Conexión directa con prestadores habilitados de Catamarca, sin intermediarios.',
    },
    {
      id: 'prestadores-seguros',
      category: 'prestadores',
      question: '¿Cómo sé que los prestadores son seguros y confiables?',
      answer:
        'Cada prestador que ves en la plataforma pasa por un proceso de validación local: verificamos que cuente con habilitación provincial vigente de Turismo Activo (Ley N° 5.713) y/o registro en el Portal Municipal de Prestadores Turísticos (NRPMPT) de San Fernando del Valle de Catamarca. Además, las calificaciones y comentarios publicados pertenecen únicamente a viajeros y residentes que cuentan con un pago aprobado en la plataforma.',
      highlight: 'Prestadores validados con habilitación provincial (Ley N° 5.713) y/o NRPMPT.',
    },
    {
      id: 'sena-blindada-pagos',
      category: 'reservas',
      question: '¿Cómo se paga la reserva?',
      answer:
        'Buscamos que reserves con tranquilidad y con precios claros. Al reservar en la plataforma abonás el valor total de la tarifa (aplicando los descuentos o packs vigentes) mediante transferencia bancaria directa al prestador sin recargo; y cuando el prestador tiene su cuenta de Mercado Pago vinculada, también podés pagar online con Mercado Pago (débito, crédito o dinero en cuenta) sumando el recargo configurado —por ejemplo, con el 12% por defecto, una reserva de $60.000 ARS totaliza $67.200 ARS—. Siempre ves el desglose exacto antes de confirmar el pago.',
      highlight:
        'Valor total de la tarifa: transferencia bancaria sin recargo, o Mercado Pago (cuando el prestador tiene cuenta vinculada) con el recargo configurado.',
    },
    {
      id: 'beneficios-reservar-plataforma',
      category: 'reservas',
      question: '¿Por qué me conviene reservar por EXPERIENCIAS.CLUB en lugar de coordinar por fuera?',
      answer:
        'Al reservar dentro de la plataforma activás beneficios concretos que no existen en un arreglo informal por chat: tu seña cuenta con Garantía Climática, incluís la gestión de tu Seguro de Accidentes Personales antes de iniciar la salida, recibís un voucher claro con punto de encuentro en mapa y recordatorios automáticos por WhatsApp, accedés al álbum de fotos HD de tu jornada y sumás un 5% en créditos para usar en otra experiencia dentro de los siguientes 90 días.',
      highlight: 'Garantía Climática, seguro incluido, fotos HD y 5% en créditos para próximas salidas.',
    },
    {
      id: 'seguro-accidentes-personales',
      category: 'experiencias',
      question: '¿Las actividades incluyen seguro de accidentes personales?',
      answer:
        'Sí. En las actividades de turismo activo y aventura cargamos tu nombre completo y DNI antes de salir para respaldar tu participación con Seguro de Accidentes Personales (cobertura de muerte, invalidez y asistencia médico-farmacéutica por reintegro a través de aseguradoras autorizadas por la SSN, en línea con la Ley N° 5.713). Al completar tu reserva recibís tu comprobante digital directamente en tu WhatsApp.',
      highlight: 'Seguro de Accidentes Personales gestionado antes de cada salida con comprobante digital.',
    },
    {
      id: 'salidas-compartidas',
      category: 'experiencias',
      question: 'Viajo solo o en pareja, ¿tengo que pagar una camioneta 4x4 completa?',
      answer:
        '¡No hace falta! Además de nuestras expediciones privadas a medida, podés anotarte en las Salidas Compartidas hacia destinos como Campo de Piedra Pómez, Ruta de los Seismiles, Balcón del Pissis o Ruinas del Shincal, pagando únicamente por tu plaza. En cada fecha ves en tiempo real cuántos lugares disponibles quedan para completar el grupo; si 48 horas antes no se alcanza el cupo mínimo, podés reprogramar sin cargo o recibir el reintegro del 100% de tu seña.',
      highlight: 'Sumate a Salidas Compartidas pagando solo tu plaza, con cupos en tiempo real.',
    },
    {
      id: 'clima-suspension',
      category: 'reservas',
      question: '¿Qué pasa si hay mal clima o viento y se suspende la actividad?',
      answer:
        'En la montaña y en el agua, la seguridad está siempre primero. Si el prestador suspende la salida por viento fuerte en el Dique El Jumeal, tormentas, nieve o condiciones climáticas en altura, se activa automáticamente tu Garantía Climática: elegís reprogramar para la próxima fecha disponible sin costo adicional o solicitás la devolución total de lo abonado online.',
      highlight: 'Garantía Climática: reprogramación sin cargo o devolución del 100% de lo abonado online.',
    },
    {
      id: 'equipamiento-necesario',
      category: 'experiencias',
      question: '¿Qué está incluido en cada experiencia y qué necesito llevar?',
      answer:
        'En cada ficha vas a ver detallado qué incluye la tarifa (guía habilitado, traslado, embarcación o equipamiento técnico) y qué gastos corren por cuenta del viajero (como almuerzos o entradas a áreas protegidas). Por ejemplo, si visitás el Campo de Piedra Pómez, tené en cuenta que el ingreso se abona exclusivamente por medios electrónicos —no se acepta efectivo— con tarifas diferenciadas para residentes catamarqueños, argentinos y extranjeros. Para salidas náuticas en El Jumeal, te sugerimos llevar ropa cómoda para mojar, una muda de recambio, zapatillas que puedan mojarse, toalla, botella de agua, gorra y protector solar.',
      highlight: 'Detalle transparente de servicios provistos, entradas y equipamiento sugerido en cada ficha.',
    },
    {
      id: 'beneficios-residentes',
      category: 'membresias',
      question: 'Vivo en Catamarca, ¿hay descuentos o beneficios para residentes?',
      answer:
        '¡Sí! Como residente catamarqueño podés acceder a los beneficios del Club Catamarca: promociones especiales entre semana (de martes a jueves en el Dique El Jumeal y propuestas del Valle Central), escapadas de fin de semana aprovechando tarifas diferenciales para locales y un 5% en créditos tras cada experiencia completada para probar otra actividad diferente. Además, al dejarnos una breve reseña luego de tu salida, desbloqueás tus fotos en alta calidad y un código de 10% de regalo para compartir con un amigo.',
      highlight: 'Promociones Club Catamarca entre semana, 5% en créditos y 10% de regalo para un amigo.',
    },
    {
      id: 'ser-prestador',
      category: 'prestadores',
      question: 'Tengo un emprendimiento turístico o un alojamiento, ¿cómo me sumo a EXPERIENCIAS.CLUB?',
      answer:
        'Si sos prestador de actividades habilitado (con registro vigente bajo Ley N° 5.713 / NRPMPT): te activamos en 48 horas vinculando tu cuenta de Mercado Pago. En las reservas generadas por nuestra plataforma retenés el 92,4% de tu tarifa (solo 6% de comisión con Seña Blindada) y, si usás tu enlace personal para gestionar a tus propios clientes de Instagram, WhatsApp o Google Maps, la comisión para vos es del 0%.\n\nSi administrás un hotel, apart o cabaña: te armamos sin costo una Guía Digital de Bienvenida con código QR (con tu marca, clave de Wi-Fi y recomendaciones locales) y recibís un 5% de comisión mensual liquidado puntualmente el día 5 de cada mes con detalle transparente por cada reserva de $50.000 ARS o más realizada por tus huéspedes.',
      highlight: 'Activación en 48h con Mercado Pago, 0% en clientes propios y 5% mensual para alojamientos.',
    },
  ];

  readonly filteredFaqs = computed(() => {
    const cat = this.selectedCategory();
    const query = this.searchQuery().toLowerCase().trim();

    return this.faqs.filter((faq) => {
      const matchCategory = cat === 'todas' || faq.category === cat;
      const matchQuery =
        !query ||
        faq.question.toLowerCase().includes(query) ||
        faq.answer.toLowerCase().includes(query) ||
        (faq.highlight && faq.highlight.toLowerCase().includes(query));

      return matchCategory && matchQuery;
    });
  });

  toggleMobileMenu(event: Event): void {
    event.stopPropagation();
    this.mobileMenuOpen.update((v) => !v);
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    this.mobileMenuOpen.set(false);
  }

  selectCategory(category: FaqCategory): void {
    this.selectedCategory.set(category);
  }

  toggleFaq(id: string): void {
    this.activeFaqId.update((current) => (current === id ? null : id));
  }

  isOpen(id: string): boolean {
    return this.activeFaqId() === id;
  }

  clearSearch(): void {
    this.searchQuery.set('');
  }
}
