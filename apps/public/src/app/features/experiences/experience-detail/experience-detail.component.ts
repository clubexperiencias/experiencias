import { Component, HostListener, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { MatIconModule } from '@angular/material/icon';
import { ExperienceService } from '../../../core/services/experience.service';
import { HospedajesService, INITIAL_HOSPEDAJES } from '../../../core/services/hospedajes.service';
import { FavoritesService } from '../../../core/services/favorites.service';
import { DEFAULT_CLUB_PROFILE, isClubExperience, getStoredUsdExchangeRate } from '../../../core/models/club-profile.model';
import {
  Experience,
  ExperiencePricingPack,
  formatPricingPackSchedule,
  isPastExperience,
} from '../../../core/models/experience.model';
import { HeaderComponent } from '../../../shared/components/header/header.component';
import { FooterComponent } from '../../../shared/components/footer/footer.component';
import {
  BreadcrumbComponent,
  BreadcrumbItem,
} from '../../../shared/components/breadcrumb/breadcrumb.component';
import { ArsPipe, FechaPipe } from '../../../shared/pipes/format.pipes';
import {
  extractDatePart,
  extractTimePart,
  getLocalTodayIso,
} from '../../../shared/utils/date.util';

@Component({
  selector: 'app-experience-detail',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    MatIconModule,
    HeaderComponent,
    FooterComponent,
    BreadcrumbComponent,
    ArsPipe,
    FechaPipe,
  ],
  templateUrl: './experience-detail.component.html',
  styleUrl: './experience-detail.component.css',
})
export class ExperienceDetailComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly experienceService = inject(ExperienceService);
  readonly hospedajesService = inject(HospedajesService, { optional: true });
  readonly favoritesService = inject(FavoritesService);
  readonly isClubExperience = isClubExperience;
  readonly formatPricingPackSchedule = formatPricingPackSchedule;
  readonly isLoading = signal(!this.experienceService.hasRemoteExperiences());

  getActivePricingPacks(exp: Experience): ExperiencePricingPack[] {
    return (exp.pricingPacks || []).filter((p) => p.active !== false && p.seats >= 1);
  }

  getUsdPrice(item: Experience | null | undefined): number {
    if (!item) return 0;
    const rate = getStoredUsdExchangeRate() || 1000;
    if (rate > 0 && item.priceArs > 0) {
      return Math.round(item.priceArs / rate);
    }
    return item.priceUsd || 0;
  }

  isFavorite(exp: any): boolean {
    return this.favoritesService.isFavorite(exp);
  }

  toggleFavorite(exp: any, event?: Event): void {
    if (!exp) return;
    this.favoritesService.toggleFavorite(exp, event);
  }

  constructor() {
    this.experienceService.remoteLoadPromise
      .finally(() => {
        this.isLoading.set(false);
      })
      .catch((err) => {
        console.warn('[ExperienceDetail] Error cargando experiencias remotas:', err);
      });

    effect(() => {
      const currentSlug = this.slug();
      const exp = this.exp();
      if (!currentSlug || !exp?.slug) return;
      const cleanCurrent = currentSlug.trim().toLowerCase();
      const cleanCanonical = exp.slug.trim().toLowerCase();
      if (cleanCurrent !== cleanCanonical) {
        const basePath = this.isHospedaje() ? '/experiencias/hospedajes' : '/experiencias';
        this.router.navigate([basePath, exp.slug], {
          replaceUrl: true,
          queryParamsHandling: 'preserve',
        });
      }
    });
  }

  getProviderSlug(item?: any): string | null {
    if (!item) return null;
    if (item.providerSlug) {
      return item.providerSlug.toLowerCase().trim() === 'club'
        ? DEFAULT_CLUB_PROFILE.slug
        : item.providerSlug;
    }
    if (this.isClubExperience(item)) return DEFAULT_CLUB_PROFILE.slug;
    const rawName = (item.providerName || item.providerAgency || '').trim();
    if (rawName && rawName.toLowerCase() !== 'club de experiencias' && rawName.toLowerCase() !== 'club') {
      const fallback = rawName
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)+/g, '');
      if (fallback) return fallback;
    }
    return null;
  }

  readonly mobileMenuOpen = signal(false);

  readonly isHospedaje = computed(() => {
    const exp = this.exp();
    if (exp?.category === 'hospedajes') {
      return true;
    }
    if (typeof window !== 'undefined' && window.location.pathname.includes('/hospedajes')) {
      return true;
    }
    return false;
  });

  private readonly slug = toSignal(
    this.route.paramMap.pipe(
      map(
        (params) =>
          params.get('slug') ?? (this.route.snapshot.data?.['slug'] as string) ?? '',
      ),
    ),
    {
      initialValue:
        this.route.snapshot.paramMap.get('slug') ??
        (this.route.snapshot.data?.['slug'] as string) ??
        '',
    },
  );

  readonly exp = computed(() => {
    const s = this.slug();
    if (!s) return undefined;
    const fromExp = this.experienceService.getPublishedExperienceBySlug(s);
    if (fromExp) return fromExp;
    const clean = s.trim().toLowerCase();
    const hosp =
      this.hospedajesService?.getHospedajeBySlug(s) ||
      INITIAL_HOSPEDAJES.find((h) => h.slug.toLowerCase() === clean);
    if (hosp) {
      return {
        id: hosp.id,
        slug: hosp.slug,
        title: hosp.title,
        shortTitle: hosp.title,
        description: hosp.description,
        region: hosp.region,
        difficulty: 'Baja',
        durationDays: 1,
        durationLabel: 'Por noche',
        altitudeMeters: hosp.altitudeMeters,
        bestSeason: 'Todo el año',
        priceArs: hosp.priceArsPerNight,
        priceUsd: hosp.priceUsdPerNight || 0,
        maxSpotsPerGroup: hosp.capacityPerRoom || 4,
        coverImage: hosp.coverImage,
        galleryImages: hosp.galleryImages || [hosp.coverImage],
        highlights: hosp.highlights || [],
        included: hosp.includedServices || hosp.amenities || [],
        providerName: hosp.hostName,
        providerAgency: hosp.hostAgency,
        providerPhone: hosp.contactWhatsapp || hosp.hostPhone || DEFAULT_CLUB_PROFILE.phone,
        isExclusiveClub: true,
        isLocked: hosp.isLocked,
        status: 'publicada',
      } as Experience;
    }
    return undefined;
  });

  readonly breadcrumbs = computed<BreadcrumbItem[]>(() => {
    const e = this.exp();
    if (this.isHospedaje()) {
      return [
        { label: 'Inicio', url: '/' },
        { label: 'Experiencias', url: '/experiencias' },
        { label: 'Hospedajes', url: '/experiencias/hospedajes' },
        { label: e?.shortTitle || e?.title || 'Detalle' },
      ];
    }
    return [
      { label: 'Inicio', url: '/' },
      { label: 'Experiencias', url: '/experiencias' },
      { label: e?.shortTitle || e?.title || 'Detalle' },
    ];
  });

  readonly isPast = computed(() => isPastExperience(this.exp()));

  readonly paymentRoute = computed(() => {
    const e = this.exp();
    if (!e) return '/experiencias';
    return this.isHospedaje() ? `/experiencias/hospedajes/${e.slug}/pago` : `/experiencias/${e.slug}/pago`;
  });

  readonly photosRoute = computed(() => {
    const e = this.exp();
    if (!e) return ['/experiencias'];
    return this.isHospedaje() ? ['/experiencias/hospedajes', e.slug, 'fotos'] : ['/experiencias', e.slug, 'fotos'];
  });

  isUrl(value?: string): boolean {
    if (!value) return false;
    return /^https?:\/\//i.test(value.trim());
  }

  private isValidGoogleMapsUrl(url: string): boolean {
    if (!/^https?:\/\//i.test(url)) return false;
    try {
      const parsed = new URL(url);
      const host = parsed.hostname.toLowerCase();
      const pathname = parsed.pathname.toLowerCase();
      if (host === 'maps.app.goo.gl') return true;
      if (host === 'goo.gl' && pathname.startsWith('/maps')) return true;
      const isGoogleDomain = /(^|\.)google\.(com|com\.[a-z]{2}|[a-z]{2})$/i.test(host);
      if (isGoogleDomain && (pathname.startsWith('/maps') || /(^|\.)maps\.google\./i.test(host))) {
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  getGoogleMapsUrl(meetingPoint?: string, region?: string, meetingPointUrl?: string): string {
    const explicitUrl = meetingPointUrl?.trim();
    if (explicitUrl && this.isValidGoogleMapsUrl(explicitUrl)) {
      return explicitUrl;
    }
    if (!meetingPoint) {
      return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        region ? region + ', Catamarca' : 'Catamarca',
      )}`;
    }
    const trimmed = meetingPoint.trim();
    if (this.isValidGoogleMapsUrl(trimmed)) {
      return trimmed;
    }
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      trimmed + (region ? ', ' + region : ', Catamarca'),
    )}`;
  }

  hasAlbumPhotos(item?: { albumPhotos?: any[] } | null): boolean {
    if (!item || !Array.isArray(item.albumPhotos)) return false;
    return item.albumPhotos.some((p) => !p.isCover) || item.albumPhotos.length > 1;
  }

  /**
   * Vista previa / portada del álbum en /experiencias/:slug:
   * selecciona la primera foto destacada (fallback a la primera no-portada o portada general).
   */
  readonly albumPreviewPhoto = computed<string | null>(() => {
    const e = this.exp();
    if (!e || !Array.isArray(e.albumPhotos) || e.albumPhotos.length === 0) return null;
    const firstFeatured = e.albumPhotos.find((p) => p.isFeatured && p.url);
    if (firstFeatured) return firstFeatured.url;
    const firstNonCover = e.albumPhotos.find((p) => !p.isCover && p.url);
    if (firstNonCover) return firstNonCover.url;
    return e.coverImage || e.albumPhotos[0]?.url || null;
  });

  readonly albumPhotosCount = computed<number>(() => {
    const e = this.exp();
    if (!e) return 0;
    const album = Array.isArray(e.albumPhotos) ? e.albumPhotos : [];
    const hasCoverImage = Boolean(e.coverImage?.trim());
    const coverAlreadyInAlbum = album.some((p) => p.isCover);
    const total = album.length + (hasCoverImage && !coverAlreadyInAlbum ? 1 : 0);
    return Math.min(12, total);
  });

  readonly upcomingDates = computed<string[]>(() => {
    const e = this.exp();
    if (!e || !e.dates) return [];
    const today = getLocalTodayIso();
    const slots = e.dateSlots || [];
    return e.dates
      .filter((d) => {
        const base = extractDatePart(d);
        if (base < today) return false;
        const exactSlot = slots.find((s) => s.date === d);
        const daySlot = base !== d ? slots.find((s) => s.date === base) : undefined;
        return !Boolean((exactSlot ?? daySlot)?.closed);
      })
      .sort();
  });

  readonly upcomingDayGroups = computed<
    Array<{ datePart: string; times: string[]; targetDateParam: string }>
  >(() => {
    const grouped = new Map<string, string[]>();
    for (const entry of this.upcomingDates()) {
      const datePart = extractDatePart(entry);
      const time = extractTimePart(entry);
      const list = grouped.get(datePart) || [];
      if (time && !list.includes(time)) {
        list.push(time);
      }
      grouped.set(datePart, list);
    }
    return Array.from(grouped.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([datePart, times]) => ({
        datePart,
        times,
        targetDateParam: times.length === 1 ? `${datePart} ${times[0]}` : datePart,
      }));
  });

  readonly whatsAppInquiryUrl = computed(() => {
    const e = this.exp();
    const phone = e?.providerPhone || DEFAULT_CLUB_PROFILE.phone;
    const cleanPhone = (phone || '5493834567890').replace(/\D/g, '') || '5493834567890';
    const title = e?.title || 'Experiencia';
    const text = encodeURIComponent(
      `Hola! Quisiera consultar por próximas fechas y disponibilidad para la experiencia: "${title}".`,
    );
    return `https://wa.me/${cleanPhone}?text=${text}`;
  });

  readonly shareCopied = signal(false);
  private shareTimeout: any = null;

  async shareExperience(item?: any): Promise<void> {
    if (!item) return;
    const url =
      typeof window !== 'undefined'
        ? window.location.href
        : `https://experiencias.club/experiencias/${item.slug}`;
    const shareData = {
      title: `${item.title} | EXPERIENCIAS.CLUB`,
      text: item.description || `Descubrí "${item.title}" en EXPERIENCIAS.CLUB Catamarca.`,
      url,
    };

    const isMobile =
      typeof window !== 'undefined' &&
      (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ||
        (typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 768px)').matches));

    if (
      isMobile &&
      typeof navigator !== 'undefined' &&
      navigator.share &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare(shareData)
    ) {
      try {
        await navigator.share(shareData);
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(url);
      } else {
        const input = document.createElement('input');
        input.value = url;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      this.shareCopied.set(true);
      if (this.shareTimeout) clearTimeout(this.shareTimeout);
      this.shareTimeout = setTimeout(() => {
        this.shareCopied.set(false);
      }, 2500);
    } catch {
      // Ignorar fallback error
    }
  }

  readonly itinerarySteps = computed<{ time: string; title: string; description: string }[]>(() => {
    const e = this.exp();
    if (!e) return [];

    // 1. Respetar siempre el itinerario real configurado en la base de datos
    if (e.itinerary && e.itinerary.trim()) {
      const lines = e.itinerary
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length > 0) {
        return lines.map((line, idx) => {
          const matchTime = line.match(/^(\d{1,2}:\d{2}(?:\s*hs)?)(?:\s*[-–:]\s*|\s+)(.*)$/i);
          if (matchTime) {
            const time = matchTime[1];
            const rest = matchTime[2];
            const parts = rest.split(/\s+[-–—]\s+|:\s+/);
            const title = parts[0] || `Etapa ${idx + 1}`;
            const description = parts.slice(1).join(' - ') || parts[0];
            return { time, title, description };
          }
          const parts = line.split(/\s+[-–—]\s+/);
          if (parts.length > 1) {
            return {
              time: lines.length > 1 ? `Etapa ${idx + 1}` : 'Horario',
              title: parts[0],
              description: parts.slice(1).join(' - '),
            };
          }
          return {
            time: lines.length > 1 ? `Etapa ${idx + 1}` : 'Horario & Salidas',
            title: lines.length > 1 ? line : 'Cronograma de la Actividad',
            description: line,
          };
        });
      }
    }

    return [
      {
        time: 'Punto de Inicio',
        title: 'Recepción & Charla Técnica de Seguridad',
        description:
          'Encuentro en el punto fijado con los guías locales, verificación de indumentaria y briefing sobre el recorrido y protocolos de la zona.',
      },
      {
        time: 'Media Jornada',
        title: 'Desarrollo de la Travesía & Exploración Guiada',
        description:
          'Avance a ritmo cuidado con paradas interpretativas de flora, fauna y geología local, optimizando las mejores condiciones de luz para fotografía.',
      },
      {
        time: 'Cierre',
        title: 'Desconcentración & Momento Compartido',
        description:
          'Finalización del recorrido, retorno seguro y espacio para compartir impresiones y refrigerio con productos catamarqueños.',
      },
    ];
  });

  toggleMobileMenu(event: Event): void {
    event.stopPropagation();
    this.mobileMenuOpen.update((v) => !v);
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    this.mobileMenuOpen.set(false);
  }
}
