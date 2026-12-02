import { Component, computed, inject, input, output } from '@angular/core';
import { ActivityRecord, PaymentReceipt } from '../../../core/models/activity-history.model';
import { ExperienceService } from '../../../core/services/experience.service';
import { ProviderStoreService } from '../../../core/services/provider-store.service';
import {
  buildActivityGoogleCalendarUrl,
  resolveActivityProviderRoute,
  resolveExperienceRoute,
} from '../../utils/activity-routes.util';

@Component({
  selector: 'app-activity-card',
  standalone: true,
  styleUrl: './activity-card.component.css',
  template: `
    <article class="activity-card">
      <div
        class="activity-media"
        [style.background-image]="'url(' + activity().coverImage + ')'"
      ></div>

      <div class="activity-content">
        <div class="activity-tag-row">
          <span class="activity-status" [class]="activity().status">{{ statusLabel() }}</span>
          <span
            class="activity-region"
            [title]="activity().region + ' (' + activity().altitude + ')'"
          >
            {{ activity().region }} ({{ activity().altitude }})
          </span>
        </div>

        <h4 class="activity-title" [title]="activity().title">
          <a
            [href]="experienceRoute()"
            target="_blank"
            rel="noopener noreferrer"
            class="activity-title-link"
          >
            {{ activity().title }}
          </a>
        </h4>

        <p class="activity-provider" [title]="'Prestador: ' + activity().provider.name">
          Prestador:
          @if (providerRoute(); as route) {
            <a
              [href]="route"
              target="_blank"
              rel="noopener noreferrer"
              class="activity-provider-link"
              (click)="$event.stopPropagation()"
            >
              <strong>{{ activity().provider.name }}</strong>
            </a>
          } @else {
            <strong>{{ activity().provider.name }}</strong>
          }
        </p>

        <p
          class="activity-date"
          [title]="activity().dateLabel + ' · Recibo Nº ' + activity().receipt.receiptNumber"
        >
          {{ activity().dateLabel }} · Recibo Nº {{ activity().receipt.receiptNumber }}
        </p>
      </div>

      <div class="activity-actions">
        <span class="receipt-amount-hint">
          \${{ activity().receipt.amountArs.toLocaleString('es-AR') }} ARS
        </span>
        <div class="activity-btns-group">
          <button
            type="button"
            class="receipt-btn btn-receipt-doc"
            (click)="onOpenReceipt($event)"
          >
            <span>Ver Comprobante</span>
          </button>
          <a
            [href]="calendarUrl()"
            target="_blank"
            rel="noopener noreferrer"
            class="receipt-btn"
            (click)="$event.stopPropagation()"
            title="Agregar esta experiencia a Google Calendar"
          >
            <span>Agregar a Google Calendar</span>
          </a>
        </div>
      </div>
    </article>
  `,
})
export class ActivityCardComponent {
  private readonly experienceService = inject(ExperienceService);
  private readonly providerStore = inject(ProviderStoreService, { optional: true });

  readonly activity = input.required<ActivityRecord>();
  readonly detailedStatus = input<boolean>(false);
  readonly openReceipt = output<{ receipt: PaymentReceipt; event: Event }>();

  readonly statusLabel = computed(() => {
    const status = this.activity().status;
    if (!this.detailedStatus()) {
      return status === 'completada' ? 'Completada' : 'Confirmada';
    }
    if (status === 'completada') return 'Completada';
    if (status === 'confirmada') return 'Pago Confirmado';
    if (status === 'cancelada') return 'Pago Rechazado';
    return 'En Validación';
  });

  readonly experienceRoute = computed(() => {
    const act = this.activity();
    return resolveExperienceRoute(this.experienceService, act.experienceId, act.slug);
  });

  readonly providerRoute = computed(() => {
    const act = this.activity();
    const providers = this.providerStore ? this.providerStore.providers() : [];
    return resolveActivityProviderRoute(act, this.experienceService, providers);
  });

  readonly calendarUrl = computed(() => buildActivityGoogleCalendarUrl(this.activity()));

  onOpenReceipt(event: Event): void {
    this.openReceipt.emit({ receipt: this.activity().receipt, event });
  }
}
