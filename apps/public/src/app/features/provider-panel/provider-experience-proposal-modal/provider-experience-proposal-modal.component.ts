import {
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  ViewChild,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { ProviderStoreService } from '../../../core/services/provider-store.service';
import { StorageService } from '../../../core/services/storage.service';
import { NotificationService } from '../../../core/services/notification.service';
import { SUPABASE_CLIENT, isSupabaseConfigured } from '../../../core/supabase/supabase.client';
import { FechaPipe } from '../../../shared/pipes/format.pipes';
import {
  combineDateAndTime,
  getLocalTodayIso,
  isValidDateOrDateTimeKey,
} from '../../../shared/utils/date.util';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ProviderUser } from '../../../core/models/bank-transfer.model';
import { ALTITUDE_OPTIONS, EXPERIENCE_CATEGORY_OPTIONS, EXPERIENCE_DURATION_OPTIONS, ExperienceAlbumPhoto } from '../../../core/models/experience.model';
import { AdminStoreService } from '../../../core/services/admin-store.service';
import {
  PersistedMediaDraft,
  PersistedMediaFile,
  blobToFile,
  clearMediaDraftFromDb,
  loadMediaDraftFromDb,
  saveMediaDraftToDb,
} from '../../../shared/utils/media-draft-db.util';

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('No se pudo convertir el archivo a Base64'));
      }
    };
    reader.onerror = (e) => reject(e);
    reader.readAsDataURL(file);
  });
}

const DEFAULT_REQ_FORM = {
  title: '',
  kicker: 'EXPERIENCIA',
  subheading: '',
  category: 'expediciones',
  region: '',
  difficulty: 'Ninguna',
  duration: '4 horas (Media jornada)',
  altitude: '',
  capacity: 12,
  season: 'Todo el año',
  dates: 'A coordinar',
  priceArs: 65000,
  priceUsd: 46,
  promosAndPricing: '',
  itinerary: '',
  meetingPoint: '',
  meetingPointUrl: '',
  includedServices: '',
  participantRequirements: '',
  notes: '',
  cbuAlias: '',
  bankName: '',
  accountHolder: '',
  cuitDni: '',
};

@Component({
  selector: 'app-provider-experience-proposal-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, MatIconModule, RouterLink, FechaPipe],
  templateUrl: './provider-experience-proposal-modal.component.html',
  styleUrl: './provider-experience-proposal-modal.component.css',
})
export class ProviderExperienceProposalModalComponent {
  private readonly store = inject(ProviderStoreService);
  private readonly storageService = inject(StorageService);
  private readonly notificationService = inject(NotificationService);
  private readonly supabase = inject(SUPABASE_CLIENT);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly adminStore = inject(AdminStoreService);

  readonly isMpConnected = computed(() => Boolean(this.store.currentProvider()?.mpConnected));
  readonly mpCollectorId = computed(() => this.store.currentProvider()?.mpCollectorId || '');
  readonly isConnectingMp = signal<boolean>(false);
  readonly isDisconnectingMp = signal<boolean>(false);
  readonly mpToast = signal<string | null>(null);
  readonly mpError = signal<string | null>(null);

  readonly backLink = computed(() => {
    const isPanel =
      typeof window !== 'undefined' && window.location.pathname.includes('/prestadores/panel');
    return isPanel ? '/prestadores/panel/experiencias' : '/experiencias';
  });

  readonly dashboardLink = computed(() => {
    const isPanel =
      typeof window !== 'undefined' && window.location.pathname.includes('/prestadores/panel');
    return isPanel ? '/prestadores/panel/dashboard' : '/dashboard';
  });

  readonly isOpen = input<boolean>(true);
  readonly closeModal = output<void>();
  readonly submitted = output<void>();

  @ViewChild('modalDialog') modalDialog?: ElementRef<HTMLElement>;
  private previousActiveElement: HTMLElement | null = null;

  private readonly destroyRef = inject(DestroyRef);
  private mediaDraftVersion = 0;

  static readonly DRAFT_STORAGE_KEY = 'experiencias_provider_proposal_draft';
  static readonly MEDIA_STORAGE_KEY = 'experiencias_provider_proposal_media';
  readonly hasDraft = signal<boolean>(false);

  constructor() {
    this.loadDraft();

    if (typeof window !== 'undefined') {
      const onFocus = () => {
        if (this.isOpen()) {
          void this.store.restoreSupabaseSession(true);
        }
      };
      const onMessage = (event: MessageEvent) => {
        if (event.origin !== window.location.origin) return;
        if (event.data?.type === 'MP_OAUTH_CONNECTED') {
          this.mpToast.set('¡Tu cuenta de Mercado Pago fue vinculada exitosamente!');
          void this.store.restoreSupabaseSession(true);
        } else if (event.data?.type === 'MP_OAUTH_ERROR') {
          this.mpError.set(
            'No se pudo vincular la cuenta de Mercado Pago. Podés intentarlo nuevamente.',
          );
          setTimeout(() => this.mpError.set(null), 6000);
        }
      };
      window.addEventListener('focus', onFocus);
      window.addEventListener('message', onMessage);
      this.destroyRef.onDestroy(() => {
        window.removeEventListener('focus', onFocus);
        window.removeEventListener('message', onMessage);
      });
    }

    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      if (params.get('mp_connected') === 'true') {
        if (
          typeof window !== 'undefined' &&
          window.opener &&
          !window.opener.closed &&
          window.opener !== window
        ) {
          try {
            window.opener.postMessage({ type: 'MP_OAUTH_CONNECTED' }, window.location.origin);
            window.close();
            return;
          } catch {
            // Si el navegador bloquea window.close, continuamos normalmente en esta pestaña
          }
        }
        this.mpToast.set('¡Tu cuenta de Mercado Pago fue vinculada exitosamente!');
        void this.store.restoreSupabaseSession(true);
        void this.restoreMediaDraft();
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { mp_connected: null, collector_id: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      } else if (params.get('mp_error')) {
        if (
          typeof window !== 'undefined' &&
          window.opener &&
          !window.opener.closed &&
          window.opener !== window
        ) {
          try {
            window.opener.postMessage({ type: 'MP_OAUTH_ERROR' }, window.location.origin);
            window.close();
            return;
          } catch {
            // Continuar en esta pestaña
          }
        }
        this.mpError.set(
          'No se pudo vincular la cuenta de Mercado Pago. Podés intentarlo nuevamente.',
        );
        void this.restoreMediaDraft();
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { mp_error: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
        setTimeout(() => this.mpError.set(null), 6000);
      }
    });

    effect(() => {
      const prov = this.store.currentProvider();
      if (prov) {
        if (!this.reqForm.cbuAlias?.trim()) this.reqForm.cbuAlias = prov.cbuAlias || '';
        if (!this.reqForm.bankName?.trim()) this.reqForm.bankName = prov.bankName || '';
        if (!this.reqForm.accountHolder?.trim()) this.reqForm.accountHolder = prov.name || '';
        if (!this.reqForm.cuitDni?.trim()) this.reqForm.cuitDni = prov.cuitDni || '';
      }
    });
    effect(() => {
      if (this.isOpen()) {
        if (typeof document !== 'undefined') {
          this.previousActiveElement = document.activeElement as HTMLElement | null;
        }
        untracked(() => {
          this.loadDraft();
        });
        setTimeout(() => {
          this.focusInitialElement();
        }, 0);
      }
    });

    effect(() => {
      const rate = this.usdExchangeRate();
      if (this.isOpen()) {
        untracked(() => {
          if (this.isUsdAutoCalc() && this.reqForm.priceArs) {
            this.reqForm.priceUsd = Math.round(
              (Number(this.reqForm.priceArs) || 0) / (rate || 1000),
            );
          }
        });
      }
    });
  }

  async connectMercadoPago(): Promise<void> {
    const p = this.store.currentProvider();
    if (!p) return;
    this.saveDraft();
    this.isConnectingMp.set(true);
    this.mpToast.set(null);
    this.mpError.set(null);

    try {
      const token = await this.store.getAuthToken();
      if (!token) {
        this.mpError.set('No se detectó una sesión activa de Google / Supabase. Por favor, iniciá sesión nuevamente desde el botón de Google en el portal.');
        setTimeout(() => this.mpError.set(null), 7000);
        return;
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };

      const returnUrl =
        typeof window !== 'undefined'
          ? window.location.pathname
          : '/prestadores/panel/experiencias/nueva';

      const res = await fetch('/api/mercadopago', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'get-oauth-url',
          authToken: token,
          providerId: p.id,
          returnUrl,
        }),
      });

      const data = await res.json();
      if (res.ok && data?.url) {
        if (typeof window !== 'undefined') {
          this.saveDraft();
          await this.persistMediaDraft();
          // Abrir en ventana emergente o nueva pestaña para mantener el formulario y medios intactos
          const authWindow = window.open(data.url, '_blank', 'width=650,height=750');
          if (!authWindow || authWindow.closed || typeof authWindow.closed === 'undefined') {
            window.location.href = data.url;
          } else {
            authWindow.focus();
            const pollTimer = setInterval(() => {
              if (authWindow.closed) {
                clearInterval(pollTimer);
                void this.store.restoreSupabaseSession(true);
              }
            }, 1000);
          }
        }
      } else {
        this.mpError.set(
          data?.error || data?.message || 'No se pudo iniciar la autorización de Mercado Pago.',
        );
        setTimeout(() => this.mpError.set(null), 6000);
      }
    } catch (err: unknown) {
      this.mpError.set(
        err instanceof Error ? err.message : 'Error al conectar con el servicio de Mercado Pago.',
      );
      setTimeout(() => this.mpError.set(null), 6000);
    } finally {
      this.isConnectingMp.set(false);
    }
  }

  async disconnectMercadoPago(): Promise<void> {
    this.mpToast.set(null);
    this.mpError.set(null);
    this.isDisconnectingMp.set(true);
    try {
      const result = await this.store.disconnectMercadoPago();
      if (result.success) {
        this.mpToast.set('Cuenta de Mercado Pago desvinculada. Tus cobros volverán a operar únicamente por transferencia bancaria.');
        setTimeout(() => this.mpToast.set(null), 4500);
      } else {
        this.mpError.set(result.message || 'No se pudo desvincular la cuenta de Mercado Pago.');
        setTimeout(() => this.mpError.set(null), 6000);
      }
    } finally {
      this.isDisconnectingMp.set(false);
    }
  }

  private syncBankingWithProvider(): void {
    const prov = this.store.currentProvider();
    if (!prov) return;
    if (!this.reqForm.cbuAlias?.trim()) {
      this.reqForm.cbuAlias = prov.cbuAlias || '';
    }
    if (!this.reqForm.bankName?.trim()) {
      this.reqForm.bankName = prov.bankName || '';
    }
    if (!this.reqForm.accountHolder?.trim()) {
      this.reqForm.accountHolder = prov.name || '';
    }
    if (!this.reqForm.cuitDni?.trim()) {
      this.reqForm.cuitDni = prov.cuitDni || '';
    }
  }

  private getFocusableElements(): HTMLElement[] {
    if (!this.modalDialog?.nativeElement) return [];
    const selector =
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    return Array.from(this.modalDialog.nativeElement.querySelectorAll<HTMLElement>(selector));
  }

  private focusInitialElement(): void {
    const focusable = this.getFocusableElements();
    if (focusable.length > 0) {
      focusable[0].focus();
    } else {
      this.modalDialog?.nativeElement.focus();
    }
  }

  readonly requestSuccess = signal(false);
  readonly submittingRequest = signal(false);

  readonly coverImageFile = signal<File | null>(null);
  readonly coverImagePreview = signal<string | null>(null);
  readonly coverImageDataUrl = signal<string | null>(null);
  readonly finalSuccessCoverUrl = signal<string | null>(null);
  readonly coverImageError = signal<string | null>(null);

  readonly coverVideoFile = signal<File | null>(null);
  readonly coverVideoPreview = signal<string | null>(null);
  readonly coverVideoError = signal<string | null>(null);

  // Álbum de fotos: 2 destacadas y hasta 9 de galería común
  readonly featuredPhoto1File = signal<File | null>(null);
  readonly featuredPhoto1Preview = signal<string | null>(null);
  readonly featuredPhoto1DataUrl = signal<string | null>(null);

  readonly featuredPhoto2File = signal<File | null>(null);
  readonly featuredPhoto2Preview = signal<string | null>(null);
  readonly featuredPhoto2DataUrl = signal<string | null>(null);

  readonly galleryPhotos = signal<
    { id: string; file?: File; previewUrl: string; dataUrl?: string; name: string }[]
  >([]);
  readonly galleryPhotoError = signal<string | null>(null);

  readonly featuredCount = computed(
    () => (this.featuredPhoto1Preview() ? 1 : 0) + (this.featuredPhoto2Preview() ? 1 : 0),
  );
  readonly galleryCount = computed(() => this.galleryPhotos().length);

  readonly meetingPointError = signal<string | null>(null);
  readonly formValidationError = signal<string | null>(null);

  // USD Rate and Calculation (gestionado centralmente por administración)
  readonly usdExchangeRate = computed(() => this.adminStore.usdExchangeRate() || 1000);
  readonly isUsdAutoCalc = signal<boolean>(true);

  // Scheduled Dates & Datepicker
  readonly todayIso = getLocalTodayIso();
  readonly isDateFlexible = signal<boolean>(true);
  readonly scheduledDates = signal<string[]>([]);
  readonly newScheduledDate = signal<string>('');
  readonly newScheduledTime = signal<string>('');
  readonly scheduledDateError = signal<string | null>(null);

  readonly Math = Math;

  reqForm = { ...DEFAULT_REQ_FORM };
  private successTimer: ReturnType<typeof setTimeout> | null = null;

  formatFileSize(bytes?: number): string {
    if (!bytes) return '0 KB';
    if (bytes < 1024 * 1024) {
      return (bytes / 1024).toFixed(1) + ' KB';
    }
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }

  isValidGoogleMapsUrl(url?: string): boolean {
    if (!url) return false;
    const trimmed = url.trim();
    if (!/^https?:\/\//i.test(trimmed)) return false;

    try {
      const parsed = new URL(trimmed);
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

  onMeetingPointChange(val: string): void {
    const trimmed = val ? val.trim() : '';
    if (!trimmed) {
      this.meetingPointError.set(null);
      this.saveDraft();
      return;
    }
    if (!this.isValidGoogleMapsUrl(trimmed)) {
      this.meetingPointError.set(
        'Ingresá un enlace válido de Google Maps (ej. https://maps.app.goo.gl/... o https://www.google.com/maps/...).',
      );
    } else {
      this.meetingPointError.set(null);
    }
    this.saveDraft();
  }

  onCapacityInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input || input.value === null || input.value === undefined) return;
    const raw = String(input.value);
    if (raw.length > 3) {
      const truncated = raw.slice(0, 3);
      input.value = truncated;
      this.reqForm.capacity = Number(truncated);
      this.saveDraft();
    }
  }

  readonly altitudeOptions = ALTITUDE_OPTIONS;

  isCustomAltitude(val: any): boolean {
    if (val === null || val === undefined || val === '') return false;
    const num = Number(val);
    if (isNaN(num)) return true;
    return !this.altitudeOptions.some((opt) => opt.value === num);
  }

  readonly categoryOptions = EXPERIENCE_CATEGORY_OPTIONS;
  readonly durationOptions = EXPERIENCE_DURATION_OPTIONS;

  isCustomCategory(val: string | null | undefined): boolean {
    if (!val) return false;
    return !this.categoryOptions.some((opt) => opt.value === val);
  }

  isCustomDuration(val: string | null | undefined): boolean {
    if (!val) return false;
    return !this.durationOptions.includes(val);
  }

  normalizeDuration(val: string | null | undefined): string {
    if (!val) return '';
    const trimmed = val.trim();
    if (trimmed === '1 a 2 horas (Paseo express)') {
      return '1 a 2 horas';
    }
    return trimmed;
  }

  normalizeDifficulty(val: string | null | undefined): string {
    if (!val) return '';
    const trimmed = val.trim();
    if (trimmed === 'Baja (Sin experiencia previa)') {
      return 'Baja';
    }
    return trimmed;
  }

  onAltitudeInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input || input.value === null || input.value === undefined) return;
    const digitsOnly = String(input.value).replace(/\D/g, '');
    const truncated = digitsOnly.slice(0, 4);
    if (input.value !== truncated) {
      input.value = truncated;
    }
    this.reqForm.altitude = truncated;
    this.saveDraft();
  }

  getFormProgress(): number {
    let score = 0;
    const total = 9;
    if (this.reqForm.title?.trim()) score++;
    if (this.reqForm.region?.trim()) score++;
    if (this.reqForm.subheading?.trim()) score++;
    if (this.coverImageFile() || this.coverImagePreview()) score++;
    if (this.reqForm.difficulty?.trim() && this.reqForm.duration?.trim()) score++;
    if (this.reqForm.priceArs && this.reqForm.priceArs > 0) score++;
    if (this.reqForm.itinerary?.trim()) score++;
    if (this.reqForm.meetingPoint?.trim() && this.isValidGoogleMapsUrl(this.reqForm.meetingPointUrl)) score++;
    if (this.reqForm.cbuAlias?.trim() && this.reqForm.bankName?.trim()) score++;

    return Math.min(100, Math.round((score / total) * 100));
  }

  onCoverImageSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.handleCoverImageFile(file);
    input.value = '';
  }

  onCoverImageDrop(event: DragEvent): void {
    event.preventDefault();
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    this.handleCoverImageFile(file);
  }

  private handleCoverImageFile(file: File): void {
    if (!file.type.startsWith('image/')) {
      this.coverImageError.set('El archivo seleccionado debe ser una imagen (JPG, PNG, WEBP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      this.coverImageError.set('La imagen supera el límite máximo de 5 MB.');
      return;
    }
    this.coverImageError.set(null);
    if (this.coverImagePreview()) {
      URL.revokeObjectURL(this.coverImagePreview()!);
    }
    this.coverImageFile.set(file);
    this.coverImageDataUrl.set(null);
    const objectUrl = URL.createObjectURL(file);
    this.coverImagePreview.set(objectUrl);
    this.finalSuccessCoverUrl.set(objectUrl);
    this.saveDraft();
    void this.persistMediaDraft();

    // Also read as DataURL to guarantee bulletproof thumbnail display
    if (typeof FileReader !== 'undefined') {
      const reader = new FileReader();
      reader.onload = () => {
        if (this.coverImageFile() === file && typeof reader.result === 'string') {
          this.coverImageDataUrl.set(reader.result);
          this.finalSuccessCoverUrl.set(reader.result);
          this.saveDraft();
          void this.persistMediaDraft();
        }
      };
      reader.readAsDataURL(file);
    }
  }

  removeCoverImage(): void {
    if (this.coverImagePreview()) {
      URL.revokeObjectURL(this.coverImagePreview()!);
    }
    this.coverImageFile.set(null);
    this.coverImagePreview.set(null);
    this.coverImageDataUrl.set(null);
    this.finalSuccessCoverUrl.set(null);
    this.coverImageError.set(null);
    this.saveDraft();
    void this.persistMediaDraft();
  }

  onCoverVideoSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.handleCoverVideoFile(file);
    input.value = '';
  }

  onCoverVideoDrop(event: DragEvent): void {
    event.preventDefault();
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    this.handleCoverVideoFile(file);
  }

  private handleCoverVideoFile(file: File): void {
    if (!file.type.startsWith('video/')) {
      this.coverVideoError.set('El archivo seleccionado debe ser un video (MP4, MOV, WEBM).');
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      this.coverVideoError.set(
        'El video supera el límite de 50 MB. Podés incluir un enlace de Drive o YouTube en las notas si el archivo es más pesado.',
      );
      return;
    }
    this.coverVideoError.set(null);
    if (this.coverVideoPreview()) {
      URL.revokeObjectURL(this.coverVideoPreview()!);
    }
    this.coverVideoFile.set(file);
    this.coverVideoPreview.set(URL.createObjectURL(file));
    this.saveDraft();
    void this.persistMediaDraft();
  }

  removeCoverVideo(): void {
    if (this.coverVideoPreview()) {
      URL.revokeObjectURL(this.coverVideoPreview()!);
    }
    this.coverVideoFile.set(null);
    this.coverVideoPreview.set(null);
    this.coverVideoError.set(null);
    this.saveDraft();
    void this.persistMediaDraft();
  }

  onFeaturedPhotoSelected(event: Event, slot: 1 | 2): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.handleFeaturedPhotoFile(file, slot);
    input.value = '';
  }

  onFeaturedPhotoDrop(event: DragEvent, slot: 1 | 2): void {
    event.preventDefault();
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    this.handleFeaturedPhotoFile(file, slot);
  }

  private handleFeaturedPhotoFile(file: File, slot: 1 | 2): void {
    if (!file.type.startsWith('image/')) return;
    if (file.size > 5 * 1024 * 1024) return;

    const objectUrl = URL.createObjectURL(file);
    if (slot === 1) {
      if (this.featuredPhoto1Preview()) URL.revokeObjectURL(this.featuredPhoto1Preview()!);
      this.featuredPhoto1File.set(file);
      this.featuredPhoto1Preview.set(objectUrl);
      this.featuredPhoto1DataUrl.set(null);
    } else {
      if (this.featuredPhoto2Preview()) URL.revokeObjectURL(this.featuredPhoto2Preview()!);
      this.featuredPhoto2File.set(file);
      this.featuredPhoto2Preview.set(objectUrl);
      this.featuredPhoto2DataUrl.set(null);
    }
    this.saveDraft();
    void this.persistMediaDraft();

    if (typeof FileReader !== 'undefined') {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          if (slot === 1) {
            if (this.featuredPhoto1File() === file) {
              this.featuredPhoto1DataUrl.set(reader.result);
              this.saveDraft();
              void this.persistMediaDraft();
            }
          } else {
            if (this.featuredPhoto2File() === file) {
              this.featuredPhoto2DataUrl.set(reader.result);
              this.saveDraft();
              void this.persistMediaDraft();
            }
          }
        }
      };
      reader.readAsDataURL(file);
    }
  }

  removeFeaturedPhoto(slot: 1 | 2): void {
    if (slot === 1) {
      if (this.featuredPhoto1Preview()) URL.revokeObjectURL(this.featuredPhoto1Preview()!);
      this.featuredPhoto1File.set(null);
      this.featuredPhoto1Preview.set(null);
      this.featuredPhoto1DataUrl.set(null);
    } else {
      if (this.featuredPhoto2Preview()) URL.revokeObjectURL(this.featuredPhoto2Preview()!);
      this.featuredPhoto2File.set(null);
      this.featuredPhoto2Preview.set(null);
      this.featuredPhoto2DataUrl.set(null);
    }
    this.saveDraft();
    void this.persistMediaDraft();
  }

  onGalleryPhotosSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;
    this.addGalleryFiles(Array.from(input.files));
    input.value = '';
  }

  onGalleryPhotosDrop(event: DragEvent): void {
    event.preventDefault();
    if (!event.dataTransfer?.files || event.dataTransfer.files.length === 0) return;
    this.addGalleryFiles(Array.from(event.dataTransfer.files));
  }

  private addGalleryFiles(files: File[]): void {
    this.galleryPhotoError.set(null);
    const validImages = files.filter((f) => f.type.startsWith('image/'));
    if (validImages.length === 0) {
      this.galleryPhotoError.set('Solo se admiten archivos de imagen (JPG, PNG, WEBP).');
      return;
    }

    const currentCount = this.galleryPhotos().length;
    const availableSlots = 9 - currentCount;
    if (availableSlots <= 0) {
      this.galleryPhotoError.set('Ya alcanzaste el límite máximo de 9 fotos de galería común.');
      return;
    }

    const toProcess = validImages.slice(0, availableSlots);
    if (validImages.length > availableSlots) {
      this.galleryPhotoError.set(`Se agregaron ${availableSlots} fotos (límite de 9 alcanzado).`);
    }

    for (const file of toProcess) {
      if (file.size > 5 * 1024 * 1024) continue;
      const objectUrl = URL.createObjectURL(file);
      const id = `gal_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const newEntry = {
        id,
        file,
        previewUrl: objectUrl,
        name: file.name,
      };

      this.galleryPhotos.update((list) => [...list, newEntry]);

      if (typeof FileReader !== 'undefined') {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            this.galleryPhotos.update((list) =>
              list.map((item) => (item.id === id ? { ...item, dataUrl: reader.result as string } : item)),
            );
            this.saveDraft();
            void this.persistMediaDraft();
          }
        };
        reader.readAsDataURL(file);
      }
    }
    this.saveDraft();
    void this.persistMediaDraft();
  }

  removeGalleryPhoto(id: string): void {
    const found = this.galleryPhotos().find((p) => p.id === id);
    if (found?.previewUrl) {
      URL.revokeObjectURL(found.previewUrl);
    }
    this.galleryPhotos.update((list) => list.filter((p) => p.id !== id));
    this.galleryPhotoError.set(null);
    this.saveDraft();
    void this.persistMediaDraft();
  }

  onPriceArsChange(val: number): void {
    if (this.isUsdAutoCalc()) {
      const rate = this.usdExchangeRate() || 1000;
      this.reqForm.priceUsd = Math.round((Number(val) || 0) / rate);
    }
    this.formValidationError.set(null);
    this.saveDraft();
  }

  onExchangeRateChange(newRate: number): void {
    // La cotización del dólar es fijada por la administración desde el panel
    if (this.isUsdAutoCalc()) {
      const rate = this.usdExchangeRate() || 1000;
      this.reqForm.priceUsd = Math.round((Number(this.reqForm.priceArs) || 0) / rate);
    }
    this.saveDraft();
  }

  onManualUsdInput(): void {
    this.isUsdAutoCalc.set(false);
    this.saveDraft();
  }

  toggleUsdAutoCalc(): void {
    const next = !this.isUsdAutoCalc();
    this.isUsdAutoCalc.set(next);
    if (next) {
      const rate = this.usdExchangeRate() || 1000;
      this.reqForm.priceUsd = Math.round((Number(this.reqForm.priceArs) || 0) / rate);
    }
    this.saveDraft();
  }

  syncDatesForm(): void {
    const list = [...this.scheduledDates()];
    this.reqForm.dates = list.length > 0 ? list.join(', ') : 'A coordinar';
    this.formValidationError.set(null);
    this.saveDraft();
  }

  onScheduledDatePicked(val: string): void {
    this.newScheduledDate.set(val);
    this.scheduledDateError.set(null);
  }

  addScheduledDate(): void {
    const val = this.newScheduledDate();
    if (!val) return;
    if (val < this.todayIso) {
      this.scheduledDateError.set('La fecha debe ser futura.');
      return;
    }
    const slotKey = combineDateAndTime(val, this.newScheduledTime());
    if (this.scheduledDates().includes(slotKey)) {
      this.scheduledDateError.set('Esta fecha y horario ya están cargados.');
      return;
    }
    this.scheduledDates.update((dates) => [...dates, slotKey].sort());
    this.newScheduledDate.set('');
    this.newScheduledTime.set('');
    this.scheduledDateError.set(null);
    this.formValidationError.set(null);
    this.syncDatesForm();
  }

  removeScheduledDate(dateToRemove: string): void {
    this.scheduledDates.update((dates) => dates.filter((d) => d !== dateToRemove));
    this.syncDatesForm();
  }

  toggleFlexibleDates(checked: boolean): void {
    this.isDateFlexible.set(checked);
    this.syncDatesForm();
  }

  loadDraft(): void {
    if (typeof localStorage === 'undefined') {
      void this.restoreMediaDraft();
      return;
    }
    try {
      const raw = localStorage.getItem(ProviderExperienceProposalModalComponent.DRAFT_STORAGE_KEY);
      if (!raw) {
        this.hasDraft.set(false);
        void this.restoreMediaDraft();
        return;
      }
      const data = JSON.parse(raw);
      if (!data || typeof data !== 'object') {
        this.hasDraft.set(false);
        void this.restoreMediaDraft();
        return;
      }
      if (data.reqForm && typeof data.reqForm === 'object') {
        this.reqForm = {
          ...DEFAULT_REQ_FORM,
          ...data.reqForm,
        };
        if (this.reqForm.duration) {
          this.reqForm.duration = this.normalizeDuration(this.reqForm.duration);
        }
        if (this.reqForm.difficulty) {
          this.reqForm.difficulty = this.normalizeDifficulty(this.reqForm.difficulty);
        }
        // Borradores previos guardaban el link de Maps dentro de "meetingPoint"
        if (!this.reqForm.meetingPointUrl && this.isValidGoogleMapsUrl(this.reqForm.meetingPoint)) {
          this.reqForm.meetingPointUrl = this.reqForm.meetingPoint;
          this.reqForm.meetingPoint = '';
        }
        if (this.reqForm.altitude) {
          this.reqForm.altitude = String(this.reqForm.altitude).replace(/\D/g, '').slice(0, 4);
        }
      }
      this.syncBankingWithProvider();
      if (data.isUsdAutoCalc !== undefined) {
        this.isUsdAutoCalc.set(Boolean(data.isUsdAutoCalc));
      }
      const isAuto = untracked(() => this.isUsdAutoCalc());
      const rate = untracked(() => this.usdExchangeRate()) || 1000;
      if (isAuto && this.reqForm.priceArs) {
        this.reqForm.priceUsd = Math.round((Number(this.reqForm.priceArs) || 0) / rate);
      }
      if (this.reqForm.dates) {
        const parts = this.reqForm.dates.split(',').map((p: string) => p.trim());
        const hasCoord = parts.some((p: string) => p.toLowerCase().includes('coordinar'));
        this.isDateFlexible.set(hasCoord);
        const isoDates = Array.from(
          new Set(parts.filter((p: string) => isValidDateOrDateTimeKey(p))),
        ).sort();
        this.scheduledDates.set(isoDates);
      }
      if (data.coverImageDataUrl && typeof data.coverImageDataUrl === 'string') {
        this.coverImageDataUrl.set(data.coverImageDataUrl);
        this.coverImagePreview.set(data.coverImageDataUrl);
        this.finalSuccessCoverUrl.set(data.coverImageDataUrl);
      }
      void this.restoreMediaDraft();
      this.hasDraft.set(true);
    } catch (err) {
      console.warn('[ProposalModal] Error al cargar borrador:', err);
      this.hasDraft.set(false);
    }
  }

  private buildPersistedMediaFile(
    file: File | null,
    dataUrl: string | null,
    previewUrl: string | null,
    fallbackName: string,
  ): PersistedMediaFile | null {
    const safeDataUrl =
      dataUrl || (previewUrl && !previewUrl.startsWith('blob:') ? previewUrl : undefined);
    if (!file && !safeDataUrl) return null;
    return {
      blob: file || undefined,
      name: file?.name || fallbackName,
      type: file?.type || 'image/jpeg',
      lastModified: file?.lastModified || Date.now(),
      dataUrl: safeDataUrl,
    };
  }

  private async persistMediaDraft(): Promise<void> {
    try {
      const coverImage = this.buildPersistedMediaFile(
        this.coverImageFile(),
        this.coverImageDataUrl(),
        this.coverImagePreview(),
        'portada.jpg',
      );
      const coverVideo = this.buildPersistedMediaFile(
        this.coverVideoFile(),
        null,
        this.coverVideoPreview(),
        'video-portada.mp4',
      );
      const featuredPhoto1 = this.buildPersistedMediaFile(
        this.featuredPhoto1File(),
        this.featuredPhoto1DataUrl(),
        this.featuredPhoto1Preview(),
        'foto-destacada-1.jpg',
      );
      const featuredPhoto2 = this.buildPersistedMediaFile(
        this.featuredPhoto2File(),
        this.featuredPhoto2DataUrl(),
        this.featuredPhoto2Preview(),
        'foto-destacada-2.jpg',
      );
      const galleryPhotos = this.galleryPhotos()
        .map((p) => {
          const safeDataUrl =
            p.dataUrl || (!p.previewUrl.startsWith('blob:') ? p.previewUrl : undefined);
          return {
            id: p.id,
            name: p.name,
            blob: p.file || undefined,
            type: p.file?.type || 'image/jpeg',
            lastModified: p.file?.lastModified || Date.now(),
            dataUrl: safeDataUrl,
          };
        })
        .filter((p) => Boolean(p.blob || p.dataUrl));

      const hasAnyMedia = Boolean(
        coverImage || coverVideo || featuredPhoto1 || featuredPhoto2 || galleryPhotos.length > 0,
      );

      if (!hasAnyMedia) {
        await clearMediaDraftFromDb(ProviderExperienceProposalModalComponent.MEDIA_STORAGE_KEY);
        if (typeof sessionStorage !== 'undefined') {
          try {
            sessionStorage.removeItem(ProviderExperienceProposalModalComponent.MEDIA_STORAGE_KEY);
          } catch {
            // ignore
          }
        }
        return;
      }

      const dbPayload: PersistedMediaDraft = {
        coverImage,
        coverVideo,
        featuredPhoto1,
        featuredPhoto2,
        galleryPhotos,
        updatedAt: Date.now(),
      };

      const savedToDb = await saveMediaDraftToDb(
        ProviderExperienceProposalModalComponent.MEDIA_STORAGE_KEY,
        dbPayload,
      );

      // Fallback liviano a sessionStorage solo si IndexedDB no está disponible
      if (!savedToDb && typeof sessionStorage !== 'undefined') {
        try {
          const fallbackPayload = {
            coverImageDataUrl: coverImage?.dataUrl || null,
            featuredPhoto1DataUrl: featuredPhoto1?.dataUrl || null,
            featuredPhoto2DataUrl: featuredPhoto2?.dataUrl || null,
            galleryPhotos: galleryPhotos
              .filter((p) => p.dataUrl)
              .map((p) => ({ id: p.id, name: p.name, dataUrl: p.dataUrl })),
          };
          sessionStorage.setItem(
            ProviderExperienceProposalModalComponent.MEDIA_STORAGE_KEY,
            JSON.stringify(fallbackPayload),
          );
        } catch (err) {
          console.warn('[ProposalModal] No se pudieron persistir medios en sessionStorage:', err);
        }
      }
    } catch (err) {
      console.warn('[ProposalModal] No se pudieron persistir medios del borrador:', err);
    }
  }

  private async restoreMediaDraft(): Promise<void> {
    const versionAtStart = this.mediaDraftVersion;
    let restoredAny = false;

    try {
      const dbData = await loadMediaDraftFromDb(
        ProviderExperienceProposalModalComponent.MEDIA_STORAGE_KEY,
      );
      if (versionAtStart !== this.mediaDraftVersion) return;

      if (dbData) {
        if (dbData.coverImage && !this.coverImageFile() && !this.coverImagePreview()) {
          if (dbData.coverImage.blob) {
            const file = blobToFile(
              dbData.coverImage.blob,
              dbData.coverImage.name,
              dbData.coverImage.type,
              dbData.coverImage.lastModified,
            );
            const objUrl = URL.createObjectURL(file);
            this.coverImageFile.set(file);
            this.coverImagePreview.set(objUrl);
            this.finalSuccessCoverUrl.set(dbData.coverImage.dataUrl || objUrl);
            if (dbData.coverImage.dataUrl) {
              this.coverImageDataUrl.set(dbData.coverImage.dataUrl);
            }
            restoredAny = true;
          } else if (dbData.coverImage.dataUrl) {
            this.coverImageDataUrl.set(dbData.coverImage.dataUrl);
            this.coverImagePreview.set(dbData.coverImage.dataUrl);
            this.finalSuccessCoverUrl.set(dbData.coverImage.dataUrl);
            restoredAny = true;
          }
        }

        if (dbData.coverVideo && !this.coverVideoFile() && !this.coverVideoPreview()) {
          if (dbData.coverVideo.blob) {
            const file = blobToFile(
              dbData.coverVideo.blob,
              dbData.coverVideo.name,
              dbData.coverVideo.type,
              dbData.coverVideo.lastModified,
            );
            this.coverVideoFile.set(file);
            this.coverVideoPreview.set(URL.createObjectURL(file));
            restoredAny = true;
          }
        }

        if (dbData.featuredPhoto1 && !this.featuredPhoto1File() && !this.featuredPhoto1Preview()) {
          if (dbData.featuredPhoto1.blob) {
            const file = blobToFile(
              dbData.featuredPhoto1.blob,
              dbData.featuredPhoto1.name,
              dbData.featuredPhoto1.type,
              dbData.featuredPhoto1.lastModified,
            );
            this.featuredPhoto1File.set(file);
            this.featuredPhoto1Preview.set(URL.createObjectURL(file));
            if (dbData.featuredPhoto1.dataUrl) {
              this.featuredPhoto1DataUrl.set(dbData.featuredPhoto1.dataUrl);
            }
            restoredAny = true;
          } else if (dbData.featuredPhoto1.dataUrl) {
            this.featuredPhoto1DataUrl.set(dbData.featuredPhoto1.dataUrl);
            this.featuredPhoto1Preview.set(dbData.featuredPhoto1.dataUrl);
            restoredAny = true;
          }
        }

        if (dbData.featuredPhoto2 && !this.featuredPhoto2File() && !this.featuredPhoto2Preview()) {
          if (dbData.featuredPhoto2.blob) {
            const file = blobToFile(
              dbData.featuredPhoto2.blob,
              dbData.featuredPhoto2.name,
              dbData.featuredPhoto2.type,
              dbData.featuredPhoto2.lastModified,
            );
            this.featuredPhoto2File.set(file);
            this.featuredPhoto2Preview.set(URL.createObjectURL(file));
            if (dbData.featuredPhoto2.dataUrl) {
              this.featuredPhoto2DataUrl.set(dbData.featuredPhoto2.dataUrl);
            }
            restoredAny = true;
          } else if (dbData.featuredPhoto2.dataUrl) {
            this.featuredPhoto2DataUrl.set(dbData.featuredPhoto2.dataUrl);
            this.featuredPhoto2Preview.set(dbData.featuredPhoto2.dataUrl);
            restoredAny = true;
          }
        }

        if (Array.isArray(dbData.galleryPhotos) && this.galleryPhotos().length === 0) {
          const restored = dbData.galleryPhotos
            .map((p) => {
              const id = p.id || `gal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
              if (p.blob) {
                const file = blobToFile(p.blob, p.name || 'foto.jpg', p.type, p.lastModified);
                return {
                  id,
                  file,
                  previewUrl: URL.createObjectURL(file),
                  dataUrl: p.dataUrl,
                  name: p.name || file.name || 'foto.jpg',
                };
              }
              if (p.dataUrl) {
                return {
                  id,
                  previewUrl: p.dataUrl,
                  dataUrl: p.dataUrl,
                  name: p.name || 'foto.jpg',
                };
              }
              return null;
            })
            .filter((item): item is NonNullable<typeof item> => item !== null);
          if (restored.length > 0) {
            this.galleryPhotos.set(restored);
            restoredAny = true;
          }
        }

        if (restoredAny) {
          this.hasDraft.set(true);
          return;
        }
      }
    } catch (err) {
      console.warn('[ProposalModal] Error al restaurar medios desde IndexedDB:', err);
    }

    // Fallback a sessionStorage si existiera un borrador previo allí
    if (typeof sessionStorage === 'undefined' || versionAtStart !== this.mediaDraftVersion) return;
    try {
      const raw = sessionStorage.getItem(
        ProviderExperienceProposalModalComponent.MEDIA_STORAGE_KEY,
      );
      if (!raw) return;
      const data = JSON.parse(raw);
      if (data?.coverImageDataUrl && !this.coverImagePreview()) {
        this.coverImageDataUrl.set(data.coverImageDataUrl);
        this.coverImagePreview.set(data.coverImageDataUrl);
        this.finalSuccessCoverUrl.set(data.coverImageDataUrl);
        restoredAny = true;
      }
      if (data?.featuredPhoto1DataUrl && !this.featuredPhoto1Preview()) {
        this.featuredPhoto1DataUrl.set(data.featuredPhoto1DataUrl);
        this.featuredPhoto1Preview.set(data.featuredPhoto1DataUrl);
        restoredAny = true;
      }
      if (data?.featuredPhoto2DataUrl && !this.featuredPhoto2Preview()) {
        this.featuredPhoto2DataUrl.set(data.featuredPhoto2DataUrl);
        this.featuredPhoto2Preview.set(data.featuredPhoto2DataUrl);
        restoredAny = true;
      }
      if (Array.isArray(data?.galleryPhotos) && this.galleryPhotos().length === 0) {
        const restored = data.galleryPhotos.map((p: any) => ({
          id: p.id || `gal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          previewUrl: p.dataUrl,
          dataUrl: p.dataUrl,
          name: p.name || 'foto.jpg',
        }));
        this.galleryPhotos.set(restored);
        if (restored.length > 0) restoredAny = true;
      }
      if (restoredAny) {
        this.hasDraft.set(true);
      }
    } catch (err) {
      console.warn('[ProposalModal] Error al restaurar medios de sessionStorage:', err);
    }
  }

  saveDraft(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const hasMeaningfulContent = Boolean(
        this.reqForm.title?.trim() ||
        this.reqForm.subheading?.trim() ||
        this.reqForm.region?.trim() ||
        this.reqForm.altitude?.trim() ||
        this.reqForm.itinerary?.trim() ||
        this.reqForm.meetingPoint?.trim() ||
        this.reqForm.meetingPointUrl?.trim() ||
        this.reqForm.promosAndPricing?.trim() ||
        this.reqForm.includedServices?.trim() ||
        this.reqForm.participantRequirements?.trim() ||
        this.reqForm.notes?.trim() ||
        this.reqForm.cbuAlias?.trim() ||
        this.reqForm.bankName?.trim() ||
        this.reqForm.accountHolder?.trim() ||
        this.reqForm.cuitDni?.trim() ||
        this.scheduledDates().length > 0 ||
        this.coverImageDataUrl() ||
        this.coverImageFile() ||
        this.coverVideoFile() ||
        this.featuredPhoto1File() ||
        this.featuredPhoto2File() ||
        this.galleryPhotos().length > 0
      );

      if (!hasMeaningfulContent) {
        return;
      }

      // No guardamos base64 pesados en localStorage para evitar QuotaExceededError.
      // El texto y configuración se guardan en localStorage; las imágenes y videos en IndexedDB.
      const payload = {
        reqForm: this.reqForm,
        usdExchangeRate: this.usdExchangeRate(),
        isUsdAutoCalc: this.isUsdAutoCalc(),
        updatedAt: Date.now(),
      };

      try {
        localStorage.setItem(
          ProviderExperienceProposalModalComponent.DRAFT_STORAGE_KEY,
          JSON.stringify(payload),
        );
        this.hasDraft.set(true);
      } catch (err) {
        console.warn('[ProposalModal] Error guardando borrador en localStorage:', err);
      }
    } catch (err) {
      console.warn('[ProposalModal] Error al preparar guardado de borrador:', err);
    }
  }

  clearDraft(): void {
    this.mediaDraftVersion++;
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.removeItem(ProviderExperienceProposalModalComponent.DRAFT_STORAGE_KEY);
      } catch {
        // ignore
      }
    }
    if (typeof sessionStorage !== 'undefined') {
      try {
        sessionStorage.removeItem(ProviderExperienceProposalModalComponent.MEDIA_STORAGE_KEY);
      } catch {
        // ignore
      }
    }
    void clearMediaDraftFromDb(ProviderExperienceProposalModalComponent.MEDIA_STORAGE_KEY);
    this.hasDraft.set(false);
  }

  discardDraft(): void {
    this.reqForm = { ...DEFAULT_REQ_FORM };
    this.syncBankingWithProvider();
    this.scheduledDates.set([]);
    this.isDateFlexible.set(true);
    this.isUsdAutoCalc.set(true);
    this.formValidationError.set(null);
    this.meetingPointError.set(null);
    this.removeCoverImage();
    this.removeCoverVideo();
    this.removeFeaturedPhoto(1);
    this.removeFeaturedPhoto(2);
    for (const item of this.galleryPhotos()) {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    }
    this.galleryPhotos.set([]);
    this.galleryPhotoError.set(null);
    this.clearDraft();
  }

  onClose(): void {
    if (this.previousActiveElement && typeof this.previousActiveElement.focus === 'function') {
      this.previousActiveElement.focus();
    }
    if (this.successTimer) {
      clearTimeout(this.successTimer);
      this.successTimer = null;
    }
    // Only reset in-memory form if the request was successfully sent.
    // If user closed the modal without sending, the draft is kept in memory & localStorage.
    if (this.requestSuccess()) {
      this.reqForm = { ...DEFAULT_REQ_FORM };
      this.scheduledDates.set([]);
      this.isDateFlexible.set(true);
      this.isUsdAutoCalc.set(true);
      this.formValidationError.set(null);
      this.meetingPointError.set(null);
      this.removeCoverImage();
      this.removeCoverVideo();
      this.removeFeaturedPhoto(1);
      this.removeFeaturedPhoto(2);
      for (const item of this.galleryPhotos()) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      }
      this.galleryPhotos.set([]);
      this.galleryPhotoError.set(null);
    }
    this.requestSuccess.set(false);
    this.submittingRequest.set(false);
    this.closeModal.emit();
    this.router.navigate([this.backLink()]);
  }

  async submitRequestForm(form?: NgForm): Promise<void> {
    this.formValidationError.set(null);

    if (form) {
      form.control.markAllAsTouched();
    }

    const title = this.reqForm.title?.trim();
    const region = this.reqForm.region?.trim();
    const subheading = this.reqForm.subheading?.trim();
    const itinerary = this.reqForm.itinerary?.trim();
    const meetingPoint = this.reqForm.meetingPoint?.trim();
    const meetingPointUrl = this.reqForm.meetingPointUrl?.trim();
    const isMapsValid = this.isValidGoogleMapsUrl(meetingPointUrl);
    const priceArs = Number(this.reqForm.priceArs);
    const includedServices = this.reqForm.includedServices?.trim();
    const participantRequirements = this.reqForm.participantRequirements?.trim();
    const hasCoverImage = Boolean(this.coverImageFile() || this.coverImagePreview());
    const hasValidDates = true;

    const isInvalid = Boolean(
      (form && form.invalid) ||
      !title ||
      !region ||
      !subheading ||
      !itinerary ||
      !meetingPoint ||
      !meetingPointUrl ||
      !isMapsValid ||
      !Number.isFinite(priceArs) ||
      priceArs < 1 ||
      !hasCoverImage ||
      !hasValidDates
    );

    if (isInvalid) {
      if (!hasCoverImage) {
        this.coverImageError.set('La foto de portada es obligatoria para enviar la propuesta.');
      }
      if (!meetingPointUrl) {
        this.meetingPointError.set('Ingresá el enlace de Google Maps de la ubicación.');
      } else if (!isMapsValid) {
        this.meetingPointError.set(
          'Ingresá un enlace válido de Google Maps (maps.app.goo.gl o google.com/maps).',
        );
      }

      const missing: string[] = [];
      if (!title) missing.push('Título');
      if (!region) missing.push('Región');
      if (!subheading) missing.push('Bajada');
      if (!itinerary) missing.push('Itinerario');
      if (!meetingPoint) missing.push('Punto de encuentro');
      if (!meetingPointUrl || !isMapsValid) missing.push('Ubicación (link válido de Google Maps)');
      if (!Number.isFinite(priceArs) || priceArs < 1) missing.push('Arancel');
      if (!hasCoverImage) missing.push('Foto de Portada');
      if (!hasValidDates) missing.push('Fechas de Salida');

      this.formValidationError.set(
        missing.length > 0
          ? `Campos obligatorios incompletos: ${missing.join(', ')}. Por favor revisá los campos destacados arriba.`
          : 'Por favor completá todos los campos requeridos antes de enviar.'
      );

      if (typeof document !== 'undefined') {
        setTimeout(() => {
          const firstInvalid = document.querySelector(
            '.exp-modal-form input.ng-invalid, .exp-modal-form select.ng-invalid, .exp-modal-form textarea.ng-invalid, .media-dropzone.has-error'
          );
          if (firstInvalid) {
            firstInvalid.scrollIntoView({ behavior: 'smooth', block: 'center' });
            if (firstInvalid instanceof HTMLElement) {
              firstInvalid.focus();
            }
          } else if (!hasCoverImage) {
            document.querySelector('.media-dropzone')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }, 50);
      }
      return;
    }

    this.submittingRequest.set(true);

    // Obtener los datos reales del prestador autenticado
    const prov = this.store.currentProvider();
    let providerEmail = (prov?.email || '').trim().toLowerCase();
    let providerName = (prov?.name || '').trim();
    let providerAgency = (prov?.agency || '').trim();
    let providerPhone = (prov?.phone || '').trim();
    let providerId = (prov?.id || '').trim();

    if (!providerEmail && isSupabaseConfigured()) {
      try {
        const { data: userData } = await this.supabase.auth.getUser();
        const u = userData?.user;
        if (u?.email) {
          providerEmail = u.email.trim().toLowerCase();
          const meta = u.user_metadata || {};
          providerName = providerName || meta['full_name'] || meta['name'] || providerEmail;
          providerId = providerId || `provider-${providerEmail.replace(/[^a-z0-9]+/g, '-')}`;
        }
      } catch {
        // ignore
      }
    }

    if (!providerEmail) {
      providerEmail = 'prestador@experiencias.club';
      providerName = providerName || 'Prestador del Club';
      providerId = providerId || 'provider-anon';
    }

    let coverImageUrl = '';
    const coverFile = this.coverImageFile();

    if (coverFile) {
      try {
        const uploadRes = await this.storageService.uploadFile(coverFile, 'PROPOSAL');
        if (uploadRes?.url) {
          coverImageUrl = uploadRes.url;
        }
      } catch (err) {
        console.warn('[ProposalModal] Aviso al subir imagen de portada a storage, usando fallback:', err);
      }
      if (!coverImageUrl) {
        coverImageUrl =
          (this.coverImageFile() === coverFile ? this.coverImageDataUrl() : null) ||
          (await fileToDataUrl(coverFile).catch(() => '')) ||
          '';
      }
    }
    if (!coverImageUrl) {
      if (!coverFile && this.coverImageDataUrl()) {
        coverImageUrl = this.coverImageDataUrl()!;
      } else if (this.coverImagePreview()) {
        const prev = this.coverImagePreview()!;
        if (!prev.startsWith('blob:')) {
          coverImageUrl = prev;
        }
      }
    }
    if (!coverImageUrl) {
      coverImageUrl = '/assets/images/kayak-club-de-experiencias.jpg';
    }

    this.finalSuccessCoverUrl.set(coverImageUrl || this.coverImagePreview());

    let coverVideoUrl: string | undefined = undefined;
    const videoFile = this.coverVideoFile();
    if (videoFile) {
      try {
        const uploadRes = await this.storageService.uploadFile(videoFile, 'VIDEO');
        if (uploadRes?.url) {
          coverVideoUrl = uploadRes.url;
        }
      } catch (err) {
        console.warn('[ProposalModal] No se pudo subir video a storage:', err);
      }
    }

    let priceUsd: number;
    if (this.isUsdAutoCalc()) {
      const rate = this.usdExchangeRate() || 1000;
      priceUsd = Math.round(priceArs / rate);
      this.reqForm.priceUsd = priceUsd;
    } else {
      const manualUsd = Number(this.reqForm.priceUsd);
      if (Number.isFinite(manualUsd) && manualUsd > 0) {
        priceUsd = manualUsd;
      } else {
        const rate = this.usdExchangeRate() || 1000;
        priceUsd = Math.round(priceArs / rate);
        this.reqForm.priceUsd = priceUsd;
      }
    }

    const cbuAlias = this.reqForm.cbuAlias?.trim() || '';
    const bankName = this.reqForm.bankName?.trim() || '';
    const accountHolder = this.reqForm.accountHolder?.trim() || '';
    const cuitDni = this.reqForm.cuitDni?.trim() || '';

    // Sincronizar datos bancarios con el perfil del prestador
    const currentProv = this.store.currentProvider();
    const profileUpdates: Partial<ProviderUser> = {};

    if (cbuAlias && cbuAlias !== (currentProv?.cbuAlias || '')) {
      profileUpdates.cbuAlias = cbuAlias;
    }
    if (bankName && bankName !== (currentProv?.bankName || '')) {
      profileUpdates.bankName = bankName;
    }
    if (accountHolder && accountHolder !== (currentProv?.name || '')) {
      profileUpdates.name = accountHolder;
    }
    if (cuitDni && cuitDni !== (currentProv?.cuitDni || '')) {
      profileUpdates.cuitDni = cuitDni;
    }

    if (Object.keys(profileUpdates).length > 0) {
      try {
        const profileOk = await this.store.updateProfile(profileUpdates);
        if (!profileOk) {
          console.warn('[ProposalModal] No se pudieron sincronizar los datos de cobro en el perfil del prestador.');
        }
      } catch (err) {
        console.warn('[ProposalModal] Error actualizando perfil de prestador desde propuesta:', err);
      }
    }

    // Subir foto destacada 1 si existe
    let feat1Url: string | undefined = undefined;
    const feat1File = this.featuredPhoto1File();
    if (feat1File) {
      try {
        const res = await this.storageService.uploadFile(feat1File, 'PROPOSAL');
        if (res?.url) {
          feat1Url = res.url;
        }
      } catch (err) {
        console.warn('[ProposalModal] Error subiendo destacada 1:', err);
      }
      if (!feat1Url) {
        feat1Url =
          this.featuredPhoto1DataUrl() ||
          (await fileToDataUrl(feat1File).catch(() => undefined)) ||
          undefined;
      }
    } else if (this.featuredPhoto1DataUrl()) {
      feat1Url = this.featuredPhoto1DataUrl() || undefined;
    } else if (
      this.featuredPhoto1Preview() &&
      !this.featuredPhoto1Preview()?.startsWith('blob:')
    ) {
      feat1Url = this.featuredPhoto1Preview() || undefined;
    }

    // Subir foto destacada 2 si existe
    let feat2Url: string | undefined = undefined;
    const feat2File = this.featuredPhoto2File();
    if (feat2File) {
      try {
        const res = await this.storageService.uploadFile(feat2File, 'PROPOSAL');
        if (res?.url) {
          feat2Url = res.url;
        }
      } catch (err) {
        console.warn('[ProposalModal] Error subiendo destacada 2:', err);
      }
      if (!feat2Url) {
        feat2Url =
          this.featuredPhoto2DataUrl() ||
          (await fileToDataUrl(feat2File).catch(() => undefined)) ||
          undefined;
      }
    } else if (this.featuredPhoto2DataUrl()) {
      feat2Url = this.featuredPhoto2DataUrl() || undefined;
    } else if (
      this.featuredPhoto2Preview() &&
      !this.featuredPhoto2Preview()?.startsWith('blob:')
    ) {
      feat2Url = this.featuredPhoto2Preview() || undefined;
    }

    // Subir fotos de galería común si existen
    const galleryItems: { url: string; name: string }[] = [];
    for (const item of this.galleryPhotos()) {
      let finalUrl: string | undefined = undefined;
      if (item.file) {
        try {
          const res = await this.storageService.uploadFile(item.file, 'PROPOSAL');
          if (res?.url) {
            finalUrl = res.url;
          }
        } catch (err) {
          console.warn('[ProposalModal] Error subiendo foto de galería:', err);
        }
        if (!finalUrl) {
          finalUrl =
            item.dataUrl ||
            (await fileToDataUrl(item.file).catch(() => undefined));
        }
      } else if (item.dataUrl) {
        finalUrl = item.dataUrl;
      } else if (item.previewUrl && !item.previewUrl.startsWith('blob:')) {
        finalUrl = item.previewUrl;
      }
      if (finalUrl) {
        galleryItems.push({ url: finalUrl, name: item.name });
      }
    }

    // Armar álbum completo: 1 portada, 2 destacadas, hasta 9 de galería común
    const albumPhotos: ExperienceAlbumPhoto[] = [];

    if (coverImageUrl) {
      albumPhotos.push({
        id: `photo_${Date.now()}_cover`,
        url: coverImageUrl,
        title: title,
        caption: 'Foto de portada principal',
        isCover: true,
        isFeatured: false,
        order: 1,
      });
    }

    if (feat1Url) {
      albumPhotos.push({
        id: `photo_${Date.now()}_feat1`,
        url: feat1Url,
        title: `${title} - Destacada 1`,
        isCover: false,
        isFeatured: true,
        order: 2,
      });
    }

    if (feat2Url) {
      albumPhotos.push({
        id: `photo_${Date.now()}_feat2`,
        url: feat2Url,
        title: `${title} - Destacada 2`,
        isCover: false,
        isFeatured: true,
        order: 3,
      });
    }

    galleryItems.forEach((g, idx) => {
      albumPhotos.push({
        id: `photo_${Date.now()}_gal_${idx + 1}`,
        url: g.url,
        title: g.name || `${title} - Galería ${idx + 1}`,
        isCover: false,
        isFeatured: false,
        order: 4 + idx,
      });
    });

    try {
      await this.store.submitExperienceRequest({
        providerId,
        providerName: accountHolder || providerName,
        providerAgency: providerAgency || 'Prestador emergente del Club',
        providerEmail,
        providerPhone: providerPhone || undefined,
        providerCbuAlias: cbuAlias || currentProv?.cbuAlias,
        providerBankName: bankName || currentProv?.bankName,
        providerCuitDni: cuitDni || currentProv?.cuitDni,
        title,
        kicker: this.reqForm.kicker?.trim() || 'EXPERIENCIA',
        subheading: this.reqForm.subheading?.trim() || '',
        category: this.reqForm.category || 'expediciones',
        region,
        difficulty: this.reqForm.difficulty,
        duration: this.reqForm.duration,
        altitude: this.reqForm.altitude?.trim()
          ? `${String(this.reqForm.altitude).replace(/\D/g, '')} msnm`
          : '850 msnm',
        capacity: Number(this.reqForm.capacity) || 12,
        season: this.reqForm.season || 'Todo el año',
        dates: this.reqForm.dates?.trim() || 'A coordinar',
        priceArs,
        priceUsd,
        promosAndPricing: this.reqForm.promosAndPricing,
        itinerary: this.reqForm.itinerary,
        meetingPoint: this.reqForm.meetingPoint?.trim(),
        meetingPointUrl: this.reqForm.meetingPointUrl?.trim(),
        includedServices: this.reqForm.includedServices,
        participantRequirements: this.reqForm.participantRequirements,
        notes: this.reqForm.notes,
        coverImage: coverImageUrl,
        coverImageName: coverFile?.name || 'portada.jpg',
        coverVideoUrl,
        coverVideoName: videoFile?.name,
        albumPhotos,
        galleryImages: albumPhotos.map((p) => p.url),
      });

      // Disparar notificación por correo (Admin y Prestador)
      void this.notificationService.notifyExperienceProposalSubmitted({
        title,
        providerName,
        providerAgency,
        providerEmail,
        providerPhone,
        region,
        difficulty: this.reqForm.difficulty,
        duration: this.reqForm.duration,
        priceArs,
        meetingPoint: this.reqForm.meetingPoint,
        itinerary: this.reqForm.itinerary,
      }).catch((notifyErr) => {
        console.warn('[ProposalModal] Error enviando notificación de propuesta:', notifyErr);
      });

      this.clearDraft();

      this.successTimer = setTimeout(() => {
        this.submittingRequest.set(false);
        this.requestSuccess.set(true);
        this.submitted.emit();
      }, 700);
    } catch (err: any) {
      this.submittingRequest.set(false);
      this.formValidationError.set(
        err?.message || 'Ocurrió un error al enviar la propuesta. Por favor verificá tu conexión e intentá nuevamente.',
      );
      if (typeof document !== 'undefined') {
        setTimeout(() => {
          document.querySelector('.form-validation-alert')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 50);
      }
    }
  }
}
