import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, NavigationEnd, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { filter } from 'rxjs';
import { ExperienceService, RESERVED_EXPERIENCE_SLUGS } from '../../../core/services/experience.service';
import { StorageService } from '../../../core/services/storage.service';
import { AdminStoreService } from '../../../core/services/admin-store.service';
import { ExperienceProposalRequest, parseConfirmedProposalDates, slugify } from '../../../core/services/provider-store.service';
import { ALTITUDE_OPTIONS, EXPERIENCE_CATEGORY_OPTIONS, EXPERIENCE_DURATION_OPTIONS, Experience, ExperienceAlbumPhoto, ExperiencePricingPack } from '../../../core/models/experience.model';
import {
  ExperienceFormComponent,
  ExperienceFormPayload,
} from '../../../shared/components/experience-form/experience-form.component';
import { ProviderExperience, ProviderUser } from '../../../core/models/bank-transfer.model';
import { isClubExperience } from '../../../core/models/club-profile.model';
import { ArsPipe, FechaPipe } from '../../../shared/pipes/format.pipes';
import {
  extractDatePart,
  extractTimePart,
  getLocalTodayIso,
  isValidDateKey,
  isValidDateOrDateTimeKey,
} from '../../../shared/utils/date.util';
import {
  exportExperiencesToCsv,
  getPublicExperienceUrl,
} from '../../../shared/utils/csv.util';
import { SUPABASE_CLIENT, isSupabaseConfigured } from '../../../core/supabase/supabase.client';

export type ExperienceTab = 'all' | 'publicadas' | 'postulaciones' | 'ocultas' | 'borradores';

const LODGING_STAY_RANGE_REGEX =
  /^(\d{4}-\d{2}-\d{2})\s+al\s+(\d{4}-\d{2}-\d{2})(?:\s*\((\d+)\s+noches?\))?$/i;

export interface ExperienceFavoritedMember {
  id?: string;
  name: string;
  email: string;
  phone?: string;
  avatar?: string;
  tier: string;
  memberNumber?: string | number | null;
  favoritedAt?: string;
}

@Component({
  selector: 'app-admin-experiences',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule, MatIconModule, ArsPipe, FechaPipe, ExperienceFormComponent],
  templateUrl: './admin-experiences.component.html',
  styleUrl: './admin-experiences.component.css',
})
export class AdminExperiencesComponent implements OnInit {
  private readonly experienceService = inject(ExperienceService);
  private readonly storageService = inject(StorageService);
  readonly adminStore = inject(AdminStoreService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly supabase = inject(SUPABASE_CLIENT, { optional: true });

  readonly detailFavoritedMembers = signal<ExperienceFavoritedMember[]>([]);
  readonly isLoadingDetailFavorites = signal<boolean>(false);
  readonly detailFavoritesError = signal<string | null>(null);
  private experienceFavoritesRequestToken = 0;

  isClub(exp?: Partial<Experience> | null): boolean {
    return isClubExperience(exp);
  }

  getExpProviderName(exp?: Partial<Experience> | null): string {
    if (!exp) return 'Club de Experiencias';
    const rawExpProviderName = (exp.providerAgency?.trim() || exp.providerName?.trim() || '');
    const isExplicitExternal =
      rawExpProviderName !== '' &&
      rawExpProviderName.toLowerCase() !== 'club de experiencias' &&
      rawExpProviderName.toLowerCase() !== 'club';

    if (isExplicitExternal) {
      return rawExpProviderName;
    }

    if (exp.id) {
      const matchingProposal = this.findMatchingProposal({ id: exp.id, slug: exp.slug, title: exp.title });
      const proposalCreator = (matchingProposal?.providerAgency || matchingProposal?.providerName || '').trim();
      if (
        proposalCreator !== '' &&
        proposalCreator.toLowerCase() !== 'club de experiencias' &&
        proposalCreator.toLowerCase() !== 'club'
      ) {
        return proposalCreator;
      }
    }

    if (this.isClub(exp)) {
      return this.adminStore.clubProfile().name || 'Club de Experiencias';
    }

    return rawExpProviderName || 'Club de Experiencias';
  }

  getExpProviderPhone(exp?: Partial<Experience> | null): string {
    if (!exp) return '';
    if (exp.providerPhone) return exp.providerPhone;
    if (exp.id) {
      const matching = this.findMatchingProposal({ id: exp.id, slug: exp.slug, title: exp.title });
      if (matching?.providerPhone) return matching.providerPhone;
    }
    if (exp.providerId) {
      const p = this.registeredProviders().find((pr) => pr.id === exp.providerId);
      if (p?.phone) return p.phone;
    }
    return '';
  }

  getWhatsappLink(phone?: string, name?: string): string {
    if (!phone) return '#';
    const cleanDigits = phone.replace(/\D/g, '');
    const text = encodeURIComponent(
      `Hola ${name || ''}, te contactamos desde el equipo de Experiencias Club respecto a tu postulación.`,
    );
    return `https://wa.me/${cleanDigits}?text=${text}`;
  }

  readonly isCurrentExperienceClub = computed(() => {
    const inputName = this.editProviderName().trim().toLowerCase();
    if (inputName && inputName !== 'club de experiencias' && inputName !== 'club') {
      return false;
    }
    const exp = this.editingExperience();
    if (!exp) return false;
    const matchingProposal = this.findMatchingProposal(exp);
    const proposalCreator = (matchingProposal?.providerAgency || matchingProposal?.providerName || '').trim().toLowerCase();
    if (proposalCreator && proposalCreator !== 'club de experiencias' && proposalCreator !== 'club') {
      return false;
    }
    return isClubExperience(exp);
  });

  openClubProfileModal(): void {
    this.adminStore.openClubProfileModal();
  }

  readonly experiences = this.experienceService.experiences;
  readonly isExperiencesLoading = this.experienceService.isLoading;
  readonly isCatalogLoading = computed(
    () =>
      this.isExperiencesLoading() ||
      Boolean(this.adminStore.providerStore.isLoadingProposals?.()),
  );
  readonly isResolvingRoute = signal(false);
  readonly isResolvingEdit = signal(false);
  readonly activeTab = signal<ExperienceTab>('all');

  getDisplayPriceUsd(exp: Pick<Experience, 'priceArs' | 'priceUsd'> | null | undefined): number {
    if (!exp) return 0;
    const ars = Number(exp.priceArs) || 0;
    if (ars > 0) {
      const rate = Number(this.usdExchangeRate()) || 1000;
      return Math.round(ars / rate);
    }
    return Math.max(0, Math.round(Number(exp.priceUsd) || 0));
  }
  readonly searchQuery = signal<string>('');

  readonly allCount = computed(() => this.experienceService.experiences().length);
  readonly publishedCount = computed(
    () => this.experienceService.experiences().filter((e) => e.status === 'publicada').length,
  );
  readonly pendingCount = computed(
    () => this.experienceService.experiences().filter((e) => e.status === 'pendiente').length,
  );
  readonly pausedCount = computed(
    () => this.experienceService.experiences().filter((e) => e.status === 'oculta').length,
  );
  readonly draftCount = computed(
    () =>
      this.experienceService
        .experiences()
        .filter((e) => !e.status || e.status === 'borrador' || e.status === 'rechazada').length,
  );

  readonly filteredExperiences = computed(() => {
    const tab = this.activeTab();
    const q = this.searchQuery().trim().toLowerCase();
    let list = this.experienceService.experiences();

    if (tab === 'publicadas') {
      list = list.filter((e) => e.status === 'publicada');
    } else if (tab === 'postulaciones') {
      list = list.filter((e) => e.status === 'pendiente');
    } else if (tab === 'ocultas') {
      list = list.filter((e) => e.status === 'oculta');
    } else if (tab === 'borradores') {
      list = list.filter((e) => !e.status || e.status === 'borrador' || e.status === 'rechazada');
    }

    if (q) {
      list = list.filter(
        (e) =>
          (e.title && e.title.toLowerCase().includes(q)) ||
          (e.slug && e.slug.toLowerCase().includes(q)) ||
          (e.region && e.region.toLowerCase().includes(q)) ||
          (e.providerName && e.providerName.toLowerCase().includes(q)) ||
          (e.providerAgency && e.providerAgency.toLowerCase().includes(q)) ||
          (this.getExpProviderName(e) && this.getExpProviderName(e).toLowerCase().includes(q)) ||
          (e.providerEmail && e.providerEmail.toLowerCase().includes(q)),
      );
    }

    return list;
  });

  readonly feedbackToast = signal<string | null>(null);
  readonly saving = signal(false);
  readonly processingProposalIds = signal<Set<string>>(new Set<string>());

  isProposalProcessing(id: string): boolean {
    return this.processingProposalIds().has(id);
  }

  readonly isRouteEditMode = signal(false);
  readonly isRouteCreateMode = signal(false);
  readonly isRouteDetailMode = signal(false);
  readonly notFound = signal(false);
  readonly currentUrl = signal(this.router.url);

  private readonly isAdminRoute = computed(() => {
    const rawPath = this.currentUrl().split('?')[0].split('#')[0];
    const segments = rawPath.split('/').filter(Boolean);
    return segments[0] === 'admin';
  });

  readonly backToListLink = computed(() => {
    return this.isAdminRoute() ? '/admin/experiencias' : '/experiencias';
  });

  readonly newExperienceRoute = computed(() => {
    return this.isAdminRoute() ? '/admin/experiencias/nueva' : '/experiencias/nueva';
  });

  readonly isLodging = computed(() => {
    return this.editCategory() === 'hospedajes';
  });

  getDetailRoute(exp: Experience | { slug?: string }): string {
    const base = this.isAdminRoute() ? '/admin/experiencias' : '/experiencias';
    return `${base}/${exp.slug || ''}`;
  }

  getEditRoute(exp: Experience | { slug?: string }): string {
    const base = this.isAdminRoute() ? '/admin/experiencias' : '/experiencias';
    return `${base}/${exp.slug || ''}/editar`;
  }

  getConfigRoute(): string {
    const base = this.isAdminRoute() ? '/admin' : '';
    return `${base}/configuracion`;
  }

  getGoogleMapsUrl(meetingPoint?: string, region?: string, customUrl?: string): string {
    if (customUrl && customUrl.trim()) {
      return customUrl.trim();
    }
    if (meetingPoint && (meetingPoint.startsWith('http://') || meetingPoint.startsWith('https://'))) {
      return meetingPoint;
    }
    const query = encodeURIComponent(`${meetingPoint || ''} ${region || 'Catamarca'}`.trim());
    return `https://www.google.com/maps/search/?api=1&query=${query}`;
  }

  readonly upcomingDates = computed<string[]>(() => {
    const e = this.editingExperience();
    if (!e || !e.dates) return [];
    const today = getLocalTodayIso();
    return e.dates
      .filter((d) => {
        if (!d) return false;
        const trimmed = String(d).trim();
        if (!isValidDateOrDateTimeKey(trimmed)) return false;
        return extractDatePart(trimmed) >= today;
      })
      .sort();
  });

  readonly upcomingDateItems = computed<
    Array<{ raw: string; datePart: string; timePart: string | null }>
  >(() =>
    this.upcomingDates().map((raw) => ({
      raw,
      datePart: extractDatePart(raw),
      timePart: extractTimePart(raw),
    })),
  );

  readonly pastDatesHistory = computed<
    Array<{
      dateKey: string;
      datePart: string;
      endDatePart?: string;
      nightsCount?: number;
      timePart: string | null;
      participantsCount: number;
      bookingsCount: number;
      memberNames: string[];
    }>
  >(() => {
    const e = this.editingExperience();
    if (!e) return [];

    const submissions =
      typeof this.adminStore.submissions === 'function' ? this.adminStore.submissions() : [];
    if (!Array.isArray(submissions) || submissions.length === 0) return [];

    const today = getLocalTodayIso();
    const candidateKeys = new Set<string>();
    const addKey = (val?: string | null) => {
      const clean = (val || '').trim().toLowerCase();
      if (!clean) return;
      candidateKeys.add(clean);
      const stripped = clean.replace(/^exp-/, '');
      candidateKeys.add(stripped);
      candidateKeys.add(`exp-${stripped}`);
    };
    addKey(e.id);
    addKey(e.slug);
    addKey(e.initialSlug);
    if (Array.isArray(e.slugAliases)) {
      for (const alias of e.slugAliases) addKey(alias);
    }
    const normalizedExpTitle = (e.title || '').trim().toLowerCase();

    const byDate = new Map<
      string,
      {
        datePart: string;
        endDatePart?: string;
        nightsCount?: number;
        timePart: string | null;
        participantsCount: number;
        bookingsCount: number;
        memberNames: string[];
      }
    >();

    for (const sub of submissions) {
      if (!sub || sub.status === 'rechazado') continue;
      const subExpId = (sub.experienceId || '').trim().toLowerCase();
      const subExpTitle = (sub.experienceTitle || '').trim().toLowerCase();
      const matchesExp =
        subExpId !== ''
          ? candidateKeys.has(subExpId)
          : normalizedExpTitle !== '' && subExpTitle === normalizedExpTitle;
      if (!matchesExp) continue;

      const rawDate = (sub.date || '').trim();
      let datePart: string;
      let endDatePart: string | undefined;
      let nightsCount: number | undefined;
      let timePart: string | null = null;

      if (isValidDateOrDateTimeKey(rawDate)) {
        datePart = extractDatePart(rawDate);
        if (datePart >= today) continue;
        timePart = extractTimePart(rawDate);
      } else {
        const stayMatch = LODGING_STAY_RANGE_REGEX.exec(rawDate);
        if (!stayMatch) continue;
        const [, startIso, endIso, nightsRaw] = stayMatch;
        if (!isValidDateKey(startIso) || !isValidDateKey(endIso) || endIso <= startIso) continue;
        // Una estadía de hospedaje pasa al historial una vez finalizada su fecha de check-out
        if (endIso >= today) continue;
        datePart = startIso;
        endDatePart = endIso;
        const parsedNights = nightsRaw ? Number(nightsRaw) : 0;
        if (Number.isFinite(parsedNights) && parsedNights > 0) {
          nightsCount = parsedNights;
        }
      }

      const existing = byDate.get(rawDate) ?? {
        datePart,
        ...(endDatePart ? { endDatePart } : {}),
        ...(nightsCount ? { nightsCount } : {}),
        timePart,
        participantsCount: 0,
        bookingsCount: 0,
        memberNames: [],
      };
      existing.participantsCount += Math.max(1, Number(sub.participants) || 1);
      existing.bookingsCount += 1;
      const memberLabel = (sub.fullName || sub.email || '').trim();
      if (memberLabel && !existing.memberNames.includes(memberLabel)) {
        existing.memberNames.push(memberLabel);
      }
      byDate.set(rawDate, existing);
    }

    return Array.from(byDate.entries())
      .map(([dateKey, info]) => ({ dateKey, ...info }))
      .filter((item) => item.bookingsCount > 0)
      .sort(
        (a, b) =>
          (b.endDatePart ?? b.datePart).localeCompare(a.endDatePart ?? a.datePart) ||
          b.dateKey.localeCompare(a.dateKey),
      );
  });

  readonly detailFeaturedPhotos = computed(() => {
    const e = this.editingExperience();
    if (!e?.albumPhotos) return [];
    return e.albumPhotos.filter((p) => p.isFeatured);
  });

  readonly detailGalleryPhotos = computed(() => {
    const e = this.editingExperience();
    if (!e?.albumPhotos) return [];
    return e.albumPhotos.filter((p) => !p.isFeatured && !p.isCover);
  });

  readonly itinerarySteps = computed<{ time: string; title: string; description: string }[]>(() => {
    const e = this.editingExperience();
    if (!e) return [];

    // 1. Respetar siempre el itinerario real configurado y guardado en la experiencia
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

    return [];
  });

  readonly registeredProviders = computed<ProviderUser[]>(() => {
    return this.adminStore.allRegisteredProviders
      ? this.adminStore.allRegisteredProviders()
      : this.adminStore.providerStore.providers();
  });

  async ngOnInit(): Promise<void> {
    void this.experienceService.reloadFromSupabase();
    void this.adminStore.providerStore.loadProposalsFromSupabase();
    void this.adminStore.loadAllApplications();

    this.route.fragment
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.checkAndScrollToFavorites();
      });

    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        if (params.get('section') === 'favoritos') {
          this.checkAndScrollToFavorites();
        }
        const tab = params.get('tab');
        if (tab === 'postulaciones' || tab === 'experiencias' || tab === 'pendientes') {
          this.activeTab.set('postulaciones');
        } else if (tab === 'publicadas') {
          this.activeTab.set('publicadas');
        } else if (tab === 'ocultas' || tab === 'pausadas') {
          this.activeTab.set('ocultas');
        } else if (tab === 'borradores') {
          this.activeTab.set('borradores');
        } else if (tab === 'todas' || tab === 'all') {
          this.activeTab.set('all');
        }
      });

    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((event) => {
        const url = event.urlAfterRedirects || event.url;
        this.currentUrl.set(url);
        void this.syncRouteState(url);
      });

    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(async (params) => {
        await this.syncRouteState(this.router.url, params.get('slug'));
      });
  }

  private resolveLocalExperienceBySlug(slug: string): {
    exp: Experience | undefined;
    matchingReq: ExperienceProposalRequest | undefined;
  } {
    let exp =
      this.experienceService.getExperienceBySlug(slug) ||
      this.experienceService.getExperienceById(slug);
    let matchingReq: ExperienceProposalRequest | undefined;

    if (!exp) {
      matchingReq = this.findMatchingProposal({ id: slug, slug, title: slug });
      if (!matchingReq && this.adminStore.providerStore.experiences) {
        const cleanSlug = slug.replace(/^(?:exp|req)-/, '').toLowerCase();
        const provExp = this.adminStore.providerStore.experiences().find(
          (p) =>
            p.id === slug ||
            p.slug === slug ||
            p.id.replace(/^(?:exp|req)-/, '').toLowerCase() === cleanSlug ||
            (p.title && slugify(p.title) === cleanSlug),
        );
        if (provExp) {
          matchingReq = this.findMatchingProposal({
            id: provExp.id,
            slug: provExp.slug,
            title: provExp.title,
          });
          if (!matchingReq) {
            exp = this.mapProviderExpToExperience(provExp);
          }
        }
      }
      if (matchingReq && !exp) {
        exp = this.mapProposalToExperience(matchingReq);
      }
    }

    return { exp, matchingReq };
  }

  private async syncRouteState(url: string, slugParam?: string | null): Promise<void> {
    const rawPath = url.split('?')[0].split('#')[0];
    const isNew = rawPath.endsWith('/nueva');
    const isEdit = rawPath.endsWith('/editar');
    const slug = slugParam !== undefined ? slugParam : this.route.snapshot.paramMap.get('slug');

    if (isNew || slug === 'nueva') {
      this.isResolvingRoute.set(false);
      this.isResolvingEdit.set(false);
      this.notFound.set(false);
      this.isRouteDetailMode.set(false);
      this.isRouteEditMode.set(false);
      this.isRouteCreateMode.set(true);
      this.openCreateModal();
      return;
    }

    this.isRouteCreateMode.set(false);
    if (slug) {
      this.notFound.set(false);
      let { exp, matchingReq } = this.resolveLocalExperienceBySlug(slug);

      const needsRemoteSync = !exp || !this.experienceService.hasRemoteExperiences();
      if (needsRemoteSync) {
        this.isResolvingRoute.set(true);
        this.isResolvingEdit.set(isEdit);
        try {
          try {
            await this.experienceService.remoteLoadPromise;
          } catch {
            // fallback a datos locales cacheados si falla la carga remota
          }
          if (this.route.snapshot.paramMap.get('slug') !== slug) {
            return;
          }
          ({ exp, matchingReq } = this.resolveLocalExperienceBySlug(slug));

          if (!exp) {
            try {
              await this.adminStore.providerStore.loadProposalsFromSupabase();
            } catch {
              // fallback si supabase no está disponible
            }
            if (this.route.snapshot.paramMap.get('slug') !== slug) {
              return;
            }
            ({ exp, matchingReq } = this.resolveLocalExperienceBySlug(slug));
          }
        } finally {
          if (this.route.snapshot.paramMap.get('slug') === slug) {
            this.isResolvingRoute.set(false);
          }
        }
      } else {
        this.isResolvingRoute.set(false);
      }

      if (this.route.snapshot.paramMap.get('slug') !== slug) {
        return;
      }

      if (exp) {
        this.editingExperience.set(exp);
        this.openEditModal(exp);
        const targetReq = matchingReq || (exp.id.startsWith('req-') ? this.findMatchingProposal(exp) : undefined);
        let canRedirect = Boolean(exp.slug && exp.slug !== slug);
        if (canRedirect) {
          if (targetReq) {
            const conflictingExp = this.experienceService.getExperienceBySlug(exp.slug!);
            const requests = this.adminStore.providerStore.experienceRequests();
            const cleanCanonical = exp.slug!.toLowerCase().trim();
            const matchingProposals = requests.filter(
              (r) =>
                (r.slug && r.slug.toLowerCase().trim() === cleanCanonical) ||
                (r.title && slugify(r.title) === cleanCanonical),
            );
            canRedirect =
              !conflictingExp &&
              matchingProposals.length === 1 &&
              matchingProposals[0].id === targetReq.id;
          } else {
            const resolvedExp = this.experienceService.getExperienceBySlug(exp.slug!);
            if (resolvedExp && resolvedExp.id !== exp.id) {
              canRedirect = false;
            }
          }
        }
        if (canRedirect) {
          void this.router.navigateByUrl(isEdit ? this.getEditRoute(exp) : this.getDetailRoute(exp), { replaceUrl: true });
        }
        if (isEdit) {
          this.isRouteEditMode.set(true);
          this.isRouteDetailMode.set(false);
        } else {
          this.isRouteEditMode.set(false);
          this.isRouteDetailMode.set(true);
          this.checkAndScrollToFavorites();
        }
      } else {
        this.notFound.set(true);
        this.isRouteEditMode.set(false);
        this.isRouteDetailMode.set(false);
      }
    } else {
      this.isResolvingRoute.set(false);
      this.isResolvingEdit.set(false);
      this.isRouteEditMode.set(false);
      this.isRouteDetailMode.set(false);
      this.notFound.set(false);
      if (!this.isCreating()) {
        this.editingExperience.set(null);
      }
    }
  }

  private checkAndScrollToFavorites(): void {
    if (typeof window === 'undefined') return;
    const hasFavSection =
      this.route.snapshot.queryParamMap.get('section') === 'favoritos' ||
      this.route.snapshot.fragment === 'favoritos' ||
      this.route.snapshot.fragment === 'seccion-favoritos' ||
      window.location.hash === '#favoritos' ||
      window.location.hash === '#seccion-favoritos' ||
      window.location.search.includes('section=favoritos');

    if (hasFavSection) {
      setTimeout(() => {
        const el = document.getElementById('seccion-favoritos');
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 350);
    }
  }

  readonly activeCount = computed(
    () => this.experiences().filter((e) => e.status === 'publicada').length,
  );

  readonly publicSlugs = computed(() => this.experiences().map((e) => `/${e.slug}`));

  readonly primaryArsPrice = computed(() => {
    const firstWithPrice = this.experiences().find((e) => e.priceArs && e.priceArs > 0);
    return firstWithPrice?.priceArs || 65000;
  });

  readonly avgCapacity = computed(() => {
    const list = this.experiences();
    if (!list.length) return 12;
    const total = list.reduce((sum, e) => sum + (e.maxSpotsPerGroup || 12), 0);
    return Math.round(total / list.length);
  });

  // Modal State
  readonly editingExperience = signal<Experience | null>(null);
  readonly initialExperience = computed<Experience | null>(() => {
    const exp = this.editingExperience();
    if (!exp) return null;
    const matching = this.findMatchingProposal(exp);
    const resolvedPhone = (
      this.editProviderPhone() ||
      exp.providerPhone ||
      matching?.providerPhone ||
      this.getExpProviderPhone(exp) ||
      ''
    ).trim();
    const resolvedName = (
      this.editProviderName() ||
      exp.providerName ||
      matching?.providerAgency ||
      matching?.providerName ||
      this.getExpProviderName(exp) ||
      ''
    ).trim();
    const resolvedCbu = (this.editProviderCbuAlias() || exp.providerCbuAlias || matching?.providerCbuAlias || '').trim();
    const resolvedCuit = (this.editProviderCuitDni() || exp.providerCuitDni || matching?.providerCuitDni || '').trim();
    const resolvedBank = (this.editProviderBankName() || exp.providerBankName || matching?.providerBankName || '').trim();

    return {
      ...exp,
      providerName: resolvedName || exp.providerName,
      providerPhone: resolvedPhone || exp.providerPhone,
      providerCbuAlias: resolvedCbu || exp.providerCbuAlias,
      providerCuitDni: resolvedCuit || exp.providerCuitDni,
      providerBankName: resolvedBank || exp.providerBankName,
    };
  });
  readonly isCreating = signal(false);

  // Uploading state
  readonly uploadingCover = signal(false);
  readonly uploadingVideo = signal(false);
  readonly uploadingAlbum = signal(false);
  readonly editAlbumPhotos = signal<ExperienceAlbumPhoto[]>([]);

  readonly featuredPhotos = computed(() => this.editAlbumPhotos().filter((p) => p.isFeatured));
  readonly galleryPhotos = computed(() =>
    this.editAlbumPhotos().filter((p) => !p.isFeatured),
  );

  isValidGoogleMapsUrl(url?: string): boolean {
    if (!url) return false;
    const trimmed = url.trim().toLowerCase();
    return (
      trimmed.startsWith('https://maps.app.goo.gl/') ||
      trimmed.startsWith('http://maps.app.goo.gl/') ||
      trimmed.startsWith('https://goo.gl/maps/') ||
      trimmed.startsWith('http://goo.gl/maps/') ||
      trimmed.startsWith('https://www.google.com/maps') ||
      trimmed.startsWith('https://google.com/maps') ||
      trimmed.startsWith('http://www.google.com/maps') ||
      trimmed.startsWith('http://google.com/maps') ||
      trimmed.includes('maps.google.')
    );
  }

  // Form Fields
  readonly editId = signal('');
  readonly editSlug = signal('');
  readonly editTitle = signal('');
  readonly editDescription = signal('');
  readonly editRegion = signal('');
  readonly editMeetingPoint = signal('');
  readonly editMeetingPointUrl = signal('');
  readonly editItinerary = signal('');
  readonly editDifficulty = signal<'Baja' | 'Moderada' | 'Alta Montaña' | 'Ninguna'>('Ninguna');
  readonly durationOptions: readonly string[] = EXPERIENCE_DURATION_OPTIONS;
  readonly editDurationLabel = signal('4 horas (Media jornada)');
  readonly categoryOptions = EXPERIENCE_CATEGORY_OPTIONS;
  readonly editCategory = signal<string>('expediciones');
  isCustomCategory(val: string | null | undefined): boolean {
    if (!val) return false;
    return !this.categoryOptions.some((opt) => opt.value === val);
  }
  readonly altitudeOptions = ALTITUDE_OPTIONS;
  readonly editAltitude = signal(850);
  isCustomAltitude(val: number | null | undefined): boolean {
    if (val === null || val === undefined) return false;
    return !this.altitudeOptions.some((opt) => opt.value === Number(val));
  }
  readonly editCapacity = signal(12);
  readonly editPriceArs = signal(65000);
  readonly editPricingPacks = signal<ExperiencePricingPack[]>([]);
  readonly usdExchangeRate = computed(() => this.adminStore.usdExchangeRate() || 1000);
  readonly calculatedUsd = computed(() => {
    const rate = this.usdExchangeRate();
    return Math.round((Number(this.editPriceArs()) || 0) / rate);
  });
  readonly editCoverImage = signal('');
  readonly editVideoUrl = signal('');
  readonly editVideoPoster = signal('');
  readonly todayIso = getLocalTodayIso();
  readonly editScheduledDates = signal<string[]>([]);
  readonly newAdminScheduledDate = signal<string>('');
  readonly adminScheduledDateError = signal<string | null>(null);
  readonly editDatesRaw = signal('');

  onAdminDatePicked(val: string): void {
    this.newAdminScheduledDate.set(val);
    if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
      this.addAdminScheduledDate();
    }
  }

  addAdminScheduledDate(): void {
    const val = this.newAdminScheduledDate();
    if (!val) return;
    if (this.editScheduledDates().includes(val)) {
      this.adminScheduledDateError.set('Esta fecha ya está cargada.');
      return;
    }
    const updated = [...this.editScheduledDates(), val].sort();
    this.editScheduledDates.set(updated);
    this.editDatesRaw.set(updated.join(', '));
    this.newAdminScheduledDate.set('');
    this.adminScheduledDateError.set(null);
  }

  removeAdminScheduledDate(dateToRemove: string): void {
    const updated = this.editScheduledDates().filter((d) => d !== dateToRemove);
    this.editScheduledDates.set(updated);
    this.editDatesRaw.set(updated.length > 0 ? updated.join(', ') : 'A coordinar');
  }
  readonly editHighlightsRaw = signal('');
  readonly editRequirementsRaw = signal('');
  readonly editIncludedRaw = signal('');
  readonly editStatus = signal<'publicada' | 'oculta' | 'borrador' | 'pendiente' | 'rechazada'>('publicada');
  readonly editDisplayLocation = signal<'destacada' | 'catalogo' | 'pasadas' | 'no_listada'>('destacada');
  readonly editProviderName = signal('');
  readonly editProviderId = signal('');
  readonly editProviderPhone = signal('');
  readonly editProviderCbuAlias = signal('');
  readonly editProviderCuitDni = signal('');
  readonly editProviderBankName = signal('');
  readonly editMpConnected = signal<boolean>(false);
  readonly editMpCollectorId = signal<string>('');
  readonly editMpNickname = signal<string>('');

  readonly currentEditingProvider = computed<ProviderUser | undefined>(() => {
    const exp = this.editingExperience();
    const name = this.editProviderName().trim().toLowerCase();
    const providers = this.registeredProviders();
    const explicitId = (this.editProviderId() || '').trim();
    if (explicitId) {
      const byExplicitId = providers.find((p) => p.id === explicitId);
      if (byExplicitId) return byExplicitId;
    }
    if (exp?.providerId) {
      const byId = providers.find((p) => p.id === exp.providerId);
      if (byId) return byId;
    }
    if (name) {
      const byName = providers.find(
        (p) => p.name?.toLowerCase() === name || p.agency?.toLowerCase() === name,
      );
      if (byName) return byName;
    }
    return undefined;
  });

  getProviderForExperience(exp: Experience | null): ProviderUser | undefined {
    if (!exp) return undefined;
    const providers = this.registeredProviders();
    if (exp.providerId) {
      const byId = providers.find((p) => p.id === exp.providerId);
      if (byId) return byId;
    }
    if (exp.providerEmail) {
      const byEmail = providers.find((p) => p.email?.toLowerCase() === exp.providerEmail?.toLowerCase());
      if (byEmail) return byEmail;
    }
    if (exp.providerSlug) {
      const bySlug = providers.find((p) => p.slug === exp.providerSlug);
      if (bySlug) return bySlug;
    }
    if (exp.providerName) {
      const name = exp.providerName.trim().toLowerCase();
      const byName = providers.find((p) => p.name?.toLowerCase() === name || p.agency?.toLowerCase() === name);
      if (byName) return byName;
    }
    if (exp.id) {
      const matching = this.findMatchingProposal({ id: exp.id, slug: exp.slug, title: exp.title });
      if (matching) {
        if (matching.providerId) {
          const byProposalId = providers.find((p) => p.id === matching.providerId);
          if (byProposalId) return byProposalId;
        }
        if (matching.providerEmail) {
          const byProposalEmail = providers.find((p) => p.email?.toLowerCase() === matching.providerEmail?.toLowerCase());
          if (byProposalEmail) return byProposalEmail;
        }
      }
    }
    return undefined;
  }

  getExpMpConnected(exp: Experience | null): boolean {
    if (!exp) return false;
    if (this.isClub(exp)) {
      return exp.mpConnected !== false;
    }
    const prov = this.getProviderForExperience(exp);
    if (prov) {
      return Boolean(prov.mpConnected && exp.mpConnected !== false);
    }
    return Boolean(exp.mpConnected);
  }

  getExpMpCollectorId(exp: Experience | null): string {
    if (!exp) return '';
    if (this.isClub(exp)) {
      return exp.mpCollectorId || 'CLUB-OFICIAL';
    }
    const prov = this.getProviderForExperience(exp);
    if (prov?.mpCollectorId) return prov.mpCollectorId;
    return exp.mpCollectorId || '';
  }

  getExpMpNickname(exp: Experience | null): string {
    if (!exp) return '';
    if (this.isClub(exp)) {
      return 'Club de Experiencias';
    }
    const prov = this.getProviderForExperience(exp);
    return prov?.mpNickname || prov?.agency || prov?.name || '';
  }

  syncMpFromProvider(): void {
    const prov = this.currentEditingProvider();
    if (!prov) return;
    this.editMpConnected.set(Boolean(prov.mpConnected));
    this.editMpCollectorId.set(prov.mpCollectorId || '');
    this.editMpNickname.set(prov.mpNickname || '');
    this.showToast(`Datos de Mercado Pago cargados desde el perfil de ${prov.name}.`);
  }

  readonly activeFormSelectedProviderId = signal<string | null>(null);

  onAdminProviderChange(event: {
    providerId: string;
    isClub: boolean;
    mpInfo?: {
      connected?: boolean;
      collectorId?: string;
      nickname?: string;
    };
  }): void {
    const currentExp = this.editingExperience();
    const isClub = event.isClub || event.providerId === 'club';

    let initialId: string | null = null;
    if (currentExp) {
      if (this.isClub(currentExp)) {
        initialId = 'club';
      } else {
        const prov = this.getProviderForExperience(currentExp);
        initialId = prov?.id || currentExp.providerId || 'custom';
      }
    }

    const previousSelectedId = this.activeFormSelectedProviderId();
    this.activeFormSelectedProviderId.set(event.providerId);

    const isInitialProvider =
      initialId !== null && (isClub ? initialId === 'club' : event.providerId === initialId);
    const hasBeenReassigned = previousSelectedId !== null && previousSelectedId !== initialId;

    if (isInitialProvider && !hasBeenReassigned) {
      return;
    }

    if (isInitialProvider && currentExp) {
      const prov = this.getProviderForExperience(currentExp);
      const hasMp = prov && prov.mpConnected !== undefined ? Boolean(prov.mpConnected) : this.getExpMpConnected(currentExp);
      this.editMpConnected.set(hasMp);
      this.editMpCollectorId.set(prov?.mpCollectorId || this.getExpMpCollectorId(currentExp));
      this.editMpNickname.set(prov?.mpNickname || this.getExpMpNickname(currentExp));
      return;
    }

    if (isClub) {
      this.editMpConnected.set(true);
      this.editMpCollectorId.set('CLUB-OFICIAL');
      this.editMpNickname.set('Club de Experiencias');
    } else if (event.providerId === 'custom') {
      this.editMpConnected.set(false);
      this.editMpCollectorId.set('');
      this.editMpNickname.set('');
    } else {
      const targetProv = this.registeredProviders().find((p) => p.id === event.providerId);
      if (targetProv) {
        this.editMpConnected.set(Boolean(targetProv.mpConnected));
        this.editMpCollectorId.set((targetProv.mpCollectorId || '').trim());
        this.editMpNickname.set((targetProv.mpNickname || targetProv.name || '').trim());
      } else if (event.mpInfo) {
        this.editMpConnected.set(Boolean(event.mpInfo.connected));
        this.editMpCollectorId.set((event.mpInfo.collectorId || '').trim());
        this.editMpNickname.set((event.mpInfo.nickname || '').trim());
      } else {
        this.editMpConnected.set(false);
        this.editMpCollectorId.set('');
        this.editMpNickname.set('');
      }
    }
  }

  readonly currentAdminMpInfo = computed(() => {
    const activeSelectedId = this.activeFormSelectedProviderId();
    if (activeSelectedId) {
      if (activeSelectedId === 'club') {
        return {
          connected: true,
          collectorId: 'CLUB_MP_OFICIAL',
          nickname: 'Club de Experiencias',
        };
      }
      if (activeSelectedId === 'custom') {
        return {
          connected: false,
          collectorId: '',
          nickname: '',
        };
      }
      const prov = this.registeredProviders().find((p) => p.id === activeSelectedId);
      if (prov) {
        return {
          connected: Boolean(prov.mpConnected),
          collectorId: prov.mpCollectorId || '',
          nickname: prov.mpNickname || prov.name || '',
        };
      }
    }

    const exp = this.editingExperience();
    const isClub = exp ? this.isClub(exp) : false;
    const prov = exp ? this.getProviderForExperience(exp) : null;
    return {
      connected: isClub ? true : Boolean(prov?.mpConnected ?? this.editMpConnected()),
      collectorId: isClub ? 'CLUB_MP_OFICIAL' : (prov?.mpCollectorId || this.editMpCollectorId()),
      nickname: isClub ? 'Club de Experiencias' : (prov?.mpNickname || this.editMpNickname()),
    };
  });

  async onSaveAdminExperience(event: { payload: ExperienceFormPayload }): Promise<void> {
    try {
      const p = event.payload;
      this.editTitle.set(p.title);
      if (p.slug) this.editSlug.set(p.slug);
      this.editDescription.set(p.description);
      this.editCategory.set(p.category);
      this.editRegion.set(p.region);
      this.editMeetingPoint.set(p.meetingPoint);
      this.editMeetingPointUrl.set(p.meetingPointUrl);
      this.editItinerary.set(p.itinerary);
      this.editDifficulty.set(p.difficulty as any);
      this.editDurationLabel.set(p.durationLabel);
      this.editAltitude.set(p.altitudeMeters);
      this.editCapacity.set(p.capacityPerDate);
      this.editPriceArs.set(p.priceArs);
      this.editScheduledDates.set(p.dates);
      this.editDatesRaw.set(p.dates.length > 0 ? p.dates.join(', ') : 'A coordinar');
      this.editPricingPacks.set(p.pricingPacks);
      this.editCoverImage.set(p.coverImage);
      this.editVideoUrl.set(p.videoUrl);
      this.editAlbumPhotos.set(p.albumPhotos);
      this.editIncludedRaw.set(p.includedServices);
      this.editRequirementsRaw.set(p.participantRequirements);
      this.editHighlightsRaw.set(p.highlights.join('\n'));
      if (p.providerName !== undefined) this.editProviderName.set(p.providerName);
      if (p.providerId !== undefined) {
        this.editProviderId.set(p.providerId || '');
      } else {
        this.editProviderId.set('');
      }
      if (p.isClubExperience !== undefined) {
        if (p.isClubExperience) {
          this.activeFormSelectedProviderId.set('club');
        } else if (p.providerId) {
          this.activeFormSelectedProviderId.set(p.providerId);
        } else {
          this.activeFormSelectedProviderId.set('custom');
        }
      }
      if (p.providerPhone !== undefined) {
        const submittedPhone = (p.providerPhone || '').trim();
        const currentExp = this.editingExperience();
        const matchingProposal = currentExp ? this.findMatchingProposal(currentExp) : undefined;
        const currentResolvedPhone = (
          this.editProviderPhone() ||
          currentExp?.providerPhone ||
          matchingProposal?.providerPhone ||
          this.getExpProviderPhone(currentExp) ||
          ''
        ).trim();
        const finalPhone = submittedPhone || currentResolvedPhone;
        this.editProviderPhone.set(finalPhone);
      }
      if (p.providerCbuAlias !== undefined) this.editProviderCbuAlias.set(p.providerCbuAlias);
      if (p.providerCuitDni !== undefined) this.editProviderCuitDni.set(p.providerCuitDni);
      if (p.providerBankName !== undefined) this.editProviderBankName.set(p.providerBankName);
      if (p.status !== undefined) this.editStatus.set(p.status as any);
      if (p.displayLocation !== undefined) this.editDisplayLocation.set(p.displayLocation as any);

      await this.saveExperience();
    } finally {
      this.saving.set(false);
    }
  }

  onCancelAdminEdit(): void {
    this.closeEditModal();
  }

  openEditModal(exp: Experience): void {
    this.activeFormSelectedProviderId.set(null);
    this.isCreating.set(false);
    this.editingExperience.set(exp);

    this.editId.set(exp.id);
    this.editSlug.set(exp.slug);
    this.editCategory.set(exp.category || 'expediciones');
    this.editTitle.set(exp.title);
    this.editDescription.set(exp.description || '');
    this.editRegion.set(exp.region || 'Valle Central y Ambato');
    this.editMeetingPoint.set(exp.meetingPoint || '');
    this.editMeetingPointUrl.set(exp.meetingPointUrl || '');
    this.editItinerary.set(exp.itinerary || '');
    this.editDifficulty.set(exp.difficulty || 'Ninguna');
    this.editDurationLabel.set(exp.durationLabel || '4 horas (Media jornada)');
    const rawAlt = exp.altitudeMeters;
    const resolvedAltitude =
      typeof rawAlt === 'number' && Number.isFinite(rawAlt)
        ? rawAlt
        : rawAlt !== undefined &&
            rawAlt !== null &&
            String(rawAlt).replace(/\D/g, '') !== '' &&
            Number.isFinite(Number(String(rawAlt).replace(/\D/g, '')))
          ? Number(String(rawAlt).replace(/\D/g, ''))
          : 850;
    this.editAltitude.set(resolvedAltitude);
    this.editCapacity.set(exp.maxSpotsPerGroup || 12);
    this.editPriceArs.set(exp.priceArs || 65000);
    this.editPricingPacks.set(exp.pricingPacks ? exp.pricingPacks.map((p) => ({ ...p })) : []);
    const rawCover = exp.coverImage || '';
    const safeCover = rawCover.startsWith('blob:') ? '/assets/images/kayak-club-de-experiencias.jpg' : rawCover;
    this.editCoverImage.set(safeCover);

    const rawVideo = exp.videoUrl || '';
    const safeVideo = rawVideo.startsWith('blob:') ? '' : rawVideo;
    this.editVideoUrl.set(safeVideo);

    this.editVideoPoster.set(exp.videoPoster || '');
    const rawDates = Array.isArray(exp.dates)
      ? exp.dates
      : typeof exp.dates === 'string'
        ? [exp.dates]
        : [];
    const isoDates = Array.from(
      new Set(rawDates.flatMap((d) => parseConfirmedProposalDates(d))),
    ).sort();
    this.editScheduledDates.set(isoDates);
    const displayDates = isoDates.length > 0 ? isoDates.join(', ') : 'A coordinar';
    this.editDatesRaw.set(displayDates);
    this.newAdminScheduledDate.set('');
    this.adminScheduledDateError.set(null);

    const matchingProposal = this.findMatchingProposal(exp);
    const resolvedHighlights =
      exp.highlights && exp.highlights.length > 0
        ? exp.highlights.join('\n')
        : ((matchingProposal as any)?.highlights && (matchingProposal as any).highlights.length > 0
            ? (matchingProposal as any).highlights.join('\n')
            : '');
    const resolvedRequirements =
      matchingProposal?.participantRequirements ||
      (exp.notIncluded && exp.notIncluded.length > 0 ? exp.notIncluded.join('\n') : '');
    const resolvedIncluded =
      exp.included && exp.included.length > 0
        ? exp.included.join('\n')
        : (matchingProposal?.includedServices || '');

    this.editHighlightsRaw.set(resolvedHighlights);
    this.editRequirementsRaw.set(resolvedRequirements);
    this.editIncludedRaw.set(resolvedIncluded);

    const rawAlbum = exp.albumPhotos || [];
    const safeAlbum = rawAlbum
      .filter((p) => !p.isCover && p.url !== safeCover)
      .map((p) => ({
        ...p,
        isCover: false,
        url: p.url?.startsWith('blob:') ? '/assets/images/kayak-club-de-experiencias.jpg' : p.url,
      }));
    this.editAlbumPhotos.set(safeAlbum);
    this.editStatus.set(exp.status || 'publicada');
    this.editDisplayLocation.set(exp.displayLocation || 'destacada');

    const proposalCreatorName = (matchingProposal?.providerAgency || matchingProposal?.providerName || '').trim();
    const hasExternalProposalCreator =
      proposalCreatorName !== '' &&
      proposalCreatorName.toLowerCase() !== 'club de experiencias' &&
      proposalCreatorName.toLowerCase() !== 'club';

    const rawExpProviderName = (exp.providerName || exp.providerAgency || '').trim();
    const isExpProviderClub =
      !rawExpProviderName ||
      rawExpProviderName.toLowerCase() === 'club de experiencias' ||
      rawExpProviderName.toLowerCase() === 'club';

    // Priorizar al creador original (de la propuesta o de la experiencia) si no es el Club
    const resolvedProviderName =
      (hasExternalProposalCreator && isExpProviderClub)
        ? proposalCreatorName
        : (rawExpProviderName || proposalCreatorName);

    const expCreatorPhone = !isExpProviderClub ? (exp.providerPhone || '') : '';
    const expCreatorCbu = !isExpProviderClub ? (exp.providerCbuAlias || '') : '';
    const expCreatorCuit = !isExpProviderClub ? (exp.providerCuitDni || '') : '';
    const expCreatorBank = !isExpProviderClub ? (exp.providerBankName || '') : '';

    const resolvedProviderPhone =
      (hasExternalProposalCreator && isExpProviderClub)
        ? (matchingProposal?.providerPhone || '')
        : (expCreatorPhone || matchingProposal?.providerPhone || this.getExpProviderPhone(exp) || '');

    const resolvedProviderCbu =
      (hasExternalProposalCreator && isExpProviderClub)
        ? (matchingProposal?.providerCbuAlias || '')
        : (expCreatorCbu || matchingProposal?.providerCbuAlias || '');

    const resolvedProviderCuit =
      (hasExternalProposalCreator && isExpProviderClub)
        ? (matchingProposal?.providerCuitDni || '')
        : (expCreatorCuit || matchingProposal?.providerCuitDni || '');

    const resolvedProviderBank =
      (hasExternalProposalCreator && isExpProviderClub)
        ? (matchingProposal?.providerBankName || '')
        : (expCreatorBank || matchingProposal?.providerBankName || '');

    const isExplicitClub =
      !resolvedProviderName ||
      resolvedProviderName.toLowerCase() === 'club de experiencias' ||
      resolvedProviderName.toLowerCase() === 'club';

    let finalProviderName = resolvedProviderName;
    let finalProviderPhone = resolvedProviderPhone;
    let finalProviderCbu = resolvedProviderCbu;
    let finalProviderCuit = resolvedProviderCuit;
    let finalProviderBank = resolvedProviderBank;

    if (this.isClub(exp) && isExplicitClub) {
      const club = this.adminStore.clubProfile();
      finalProviderName = club.name || 'Club de Experiencias';
      finalProviderPhone = club.phone || '';
      finalProviderCbu = club.cbuAlias || '';
      finalProviderCuit = club.cuitDni || '';
      finalProviderBank = club.bankName || '';
    }

    this.editProviderName.set(finalProviderName);
    this.editProviderId.set(exp.providerId || '');
    this.editProviderPhone.set(finalProviderPhone);
    this.editProviderCbuAlias.set(finalProviderCbu);
    this.editProviderCuitDni.set(finalProviderCuit);
    this.editProviderBankName.set(finalProviderBank);

    this.editingExperience.set({
      ...exp,
      providerName: finalProviderName,
      providerPhone: finalProviderPhone,
      providerCbuAlias: finalProviderCbu,
      providerCuitDni: finalProviderCuit,
      providerBankName: finalProviderBank,
    });

    const prov = this.getProviderForExperience(exp);
    const hasMp = prov && prov.mpConnected !== undefined ? Boolean(prov.mpConnected) : this.getExpMpConnected(exp);
    const colId = prov?.mpCollectorId || this.getExpMpCollectorId(exp);
    const nickname = prov?.mpNickname || this.getExpMpNickname(exp);
    this.editMpConnected.set(hasMp);
    this.editMpCollectorId.set(colId);
    this.editMpNickname.set(nickname);

    void this.loadExperienceFavorites(exp);
  }

  async loadExperienceFavorites(exp?: Partial<Experience> | null): Promise<void> {
    const token = ++this.experienceFavoritesRequestToken;

    if (!exp) {
      this.detailFavoritedMembers.set([]);
      this.detailFavoritesError.set(null);
      this.isLoadingDetailFavorites.set(false);
      return;
    }

    this.isLoadingDetailFavorites.set(true);
    this.detailFavoritesError.set(null);

    try {
      if (!this.supabase || !isSupabaseConfigured()) {
        if (token !== this.experienceFavoritesRequestToken) return;
        this.detailFavoritedMembers.set([]);
        this.detailFavoritesError.set(null);
        return;
      }

      const expSlug = (exp.slug || '').trim();
      const expId = (exp.id || '').trim();
      const initialSlug = ((exp as any).initialSlug || '').trim();
      const aliases = (exp.slugAliases || []).map((a: string) => (a || '').trim()).filter(Boolean);

      const keys = new Set<string>();
      if (expId) keys.add(expId);
      if (expSlug) keys.add(expSlug);
      if (initialSlug) keys.add(initialSlug);
      for (const a of aliases) {
        if (a) keys.add(a);
      }

      // Aplicar conversión de prefijo heredado solo si el ID y el slug confirman la misma experiencia
      if (expId && expSlug) {
        if (expId === `exp-${expSlug}` || `exp-${expId}` === expSlug) {
          keys.add(expId);
          keys.add(expSlug);
        }
      }

      const candidateKeys = Array.from(keys);

      if (candidateKeys.length === 0) {
        if (token !== this.experienceFavoritesRequestToken) return;
        this.detailFavoritedMembers.set([]);
        this.detailFavoritesError.set(null);
        return;
      }

      // Consultar en paralelo tanto los registros de la tabla experiencias_favoritas
      // como la nómina actualizada de socios del servidor para evitar snapshots en memoria desactualizados
      const [favResult] = await Promise.all([
        this.supabase
          .from('experiencias_favoritas' as any)
          .select('id, socio_id, socio_email, experience_id, created_at')
          .in('experience_id', candidateKeys)
          .order('created_at', { ascending: false }),
        this.adminStore.loadAllMembers(),
      ]);

      if (token !== this.experienceFavoritesRequestToken) return;

      const { data, error } = favResult;
      const members = this.adminStore.members();

      if (error) {
        this.detailFavoritedMembers.set([]);
        this.detailFavoritesError.set(
          typeof error === 'object' && (error as any)?.message
            ? String((error as any).message)
            : 'Error al consultar favoritos en la base de datos.'
        );
        return;
      }

      if (!data) {
        this.detailFavoritedMembers.set([]);
        this.detailFavoritesError.set('No se recibieron datos de favoritos desde la base de datos.');
        return;
      }

      const favoritedMembers: ExperienceFavoritedMember[] = [];
      const seen = new Set<string>();

      for (const row of (data as any[])) {
        const socioId = row.socio_id;
        const socioEmail = (row.socio_email || '').toLowerCase().trim();
        const uniqueKey = socioEmail || socioId || row.id;
        if (seen.has(uniqueKey)) continue;
        seen.add(uniqueKey);
        if (socioEmail) seen.add(socioEmail);
        if (socioId) seen.add(socioId);

        const matched = members.find((m) => {
          if (socioId && m.id === socioId) return true;
          if (socioEmail && m.email && m.email.toLowerCase().trim() === socioEmail) return true;
          return false;
        });

        favoritedMembers.push({
          id: socioId || matched?.id,
          name: matched?.fullName || matched?.email?.split('@')[0] || row.socio_email?.split('@')[0] || 'Socio',
          email: matched?.email || row.socio_email || '—',
          phone: matched?.phone && matched.phone !== '—' ? matched.phone : undefined,
          avatar: matched?.avatarUrl,
          tier: matched?.membershipTier || 'socio',
          memberNumber: matched?.position ?? null,
          favoritedAt: row.created_at,
        });
      }

      // Complementar con socios y postulantes registrados que guardaron la experiencia en su lista de deseos (wishlist)
      const candidateKeysLower = candidateKeys.map((k) => k.toLowerCase().trim());
      for (const m of members) {
        if (
          m.membershipTier === 'dado_de_baja' ||
          (m as any).status === 'dado_de_baja'
        ) {
          continue;
        }

        const mEmail = (m.email || '').toLowerCase().trim();
        const mId = m.id;
        if ((mEmail && seen.has(mEmail)) || (mId && seen.has(mId))) {
          continue;
        }

        const wishlist = Array.isArray(m.experiencesWishlist)
          ? m.experiencesWishlist.map((w) => String(w).toLowerCase().trim())
          : [];

        const hasMatch = candidateKeysLower.some((ck) => wishlist.includes(ck));
        if (hasMatch) {
          if (mEmail) seen.add(mEmail);
          if (mId) seen.add(mId);

          favoritedMembers.push({
            id: m.id,
            name: m.fullName || m.email?.split('@')[0] || 'Socio',
            email: m.email || '—',
            phone: m.phone && m.phone !== '—' ? m.phone : undefined,
            avatar: m.avatarUrl,
            tier: m.membershipTier || 'socio',
            memberNumber: m.position ?? null,
            favoritedAt: (m as any).updatedAt || (m as any).createdAt || undefined,
          });
        }
      }

      if (token !== this.experienceFavoritesRequestToken) return;
      this.detailFavoritedMembers.set(favoritedMembers);
      this.detailFavoritesError.set(null);
    } catch (err: any) {
      if (token !== this.experienceFavoritesRequestToken) return;
      this.detailFavoritedMembers.set([]);
      this.detailFavoritesError.set(
        err?.message ? String(err.message) : 'Error inesperado al cargar los favoritos de la experiencia.'
      );
    } finally {
      if (token === this.experienceFavoritesRequestToken) {
        this.isLoadingDetailFavorites.set(false);
      }
    }
  }

  openCreateModal(): void {
    this.experienceFavoritesRequestToken++;
    this.detailFavoritedMembers.set([]);
    this.detailFavoritesError.set(null);
    this.isLoadingDetailFavorites.set(false);
    this.activeFormSelectedProviderId.set(null);
    const newId = `exp-${Date.now().toString(36)}`;
    const blankExp: Experience = {
      id: newId,
      slug: '',
      title: '',
      shortTitle: '',
      kicker: '',
      description: '',
      region: 'Catamarca',
      meetingPoint: '',
      difficulty: 'Ninguna',
      durationDays: 1,
      durationLabel: '4 horas (Media jornada)',
      altitudeMeters: 1000,
      bestSeason: '',
      priceArs: 75000,
      priceUsd: 47,
      maxSpotsPerGroup: 10,
      coverImage: '/assets/images/kayak-club-de-experiencias.jpg',
      galleryImages: ['/assets/images/kayak-club-de-experiencias.jpg'],
      albumPhotos: [],
      highlights: [],
      included: [],
      dates: [],
      status: 'publicada',
      isExclusiveClub: true,
      isLocked: false,
    };

    this.isCreating.set(true);
    this.editingExperience.set(blankExp);

    this.editId.set(newId);
    this.editSlug.set('');
    this.editCategory.set('expediciones');
    this.editTitle.set('');
    this.editDescription.set('');
    this.editRegion.set('Catamarca');
    this.editMeetingPoint.set('');
    this.editMeetingPointUrl.set('');
    this.editItinerary.set('');
    this.editDifficulty.set('Ninguna');
    this.editDurationLabel.set('4 horas (Media jornada)');
    this.editAltitude.set(1000);
    this.editCapacity.set(10);
    this.editPriceArs.set(75000);
    this.editPricingPacks.set([]);
    this.editCoverImage.set('/assets/images/kayak-club-de-experiencias.jpg');
    this.editVideoUrl.set('');
    this.editVideoPoster.set('');
    this.editScheduledDates.set([]);
    this.newAdminScheduledDate.set('');
    this.adminScheduledDateError.set(null);
    this.editDatesRaw.set('A coordinar');
    this.editHighlightsRaw.set('');
    this.editRequirementsRaw.set('');
    this.editIncludedRaw.set('');
    this.editAlbumPhotos.set([]);
    this.editStatus.set('publicada');
    this.editDisplayLocation.set('destacada');
    this.editProviderName.set('');
    this.editProviderId.set('');
    this.editProviderPhone.set('');
    this.editProviderCbuAlias.set('');
    this.editProviderCuitDni.set('');
    this.editProviderBankName.set('');
    this.editMpConnected.set(false);
    this.editMpCollectorId.set('');
    this.editMpNickname.set('');
  }

  closeEditModal(): void {
    this.experienceFavoritesRequestToken++;
    this.detailFavoritedMembers.set([]);
    this.detailFavoritesError.set(null);
    this.isLoadingDetailFavorites.set(false);
    const currentExp = this.editingExperience();
    this.editingExperience.set(null);
    this.isCreating.set(false);
    if (this.isRouteEditMode() || this.isRouteCreateMode()) {
      if (this.isRouteEditMode() && currentExp?.slug) {
        this.router.navigateByUrl(this.getDetailRoute(currentExp));
      } else {
        this.router.navigateByUrl(this.backToListLink());
      }
    }
  }

  async onUploadCoverImage(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    this.uploadingCover.set(true);
    try {
      const slug = this.editSlug() || 'exp';
      const res = await this.storageService.uploadFile(file, `COVER-${slug}`);
      this.editCoverImage.set(res.url);
      this.showToast('Imagen de portada subida con éxito');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al subir portada';
      this.showToast(msg);
    } finally {
      this.uploadingCover.set(false);
      input.value = '';
    }
  }

  async onUploadVideo(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    this.uploadingVideo.set(true);
    try {
      const slug = this.editSlug() || 'exp';
      const res = await this.storageService.uploadFile(file, `VID-${slug}`);
      this.editVideoUrl.set(res.url);
      this.showToast('Video subido con éxito');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al subir video';
      this.showToast(msg);
    } finally {
      this.uploadingVideo.set(false);
      input.value = '';
    }
  }

  async onUploadAlbumPhotos(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files || []);
    if (!files.length) return;

    const currentGalleryCount = this.galleryPhotos().length;
    const remainingGallerySlots = 9 - currentGalleryCount;

    if (remainingGallerySlots <= 0) {
      this.showToast('La galería común ya alcanzó el límite máximo de 9 fotos.');
      input.value = '';
      return;
    }

    let filesToUpload = files;
    if (files.length > remainingGallerySlots) {
      filesToUpload = files.slice(0, remainingGallerySlots);
      this.showToast(
        `Se seleccionaron ${files.length} fotos. Solo se subirán las primeras ${remainingGallerySlots} para respetar el límite de 9 de galería.`,
      );
    }

    this.uploadingAlbum.set(true);
    try {
      const slug = this.editSlug() || 'exp';
      const newPhotos: ExperienceAlbumPhoto[] = [];
      for (const file of filesToUpload) {
        const res = await this.storageService.uploadFile(file, `ALBUM-${slug}`);
        newPhotos.push({
          id: `photo-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          url: res.url,
          caption: '',
          isCover: false,
          isFeatured: false,
          order: this.editAlbumPhotos().length + newPhotos.length + 1,
        });
      }
      this.editAlbumPhotos.update((current) => [...current, ...newPhotos]);
      this.showToast(`${newPhotos.length} foto(s) agregada(s) a la galería`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al subir fotos';
      this.showToast(msg);
    } finally {
      this.uploadingAlbum.set(false);
      input.value = '';
    }
  }

  toggleFeaturedPhoto(index: number): void {
    const photo = this.editAlbumPhotos()[index];
    if (!photo) return;

    if (photo.isFeatured) {
      if (this.galleryPhotos().length >= 9) {
        this.showToast('No se puede desmarcar: la galería común ya tiene el límite máximo de 9 fotos.');
        return;
      }
      this.editAlbumPhotos.update((photos) =>
        photos.map((p, i) => (i === index ? { ...p, isFeatured: false } : p)),
      );
      this.showToast('Foto desmarcada como destacada.');
      return;
    }

    if (this.featuredPhotos().length >= 2) {
      this.showToast('Ya tenés 2 fotos seleccionadas como destacadas. Desmarcá una primero.');
      return;
    }

    this.editAlbumPhotos.update((photos) =>
      photos.map((p, i) => (i === index ? { ...p, isFeatured: true } : p)),
    );
    this.showToast('Foto marcada como destacada (máx 2).');
  }

  updatePhotoCaption(index: number, caption: string): void {
    this.editAlbumPhotos.update((photos) => {
      const updated = [...photos];
      if (updated[index]) {
        updated[index] = { ...updated[index], caption };
      }
      return updated;
    });
  }

  removeAlbumPhoto(index: number): void {
    this.editAlbumPhotos.update((photos) => photos.filter((_, i) => i !== index));
    this.showToast('Foto eliminada del álbum.');
  }

  /**
   * Guarda o actualiza una experiencia desde el panel de administración.
   * Valida campos obligatorios, fechas de salida e inclusiones, y gestiona
   * la transición de propuestas pendientes a publicadas o rechazadas.
   */
  async saveExperience(): Promise<void> {
    if (this.isResolvingRoute()) {
      return;
    }
    const title = this.editTitle().trim();
    if (!title) {
      this.showToast('Por favor ingresá un título para la experiencia.');
      return;
    }
    if (title.length < 6) {
      this.showToast('El título debe tener al menos 6 caracteres.');
      return;
    }

    const rawSlug = this.editSlug().trim() || title;
    let slug = rawSlug
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');

    if (!slug) {
      this.showToast('La ruta o slug oficial no puede estar vacía.');
      return;
    }

    if (RESERVED_EXPERIENCE_SLUGS.has(slug.toLowerCase())) {
      slug = `${slug}-exp`;
      this.editSlug.set(slug);
    }

    if (slug.length > 40) {
      this.showToast(`La ruta o slug oficial no puede superar los 40 caracteres (longitud actual: ${slug.length}).`);
      return;
    }

    const description = this.editDescription().trim();
    if (!description) {
      this.showToast('Por favor ingresá una descripción atractiva de la experiencia.');
      return;
    }

    const region = this.editRegion().trim();
    if (!region) {
      this.showToast('Por favor indicá la región turística de Catamarca.');
      return;
    }

    const meetingPoint = this.editMeetingPoint().trim();
    if (!meetingPoint) {
      this.showToast('Por favor indicá el punto de encuentro.');
      return;
    }

    let meetingPointUrl = this.editMeetingPointUrl().trim();
    if (!meetingPointUrl) {
      meetingPointUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(meetingPoint + ', Catamarca')}`;
      this.editMeetingPointUrl.set(meetingPointUrl);
    } else if (!this.isValidGoogleMapsUrl(meetingPointUrl)) {
      meetingPointUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(meetingPointUrl + ', Catamarca')}`;
      this.editMeetingPointUrl.set(meetingPointUrl);
    }

    const durationLabel = this.editDurationLabel().trim();
    if (!durationLabel) {
      this.showToast('Por favor indicá la duración estimada de la experiencia.');
      return;
    }

    const capacity = Number(this.editCapacity()) || 0;
    if (capacity < 1 || capacity > 200) {
      this.showToast('El cupo máximo por salida debe ser entre 1 y 200 personas.');
      return;
    }

    let itinerary = this.editItinerary().trim();
    if (!itinerary) {
      itinerary = 'Horario y desarrollo de la actividad a coordinar con el prestador.';
      this.editItinerary.set(itinerary);
    }

    const priceArs = Number(this.editPriceArs()) || 0;
    if (priceArs < 1000) {
      this.showToast('Por favor ingresá un arancel válido en pesos ($ ARS, mínimo $1.000).');
      return;
    }

    let datesRaw = this.editDatesRaw().trim();
    if (!datesRaw) {
      datesRaw = 'A coordinar';
      this.editDatesRaw.set('A coordinar');
    }

    const isUnscheduledProposal = datesRaw.toLowerCase().includes('a coordinar');
    const confirmedDates = isUnscheduledProposal ? [] : parseConfirmedProposalDates(datesRaw);
    const dates: string[] = isUnscheduledProposal ? [] : confirmedDates;

    if (!isUnscheduledProposal && confirmedDates.length === 0) {
      this.showToast('Por favor definí al menos una fecha válida (YYYY-MM-DD) o dejá el campo como "A coordinar".');
      return;
    }

    const included = this.editIncludedRaw()
      .split('\n')
      .map((i) => i.trim())
      .filter((i) => i.length > 0);

    const highlights = this.editHighlightsRaw()
      .split('\n')
      .map((h) => h.trim())
      .filter((h) => h.length > 0);

    const notIncluded = this.editRequirementsRaw()
      .split('\n')
      .map((r) => r.trim())
      .filter((r) => r.length > 0);

    let coverImage = this.editCoverImage().trim();
    if (!coverImage || coverImage.startsWith('blob:')) {
      coverImage = '/assets/images/kayak-club-de-experiencias.jpg';
      this.editCoverImage.set(coverImage);
    }

    const priceUsd = Math.round(priceArs / (this.adminStore.usdExchangeRate() || 1000));

    const currentExp = this.editingExperience();
    const matchingProposal = currentExp ? this.findMatchingProposal(currentExp) : undefined;
    const inputProviderName = this.editProviderName().trim();
    const inputProviderPhone = (
      this.editProviderPhone().trim() ||
      (currentExp ? this.getExpProviderPhone(currentExp) : '') ||
      matchingProposal?.providerPhone ||
      ''
    ).trim();
    const inputProviderCbu = this.editProviderCbuAlias().trim();
    const inputProviderCuit = this.editProviderCuitDni().trim();
    const inputProviderBank = this.editProviderBankName().trim();

    const proposalCreatorName = (matchingProposal?.providerAgency || matchingProposal?.providerName || '').trim();
    const expCreatorName = (currentExp?.providerName || currentExp?.providerAgency || '').trim();
    const isExpCreatorClub =
      !expCreatorName ||
      expCreatorName.toLowerCase() === 'club de experiencias' ||
      expCreatorName.toLowerCase() === 'club';

    const fallbackCreatorName = (proposalCreatorName && isExpCreatorClub)
      ? proposalCreatorName
      : (expCreatorName || proposalCreatorName);

    const finalProviderName = inputProviderName || fallbackCreatorName;
    const explicitProviderId = (this.editProviderId() || '').trim();
    const isExplicitClub =
      this.activeFormSelectedProviderId() === 'club' ||
      inputProviderName.toLowerCase() === 'club de experiencias' ||
      inputProviderName.toLowerCase() === 'club';

    const isExplicitCustomOrExternal =
      this.activeFormSelectedProviderId() === 'custom' ||
      (explicitProviderId !== '' && explicitProviderId !== 'club') ||
      (inputProviderName !== '' && !isExplicitClub);

    const isExternalExperience = Boolean(currentExp && !this.isClub(currentExp) && !this.isCreating());
    const isClub =
      isExplicitClub ||
      (!isExplicitCustomOrExternal &&
        !isExternalExperience &&
        (!finalProviderName ||
          finalProviderName.toLowerCase() === 'club de experiencias' ||
          finalProviderName.toLowerCase() === 'club'));
    const club = this.adminStore.clubProfile();

    const resolvedProviderPhone = isClub
      ? (club.phone || '')
      : (inputProviderPhone || currentExp?.providerPhone || matchingProposal?.providerPhone || '');

    const resolvedProviderCbu = isClub
      ? (club.cbuAlias || '')
      : (inputProviderCbu || currentExp?.providerCbuAlias || matchingProposal?.providerCbuAlias || '');

    const resolvedProviderCuit = isClub
      ? (club.cuitDni || '')
      : (inputProviderCuit || currentExp?.providerCuitDni || matchingProposal?.providerCuitDni || '');

    const resolvedProviderBank = isClub
      ? (club.bankName || '')
      : (inputProviderBank || currentExp?.providerBankName || matchingProposal?.providerBankName || '');

    if (!isClub) {
      if (!resolvedProviderPhone) {
        this.showToast('Por favor ingresá el teléfono o WhatsApp de contacto del prestador.');
        return;
      }
      if (!resolvedProviderCbu) {
        this.showToast('Por favor ingresá el CBU / CVU o Alias de cobro del prestador.');
        return;
      }
      if (!resolvedProviderCuit) {
        this.showToast('Por favor ingresá el CUIT o DNI del prestador.');
        return;
      }
      if (!resolvedProviderBank) {
        this.showToast('Por favor ingresá el banco o entidad financiera del prestador.');
        return;
      }
    }

    const resolvedProviderName = isClub
      ? (club.name || 'Club de Experiencias')
      : finalProviderName;

    const matchedProvider = !isClub
      ? (explicitProviderId
          ? this.registeredProviders().find((p) => p.id === explicitProviderId)
          : undefined) ||
        this.registeredProviders().find((p) => {
          const pName = (p.name || '').trim().toLowerCase();
          const pAgency = (p.agency || '').trim().toLowerCase();
          const targetName = resolvedProviderName.toLowerCase().trim();
          return (pName && pName === targetName) || (pAgency && pAgency === targetName);
        })
      : undefined;

    const proposalAgency = matchingProposal?.providerAgency || matchingProposal?.providerName;
    const fallbackSlug = (proposalAgency && !isClub ? slugify(proposalAgency) : undefined) || (resolvedProviderName && !isClub ? slugify(resolvedProviderName) : undefined);

    const isSameProviderAsCurrent = Boolean(
      currentExp &&
      (matchedProvider
        ? (currentExp.providerId && currentExp.providerId === matchedProvider.id) ||
          (currentExp.providerEmail && matchedProvider.email && currentExp.providerEmail.toLowerCase() === matchedProvider.email.toLowerCase())
        : (currentExp.providerName && resolvedProviderName && currentExp.providerName.toLowerCase().trim() === resolvedProviderName.toLowerCase().trim()))
    );

    const resolvedProviderSlug = isClub
      ? 'club-de-experiencias'
      : (matchedProvider?.slug ||
        (isSameProviderAsCurrent && currentExp?.providerSlug && currentExp.providerSlug !== 'club-de-experiencias' && currentExp.providerSlug !== 'club'
          ? currentExp.providerSlug
          : (fallbackSlug || '')));

    const resolvedProviderEmail = isClub
      ? (club.email || 'admin@experiencias.club')
      : (matchedProvider?.email ||
        (isSameProviderAsCurrent && currentExp?.providerEmail && currentExp.providerEmail !== 'admin@experiencias.club' && currentExp.providerEmail !== 'hola@experiencias.club'
          ? currentExp.providerEmail
          : (matchingProposal?.providerEmail || '')));

    const resolvedProviderId: string | null = isClub
      ? null
      : (matchedProvider?.id || (explicitProviderId ? explicitProviderId : null) || (isSameProviderAsCurrent ? (currentExp?.providerId ?? null) : null));

    const safeAlbumPhotos = this.editAlbumPhotos().map((p) => ({
      ...p,
      url: p.url?.startsWith('blob:') ? '/assets/images/kayak-club-de-experiencias.jpg' : p.url,
    }));
    const rawVideoUrl = this.editVideoUrl().trim();
    const safeVideoUrl = rawVideoUrl.startsWith('blob:') ? '' : rawVideoUrl;

    const authoritativeProviders = this.registeredProviders();
    const authoritativeMatch = matchedProvider
      ? authoritativeProviders.find(
          (p) =>
            (p.id && matchedProvider.id && p.id === matchedProvider.id) ||
            (p.email && matchedProvider.email && p.email.toLowerCase().trim() === matchedProvider.email.toLowerCase().trim()),
        )
      : (resolvedProviderId
          ? authoritativeProviders.find((p) => p.id === resolvedProviderId)
          : undefined);

    const targetProvider =
      matchedProvider ||
      authoritativeMatch ||
      (resolvedProviderId
        ? authoritativeProviders.find((p) => p.id === resolvedProviderId)
        : undefined);

    const payload: Partial<Experience> & { id: string } = {
      id: this.editId(),
      slug,
      title,
      shortTitle: title,
      description: this.editDescription().trim(),
      category: this.editCategory(),
      region: this.editRegion().trim() || 'Catamarca',
      meetingPoint,
      meetingPointUrl,
      itinerary,
      difficulty: this.editDifficulty(),
      durationLabel: this.editDurationLabel().trim() || '4 horas (Media jornada)',
      altitudeMeters: Number(this.editAltitude()) || 0,
      maxSpotsPerGroup: Number(this.editCapacity()) || 12,
      priceArs,
      priceUsd,
      pricingPacks: this.editPricingPacks(),
      coverImage,
      albumPhotos: safeAlbumPhotos,
      galleryImages:
        safeAlbumPhotos.length > 0
          ? safeAlbumPhotos.map((p) => p.url)
          : [coverImage],
      providerName: resolvedProviderName,
      providerPhone: resolvedProviderPhone,
      providerCbuAlias: resolvedProviderCbu,
      providerCuitDni: resolvedProviderCuit,
      providerBankName: resolvedProviderBank,
      providerSlug: resolvedProviderSlug,
      providerEmail: resolvedProviderEmail,
      providerId: resolvedProviderId,
      isClubExperience: isClub,
      mpConnected: isClub
        ? (isExternalExperience ? true : this.editMpConnected())
        : (targetProvider && targetProvider.mpConnected !== undefined
          ? Boolean(targetProvider.mpConnected)
          : this.editMpConnected()),
      mpCollectorId: isClub
        ? (isExternalExperience ? 'CLUB-OFICIAL' : (this.editMpCollectorId().trim() || 'CLUB-OFICIAL'))
        : (targetProvider && targetProvider.mpConnected !== undefined
          ? (targetProvider.mpCollectorId || '').trim()
          : this.editMpCollectorId().trim()),
      videoUrl: safeVideoUrl,
      videoPoster: this.editVideoPoster().trim(),
      dates,
      highlights,
      included,
      notIncluded,
      status: this.editStatus(),
      displayLocation: this.editStatus() === 'publicada' ? this.editDisplayLocation() : (this.editDisplayLocation() || 'destacada'),
      publicUrl: `https://experiencias.club/experiencias/${slug}`,
      detailRoute: this.editCategory() === 'hospedajes' ? `/experiencias/hospedajes/${slug}` : `/experiencias/${slug}`,
    };

    const resolvedInitialSlug =
      currentExp?.initialSlug ||
      currentExp?.slug ||
      slug;

    const aliasSet = new Set<string>();
    if (Array.isArray(currentExp?.slugAliases)) {
      currentExp!.slugAliases.forEach((a) => {
        if (a) aliasSet.add(a.toLowerCase().trim());
      });
    }
    if (currentExp?.slug && currentExp.slug.toLowerCase().trim() !== slug.toLowerCase().trim()) {
      aliasSet.add(currentExp.slug.toLowerCase().trim());
    }
    if (resolvedInitialSlug && resolvedInitialSlug.toLowerCase().trim() !== slug.toLowerCase().trim()) {
      aliasSet.add(resolvedInitialSlug.toLowerCase().trim());
    }
    aliasSet.delete(slug.toLowerCase().trim());
    const resolvedSlugAliases = Array.from(aliasSet).filter(Boolean);

    payload.initialSlug = resolvedInitialSlug;
    payload.slugAliases = resolvedSlugAliases;

    this.saving.set(true);
    try {
      if (this.isCreating()) {
        let serializedNotes: string | undefined = undefined;
        const rawCollectorId = payload.mpCollectorId?.trim();
        const isMpConn = payload.mpConnected;
        const notesObj: Record<string, any> = {};
        if (rawCollectorId) notesObj['mp_collector_id'] = rawCollectorId;
        if (isMpConn !== undefined) notesObj['mp_connected'] = isMpConn;
        notesObj['initial_slug'] = slug;
        serializedNotes = JSON.stringify(notesObj);

        const fullNewExp: Experience = {
          ...payload,
          createdAt: new Date().toISOString(),
          initialSlug: slug,
          slugAliases: [],
          notes: serializedNotes,
          kicker: '',
          bestSeason: '',
          durationDays: 1,
          galleryImages: payload.galleryImages || [payload.coverImage!],
          isExclusiveClub: true,
          isLocked: false,
        } as Experience;
        await this.experienceService.createExperience(fullNewExp);
        this.showToast(
          `Experiencia "${title}" creada exitosamente en la ruta /experiencias/${slug}.`,
        );
      } else {
        const isFromPending = currentExp?.status === 'pendiente';
        const newStatus = payload.status;

        if (isFromPending && (newStatus === 'publicada' || newStatus === 'rechazada')) {
          const reviewedAt = new Date().toISOString();
          payload.reviewedAt = reviewedAt;

          let req = this.findMatchingProposal({ id: payload.id, slug });

          if (!req) {
            await this.adminStore.providerStore.loadProposalsFromSupabase();
            req = this.findMatchingProposal({ id: payload.id, slug });
          }

          if (newStatus === 'publicada') {
            const confirmedDates = parseConfirmedProposalDates(this.editDatesRaw());
            if (!isUnscheduledProposal && confirmedDates.length === 0) {
              this.showToast(
                'No se puede publicar la experiencia: las fechas no tienen un formato válido (YYYY-MM-DD). Para salidas flexibles usá "A coordinar".',
              );
              return;
            }
            payload.dates = isUnscheduledProposal ? [] : confirmedDates;

            if (req) {
              const approvedOk = await this.adminStore.approveExperienceRequest(
                req.id,
                payload.publicUrl,
                confirmedDates.length > 0 ? confirmedDates : undefined,
              );
              if (!approvedOk) {
                this.showToast(
                  `No se pudo confirmar la aprobación de la propuesta "${title}" (ID: ${payload.id}).`,
                );
                return;
              }
            }
            // Preserve and apply the other form edits as part of the same save
            const { slug: _requestedSlug, ...payloadWithoutSlug } = payload;
            await this.experienceService.updateExperience(payloadWithoutSlug);
            this.showToast(`La propuesta "${title}" fue aprobada y publicada con sus cambios.`);
          } else {
            // Rechazada
            if (req) {
              await this.adminStore.rejectExperienceRequest(req.id);
            }
            // Preserve and apply the other form edits as part of the same save
            await this.experienceService.updateExperience(payload);
            this.showToast(`La propuesta "${title}" fue rechazada.`);
          }

          this.adminStore.providerStore.reloadFromStorage();
          await this.adminStore.providerStore.loadProposalsFromSupabase();
          await this.experienceService.reloadFromSupabase();
        } else {
          await this.experienceService.updateExperience(payload);
          await this.experienceService.reloadFromSupabase();
          this.showToast(`Información de la ruta /experiencias/${slug} actualizada con éxito.`);
        }
      }

      const updated = this.experienceService.getExperienceById(payload.id);
      const targetSlug = updated?.slug || payload.slug || slug;
      const targetPublicUrl =
        updated?.publicUrl || payload.publicUrl || `https://experiencias.club/experiencias/${targetSlug}`;
      const targetDetailRoute = updated?.detailRoute || payload.detailRoute;

      // Propagar actualización de slug y publicUrl a providerStore para consistencia global
      if (this.adminStore?.providerStore) {
        try {
          this.adminStore.providerStore.updateExperiencePublicUrl?.(payload.id, targetPublicUrl);
          if (typeof (this.adminStore.providerStore as any).updateExperience === 'function') {
            (this.adminStore.providerStore as any).updateExperience(payload.id, {
              slug: targetSlug,
              publicUrl: targetPublicUrl,
              detailRoute: targetDetailRoute,
            });
          }
        } catch {
          // ignore
        }
      }

      if (updated && this.editingExperience()?.id === payload.id) {
        this.editingExperience.set(updated);
      }
      if (this.isRouteEditMode() || this.isRouteCreateMode()) {
        this.router.navigateByUrl(this.getDetailRoute(updated || ({ slug: targetSlug } as Experience)));
      } else {
        this.closeEditModal();
      }
    } catch (err: unknown) {
      console.error('[AdminExperiences] Error al guardar experiencia:', err);
      const msg = err instanceof Error ? err.message : 'Error al guardar experiencia';
      this.showToast(msg);
    } finally {
      this.saving.set(false);
    }
  }

  private findMatchingProposal(exp: { id: string; slug?: string; title?: string }): ExperienceProposalRequest | undefined {
    const list = this.adminStore.providerStore.experienceRequests();
    // 1. Coincidencia directa por id
    const direct = list.find((r) => r.id === exp.id);
    if (direct) return direct;

    // 2. Mapeo de identidad explícito para entradas heredadas
    const LEGACY_PROPOSAL_MAP: Record<string, string> = {
      'exp-sunset-las-pirquitas': 'req-sunset-las-pirquitas',
      'exp-travesia-en-kayak-nocturna-luna-llena-en-el-jumeal': 'req-sunset-las-pirquitas',
      'travesia-en-kayak-nocturna-luna-llena-en-el-jumeal': 'req-sunset-las-pirquitas',
    };
    const mappedById = LEGACY_PROPOSAL_MAP[exp.id];
    if (mappedById) {
      const mapped = list.find((r) => r.id === mappedById);
      if (mapped) return mapped;
    }
    if (exp.slug) {
      const mappedBySlug = LEGACY_PROPOSAL_MAP[exp.slug];
      if (mappedBySlug) {
        const mapped = list.find((r) => r.id === mappedBySlug);
        if (mapped) return mapped;
      }
    }

    // 3. Mapeo por ID limpio ignorando prefijos 'exp-' y 'req-'
    const cleanExpId = exp.id.replace(/^(?:exp|req)-/, '');
    const byCleanId = list.find((r) => r.id.replace(/^(?:exp|req)-/, '') === cleanExpId);
    if (byCleanId) return byCleanId;

    // 4. Mapeo explícito por prefijo 'exp-' en id
    if (exp.id.startsWith('exp-')) {
      const stripped = exp.id.slice(4);
      const byStripped = list.find((r) => r.id === stripped);
      if (byStripped) return byStripped;
    } else {
      const prefixed = `exp-${exp.id}`;
      const byPrefixed = list.find((r) => r.id === prefixed);
      if (byPrefixed) return byPrefixed;
    }

    // 5. Coincidencia por slug o título (únicamente si hay coincidencia unívoca)
    if (exp.slug) {
      const cleanSlug = exp.slug.toLowerCase().trim();
      const slugMatches = list.filter(
        (r) =>
          (r.slug && r.slug.toLowerCase().trim() === cleanSlug) ||
          (r.title && slugify(r.title) === cleanSlug),
      );
      if (slugMatches.length === 1) {
        return slugMatches[0];
      }
    }

    if (exp.title) {
      const titleSlug = slugify(exp.title);
      const titleMatches = list.filter((r) => r.title && slugify(r.title) === titleSlug);
      if (titleMatches.length === 1) {
        return titleMatches[0];
      }
    }

    return undefined;
  }

  private mapProposalToExperience(req: ExperienceProposalRequest): Experience {
    const generatedSlug = req.slug || slugify(req.title);
    const rawDates = Array.isArray(req.dates)
      ? req.dates
      : typeof req.dates === 'string'
        ? parseConfirmedProposalDates(req.dates)
        : [];
    const rawDifficulty = req.difficulty ? req.difficulty.split('(')[0].trim() : '';
    const allowedDifficulties: readonly Experience['difficulty'][] = [
      'Ninguna',
      'Baja',
      'Moderada',
      'Alta Montaña',
    ];
    const normalizedDifficulty =
      allowedDifficulties.find((d) => d.toLowerCase() === rawDifficulty.toLowerCase()) || 'Ninguna';

    return {
      id: req.id,
      slug: generatedSlug,
      title: req.title,
      shortTitle: req.title.split('&')[0].trim(),
      kicker: req.kicker || 'EXPERIENCIA',
      description: req.subheading || req.title,
      region: req.region || 'Catamarca',
      meetingPoint: req.meetingPoint || '',
      meetingPointUrl: req.meetingPointUrl,
      difficulty: normalizedDifficulty,
      durationDays: 1,
      durationLabel: req.duration || '1 día',
      altitudeMeters: Number(req.altitude?.replace(/\D/g, '')) || 850,
      bestSeason: req.season || 'Todo el año',
      priceArs: req.priceArs,
      priceUsd:
        req.priceUsd && req.priceUsd > 0
          ? req.priceUsd
          : Math.round((Number(req.priceArs) || 0) / (Number(this.usdExchangeRate()) || 1000)),
      promosAndPricing: req.promosAndPricing || undefined,
      maxSpotsPerGroup: req.capacity || 12,
      dates: rawDates,
      datesOnRequest: req.datesOnRequest,
      blockBookingWithoutDates: req.blockBookingWithoutDates,
      status: (req.status as any) || 'pendiente',
      category: (req.category as any) || 'expediciones',
      detailRoute:
        req.category === 'hospedajes'
          ? `/experiencias/hospedajes/${generatedSlug}`
          : `/experiencias/${generatedSlug}`,
      itinerary: req.itinerary || '',
      included: req.includedServices
        ? req.includedServices.split('\n').filter((l) => l.trim())
        : [],
      highlights: req.participantRequirements
        ? req.participantRequirements.split('\n').filter((l) => l.trim())
        : [],
      notes: req.notes,
      coverImage: req.coverImage || '/assets/images/kayak-club-de-experiencias.jpg',
      coverImageName: req.coverImageName,
      videoUrl: req.coverVideoUrl,
      videoPoster: req.coverImage,
      albumPhotos: req.albumPhotos || [],
      galleryImages: req.galleryImages || [],
      providerId: req.providerId,
      providerName: req.providerAgency || req.providerName,
      providerAgency: req.providerAgency,
      providerEmail: req.providerEmail,
      providerPhone: req.providerPhone,
      isExclusiveClub: false,
      reviewedAt: req.reviewedAt,
    };
  }

  private mapProviderExpToExperience(p: ProviderExperience): Experience {
    return {
      id: p.id,
      slug: p.slug,
      title: p.title,
      shortTitle: p.shortTitle || p.title.split('&')[0].trim(),
      kicker: 'EXPERIENCIA',
      description: p.description,
      region: p.region,
      meetingPoint: p.meetingPoint,
      meetingPointUrl: p.meetingPointUrl,
      difficulty: p.difficulty,
      durationDays: 1,
      durationLabel: p.durationLabel,
      altitudeMeters: p.altitudeMeters || 850,
      bestSeason: 'Todo el año',
      priceArs: p.priceArs,
      priceUsd: Math.round((Number(p.priceArs) || 0) / (Number(this.usdExchangeRate()) || 1000)),
      pricingPacks: p.pricingPacks,
      maxSpotsPerGroup: p.capacityPerDate || 12,
      dates: p.dates || [],
      datesOnRequest: p.datesOnRequest,
      blockBookingWithoutDates: p.blockBookingWithoutDates,
      status: (p.status as any) || 'pendiente',
      category: (p.category as any) || 'expediciones',
      detailRoute:
        p.category === 'hospedajes'
          ? `/experiencias/hospedajes/${p.slug}`
          : `/experiencias/${p.slug}`,
      publicUrl: p.publicUrl,
      itinerary: p.itinerary || '',
      included:
        p.included ||
        (p.includedServices ? p.includedServices.split('\n').filter((l) => l.trim()) : []),
      highlights:
        p.highlights ||
        (p.participantRequirements
          ? p.participantRequirements.split('\n').filter((l) => l.trim())
          : []),
      coverImage: p.coverImage || '/assets/images/kayak-club-de-experiencias.jpg',
      videoUrl: p.videoUrl || p.coverVideoUrl,
      videoPoster: p.coverImage,
      albumPhotos: p.albumPhotos || [],
      galleryImages: p.galleryImages || [],
      providerId: p.providerId,
      providerName: p.providerName,
      providerEmail: p.providerEmail,
      providerPhone: p.providerPhone,
      isExclusiveClub: false,
    };
  }

  async approveProposal(exp: Experience): Promise<void> {
    if (this.isProposalProcessing(exp.id)) {
      return;
    }
    this.processingProposalIds.update((set) => new Set(set).add(exp.id));

    try {
      let req = this.findMatchingProposal(exp);

      if (!req) {
        await this.adminStore.providerStore.loadProposalsFromSupabase();
        req = this.findMatchingProposal(exp);
      }

      const datesRaw = Array.isArray(exp.dates)
        ? exp.dates.join(', ')
        : typeof exp.dates === 'string'
          ? exp.dates
          : req?.dates || '';

      const rawTrimmed = (datesRaw || '').trim();
      const isExplicitCoordinating = /coordinar/i.test(rawTrimmed);
      const confirmedDates = parseConfirmedProposalDates(datesRaw);

      if (rawTrimmed && !isExplicitCoordinating && confirmedDates.length === 0) {
        this.showToast('No se puede aprobar: las fechas no tienen un formato válido (AAAA-MM-DD o "A coordinar").');
        return;
      }

      const reviewedAt = new Date().toISOString();

      if (req) {
        let approvedOk = false;
        try {
          approvedOk = await this.adminStore.approveExperienceRequest(
            req.id,
            exp.publicUrl,
            confirmedDates.length > 0 ? confirmedDates : undefined,
          );
        } catch (provErr) {
          console.error('[AdminExperiences] Excepción al confirmar aprobación en ProviderStore:', provErr);
          approvedOk = false;
        }

        if (!approvedOk) {
          this.showToast(
            `No se pudo confirmar la aprobación del prestador para "${exp.title}" (ID: ${exp.id}).`,
          );
          return;
        }

        try {
          await this.experienceService.updateExperience({
            id: exp.id,
            slug: exp.slug,
            status: 'publicada',
            dates: confirmedDates,
            reviewedAt,
          });
        } catch {
          // Ya fue creado/actualizado en ExperienceService por approveExperienceRequest
        }
      } else {
        // Experiencia de catálogo directo
        await this.experienceService.updateExperience({
          id: exp.id,
          slug: exp.slug,
          status: 'publicada',
          dates: confirmedDates,
          reviewedAt,
        });
      }

      // Actualizar inmediatamente el estado en memoria para que la UI reaccione en tiempo real
      this.editingExperience.update((curr) => {
        if (!curr) return null;
        return {
          ...curr,
          status: 'publicada',
          dates: confirmedDates,
          reviewedAt,
        };
      });

      this.adminStore.providerStore.reloadFromStorage();
      await this.adminStore.providerStore.loadProposalsFromSupabase();
      await this.experienceService.reloadFromSupabase();

      const updated =
        this.experienceService.getExperienceById(exp.id) ||
        (exp.slug ? this.experienceService.getExperienceBySlug(exp.slug) : undefined);
      if (updated) {
        this.editingExperience.set(updated);
      }

      this.showToast(`La propuesta "${exp.title}" fue aprobada y publicada.`);
    } catch (err: unknown) {
      console.error('[AdminExperiences] Error al aprobar propuesta:', err);
      const msg = err instanceof Error ? err.message : 'Error al aprobar propuesta';
      this.showToast(msg);
    } finally {
      this.processingProposalIds.update((set) => {
        const next = new Set(set);
        next.delete(exp.id);
        return next;
      });
    }
  }

  async rejectProposal(exp: Experience): Promise<void> {
    if (this.isProposalProcessing(exp.id)) {
      return;
    }
    this.processingProposalIds.update((set) => new Set(set).add(exp.id));

    try {
      let req = this.findMatchingProposal(exp);

      if (!req) {
        await this.adminStore.providerStore.loadProposalsFromSupabase();
        req = this.findMatchingProposal(exp);
      }

      // 1. Si hay propuesta en ProviderStore, rechazarla primero y verificar resultado
      if (req) {
        const rejectedOk = await this.adminStore.rejectExperienceRequest(req.id);
        if (!rejectedOk) {
          this.showToast('No se pudo rechazar la propuesta. Por favor verificá la conexión e intentá nuevamente.');
          return;
        }
      }

      const reviewedAt = new Date().toISOString();

      // 2. Actualizar catálogo oficial solo si la experiencia existe en catálogo
      const existsInCatalog = this.experienceService.experiences().some(
        (e) => e.id === exp.id || e.slug === exp.slug,
      );
      if (existsInCatalog) {
        await this.experienceService.updateExperience({
          id: exp.id,
          slug: exp.slug,
          status: 'rechazada',
          reviewedAt,
        });
      }

      // 3. Actualizar inmediatamente en memoria
      this.editingExperience.update((curr) => {
        if (!curr) return null;
        return {
          ...curr,
          status: 'rechazada',
          reviewedAt,
        };
      });

      this.adminStore.providerStore.reloadFromStorage();
      await this.adminStore.providerStore.loadProposalsFromSupabase();
      await this.experienceService.reloadFromSupabase();

      const updated =
        this.experienceService.getExperienceById(exp.id) ||
        (exp.slug ? this.experienceService.getExperienceBySlug(exp.slug) : undefined);
      if (updated) {
        this.editingExperience.set(updated);
      }

      this.showToast(`La propuesta "${exp.title}" fue rechazada.`);
    } catch (err: unknown) {
      console.error('[AdminExperiences] Error al rechazar propuesta:', err);
      const msg = err instanceof Error ? err.message : 'Error al rechazar propuesta';
      this.showToast(msg);
    } finally {
      this.processingProposalIds.update((set) => {
        const next = new Set(set);
        next.delete(exp.id);
        return next;
      });
    }
  }

  async toggleStatus(
    exp: Experience,
    newStatus: 'publicada' | 'oculta' | 'rechazada' | 'borrador' | 'pendiente',
  ): Promise<void> {
    if (exp.status === 'pendiente' && newStatus === 'publicada') {
      await this.approveProposal(exp);
      return;
    }
    if (exp.status === 'pendiente' && newStatus === 'rechazada') {
      await this.rejectProposal(exp);
      return;
    }
    try {
      await this.experienceService.toggleExperienceStatus(exp.id, newStatus);
      const updated =
        this.experienceService.getExperienceById(exp.id) ||
        (exp.slug ? this.experienceService.getExperienceBySlug(exp.slug) : undefined);
      if (updated) {
        this.editingExperience.set(updated);
      } else {
        this.editingExperience.update((curr) => (curr ? { ...curr, status: newStatus } : null));
      }
      if (newStatus === 'oculta') {
        this.showToast(`La ruta /experiencias/${exp.slug} fue dada de baja y pausada.`);
      } else if (newStatus === 'publicada') {
        this.showToast(`La ruta /experiencias/${exp.slug} fue activada y publicada.`);
      } else if (newStatus === 'rechazada') {
        this.showToast(`La propuesta /experiencias/${exp.slug} fue rechazada.`);
      } else if (newStatus === 'pendiente') {
        this.showToast(`La ruta /experiencias/${exp.slug} volvió a estado de revisión.`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al cambiar estado';
      this.showToast(msg);
    }
  }

  private showToast(msg: string): void {
    const cleanMsg = (msg || '')
      .replace(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}\u2600-\u27BF\uFE0F\s]+/u, '')
      .trim();
    this.feedbackToast.set(cleanMsg || msg);
    setTimeout(() => this.feedbackToast.set(null), 4500);
  }

  readonly isRefreshing = signal(false);

  async refresh(): Promise<void> {
    this.isRefreshing.set(true);
    try {
      await this.experienceService.reloadFromSupabase();
      this.showToast('Catálogo de experiencias actualizado con éxito.');
    } catch {
      this.showToast('No se pudieron refrescar las experiencias en este momento.');
    } finally {
      this.isRefreshing.set(false);
    }
  }

  downloadExperiencesCsv(): void {
    exportExperiencesToCsv(
      this.experiences(),
      (exp) => this.isClub(exp),
      this.adminStore.clubProfile().email || 'admin@experiencias.club',
    );
  }

  getPublicExperienceUrl(exp: { publicUrl?: string; slug?: string; detailRoute?: string }): string {
    return getPublicExperienceUrl(exp);
  }

  readonly experienceToDelete = signal<Experience | null>(null);
  readonly isDeletingExp = signal<boolean>(false);

  openDeleteModal(exp: Experience): void {
    this.experienceToDelete.set(exp);
  }

  closeDeleteModal(): void {
    if (this.isDeletingExp()) return;
    this.experienceToDelete.set(null);
  }

  async confirmDeleteExperience(): Promise<void> {
    const exp = this.experienceToDelete();
    if (!exp) return;
    this.isDeletingExp.set(true);
    try {
      await this.experienceService.deleteExperience(exp.id);
      this.experienceToDelete.set(null);
      this.showToast(`La experiencia "${exp.title}" fue eliminada del catálogo.`);
      this.router.navigateByUrl(this.backToListLink());
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al eliminar la experiencia';
      this.showToast(msg);
    } finally {
      this.isDeletingExp.set(false);
    }
  }
}
