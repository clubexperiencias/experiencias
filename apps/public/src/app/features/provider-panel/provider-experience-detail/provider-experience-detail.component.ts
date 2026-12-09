import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { ProviderStoreService } from '../../../core/services/provider-store.service';
import { ExperienceService } from '../../../core/services/experience.service';
import { ProviderExperience } from '../../../core/models/bank-transfer.model';
import { ArsPipe, FechaPipe } from '../../../shared/pipes/format.pipes';
import {
  combineDateAndTime,
  extractDatePart,
  getLocalTodayIso,
} from '../../../shared/utils/date.util';
import { ProviderExperienceAlbumModalComponent } from '../provider-experience-album-modal/provider-experience-album-modal.component';

@Component({
  selector: 'app-provider-experience-detail',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    FormsModule,
    MatIconModule,
    ArsPipe,
    FechaPipe,
    ProviderExperienceAlbumModalComponent,
  ],
  template: `
    <div class="fiche-page">
      @if (feedbackToast()) {
        <div class="fiche-toast" role="status">{{ feedbackToast() }}</div>
      }

      @if (isLoading()) {
        <div class="fiche-state-card">
          <p class="fiche-state-text">Cargando ficha de la experiencia...</p>
        </div>
      } @else if (!experience()) {
        <div class="fiche-state-card">
          <h2 class="fiche-state-title">Experiencia no encontrada</h2>
          <p class="fiche-state-text">
            No encontramos esta experiencia en tu catálogo de prestador.
          </p>
          <a [routerLink]="backLink()" class="btn-fiche btn-primary">
            ← Volver a Mis Experiencias
          </a>
        </div>
      } @else {
        @let exp = experience()!;

        <!-- Barra Superior -->
        <div class="fiche-top-bar">
          <a [routerLink]="backLink()" class="btn-back-link">
            ← Volver a Mis Experiencias
          </a>

          <div class="fiche-top-actions">
            <span class="status-pill" [attr.data-status]="exp.status">
              @switch (exp.status) {
                @case ('publicada') { Publicada }
                @case ('oculta') { Pausada }
                @case ('pendiente_publicacion') { En Revisión }
                @case ('pendiente_ocultar') { Pausa Pendiente }
                @case ('pendiente_eliminar') { Baja Pendiente }
                @case ('borrador') { Borrador }
                @default { {{ exp.status }} }
              }
            </span>

            @if (exp.status === 'publicada' || exp.status === 'oculta') {
              <button
                type="button"
                class="btn-fiche"
                [class.btn-pause]="exp.status === 'publicada'"
                [class.btn-resume]="exp.status === 'oculta'"
                [disabled]="isTogglingPause()"
                (click)="onTogglePause(exp)"
              >
                {{
                  isTogglingPause()
                    ? 'Actualizando...'
                    : exp.status === 'oculta'
                      ? 'Reactivar Experiencia'
                      : 'Pausar Experiencia'
                }}
              </button>
            }

            <a [routerLink]="editLink(exp)" class="btn-fiche btn-primary">
              Editar Experiencia
            </a>

            @if (exp.status === 'publicada') {
              <a
                [href]="getPublicUrl(exp)"
                target="_blank"
                rel="noopener noreferrer"
                class="btn-fiche btn-outline"
              >
                <mat-icon class="icon-sm">open_in_new</mat-icon>
                <span>Ver en la Web</span>
              </a>
            }
          </div>
        </div>

        <!-- 1. Cabecera y Portada -->
        <section class="fiche-card hero-card">
          <div class="hero-grid">
            <div class="hero-media">
              <img
                [src]="exp.coverImage || '/assets/images/catamarca_pomez.jpg'"
                [alt]="exp.title"
                class="hero-cover-img"
              />
            </div>

            <div class="hero-info">
              <span class="hero-kicker">
                {{ exp.category === 'hospedajes' ? 'HOSPEDAJE & REFUGIO' : 'EXPERIENCIA DE PRESTADOR' }}
                · {{ exp.region }}
              </span>
              <h1 class="hero-title">{{ exp.title }}</h1>
              @if (exp.description) {
                <p class="hero-tagline">{{ exp.description }}</p>
              }

              <div class="specs-grid">
                <div class="spec-box">
                  <span class="spec-lbl">{{ exp.category === 'hospedajes' ? 'TARIFA POR NOCHE' : 'ARANCEL POR PERSONA' }}</span>
                  <strong class="spec-val text-accent">{{ exp.priceArs | ars }}</strong>
                </div>
                <div class="spec-box">
                  <span class="spec-lbl">{{ exp.category === 'hospedajes' ? 'ACCESIBILIDAD / PERFIL' : 'DIFICULTAD' }}</span>
                  <strong class="spec-val">{{ exp.difficulty || '—' }}</strong>
                </div>
                <div class="spec-box">
                  <span class="spec-lbl">{{ exp.category === 'hospedajes' ? 'ESTADÍA MÍNIMA' : 'DURACIÓN' }}</span>
                  <strong class="spec-val">{{ exp.durationLabel || '—' }}</strong>
                </div>
                <div class="spec-box">
                  <span class="spec-lbl">ALTITUD</span>
                  <strong class="spec-val">
                    {{ exp.altitudeMeters ? exp.altitudeMeters + ' msnm' : '—' }}
                  </strong>
                </div>
                <div class="spec-box">
                  <span class="spec-lbl">{{ exp.category === 'hospedajes' ? 'CAPACIDAD MÁXIMA' : 'CUPO POR SALIDA' }}</span>
                  <strong class="spec-val">
                    {{ exp.capacityPerDate >= 999 ? 'Ilimitado' : (exp.category === 'hospedajes' ? exp.capacityPerDate + ' huéspedes' : exp.capacityPerDate + ' personas') }}
                  </strong>
                </div>
                <div class="spec-box">
                  <span class="spec-lbl">{{ exp.category === 'hospedajes' ? 'RESERVAS / INGRESOS' : 'INSCRIPTOS / INGRESOS' }}</span>
                  <strong class="spec-val">
                    {{ enrolledCount() }} {{ exp.category === 'hospedajes' ? (enrolledCount() === 1 ? 'huésped' : 'huéspedes') : (enrolledCount() === 1 ? 'socio' : 'socios') }} · {{ confirmedRevenue() | ars }}
                  </strong>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- 2. Descripción y Logística -->
        <section class="fiche-card">
          <h2 class="section-heading">{{ exp.category === 'hospedajes' ? 'Descripción y Ubicación' : 'Descripción y Punto de Encuentro' }}</h2>
          <p class="fiche-description">{{ exp.description || 'Sin descripción cargada.' }}</p>

          <div class="logistics-meta-row">
            <div class="logistics-item">
              <span class="spec-lbl">REGIÓN</span>
              <span class="logistics-val">{{ exp.region || 'Catamarca' }}</span>
            </div>
            <div class="logistics-item">
              <span class="spec-lbl">{{ exp.category === 'hospedajes' ? 'DIRECCIÓN / UBICACIÓN' : 'PUNTO DE ENCUENTRO' }}</span>
              <span class="logistics-val">{{ exp.meetingPoint || 'A coordinar con el prestador' }}</span>
            </div>
            <div class="logistics-item">
              <span class="spec-lbl">RUTA PÚBLICA</span>
              <span class="logistics-val mono">/experiencias/{{ exp.slug }}</span>
            </div>
          </div>
        </section>

        <!-- 3. Fechas Programadas & Calendario PMS -->
        <section class="fiche-card">
          <div class="section-head-row">
            <div>
              <h2 class="section-heading">
                {{ exp.category === 'hospedajes' ? 'Calendario de Ocupación & Disponibilidad (PMS)' : 'Fechas de Salida Programadas & Cupos' }}
              </h2>
              <p class="section-sub">
                {{ exp.category === 'hospedajes'
                  ? 'Gestioná noche a noche la disponibilidad de tu alojamiento. Hacé clic en cualquier día para bloquear/liberar o programar en lote.'
                  : 'Hacé clic en cualquier fecha para pausar o habilitar salidas puntuales, o agregá salidas masivas.' }}
              </p>
            </div>
            <div class="calendar-head-actions">
              <div class="view-mode-toggle">
                <button
                  type="button"
                  class="view-toggle-btn"
                  [class.is-active]="calendarViewMode() === 'calendar'"
                  (click)="calendarViewMode.set('calendar')"
                >
                  <mat-icon class="view-btn-icon">calendar_month</mat-icon>
                  <span>Calendario</span>
                </button>
                <button
                  type="button"
                  class="view-toggle-btn"
                  [class.is-active]="calendarViewMode() === 'list'"
                  (click)="calendarViewMode.set('list')"
                >
                  <mat-icon class="view-btn-icon">view_list</mat-icon>
                  <span>Lista ({{ exp.dates?.length || 0 }})</span>
                </button>
              </div>

              <div class="quick-date-picker">
                <input
                  type="date"
                  class="date-input"
                  [min]="todayIso"
                  [(ngModel)]="newDateValue"
                  aria-label="Agregar nueva fecha de salida"
                />
                <input
                  type="time"
                  class="date-input"
                  [(ngModel)]="newTimeValue"
                  aria-label="Horario opcional de salida"
                  title="Horario opcional (ej. 09:00)"
                />
                <button
                  type="button"
                  class="btn-save-quick-date"
                  (click)="onQuickDatePicked(newDateValue, exp.id)"
                  [disabled]="!newDateValue"
                >
                  + Agregar
                </button>
              </div>
            </div>
          </div>

          <!-- MODO CALENDARIO VISUAL PMS -->
          @if (calendarViewMode() === 'calendar') {
            <div class="pms-calendar-box">
              <!-- Barra de Navegación del Mes -->
              <div class="pms-month-nav">
                <div class="nav-month-controls">
                  <button type="button" class="btn-pms-nav" (click)="prevMonth()" title="Mes anterior">
                    <mat-icon>chevron_left</mat-icon>
                  </button>
                  <strong class="pms-current-month-label">{{ monthLabel() | titlecase }}</strong>
                  <button type="button" class="btn-pms-nav" (click)="nextMonth()" title="Mes siguiente">
                    <mat-icon>chevron_right</mat-icon>
                  </button>
                  <button type="button" class="btn-pms-today" (click)="todayMonth()">Hoy</button>
                </div>

                <!-- Leyenda de Estados -->
                <div class="pms-legend">
                  <span class="legend-item"><span class="legend-dot dot-free"></span> Disponible</span>
                  <span class="legend-item"><span class="legend-dot dot-reserved"></span> Reservada</span>
                  <span class="legend-item"><span class="legend-dot dot-closed"></span> Bloqueada</span>
                  <span class="legend-item"><span class="legend-dot dot-unscheduled"></span> Sin habilitar</span>
                </div>
              </div>

              <!-- Grilla de Días de la Semana -->
              <div class="pms-weekdays-header">
                <span>Lun</span>
                <span>Mar</span>
                <span>Mié</span>
                <span>Jue</span>
                <span>Vie</span>
                <span>Sáb</span>
                <span>Dom</span>
              </div>

              <!-- Celdas del Calendario -->
              <div class="pms-days-grid">
                @for (cell of calendarDays(); track $index) {
                  @if (!cell.isCurrentMonth) {
                    <div class="pms-day-cell is-empty"></div>
                  } @else {
                    <div
                      class="pms-day-cell status-{{ cell.status }}"
                      [class.is-today]="cell.isToday"
                      [class.is-past]="cell.isPast"
                      (click)="onCalendarDayClick(cell, exp.id)"
                      [title]="cell.isPast ? 'Fecha pasada' : (cell.isScheduled ? (cell.isClosed ? 'Bloqueada - Clic para desbloquear' : 'Disponible - Clic para bloquear') : 'Clic para habilitar esta fecha')"
                    >
                      <div class="pms-cell-top">
                        <span class="pms-day-num">{{ cell.dayNum }}</span>
                        @if (cell.isToday) {
                          <span class="pms-today-badge">Hoy</span>
                        }
                      </div>

                      <div class="pms-cell-body">
                        @if (cell.isPast) {
                          <span class="pms-cell-tag tag-past">Vencida</span>
                        } @else if (!cell.isScheduled) {
                          <span class="pms-cell-tag tag-unscheduled">+ Habilitar</span>
                        } @else if (cell.isClosed) {
                          <span class="pms-cell-tag tag-closed">Bloqueada</span>
                        } @else if (cell.reserved > 0) {
                          <span class="pms-cell-tag tag-reserved">{{ cell.reserved }}/{{ cell.capacity }} {{ exp.category === 'hospedajes' ? 'huésp.' : 'cupos' }}</span>
                        } @else {
                          <span class="pms-cell-tag tag-free">Libre ({{ cell.capacity }})</span>
                        }
                      </div>
                    </div>
                  }
                }
              </div>

              <!-- Barra de Acciones Masivas del Mes -->
              <div class="pms-bulk-bar">
                <span class="bulk-bar-title">Acciones para {{ monthLabel() }}:</span>
                <div class="bulk-buttons">
                  <button type="button" class="btn-bulk" (click)="addAllMonthAsAvailable(exp.id)">
                    <mat-icon>calendar_add_on</mat-icon>
                    <span>Habilitar todo el mes</span>
                  </button>
                  <button type="button" class="btn-bulk btn-bulk-block" (click)="blockCurrentMonthDates(exp.id)">
                    <mat-icon>block</mat-icon>
                    <span>Bloquear mes</span>
                  </button>
                  <button type="button" class="btn-bulk btn-bulk-enable" (click)="enableCurrentMonthDates(exp.id)">
                    <mat-icon>check_circle</mat-icon>
                    <span>Desbloquear mes</span>
                  </button>
                </div>
              </div>
            </div>
          } @else {
            <!-- MODO LISTA TRADICIONAL -->
            @if (dateRows().length > 0) {
              <div class="dates-list">
                @for (d of dateRows(); track d.date) {
                  <div class="date-row" [class.is-closed]="d.isClosed" [class.is-past]="d.isPast">
                    <div class="date-main">
                      <strong class="date-label">{{ d.date | fecha }}</strong>
                      @if (d.isPast) {
                        <span class="mini-badge badge-past">Vencida</span>
                      } @else if (d.isClosed) {
                        <span class="mini-badge badge-paused">Pausada</span>
                      } @else {
                        <span class="mini-badge badge-active">Activa</span>
                      }
                    </div>
                    <div class="date-capacity">
                      @if (d.isUnlimited) {
                        <span>Cupo ilimitado ({{ d.reserved }} inscriptos)</span>
                      } @else {
                        <span>{{ d.reserved }} / {{ d.capacity }} cupos ocupados</span>
                      }
                    </div>
                    <div class="date-actions">
                      <button
                        type="button"
                        class="btn-mini"
                        (click)="toggleDatePause(exp.id, d.date)"
                      >
                        {{ d.isClosed ? 'Reanudar' : 'Pausar' }}
                      </button>
                      <button
                        type="button"
                        class="btn-mini btn-mini-danger"
                        (click)="removeDate(exp.id, d.date)"
                        title="Eliminar fecha"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                }
              </div>
            } @else {
              <p class="empty-hint">
                No hay fechas fijas cargadas todavía. Cambiá a la vista Calendario o seleccioná una fecha para agregarla.
              </p>
            }
          }
        </section>

        <!-- 4. Álbum de Fotos -->
        <section class="fiche-card">
          <div class="section-head-row">
            <div>
              <h2 class="section-heading">Álbum de Fotos ({{ exp.albumPhotos?.length || 0 }}/12)</h2>
              <p class="section-sub">
                La foto de portada general se usa como portada del álbum y la primera destacada como vista previa.
              </p>
            </div>
            <button
              type="button"
              class="btn-fiche btn-outline"
              (click)="albumModalExp.set(exp)"
            >
              Gestionar Álbum
            </button>
          </div>

          @if (exp.albumPhotos && exp.albumPhotos.length > 0) {
            <div class="album-grid">
              @for (photo of exp.albumPhotos; track photo.id) {
                <div class="album-item">
                  <img [src]="photo.url" [alt]="photo.title || 'Foto del álbum'" class="album-img" />
                  <div class="album-badges">
                    @if (photo.isCover) {
                      <span class="album-tag tag-cover">Portada</span>
                    }
                    @if (photo.isFeatured) {
                      <span class="album-tag tag-featured">Destacada</span>
                    }
                  </div>
                </div>
              }
            </div>
          } @else {
            <p class="empty-hint">Todavía no hay fotos adicionales cargadas en el álbum.</p>
          }
        </section>

        <!-- Barra Inferior de Acciones -->
        <div class="fiche-bottom-bar">
          <a [routerLink]="backLink()" class="btn-fiche btn-outline">
            ← Volver al Catálogo
          </a>
          <div class="fiche-bottom-right">
            <a
              [routerLink]="sociosLink()"
              [queryParams]="{ experiencia: exp.id }"
              class="btn-fiche btn-outline"
            >
              Socios y Comprobantes ({{ enrolledCount() }})
            </a>
            @if (exp.status === 'publicada' || exp.status === 'oculta') {
              <button
                type="button"
                class="btn-fiche"
                [class.btn-pause]="exp.status === 'publicada'"
                [class.btn-resume]="exp.status === 'oculta'"
                [disabled]="isTogglingPause()"
                (click)="onTogglePause(exp)"
              >
                {{ exp.status === 'oculta' ? 'Reactivar' : 'Pausar' }}
              </button>
            }
            <a [routerLink]="editLink(exp)" class="btn-fiche btn-primary">
              Editar Experiencia
            </a>
          </div>
        </div>
      }

      @if (albumModalExp(); as modalExp) {
        <app-provider-experience-album-modal
          [isOpen]="true"
          [experience]="modalExp"
          (close)="albumModalExp.set(null)"
          (saved)="onAlbumSaved()"
        ></app-provider-experience-album-modal>
      }
    </div>
  `,
  styles: [
    `
      .fiche-page {
        display: flex;
        flex-direction: column;
        gap: 1.25rem;
        max-width: 1120px;
        margin: 0 auto;
        padding: 0.5rem 0 3rem;
        color: #ffffff;
        font-family: var(--font-sans);
      }

      .fiche-toast {
        position: fixed;
        bottom: 1.5rem;
        right: 1.5rem;
        z-index: 9999;
        padding: 0.85rem 1.25rem;
        border-radius: 4px;
        background: #0d1b3e;
        border: 1px solid #80b3ff;
        color: #ffffff;
        font-size: 0.86rem;
        font-weight: 600;
        box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
      }

      .fiche-state-card {
        background: rgba(11, 20, 42, 0.85);
        border: 1px solid rgba(128, 179, 255, 0.2);
        border-radius: 6px;
        padding: 2.5rem 1.5rem;
        text-align: center;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 0.85rem;
      }
      .fiche-state-title {
        margin: 0;
        font-size: 1.25rem;
      }
      .fiche-state-text {
        margin: 0;
        color: rgba(255, 255, 255, 0.7);
      }

      .fiche-top-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 0.75rem;
      }

      .btn-back-link {
        color: #80b3ff;
        text-decoration: none;
        font-size: 0.85rem;
        font-weight: 700;
      }
      .btn-back-link:hover {
        text-decoration: underline;
      }

      .fiche-top-actions {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 0.6rem;
      }

      .status-pill {
        display: inline-flex;
        align-items: center;
        padding: 0.3rem 0.7rem;
        border-radius: 4px;
        font-size: 0.72rem;
        font-weight: 800;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        background: rgba(255, 255, 255, 0.1);
        border: 1px solid rgba(255, 255, 255, 0.2);
        color: #ffffff;
      }
      .status-pill[data-status='publicada'] {
        background: rgba(34, 197, 94, 0.16);
        border-color: rgba(34, 197, 94, 0.45);
        color: #4ade80;
      }
      .status-pill[data-status='oculta'] {
        background: rgba(245, 158, 11, 0.16);
        border-color: rgba(245, 158, 11, 0.45);
        color: #fbbf24;
      }
      .status-pill[data-status='pendiente_publicacion'] {
        background: rgba(128, 179, 255, 0.16);
        border-color: rgba(128, 179, 255, 0.45);
        color: #80b3ff;
      }

      .btn-fiche {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 0.4rem;
        height: 36px;
        padding: 0 1rem;
        border-radius: 4px;
        font-size: 0.8rem;
        font-weight: 700;
        text-decoration: none;
        cursor: pointer;
        border: 1px solid transparent;
        transition: all 0.18s ease;
        white-space: nowrap;
        box-sizing: border-box;
      }
      .btn-fiche:disabled {
        opacity: 0.6;
        cursor: not-allowed;
      }
      .btn-primary {
        background: #80b3ff;
        color: #07122b;
      }
      .btn-primary:hover {
        background: #a5c9ff;
      }
      .btn-outline {
        background: rgba(255, 255, 255, 0.06);
        border-color: rgba(255, 255, 255, 0.2);
        color: #ffffff;
      }
      .btn-outline:hover {
        background: rgba(255, 255, 255, 0.14);
        border-color: #80b3ff;
      }
      .btn-pause {
        background: rgba(245, 158, 11, 0.14);
        border-color: rgba(245, 158, 11, 0.45);
        color: #fbbf24;
      }
      .btn-pause:hover {
        background: rgba(245, 158, 11, 0.25);
      }
      .btn-resume {
        background: rgba(34, 197, 94, 0.16);
        border-color: rgba(34, 197, 94, 0.45);
        color: #4ade80;
      }
      .btn-resume:hover {
        background: rgba(34, 197, 94, 0.28);
      }

      .icon-sm {
        font-size: 16px;
        width: 16px;
        height: 16px;
      }

      .fiche-card {
        background: rgba(11, 20, 42, 0.82);
        border: 1px solid rgba(128, 179, 255, 0.18);
        border-radius: 6px;
        padding: 1.5rem;
        display: flex;
        flex-direction: column;
        gap: 1rem;
      }

      .hero-grid {
        display: grid;
        grid-template-columns: 320px minmax(0, 1fr);
        gap: 1.5rem;
        align-items: start;
      }
      .hero-media {
        width: 100%;
        aspect-ratio: 16 / 10;
        border-radius: 4px;
        overflow: hidden;
        background: #000;
        border: 1px solid rgba(255, 255, 255, 0.12);
      }
      .hero-cover-img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }
      .hero-info {
        display: flex;
        flex-direction: column;
        gap: 0.6rem;
        min-width: 0;
      }
      .hero-kicker {
        font-size: 0.72rem;
        font-weight: 800;
        letter-spacing: 0.08em;
        color: #80b3ff;
        text-transform: uppercase;
      }
      .hero-title {
        margin: 0;
        font-size: 1.55rem;
        font-weight: 800;
        color: #ffffff;
        line-height: 1.2;
      }
      .hero-tagline {
        margin: 0;
        font-size: 0.92rem;
        color: rgba(255, 255, 255, 0.78);
        line-height: 1.5;
      }

      .specs-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 0.75rem;
        margin-top: 0.5rem;
      }
      .spec-box {
        background: rgba(5, 11, 24, 0.65);
        border: 1px solid rgba(255, 255, 255, 0.08);
        border-radius: 4px;
        padding: 0.65rem 0.8rem;
        display: flex;
        flex-direction: column;
        gap: 0.2rem;
      }
      .spec-lbl {
        font-size: 0.66rem;
        font-weight: 700;
        letter-spacing: 0.06em;
        color: rgba(255, 255, 255, 0.55);
        text-transform: uppercase;
      }
      .spec-val {
        font-size: 0.9rem;
        font-weight: 700;
        color: #ffffff;
      }
      .text-accent {
        color: #80b3ff;
      }

      .section-head-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 0.75rem;
      }
      .section-heading {
        margin: 0;
        font-size: 1.05rem;
        font-weight: 800;
        color: #ffffff;
      }
      .section-sub {
        margin: 0.2rem 0 0;
        font-size: 0.8rem;
        color: rgba(255, 255, 255, 0.62);
      }

      .fiche-description {
        margin: 0;
        font-size: 0.9rem;
        line-height: 1.6;
        color: rgba(255, 255, 255, 0.85);
        white-space: pre-line;
      }

      .logistics-meta-row {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 0.85rem;
        padding-top: 0.75rem;
        border-top: 1px solid rgba(255, 255, 255, 0.08);
      }
      .logistics-item {
        display: flex;
        flex-direction: column;
        gap: 0.25rem;
      }
      .logistics-val {
        font-size: 0.85rem;
        color: #ffffff;
      }
      .mono {
        font-family: monospace;
        color: #80b3ff;
      }

      .quick-date-picker {
        display: inline-flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.45rem;
      }

      .btn-save-quick-date {
        background: rgba(128, 179, 255, 0.16);
        border: 1px solid rgba(128, 179, 255, 0.45);
        border-radius: 4px;
        color: #ffffff;
        padding: 0.45rem 0.75rem;
        font-size: 0.8rem;
        font-weight: 700;
        cursor: pointer;
        white-space: nowrap;
      }

      .btn-save-quick-date:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }

      .date-input {
        background: rgba(5, 11, 24, 0.85);
        border: 1px solid rgba(128, 179, 255, 0.35);
        border-radius: 4px;
        color: #ffffff;
        padding: 0.45rem 0.75rem;
        font-size: 0.84rem;
      }

      /* PMS Calendar */
      .calendar-head-actions {
        display: flex;
        align-items: center;
        gap: 0.75rem;
        flex-wrap: wrap;
      }
      .view-mode-toggle {
        display: inline-flex;
        background: rgba(255, 255, 255, 0.05);
        border: 1px solid rgba(255, 255, 255, 0.12);
        border-radius: 6px;
        padding: 2px;
      }
      .view-toggle-btn {
        display: inline-flex;
        align-items: center;
        gap: 0.35rem;
        padding: 0.35rem 0.75rem;
        border-radius: 4px;
        background: transparent;
        border: none;
        color: rgba(255, 255, 255, 0.7);
        font-size: 0.78rem;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.18s ease;
      }
      .view-toggle-btn.is-active {
        background: #0284c7;
        color: #ffffff;
      }
      .view-btn-icon {
        font-size: 1rem;
        width: 1rem;
        height: 1rem;
      }
      .pms-calendar-box {
        display: flex;
        flex-direction: column;
        gap: 1rem;
        margin-top: 1rem;
        background: rgba(5, 11, 24, 0.65);
        border: 1px solid rgba(255, 255, 255, 0.08);
        border-radius: 8px;
        padding: 1rem;
      }
      .pms-month-nav {
        display: flex;
        justify-content: space-between;
        align-items: center;
        flex-wrap: wrap;
        gap: 0.75rem;
      }
      .nav-month-controls {
        display: flex;
        align-items: center;
        gap: 0.5rem;
      }
      .btn-pms-nav {
        background: rgba(255, 255, 255, 0.08);
        border: 1px solid rgba(255, 255, 255, 0.15);
        border-radius: 4px;
        color: #ffffff;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 32px;
        height: 32px;
        transition: all 0.2s ease;
      }
      .btn-pms-nav:hover {
        background: rgba(56, 189, 248, 0.25);
        border-color: #38bdf8;
      }
      .btn-pms-today {
        background: rgba(255, 255, 255, 0.08);
        border: 1px solid rgba(255, 255, 255, 0.15);
        border-radius: 4px;
        color: #bae6fd;
        cursor: pointer;
        padding: 0.25rem 0.65rem;
        font-size: 0.78rem;
        font-weight: 700;
        height: 32px;
      }
      .pms-current-month-label {
        font-size: 1.05rem;
        color: #ffffff;
        min-width: 160px;
        text-align: center;
      }
      .pms-legend {
        display: flex;
        align-items: center;
        gap: 0.85rem;
        flex-wrap: wrap;
      }
      .legend-item {
        display: inline-flex;
        align-items: center;
        gap: 0.35rem;
        font-size: 0.75rem;
        color: rgba(255, 255, 255, 0.75);
      }
      .legend-dot {
        width: 9px;
        height: 9px;
        border-radius: 50%;
      }
      .dot-free { background: #34d399; box-shadow: 0 0 6px rgba(52, 211, 153, 0.5); }
      .dot-reserved { background: #f97316; box-shadow: 0 0 6px rgba(249, 115, 22, 0.5); }
      .dot-closed { background: #ef4444; }
      .dot-unscheduled { background: rgba(255, 255, 255, 0.25); }

      .pms-weekdays-header {
        display: grid;
        grid-template-columns: repeat(7, 1fr);
        text-align: center;
        font-size: 0.75rem;
        font-weight: 700;
        color: rgba(255, 255, 255, 0.6);
        text-transform: uppercase;
        border-bottom: 1px solid rgba(255, 255, 255, 0.08);
        padding-bottom: 0.5rem;
      }
      .pms-days-grid {
        display: grid;
        grid-template-columns: repeat(7, 1fr);
        gap: 0.35rem;
      }
      .pms-day-cell {
        min-height: 64px;
        background: rgba(255, 255, 255, 0.03);
        border: 1px solid rgba(255, 255, 255, 0.08);
        border-radius: 6px;
        padding: 0.35rem;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        cursor: pointer;
        transition: all 0.18s ease;
      }
      .pms-day-cell.is-empty {
        background: transparent;
        border: none;
        cursor: default;
      }
      .pms-day-cell:hover:not(.is-past):not(.is-empty) {
        border-color: #38bdf8;
        transform: translateY(-1px);
      }
      .pms-day-cell.is-past {
        opacity: 0.45;
        cursor: not-allowed;
      }
      .pms-day-cell.is-today {
        border-color: #ff7a1a;
      }
      .pms-day-cell.status-free {
        background: rgba(16, 185, 129, 0.08);
        border-color: rgba(16, 185, 129, 0.25);
      }
      .pms-day-cell.status-reserved {
        background: rgba(249, 115, 22, 0.12);
        border-color: rgba(249, 115, 22, 0.4);
      }
      .pms-day-cell.status-closed {
        background: rgba(239, 68, 68, 0.08);
        border-color: rgba(239, 68, 68, 0.3);
      }
      .pms-cell-top {
        display: flex;
        justify-content: space-between;
        align-items: center;
      }
      .pms-day-num {
        font-size: 0.825rem;
        font-weight: 700;
        color: #ffffff;
      }
      .pms-today-badge {
        font-size: 0.6rem;
        font-weight: 800;
        text-transform: uppercase;
        background: #ff7a1a;
        color: #000;
        padding: 0.1rem 0.35rem;
        border-radius: 3px;
      }
      .pms-cell-body {
        margin-top: 0.25rem;
      }
      .pms-cell-tag {
        display: block;
        font-size: 0.68rem;
        font-weight: 700;
        padding: 0.15rem 0.35rem;
        border-radius: 3px;
        text-align: center;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .tag-free { background: rgba(34, 197, 94, 0.2); color: #86efac; }
      .tag-reserved { background: rgba(249, 115, 22, 0.22); color: #fdba74; }
      .tag-closed { background: rgba(239, 68, 68, 0.2); color: #fca5a5; }
      .tag-unscheduled { background: rgba(255, 255, 255, 0.06); color: rgba(255, 255, 255, 0.5); }
      .tag-past { background: transparent; color: rgba(255, 255, 255, 0.35); }

      .pms-bulk-bar {
        display: flex;
        justify-content: space-between;
        align-items: center;
        flex-wrap: wrap;
        gap: 0.75rem;
        padding-top: 0.75rem;
        border-top: 1px solid rgba(255, 255, 255, 0.08);
      }
      .bulk-bar-title {
        font-size: 0.8rem;
        color: rgba(255, 255, 255, 0.7);
      }
      .bulk-buttons {
        display: flex;
        gap: 0.5rem;
        flex-wrap: wrap;
      }
      .btn-bulk {
        display: inline-flex;
        align-items: center;
        gap: 0.35rem;
        padding: 0.35rem 0.75rem;
        background: rgba(255, 255, 255, 0.06);
        border: 1px solid rgba(255, 255, 255, 0.15);
        color: rgba(255, 255, 255, 0.85);
        border-radius: 4px;
        font-size: 0.76rem;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.18s ease;
      }
      .btn-bulk:hover {
        background: rgba(56, 189, 248, 0.2);
        border-color: #38bdf8;
        color: #ffffff;
      }
      .btn-bulk-block:hover {
        background: rgba(239, 68, 68, 0.2);
        border-color: #ef4444;
        color: #ffffff;
      }
      .btn-bulk-enable:hover {
        background: rgba(16, 185, 129, 0.2);
        border-color: #10b981;
        color: #ffffff;
      }
      .btn-bulk mat-icon {
        font-size: 0.95rem;
        width: 0.95rem;
        height: 0.95rem;
      }

      .dates-list {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
      }
      .date-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 0.75rem;
        padding: 0.65rem 0.9rem;
        border-radius: 4px;
        background: rgba(5, 11, 24, 0.6);
        border: 1px solid rgba(255, 255, 255, 0.08);
      }
      .date-row.is-closed {
        opacity: 0.72;
      }
      .date-main {
        display: flex;
        align-items: center;
        gap: 0.55rem;
      }
      .date-label {
        font-size: 0.88rem;
      }
      .date-capacity {
        font-size: 0.8rem;
        color: rgba(255, 255, 255, 0.72);
      }
      .mini-badge {
        font-size: 0.66rem;
        font-weight: 800;
        text-transform: uppercase;
        padding: 0.15rem 0.45rem;
        border-radius: 3px;
      }
      .badge-active {
        background: rgba(34, 197, 94, 0.16);
        color: #4ade80;
      }
      .badge-paused {
        background: rgba(245, 158, 11, 0.16);
        color: #fbbf24;
      }
      .badge-past {
        background: rgba(148, 163, 184, 0.16);
        color: #cbd5e1;
      }
      .date-actions {
        display: flex;
        align-items: center;
        gap: 0.4rem;
      }
      .btn-mini {
        background: rgba(255, 255, 255, 0.08);
        border: 1px solid rgba(255, 255, 255, 0.18);
        color: #ffffff;
        border-radius: 3px;
        padding: 0.28rem 0.6rem;
        font-size: 0.74rem;
        font-weight: 700;
        cursor: pointer;
      }
      .btn-mini:hover {
        background: rgba(128, 179, 255, 0.2);
        border-color: #80b3ff;
      }
      .btn-mini-danger {
        color: #f87171;
        border-color: rgba(239, 68, 68, 0.35);
      }
      .btn-mini-danger:hover {
        background: #ef4444;
        color: #ffffff;
      }

      .album-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
        gap: 0.75rem;
      }
      .album-item {
        position: relative;
        aspect-ratio: 4 / 3;
        border-radius: 4px;
        overflow: hidden;
        border: 1px solid rgba(255, 255, 255, 0.12);
        background: #000;
      }
      .album-img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }
      .album-badges {
        position: absolute;
        top: 6px;
        left: 6px;
        display: flex;
        gap: 4px;
      }
      .album-tag {
        font-size: 0.62rem;
        font-weight: 800;
        text-transform: uppercase;
        padding: 0.15rem 0.45rem;
        border-radius: 3px;
      }
      .tag-cover {
        background: rgba(255, 204, 0, 0.9);
        color: #0b1020;
      }
      .tag-featured {
        background: rgba(128, 179, 255, 0.92);
        color: #07122b;
      }

      .empty-hint {
        margin: 0;
        font-size: 0.85rem;
        color: rgba(255, 255, 255, 0.55);
      }

      .fiche-bottom-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 0.75rem;
        padding-top: 0.5rem;
      }
      .fiche-bottom-right {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 0.6rem;
      }

      @media (max-width: 820px) {
        .hero-grid {
          grid-template-columns: 1fr;
        }
        .specs-grid,
        .logistics-meta-row {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }

      @media (max-width: 520px) {
        .specs-grid,
        .logistics-meta-row {
          grid-template-columns: 1fr;
        }
      }
    `,
  ],
})
export class ProviderExperienceDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly store = inject(ProviderStoreService);
  private readonly expService = inject(ExperienceService);

  readonly slugParam = signal<string>('');
  readonly isLoading = signal<boolean>(false);
  readonly isTogglingPause = signal<boolean>(false);
  readonly feedbackToast = signal<string | null>(null);
  readonly albumModalExp = signal<ProviderExperience | null>(null);

  readonly calendarCurrentMonth = signal<Date>(new Date());
  readonly calendarViewMode = signal<'calendar' | 'list'>('calendar');

  newDateValue = '';
  newTimeValue = '';
  readonly todayIso = getLocalTodayIso();

  readonly monthLabel = computed(() => {
    const d = this.calendarCurrentMonth();
    return new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric' }).format(d);
  });

  readonly calendarDays = computed(() => {
    const exp = this.experience();
    const curr = this.calendarCurrentMonth();
    const year = curr.getFullYear();
    const month = curr.getMonth();
    const today = this.todayIso;

    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const daysInMonth = lastDay.getDate();

    // Monday as start of week: 0 for Mon, 6 for Sun
    const startWeekday = (firstDay.getDay() + 6) % 7;

    const cells: Array<{
      dateIso: string;
      dayNum: number;
      isCurrentMonth: boolean;
      isToday: boolean;
      isPast: boolean;
      isScheduled: boolean;
      isClosed: boolean;
      reserved: number;
      capacity: number;
      status: 'past' | 'unscheduled' | 'closed' | 'reserved' | 'free';
    }> = [];

    // Prepend empty cells for alignment
    for (let i = 0; i < startWeekday; i++) {
      cells.push({
        dateIso: '',
        dayNum: 0,
        isCurrentMonth: false,
        isToday: false,
        isPast: false,
        isScheduled: false,
        isClosed: false,
        reserved: 0,
        capacity: 0,
        status: 'unscheduled',
      });
    }

    // Days in current month
    for (let day = 1; day <= daysInMonth; day++) {
      const monthStr = String(month + 1).padStart(2, '0');
      const dayStr = String(day).padStart(2, '0');
      const dateIso = `${year}-${monthStr}-${dayStr}`;

      const isPast = dateIso < today;
      const isToday = dateIso === today;
      const matchingSlots = exp
        ? (exp.dates || []).filter((d) => extractDatePart(d) === dateIso)
        : [];
      const isScheduled = matchingSlots.length > 0;
      const isClosed =
        isScheduled && !!exp && matchingSlots.every((slot) => this.store.isDateClosed(exp, slot));
      const reserved =
        isScheduled && exp
          ? matchingSlots.reduce((sum, slot) => sum + this.store.reservedSeats(exp.id, slot), 0)
          : 0;
      const capacity =
        isScheduled && exp
          ? matchingSlots.reduce((sum, slot) => sum + this.store.capacityForDate(exp, slot), 0)
          : 0;

      let status: 'past' | 'unscheduled' | 'closed' | 'reserved' | 'free' = 'free';
      if (isPast) {
        status = 'past';
      } else if (!isScheduled) {
        status = 'unscheduled';
      } else if (isClosed) {
        status = 'closed';
      } else if (reserved > 0) {
        status = 'reserved';
      } else {
        status = 'free';
      }

      cells.push({
        dateIso,
        dayNum: day,
        isCurrentMonth: true,
        isToday,
        isPast,
        isScheduled,
        isClosed,
        reserved,
        capacity,
        status,
      });
    }

    // Pad end of grid to multiple of 7
    while (cells.length % 7 !== 0) {
      cells.push({
        dateIso: '',
        dayNum: 0,
        isCurrentMonth: false,
        isToday: false,
        isPast: false,
        isScheduled: false,
        isClosed: false,
        reserved: 0,
        capacity: 0,
        status: 'unscheduled',
      });
    }

    return cells;
  });

  private isPanelPrefix(): boolean {
    return typeof window !== 'undefined' && window.location.pathname.includes('/prestadores/panel');
  }

  readonly backLink = computed(() =>
    this.isPanelPrefix() ? '/prestadores/panel/experiencias' : '/experiencias',
  );

  readonly sociosLink = computed(() =>
    this.isPanelPrefix() ? '/prestadores/panel/socios' : '/socios',
  );

  readonly experience = computed<ProviderExperience | undefined>(() => {
    const key = this.slugParam();
    if (!key) return undefined;
    // Trigger reactive updates when provider experiences, proposals, or live experiences change
    this.store.providerExperiences();
    this.store.providerExperienceRequests();
    this.expService.experiences();
    return this.store.getExperienceBySlug(key) || this.store.getExperienceById(key);
  });

  readonly enrolledCount = computed(() => {
    const exp = this.experience();
    return exp ? this.store.totalEnrolledInExperience(exp.id) : 0;
  });

  readonly confirmedRevenue = computed(() => {
    const exp = this.experience();
    if (!exp) return 0;
    return this.store
      .submissionsFor(exp.id)
      .filter((s) => s.status === 'aprobado')
      .reduce((acc, s) => acc + s.amountArs, 0);
  });

  readonly dateRows = computed(() => {
    const exp = this.experience();
    if (!exp) return [];
    const today = this.todayIso;
    return (exp.dates || []).map((date) => {
      const reserved = this.store.reservedSeats(exp.id, date);
      const capacity = this.store.capacityForDate(exp, date);
      return {
        date,
        reserved,
        capacity,
        isClosed: this.store.isDateClosed(exp, date),
        isUnlimited: capacity >= 999,
        isPast: date < today,
      };
    });
  });

  async ngOnInit(): Promise<void> {
    const key = this.route.snapshot.paramMap.get('slug') || this.route.snapshot.paramMap.get('id') || '';
    this.slugParam.set(key);

    if (key && !this.experience()) {
      this.isLoading.set(true);
      try {
        await Promise.all([
          this.expService.reloadFromSupabase(),
          this.store.loadProposalsFromSupabase(),
        ]);
      } finally {
        this.isLoading.set(false);
      }
    }
  }

  editLink(exp: ProviderExperience): string {
    const base = this.isPanelPrefix() ? '/prestadores/panel/experiencias' : '/experiencias';
    return `${base}/${exp.slug || exp.id}/editar`;
  }

  getPublicUrl(exp: ProviderExperience): string {
    if (exp.publicUrl && exp.publicUrl.trim()) return exp.publicUrl.trim();
    return `https://experiencias.club/experiencias/${exp.slug}`;
  }

  async onTogglePause(exp: ProviderExperience): Promise<void> {
    if (this.isTogglingPause()) return;
    this.isTogglingPause.set(true);
    try {
      const updated = await this.store.toggleExperiencePause(exp.id);
      this.showToast(
        updated.status === 'oculta'
          ? 'Experiencia pausada. Ya no aparecerá en el catálogo público.'
          : 'Experiencia reactivada y visible nuevamente en el catálogo público.',
      );
    } catch (err: unknown) {
      this.showToast(
        err instanceof Error ? err.message : 'No se pudo actualizar el estado de la experiencia.',
      );
    } finally {
      this.isTogglingPause.set(false);
    }
  }

  onQuickDatePicked(val: string, expId: string): void {
    if (!val || !/^\d{4}-\d{2}-\d{2}$/.test(val)) return;
    if (val < this.todayIso) {
      this.showToast('No se pueden programar fechas en el pasado.');
      return;
    }
    const slotKey = combineDateAndTime(val, this.newTimeValue);
    const ok = this.store.addDateToExperience(expId, slotKey);
    if (ok) {
      this.newDateValue = '';
      this.newTimeValue = '';
      this.showToast('Fecha de salida agregada con éxito.');
    } else {
      this.showToast('Esa fecha con ese horario ya existe en la experiencia.');
    }
  }

  toggleDatePause(expId: string, date: string): void {
    this.store.toggleDateStatus(expId, date);
    const exp = this.store.getExperienceById(expId);
    const closed = exp ? this.store.isDateClosed(exp, date) : false;
    this.showToast(closed ? `Fecha ${date} pausada.` : `Fecha ${date} reanudada.`);
  }

  removeDate(expId: string, date: string): void {
    if (this.store.reservedSeats(expId, date) > 0) {
      this.showToast('No se puede eliminar una fecha con reservas confirmadas. Podés pausarla.');
      return;
    }
    if (confirm(`¿Eliminar la fecha de salida (${date})?`)) {
      const ok = this.store.removeDateFromExperience(expId, date);
      this.showToast(ok ? 'Fecha eliminada.' : 'No se pudo eliminar la fecha.');
    }
  }

  onAlbumSaved(): void {
    this.albumModalExp.set(null);
    this.showToast('Álbum de fotos actualizado con éxito.');
  }

  prevMonth(): void {
    const d = new Date(this.calendarCurrentMonth());
    d.setMonth(d.getMonth() - 1);
    this.calendarCurrentMonth.set(d);
  }

  nextMonth(): void {
    const d = new Date(this.calendarCurrentMonth());
    d.setMonth(d.getMonth() + 1);
    this.calendarCurrentMonth.set(d);
  }

  todayMonth(): void {
    this.calendarCurrentMonth.set(new Date());
  }

  onCalendarDayClick(cell: { dateIso: string; isPast: boolean; isScheduled: boolean; isClosed: boolean }, expId: string): void {
    if (cell.isPast) {
      this.showToast('No se pueden modificar fechas vencidas.');
      return;
    }

    if (!cell.isScheduled) {
      const ok = this.store.addDateToExperience(expId, cell.dateIso);
      this.showToast(ok ? `Fecha ${cell.dateIso} habilitada como disponible.` : 'Esa fecha ya estaba cargada.');
      return;
    }

    // Si ya está programada, toggle entre bloqueada y abierta
    this.store.toggleDateStatus(expId, cell.dateIso);
    const exp = this.store.getExperienceById(expId);
    const closed = exp ? this.store.isDateClosed(exp, cell.dateIso) : false;
    this.showToast(closed ? `Fecha/noche ${cell.dateIso} bloqueada.` : `Fecha/noche ${cell.dateIso} desbloqueada y disponible.`);
  }

  async addAllMonthAsAvailable(expId: string): Promise<void> {
    const exp = this.store.getExperienceById(expId);
    if (!exp) return;

    const curr = this.calendarCurrentMonth();
    const year = curr.getFullYear();
    const month = curr.getMonth();
    const lastDay = new Date(year, month + 1, 0).getDate();
    const today = this.todayIso;

    const monthDates: string[] = [];
    const newDatesToAdd: string[] = [];
    const existingDates = new Set(exp.dates || []);

    for (let day = 1; day <= lastDay; day++) {
      const monthStr = String(month + 1).padStart(2, '0');
      const dayStr = String(day).padStart(2, '0');
      const dateIso = `${year}-${monthStr}-${dayStr}`;

      if (dateIso >= today) {
        monthDates.push(dateIso);
        if (!existingDates.has(dateIso)) {
          newDatesToAdd.push(dateIso);
        }
      }
    }

    if (newDatesToAdd.length > 0) {
      const addRes = await this.store.addDatesBatchToExperience(expId, newDatesToAdd);
      if (!addRes.success) {
        this.showToast('No se pudieron agregar las fechas del mes. Intentalo de nuevo.');
        return;
      }
    }
    // Desbloquear todas las fechas del mes
    const statusRes = await this.store.setDatesStatusBatch(expId, monthDates, false);
    if (!statusRes) {
      this.showToast('No se pudo actualizar la disponibilidad del mes. Intentalo de nuevo.');
      return;
    }
    this.showToast(`Mes de ${this.monthLabel()} habilitado y disponible (${monthDates.length} fechas).`);
  }

  async blockCurrentMonthDates(expId: string): Promise<void> {
    const exp = this.store.getExperienceById(expId);
    if (!exp) return;

    const curr = this.calendarCurrentMonth();
    const prefix = `${curr.getFullYear()}-${String(curr.getMonth() + 1).padStart(2, '0')}`;
    const today = this.todayIso;

    const targetDates = (exp.dates || []).filter((d) => d.startsWith(prefix) && d >= today);
    if (targetDates.length === 0) {
      this.showToast('No hay fechas cargadas en este mes para bloquear. Habilitalas primero.');
      return;
    }

    const success = await this.store.setDatesStatusBatch(expId, targetDates, true);
    if (!success) {
      this.showToast('No se pudieron bloquear las fechas. Intentalo de nuevo.');
      return;
    }
    this.showToast(`Se bloquearon ${targetDates.length} fechas para ${this.monthLabel()}.`);
  }

  async enableCurrentMonthDates(expId: string): Promise<void> {
    const exp = this.store.getExperienceById(expId);
    if (!exp) return;

    const curr = this.calendarCurrentMonth();
    const prefix = `${curr.getFullYear()}-${String(curr.getMonth() + 1).padStart(2, '0')}`;
    const today = this.todayIso;

    const targetDates = (exp.dates || []).filter((d) => d.startsWith(prefix) && d >= today);
    if (targetDates.length === 0) {
      this.showToast('No hay fechas cargadas en este mes para desbloquear.');
      return;
    }

    const success = await this.store.setDatesStatusBatch(expId, targetDates, false);
    if (!success) {
      this.showToast('No se pudieron desbloquear las fechas. Intentalo de nuevo.');
      return;
    }
    this.showToast(`Se desbloquearon ${targetDates.length} fechas para ${this.monthLabel()}.`);
  }

  private showToast(msg: string): void {
    this.feedbackToast.set(msg);
    setTimeout(() => this.feedbackToast.set(null), 4000);
  }
}

