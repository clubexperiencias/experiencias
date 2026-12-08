import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import {
  AdminStoreService,
  AdminMember,
  AdminApplication,
  ApplicationStatus,
  ExperienceProposalRequest,
} from '../../../core/services/admin-store.service';
import { TransferSubmission, ProviderUser } from '../../../core/models/bank-transfer.model';
import { ArsPipe, FechaPipe } from '../../../shared/pipes/format.pipes';
import { slugify } from '../../../core/services/provider-store.service';
import { ExperienceService } from '../../../core/services/experience.service';
import { ProviderListItem } from '../admin-providers/admin-providers.component';
import { DEFAULT_CLUB_PROFILE, isClubExperience } from '../../../core/models/club-profile.model';
import { Experience } from '../../../core/models/experience.model';
import {
  exportExperiencesToCsv,
  getPublicExperienceUrl,
  getPublicProviderUrl,
} from '../../../shared/utils/csv.util';
import { AdminApplicationModalComponent } from '../admin-application-modal/admin-application-modal.component';
import { AdminReceiptModalComponent } from '../admin-receipt-modal/admin-receipt-modal.component';
import { ProviderRatingService } from '../../../core/services/provider-rating.service';
import { FavoritesService } from '../../../core/services/favorites.service';
import { DiscountService } from '../../../core/services/discount.service';
import { Discount } from '../../../core/models/discount.model';

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    MatIconModule,
    ArsPipe,
    FechaPipe,
    AdminApplicationModalComponent,
    AdminReceiptModalComponent,
  ],
  templateUrl: './admin-dashboard.component.html',
  styleUrl: './admin-dashboard.component.css',
})
export class AdminDashboardComponent {
  readonly store = inject(AdminStoreService);
  private readonly experienceService = inject(ExperienceService);
  private readonly router = inject(Router);
  private readonly ratingService = inject(ProviderRatingService);
  private readonly favoritesService = inject(FavoritesService);
  readonly webExperiences = this.experienceService.publishedExperiences;
  readonly isExperiencesLoading = this.experienceService.isLoading;

  isClub(exp?: Partial<Experience> | null): boolean {
    return isClubExperience(exp);
  }

  getExpProviderName(exp: Experience): string {
    if (this.isClub(exp)) {
      return this.store.clubProfile().name || 'Club de Experiencias';
    }
    return exp.providerAgency?.trim() || exp.providerName?.trim() || 'Club de Experiencias';
  }

  readonly admin = this.store.currentAdmin;
  readonly stats = this.store.stats;
  readonly selectedSubmission = signal<TransferSubmission | null>(null);
  readonly rejecting = signal<boolean>(false);
  readonly rejectionReason = signal<string>('');
  readonly selectedApplication = signal<AdminApplication | null>(null);
  readonly selectedExperienceRequest = signal<ExperienceProposalRequest | null>(null);
  readonly processingExperienceRequestId = signal<string | null>(null);
  readonly expPublicUrlInput = signal<string>('');

  readonly providerAccountHolder = signal<string>('');
  readonly providerCuitDni = signal<string>('');
  readonly providerCbuAlias = signal<string>('');
  readonly providerBankName = signal<string>('');

  readonly recentMembers = computed(() => {
    return [...this.store.members()]
      .sort((a, b) => {
        const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        if (timeB !== timeA) {
          return timeB - timeA;
        }
        return (b.position ?? 0) - (a.position ?? 0);
      })
      .slice(0, 7);
  });
  readonly recentSubmissions = computed(() => this.store.submissions().slice(0, 7));
  readonly recentApplications = computed(() => this.store.applications().slice(0, 5));
  readonly pendingExperienceRequests = computed(() =>
    this.store.experienceRequests().filter((r) => r.status === 'pendiente'),
  );

  readonly discountService = inject(DiscountService);
  readonly activeDiscountsCount = computed(() => this.discountService.discounts().filter((d) => d.active).length);
  readonly totalDiscountsCount = computed(() => this.discountService.discounts().length);
  readonly experienceDiscountsCount = computed(() => this.discountService.discounts().filter((d) => d.scope === 'experience').length);
  readonly automaticDiscountsCount = computed(() => this.discountService.discounts().filter((d) => d.isAutomatic).length);
  readonly totalDiscountUses = computed(() => this.discountService.discounts().reduce((sum, d) => sum + (d.usesCount || 0), 0));
  readonly recentDiscounts = computed(() => this.discountService.discounts().slice(0, 5));
  readonly totalSavingsArs = computed(() => {
    return this.store
      .submissions()
      .filter((s) => s.status === 'aprobado' && (s.discountArs || 0) > 0)
      .reduce((sum, s) => sum + (s.discountArs || 0), 0);
  });

  readonly topRatedProviders = computed(() => {
    const officialProviders = this.store.providerStore.providers();
    const exps = this.webExperiences();
    const rows = officialProviders
      .filter((p) => p.verified && p.status !== 'dado_de_baja' && p.status !== 'pendiente')
      .map((p) => {
        const rating = this.ratingService.getRating(p);
        const avatar = this.getProviderAvatar(p, exps);
        return {
          provider: p,
          name: p.agency?.trim() || p.name?.trim() || 'Prestador Oficial',
          slug: p.slug || slugify(p.agency || p.name || p.id),
          avatar,
          rating,
        };
      });
    return rows
      .sort((a, b) => {
        if (b.rating.score !== a.rating.score) {
          return b.rating.score - a.rating.score;
        }
        return b.rating.count - a.rating.count;
      })
      .slice(0, 5);
  });

  // Top 5 de experiencias más guardadas en favoritos (alineado con la nómina de socios y lista de deseos de AdminExperiences)
  readonly topFavoritedExperiences = computed(() => {
    const exps = typeof this.webExperiences === 'function' ? this.webExperiences() : (this.experienceService.publishedExperiences?.() || this.experienceService.experiences?.() || []);
    const members = typeof this.store.members === 'function' ? this.store.members() : [];
    const localFavs = typeof this.favoritesService?.favoriteSlugs === 'function' ? this.favoritesService.favoriteSlugs() : [];
    const expFavs = typeof this.store.experienceFavorites === 'function' ? this.store.experienceFavorites() : [];

    const publishedExperiences = exps.filter(
      (e) => (e.status === 'publicada' || (e.status !== 'oculta' && !e.status)) && !e.deletedAt && !(e as any).isSoftDeleted,
    );

    return publishedExperiences
      .map((e) => {
        const candidateKeys = new Set<string>();
        if (e.id) candidateKeys.add(e.id.trim().toLowerCase());
        if (e.slug) candidateKeys.add(e.slug.trim().toLowerCase());
        if (e.initialSlug) candidateKeys.add(e.initialSlug.trim().toLowerCase());
        if (Array.isArray(e.slugAliases)) {
          for (const a of e.slugAliases) {
            if (a) candidateKeys.add(a.trim().toLowerCase());
          }
        }
        if (e.id && e.slug) {
          if (e.id.toLowerCase() === `exp-${e.slug.toLowerCase()}` || `exp-${e.id.toLowerCase()}` === e.slug.toLowerCase()) {
            candidateKeys.add(e.id.trim().toLowerCase());
            candidateKeys.add(e.slug.trim().toLowerCase());
          }
        }
        if (e.id) {
          const stripped = e.id.trim().toLowerCase().replace(/^exp-/, '');
          candidateKeys.add(stripped);
          candidateKeys.add(`exp-${stripped}`);
        }
        if (e.slug) {
          const stripped = e.slug.trim().toLowerCase().replace(/^exp-/, '');
          candidateKeys.add(stripped);
          candidateKeys.add(`exp-${stripped}`);
        }

        // Deduplicación e identificación de socios exactamente igual que en AdminExperiencesComponent
        const seen = new Set<string>();
        let registeredFavoritesCount = 0;

        for (const row of expFavs) {
          const rowExpId = String(row.experience_id || '').trim().toLowerCase();
          if (candidateKeys.has(rowExpId)) {
            const socioId = row.socio_id ? String(row.socio_id).trim() : '';
            const socioEmail = String(row.socio_email || '').toLowerCase().trim();
            const uniqueKey = socioEmail || socioId || (row as any).id;
            if (uniqueKey && !seen.has(uniqueKey)) {
              seen.add(uniqueKey);
              if (socioEmail) seen.add(socioEmail);
              if (socioId) seen.add(socioId);
              registeredFavoritesCount++;
            }
          }
        }

        // Contar socios registrados no dados de baja que guardaron la experiencia en su lista de deseos
        let memberWishlistCount = 0;
        for (const m of members) {
          if (
            m.membershipTier === 'dado_de_baja' ||
            (m as any).status === 'dado_de_baja'
          ) {
            continue;
          }
          const list = (m as any).experiencesWishlist || (m as any).favoriteExperiences || [];
          if (Array.isArray(list)) {
            const hasMatch = list.some((item: any) => {
              const norm = String(item || '').trim().toLowerCase();
              return candidateKeys.has(norm);
            });
            if (hasMatch) {
              memberWishlistCount++;
              const mEmail = (m.email || '').toLowerCase().trim();
              const mId = m.id ? String(m.id).trim() : '';
              const mKey = mEmail || mId || m.fullName;
              if (mKey && !seen.has(mKey)) {
                if ((!mEmail || !seen.has(mEmail)) && (!mId || !seen.has(mId))) {
                  seen.add(mKey);
                  if (mEmail) seen.add(mEmail);
                  if (mId) seen.add(mId);
                  registeredFavoritesCount++;
                }
              }
            }
          }
        }

        const hasLocalFav = localFavs.some((slug: string) => {
          const norm = String(slug || '').trim().toLowerCase();
          return candidateKeys.has(norm);
        });

        const count = Math.max(
          e.favoritesCount || 0,
          registeredFavoritesCount,
          memberWishlistCount,
          hasLocalFav ? 1 : 0,
        );

        return {
          experience: e,
          title: e.shortTitle || e.title,
          slug: e.slug,
          coverImage: e.coverImage || e.galleryImages?.[0] || '/assets/images/hero-home.jpg',
          region: e.region,
          providerName: this.getExpProviderName(e),
          priceArs: e.priceArs,
          favoritesCount: count,
        };
      })
      .sort((a, b) => b.favoritesCount - a.favoritesCount)
      .slice(0, 5);
  });

  readonly isMembersLoading = computed(() =>
    typeof this.store.isLoadingMembers === 'function' ? this.store.isLoadingMembers() : false,
  );

  readonly isSubmissionsLoading = computed(() =>
    typeof this.store.isLoadingSubmissions === 'function'
      ? this.store.isLoadingSubmissions()
      : false,
  );

  readonly isApplicationsLoading = computed(() =>
    typeof this.store.isLoadingApplications === 'function'
      ? this.store.isLoadingApplications()
      : false,
  );

  readonly isExperienceRequestsLoading = computed(() => {
    const proposalsLoading =
      typeof this.store.providerStore?.isLoadingProposals === 'function'
        ? this.store.providerStore.isLoadingProposals()
        : false;
    const expsLoading =
      typeof this.isExperiencesLoading === 'function' ? this.isExperiencesLoading() : false;
    return this.isApplicationsLoading() || proposalsLoading || expsLoading;
  });

  readonly isDiscountsLoading = computed(() =>
    typeof this.discountService?.loading === 'function' ? this.discountService.loading() : false,
  );

  readonly isTopProvidersLoading = computed(() => {
    const ratingsLoading =
      typeof this.ratingService?.isLoading === 'function' ? this.ratingService.isLoading() : false;
    const expsLoading =
      typeof this.isExperiencesLoading === 'function' ? this.isExperiencesLoading() : false;
    return this.isApplicationsLoading() || ratingsLoading || expsLoading;
  });

  readonly isFavoritedLoading = computed(() => {
    const expsLoading = typeof this.isExperiencesLoading === 'function' ? this.isExperiencesLoading() : false;
    const membersLoading = typeof this.store.isLoadingMembers === 'function' ? this.store.isLoadingMembers() : false;
    return expsLoading || membersLoading;
  });

  // Padrón consolidado de Prestadores Oficiales + Postulaciones de Nuevos Prestadores
  readonly dashboardProviders = computed<ProviderListItem[]>(() => {
    const list: ProviderListItem[] = [];
    const officialProviders = this.store.providerStore.providers();
    const providerEmails = new Set<string>();

    const applications = this.store.applications().filter((a) => a.type === 'prestador');

    for (const p of officialProviders) {
      const cleanEmail = p.email?.toLowerCase().trim() || '';
      if (
        !cleanEmail ||
        cleanEmail.startsWith('archived_') ||
        cleanEmail.startsWith('deleted_') ||
        !p.verified ||
        p.status === 'dado_de_baja' ||
        p.status === 'pendiente' ||
        this.store.providerStore.isProviderDeleted(p.id, cleanEmail)
      ) {
        continue;
      }
      providerEmails.add(cleanEmail);
      const computedSlug = p.slug || slugify(p.agency || p.name || p.id || cleanEmail);

      const matchingApp = applications.find((a) => a.email?.toLowerCase().trim() === cleanEmail);
      const hasCategoryAgency = this.isCategoryIdentifier(p.agency);
      const rawCategory = matchingApp?.category || (hasCategoryAgency ? p.agency : '');
      const nonCategoryAppAgency =
        matchingApp?.agency && !this.isCategoryIdentifier(matchingApp.agency)
          ? matchingApp.agency
          : '';
      const displayAgency = hasCategoryAgency ? nonCategoryAppAgency : p.agency;

      list.push({
        id: p.id || `prov-${cleanEmail}`,
        origin: 'official',
        name: p.name || 'Prestador Oficial',
        agency: displayAgency || '—',
        rubro: this.formatCategory(rawCategory),
        email: p.email,
        phone: p.phone || '—',
        categoryOrBio: p.bio,
        slug: computedSlug,
        status: 'aprobado',
        createdAt: p.joinedAt || '2024-01-01T00:00:00Z',
        rawProvider: p,
      });
    }

    for (const app of applications) {
      const cleanEmail = app.email?.toLowerCase().trim() || '';
      if (
        !cleanEmail ||
        cleanEmail.startsWith('archived_') ||
        cleanEmail.startsWith('deleted_') ||
        app.status === 'dado_de_baja' ||
        this.store.providerStore.isProviderDeleted(app.id, cleanEmail)
      ) {
        continue;
      }
      if (providerEmails.has(cleanEmail)) {
        continue; // Ya figura como prestador oficial aprobado
      }
      const hasCategoryAgency = this.isCategoryIdentifier(app.agency || app.description);
      const displayAgency = hasCategoryAgency ? '' : (app.agency || app.description || '');

      list.push({
        id: app.id,
        origin: 'application',
        name: app.fullName || 'Postulante',
        agency: displayAgency || '—',
        rubro: this.formatCategory(app.category),
        email: app.email,
        phone: app.phone || '—',
        categoryOrBio: app.description || app.motivationLetter,
        slug: app.id,
        status:
          app.status === 'aprobado'
            ? 'aprobado'
            : app.status === 'rechazado'
              ? 'rechazado'
              : 'pendiente',
        createdAt: app.createdAt,
        rawApp: app,
      });
    }

    return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  });

  readonly totalDashboardProvidersCount = computed(() => this.dashboardProviders().length);
  readonly recentDashboardProviders = computed(() => this.dashboardProviders().slice(0, 5));

  getWaLink(phone: string, name: string): string {
    const clean = (phone || '').replace(/\D/g, '');
    const num = clean.startsWith('54') ? clean : '54' + clean;
    return `https://wa.me/${num}?text=${encodeURIComponent(`Hola ${name}, te contacto desde el equipo de Club de Experiencias.`)}`;
  }

  constructor() {
    this.refreshAll();
  }

  refreshAll(): void {
    this.store.providerStore.reloadFromStorage?.();
    void this.store.providerStore.loadProposalsFromSupabase?.();
    void this.store.loadAllMembers?.();
    void this.store.loadAllSubmissions?.();
    void this.store.loadAllApplications?.();
    void this.store.loadAllExperienceFavorites?.();
    void this.experienceService.reloadFromSupabase?.();
  }

  openReceipt(sub: TransferSubmission): void {
    this.selectedSubmission.set(sub);
    this.rejecting.set(false);
    this.rejectionReason.set('');
  }

  closeReceipt(): void {
    this.selectedSubmission.set(null);
    this.rejecting.set(false);
    this.rejectionReason.set('');
  }

  onSubmissionStatusChanged(_event: { id: string; status: 'rechazado'; reason: string }): void {
    this.closeReceipt();
  }

  async confirmReject(id: string): Promise<void> {
    const reason = this.rejectionReason().trim();
    if (reason.length < 4) return;
    await this.store.reviewSubmission(id, 'rechazado', reason);
    this.closeReceipt();
  }

  isPdf(mimeType?: string): boolean {
    return (mimeType || '').toLowerCase().includes('pdf');
  }

  getReservationWhatsappLink(sub: TransferSubmission): string {
    const raw = (sub.phone || '').replace(/\D/g, '');
    if (!raw) return '';

    let num = raw;
    if (num.startsWith('549')) {
      // standard Argentina format
    } else if (num.startsWith('54')) {
      num = '549' + num.slice(2);
    } else if (num.startsWith('0')) {
      num = '549' + num.replace(/^0+/, '');
    } else if (num.length === 10) {
      num = '549' + num;
    } else if (!num.startsWith('549')) {
      num = '549' + num;
    }

    const name = sub.fullName?.trim() ? ` ${sub.fullName.trim()}` : '';
    const ref = sub.reference ? `#${sub.reference}` : '';
    const exp = sub.experienceTitle ? `"${sub.experienceTitle}"` : 'tu reserva';
    const msg = `Hola${name}, te contactamos desde el equipo de Club de Experiencias sobre tu reserva ${ref} para ${exp}.`.trim();

    return `https://wa.me/${num}?text=${encodeURIComponent(msg)}`;
  }

  openApplication(app: AdminApplication): void {
    this.selectedApplication.set(app);
    this.providerAccountHolder.set(app.accountHolder || app.fullName || '');
    this.providerCuitDni.set(app.cuitDni || '');
    this.providerCbuAlias.set(app.cbuAlias || '');
    this.providerBankName.set(app.bankName || '');
  }

  closeApplication(): void {
    this.selectedApplication.set(null);
  }

  onApplicationStatusChanged(event: { application: AdminApplication; status: ApplicationStatus }): void {
    this.selectedApplication.set(event.application);
  }

  async approveProvider(): Promise<void> {
    const current = this.selectedApplication();
    if (!current) return;
    const ok = await this.store.updateApplicationStatus(
      current.id,
      current.type,
      'aprobado',
    );
    if (ok) {
      this.selectedApplication.update((a) => (a ? { ...a, status: 'aprobado' } : null));
    }
  }

  async darDeBajaProvider(): Promise<void> {
    const current = this.selectedApplication();
    if (!current) return;
    const ok = await this.store.updateApplicationStatus(
      current.id,
      current.type,
      'dado_de_baja',
    );
    if (ok) {
      this.selectedApplication.update((a) => (a ? { ...a, status: 'dado_de_baja' } : null));
    }
  }

  async saveProviderBankingData(): Promise<void> {
    const current = this.selectedApplication();
    if (!current) return;
    const banking = {
      accountHolder: this.providerAccountHolder().trim() || current.fullName,
      cuitDni: this.providerCuitDni().trim(),
      cbuAlias: this.providerCbuAlias().trim(),
      bankName: this.providerBankName().trim(),
    };
    const ok = await this.store.updateApplicationStatus(
      current.id,
      current.type,
      current.status,
      banking,
    );
    if (ok) {
      this.selectedApplication.update((a) => (a ? { ...a, ...banking } : null));
    }
  }

  async changeApplicationStatus(status: ApplicationStatus): Promise<void> {
    const current = this.selectedApplication();
    if (!current) return;
    const banking =
      current.type === 'prestador'
        ? {
            accountHolder: this.providerAccountHolder().trim() || current.fullName,
            cuitDni: this.providerCuitDni().trim(),
            cbuAlias: this.providerCbuAlias().trim(),
            bankName: this.providerBankName().trim(),
          }
        : undefined;
    const ok = await this.store.updateApplicationStatus(current.id, current.type, status, banking);
    if (ok) {
      this.selectedApplication.update((a) =>
        a ? { ...a, status, ...(banking || {}) } : null,
      );
    }
  }

  isCategoryIdentifier(val?: string | null): boolean {
    if (!val) return false;
    const v = val.toLowerCase().trim();
    return [
      'guia_montaña',
      'guia_montana',
      'kayak_nautica',
      'transporte_4x4',
      'alojamiento',
      'gastronomia',
      'fotografia',
      'cabalgatas',
      'artesanias',
      'arqueologia',
      'guias_actividades',
      'transporte',
      'bienestar',
      'experiencias_culturales',
      'otro',
      'general',
      'trekking',
      '4x4',
      'kayak',
      'cabalgata',
      'vino_gastronomia',
      'astro',
      'servicios turísticos',
      'guía de alta montaña / trekking',
      'kayak & travesías náuticas (diques y lagunas)',
      'transporte & expedición 4x4',
      'alojamiento / refugio puneño',
      'gastronomía & vinos de altura',
      'fotografía / astroturismo',
      'cabalgatas & rutas gauchas',
      'artesanías & sabores regionales',
    ].includes(v);
  }

  formatCategory(category?: string | null): string {
    if (!category) return '—';
    const c = category.toLowerCase().trim();
    switch (c) {
      case 'guia_montaña':
      case 'guia_montana':
      case 'trekking':
      case 'guía de alta montaña / trekking':
        return 'Guía de Alta Montaña';
      case 'kayak_nautica':
      case 'kayak':
      case 'kayak & travesías náuticas (diques y lagunas)':
        return 'Kayak & Náutica';
      case 'transporte_4x4':
      case '4x4':
      case 'transporte & expedición 4x4':
        return 'Transporte & 4x4';
      case 'alojamiento':
      case 'alojamiento / refugio puneño':
        return 'Alojamiento';
      case 'gastronomia':
      case 'vino_gastronomia':
      case 'gastronomía & vinos de altura':
        return 'Gastronomía & Vinos';
      case 'fotografia':
      case 'astro':
      case 'fotografía / astroturismo':
        return 'Fotografía & Expedición';
      case 'cabalgatas':
      case 'cabalgata':
      case 'cabalgatas & rutas gauchas':
        return 'Cabalgatas';
      case 'arqueologia':
        return 'Arqueología & Patrimonio';
      case 'artesanias':
      case 'artesanías & sabores regionales':
        return 'Artesanías & Sabores';
      case 'guias_actividades':
        return 'Guías & Excursiones';
      case 'transporte':
        return 'Transporte & Transfers';
      case 'bienestar':
        return 'Bienestar';
      case 'experiencias_culturales':
        return 'Cultura & Talleres';
      case 'otro':
        return 'Otro';
      default:
        return category.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
    }
  }

  hasPhoneDigits(phone?: string | null): boolean {
    return Boolean(phone && phone.replace(/\D/g, '').length > 0);
  }

  getWhatsappLink(phone?: string, name?: string): string {
    if (!phone) return '#';
    const cleanDigits = phone.replace(/\D/g, '');
    const text = encodeURIComponent(
      `Hola ${name || ''}, te contactamos desde el equipo de Experiencias Club respecto a tu postulación.`,
    );
    return `https://wa.me/${cleanDigits}?text=${text}`;
  }

  getReceiptWhatsappLink(sub: TransferSubmission): string {
    if (!sub.phone) return '#';
    const cleanDigits = sub.phone.replace(/\D/g, '');
    const text = encodeURIComponent(
      `Hola ${sub.fullName}, te contactamos desde Experiencias Club respecto a tu comprobante de reserva para "${sub.experienceTitle}".`,
    );
    return `https://wa.me/${cleanDigits}?text=${text}`;
  }

  getMatchingExperienceRoute(req: ExperienceProposalRequest): string | null {
    const experiences = this.experienceService.experiences();
    const cleanReqId = req.id.replace(/^(?:exp|req)-/, '');
    const byId = experiences.find(
      (e) =>
        e.id === req.id ||
        e.id === `exp-${req.id}` ||
        e.id.replace(/^(?:exp|req)-/, '') === cleanReqId,
    );
    if (byId?.slug) {
      return `/admin/experiencias/${byId.slug}`;
    }

    if (req.slug) {
      const byReqSlug = experiences.find((e) => e.slug === req.slug);
      if (byReqSlug?.slug) {
        return `/admin/experiencias/${byReqSlug.slug}`;
      }
    }

    const provExperiences = this.store.providerStore.experiences?.() || [];
    const byProvId = provExperiences.find(
      (e) =>
        e.id === req.id ||
        e.id === `exp-${req.id}` ||
        e.id.replace(/^(?:exp|req)-/, '') === cleanReqId,
    );
    if (byProvId?.slug) {
      return `/admin/experiencias/${byProvId.slug}`;
    }

    return null;
  }

  getProposalDetailRoute(req: ExperienceProposalRequest): string {
    return (
      this.getMatchingExperienceRoute(req) ||
      `/admin/experiencias/${req.slug || slugify(req.title) || req.id}`
    );
  }

  openExperienceRequest(req: ExperienceProposalRequest): void {
    void this.router.navigateByUrl(this.getProposalDetailRoute(req));
  }

  closeExperienceRequest(): void {
    this.selectedExperienceRequest.set(null);
  }

  getProposalCover(url?: string | null): string {
    if (!url || typeof url !== 'string' || url.startsWith('blob:')) {
      return '/assets/images/kayak-club-de-experiencias.jpg';
    }
    return url;
  }

  getProposalProvider(req: ExperienceProposalRequest): ProviderUser | undefined {
    const providers = this.store.providerStore.providers();

    // 1. Resolver por ID de prestador (identificador principal)
    if (req.providerId) {
      const byId = providers.find((p) => p.id === req.providerId);
      if (byId) return byId;
    }

    // 2. Resolver por Email (identificador secundario fuerte)
    if (req.providerEmail) {
      const cleanEmail = req.providerEmail.trim().toLowerCase();
      const byEmail = providers.find((p) => p.email?.trim().toLowerCase() === cleanEmail);
      if (byEmail) return byEmail;
    }

    // 3. Fallback: resolver por Nombre o Agencia solo si ninguno de los anteriores resolvió
    if (req.providerName) {
      const cleanName = req.providerName.trim().toLowerCase();
      const byName = providers.find(
        (p) =>
          p.name?.trim().toLowerCase() === cleanName ||
          p.agency?.trim().toLowerCase() === cleanName,
      );
      if (byName) return byName;
    }

    if (req.providerAgency) {
      const cleanAgency = req.providerAgency.trim().toLowerCase();
      const byAgency = providers.find(
        (p) =>
          p.agency?.trim().toLowerCase() === cleanAgency ||
          p.name?.trim().toLowerCase() === cleanAgency,
      );
      if (byAgency) return byAgency;
    }

    return undefined;
  }

  private isValidAgencyOrName(val?: string | null): boolean {
    if (!val || typeof val !== 'string') return false;
    const trimmed = val.trim();
    return (
      trimmed.length > 0 &&
      trimmed !== 'Prestador emergente del Club' &&
      trimmed !== 'Prestador emergente del Club de Experiencias' &&
      trimmed !== 'Prestador Oficial'
    );
  }

  getProposalAgencyName(req: ExperienceProposalRequest): string {
    const p = this.getProposalProvider(req);

    // 1. Validar p.agency y req.providerAgency por separado para evitar que un placeholder en p.agency oculte una agencia válida en req
    const providerAgency = (p?.agency || '').trim();
    if (this.isValidAgencyOrName(providerAgency)) {
      return providerAgency;
    }

    const requestAgency = (req.providerAgency || '').trim();
    if (this.isValidAgencyOrName(requestAgency)) {
      return requestAgency;
    }

    // 2. Fallback a nombres de prestador solo si ninguna agencia candidata es válida
    const requestName = (req.providerName || '').trim();
    if (this.isValidAgencyOrName(requestName)) {
      return requestName;
    }

    const providerName = (p?.name || '').trim();
    if (this.isValidAgencyOrName(providerName)) {
      return providerName;
    }

    return providerAgency || requestAgency || 'Club de Experiencias';
  }

  getProposalResponsibleName(req: ExperienceProposalRequest): string {
    const p = this.getProposalProvider(req);
    const pName = (p?.name || '').trim();
    if (this.isValidAgencyOrName(pName)) {
      return pName;
    }

    const agency = this.getProposalAgencyName(req);
    const reqName = (req.providerName || '').trim();
    if (
      this.isValidAgencyOrName(reqName) &&
      reqName.toLowerCase() !== agency.toLowerCase()
    ) {
      return reqName;
    }

    const reqAgency = (req.providerAgency || '').trim();
    if (
      this.isValidAgencyOrName(reqAgency) &&
      reqAgency.toLowerCase() !== agency.toLowerCase()
    ) {
      return reqAgency;
    }

    const accountHolder = (p?.accountHolder || '').trim();
    if (this.isValidAgencyOrName(accountHolder)) {
      return accountHolder;
    }

    return (
      (this.isValidAgencyOrName(pName) && pName) ||
      (this.isValidAgencyOrName(reqName) && reqName) ||
      'Responsable de Agencia'
    );
  }

  getProposalProviderTier(req: ExperienceProposalRequest): 'EMERGENTE' | 'PLENO' | 'FUNDADOR' {
    const p = this.getProposalProvider(req);
    if (!p) {
      return 'EMERGENTE';
    }

    if (
      p.slug === 'club-de-experiencias' ||
      p.id === 'prov-club-oficial' ||
      p.agency?.toLowerCase().includes('club de experiencias')
    ) {
      return 'FUNDADOR';
    }

    if (p.tier === 'fundador') return 'FUNDADOR';
    if (p.tier === 'pleno') return 'PLENO';
    if (p.tier === 'emergente') return 'EMERGENTE';

    if (p.notes?.toLowerCase().includes('fundador')) {
      return 'FUNDADOR';
    }

    const count = this.experienceService
      .experiences()
      .filter(
        (e) =>
          (e.providerId === p.id || (Boolean(p.slug) && e.providerSlug === p.slug)) &&
          e.status === 'publicada',
      ).length;

    if (p.notes?.toLowerCase().includes('pleno') || count > 0 || p.verified) {
      return 'PLENO';
    }

    return 'EMERGENTE';
  }

  onImgError(event: Event): void {
    const target = event.target as HTMLImageElement;
    if (target && !target.src.includes('kayak-club-de-experiencias.jpg')) {
      target.src = '/assets/images/kayak-club-de-experiencias.jpg';
    }
  }

  isProvider(member: AdminMember): boolean {
    return this.store.isProviderEmail(member.email);
  }

  async approveExperience(id: string): Promise<void> {
    if (this.processingExperienceRequestId() === id) return;
    this.processingExperienceRequestId.set(id);
    try {
      const ok = await this.store.approveExperienceRequest(id);
      if (ok) {
        const current = this.selectedExperienceRequest();
        if (current && current.id === id) {
          this.selectedExperienceRequest.set({
            ...current,
            status: 'aprobada',
            reviewedAt: new Date().toISOString(),
          });
        }
        this.refreshAll();
        this.closeExperienceRequest();
      } else {
        alert('No se pudo aprobar la propuesta en el servidor. Por favor, reintentá.');
      }
    } catch (err) {
      console.error('[AdminDashboard] Error al aprobar propuesta de experiencia:', err);
    } finally {
      if (this.processingExperienceRequestId() === id) {
        this.processingExperienceRequestId.set(null);
      }
    }
  }

  getAdminRankingRoute(): string {
    const rawPath = this.router.url.split('?')[0].split('#')[0];
    const segments = rawPath.split('/').filter(Boolean);
    return segments[0] === 'admin' ? '/admin/ranking' : '/ranking';
  }

  getExperienceFicheRoute(expOrSlug?: string | { id?: string; slug?: string }): string {
    let slug = '';
    if (typeof expOrSlug === 'string') {
      const latest = this.experienceService.getExperienceBySlug(expOrSlug) ||
                     this.experienceService.getExperienceById(expOrSlug);
      slug = latest?.slug || expOrSlug;
    } else if (expOrSlug) {
      const latest = (expOrSlug.id ? this.experienceService.getExperienceById(expOrSlug.id) : null) ||
                     (expOrSlug.slug ? this.experienceService.getExperienceBySlug(expOrSlug.slug) : null);
      slug = latest?.slug || expOrSlug.slug || expOrSlug.id || '';
    }
    const rawPath = this.router.url.split('?')[0].split('#')[0];
    const segments = rawPath.split('/').filter(Boolean);
    const base = segments[0] === 'admin' ? '/admin/experiencias' : '/experiencias';
    return `${base}/${slug || ''}`;
  }

  getProviderFicheRoute(item: ProviderListItem): string {
    const rawPath = this.router.url.split('?')[0].split('#')[0];
    const segments = rawPath.split('/').filter(Boolean);
    const base = segments[0] === 'admin' ? '/admin/prestadores' : '/prestadores';
    const slug =
      item.slug ||
      (item.origin === 'application' ? item.id : slugify(item.agency || item.name || item.id));
    return `${base}/${slug}`;
  }

  async rejectExperience(id: string): Promise<void> {
    if (this.processingExperienceRequestId() === id) return;
    this.processingExperienceRequestId.set(id);
    try {
      const success = await this.store.rejectExperienceRequest(id);
      if (!success) {
        alert('No se pudo rechazar la propuesta en el servidor. Por favor, reintentá.');
        return;
      }
      const current = this.selectedExperienceRequest();
      if (current && current.id === id) {
        this.selectedExperienceRequest.set({
          ...current,
          status: 'rechazada',
          reviewedAt: new Date().toISOString(),
        });
      }
      this.refreshAll();
      this.closeExperienceRequest();
    } finally {
      if (this.processingExperienceRequestId() === id) {
        this.processingExperienceRequestId.set(null);
      }
    }
  }

  readonly isRefreshingExperiences = signal(false);

  async refreshExperiences(): Promise<void> {
    this.isRefreshingExperiences.set(true);
    try {
      await this.experienceService.reloadFromSupabase();
    } finally {
      this.isRefreshingExperiences.set(false);
    }
  }

  downloadExperiencesCsv(): void {
    exportExperiencesToCsv(
      this.webExperiences(),
      (exp) => this.isClub(exp),
      this.store.clubProfile().email || 'admin@experiencias.club',
    );
  }

  getProviderAvatar(p: ProviderUser, exps?: any[]): string | null {
    if (p.avatar && p.avatar.trim()) {
      return p.avatar.trim();
    }
    const slug = (p.slug || '').toLowerCase().trim();
    const email = (p.email || '').toLowerCase().trim();
    const agency = (p.agency || '').toLowerCase().trim();
    if (
      slug === 'club-de-experiencias' ||
      slug === 'club' ||
      email === 'contacto@clubexperiencias.com' ||
      agency.includes('club de experiencias')
    ) {
      return '/assets/images/kayak-video.png';
    }
    if (p.coverImage && p.coverImage.trim()) {
      return p.coverImage.trim();
    }
    const list = exps || this.webExperiences();
    const exp = list.find(
      (e) =>
        (p.id && (e.providerId === p.id || e.id === p.id)) ||
        (p.slug && (e.providerSlug === p.slug || e.slug === p.slug)) ||
        (p.email && e.providerEmail === p.email),
    );
    if (exp?.coverImage && exp.coverImage.trim()) {
      return exp.coverImage.trim();
    }
    return null;
  }

  getAdminDiscountsRoute(): string {
    const rawPath = this.router.url.split('?')[0].split('#')[0];
    const segments = rawPath.split('/').filter(Boolean);
    return segments[0] === 'admin' ? '/admin/descuentos' : '/descuentos';
  }

  getAdminPlenosRoute(): string {
    const rawPath = this.router.url.split('?')[0].split('#')[0];
    const segments = rawPath.split('/').filter(Boolean);
    return segments[0] === 'admin' ? '/admin/plenos' : '/plenos';
  }

  getAdminFundadoresRoute(): string {
    const rawPath = this.router.url.split('?')[0].split('#')[0];
    const segments = rawPath.split('/').filter(Boolean);
    return segments[0] === 'admin' ? '/admin/fundadores' : '/fundadores';
  }

  getDiscountExperienceTitle(disc: Discount): string {
    if (disc.experienceId) {
      const exp = this.webExperiences().find((e) => e.id === disc.experienceId);
      if (exp) return exp.title;
    }
    return disc.experienceSlug || 'Experiencia específica';
  }

  formatDiscountValidity(disc: Discount): string {
    if (!disc.startsAt && !disc.endsAt) return 'Permanente';
    if (disc.startsAt && disc.endsAt) {
      return `${disc.startsAt.split('T')[0]} al ${disc.endsAt.split('T')[0]}`;
    }
    if (disc.endsAt) {
      return `Hasta ${disc.endsAt.split('T')[0]}`;
    }
    return `Desde ${disc.startsAt!.split('T')[0]}`;
  }

  getPublicExperienceUrl(exp: { publicUrl?: string; slug?: string; detailRoute?: string }): string {
    return getPublicExperienceUrl(exp);
  }

  getSubmissionExperiencePublicUrl(sub: TransferSubmission): string {
    const list = this.webExperiences();
    let exp: Experience | undefined;
    if (sub.experienceId) {
      exp = list.find((e) => e.id === sub.experienceId || e.slug === sub.experienceId);
    }
    if (!exp && sub.experienceTitle) {
      const norm = sub.experienceTitle.trim().toLowerCase();
      exp = list.find((e) => e.title?.trim().toLowerCase() === norm);
    }
    if (exp) {
      return getPublicExperienceUrl(exp);
    }
    const slug = (sub.experienceId || sub.experienceTitle || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)+/g, '');
    return getPublicExperienceUrl({ slug });
  }

  getSubmissionProviderInfo(sub: TransferSubmission): { name: string; url: string } {
    const list = this.webExperiences();
    let exp: Experience | undefined;
    if (sub.experienceId) {
      exp = list.find((e) => e.id === sub.experienceId || e.slug === sub.experienceId);
    }
    if (!exp && sub.experienceTitle) {
      const norm = sub.experienceTitle.trim().toLowerCase();
      exp = list.find((e) => e.title?.trim().toLowerCase() === norm);
    }

    const club = this.store.clubProfile();
    const clubName = club.name || 'Club de Experiencias';
    const clubSlug = DEFAULT_CLUB_PROFILE.slug;

    if (!exp || isClubExperience(exp)) {
      return {
        name: clubName,
        url: getPublicProviderUrl(clubSlug),
      };
    }

    const provs = this.store.providerStore.providers();
    const matchedProv = provs.find(
      (p) =>
        (exp.providerId && p.id === exp.providerId) ||
        (exp.providerEmail && p.email?.toLowerCase() === exp.providerEmail.toLowerCase()) ||
        (exp.providerSlug && p.slug?.toLowerCase() === exp.providerSlug.toLowerCase()),
    );

    const name =
      matchedProv?.agency?.trim() ||
      matchedProv?.name?.trim() ||
      exp.providerAgency?.trim() ||
      exp.providerName?.trim() ||
      clubName;

    const slug =
      matchedProv?.slug ||
      exp.providerSlug ||
      name
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)+/g, '') ||
      clubSlug;

    return {
      name,
      url: getPublicProviderUrl(slug),
    };
  }
}
