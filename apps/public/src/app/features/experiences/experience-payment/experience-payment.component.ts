import { Component, DestroyRef, computed, effect, inject, signal, OnInit, HostListener } from '@angular/core';
import {
  AUTH_SUCCESS_FEEDBACK_DURATION_MS,
  NewsletterService,
} from '../../../core/services/newsletter.service';
import { ArsPipe, FechaPipe } from '../../../shared/pipes/format.pipes';
import { buildGoogleCalendarUrl } from '../../../shared/utils/google-calendar.util';
import {
  advanceVisibleWeeks,
  computeWeekCutoffIso,
  extractDatePart,
  extractTimePart,
  getLocalTodayIso,
  isValidDateKey,
  isValidDateOrDateTimeKey,
} from '../../../shared/utils/date.util';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { FooterComponent } from '../../../shared/components/footer/footer.component';
import { HeaderComponent } from '../../../shared/components/header/header.component';
import { FounderAdComponent } from '../../../shared/components/founder-ad/founder-ad.component';
import {
  BreadcrumbComponent,
  BreadcrumbItem,
} from '../../../shared/components/breadcrumb/breadcrumb.component';
import {
  ProviderStoreService,
  validateReceiptFile,
} from '../../../core/services/provider-store.service';
import { ExperienceService } from '../../../core/services/experience.service';
import { isPastExperience } from '../../../core/models/experience.model';
import { HospedajesService } from '../../../core/services/hospedajes.service';
import { AdminStoreService } from '../../../core/services/admin-store.service';
import { isClubExperience, getStoredUsdExchangeRate } from '../../../core/models/club-profile.model';
import { NotificationService } from '../../../core/services/notification.service';
import { isSupabaseConfigured } from '../../../core/supabase/supabase.client';
import {
  ExperiencePricingPack,
  isPricingPackValidForDate,
} from '../../../core/models/experience.model';
import { DiscountService } from '../../../core/services/discount.service';
import {
  DISCOUNT_CODE_MAX_LENGTH,
  Discount,
  calculateDiscountAmount,
} from '../../../core/models/discount.model';
import {
  BANK_TRANSFER_DESTINATION,
  DiscountCode,
  ProviderExperience,
  ProviderUser,
  PublicPaymentDestination,
  discountAmount,
  findDiscountCode,
  MAX_PARTICIPANTS_PER_BOOKING,
  MP_TRANSFER_RECEIPT,
  RECEIPT_ACCEPTED_TYPES,
  TransferSubmission,
} from '../../../core/models/bank-transfer.model';

@Component({
  selector: 'app-experience-payment',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatIconModule,
    ArsPipe,
    FechaPipe,
    FooterComponent,
    FounderAdComponent,
    HeaderComponent,
    BreadcrumbComponent,
  ],
  templateUrl: './experience-payment.component.html',
  styleUrl: './experience-payment.component.css',
})
export class ExperiencePaymentComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly store = inject(ProviderStoreService);
  private readonly expService = inject(ExperienceService);
  private readonly fb = inject(FormBuilder);
  private readonly newsletter = inject(NewsletterService);
  private readonly notificationService = inject(NotificationService);
  private readonly adminStore = inject(AdminStoreService);
  private readonly discountService = inject(DiscountService);

  readonly paymentMethod = signal<'transfer' | 'mercadopago'>('transfer');

  readonly queryDateParam = toSignal(
    this.route.queryParamMap.pipe(map((params) => (params.get('date') || '').trim())),
    { initialValue: (this.route.snapshot.queryParamMap.get('date') || '').trim() },
  );
  private readonly hasMercadoPagoReturn = toSignal(
    this.route.queryParamMap.pipe(
      map((params) => this.detectMercadoPagoReturnParams(params)),
    ),
    {
      initialValue: this.detectMercadoPagoReturnParams(this.route.snapshot.queryParamMap),
    },
  );
  private appliedQueryDateKey = '';

  private detectMercadoPagoReturnParams(
    queryMap?: { get(name: string): string | null } | null,
  ): boolean {
    const qStatus = queryMap?.get('status') || queryMap?.get('collection_status');
    const qPaymentId = queryMap?.get('collection_id') || queryMap?.get('payment_id');
    if (
      qPaymentId ||
      qStatus === 'rejected' ||
      qStatus === 'failure' ||
      qStatus === 'null'
    ) {
      return true;
    }
    if (typeof window !== 'undefined') {
      const wParams = new URLSearchParams(window.location.search);
      const wStatus = wParams.get('status') || wParams.get('collection_status');
      const wPaymentId = wParams.get('collection_id') || wParams.get('payment_id');
      return Boolean(
        wPaymentId ||
        wStatus === 'rejected' ||
        wStatus === 'failure' ||
        wStatus === 'null',
      );
    }
    return false;
  }

  readonly isMercadoPagoAvailable = computed(() => {
    const exp = this.experience();
    if (!exp) return false;
    if (isClubExperience(exp)) {
      return exp.mpConnected !== false;
    }
    const prov =
      (exp.providerId ? this.store.getProviderById(exp.providerId) : undefined) ||
      (exp.providerEmail ? this.store.getProviderByEmail(exp.providerEmail) : undefined) ||
      (exp.providerSlug ? this.store.getProviderBySlug(exp.providerSlug) : undefined);
    if (prov) {
      return Boolean(prov.mpConnected && exp.mpConnected !== false);
    }
    return Boolean(exp.mpConnected);
  });

  readonly mercadoPagoSurchargePct = computed(() => {
    return this.adminStore.clubProfile().mercadoPagoSurchargePercentage ?? 12;
  });

  readonly acceptedTypes = RECEIPT_ACCEPTED_TYPES.join(',');
  readonly hospedajesService = inject(HospedajesService, { optional: true });
  readonly mobileMenuOpen = signal(false);
  readonly authReady = signal(!isSupabaseConfigured());
  readonly checkoutMember =
    signal<Awaited<ReturnType<NewsletterService['getAuthenticatedMember']>>>(null);
  readonly authError = signal<string | null>(null);
  readonly showAuthSuccessNotification = signal(false);
  private authSuccessTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly slug = toSignal(
    this.route.paramMap.pipe(
      map((params) => params.get('slug') ?? this.route.snapshot.data['slug'] ?? ''),
    ),
    {
      initialValue:
        this.route.snapshot.paramMap.get('slug') ?? this.route.snapshot.data['slug'] ?? '',
    },
  );

  readonly experience = computed<ProviderExperience | undefined>(() => {
    const slug = this.slug();
    const liveExp =
      this.expService.getPublishedExperienceBySlug(slug) ||
      this.expService.getExperienceBySlug(slug);
    const storeExp = this.store.getExperienceBySlug(slug);
    if (liveExp) {
      if (liveExp.status === 'publicada') {
        return {
          ...(storeExp || {}),
          id: liveExp.id,
          slug: liveExp.slug,
          title: liveExp.title,
          shortTitle: liveExp.shortTitle || liveExp.title,
          category: liveExp.category || storeExp?.category,
          priceArs: liveExp.priceArs,
          priceUsd: liveExp.priceUsd,
          pricingPacks: liveExp.pricingPacks ?? [],
          capacityPerDate: liveExp.maxSpotsPerGroup,
          dates: liveExp.dates || [],
          datesOnRequest:
            liveExp.datesOnRequest !== undefined
              ? liveExp.datesOnRequest
              : storeExp?.datesOnRequest,
          blockBookingWithoutDates:
            liveExp.blockBookingWithoutDates !== undefined
              ? liveExp.blockBookingWithoutDates
              : storeExp?.blockBookingWithoutDates,
          displayLocation: liveExp.displayLocation ?? storeExp?.displayLocation,
          status: liveExp.status,
          providerId: liveExp.providerId || storeExp?.providerId || '',
          providerName: liveExp.providerName || storeExp?.providerName || '',
          providerEmail: liveExp.providerEmail || storeExp?.providerEmail,
          providerSlug: liveExp.providerSlug || storeExp?.providerSlug,
          providerPhone: liveExp.providerPhone || storeExp?.providerPhone,
          providerCbuAlias: liveExp.providerCbuAlias || storeExp?.providerCbuAlias,
          providerCuitDni: liveExp.providerCuitDni || storeExp?.providerCuitDni,
          providerBankName: liveExp.providerBankName || storeExp?.providerBankName,
        } as ProviderExperience;
      }
      return undefined;
    }

    const hosp = this.hospedajesService?.getHospedajeBySlug(slug);
    if (hosp) {
      const canonicalRecord =
        this.expService.getPublishedExperienceBySlug(hosp.slug) ||
        this.expService.getExperienceById(hosp.id) ||
        this.store.getExperienceBySlug(hosp.slug) ||
        this.store.getExperienceById(hosp.id);

      if (canonicalRecord && canonicalRecord.status === 'publicada') {
        const canonicalStore =
          this.store.getExperienceBySlug(canonicalRecord.slug) ||
          this.store.getExperienceById(canonicalRecord.id);

        return {
          ...(canonicalStore || {}),
          id: canonicalRecord.id,
          slug: canonicalRecord.slug,
          category: (canonicalRecord as any)?.category || canonicalStore?.category || 'hospedajes',
          title: canonicalRecord.title || hosp.title,
          shortTitle: (canonicalRecord as any).shortTitle || hosp.title,
          description: canonicalRecord.description || hosp.description,
          region: canonicalRecord.region || hosp.region,
          meetingPoint: canonicalRecord.meetingPoint || hosp.locality,
          difficulty: 'Baja',
          durationDays: 1,
          durationLabel: canonicalRecord.durationLabel || 'Por noche',
          altitudeMeters: canonicalRecord.altitudeMeters || hosp.altitudeMeters,
          priceArs: canonicalRecord.priceArs || hosp.priceArsPerNight,
          priceUsd: (canonicalRecord as any).priceUsd || hosp.priceUsdPerNight || 0,
          pricingPacks: canonicalRecord.pricingPacks ?? [],
          capacityPerDate:
            (canonicalRecord as any).maxSpotsPerGroup ||
            (canonicalRecord as any).capacityPerDate ||
            hosp.capacityPerRoom ||
            4,
          dates: canonicalRecord.dates || [],
          datesOnRequest:
            (canonicalRecord as any).datesOnRequest !== undefined
              ? (canonicalRecord as any).datesOnRequest
              : canonicalStore?.datesOnRequest,
          blockBookingWithoutDates:
            (canonicalRecord as any).blockBookingWithoutDates !== undefined
              ? (canonicalRecord as any).blockBookingWithoutDates
              : canonicalStore?.blockBookingWithoutDates,
          displayLocation:
            (canonicalRecord as any).displayLocation ?? canonicalStore?.displayLocation,
          status: 'publicada',
          providerId: canonicalRecord.providerId || 'club-hospedajes',
          providerName: canonicalRecord.providerName || hosp.hostName || 'Club de Experiencias',
          providerAgency: (canonicalRecord as any).providerAgency || hosp.hostAgency,
          providerEmail: canonicalRecord.providerEmail,
          providerSlug: canonicalRecord.providerSlug,
          providerPhone:
            canonicalRecord.providerPhone ||
            hosp.contactWhatsapp ||
            hosp.hostPhone ||
            '+54 9 383 456-7890',
          providerCbuAlias: canonicalRecord.providerCbuAlias,
          providerCuitDni: canonicalRecord.providerCuitDni,
          providerBankName: canonicalRecord.providerBankName,
        } as ProviderExperience;
      }
      return undefined;
    }

    if (this.expService.hasRemoteExperiences()) {
      return undefined;
    }

    return storeExp?.status === 'publicada' ? storeExp : undefined;
  });

  readonly breadcrumbs = computed<BreadcrumbItem[]>(() => {
    const exp = this.experience();
    const isHosp = typeof window !== 'undefined' && window.location.pathname.includes('/hospedajes');
    if (isHosp) {
      return [
        { label: 'Inicio', url: '/' },
        { label: 'Experiencias', url: '/experiencias' },
        { label: 'Hospedajes', url: '/experiencias/hospedajes' },
        ...(exp ? [{ label: exp.shortTitle ?? exp.title, url: `/experiencias/hospedajes/${exp.slug}` }] : []),
        { label: 'Pago' },
      ];
    }
    return [
      { label: 'Inicio', url: '/' },
      { label: 'Experiencias', url: '/experiencias' },
      ...(exp ? [{ label: exp.shortTitle ?? exp.title, url: `/experiencias/${exp.slug}` }] : []),
      { label: 'Pago' },
    ];
  });

  readonly form = this.fb.nonNullable.group({
    date: ['', Validators.required],
    participants: [
      1,
      [Validators.required, Validators.min(1), Validators.max(MAX_PARTICIPANTS_PER_BOOKING)],
    ],
    fullName: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(120)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(160)]],
    dni: ['', [Validators.required, Validators.pattern(/^\d{7,9}$/)]],
    phone: ['', [Validators.required, Validators.pattern(/^[+\d\s()-]{8,20}$/)]],
  });

  readonly memberEmail = computed(() => this.newsletter.currentMember()?.email ?? null);
  readonly memberFullName = computed(
    () => this.newsletter.currentMember()?.fullName?.trim() || null,
  );
  readonly memberDni = computed(() => this.newsletter.currentMember()?.dni?.trim() || null);
  readonly memberPhone = computed(() => this.newsletter.currentMember()?.phone?.trim() || null);

  private readonly lockMemberFields = effect(() => {
    this.lockControl('email', this.memberEmail());
    this.fillControl('fullName', this.memberFullName());
    this.fillControl('dni', this.memberDni());
    this.fillControl('phone', this.memberPhone());
  });

  private lockControl(name: 'fullName' | 'email' | 'dni' | 'phone', value: string | null): void {
    const control = this.form.controls[name];
    if (value) {
      control.setValue(value);
      control.disable();
    } else if (control.disabled) {
      control.enable();
      control.setValue('');
    }
  }

  private fillControl(name: 'fullName' | 'dni' | 'phone', value: string | null): void {
    if (value && !this.form.controls[name].value) {
      this.form.controls[name].setValue(value);
    }
  }

  private readonly formValue = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  readonly dateOptions = computed(() => {
    const exp = this.experience();
    if (!exp) return [];
    const today = getLocalTodayIso();
    return [...(exp.dates || [])]
      .filter((date) => extractDatePart(date) >= today && !this.store.isDateClosed(exp, date))
      .sort()
      .map((date) => {
        const available = this.store.availableSeats(exp, date);
        const capacity = this.store.capacityForDate(exp, date);
        const isUnlimited = capacity >= 999;
        return {
          date,
          datePart: extractDatePart(date),
          timePart: extractTimePart(date),
          available,
          isUnlimited,
          isSoldOut: available <= 0,
          isLowAvailability: !isUnlimited && available > 0 && available <= 3,
        };
      });
  });

  readonly visibleWeeksCount = signal<number>(1);

  readonly visibleDateOptions = computed(() => {
    const all = this.dateOptions();
    if (all.length === 0) return [];

    const firstDateStr = all[0].date;
    const weeks = this.visibleWeeksCount();
    const cutoffIso = computeWeekCutoffIso(firstDateStr, weeks);

    const selected = this.formValue().date;
    const selectedDay =
      selected && isValidDateOrDateTimeKey(selected) ? extractDatePart(selected) : '';
    return all.filter(
      (opt) =>
        extractDatePart(opt.date) < cutoffIso ||
        opt.date === selected ||
        (selectedDay !== '' && opt.datePart === selectedDay),
    );
  });

  readonly dayOptions = computed(() => {
    const all = this.dateOptions();
    const grouped = new Map<string, typeof all>();
    for (const opt of all) {
      const list = grouped.get(opt.datePart) || [];
      list.push(opt);
      grouped.set(opt.datePart, list);
    }

    return Array.from(grouped.entries()).map(([datePart, slots]) => {
      const timedSlots = slots.filter(
        (s): s is (typeof slots)[number] & { timePart: string } => Boolean(s.timePart),
      );
      const availableTimedSlots = timedSlots.filter((s) => !s.isSoldOut);
      const isUnlimited = slots.some((s) => s.isUnlimited);
      const totalAvailable = isUnlimited
        ? 999
        : slots.reduce((sum, s) => sum + Math.max(0, s.available), 0);
      const isSoldOut = slots.every((s) => s.isSoldOut);
      const firstAvailable = slots.find((s) => !s.isSoldOut) ?? slots[0];
      return {
        datePart,
        slots,
        timedSlots,
        availableTimedCount: availableTimedSlots.length,
        hasTimes: timedSlots.length > 0,
        defaultSlotKey: firstAvailable.date,
        totalAvailable,
        isUnlimited,
        isSoldOut,
        isLowAvailability: !isUnlimited && totalAvailable > 0 && totalAvailable <= 3,
      };
    });
  });

  readonly visibleDayOptions = computed(() => {
    const visibleDays = new Set(this.visibleDateOptions().map((opt) => opt.datePart));
    return this.dayOptions().filter((day) => visibleDays.has(day.datePart));
  });

  readonly dateAttentionItems = computed<Array<{ key: string; durationMs: number }>>(() => {
    if (this.isLodging() || this.isBookingBlocked()) return [];
    const days = this.visibleDayOptions();
    if (days.length === 0) return [];
    const items: Array<{ key: string; durationMs: number }> = days
      .filter((day) => !day.isSoldOut)
      .map((day) => ({ key: day.datePart, durationMs: 1000 }));
    if (this.hasMoreWeeks()) {
      items.push({ key: '__load_more__', durationMs: 2000 });
    }
    return items;
  });

  readonly pulsingDateKey = signal<string | null>(null);

  readonly selectedDayPart = computed<string>(() => {
    const val = this.formValue().date;
    if (!val || !isValidDateOrDateTimeKey(val)) return '';
    return extractDatePart(val);
  });

  readonly selectedDayOption = computed(() => {
    const dayPart = this.selectedDayPart();
    if (!dayPart) return null;
    return this.dayOptions().find((d) => d.datePart === dayPart) ?? null;
  });

  readonly selectedDayTimedSlots = computed(() => {
    const day = this.selectedDayOption();
    if (!day || day.timedSlots.length === 0) return [];
    return day.slots;
  });

  readonly isStep1Complete = computed<boolean>(() => {
    if (this.isBookingBlocked()) return false;
    const val = this.formValue();
    const participants = Number(val.participants) || 0;
    if (participants < 1) return false;

    if (this.isLodging()) {
      const checkIn = this.checkInDate();
      const checkOut = this.checkOutDate();
      if (
        !checkIn ||
        !checkOut ||
        !this.isCheckOutValid() ||
        !val.date?.trim() ||
        this.form.controls.date.hasError('unavailableNights')
      ) {
        return false;
      }
      const exp = this.experience();
      if (!exp) return false;
      return this.store.isStayAvailable(exp, checkIn, checkOut, participants).available;
    }

    if (this.hasNoFixedDates()) {
      return Boolean(val.date?.trim());
    }

    const selectedDate = (val.date || '').trim();
    if (!selectedDate) return false;
    const match = this.dateOptions().find((opt) => opt.date === selectedDate && !opt.isSoldOut);
    return Boolean(match);
  });

  readonly isSteps2And3Locked = computed<boolean>(
    () => this.isBookingBlocked() || !this.isStep1Complete(),
  );

  selectDay(dayPart: string): void {
    const day = this.dayOptions().find((d) => d.datePart === dayPart);
    if (!day || day.isSoldOut) return;
    const currentVal = this.form.controls.date.value;
    const alreadyOnDay = day.slots.find((s) => s.date === currentVal && !s.isSoldOut);
    if (alreadyOnDay) {
      this.selectDate(alreadyOnDay.date);
      return;
    }
    this.selectDate(day.defaultSlotKey);
  }

  readonly hasMoreWeeks = computed(() => {
    const all = this.dateOptions();
    if (all.length === 0) return false;
    const visible = this.visibleDateOptions();
    return visible.length < all.length;
  });

  loadMoreWeeks(): void {
    const all = this.dateOptions();
    if (all.length === 0) return;
    const dates = all.map((d) => d.date);
    this.visibleWeeksCount.set(advanceVisibleWeeks(dates, this.visibleWeeksCount()));
  }

  readonly isBookingBlocked = computed(() => {
    const exp = this.experience();
    if (!exp) return false;
    if (isPastExperience(exp)) return true;
    if (this.isLodging()) return false;
    const noUpcomingDates = !exp.dates || exp.dates.length === 0 || this.visibleDateOptions().length === 0;
    if (!noUpcomingDates) return false;

    if (exp.blockBookingWithoutDates === true) return true;
    return false;
  });

  readonly providerProfileRoute = computed(() => {
    const exp = this.experience();
    if (!exp) return '/prestadores';
    if (exp.providerSlug) {
      return `/prestadores/${exp.providerSlug.trim().toLowerCase()}`;
    }
    if (exp.providerName) {
      const slug = exp.providerName
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)+/g, '');
      return `/prestadores/${slug}`;
    }
    return '/prestadores';
  });

  readonly hasNoFixedDates = computed(() => {
    if (this.isLodging()) return false;
    if (this.isBookingBlocked()) return false;
    const exp = this.experience();
    if (!exp) return false;
    return Boolean(
      exp.datesOnRequest ||
      !exp.dates ||
      exp.dates.length === 0 ||
      this.dateOptions().length === 0
    );
  });

  readonly openDateOptions = computed<
    Array<{
      id: string;
      value: string;
      title: string;
      subtitle: string;
      promoTag: string | null;
      isPromo: boolean;
    }>
  >(() => {
    if (!this.hasNoFixedDates()) return [];
    const exp = this.experience();
    const packs = (exp?.pricingPacks || []).filter((p) => p.active !== false);

    const weekdayPacks = packs.filter(
      (p) => Array.isArray(p.validWeekdays) && p.validWeekdays.some((w) => w >= 1 && w <= 5),
    );

    if (weekdayPacks.length > 0) {
      const weekdayPromoLabel = weekdayPacks.map((p) => p.label).join(' · ');
      return [
        {
          id: 'weekday',
          value: 'A coordinar (Lunes a Viernes)',
          title: 'Lunes a Viernes',
          subtitle: 'Salida a convenir en días hábiles',
          promoTag: weekdayPromoLabel ? `Aplica ${weekdayPromoLabel}` : 'Descuentos disponibles',
          isPromo: true,
        },
        {
          id: 'weekend',
          value: 'A coordinar (Fines de semana y feriados)',
          title: 'Fines de semana y feriados',
          subtitle: 'Salida a convenir sábados, domingos o feriados',
          promoTag: null,
          isPromo: false,
        },
      ];
    }

    return [
      {
        id: 'generic',
        value: 'A coordinar',
        title: 'Fecha a convenir',
        subtitle: 'Podés abonar ahora y coordinar la fecha directamente con el prestador.',
        promoTag: null,
        isPromo: false,
      },
    ];
  });

  readonly defaultNoFixedDateValue = computed(() => {
    const opts = this.openDateOptions();
    return opts.length > 0 ? opts[0].value : 'A coordinar';
  });

  readonly seatsForSelectedDate = computed(() => {
    const selected = this.formValue().date;
    if (this.hasNoFixedDates()) {
      const exp = this.experience();
      return exp?.capacityPerDate || MAX_PARTICIPANTS_PER_BOOKING;
    }
    return this.dateOptions().find((o) => o.date === selected)?.available ?? 0;
  });

  readonly participantOptions = computed(() => {
    const max = Math.min(
      MAX_PARTICIPANTS_PER_BOOKING,
      this.seatsForSelectedDate() || MAX_PARTICIPANTS_PER_BOOKING,
    );
    return Array.from({ length: max }, (_, i) => i + 1);
  });

  readonly selectedPricingPackId = signal<string | null>(null);
  private initializedPricingPackSlug: string | null = null;
  private userExplicitlyChoseIndividualTariff = false;

  readonly availablePacksForSelectedDate = computed<ExperiencePricingPack[]>(() => {
    const exp = this.experience();
    const packs = exp?.pricingPacks || [];
    if (packs.length === 0) return [];

    if (this.hasNoFixedDates()) {
      const selectedDateVal = (this.formValue().date || this.defaultNoFixedDateValue()).toLowerCase();
      const isWeekday = selectedDateVal.includes('lunes a viernes') || selectedDateVal.includes('hábiles');
      const isWeekend = selectedDateVal.includes('fin de semana') || selectedDateVal.includes('fines de semana');

      return packs.filter((p) => {
        if (p.active === false || !p.seats || p.seats < 1) return false;
        if (Array.isArray(p.validDates) && p.validDates.length > 0) return false;
        if (!Array.isArray(p.validWeekdays) || p.validWeekdays.length === 0) return true;

        if (isWeekday) {
          return p.validWeekdays.some((w) => w >= 1 && w <= 5);
        }

        if (isWeekend) {
          return p.validWeekdays.some((w) => w === 0 || w === 6);
        }

        return true;
      });
    }

    const selectedDate = this.isLodging() ? this.checkInDate() : this.formValue().date;
    return packs.filter((p) => isPricingPackValidForDate(p, selectedDate));
  });

  readonly selectedPricingPack = computed<ExperiencePricingPack | null>(() => {
    const id = this.selectedPricingPackId();
    if (!id) return null;
    return this.availablePacksForSelectedDate().find((p) => p.id === id) ?? null;
  });

  readonly isLodging = computed(() => {
    const exp = this.experience();
    if (exp?.category === 'hospedajes') return true;
    if (typeof window !== 'undefined' && window.location.pathname.includes('/hospedajes')) return true;
    return false;
  });

  readonly todayIso = getLocalTodayIso();
  readonly checkInDate = signal<string>('');
  readonly checkOutDate = signal<string>('');

  readonly minCheckOutDate = computed(() => {
    const checkIn = this.checkInDate();
    if (!checkIn) {
      const d = new Date();
      d.setDate(d.getDate() + 1);
      return getLocalTodayIso(d);
    }
    const d = new Date(checkIn);
    d.setDate(d.getDate() + 1);
    return d.toISOString().split('T')[0];
  });

  readonly isCheckOutValid = computed<boolean>(() => {
    if (!this.isLodging()) return true;
    const inD = this.checkInDate();
    const outD = this.checkOutDate();
    if (!inD || !outD) return false;
    return outD > inD;
  });

  readonly selectedNights = computed<number>(() => {
    const inDate = this.checkInDate();
    const outDate = this.checkOutDate();
    if (!inDate || !outDate) return 0;
    const tIn = new Date(inDate).getTime();
    const tOut = new Date(outDate).getTime();
    const diff = Math.round((tOut - tIn) / (1000 * 60 * 60 * 24));
    return diff > 0 ? diff : 0;
  });

  private readonly initLodgingDates = effect(() => {
    const isHosp = this.isLodging();
    const exp = this.experience();
    if (isHosp && exp && !this.checkInDate()) {
      const today = new Date();
      const tomorrow = new Date(today);
      tomorrow.setDate(today.getDate() + 1);
      const inStr = getLocalTodayIso(today);
      const outStr = getLocalTodayIso(tomorrow);
      this.checkInDate.set(inStr);
      this.checkOutDate.set(outStr);
      this.form.controls.date.setValue(`${inStr} al ${outStr} (1 noche)`);
    }
  });

  onCheckInInput(val: string): void {
    this.checkInDate.set(val);
    if (!this.checkOutDate() || this.checkOutDate() <= val) {
      this.checkOutDate.set(this.minCheckOutDate());
    }
    this.syncLodgingDateForm();
  }

  onCheckOutInput(val: string): void {
    this.checkOutDate.set(val);
    this.syncLodgingDateForm();
  }

  onParticipantsChange(): void {
    this.syncLodgingDateForm();
  }

  syncLodgingDateForm(): void {
    if (!this.isLodging()) return;
    const inD = this.checkInDate();
    const outD = this.checkOutDate();
    if (!inD || !outD) {
      this.form.controls.date.setValue('');
      this.form.controls.date.setErrors({ required: true });
      this.form.controls.date.markAsDirty();
      this.form.controls.date.markAsTouched();
      return;
    }
    if (outD <= inD) {
      this.form.controls.date.setValue('');
      this.form.controls.date.setErrors({ invalidCheckOut: true });
      this.form.controls.date.markAsDirty();
      this.form.controls.date.markAsTouched();
      return;
    }
    const nights = this.selectedNights();
    const nightsLabel = nights === 1 ? '1 noche' : `${nights} noches`;
    this.form.controls.date.setValue(`${inD} al ${outD} (${nightsLabel})`);

    const exp = this.experience();
    const participants = Number(this.form.controls.participants.value) || 1;
    if (exp) {
      const stayCheck = this.store.isStayAvailable(exp, inD, outD, participants);
      if (!stayCheck.available) {
        this.form.controls.date.setErrors({ unavailableNights: stayCheck.unavailableNights });
        this.submitError.set(
          `Las siguientes noches no tienen disponibilidad: ${stayCheck.unavailableNights.join(', ')}. Por favor seleccioná otras fechas.`,
        );
        this.form.controls.date.markAsDirty();
        this.form.controls.date.markAsTouched();
        return;
      }
    }

    this.submitError.set(null);
    this.form.controls.date.setErrors(null);
    this.form.controls.date.markAsDirty();
    this.form.controls.date.markAsTouched();
  }

  readonly subtotal = computed(() => {
    const pack = this.selectedPricingPack();
    if (pack) {
      return pack.totalPriceArs;
    }
    const basePrice = this.experience()?.priceArs ?? 0;
    if (this.isLodging()) {
      return basePrice * this.selectedNights();
    }
    return basePrice * (Number(this.formValue().participants) || 1);
  });

  readonly discountInput = signal('');
  readonly appliedDiscount = signal<{
    code: string;
    label: string;
    percentOff?: number;
    fixedAmountArs?: number;
    isAutomatic?: boolean;
    rawDiscount?: Discount;
  } | undefined>(undefined);
  readonly calculatedDiscountArs = signal<number | null>(null);
  readonly discountError = signal<string | null>(null);
  private readonly dismissedAutoDiscountExpId = signal<string | null>(null);

  readonly discountArs = computed(() => {
    const applied = this.appliedDiscount();
    if (!applied) return 0;

    const currentSubtotal = this.subtotal();
    const exp = this.experience();

    // 1. Si disponemos del objeto rawDiscount (Supabase), revalidar elegibilidad frente a los inputs de reserva actuales
    if (applied.rawDiscount) {
      const raw = applied.rawDiscount;

      // Revalidar monto mínimo de compra
      if (raw.minAmountArs > 0 && currentSubtotal < raw.minAmountArs) {
        return 0;
      }

      // Revalidar vigencia si cambió la experiencia
      if (raw.scope === 'experience' && exp) {
        const matchId = raw.experienceId && exp.id === raw.experienceId;
        const matchSlug = raw.experienceSlug && exp.slug === raw.experienceSlug;
        if (!matchId && !matchSlug) return 0;
      }

      // Revalidar prestador si cambió la experiencia
      if (raw.scope === 'provider' && exp && raw.providerId) {
        if (exp.providerId !== raw.providerId) return 0;
      }

      // Recalcular monto de descuento dinámicamente según subtotal actualizado
      return calculateDiscountAmount(currentSubtotal, raw);
    }

    // 2. Si es monto fijo directo
    if (applied.fixedAmountArs != null && applied.fixedAmountArs > 0) {
      return Math.min(applied.fixedAmountArs, currentSubtotal);
    }

    // 3. Si tiene porcentaje (ej: fallback o socios fundadores)
    if (applied.percentOff != null && applied.percentOff > 0) {
      return Math.round((currentSubtotal * applied.percentOff) / 100);
    }

    // 4. Fallback si existiera monto estático personalizado
    const custom = this.calculatedDiscountArs();
    if (custom !== null) return Math.min(custom, currentSubtotal);

    return discountAmount(currentSubtotal, applied as any);
  });
  readonly baseTotal = computed(() => Math.max(0, this.subtotal() - this.discountArs()));

  readonly mercadoPagoSurchargeArs = computed(() => {
    if (this.paymentMethod() !== 'mercadopago') return 0;
    const pct = this.mercadoPagoSurchargePct();
    return Math.round((this.baseTotal() * pct) / 100);
  });

  readonly total = computed(() => this.baseTotal() + this.mercadoPagoSurchargeArs());

  readonly usdExchangeRate = computed(
    () => this.adminStore.usdExchangeRate() || getStoredUsdExchangeRate() || 1000,
  );

  readonly totalUsd = computed(() => {
    const rate = this.usdExchangeRate();
    if (!rate || rate <= 0) return 0;
    return Math.round(this.total() / rate);
  });

  private readonly autoDiscountEffect = effect(() => {
    const exp = this.experience();
    const currentApplied = this.appliedDiscount();
    // No pisar cupones ingresados manualmente por el usuario
    if (currentApplied && !currentApplied.isAutomatic) return;

    if (!exp) {
      if (currentApplied?.isAutomatic) {
        this.appliedDiscount.set(undefined);
        this.calculatedDiscountArs.set(null);
      }
      this.dismissedAutoDiscountExpId.set(null);
      return;
    }

    // Si el usuario quitó explícitamente el descuento automático de esta experiencia, no volver a reponerlo
    const expKey = exp.id || exp.slug;
    if (this.dismissedAutoDiscountExpId() === expKey) {
      return;
    }

    const subtotal = this.subtotal();
    const memberTier = this.newsletter.getEffectiveMemberTier(
      this.checkoutMember() ?? this.newsletter.currentMember(),
    );
    const auto = this.discountService.getAutomaticDiscountForExperience(
      exp.id,
      exp.slug,
      exp.providerId,
      memberTier,
    );
    const isEligible = auto && (!auto.minAmountArs || subtotal >= auto.minAmountArs);

    if (isEligible && auto) {
      const label =
        auto.discountType === 'percentage'
          ? `${auto.discountValue}% OFF (${auto.name})`
          : `$${auto.discountValue.toLocaleString('es-AR')} OFF (${auto.name})`;

      if (currentApplied?.code !== auto.code) {
        this.appliedDiscount.set({
          code: auto.code,
          label,
          percentOff: auto.discountType === 'percentage' ? auto.discountValue : 0,
          fixedAmountArs: auto.discountType === 'fixed_amount' ? auto.discountValue : undefined,
          isAutomatic: true,
          rawDiscount: auto,
        });
        this.calculatedDiscountArs.set(null);
      }
    } else if (currentApplied?.isAutomatic) {
      this.appliedDiscount.set(undefined);
      this.calculatedDiscountArs.set(null);
    }
  });

  readonly DISCOUNT_CODE_MAX_LENGTH = DISCOUNT_CODE_MAX_LENGTH;

  /**
   * Límite de caracteres del campo de cupón en checkout: 15 por defecto una vez cargado el catálogo
   * (alineado con el editor admin), ampliado si existe algún cupón manual activo legacy más largo,
   * y sin truncar (null) mientras el catálogo de descuentos no terminó de cargar para no recortar códigos legacy.
   */
  readonly effectiveDiscountCodeMaxLength = computed<number | null>(() => {
    if (!this.discountService.hasLoadedDiscounts() || this.discountService.loading()) {
      return null;
    }
    const longestActiveLegacy = this.discountService
      .discounts()
      .filter((d) => d.active && !d.isAutomatic && d.scope !== 'membership')
      .reduce((max, d) => Math.max(max, (d.code || '').trim().length), 0);
    return Math.max(this.DISCOUNT_CODE_MAX_LENGTH, longestActiveLegacy);
  });

  onDiscountInput(rawValue: string): void {
    const raw = String(rawValue || '');
    const maxLen = this.effectiveDiscountCodeMaxLength();
    const clamped = maxLen !== null ? raw.slice(0, maxLen) : raw;
    this.discountInput.set(clamped);
    if (!clamped.trim()) {
      this.discountError.set(null);
    }
  }

  async applyDiscount(): Promise<void> {
    const maxLen = this.effectiveDiscountCodeMaxLength();
    const trimmed = this.discountInput().trim();
    const raw = maxLen !== null ? trimmed.slice(0, maxLen) : trimmed;
    if (!raw) {
      this.discountError.set('Ingresá un código.');
      return;
    }

    const exp = this.experience();
    const subtotal = this.subtotal();

    this.newsletter.enforcePlenoExpiration();
    const memberTier = this.newsletter.getEffectiveMemberTier(
      this.checkoutMember() ?? this.newsletter.currentMember(),
    );

    // 1. Validar dinámicamente con DiscountService (Supabase)
    const result = await this.discountService.validateDiscount(
      raw,
      exp?.id,
      exp?.slug,
      subtotal,
      exp?.providerId,
      { memberTier },
    );

    if (result.valid && result.discount) {
      const d = result.discount;
      const label =
        d.discountType === 'percentage'
          ? `${d.discountValue}% OFF (${d.name})`
          : `$${d.discountValue.toLocaleString('es-AR')} OFF (${d.name})`;

      this.appliedDiscount.set({
        code: d.code,
        label,
        percentOff: d.discountType === 'percentage' ? d.discountValue : 0,
        fixedAmountArs: d.discountType === 'fixed_amount' ? d.discountValue : undefined,
        rawDiscount: d,
      });
      this.calculatedDiscountArs.set(null);
      this.dismissedAutoDiscountExpId.set(null);
      this.discountError.set(null);
      this.discountInput.set('');
      return;
    }

    // Si el sistema administrado conoce el código pero lo rechazó (inactivo, vencido, alcance, límite de usos o monto no válido),
    // preservar el rechazo y no aplicar fallbacks estáticos obsoletos.
    const dbCodeExists = result.codeExists ?? Boolean(result.discount);
    if (dbCodeExists) {
      this.discountError.set(result.error || 'Código no disponible para esta reserva.');
      return;
    }

    // 2. Solo recurrir al fallback de cupón predefinido o socio fundador si el sistema administrado no conoce el código
    const fallback = findDiscountCode(raw) ?? this.newsletter.findMemberDiscount(raw);
    if (fallback) {
      this.appliedDiscount.set({
        code: fallback.code,
        label: fallback.label,
        percentOff: fallback.percentOff,
      });
      this.calculatedDiscountArs.set(null);
      this.dismissedAutoDiscountExpId.set(null);
      this.discountError.set(null);
      this.discountInput.set('');
      return;
    }

    this.discountError.set(result.error || 'Código inválido o vencido.');
  }

  removeDiscount(): void {
    const exp = this.experience();
    if (exp) {
      this.dismissedAutoDiscountExpId.set(exp.id || exp.slug);
    }
    this.appliedDiscount.set(undefined);
    this.calculatedDiscountArs.set(null);
    this.discountError.set(null);
  }

  onDiscountKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    if (!this.discountInput().trim()) return;
    this.applyDiscount();
  }

  readonly receiptFile = signal<File | null>(null);
  readonly receiptPreview = signal<string | null>(null);
  readonly receiptError = signal<string | null>(null);
  readonly isDragging = signal(false);
  readonly previewModalOpen = signal(false);

  private readonly formStatus = toSignal(this.form.statusChanges, {
    initialValue: this.form.status,
  });

  private isFormValidForSubmission(): boolean {
    if (this.formStatus() === 'VALID') return true;
    if (this.hasNoFixedDates()) {
      const c = this.form.controls;
      return (
        c.fullName.valid &&
        c.email.valid &&
        c.dni.valid &&
        c.phone.valid &&
        c.participants.valid
      );
    }
    return false;
  }

  readonly canSubmit = computed(() => {
    if (this.submitting() || this.isBookingBlocked()) return false;
    if (this.isLodging()) {
      if (!this.isCheckOutValid() || !this.form.controls.date.value) {
        return false;
      }
      const exp = this.experience();
      const inD = this.checkInDate();
      const outD = this.checkOutDate();
      const participants = Number(this.formValue().participants) || 1;
      if (exp && inD && outD) {
        const stayCheck = this.store.isStayAvailable(exp, inD, outD, participants);
        if (!stayCheck.available) return false;
      }
    }
    const valid = this.isFormValidForSubmission();
    if (this.paymentMethod() === 'mercadopago') {
      return valid;
    }
    return valid && this.receiptFile() !== null;
  });

  async submitMercadoPago(): Promise<void> {
    if (isPastExperience(this.experience())) {
      this.submitError.set('Esta experiencia ya finalizó y no admite nuevas reservas.');
      return;
    }
    if (this.isBookingBlocked()) return;
    if (this.hasNoFixedDates()) {
      const currentVal = this.form.controls.date.value;
      if (!currentVal || !currentVal.startsWith('A coordinar')) {
        this.form.controls.date.setValue(this.defaultNoFixedDateValue());
      }
      this.form.controls.date.clearValidators();
      this.form.controls.date.updateValueAndValidity();
    }
    this.form.markAllAsTouched();
    if (this.isLodging()) {
      const inD = this.checkInDate();
      const outD = this.checkOutDate();
      if (!inD || !outD) {
        this.form.controls.date.setValue('');
        this.form.controls.date.setErrors({ required: true });
        this.form.controls.date.markAsTouched();
        this.submitError.set('Por favor seleccioná las fechas de check-in y check-out de la estadía.');
        return;
      }
      if (outD <= inD) {
        this.form.controls.date.setValue('');
        this.form.controls.date.setErrors({ invalidCheckOut: true });
        this.form.controls.date.markAsTouched();
        this.submitError.set('La fecha de check-out debe ser posterior a la fecha de check-in.');
        return;
      }
    }
    if (this.form.invalid || this.submitting()) return;
    this.submitting.set(true);
    this.submitError.set(null);

    const value = this.form.getRawValue();
    const exp = this.experience();
    if (!exp) {
      this.submitting.set(false);
      return;
    }

    // Revalidar disponibilidad y cupos de la experiencia reutilizando las validaciones del flujo de transferencias
    if (exp.status !== 'publicada') {
      this.submitError.set('La experiencia no está disponible.');
      this.submitting.set(false);
      return;
    }

    const participants = Number(value.participants);
    const activePack = this.selectedPricingPack();
    const selectedPackIdSnapshot = activePack?.id || null;
    const appliedDiscountSnapshot = this.appliedDiscount();
    const discountArsSnapshot = this.discountArs();
    const baseTotalSnapshot = this.baseTotal();
    const surchargeArsSnapshot = this.mercadoPagoSurchargeArs();
    const totalSnapshot = this.total();
    const maxParticipantsAllowed = Math.max(
      MAX_PARTICIPANTS_PER_BOOKING,
      activePack?.seats ?? 0,
    );
    if (
      !Number.isInteger(participants) ||
      participants < 1 ||
      participants > maxParticipantsAllowed
    ) {
      this.submitError.set('Cantidad de personas inválida.');
      this.submitting.set(false);
      return;
    }

    if (this.isLodging()) {
      const inD = this.checkInDate();
      const outD = this.checkOutDate();
      if (inD && outD) {
        const stayCheck = this.store.isStayAvailable(exp, inD, outD, participants);
        if (!stayCheck.available) {
          this.submitError.set(
            `Las siguientes noches no tienen disponibilidad: ${stayCheck.unavailableNights.join(', ')}. Por favor seleccioná otras fechas.`,
          );
          this.submitting.set(false);
          return;
        }
      }
    } else {
      if (value.date && value.date.startsWith('A coordinar')) {
        if (!this.hasNoFixedDates()) {
          this.submitError.set('La modalidad a coordinar no está habilitada para esta experiencia.');
          this.submitting.set(false);
          return;
        }
      } else {
        if (
          exp.dates &&
          exp.dates.length > 0 &&
          !exp.dates.includes(value.date)
        ) {
          this.submitError.set('La fecha elegida no está disponible.');
          this.submitting.set(false);
          return;
        }

        if (this.store.isDateClosed(exp, value.date)) {
          this.submitError.set('La fecha elegida se encuentra cerrada para nuevas reservas.');
          this.submitting.set(false);
          return;
        }

        if (
          exp.dates &&
          exp.dates.length > 0 &&
          participants > this.seatsForSelectedDate()
        ) {
          this.submitError.set('No quedan cupos suficientes para esa fecha.');
          this.submitting.set(false);
          return;
        }
      }
    }

    let bookingRef = '';
    try {
      const authenticatedMember = await this.newsletter.getAuthenticatedMember();
      const normalizedEmail = value.email.trim().toLowerCase();
      if (
        isSupabaseConfigured() &&
        (!authenticatedMember || authenticatedMember.email.toLowerCase() !== normalizedEmail)
      ) {
        this.submitError.set(
          'La sesión no coincide con el email de la reserva. Volvé a vincular Google e intentá nuevamente.',
        );
        this.submitting.set(false);
        return;
      }
      if (isSupabaseConfigured() && authenticatedMember) {
        const profileResult = await this.newsletter.updateMemberProfile({
          fullName: value.fullName,
          dni: value.dni,
          phone: value.phone,
          experiencesWishlist: authenticatedMember.experiencesWishlist,
          experiencesOther: authenticatedMember.experiencesOther,
        });
        if (!profileResult.success) {
          this.submitError.set(
            profileResult.message || 'No pudimos actualizar tus datos de perfil.',
          );
          this.submitting.set(false);
          return;
        }
        if (profileResult.entry) {
          this.checkoutMember.set(profileResult.entry);
        }
      }

      bookingRef = this.store.buildReference(exp.slug);

      // Si existía una reserva previa abandonada en la sesión actual, liberarla antes de generar una nueva
      try {
        const rawPrev = sessionStorage.getItem('mp_pending_booking');
        if (rawPrev) {
          const prevBooking = JSON.parse(rawPrev);
          if (prevBooking?.reference && prevBooking.reference !== bookingRef) {
            void this.store.releaseMercadoPagoPending(
              prevBooking.reference,
              'reemplazado_por_nuevo_checkout',
            );
          }
        }
      } catch {
        // ignore
      }

      // 1. Crear primero la preferencia en Mercado Pago para no bloquear cupos si la pasarela falla
      const prov =
        (exp.providerId ? this.store.getProviderById(exp.providerId) : undefined) ||
        (exp.providerEmail ? this.store.getProviderByEmail(exp.providerEmail) : undefined) ||
        (exp.providerSlug ? this.store.getProviderBySlug(exp.providerSlug) : undefined);
      const res = await fetch('/api/mercadopago', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create-preference',
          experienceId: exp.id,
          experienceTitle: exp.title,
          experienceSlug: exp.slug,
          date: value.date,
          participants,
          stayLength: this.isLodging() ? this.selectedNights() : undefined,
          pricingPackId: selectedPackIdSnapshot,
          baseAmountArs: baseTotalSnapshot,
          surchargeArs: surchargeArsSnapshot,
          totalAmountArs: totalSnapshot,
          discountCode: appliedDiscountSnapshot?.code,
          bookingReference: bookingRef,
          payer: {
            name: value.fullName,
            email: value.email,
            phone: value.phone,
            dni: value.dni,
          },
          providerId: exp.providerId || prov?.id,
          providerCollectorId: exp.mpCollectorId || prov?.mpCollectorId,
        }),
      });

      let data: any = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }

      if (!res.ok || !data || !data.init_point) {
        throw new Error(
          data?.error || data?.message || 'No se pudo iniciar el checkout con Mercado Pago.',
        );
      }

      // 2. Con la preferencia confirmada, persistir la reserva pendiente en el servidor antes de redirigir
      await this.store.submitMercadoPagoPending({
        experienceId: exp.id,
        date: value.date,
        participants,
        amountArs: totalSnapshot,
        baseAmountArs: baseTotalSnapshot,
        surchargeArs: surchargeArsSnapshot,
        discountCode: appliedDiscountSnapshot?.code,
        discountArs: discountArsSnapshot,
        fullName: value.fullName.trim(),
        email: (authenticatedMember?.email ?? normalizedEmail).trim().toLowerCase(),
        dni: value.dni.trim(),
        phone: value.phone.trim(),
        reference: bookingRef,
      });

      // 3. Guardar en sesión y redirigir al checkout oficial de Mercado Pago
      if (typeof window !== 'undefined') {
        const pendingBooking = {
          experienceId: exp.id,
          experienceTitle: exp.title,
          experienceSlug: exp.slug,
          date: value.date,
          participants,
          stayLength: this.isLodging() ? this.selectedNights() : undefined,
          pricingPackId: selectedPackIdSnapshot,
          baseAmountArs: baseTotalSnapshot,
          surchargeArs: surchargeArsSnapshot,
          totalAmountArs: totalSnapshot,
          discountCode: appliedDiscountSnapshot?.code,
          discountArs: discountArsSnapshot,
          fullName: value.fullName.trim(),
          email: (authenticatedMember?.email ?? normalizedEmail).trim().toLowerCase(),
          dni: value.dni.trim(),
          phone: value.phone.trim(),
          reference: bookingRef,
          preferenceId: data.preference_id,
        };
        try {
          sessionStorage.setItem('mp_pending_booking', JSON.stringify(pendingBooking));
        } catch {
          // ignore storage error
        }
        window.location.href = data.init_point;
      }
    } catch (err: unknown) {
      if (bookingRef) {
        void this.store.releaseMercadoPagoPending(bookingRef, 'error_inicio_checkout');
      }
      console.error('[ExperiencePayment] Error al iniciar pago con Mercado Pago:', err);
      this.submitError.set(
        this.sanitizePaymentError(
          err,
          'Error al conectar con la pasarela de pagos. Por favor intentá de nuevo más tarde o aboná por transferencia.',
        ),
      );
      this.submitting.set(false);
    }
  }

  readonly copied = signal<'cbu' | 'monto' | null>(null);
  readonly submitting = signal(false);
  readonly submitError = signal<string | null>(null);
  readonly confirmation = signal<TransferSubmission | null>(null);

  readonly resolvedTransferProvider = signal<ProviderUser | null>(null);
  readonly isLoadingTransferProvider = signal<boolean>(false);
  readonly isLoadingTransferDetails = computed<boolean>(
    () => this.isLoadingTransferProvider() || (!this.experience() && this.expService.isLoading()),
  );
  private transferProviderLoadGeneration = 0;
  private lastTransferProviderLookupKey: string | null = null;
  private readonly destroyRef = inject(DestroyRef);

  readonly computedTransferDestination = computed<PublicPaymentDestination>(() => {
    const exp = this.experience();
    const slug = this.slug();
    const liveExp =
      this.expService.getPublishedExperienceBySlug(slug) ||
      this.expService.getExperienceBySlug(slug);

    return this.store.getPublicPaymentDetails(exp || liveExp, this.resolvedTransferProvider());
  });

  get transferDestination() {
    return this.computedTransferDestination();
  }

  get cbu(): string {
    return this.computedTransferDestination().cbu;
  }

  get cbuGroups(): string[] {
    const cbuVal = this.cbu;
    if (!/^\d{22}$/.test(cbuVal)) {
      return [cbuVal];
    }
    return cbuVal.match(/.{1,4}/g) ?? [cbuVal];
  }

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.transferProviderLoadGeneration += 1;
    });

    effect(() => {
      const exp = this.experience();
      if (!exp) {
        this.transferProviderLoadGeneration += 1;
        this.resolvedTransferProvider.set(null);
        this.isLoadingTransferProvider.set(false);
        this.lastTransferProviderLookupKey = null;
        return;
      }

      if (
        isClubExperience({
          slug: exp.slug,
          providerSlug: exp.providerSlug,
          providerEmail: exp.providerEmail,
          providerName: exp.providerName,
        }) ||
        !this.expService.hasPrivilegedSession() ||
        !exp.providerCbuAlias
      ) {
        this.transferProviderLoadGeneration += 1;
        this.resolvedTransferProvider.set(null);
        this.isLoadingTransferProvider.set(false);
        this.lastTransferProviderLookupKey = null;
        return;
      }

      const cached =
        (exp.providerId ? this.store.getProviderById(exp.providerId) : undefined) ||
        (exp.providerEmail ? this.store.getProviderByEmail(exp.providerEmail) : undefined) ||
        (exp.providerSlug ? this.store.getProviderBySlug(exp.providerSlug) : undefined);

      if (cached && (cached.accountHolder?.trim() || cached.name?.trim())) {
        this.transferProviderLoadGeneration += 1;
        this.resolvedTransferProvider.set(cached);
        this.isLoadingTransferProvider.set(false);
        this.lastTransferProviderLookupKey = null;
        return;
      }

      const lookupKey = (exp.providerSlug || exp.providerEmail || exp.providerId || '').trim();
      if (!lookupKey || !isSupabaseConfigured()) {
        this.transferProviderLoadGeneration += 1;
        this.resolvedTransferProvider.set(null);
        this.isLoadingTransferProvider.set(false);
        this.lastTransferProviderLookupKey = null;
        return;
      }

      if (this.lastTransferProviderLookupKey === lookupKey) return;
      this.lastTransferProviderLookupKey = lookupKey;

      const generation = ++this.transferProviderLoadGeneration;
      this.isLoadingTransferProvider.set(true);
      void this.store
        .getPublicProvider(lookupKey)
        .then((prov) => {
          if (generation !== this.transferProviderLoadGeneration) return;
          this.resolvedTransferProvider.set(prov);
        })
        .catch(() => {
          if (generation !== this.transferProviderLoadGeneration) return;
          this.resolvedTransferProvider.set(null);
        })
        .finally(() => {
          if (generation === this.transferProviderLoadGeneration) {
            this.isLoadingTransferProvider.set(false);
          }
        });
    });

    effect(() => {
      const currentSlug = this.slug();
      const exp = this.experience();
      if (!currentSlug || !exp?.slug) return;
      const isHosp = this.isLodging() || exp.category === 'hospedajes';
      const basePath = isHosp ? '/experiencias/hospedajes' : '/experiencias';
      const hasMpReturn = this.hasMercadoPagoReturn() || Boolean(this.confirmation());
      if (isPastExperience(exp)) {
        if (hasMpReturn) {
          return;
        }
        void this.router.navigate([basePath, exp.slug], {
          replaceUrl: true,
        });
        return;
      }
      const cleanCurrent = currentSlug.trim().toLowerCase();
      const cleanCanonical = exp.slug.trim().toLowerCase();
      if (cleanCurrent !== cleanCanonical) {
        void this.router.navigate([basePath, exp.slug, 'pago'], {
          replaceUrl: true,
          queryParamsHandling: 'preserve',
        });
      }
    });

    effect(() => {
      if (this.isLodging()) return;
      const noFixed = this.hasNoFixedDates();
      const currentVal = this.form.controls.date.value;
      if (noFixed) {
        const defaultVal = this.defaultNoFixedDateValue();
        if (!currentVal || !currentVal.startsWith('A coordinar')) {
          this.form.controls.date.setValue(defaultVal);
        }
        this.form.controls.date.clearValidators();
        this.form.controls.date.updateValueAndValidity();
      } else {
        this.form.controls.date.setValidators([Validators.required]);
        if (currentVal && currentVal.startsWith('A coordinar')) {
          this.form.controls.date.setValue('');
        }
        this.form.controls.date.updateValueAndValidity();
      }
    });

    // Animación secuencial en loop sobre las fechas disponibles cuando aún no se seleccionó ninguna
    effect((onCleanup) => {
      const items = this.dateAttentionItems();
      const hasSelected = Boolean(this.selectedDayPart() || this.formValue().date);
      if (typeof window === 'undefined' || hasSelected || items.length === 0) {
        this.pulsingDateKey.set(null);
        return;
      }

      if (items.length === 1) {
        this.pulsingDateKey.set(items[0].key);
        onCleanup(() => {
          this.pulsingDateKey.set(null);
        });
        return;
      }

      let timerId: ReturnType<typeof setTimeout> | null = null;
      let cancelled = false;
      let currentIdx = 0;

      const scheduleNext = () => {
        if (cancelled) return;
        const current = items[currentIdx];
        this.pulsingDateKey.set(current.key);
        timerId = setTimeout(() => {
          currentIdx = (currentIdx + 1) % items.length;
          scheduleNext();
        }, current.durationMs);
      };

      scheduleNext();

      onCleanup(() => {
        cancelled = true;
        if (timerId !== null) {
          clearTimeout(timerId);
          timerId = null;
        }
        this.pulsingDateKey.set(null);
      });
    });

    // Pre-seleccionar fecha (y horario si corresponde) cuando viene desde ?date=... en la ficha de experiencia
    effect(() => {
      const exp = this.experience();
      const qDate = this.queryDateParam();
      if (!exp || !qDate || this.isBookingBlocked()) return;

      const key = `${exp.id || exp.slug}::${qDate}`;
      if (this.appliedQueryDateKey === key) return;

      if (this.isLodging()) {
        if (isValidDateKey(qDate) && qDate >= this.todayIso) {
          this.appliedQueryDateKey = key;
          const [y, m, d] = qDate.split('-').map(Number);
          const nextDay = new Date(y, m - 1, d + 1);
          const outStr = getLocalTodayIso(nextDay);
          this.checkInDate.set(qDate);
          this.checkOutDate.set(outStr);
          this.syncLodgingDateForm();
        }
        return;
      }

      const opts = this.dateOptions();
      if (opts.length === 0) return;

      const exactMatch = opts.find((o) => o.date === qDate && !o.isSoldOut);
      const dayMatch = isValidDateOrDateTimeKey(qDate)
        ? opts.find((o) => o.datePart === extractDatePart(qDate) && !o.isSoldOut)
        : undefined;
      const target = exactMatch ?? dayMatch;
      if (target) {
        this.appliedQueryDateKey = key;
        this.selectDate(target.date);
      }
    });

    // Auto-seleccionar pack si la experiencia tiene solo 1 pack promocional o su título/slug lo indica (solo durante inicialización)
    effect(() => {
      const exp = this.experience();
      const packs = this.availablePacksForSelectedDate();
      if (!exp || packs.length === 0) return;

      const currentSlug = exp.slug || exp.id || '';
      if (this.initializedPricingPackSlug !== currentSlug) {
        this.initializedPricingPackSlug = currentSlug;

        if (this.userExplicitlyChoseIndividualTariff) {
          return;
        }

        const isPromo = exp.slug.toLowerCase().includes('promo') || exp.title.toLowerCase().includes('promo');
        if (isPromo || packs.length === 1) {
          const packToSelect = packs.find((p) => p.label.toLowerCase().includes('promo')) || packs[0];
          if (packToSelect) {
            this.selectPricingPack(packToSelect);
          }
        }
      }
    });

    // Liberar reserva pendiente si el usuario cambia a transferencia bancaria
    effect(() => {
      const method = this.paymentMethod();
      if (method === 'transfer' && typeof window !== 'undefined') {
        try {
          const raw = sessionStorage.getItem('mp_pending_booking');
          if (raw) {
            const pending = JSON.parse(raw);
            if (pending?.reference) {
              void this.store.releaseMercadoPagoPending(pending.reference, 'cambio_a_transferencia');
            }
            sessionStorage.removeItem('mp_pending_booking');
          }
        } catch {
          // ignore
        }
      }
    });

    this.form.controls.participants.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        if (this.isLodging()) {
          this.syncLodgingDateForm();
        }
      });
  }

  ngOnInit(): void {
    void this.initializeCheckout();
  }

  private async initializeCheckout(): Promise<void> {
    try {
      await this.adminStore.loadClubProfile();
    } catch {
      // Ignorar fallback
    }
    if (!isSupabaseConfigured()) {
      this.authReady.set(true);
    }
    void this.store.releaseExpiredMercadoPagoPending();

    try {
      let member = null;
      if (isSupabaseConfigured()) {
        member = await this.newsletter.getAuthenticatedMember();
        this.checkoutMember.set(member);
        if (member && this.newsletter.consumeLoginSuccessFlag()) {
          this.triggerAuthSuccessFeedback();
        }
      }

      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const qMap = this.route.snapshot.queryParamMap;
        const urlStatus =
          params.get('status') ||
          params.get('collection_status') ||
          qMap.get('status') ||
          qMap.get('collection_status');
        const collectionId =
          params.get('collection_id') ||
          params.get('payment_id') ||
          qMap.get('collection_id') ||
          qMap.get('payment_id');

        if (urlStatus === 'rejected' || urlStatus === 'failure' || urlStatus === 'null') {
          let pendingBooking: any = null;
          try {
            const raw = sessionStorage.getItem('mp_pending_booking');
            if (raw) {
              pendingBooking = JSON.parse(raw);
            }
          } catch {
            pendingBooking = null;
          }

          if (pendingBooking?.reference) {
            void this.store.releaseMercadoPagoPending(
              pendingBooking.reference,
              urlStatus === 'rejected' ? 'rechazado_por_mercadopago' : 'cancelado_por_usuario',
            );
            try {
              sessionStorage.removeItem('mp_pending_booking');
            } catch {
              // ignore
            }
          }

          this.submitError.set('El pago fue cancelado o rechazado en Mercado Pago.');
          return;
        }

        if (collectionId) {
          const exp = this.experience();
          let pendingBooking: any = null;
          try {
            const raw = sessionStorage.getItem('mp_pending_booking');
            if (raw) {
              pendingBooking = JSON.parse(raw);
            }
          } catch {
            pendingBooking = null;
          }

          const targetExpId = exp?.id || pendingBooking?.experienceId;
          const targetExpSlug = exp?.slug || pendingBooking?.experienceSlug;
          const buyerEmail = (pendingBooking?.email || member?.email || '').trim().toLowerCase();

          // 1. Verificar el pago y su asociación a través del mecanismo del servidor
          let verifyData: any = null;
          try {
            const headers: Record<string, string> = { 'Content-Type': 'application/json' };
            const buyerToken = await this.store.getAuthToken();
            if (buyerToken) {
              headers['Authorization'] = `Bearer ${buyerToken}`;
            }

            const verifyRes = await fetch('/api/mercadopago', {
              method: 'POST',
              headers,
              body: JSON.stringify({
                action: 'verify-payment',
                paymentId: collectionId,
                experienceId: targetExpId,
                experienceSlug: targetExpSlug,
                bookingReference: pendingBooking?.reference,
                email: buyerEmail,
              }),
            });

            verifyData = await verifyRes.json();
            if (!verifyRes.ok || !verifyData?.verified || verifyData?.status !== 'approved') {
              this.submitError.set(
                verifyData?.error ||
                'No se pudo verificar la aprobación del pago. Si el importe fue debitado, contactanos para registrar tus cupos.',
              );
              return;
            }
          } catch (netErr) {
            console.warn('[ExperiencePayment] Error al verificar el pago con el servidor:', netErr);
            this.submitError.set(
              'No pudimos verificar el pago con el servidor. Por favor, recargá la página o comunicate con el Club.',
            );
            return;
          }

          // 2. Con el pago verificado por el servidor, reflejar la reserva confirmada por el servidor
          const targetDate =
            pendingBooking?.date ||
            (exp && exp.dates.length > 0 ? exp.dates[0] : 'A coordinar');
          const targetParticipants =
            Number(pendingBooking?.participants) || 1;
          const targetTotal =
            Number(verifyData?.amountArs) ||
            Number(pendingBooking?.totalAmountArs) ||
            (exp ? exp.priceArs * targetParticipants : 0);
          const targetBase =
            Number(pendingBooking?.baseAmountArs) || targetTotal;
          const targetSurcharge =
            Number(pendingBooking?.surchargeArs) || 0;
          const targetDiscountCode =
            pendingBooking?.discountCode;
          const targetDiscountArs =
            Number(pendingBooking?.discountArs) || 0;
          const targetFullName =
            pendingBooking?.fullName || member?.fullName || 'Explorador';
          const targetEmail =
            pendingBooking?.email || member?.email || '';
          const targetDni =
            pendingBooking?.dni || member?.dni || '';
          const targetPhone =
            pendingBooking?.phone || member?.phone || '';

          try {
            if (verifyData?.booking) {
              const b = verifyData.booking;
              const confirmedSubmission: TransferSubmission = {
                id: b.id ? `sub-${b.id}` : `mp-${collectionId}`,
                reference:
                  b.reference ||
                  pendingBooking?.reference ||
                  `MP-${collectionId}`,
                displayReference: `MP-${String(collectionId).slice(-6).toUpperCase()}`,
                experienceId: b.experience_id || targetExpId || 'exp',
                experienceTitle:
                  b.experience_title ||
                  exp?.title ||
                  pendingBooking?.experienceTitle ||
                  'Experiencia en Catamarca',
                date: b.selected_date || b.date || targetDate,
                participants: Number(b.participants) || targetParticipants,
                amountArs: targetTotal,
                discountCode: b.discount_code || targetDiscountCode,
                discountArs:
                  b.discount_ars !== undefined ? Number(b.discount_ars) : targetDiscountArs,
                surchargeArs: targetSurcharge,
                paymentMethod: 'mercadopago',
                mpPaymentId: collectionId,
                fullName: b.full_name || targetFullName,
                email: b.email || targetEmail,
                dni: b.dni || targetDni,
                phone: b.phone || targetPhone,
                receipt: {
                  fileName: b.receipt_file_name || MP_TRANSFER_RECEIPT.fileName,
                  mimeType: b.receipt_mime_type || MP_TRANSFER_RECEIPT.mimeType,
                  sizeBytes: Number(b.receipt_size_bytes) || 0,
                  url: b.receipt_url || MP_TRANSFER_RECEIPT.url,
                },
                status: 'aprobado',
                submittedAt: b.created_at || b.submitted_at || new Date().toISOString(),
                reviewedAt: b.reviewed_at || new Date().toISOString(),
              };

              this.store.recordConfirmedBooking(confirmedSubmission);
              this.confirmation.set(confirmedSubmission);
            } else {
              const submission = await this.store.registerMercadoPagoPayment({
                experienceId: targetExpId || 'exp',
                date: targetDate,
                participants: targetParticipants,
                stayLength: pendingBooking?.stayLength,
                amountArs: targetTotal,
                baseAmountArs: targetBase,
                surchargeArs: targetSurcharge,
                discountCode: targetDiscountCode,
                discountArs: targetDiscountArs,
                fullName: targetFullName,
                email: targetEmail,
                dni: targetDni,
                phone: targetPhone,
                collectionId,
                reference: pendingBooking?.reference,
              });
              this.confirmation.set(submission);
            }
            try {
              sessionStorage.removeItem('mp_pending_booking');
            } catch {
              // ignore
            }
          } catch (regErr) {
            console.warn('[ExperiencePayment] Error registrando pago MP verificado:', regErr);
            this.submitError.set(
              'El pago fue verificado y aprobado por Mercado Pago pero ocurrió un error al asentar la reserva. Por favor contactanos para registrar tus cupos.',
            );
          }
        }
      }
    } catch {
      this.authError.set('No pudimos verificar tu cuenta. Intentá nuevamente.');
    } finally {
      this.authReady.set(true);
    }
  }

  private triggerAuthSuccessFeedback(): void {
    if (this.authSuccessTimer) {
      clearTimeout(this.authSuccessTimer);
    }

    this.showAuthSuccessNotification.set(true);
    this.newsletter.profileSuccessHighlight.set(true);
    this.authSuccessTimer = setTimeout(() => {
      this.showAuthSuccessNotification.set(false);
      this.newsletter.profileSuccessHighlight.set(false);
      this.authSuccessTimer = null;
    }, AUTH_SUCCESS_FEEDBACK_DURATION_MS);
  }

  readonly requiresGoogle = computed(() => !this.checkoutMember());

  async linkGoogleAccount(): Promise<void> {
    this.authError.set(null);
    const exp = this.experience();
    const currentPath =
      typeof window !== 'undefined'
        ? window.location.pathname + window.location.search
        : exp?.slug
          ? `/experiencias/${exp.slug}/pago`
          : undefined;

    if (currentPath) {
      this.newsletter.saveAuthReturnUrl(currentPath);
    }

    const redirectTo =
      typeof window !== 'undefined'
        ? `${window.location.origin}${currentPath || window.location.pathname}`
        : undefined;

    const result = await this.newsletter.signInWithGoogle(redirectTo);
    if (!result.success) {
      this.authError.set(result.message);
    } else {
      const member = await this.newsletter.getAuthenticatedMember();
      this.checkoutMember.set(member);
      if (member) {
        this.triggerAuthSuccessFeedback();
      }
    }
  }

  async copy(value: string, kind: 'cbu' | 'monto'): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      this.copied.set(kind);
      setTimeout(() => this.copied.set(null), 2000);
    } catch {
      this.copied.set(null);
    }
  }

  selectOpenDateOption(val: string): void {
    this.form.controls.date.setValue(val);
    const currentPackId = this.selectedPricingPackId();
    if (currentPackId) {
      const stillValid = this.availablePacksForSelectedDate().find(
        (p) => p.id === currentPackId,
      );
      if (!stillValid) {
        this.selectPricingPack(null);
      }
    }
  }

  selectDate(date: string): void {
    this.form.controls.date.setValue(date);
    const available = this.seatsForSelectedDate();
    const currentPackId = this.selectedPricingPackId();
    if (currentPackId) {
      const stillValid = this.availablePacksForSelectedDate().find(
        (p) => p.id === currentPackId && (this.hasNoFixedDates() || available >= p.seats),
      );
      if (!stillValid) {
        this.selectPricingPack(null);
      }
    }
    if (this.form.controls.participants.value > available) {
      this.form.controls.participants.setValue(Math.max(1, available));
    }
  }

  selectPricingPack(pack: ExperiencePricingPack | null): void {
    if (this.submitting()) return;
    if (!pack) {
      this.userExplicitlyChoseIndividualTariff = true;
      this.selectedPricingPackId.set(null);
      this.form.controls.participants.setValidators([
        Validators.required,
        Validators.min(1),
        Validators.max(MAX_PARTICIPANTS_PER_BOOKING),
      ]);
      if (this.form.controls.participants.value > MAX_PARTICIPANTS_PER_BOOKING) {
        this.form.controls.participants.setValue(MAX_PARTICIPANTS_PER_BOOKING);
      }
      this.form.controls.participants.updateValueAndValidity();
      return;
    }
    this.userExplicitlyChoseIndividualTariff = false;
    if (!this.hasNoFixedDates() && this.seatsForSelectedDate() < pack.seats) {
      return;
    }

    if (this.hasNoFixedDates() && Array.isArray(pack.validWeekdays) && pack.validWeekdays.length > 0) {
      const isWeekdayPack = pack.validWeekdays.some((w) => w >= 1 && w <= 5);
      const isWeekendPack = pack.validWeekdays.some((w) => w === 0 || w === 6);
      const curr = (this.form.controls.date.value || '').toLowerCase();
      const isCurrWeekday = curr.includes('lunes a viernes') || curr.includes('hábiles');
      const isCurrWeekend = curr.includes('fin de semana') || curr.includes('fines de semana');

      const isCurrentCompatible =
        (isCurrWeekday && isWeekdayPack) ||
        (isCurrWeekend && isWeekendPack);

      if (!isCurrentCompatible) {
        if (isWeekdayPack) {
          this.form.controls.date.setValue('A coordinar (Lunes a Viernes)');
        } else if (isWeekendPack) {
          this.form.controls.date.setValue('A coordinar (Fines de semana y feriados)');
        }
      }
    }

    this.selectedPricingPackId.set(pack.id);
    this.form.controls.participants.setValidators([
      Validators.required,
      Validators.min(1),
      Validators.max(Math.max(MAX_PARTICIPANTS_PER_BOOKING, pack.seats)),
    ]);
    this.form.controls.participants.setValue(pack.seats);
    this.form.controls.participants.updateValueAndValidity();
  }

  getPackSavingsArs(pack: ExperiencePricingPack): number {
    const unit = this.experience()?.priceArs ?? 0;
    if (unit <= 0 || pack.seats < 1) return 0;
    return Math.max(0, unit * pack.seats - pack.totalPriceArs);
  }

  getDatePromoLabel(isoDate: string): string | null {
    const packs = this.experience()?.pricingPacks || [];
    const matching = packs.find((p) => isPricingPackValidForDate(p, isoDate));
    return matching ? matching.label : null;
  }

  onFileInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.setReceipt(input.files?.[0] ?? null);
    input.value = '';
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.isDragging.set(true);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.isDragging.set(false);
    this.setReceipt(event.dataTransfer?.files?.[0] ?? null);
  }

  removeReceipt(): void {
    const preview = this.receiptPreview();
    if (preview) URL.revokeObjectURL(preview);
    this.receiptFile.set(null);
    this.receiptPreview.set(null);
  }

  private setReceipt(file: File | null): void {
    if (!file) return;
    const error = validateReceiptFile(file);
    this.receiptError.set(error);
    if (error) return;
    this.removeReceipt();
    this.receiptFile.set(file);
    if (file.type.startsWith('image/') || file.type === 'application/pdf') {
      this.receiptPreview.set(URL.createObjectURL(file));
    }
  }

  fieldInvalid(name: keyof typeof this.form.controls): boolean {
    const control = this.form.controls[name];
    return control.invalid && (control.touched || control.dirty);
  }

  formatSize(bytes: number): string {
    return bytes < 1024 * 1024
      ? `${Math.round(bytes / 1024)} KB`
      : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  async submit(): Promise<void> {
    if (isPastExperience(this.experience())) {
      this.submitError.set('Esta experiencia ya finalizó y no admite nuevas reservas.');
      return;
    }
    if (this.isBookingBlocked()) return;
    this.submitError.set(null);
    if (this.hasNoFixedDates()) {
      const currentVal = this.form.controls.date.value;
      if (!currentVal || !currentVal.startsWith('A coordinar')) {
        this.form.controls.date.setValue(this.defaultNoFixedDateValue());
      }
      this.form.controls.date.clearValidators();
      this.form.controls.date.updateValueAndValidity();
    }
    this.form.markAllAsTouched();
    const exp = this.experience();
    if (isPastExperience(exp)) {
      this.submitError.set('Esta experiencia ya finalizó y no admite nuevas reservas.');
      return;
    }
    const file = this.receiptFile();
    if (!file) {
      this.receiptError.set('Adjuntá el comprobante de la transferencia.');
    }
    if (this.isLodging()) {
      const inD = this.checkInDate();
      const outD = this.checkOutDate();
      if (!inD || !outD) {
        this.form.controls.date.setValue('');
        this.form.controls.date.setErrors({ required: true });
        this.form.controls.date.markAsTouched();
        this.submitError.set('Por favor seleccioná las fechas de check-in y check-out de la estadía.');
        return;
      }
      if (outD <= inD) {
        this.form.controls.date.setValue('');
        this.form.controls.date.setErrors({ invalidCheckOut: true });
        this.form.controls.date.markAsTouched();
        this.submitError.set('La fecha de check-out debe ser posterior a la fecha de check-in.');
        return;
      }
      if (exp && inD && outD) {
        const stayCheck = this.store.isStayAvailable(
          exp,
          inD,
          outD,
          Number(this.form.controls.participants.value) || 1,
        );
        if (!stayCheck.available) {
          this.submitError.set(
            `Las siguientes noches no tienen disponibilidad: ${stayCheck.unavailableNights.join(', ')}. Por favor seleccioná otras fechas.`,
          );
          return;
        }
      }
    }
    if (!this.isLodging() && this.form.controls.date.value?.startsWith('A coordinar') && !this.hasNoFixedDates()) {
      this.submitError.set('La modalidad a coordinar no está habilitada para esta experiencia.');
      return;
    }
    if (!exp || this.form.invalid || !file) return;

    this.submitting.set(true);
    try {
      const value = this.form.getRawValue();
      const authenticatedMember = await this.newsletter.getAuthenticatedMember();
      const normalizedEmail = value.email.trim().toLowerCase();
      if (
        isSupabaseConfigured() &&
        (!authenticatedMember || authenticatedMember.email.toLowerCase() !== normalizedEmail)
      ) {
        this.submitError.set(
          'La sesión no coincide con el email de la reserva. Volvé a vincular Google e intentá nuevamente.',
        );
        return;
      }
      if (isSupabaseConfigured() && authenticatedMember) {
        const profileResult = await this.newsletter.updateMemberProfile({
          fullName: value.fullName,
          dni: value.dni,
          phone: value.phone,
          experiencesWishlist: authenticatedMember.experiencesWishlist,
          experiencesOther: authenticatedMember.experiencesOther,
        });
        if (!profileResult.success) {
          this.submitError.set(
            profileResult.message || 'No pudimos actualizar tus datos de perfil.',
          );
          return;
        }
        if (profileResult.entry) {
          this.checkoutMember.set(profileResult.entry);
        }
      }
      const applied = this.appliedDiscount();
      const submission = await this.store.submitTransfer({
        experienceId: exp.id,
        date: value.date,
        participants: Number(value.participants),
        stayLength: this.isLodging() ? this.selectedNights() : undefined,
        fullName: value.fullName,
        email: authenticatedMember?.email ?? normalizedEmail,
        dni: value.dni,
        phone: value.phone,
        discountCode: applied?.code,
        discountArs: this.discountArs(),
        validatedDiscount: applied?.rawDiscount,
        pricingPackId: this.selectedPricingPack()?.id,
        receiptFile: file,
      });
      if (applied?.code) {
        void this.discountService.incrementDiscountUses(
          applied.code,
          (submission as any)?.reference || null,
        );
      }
      this.confirmation.set(submission);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      console.error('[ExperiencePayment] Error al enviar comprobante de pago:', error);
      this.submitError.set(
        this.sanitizePaymentError(
          error,
          'No pudimos registrar tu comprobante en este momento. Por favor, intentá de nuevo más tarde o comunicate con el Club.',
        ),
      );
    } finally {
      this.submitting.set(false);
    }
  }

  private sanitizePaymentError(error: unknown, fallbackMessage: string): string {
    if (!(error instanceof Error) || !error.message) {
      return fallbackMessage;
    }
    const msg = error.message.trim();
    const isTechnical =
      /row-level security|supabase|storage|violates|policy|permission denied|syntax error|internal server error|failed to fetch|networkerror|database|sql/i.test(
        msg,
      );
    return isTechnical ? fallbackMessage : msg;
  }

  readonly handleBack = (): boolean => {
    if (this.previewModalOpen()) {
      this.closePreviewModal();
      return true;
    }
    return false;
  };

  @HostListener('window:keydown.escape')
  onEscape(): void {
    if (this.previewModalOpen()) {
      this.closePreviewModal();
    }
  }

  @HostListener('window:popstate')
  onPopState(): void {
    if (this.previewModalOpen()) {
      this.previewModalOpen.set(false);
    }
  }

  openPreviewModal(): void {
    const file = this.receiptFile();
    if (file?.type === 'application/pdf') {
      const url = this.receiptPreview() || (typeof window !== 'undefined' ? URL.createObjectURL(file) : null);
      if (url && typeof window !== 'undefined') {
        window.open(url, '_blank');
      }
      return;
    }
    if (this.receiptPreview()) {
      this.previewModalOpen.set(true);
      if (typeof window !== 'undefined') {
        try {
          window.history.pushState({ receiptPreviewOpen: true }, '');
        } catch {
          // ignore
        }
      }
    }
  }

  closePreviewModal(): void {
    if (!this.previewModalOpen()) return;
    this.previewModalOpen.set(false);
    if (typeof window !== 'undefined' && window.history.state?.receiptPreviewOpen) {
      window.history.back();
    }
  }

  readonly whatsAppInquiryUrl = computed(() => {
    const exp = this.experience();
    const phone = exp?.providerPhone || '+54 9 383 456-7890';
    const cleanPhone = (phone || '').replace(/\D/g, '') || '5493834567890';
    const msg = encodeURIComponent(
      `Hola! Quisiera consultar por próximas fechas o salidas para la experiencia: "${exp?.title || 'Experiencia'}"`,
    );
    return `https://wa.me/${cleanPhone}?text=${msg}`;
  });

  getWhatsAppUrl(sub: TransferSubmission): string {
    const exp = this.experience();
    const provider =
      (exp?.providerId ? this.store.getProviderById(exp.providerId) : undefined) ||
      (exp?.providerEmail ? this.store.getProviderByEmail(exp.providerEmail) : undefined);
    const customPhone = exp?.providerPhone || provider?.phone;
    return this.notificationService.getWhatsAppNotificationUrl(sub, customPhone);
  }

  getGoogleCalendarUrl(sub: TransferSubmission): string {
    const exp = this.experience();
    const location = [exp?.meetingPoint, exp?.region].filter(Boolean).join(', ') || 'Catamarca, Argentina';
    const details = [
      `Reserva confirmada en Experiencias Club.`,
      `Código de reserva: ${sub.reference}`,
      `Participantes: ${sub.participants}`,
      exp?.providerName ? `Prestador: ${exp.providerName}` : '',
      exp?.slug ? `Ficha: https://experiencias.club/experiencias/${exp.slug}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    return buildGoogleCalendarUrl({
      title: sub.experienceTitle || exp?.title || 'Experiencia · Experiencias Club',
      date: sub.date,
      location,
      details,
    });
  }
}
