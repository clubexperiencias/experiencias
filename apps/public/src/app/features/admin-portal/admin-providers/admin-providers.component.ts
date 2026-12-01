import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { filter } from 'rxjs';
import {
  AdminStoreService,
  AdminApplication,
  ApplicationStatus,
} from '../../../core/services/admin-store.service';
import { ProviderUser, slugify } from '../../../core/services/provider-store.service';
import { ExperienceService } from '../../../core/services/experience.service';
import { Experience } from '../../../core/models/experience.model';
import { FechaPipe, ArsPipe } from '../../../shared/pipes/format.pipes';
import { AdminApplicationModalComponent } from '../admin-application-modal/admin-application-modal.component';
import { NotificationService } from '../../../core/services/notification.service';
import { NewsletterService } from '../../../core/services/newsletter.service';
import {
  ProviderRatingService,
  ProviderRatingData,
} from '../../../core/services/provider-rating.service';

export type ProviderTab = 'todos' | 'aprobados' | 'baja' | 'rechazados' | 'postulantes';
export type ProviderSortOrder = 'ranking' | 'votos' | 'recientes' | 'antiguos' | 'nombre';

export interface ProviderVoteDetail {
  socioEmail: string;
  socioName: string;
  socioTier: string;
  socioPosition?: number | null;
  socioAvatar?: string;
  score: number;
  comment?: string;
  createdAt?: string;
}

export interface ProviderListItem {
  id: string;
  origin: 'official' | 'application';
  name: string;
  agency: string;
  rubro?: string;
  email: string;
  phone: string;
  categoryOrBio?: string;
  slug?: string;
  status: 'aprobado' | 'pendiente' | 'rechazado' | 'dado_de_baja';
  createdAt: string;
  rawApp?: AdminApplication;
  rawProvider?: ProviderUser;
  ratingScore?: number;
  ratingCount?: number;
}

const CLUB_PROVIDER_SLUGS = new Set(['club-de-experiencias', 'club']);
const CLUB_PROVIDER_EMAIL = 'admin@experiencias.club';
const CLUB_AVATAR_FALLBACK = '/assets/images/kayak-video.png';

@Component({
  selector: 'app-admin-providers',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    FormsModule,
    MatIconModule,
    FechaPipe,
    ArsPipe,
    AdminApplicationModalComponent,
  ],
  templateUrl: './admin-providers.component.html',
  styleUrl: './admin-providers.component.css',
})
export class AdminProvidersComponent implements OnInit {
  readonly store = inject(AdminStoreService);
  private readonly expService = inject(ExperienceService);
  private readonly ratingService = inject(ProviderRatingService);
  readonly notificationService = inject(NotificationService);
  private readonly newsletter = inject(NewsletterService, { optional: true });
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly searchQuery = signal<string>('');
  readonly activeTab = signal<ProviderTab>('todos');
  readonly selectedRubroFilter = signal<string>('todos');
  readonly selectedSortOrder = signal<ProviderSortOrder>('ranking');
  readonly selectedApplication = signal<AdminApplication | null>(null);
  readonly isUpdating = signal<boolean>(false);
  readonly sendingWelcomeEmails = signal<Set<string>>(new Set());

  // Votos detallados del prestador en modo ficha
  readonly providerVotes = signal<ProviderVoteDetail[]>([]);
  readonly isLoadingVotes = signal<boolean>(false);
  readonly votesError = signal<string | null>(null);
  readonly votesStatus = signal<'complete' | 'partial' | 'unavailable'>('complete');
  private currentVotesLoadToken = 0;

  // Modos de ruta
  readonly isRouteEditMode = signal<boolean>(false);
  readonly isRouteDetailMode = signal<boolean>(false);
  readonly notFound = signal<boolean>(false);
  readonly selectedProvider = signal<ProviderUser | null>(null);
  readonly currentUrl = signal<string>(this.router.url);

  // Señales del formulario de edición
  readonly editName = signal<string>('');
  readonly editAgency = signal<string>('');
  readonly editSlug = signal<string>('');
  readonly editEmail = signal<string>('');
  readonly editPhone = signal<string>('');
  readonly editBio = signal<string>('');
  readonly editWebsite = signal<string>('');
  readonly editSocialMedia = signal<string>('');
  readonly editCuitDni = signal<string>('');
  readonly editCbuAlias = signal<string>('');
  readonly editBankName = signal<string>('');
  readonly editAccountHolder = signal<string>('');
  readonly editStatus = signal<'aprobado' | 'pendiente' | 'dado_de_baja'>('aprobado');
  readonly saving = signal<boolean>(false);
  readonly providerToDelete = signal<ProviderListItem | ProviderUser | null>(null);
  readonly isDeletingProvider = signal<boolean>(false);
  readonly feedbackToast = signal<string | null>(null);

  constructor() {
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((ev) => {
        this.currentUrl.set(ev.urlAfterRedirects || ev.url);
        this.resolveRouteState();
      });

    this.destroyRef.onDestroy(() => {
      this.cancelPendingVoteLoads();
    });
  }

  private cancelPendingVoteLoads(): void {
    this.currentVotesLoadToken++;
    this.isLoadingVotes.set(false);
  }

  ngOnInit(): void {
    void this.store.loadAllApplications();
    void this.store.loadAllMembers();
    void this.resolveRouteState();
  }

  resetFilters(): void {
    this.searchQuery.set('');
    this.activeTab.set('todos');
    this.selectedRubroFilter.set('todos');
    this.selectedSortOrder.set('ranking');
  }

  private async resolveRouteState(): Promise<void> {
    const rawPath = this.currentUrl().split('?')[0].split('#')[0];
    const segments = rawPath.split('/').filter(Boolean);
    const prestIdx = segments.indexOf('prestadores');

    if (prestIdx === -1 || prestIdx === segments.length - 1) {
      // Ruta lista: /prestadores o /admin/prestadores
      this.cancelPendingVoteLoads();
      this.isRouteEditMode.set(false);
      this.isRouteDetailMode.set(false);
      this.notFound.set(false);
      this.selectedProvider.set(null);
      this.providerVotes.set([]);
      this.votesError.set(null);
      return;
    }

    const rawSlug = segments[prestIdx + 1];
    const slug = decodeURIComponent(rawSlug).trim();
    const isEdit = segments.includes('editar');

    let provider = this.lookupProvider(slug);
    if (!provider) {
      await Promise.allSettled([
        this.store.loadAllApplications(),
        this.store.loadAllMembers(),
        this.store.providerStore.loadProposalsFromSupabase(),
      ]);
      provider = this.lookupProvider(slug);
    }

    if (!provider) {
      this.cancelPendingVoteLoads();
      this.notFound.set(true);
      this.isRouteEditMode.set(false);
      this.isRouteDetailMode.set(false);
      this.selectedProvider.set(null);
      this.providerVotes.set([]);
      this.votesError.set(null);
      return;
    }

    this.notFound.set(false);
    this.selectedProvider.set(provider);

    if (isEdit) {
      this.cancelPendingVoteLoads();
      this.isRouteEditMode.set(true);
      this.isRouteDetailMode.set(false);
      this.providerVotes.set([]);
      this.votesError.set(null);
      this.populateEditForm(provider);
    } else {
      this.isRouteEditMode.set(false);
      this.isRouteDetailMode.set(true);
      void this.loadProviderVotes(provider);
    }
  }

  private lookupProvider(slug: string): ProviderUser | undefined {
    let provider = this.store.providerStore.getProviderBySlug(slug);
    if (provider) return provider;

    const cleanSlug = slug.toLowerCase().trim();
    const normalizedSlug = slug
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/(^-|-$)+/g, '');

    if (cleanSlug === 'club-de-experiencias' || cleanSlug === 'club' || normalizedSlug === 'club-de-experiencias') {
      const canonical =
        this.store.providerStore.getProviderBySlug('club-de-experiencias') ||
        this.store.providerStore.getProviderBySlug(cleanSlug) ||
        this.store.providerStore.getProviderBySlug(normalizedSlug) ||
        (() => {
          const allProviders = (
            typeof (this.store as any).allRegisteredProviders === 'function'
              ? (this.store as any).allRegisteredProviders()
              : this.store.providerStore.providers()
          ) as ProviderUser[];
          return allProviders.find(
            (p) =>
              (p.slug &&
                (p.slug.toLowerCase().trim() === 'club-de-experiencias' ||
                  p.slug.toLowerCase().trim() === cleanSlug ||
                  p.slug.toLowerCase().trim() === normalizedSlug)) ||
              (p.email && p.email.toLowerCase().trim() === 'admin@experiencias.club'),
          );
        })();

      if (canonical) return canonical;

      const club = this.store.clubProfile();
      return {
        id: 'prov-club',
        name: club.name || 'Club de Experiencias',
        agency: club.name || 'Club de Experiencias',
        email: club.email || 'admin@experiencias.club',
        phone: club.phone || '',
        slug: 'club-de-experiencias',
        bio: club.bio || 'Cuenta oficial del Club de Experiencias.',
        cuitDni: club.cuitDni || '',
        cbuAlias: club.cbuAlias || '',
        bankName: club.bankName || '',
        verified: true,
        status: 'aprobado',
        role: 'prestador',
        avatar: '/assets/images/kayak-video.png',
        joinedAt: '2024-01-01T00:00:00Z',
      };
    }

    provider =
      this.store.providerStore.getProviderBySlug(normalizedSlug) ||
      this.store.providerStore.getProviderById(slug) ||
      this.store.providerStore.getProviderById(cleanSlug) ||
      this.store.providerStore.getProviderByEmail(slug);

    if (provider) return provider;

    const allProviders = (
      typeof (this.store as any).allRegisteredProviders === 'function'
        ? (this.store as any).allRegisteredProviders()
        : this.store.providerStore.providers()
    ) as ProviderUser[];

    const foundInAll = allProviders.find(
      (p) =>
        (p.slug && (p.slug.toLowerCase().trim() === cleanSlug || p.slug.toLowerCase().trim() === normalizedSlug)) ||
        (p.id && (p.id.toLowerCase().trim() === cleanSlug || p.id.toLowerCase().trim() === normalizedSlug)) ||
        (p.email && p.email.toLowerCase().trim() === cleanSlug) ||
        (Boolean(p.name) && (slugify(p.name) === cleanSlug || slugify(p.name) === normalizedSlug)) ||
        (Boolean(p.agency) && (slugify(p.agency) === cleanSlug || slugify(p.agency) === normalizedSlug))
    );
    if (foundInAll) return foundInAll;

    const app = this.store.applications().find(
      (a: any) =>
        a.id.toLowerCase() === cleanSlug ||
        a.id.toLowerCase() === normalizedSlug ||
        (Boolean(a.fullName) && slugify(a.fullName) === cleanSlug) ||
        (Boolean(a.fullName) && slugify(a.fullName) === normalizedSlug) ||
        (Boolean(a.agency) && slugify(a.agency) === cleanSlug) ||
        (Boolean(a.agency) && slugify(a.agency) === normalizedSlug) ||
        (Boolean(a.category) && (a.category || '').toLowerCase() === cleanSlug) ||
        (Boolean(a.category) && slugify(a.category || '') === normalizedSlug),
    );

    if (app) {
      return {
        id: app.id,
        name: app.fullName || 'Postulante',
        agency: (app as any).agency || (app.category ? this.formatCategory(app.category) : 'Postulación de Prestador'),
        email: app.email,
        phone: app.phone || '',
        slug: app.id,
        bio: app.description || app.motivationLetter || '',
        cuitDni: app.cuitDni || '',
        cbuAlias: app.cbuAlias || '',
        bankName: app.bankName || '',
        verified: app.status === 'aprobado',
        status: app.status === 'aprobado' ? 'aprobado' : 'pendiente',
        role: 'prestador',
        joinedAt: app.createdAt,
      };
    }

    return undefined;
  }

  private populateEditForm(p: ProviderUser): void {
    this.editName.set(p.name || '');
    this.editAgency.set(p.agency || '');
    this.editSlug.set(p.slug || '');
    this.editEmail.set(p.email || '');
    this.editPhone.set(p.phone || '');
    this.editBio.set(p.bio || '');
    this.editWebsite.set(p.website || '');
    this.editSocialMedia.set(p.socialMedia || '');
    this.editCuitDni.set(p.cuitDni || '');
    this.editCbuAlias.set(p.cbuAlias || '');
    this.editBankName.set(p.bankName || '');
    this.editAccountHolder.set(p.accountHolder || p.name || '');
    this.editStatus.set(
      p.status === 'dado_de_baja' ? 'dado_de_baja' : p.status === 'pendiente' ? 'pendiente' : 'aprobado',
    );
  }

  onSlugChange(value: string): void {
    const clean = value
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/(^-|-$)+/g, '');
    this.editSlug.set(clean);
  }

  private parseProviderNotes(raw: string | undefined | null): {
    metadata: Record<string, any>;
    freeText: string;
  } {
    const trimmed = (raw || '').trim();
    if (!trimmed) {
      return { metadata: {}, freeText: '' };
    }
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const freeText = typeof parsed['text'] === 'string' ? parsed['text'] : '';
        return { metadata: parsed, freeText };
      }
      if (typeof parsed === 'string') {
        return { metadata: {}, freeText: parsed };
      }
      // null, arrays, numbers, booleans are treated as empty metadata with no free text
      return { metadata: {}, freeText: '' };
    } catch {
      // Non-JSON string is treated as free text
      return { metadata: {}, freeText: trimmed };
    }
  }

  private serializeProviderNotes(metadata: Record<string, any>, freeText: string): string {
    const copy: Record<string, any> = { ...metadata };
    if (freeText.trim()) {
      copy['text'] = freeText.trim();
    } else {
      delete copy['text'];
    }
    const keys = Object.keys(copy);
    if (keys.length === 0) {
      return '';
    }
    if (keys.length === 1 && typeof copy['text'] === 'string') {
      return copy['text'];
    }
    return JSON.stringify(copy);
  }

  isProviderBaja(prov: ProviderUser | null | undefined): boolean {
    if (!prov) return false;
    return prov.status === 'dado_de_baja' || prov.active === false;
  }

  async toggleProviderBajaStatus(prov: ProviderUser): Promise<void> {
    if (this.saving()) return;
    const isCurrentlyBaja = this.isProviderBaja(prov);

    this.saving.set(true);

    try {
      const cleanEmail = prov.email?.toLowerCase().trim();
      const cleanSlug = prov.slug?.toLowerCase().trim();
      const allExps = this.expService.experiences();
      const providerExps = allExps.filter((e: Experience) => {
        const eEmail = e.providerEmail?.toLowerCase().trim() || '';
        const eSlug = e.providerSlug?.toLowerCase().trim() || '';
        return (cleanEmail && eEmail === cleanEmail) || (cleanSlug && eSlug === cleanSlug);
      });

      const remoteNotes = await this.store.providerStore.loadProviderNotes(prov.email);
      const notesToUse = remoteNotes !== null ? remoteNotes : (prov.notes || '');
      const { metadata, freeText } = this.parseProviderNotes(notesToUse);
      const notesObj = metadata;

      if (!isCurrentlyBaja) {
        // DAR DE BAJA:
        // Pausar sus experiencias publicadas y registrar cuáles se pausaron por la baja
        const publishedExps = providerExps.filter((e: Experience) => e.status === 'publicada');
        const publishedIds = publishedExps.map((e: Experience) => e.id);

        notesObj['pausedByBajaExpIds'] = publishedIds;
        const updatedNotes = this.serializeProviderNotes(notesObj, freeText);

        const res = await this.store.providerStore.adminUpdateProvider(prov.email, {
          status: 'dado_de_baja',
          notes: updatedNotes,
        });

        if (!res.success) {
          this.showToast(res.message || 'Error al dar de baja al prestador.');
          return;
        }

        // Pausar cada experiencia publicada
        let pausedCount = 0;
        let hasPauseErrors = false;
        for (const exp of publishedExps) {
          try {
            await this.expService.updateExperience({ id: exp.id, status: 'oculta' });
            pausedCount++;
          } catch (expErr) {
            hasPauseErrors = true;
            console.warn(`[AdminProviders] Error al pausar experiencia ${exp.id}:`, expErr);
          }
        }

        if (hasPauseErrors) {
          this.showToast(
            `Prestador dado de baja. Se pausaron ${pausedCount} de ${publishedIds.length} experiencia(s); algunas no pudieron actualizarse.`,
          );
        } else {
          this.showToast(
            `Prestador dado de baja. Se pausaron ${pausedCount} experiencia(s) en el catálogo.`,
          );
        }
      } else {
        // HABILITAR:
        // Reactivar únicamente las experiencias que fueron pausadas al darlo de baja
        const hasExplicitBajaList = Array.isArray(notesObj['pausedByBajaExpIds']);
        const savedIds: string[] = hasExplicitBajaList ? notesObj['pausedByBajaExpIds'] : [];

        const toReactivate = hasExplicitBajaList
          ? providerExps.filter((e: Experience) => savedIds.includes(e.id) && e.status === 'oculta')
          : [];

        delete notesObj['pausedByBajaExpIds'];
        const updatedNotes = this.serializeProviderNotes(notesObj, freeText);

        const res = await this.store.providerStore.adminUpdateProvider(prov.email, {
          status: 'aprobado',
          notes: updatedNotes,
        });

        if (!res.success) {
          this.showToast(res.message || 'Error al habilitar al prestador.');
          return;
        }

        let reactivatedCount = 0;
        let hasReactivateErrors = false;
        for (const exp of toReactivate) {
          try {
            await this.expService.updateExperience({ id: exp.id, status: 'publicada' });
            reactivatedCount++;
          } catch (expErr) {
            hasReactivateErrors = true;
            console.warn(`[AdminProviders] Error al reactivar experiencia ${exp.id}:`, expErr);
          }
        }

        if (hasReactivateErrors) {
          this.showToast(
            `Prestador habilitado. Se reactivaron ${reactivatedCount} de ${toReactivate.length} experiencia(s); algunas no pudieron actualizarse.`,
          );
        } else if (!hasExplicitBajaList) {
          const hiddenCount = providerExps.filter((e: Experience) => e.status === 'oculta').length;
          if (hiddenCount > 0) {
            this.showToast(
              `Prestador habilitado con éxito. Sin historial de baja previa: ${hiddenCount} experiencia(s) ocultas se mantuvieron en pausa para revisión manual.`,
            );
          } else {
            this.showToast('Prestador habilitado con éxito.');
          }
        } else {
          this.showToast(
            `Prestador habilitado con éxito. Se reactivaron ${reactivatedCount} experiencia(s).`,
          );
        }
      }
    } catch (err: any) {
      console.error('[AdminProviders] Error en toggleProviderBajaStatus:', err);
      this.showToast('Ocurrió un error al actualizar el estado del prestador.');
    } finally {
      this.saving.set(false);
    }
  }

  async saveProviderChanges(): Promise<void> {
    const p = this.selectedProvider();
    if (!p) return;

    const name = this.editName().trim();
    if (!name || name.length < 3) {
      this.showToast('Por favor ingresá el nombre y apellido del responsable (mínimo 3 caracteres).');
      return;
    }

    const agency = this.editAgency().trim();
    if (!agency || agency.length < 2) {
      this.showToast('Por favor indicá el nombre de la agencia o emprendimiento.');
      return;
    }

    const slug = this.editSlug().trim().toLowerCase();
    if (!slug) {
      this.showToast('Por favor ingresá un slug válido para la URL pública.');
      return;
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      this.showToast('El slug solo puede contener letras minúsculas, números y guiones medios.');
      return;
    }

    const email = this.editEmail().trim().toLowerCase();
    const originalEmail = p.email.trim().toLowerCase();
    if (!email) {
      this.showToast('Por favor ingresá un correo electrónico.');
      return;
    }
    if (email !== originalEmail) {
      this.showToast('No se permite modificar el correo del prestador porque afectaría el inicio de sesión y la autenticación.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      this.showToast('Por favor ingresá un correo electrónico válido (ej: nombre@dominio.com).');
      return;
    }

    const phone = this.editPhone().trim();
    if (!phone) {
      this.showToast('Por favor indicá el teléfono o WhatsApp de contacto.');
      return;
    }
    const cleanPhoneDigits = phone.replace(/\D/g, '');
    if (cleanPhoneDigits.length < 6) {
      this.showToast('El número de teléfono debe contener al menos 6 dígitos numéricos.');
      return;
    }

    const cbu = this.editCbuAlias().trim();
    if (!cbu) {
      this.showToast('Por favor ingresá el CBU, CVU o Alias oficial para la liquidación.');
      return;
    }

    const cuit = this.editCuitDni().trim();
    if (!cuit) {
      this.showToast('Por favor ingresá el CUIT, CUIL o DNI del prestador.');
      return;
    }

    const bank = this.editBankName().trim();
    if (!bank) {
      this.showToast('Por favor indicá el banco o entidad financiera.');
      return;
    }

    const holder = this.editAccountHolder().trim() || name;

    const website = this.editWebsite().trim();
    if (website && !/^https?:\/\//i.test(website)) {
      this.showToast('El sitio web debe comenzar con http:// o https://');
      return;
    }

    const newStatus = this.editStatus();
    const oldStatus = p.status;

    this.saving.set(true);

    const remoteNotes = await this.store.providerStore.loadProviderNotes(p.email);
    const notesToUse = remoteNotes !== null ? remoteNotes : (p.notes || '');
    const { metadata, freeText } = this.parseProviderNotes(notesToUse);
    const notesObj = metadata;

    const cleanEmail = p.email?.toLowerCase().trim();
    const cleanSlug = p.slug?.toLowerCase().trim();
    const providerExps = this.expService.experiences().filter((e: Experience) => {
      const eEmail = e.providerEmail?.toLowerCase().trim() || '';
      const eSlug = e.providerSlug?.toLowerCase().trim() || '';
      return (cleanEmail && eEmail === cleanEmail) || (cleanSlug && eSlug === cleanSlug);
    });

    let expsToPause: Experience[] = [];
    let expsToReactivate: Experience[] = [];

    if (newStatus === 'dado_de_baja' && oldStatus !== 'dado_de_baja') {
      expsToPause = providerExps.filter((e: Experience) => e.status === 'publicada');
      notesObj['pausedByBajaExpIds'] = expsToPause.map((e: Experience) => e.id);
    } else if (newStatus === 'aprobado' && oldStatus === 'dado_de_baja') {
      const hasExplicitBajaList = Array.isArray(notesObj['pausedByBajaExpIds']);
      const savedIds: string[] = hasExplicitBajaList ? notesObj['pausedByBajaExpIds'] : [];
      expsToReactivate = hasExplicitBajaList
        ? providerExps.filter((e: Experience) => savedIds.includes(e.id) && e.status === 'oculta')
        : [];
      delete notesObj['pausedByBajaExpIds'];
    }

    const statusChangedToOrFromBaja =
      (newStatus === 'dado_de_baja' && oldStatus !== 'dado_de_baja') ||
      (newStatus === 'aprobado' && oldStatus === 'dado_de_baja');

    const updatePayload: Partial<ProviderUser> = {
      name,
      agency,
      slug,
      email: originalEmail,
      phone,
      bio: this.editBio().trim(),
      website,
      socialMedia: this.editSocialMedia().trim(),
      cuitDni: cuit,
      cbuAlias: cbu,
      bankName: bank,
      accountHolder: holder,
      status: newStatus,
    };

    if (statusChangedToOrFromBaja) {
      const newNotes = this.serializeProviderNotes(notesObj, freeText);
      const originalNotes = (notesToUse || '').trim();
      if (newNotes !== originalNotes) {
        updatePayload.notes = newNotes;
      }
    }

    const res = await this.store.providerStore.adminUpdateProvider(p.email, updatePayload);

    this.saving.set(false);

    if (res.success) {
      let expUpdateErrors = false;
      for (const exp of expsToPause) {
        try {
          await this.expService.updateExperience({ id: exp.id, status: 'oculta' });
        } catch (eErr) {
          expUpdateErrors = true;
          console.warn('[AdminProviders] Error pausando experiencia:', eErr);
        }
      }
      for (const exp of expsToReactivate) {
        try {
          await this.expService.updateExperience({ id: exp.id, status: 'publicada' });
        } catch (eErr) {
          expUpdateErrors = true;
          console.warn('[AdminProviders] Error reactivando experiencia:', eErr);
        }
      }

      if (expUpdateErrors) {
        this.showToast('Prestador guardado con éxito, pero algunas experiencias asociadas no pudieron actualizar su estado.');
      } else {
        this.showToast('¡Prestador guardado con éxito!');
      }
      void this.router.navigateByUrl(this.getDetailRoute({ ...p, slug }));
    } else {
      this.showToast(res.message || 'Error al guardar los cambios.');
    }
  }

  private showToast(msg: string): void {
    const cleanMsg = (msg || '')
      .replace(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}\u2600-\u27BF\uFE0F\s]+/u, '')
      .trim();
    this.feedbackToast.set(cleanMsg || msg);
    setTimeout(() => {
      this.feedbackToast.set(null);
    }, 4000);
  }

  readonly isAdminRoute = computed(() => {
    const rawPath = this.currentUrl().split('?')[0].split('#')[0];
    const segments = rawPath.split('/').filter(Boolean);
    return segments[0] === 'admin';
  });

  readonly backToListLink = computed(() => {
    return this.isAdminRoute() ? '/admin/prestadores' : '/prestadores';
  });

  getDetailRoute(item: ProviderListItem | ProviderUser): string {
    const slug =
      item.slug ||
      ('origin' in item && item.origin === 'application'
        ? item.id
        : slugify(item.agency || item.name || item.id));
    const base = this.isAdminRoute() ? '/admin/prestadores' : '/prestadores';
    return `${base}/${slug}`;
  }

  getEditRoute(item: ProviderListItem | ProviderUser): string {
    const slug =
      item.slug ||
      ('origin' in item && item.origin === 'application'
        ? item.id
        : slugify(item.agency || item.name || item.id));
    const base = this.isAdminRoute() ? '/admin/prestadores' : '/prestadores';
    return `${base}/${slug}/editar`;
  }

  hasProviderRecord(prov?: ProviderUser | null): boolean {
    if (!prov) return false;
    if (prov.slug && Boolean(this.store.providerStore.getProviderBySlug(prov.slug))) return true;
    if (prov.id && Boolean(this.store.providerStore.getProviderById(prov.id))) return true;
    if (prov.email && Boolean(this.store.providerStore.getProviderByEmail(prov.email))) return true;
    if (this.store.applications().some((a) => a.id === prov.id || a.email === prov.email)) return true;
    return false;
  }

  isClubProvider(prov?: ProviderUser | ProviderListItem | null): boolean {
    if (!prov) return false;
    const slug = (prov.slug || '').toLowerCase().trim();
    const email = (prov.email || '').toLowerCase().trim();
    return CLUB_PROVIDER_SLUGS.has(slug) || email === CLUB_PROVIDER_EMAIL;
  }

  getExperienceFicheRoute(expOrSlug?: string | { id?: string; slug?: string }): string {
    let slug = '';
    if (typeof expOrSlug === 'string') {
      const latest = this.expService.getExperienceBySlug(expOrSlug) ||
                     this.expService.getExperienceById(expOrSlug);
      slug = latest?.slug || expOrSlug;
    } else if (expOrSlug) {
      const latest = (expOrSlug.id ? this.expService.getExperienceById(expOrSlug.id) : null) ||
                     (expOrSlug.slug ? this.expService.getExperienceBySlug(expOrSlug.slug) : null);
      slug = latest?.slug || expOrSlug.slug || expOrSlug.id || '';
    }
    const base = this.isAdminRoute() ? '/admin/experiencias' : '/experiencias';
    return `${base}/${slug || ''}`;
  }

  readonly providerExperiencesList = computed<Experience[]>(() => {
    const p = this.selectedProvider();
    if (!p) return [];
    const pId = p.id;
    const pEmail = (p.email || '').toLowerCase().trim();
    const pSlug = (p.slug || '').toLowerCase().trim();
    return this.expService.experiences().filter(
      (e: Experience) =>
        e.providerId === pId ||
        (e.providerEmail && e.providerEmail.toLowerCase().trim() === pEmail) ||
        (e.providerSlug && e.providerSlug.toLowerCase().trim() === pSlug),
    );
  });

  readonly allProviders = computed<ProviderListItem[]>(() => {
    const list: ProviderListItem[] = [];
    const officialProviders = this.store.providerStore.providers();
    const seenEmails = new Set<string>();

    const applications = this.store.applications().filter((a) => a.type === 'prestador');

    for (const p of officialProviders) {
      const cleanEmail = p.email?.toLowerCase().trim() || '';
      if (!cleanEmail) continue;

      // Omitir si fue borrado lógicamente de la interfaz o marcado archivado
      if (
        this.store.providerStore.isProviderDeleted(p.id, cleanEmail) ||
        cleanEmail.startsWith('archived_') ||
        cleanEmail.startsWith('deleted_')
      ) {
        continue;
      }

      seenEmails.add(cleanEmail);
      const computedSlug = p.slug || slugify(p.agency || p.name || p.id || cleanEmail);
      const itemStatus: 'aprobado' | 'pendiente' | 'rechazado' | 'dado_de_baja' =
        p.status === 'dado_de_baja'
          ? 'dado_de_baja'
          : p.status === 'rechazado'
            ? 'rechazado'
            : p.status === 'pendiente'
              ? 'pendiente'
              : 'aprobado';

      const matchingApp = applications.find((a) => a.email?.toLowerCase().trim() === cleanEmail);
      const hasCategoryAgency = this.isCategoryIdentifier(p.agency);
      const rawCategory = matchingApp?.category || (hasCategoryAgency ? p.agency : '');
      const nonCategoryAppAgency =
        matchingApp?.agency && !this.isCategoryIdentifier(matchingApp.agency)
          ? matchingApp.agency
          : '';
      const displayAgency = hasCategoryAgency ? nonCategoryAppAgency : p.agency;

      const rating = this.ratingService.getRating(p);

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
        status: itemStatus,
        createdAt: p.joinedAt || '2024-01-01T00:00:00Z',
        rawProvider: p,
        ratingScore: rating.score,
        ratingCount: rating.count,
      });
    }

    for (const app of applications) {
      const cleanEmail = app.email?.toLowerCase().trim() || '';
      if (!cleanEmail || seenEmails.has(cleanEmail)) {
        continue;
      }

      // Omitir si fue borrado lógicamente de la interfaz o marcado archivado
      if (
        this.store.providerStore.isProviderDeleted(app.id, cleanEmail) ||
        cleanEmail.startsWith('archived_') ||
        cleanEmail.startsWith('deleted_')
      ) {
        continue;
      }

      seenEmails.add(cleanEmail);
      const appSlug = app.id;
      const hasCategoryAgency = this.isCategoryIdentifier(app.agency || app.description);
      const displayAgency = hasCategoryAgency ? '' : (app.agency || app.description || '');

      const rating = this.ratingService.getRating({
        slug: appSlug,
        id: app.id,
        email: app.email,
      });

      list.push({
        id: app.id,
        origin: 'application',
        name: app.fullName || 'Postulante',
        agency: displayAgency || '—',
        rubro: this.formatCategory(app.category),
        email: app.email,
        phone: app.phone || '—',
        categoryOrBio: app.description || app.motivationLetter,
        slug: appSlug,
        status:
          app.status === 'aprobado'
            ? 'aprobado'
            : app.status === 'rechazado'
              ? 'rechazado'
              : app.status === 'dado_de_baja'
                ? 'dado_de_baja'
                : 'pendiente',
        createdAt: app.createdAt,
        rawApp: app,
        ratingScore: rating.score,
        ratingCount: rating.count,
      });
    }

    return list;
  });

  readonly providerRatingData = computed<ProviderRatingData | null>(() => {
    const prov = this.selectedProvider();
    if (!prov) return null;
    return this.ratingService.getRating(prov);
  });

  readonly availableRubros = computed(() => {
    const list = this.allProviders();
    const map = new Map<string, number>();
    for (const p of list) {
      const rubro = (p.rubro || '').trim();
      if (rubro && rubro !== '—') {
        map.set(rubro, (map.get(rubro) || 0) + 1);
      }
    }
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  });

  readonly approvedProvidersCount = computed(
    () => this.allProviders().filter((p) => p.status === 'aprobado').length,
  );

  readonly bajaProvidersCount = computed(
    () => this.allProviders().filter((p) => p.status === 'dado_de_baja').length,
  );

  readonly rejectedProvidersCount = computed(
    () => this.allProviders().filter((p) => p.status === 'rechazado').length,
  );

  readonly applicantsCount = computed(
    () => this.allProviders().filter((p) => p.status === 'pendiente').length,
  );

  readonly officialProvidersCount = computed(
    () => this.allProviders().filter((p) => p.origin === 'official' && p.status === 'aprobado').length,
  );

  readonly pendingApplicationsCount = computed(
    () => this.allProviders().filter((p) => p.status === 'pendiente').length,
  );

  readonly allApplicationsCount = computed(
    () => this.allProviders().filter((p) => p.origin === 'application').length,
  );

  readonly totalExperiencesCount = computed(
    () => this.store.providerStore.experiences().length,
  );

  readonly totalEnrolled = computed(
    () => this.store.stats().totalEnrolled,
  );

  readonly confirmedRevenue = computed(
    () => this.store.stats().confirmedRevenue,
  );

  readonly filteredProviders = computed(() => {
    let list = this.allProviders();
    const tab = this.activeTab();
    const query = this.searchQuery().trim().toLowerCase();
    const rubroFilter = this.selectedRubroFilter();
    const sort = this.selectedSortOrder();

    // 1. Filtro por pestaña de estado
    if (tab === 'aprobados') {
      list = list.filter((p) => p.status === 'aprobado');
    } else if (tab === 'baja') {
      list = list.filter((p) => p.status === 'dado_de_baja');
    } else if (tab === 'rechazados') {
      list = list.filter((p) => p.status === 'rechazado');
    } else if (tab === 'postulantes') {
      list = list.filter((p) => p.status === 'pendiente');
    }

    // 2. Filtro por rubro
    if (rubroFilter && rubroFilter !== 'todos') {
      list = list.filter((p) => (p.rubro || '').toLowerCase() === rubroFilter.toLowerCase());
    }

    // 3. Filtro por texto de búsqueda
    if (query) {
      list = list.filter((p) => {
        const nameMatch = p.name.toLowerCase().includes(query);
        const agencyMatch = p.agency.toLowerCase().includes(query);
        const rubroMatch = (p.rubro || '').toLowerCase().includes(query);
        const emailMatch = p.email.toLowerCase().includes(query);
        const phoneMatch = p.phone.toLowerCase().includes(query);
        return nameMatch || agencyMatch || rubroMatch || emailMatch || phoneMatch;
      });
    }

    // 4. Ordenamiento configurable
    return [...list].sort((a, b) => {
      const aScore = a.ratingScore ?? 5.0;
      const bScore = b.ratingScore ?? 5.0;
      const aCount = a.ratingCount ?? 0;
      const bCount = b.ratingCount ?? 0;
      if (sort === 'ranking') {
        if (bScore !== aScore) return bScore - aScore;
        if (bCount !== aCount) return bCount - aCount;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      if (sort === 'votos') {
        if (bCount !== aCount) return bCount - aCount;
        if (bScore !== aScore) return bScore - aScore;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      if (sort === 'recientes') {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      if (sort === 'antiguos') {
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      }
      if (sort === 'nombre') {
        return a.name.localeCompare(b.name);
      }
      return 0;
    });
  });

  async loadProviderVotes(provider: ProviderUser): Promise<void> {
    const token = ++this.currentVotesLoadToken;
    this.isLoadingVotes.set(true);
    this.votesError.set(null);
    try {
      if (this.store.members().length === 0) {
        await this.store.loadAllMembers();
      }
      if (this.currentVotesLoadToken !== token) {
        return;
      }

      const res = await this.ratingService.getProviderVotes(provider);
      if (this.currentVotesLoadToken !== token) {
        return;
      }

      if (res.status === 'unavailable') {
        this.votesStatus.set('unavailable');
        this.votesError.set(res.error || 'No se pudieron cargar las valoraciones en este momento.');
        this.providerVotes.set([]);
        return;
      }

      this.votesStatus.set(res.status);
      this.votesError.set(null);

      const members = this.store.members();
      const enriched: ProviderVoteDetail[] = res.votes.map((v) => {
        const cleanEmail = v.socioEmail.toLowerCase().trim();
        const member = members.find((m) => m.email.toLowerCase().trim() === cleanEmail);
        return {
          socioEmail: v.socioEmail,
          socioName: member?.fullName || cleanEmail.split('@')[0],
          socioTier: member?.membershipTier || 'socio',
          socioPosition: member?.position,
          socioAvatar: member?.avatarUrl,
          score: v.score,
          comment: v.comment,
          createdAt: v.createdAt,
        };
      });
      this.providerVotes.set(enriched);
    } catch (err: any) {
      if (this.currentVotesLoadToken !== token) {
        return;
      }
      console.warn('[AdminProviders] Error cargando votos:', err);
      this.votesStatus.set('unavailable');
      this.votesError.set(err?.message || 'No se pudieron cargar las valoraciones en este momento.');
      this.providerVotes.set([]);
    } finally {
      if (this.currentVotesLoadToken === token) {
        this.isLoadingVotes.set(false);
      }
    }
  }

  retryLoadVotes(): void {
    const provider = this.selectedProvider();
    if (provider) {
      void this.loadProviderVotes(provider);
    }
  }

  getSocioTierLabel(tier?: string, position?: number | null): string {
    const posStr = position ? ` #${position}` : '';
    switch (tier) {
      case 'fundador':
        return `Socio Fundador${posStr}`;
      case 'activo':
        return 'Socio Pleno';
      case 'emergente':
        return 'Socio Emergente';
      case 'waitlist':
        return 'Lista de Espera';
      default:
        return 'Socio del Club';
    }
  }

  getStarsDisplay(score: number): string {
    const full = Math.min(5, Math.max(0, Math.round(score)));
    return '★'.repeat(full) + '☆'.repeat(5 - full);
  }

  getWhatsappLink(phone?: string, name?: string): string {
    const cleanDigits = (phone || '').replace(/\D/g, '');
    const cleanName = encodeURIComponent(name || 'Prestador');
    return `https://wa.me/${cleanDigits}?text=Hola%20${cleanName},%20nos%20comunicamos%20desde%20la%20administraci%C3%B3n%20de%20EXPERIENCIAS.CLUB`;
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

  openApplication(app: AdminApplication): void {
    this.selectedApplication.set(app);
  }

  closeApplication(): void {
    this.selectedApplication.set(null);
  }

  onApplicationStatusChanged(event: { application: AdminApplication; status: ApplicationStatus }): void {
    this.selectedApplication.set(event.application);
    this.store.providerStore.reloadFromStorage();
  }

  private readonly providerCoverByExperienceMap = computed(() => {
    const map = new Map<string, string>();
    const exps = this.store.providerStore.experiences();
    for (const exp of exps) {
      if (!exp.coverImage) continue;
      if (exp.providerId && !map.has(exp.providerId)) {
        map.set(exp.providerId, exp.coverImage);
      }
      if (exp.providerEmail) {
        const normEmail = exp.providerEmail.toLowerCase().trim();
        if (normEmail && !map.has(normEmail)) {
          map.set(normEmail, exp.coverImage);
        }
      }
      if (exp.providerSlug) {
        const normSlug = exp.providerSlug.toLowerCase().trim();
        if (normSlug && !map.has(normSlug)) {
          map.set(normSlug, exp.coverImage);
        }
      }
    }
    return map;
  });

  getProviderAvatar(prov?: ProviderUser | ProviderListItem | null): string | null {
    if (!prov) return null;
    const user: ProviderUser | undefined =
      'rawProvider' in prov && prov.rawProvider ? prov.rawProvider : (prov as ProviderUser);

    if (user.avatar && user.avatar.trim()) {
      return user.avatar.trim();
    }
    const slug = (user.slug || '').toLowerCase().trim();
    const email = (user.email || ('email' in prov ? prov.email : '') || '').toLowerCase().trim();
    if (CLUB_PROVIDER_SLUGS.has(slug) || email === CLUB_PROVIDER_EMAIL) {
      return CLUB_AVATAR_FALLBACK;
    }

    // 1. Vincular con foto de Google Auth (socios / members)
    if (email) {
      const member = this.store.members().find((m) => (m.email || '').toLowerCase().trim() === email);
      const memberAvatar = (member as any)?.avatarUrl || (member as any)?.avatar;
      if (memberAvatar && typeof memberAvatar === 'string' && memberAvatar.trim()) {
        return memberAvatar.trim();
      }
      const curMember = this.newsletter?.currentMember();
      const curAvatar = (curMember as any)?.avatarUrl || (curMember as any)?.avatar;
      if (
        curMember &&
        (curMember.email || '').toLowerCase().trim() === email &&
        curAvatar &&
        typeof curAvatar === 'string' &&
        curAvatar.trim()
      ) {
        return curAvatar.trim();
      }
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && key.startsWith('sb-') && key.endsWith('-auth-token')) {
              const raw = localStorage.getItem(key);
              if (raw) {
                const parsed = JSON.parse(raw);
                const authUser = parsed?.user;
                if (authUser && (authUser.email || '').toLowerCase().trim() === email) {
                  const metaAvatar =
                    authUser.user_metadata?.avatar_url || authUser.user_metadata?.picture;
                  if (metaAvatar && typeof metaAvatar === 'string' && metaAvatar.trim()) {
                    return metaAvatar.trim();
                  }
                }
              }
            }
          }
        }
      } catch {
        // ignore
      }
    }

    if (user.coverImage && user.coverImage.trim()) {
      return user.coverImage.trim();
    }
    const coverMap = this.providerCoverByExperienceMap();
    if (user.id && coverMap.has(user.id)) {
      return coverMap.get(user.id)!;
    }
    if (email && coverMap.has(email)) {
      return coverMap.get(email)!;
    }
    if (slug && coverMap.has(slug)) {
      return coverMap.get(slug)!;
    }
    return null;
  }

  openDeleteProviderModal(p: ProviderListItem | ProviderUser): void {
    this.providerToDelete.set(p);
  }

  closeDeleteModal(): void {
    if (this.isDeletingProvider()) return;
    this.providerToDelete.set(null);
  }

  async confirmDeleteProvider(): Promise<void> {
    const prov = this.providerToDelete();
    if (!prov) return;

    this.isDeletingProvider.set(true);
    try {
      await this.store.providerStore.deleteProvider(prov);
      const email = (prov.email || '').toLowerCase().trim();
      if (email) {
        this.store.removeApplicationByEmail(email);
      }

      this.showToast(
        `El prestador "${prov.name || ('agency' in prov ? prov.agency : '')}" fue removido de la interfaz.`,
      );
      this.providerToDelete.set(null);

      if (this.isRouteDetailMode() || this.isRouteEditMode()) {
        this.router.navigateByUrl(this.isAdminRoute() ? '/admin/prestadores' : '/prestadores');
      }
    } catch (err) {
      console.error('[AdminProviders] Error al eliminar prestador:', err);
      this.showToast('Ocurrió un error al remover al prestador.');
    } finally {
      this.isDeletingProvider.set(false);
    }
  }

  getPublicProviderUrl(slug?: string | null): string {
    const cleanSlug = encodeURIComponent((slug || '').trim());
    if (typeof window !== 'undefined' && window.location) {
      const origin = window.location.origin;
      if (origin.includes('localhost') || origin.includes('127.0.0.1')) {
        return `${origin}/prestadores/${cleanSlug}`;
      }
    }
    return `https://experiencias.club/prestadores/${cleanSlug}`;
  }

  async approve(app: AdminApplication): Promise<void> {
    this.isUpdating.set(true);
    const ok = await this.store.updateApplicationStatus(app.id, 'prestador', 'aprobado');
    this.isUpdating.set(false);
    if (ok) {
      this.closeApplication();
      this.store.providerStore.reloadFromStorage();
    }
  }

  async reject(app: AdminApplication): Promise<void> {
    this.isUpdating.set(true);
    const ok = await this.store.updateApplicationStatus(app.id, 'prestador', 'rechazado');
    this.isUpdating.set(false);
    if (ok) {
      this.closeApplication();
    }
  }

  async resendWelcomeEmail(prov: ProviderListItem | ProviderUser): Promise<void> {
    const email = (prov.email || '').trim().toLowerCase();
    if (!email) {
      this.showToast('El prestador no posee un correo electrónico válido.');
      return;
    }
    this.sendingWelcomeEmails.update((s) => new Set(s).add(email));
    try {
      const targetName =
        prov.name ||
        ('accountHolder' in prov ? prov.accountHolder : '') ||
        ('agency' in prov ? prov.agency : '') ||
        '';
      const res = await this.notificationService.notifyProviderApproved({
        fullName: targetName,
        email,
      });
      if (res.success && !res.simulated) {
        this.showToast(`¡Correo de bienvenida enviado exitosamente a ${email}!`);
      } else if (res.simulated) {
        this.showToast(
          `Envío simulado: ${res.error || 'RESEND_API_KEY no configurada en el servidor. No se entregó el correo.'}`,
        );
      } else {
        this.showToast(
          `No se pudo enviar el correo: ${res.error || 'Verifique la conexión o configuración de Resend en el servidor.'}`,
        );
      }
    } catch (err: any) {
      this.showToast(`Error al enviar correo: ${err?.message || err}`);
    } finally {
      this.sendingWelcomeEmails.update((s) => {
        const next = new Set(s);
        next.delete(email);
        return next;
      });
    }
  }
}
