import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivityHistoryService } from '../../../core/services/activity-history.service';
import { ExperienceService } from '../../../core/services/experience.service';
import { ProviderStoreService } from '../../../core/services/provider-store.service';
import { ActivityRecord, PaymentReceipt } from '../../../core/models/activity-history.model';
import {
  BreadcrumbComponent,
  BreadcrumbItem,
} from '../../../shared/components/breadcrumb/breadcrumb.component';
import { HeaderComponent } from '../../../shared/components/header/header.component';
import { FooterComponent } from '../../../shared/components/footer/footer.component';
import { ReceiptModalComponent } from '../../../shared/components/receipt-modal/receipt-modal.component';
import { ActivityCardComponent } from '../../../shared/components/activity-card/activity-card.component';
import {
  buildActivityGoogleCalendarUrl,
  resolveActivityProviderRoute,
  resolveExperienceRoute,
} from '../../../shared/utils/activity-routes.util';

export type ActivitySort = 'desc' | 'asc';

@Component({
  selector: 'app-activities-history',
  standalone: true,
  imports: [
    CommonModule,
    BreadcrumbComponent,
    HeaderComponent,
    FooterComponent,
    ReceiptModalComponent,
    ActivityCardComponent,
  ],
  templateUrl: './activities-history.component.html',
  styleUrls: ['./activities-history.component.css'],
})
export class ActivitiesHistoryComponent {
  readonly activityService = inject(ActivityHistoryService);
  private readonly experienceService = inject(ExperienceService);
  private readonly providerStore = inject(ProviderStoreService, { optional: true });
  mobileMenuOpen = false;

  readonly breadcrumbs: BreadcrumbItem[] = [
    { label: 'Inicio', url: '/' },
    { label: 'Mi Perfil', url: '/perfil' },
    { label: 'Actividades' },
  ];

  readonly searchQuery = signal<string>('');
  readonly dateFrom = signal('');
  readonly dateTo = signal('');
  readonly sortOrder = signal<ActivitySort>('desc');

  getExperienceRoute(experienceId: string, slug?: string): string {
    return resolveExperienceRoute(this.experienceService, experienceId, slug);
  }

  getActivityProviderRoute(act: ActivityRecord): string | null {
    const providers = this.providerStore ? this.providerStore.providers() : [];
    return resolveActivityProviderRoute(act, this.experienceService, providers);
  }

  openReceipt(receipt: PaymentReceipt): void {
    this.activityService.viewReceipt(receipt);
  }

  getActivityGoogleCalendarUrl(act: ActivityRecord): string {
    return buildActivityGoogleCalendarUrl(act);
  }

  readonly filteredActivities = computed<ActivityRecord[]>(() => {
    const query = this.searchQuery().trim().toLowerCase();
    const from = this.dateFrom() ? new Date(`${this.dateFrom()}T00:00:00`).getTime() : null;
    const to = this.dateTo() ? new Date(`${this.dateTo()}T23:59:59`).getTime() : null;
    let list = this.activityService.activities().filter((activity) => {
      const timestamp = this.parseActivityDate(activity.dateLabel);
      return (from === null || timestamp >= from) && (to === null || timestamp <= to);
    });

    if (query) {
      list = list.filter(
        (a) =>
          a.title.toLowerCase().includes(query) ||
          a.region.toLowerCase().includes(query) ||
          a.provider.name.toLowerCase().includes(query) ||
          (a.description ? a.description.toLowerCase().includes(query) : false),
      );
    }

    return [...list].sort((a, b) => {
      const difference = this.parseActivityDate(a.dateLabel) - this.parseActivityDate(b.dateLabel);
      return this.sortOrder() === 'asc' ? difference : -difference;
    });
  });

  private parseActivityDate(dateLabel: string): number {
    const match = dateLabel.match(/(\d{1,2}) de ([A-Za-zÁÉÍÓÚáéíóú]+), (\d{4})/);
    if (!match) return 0;

    const months: Record<string, number> = {
      enero: 0,
      febrero: 1,
      marzo: 2,
      abril: 3,
      mayo: 4,
      junio: 5,
      julio: 6,
      agosto: 7,
      septiembre: 8,
      octubre: 9,
      noviembre: 10,
      diciembre: 11,
    };
    const month = months[match[2].toLowerCase()];
    return month === undefined ? 0 : new Date(Number(match[3]), month, Number(match[1])).getTime();
  }
}
