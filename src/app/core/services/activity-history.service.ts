import { Injectable, inject, signal } from '@angular/core';
import {
  ActivityRecord,
  PaymentReceipt,
} from '../models/activity-history.model';
import { SUPABASE_CLIENT, isSupabaseConfigured } from '../supabase/supabase.client';
import { StorageService } from './storage.service';
import { getStoredUsdExchangeRate } from '../models/club-profile.model';

const STORAGE_KEY = 'catamarca_club_activity_history';

interface CachedActivityHistory {
  account: string;
  activities: ActivityRecord[];
}

@Injectable({
  providedIn: 'root',
})
export class ActivityHistoryService {
  private readonly supabase = inject(SUPABASE_CLIENT);
  private readonly storageService = inject(StorageService);
  private readonly _activities = signal<ActivityRecord[]>([]);
  readonly activities = this._activities.asReadonly();

  private readonly _isLoading = signal<boolean>(isSupabaseConfigured());
  readonly isLoading = this._isLoading.asReadonly();

  readonly selectedReceipt = signal<PaymentReceipt | null>(null);
  private currentAccount: string | null = null;
  private refreshGeneration = 0;

  constructor() {
    if (isSupabaseConfigured()) {
      void this.refreshFromSupabase();
      this.supabase.auth.onAuthStateChange(() => {
        void this.refreshFromSupabase();
      });
    } else {
      this._isLoading.set(false);
    }
  }

  private loadCachedActivities(expectedAccount: string): ActivityRecord[] {
    if (typeof window === 'undefined' || !expectedAccount) return [];
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (
          parsed &&
          typeof parsed === 'object' &&
          'account' in parsed &&
          typeof parsed.account === 'string' &&
          parsed.account.trim().toLowerCase() === expectedAccount.trim().toLowerCase() &&
          Array.isArray(parsed.activities)
        ) {
          return parsed.activities;
        }
      }
    } catch {}
    return [];
  }

  private cacheActivities(account: string, list: ActivityRecord[]): void {
    if (typeof window === 'undefined' || !account) return;
    try {
      const payload: CachedActivityHistory = {
        account: account.trim().toLowerCase(),
        activities: list,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {}
  }

  private clearCachedActivities(): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {}
  }

  private async refreshFromSupabase(): Promise<void> {
    const generation = ++this.refreshGeneration;
    this._isLoading.set(true);
    try {
      const { data: sessionData, error: sessionError } = await this.supabase.auth.getSession();
      if (this.refreshGeneration !== generation) return;

      const email = sessionData?.session?.user?.email?.trim().toLowerCase();
      if (sessionError || !email) {
        this.currentAccount = null;
        this._activities.set([]);
        this.clearCachedActivities();
        return;
      }

      this.currentAccount = email;

      const cached = this.loadCachedActivities(email);
      if (this.refreshGeneration !== generation) return;
      if (cached.length > 0 && this._activities().length === 0) {
        this._activities.set(cached);
      }

    const [
      { data: payments, error: paymentsError },
      { data: experiences, error: experiencesError },
      { data: providers },
      { data: clubProvider },
    ] = await Promise.all([
      this.supabase
        .from('pagos_transferencias')
        .select('*')
        .eq('email', email)
        .order('submitted_at', { ascending: false }),
      this.supabase.from('experiencias').select('*'),
      this.supabase.from('prestadores').select('*'),
      this.supabase
        .from('prestadores')
        .select('notes')
        .eq('slug', 'club-de-experiencias')
        .maybeSingle(),
    ]);

    if (paymentsError || experiencesError) {
      console.warn('[ActivityHistoryService] No se pudo cargar el historial remoto.', {
        paymentsError,
        experiencesError,
      });
      return;
    }

    const providerById = new Map((providers ?? []).map((p: any) => [p.id, p]));
    const providerByEmail = new Map(
      (providers ?? []).map((p: any) => [p.email?.trim().toLowerCase(), p]),
    );
    const providerByNameOrAgency = new Map<string, any>();
    (providers ?? []).forEach((p: any) => {
      if (p.agency?.trim()) {
        providerByNameOrAgency.set(p.agency.trim().toLowerCase(), p);
      }
      if (p.name?.trim()) {
        providerByNameOrAgency.set(p.name.trim().toLowerCase(), p);
      }
    });

    let remoteRate: number | undefined;
    if (clubProvider?.notes) {
      try {
        const parsed = JSON.parse(clubProvider.notes);
        if (typeof parsed?.usd_exchange_rate === 'number' && parsed.usd_exchange_rate > 0) {
          remoteRate = Math.round(parsed.usd_exchange_rate);
          if (typeof window !== 'undefined') {
            try {
              localStorage.setItem('catamarca_usd_exchange_rate_v1', String(remoteRate));
            } catch {}
          }
        }
      } catch {}
    }
    const rate = remoteRate || getStoredUsdExchangeRate();

    const experienceByIdOrSlug = new Map<string, any>();
    (experiences ?? []).forEach((exp: any) => {
      if (exp.id) experienceByIdOrSlug.set(String(exp.id).trim(), exp);
      if (exp.slug) experienceByIdOrSlug.set(String(exp.slug).trim().toLowerCase(), exp);
    });

    const mapped: ActivityRecord[] = (payments ?? []).map((payment) => {
      const experience =
        experienceByIdOrSlug.get(String(payment.experience_id).trim()) ||
        experienceByIdOrSlug.get(String(payment.experience_id).trim().toLowerCase());
      const provider =
        (experience?.provider_id ? providerById.get(experience.provider_id) : undefined) ||
        (experience?.provider_email
          ? providerByEmail.get(experience.provider_email.trim().toLowerCase())
          : undefined) ||
        (payment.provider_email
          ? providerByEmail.get(payment.provider_email.trim().toLowerCase())
          : undefined) ||
        (experience?.provider_agency
          ? providerByNameOrAgency.get(experience.provider_agency.trim().toLowerCase())
          : undefined) ||
        (experience?.provider_name
          ? providerByNameOrAgency.get(experience.provider_name.trim().toLowerCase())
          : undefined);

      const explicitProviderAgency =
        experience?.provider_agency?.trim() ||
        provider?.agency?.trim() ||
        experience?.provider_name?.trim() ||
        provider?.name?.trim() ||
        '';
      const providerAgency = explicitProviderAgency || 'Club de Experiencias';
      const explicitProviderNorm = explicitProviderAgency.toLowerCase();

      const rawProviderSlug = (
        provider?.slug?.trim() ||
        experience?.provider_slug?.trim() ||
        (experience?.is_club_experience ||
        explicitProviderNorm === 'club de experiencias' ||
        explicitProviderNorm === 'club'
          ? 'club-de-experiencias'
          : '')
      ).trim();
      const providerSlug =
        rawProviderSlug.toLowerCase() === 'club'
          ? 'club-de-experiencias'
          : rawProviderSlug || undefined;

      const providerResponsible =
        provider?.name?.trim() ||
        experience?.provider_name?.trim() ||
        provider?.account_holder?.trim() ||
        providerAgency;

      const rawDate = (payment.selected_date || payment.date)?.trim();
      let dateLabel = rawDate || 'A coordinar';
      if (rawDate && rawDate.toLowerCase() !== 'a coordinar') {
        const timeMatch = /^(\d{4}-\d{2}-\d{2})(?: (([01]\d|2[0-3]):[0-5]\d))?$/.exec(rawDate);
        const datePart = timeMatch ? timeMatch[1] : rawDate;
        const timePart = timeMatch?.[2] || null;
        const parsedDate = new Date(`${datePart}T12:00:00`);
        if (!isNaN(parsedDate.getTime())) {
          const formattedDate = new Intl.DateTimeFormat('es-AR', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          }).format(parsedDate);
          dateLabel = timePart ? `${formattedDate} · ${timePart} hs` : formattedDate;
        }
      }

      const isMp =
        payment.receipt_storage_provider === 'mercadopago' ||
        (typeof payment.reference === 'string' && payment.reference.startsWith('MP-')) ||
        payment.receipt_file_name === 'comprobante-mercadopago.pdf';

      return {
        id: `act_${payment.id}`,
        slug: `${experience?.slug ?? payment.experience_id}-${payment.reference.toLowerCase()}`,
        userId: payment.socio_id ?? email,
        experienceId: payment.experience_id,
        title: payment.experience_title,
        region: experience?.region ?? 'Catamarca',
        altitude: experience?.altitude_meters ? `${experience.altitude_meters} msnm` : '',
        coverImage: experience?.cover_image ?? '/assets/images/kayak-club-de-experiencias.jpg',
        dateLabel,
        status:
          payment.status === 'aprobado'
            ? 'confirmada'
            : payment.status === 'rechazado'
              ? 'cancelada'
              : 'pendiente_pago',
        description: experience?.description ?? undefined,
        provider: {
          name: providerAgency,
          slug: providerSlug,
          category: experience?.difficulty ?? 'Experiencia',
          contactPhone: '',
        },
        receipt: {
          receiptNumber: payment.reference,
          transactionId:
            isMp && payment.receipt_storage_key ? payment.receipt_storage_key : payment.id,
          gateway: isMp ? 'mercadopago' : 'custom',
          gatewayDisplayName: isMp ? 'Mercado Pago' : 'Transferencia bancaria',
          amountArs: payment.amount_ars,
          amountUsd: rate > 0 ? Math.round(payment.amount_ars / rate) : 0,
          paidAt: new Date(payment.reviewed_at || payment.submitted_at).toLocaleString('es-AR'),
          paymentMethodSummary: isMp
            ? 'Mercado Pago · Pago acreditado online'
            : 'Transferencia a CBU · comprobante en revisión',
          payerEmail: payment.email,
          payerName: payment.full_name,
          authCode:
            isMp && payment.receipt_storage_key ? payment.receipt_storage_key : payment.reference,
          status: payment.status === 'aprobado' ? 'aprobado' : 'pendiente_verificacion',
          receiptFileUrl: payment.receipt_url || undefined,
          receiptFileName: payment.receipt_file_name,
          receiptStorageKey: payment.receipt_storage_key || payment.receipt_storage_path || undefined,
          providerAgency,
          providerResponsible,
          ...(payment.discount_code
            ? { discountCode: payment.discount_code, discountArs: payment.discount_ars ?? 0 }
            : {}),
        },
        memoriesCount: 0,
        memoryPhotos: [],
      } satisfies ActivityRecord;
    });

    if (this.refreshGeneration !== generation) return;

    this._activities.set(mapped);
    this.cacheActivities(email, mapped);
  } finally {
    if (this.refreshGeneration === generation) {
      this._isLoading.set(false);
    }
  }
  }

  viewReceipt(receipt: PaymentReceipt): void {
    const rate = getStoredUsdExchangeRate();
    const amountUsd =
      receipt.amountUsd && receipt.amountUsd > 0
        ? receipt.amountUsd
        : (rate > 0 ? Math.round(receipt.amountArs / rate) : 0);

    let providerAgency = receipt.providerAgency;
    let providerResponsible = receipt.providerResponsible;
    if (!providerAgency || !providerResponsible) {
      const act = this._activities().find(
        (a) => a.receipt.receiptNumber === receipt.receiptNumber,
      );
      if (act) {
        providerAgency = providerAgency || act.receipt.providerAgency || act.provider.name;
        providerResponsible = providerResponsible || act.receipt.providerResponsible || act.provider.name;
      }
    }

    const updatedReceipt: PaymentReceipt = {
      ...receipt,
      amountUsd,
      providerAgency,
      providerResponsible,
    };
    this.selectedReceipt.set(updatedReceipt);
    void this.resolveFreshReceiptUrl(updatedReceipt);
  }

  private async resolveFreshReceiptUrl(receipt: PaymentReceipt): Promise<void> {
    const keyOrUrl = receipt.receiptStorageKey || receipt.receiptFileUrl;
    if (!keyOrUrl) return;

    try {
      const freshUrl = await this.storageService.getSignedReceiptUrl(keyOrUrl);
      if (freshUrl && this.selectedReceipt()?.receiptNumber === receipt.receiptNumber) {
        this.selectedReceipt.set({
          ...this.selectedReceipt()!,
          receiptFileUrl: freshUrl,
        });
      }
    } catch (err) {
      console.warn('[ActivityHistoryService] Error al refrescar URL firmada:', err);
    }
  }

  closeReceipt(): void {
    this.selectedReceipt.set(null);
  }

  downloadReceiptPrint(receiptNumber?: string): void {
    window.print();
  }

  getActivityBySlug(slug: string): ActivityRecord | undefined {
    return this._activities().find((a) => a.slug === slug || a.id === slug);
  }

  /**
   * Helper para formatear firma con Nombre y la inicial del Apellido
   * Ej: "Gonzalo Gramaglia" -> "Gonzalo G."
   * Si es una sola palabra: "Gonzalo G." o el string original
   */
  formatAuthorSignature(fullName: string): string {
    const clean = fullName.trim();
    if (!clean) return 'Socio C.';
    const parts = clean.split(/\s+/);
    if (parts.length === 1) {
      return `${parts[0]} ${parts[0].charAt(0).toUpperCase()}.`;
    }
    const firstName = parts[0];
    const lastInitial = parts[parts.length - 1].charAt(0).toUpperCase();
    return `${firstName} ${lastInitial}.`;
  }

  private saveActivities(list: ActivityRecord[]): void {
    this._activities.set(list);
  }

  addActivity(record: ActivityRecord): void {
    const slug =
      record.slug ||
      record.title
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');

    const completeRecord: ActivityRecord = {
      ...record,
      slug,
    };
    const updated = [completeRecord, ...this._activities()];
    this.saveActivities(updated);
    const account =
      this.currentAccount ||
      record.userId?.trim().toLowerCase() ||
      record.receipt?.payerEmail?.trim().toLowerCase();
    if (account) {
      this.cacheActivities(account, updated);
    }
  }
}
