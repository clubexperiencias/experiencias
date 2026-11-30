import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { AdminStoreService } from '../../../core/services/admin-store.service';
import { TransferSubmission, TransferStatus } from '../../../core/models/bank-transfer.model';
import { ArsPipe, FechaPipe } from '../../../shared/pipes/format.pipes';
import { AdminReceiptModalComponent } from '../admin-receipt-modal/admin-receipt-modal.component';
import { ExperienceService } from '../../../core/services/experience.service';
import { Experience } from '../../../core/models/experience.model';
import { DEFAULT_CLUB_PROFILE, isClubExperience } from '../../../core/models/club-profile.model';
import { getPublicExperienceUrl, getPublicProviderUrl } from '../../../shared/utils/csv.util';

type StatusFilter = TransferStatus | 'todos';

@Component({
  selector: 'app-admin-receipts',
  standalone: true,
  imports: [CommonModule, FormsModule, MatIconModule, ArsPipe, FechaPipe, AdminReceiptModalComponent],
  template: `
    <div class="receipts-container">
      <div class="receipts-header">
        <div>
          <span class="section-kicker">CONCILIACIÓN BANCARIA Y COMPROBANTES</span>
          <h1 class="card-heading">Comprobantes de Pago Enviados</h1>
          <p class="card-subheading">
            Registro unificado de transferencias de reservas recibidas. Validá el CBU, comprobá el
            monto transferido y acreditá los cupos de las expediciones.
          </p>
        </div>
      </div>

      <!-- Resumen Métrico de Pagos: Día, Semana, Mes y Total -->
      <div class="summary-strip">
        <div class="summary-item">
          <span class="sum-label">Recaudación del Día</span>
          <strong class="sum-value text-green">{{ store.stats().revenueToday | ars }}</strong>
        </div>
        <div class="summary-item">
          <span class="sum-label">Recaudación de la Semana</span>
          <strong class="sum-value text-green">{{ store.stats().revenueThisWeek | ars }}</strong>
        </div>
        <div class="summary-item">
          <span class="sum-label">Recaudación del Mes</span>
          <strong class="sum-value text-green">{{ store.stats().revenueThisMonth | ars }}</strong>
        </div>
        <div class="summary-item">
          <span class="sum-label">Total Recaudado</span>
          <strong class="sum-value text-green">{{ store.stats().totalRevenue | ars }}</strong>
        </div>
      </div>

      <!-- Barra de Filtros y Búsqueda -->
      <div class="filters-bar">
        <div class="search-box">
          <mat-icon class="search-icon">search</mat-icon>
          <input
            type="text"
            class="search-input"
            placeholder="Buscar por socio, DNI, referencia o experiencia..."
            [ngModel]="searchQuery()"
            (ngModelChange)="searchQuery.set($event)"
          />
          @if (searchQuery()) {
            <button type="button" class="clear-search-btn" (click)="searchQuery.set('')">×</button>
          }
        </div>

        <div class="filter-tabs">
          <button
            type="button"
            class="filter-tab"
            [class.is-active]="statusFilter() === 'todos'"
            (click)="statusFilter.set('todos')"
          >
            Todos ({{ store.stats().totalSubmissions }})
          </button>
          <button
            type="button"
            class="filter-tab"
            [class.is-active]="statusFilter() === 'aprobado'"
            (click)="statusFilter.set('aprobado')"
          >
            Aprobados ({{ store.stats().approvedReceiptsCount }})
          </button>
          <button
            type="button"
            class="filter-tab"
            [class.is-active]="statusFilter() === 'pendiente'"
            (click)="statusFilter.set('pendiente')"
          >
            Pendientes ({{ store.stats().pendingReceiptsCount }})
          </button>
          <button
            type="button"
            class="filter-tab"
            [class.is-active]="statusFilter() === 'rechazado'"
            (click)="statusFilter.set('rechazado')"
          >
            Rechazados ({{ store.stats().rejectedReceiptsCount }})
          </button>
        </div>
      </div>

      <!-- Tabla de Comprobantes -->
      @if (filteredSubmissions().length === 0) {
        <div class="empty-box">
          <mat-icon>receipt_long</mat-icon>
          <h3>No hay comprobantes con los filtros seleccionados</h3>
          <p>Probá cambiando los criterios de búsqueda o seleccioná otra pestaña.</p>
        </div>
      } @else {
        <div class="table-wrapper">
          <table class="receipts-table">
            <thead>
              <tr>
                <th>Estado</th>
                <th>Socio / Titular</th>
                <th>Experiencia & Fecha</th>
                <th>Cupos</th>
                <th>Importe</th>
                <th>Comprobante</th>
                <th>Referencia</th>
                <th class="col-actions">Acción</th>
              </tr>
            </thead>
            <tbody>
              @for (sub of filteredSubmissions(); track sub.id) {
                <tr [class.row-rejected]="sub.status === 'rechazado'">
                  <!-- Estado -->
                  <td>
                    <span class="status-pill" [attr.data-status]="sub.status">
                      {{ sub.status | uppercase }}
                    </span>
                  </td>

                  <!-- Socio -->
                  <td>
                    <div class="cell-stack">
                      <strong class="socio-name">{{ sub.fullName }}</strong>
                      <span class="socio-meta">DNI: {{ sub.dni }}</span>
                      <a [href]="'mailto:' + sub.email" class="socio-email">{{ sub.email }}</a>
                    </div>
                  </td>

                  <!-- Experiencia & Fecha -->
                  <td>
                    <div class="cell-stack">
                      <a
                        [href]="getExperiencePublicUrl(sub)"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="exp-title-link"
                        title="Ver experiencia pública en pestaña nueva"
                      >
                        <strong class="exp-title">{{ sub.experienceTitle }}</strong>
                      </a>
                      <a
                        [href]="getSubmissionProviderInfo(sub).url"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="exp-provider-link"
                        title="Ver perfil del prestador en pestaña nueva"
                      >
                        <span class="exp-provider-name">{{ getSubmissionProviderInfo(sub).name }}</span>
                      </a>
                      <span class="exp-date">{{ sub.date | fecha: 'larga' }}</span>
                    </div>
                  </td>

                  <!-- Cupos -->
                  <td>
                    <span class="seats-chip">{{ sub.participants }} pers.</span>
                  </td>

                  <!-- Importe -->
                  <td>
                    <div class="cell-stack">
                      <strong class="amount-val">{{ sub.amountArs | ars }}</strong>
                      @if (sub.discountCode) {
                        <span class="discount-meta"
                          >Desc: {{ sub.discountCode }} (-{{ sub.discountArs | ars }})</span
                        >
                      }
                    </div>
                  </td>

                  <!-- Miniatura de comprobante -->
                  <td>
                    <button
                      type="button"
                      class="thumb-btn"
                      (click)="openReceipt(sub)"
                      title="Ver comprobante adjunto"
                    >
                      @if (isPdf(sub.receipt.mimeType, sub.receipt.fileName, sub.receipt.url)) {
                        <div class="pdf-thumb">
                          <mat-icon>picture_as_pdf</mat-icon>
                          <span>PDF</span>
                        </div>
                      } @else if (getThumbnailUrl(sub); as thumbUrl) {
                        <img
                          [src]="thumbUrl"
                          [alt]="sub.receipt.fileName || 'Comprobante'"
                          class="receipt-thumb-img"
                          (error)="onThumbnailError(sub.id)"
                        />
                      } @else {
                        <div class="img-thumb-placeholder">
                          <mat-icon>image</mat-icon>
                          <span>IMG</span>
                        </div>
                      }
                    </button>
                  </td>

                  <!-- Referencia (Penúltima columna) -->
                  <td>
                    <span class="ref-badge font-mono">{{ sub.reference }}</span>
                  </td>

                  <!-- Botón Acción -->
                  <td class="col-actions">
                    <button type="button" class="review-btn" (click)="openReceipt(sub)">
                      Revisar
                    </button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        <!-- Acciones al pie de la tabla -->
        <div class="table-footer-actions">
          <button
            type="button"
            class="btn-footer-action"
            (click)="refresh()"
            [disabled]="store.isLoadingSubmissions()"
          >
            {{ store.isLoadingSubmissions() ? 'Actualizando...' : 'Refrescar Comprobantes' }}
          </button>

          <button type="button" class="btn-footer-action" (click)="downloadReceiptsList()">
            Descargar Planilla
          </button>
        </div>
      }

      <!-- Modal de Revisión y Validación de Comprobante (Componente Compartido) -->
      @if (selected(); as sub) {
        <app-admin-receipt-modal
          [submission]="sub"
          (closed)="closeReceipt()"
          (statusChanged)="onSubmissionStatusChanged($event)"
        />
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
      }

      .receipts-container {
        display: flex;
        flex-direction: column;
        gap: 1.15rem;
        margin-top: 0;
        padding-top: 0;
      }

      .top-nav-bar {
        display: flex;
        align-items: center;
      }

      .back-link {
        display: inline-flex;
        align-items: center;
        gap: 0.4rem;
        color: rgba(255, 255, 255, 0.75);
        font-size: 0.82rem;
        font-weight: 600;
        text-decoration: none;
        transition: all 0.2s ease;
      }

      .back-link:hover {
        color: #ff5f00;
      }

      .back-link mat-icon {
        font-size: 16px;
        width: 16px;
        height: 16px;
      }

      .receipts-header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 1.5rem;
        flex-wrap: wrap;
      }

      .section-kicker {
        display: inline-block;
        font-size: 0.72rem;
        font-weight: 800;
        color: #ff5f00;
        letter-spacing: 0.14em;
        text-transform: uppercase;
        margin: 0 0 0.15rem;
        line-height: 1;
      }

      .card-heading {
        font-size: 1.75rem;
        font-weight: 800;
        color: #ffffff;
        margin: 0 0 0.5rem;
        letter-spacing: -0.02em;
      }

      .card-subheading {
        font-size: 0.88rem;
        color: rgba(255, 255, 255, 0.75);
        margin: 0;
        max-width: 700px;
        line-height: 1.45;
      }

      .table-footer-actions {
        display: flex;
        justify-content: space-between;
        align-items: center;
        width: 100%;
        margin-top: -0.35rem;
        box-sizing: border-box;
      }

      .btn-footer-action {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 0.6rem 1.15rem;
        border-radius: 2px;
        font-size: 0.82rem;
        font-weight: 700;
        cursor: pointer;
        transition:
          background 0.2s ease,
          border-color 0.2s ease,
          filter 0.2s ease;
        background: rgba(30, 15, 8, 0.75);
        border: 1px solid rgba(255, 95, 0, 0.35);
        color: #ffffff;
      }

      .btn-footer-action:hover:not(:disabled) {
        background: rgba(45, 22, 12, 0.85);
        border-color: rgba(255, 95, 0, 0.5);
        filter: brightness(1.15);
      }

      .btn-footer-action:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }

      .refresh-btn {
        display: inline-flex;
        align-items: center;
        gap: 0.5rem;
        padding: 0.65rem 1.15rem;
        background: rgba(30, 16, 9, 0.85);
        border: 1px solid rgba(255, 95, 0, 0.4);
        color: #ffffff;
        border-radius: 2px;
        font-size: 0.82rem;
        font-weight: 700;
        cursor: pointer;
        transition: all 0.2s ease;
      }

      .refresh-btn:hover:not(:disabled) {
        background: rgba(50, 25, 12, 0.95);
        border-color: #ff5f00;
      }

      .refresh-btn mat-icon {
        font-size: 18px;
        width: 18px;
        height: 18px;
        color: #ff5f00;
      }

      .refresh-btn mat-icon.spin {
        animation: spin 1s infinite linear;
      }

      @keyframes spin {
        from {
          transform: rotate(0deg);
        }
        to {
          transform: rotate(360deg);
        }
      }

      /* Summary Strip */
      .summary-strip {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 1rem;
      }

      @media (max-width: 900px) {
        .summary-strip {
          grid-template-columns: repeat(2, 1fr) !important;
          gap: 0.65rem;
        }
        .summary-item {
          padding: 0.85rem 0.75rem;
        }
        .sum-label {
          font-size: 0.62rem;
        }
        .sum-value {
          font-size: 1.25rem;
        }
        .sum-sub {
          font-size: 0.62rem;
        }
      }

      @media (max-width: 768px) {
        .admin-page-header {
          flex-direction: column;
          gap: 1rem;
          align-items: stretch;
        }
        .header-actions {
          width: 100%;
        }
      }

      @media (max-width: 480px) {
        .summary-strip {
          grid-template-columns: 1fr !important;
        }
      }

      .summary-item {
        background: rgba(26, 14, 8, 0.78);
        border: 1px solid rgba(255, 95, 0, 0.35);
        border-radius: 2px;
        padding: 1.15rem 1.25rem;
        display: flex;
        flex-direction: column;
        gap: 0.25rem;
        backdrop-filter: blur(12px);
      }

      .sum-label {
        font-size: 0.72rem;
        font-weight: 700;
        color: rgba(255, 255, 255, 0.65);
        text-transform: uppercase;
        letter-spacing: 0.08em;
      }

      .sum-value {
        font-size: 1.85rem;
        font-weight: 800;
        color: #ffffff;
        line-height: 1.1;
      }

      .sum-sub {
        font-size: 0.7rem;
        color: rgba(255, 255, 255, 0.5);
      }

      .text-orange {
        color: #ff5f00 !important;
      }
      .text-green {
        color: #34d399 !important;
      }

      /* Filters & Search */
      .filters-bar {
        display: flex;
        flex-direction: column;
        gap: 0.85rem;
        background: rgba(22, 12, 6, 0.85);
        border: 1px solid rgba(255, 95, 0, 0.35);
        border-radius: 2px;
        padding: 1rem;
      }

      .search-box {
        position: relative;
        display: flex;
        align-items: center;
      }

      .search-icon {
        position: absolute;
        left: 0.85rem;
        font-size: 20px;
        width: 20px;
        height: 20px;
        color: #ff5f00;
      }

      .search-input {
        width: 100%;
        background: rgba(12, 6, 3, 0.9);
        border: 1px solid rgba(255, 95, 0, 0.35);
        color: #ffffff;
        font-size: 0.88rem;
        padding: 0.65rem 2.5rem 0.65rem 2.5rem;
        border-radius: 2px;
        outline: none;
        box-sizing: border-box;
      }

      .search-input:focus {
        border-color: #ff5f00;
        box-shadow: 0 0 10px rgba(255, 95, 0, 0.25);
      }

      .clear-search-btn {
        position: absolute;
        right: 0.85rem;
        background: transparent;
        border: none;
        color: rgba(255, 255, 255, 0.5);
        font-size: 1.25rem;
        cursor: pointer;
      }

      .filter-tabs {
        display: flex;
        gap: 0.45rem;
        flex-wrap: wrap;
      }

      .filter-tab {
        padding: 0.45rem 0.85rem;
        background: rgba(30, 16, 9, 0.6);
        border: 1px solid rgba(255, 95, 0, 0.25);
        color: rgba(255, 255, 255, 0.75);
        font-size: 0.78rem;
        font-weight: 700;
        border-radius: 2px;
        cursor: pointer;
        transition: all 0.2s ease;
      }

      .filter-tab:hover {
        background: rgba(255, 95, 0, 0.15);
        color: #ffffff;
      }

      .filter-tab.is-active {
        background: #ff5f00;
        color: #0b0704;
        border-color: #ff5f00;
      }

      /* Receipts Table */
      .table-wrapper {
        background: rgba(20, 10, 5, 0.82);
        border: 1px solid rgba(255, 95, 0, 0.35);
        border-radius: 2px;
        overflow-x: auto;
        -webkit-overflow-scrolling: touch;
        width: 100%;
        max-width: 100%;
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
      }

      .receipts-table {
        width: 100%;
        min-width: 780px;
        border-collapse: collapse;
        text-align: left;
        font-size: 0.82rem;
      }

      .receipts-table th {
        background: rgba(35, 18, 10, 0.95);
        padding: 0.85rem 1rem;
        font-size: 0.7rem;
        font-weight: 800;
        color: #ff8533;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        border-bottom: 1px solid rgba(255, 95, 0, 0.3);
        white-space: nowrap;
      }

      .receipts-table th.col-actions,
      .receipts-table td.col-actions {
        position: sticky;
        right: 0;
        z-index: 5;
        background: #140b06;
        box-shadow: -6px 0 16px rgba(0, 0, 0, 0.45);
        white-space: nowrap;
        text-align: right;
      }

      .receipts-table th.col-actions {
        background: #23120a;
      }

      .receipts-table td {
        padding: 0.85rem 1rem;
        border-bottom: 1px solid rgba(255, 95, 0, 0.15);
        color: rgba(255, 255, 255, 0.85);
        vertical-align: middle;
      }

      .receipts-table tbody tr:hover {
        background: rgba(255, 95, 0, 0.08);
      }

      .receipts-table tbody tr:hover td.col-actions {
        background: #241309;
      }

      .receipts-table tbody tr.row-pending {
        background: rgba(255, 95, 0, 0.05);
      }

      .font-mono {
        font-family: var(--font-mono, monospace);
      }

      .status-pill {
        display: inline-block;
        padding: 0.2rem 0.5rem;
        border-radius: 3px;
        font-size: 0.72rem;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        white-space: nowrap;
      }

      .status-pill[data-status='pendiente'] {
        color: #fbbf24;
        background: rgba(245, 158, 11, 0.15);
        border: 1px solid rgba(245, 158, 11, 0.35);
      }

      .status-pill[data-status='aprobado'] {
        color: #34d399;
        background: rgba(16, 185, 129, 0.15);
        border: 1px solid rgba(16, 185, 129, 0.35);
      }

      .status-pill[data-status='rechazado'] {
        color: #fca5a5;
        background: rgba(239, 68, 68, 0.15);
        border: 1px solid rgba(239, 68, 68, 0.35);
      }

      .ref-badge {
        display: inline-block;
        padding: 0.25rem 0.55rem;
        background: rgba(255, 95, 0, 0.18);
        border: 1px solid rgba(255, 95, 0, 0.45);
        color: #ffaa73;
        font-weight: 700;
        border-radius: 2px;
      }

      .cell-stack {
        display: flex;
        flex-direction: column;
        gap: 0.15rem;
      }

      .socio-name {
        color: #ffffff;
        font-size: 0.88rem;
      }

      .socio-meta {
        font-size: 0.72rem;
        color: rgba(255, 255, 255, 0.6);
      }

      .socio-email {
        font-size: 0.72rem;
        color: #ffffff;
        text-decoration: none;
      }

      .socio-email:hover {
        text-decoration: underline;
      }

      .exp-title-link {
        text-decoration: none;
        color: #ffffff;
        transition: color 0.15s ease;
        display: inline-block;
      }

      .exp-title-link:hover .exp-title {
        color: #ff5f00;
        text-decoration: underline;
      }

      .exp-title {
        color: inherit;
      }

      .exp-provider-link {
        font-size: 0.72rem;
        font-weight: 600;
        color: #ff5f00;
        text-decoration: none;
        display: inline-flex;
        align-items: center;
        gap: 0.25rem;
        transition: opacity 0.15s ease, text-decoration 0.15s ease;
      }

      .exp-provider-link:hover {
        text-decoration: underline;
        opacity: 0.85;
      }

      .exp-provider-name {
        color: inherit;
      }

      .exp-date {
        font-size: 0.72rem;
        color: rgba(255, 255, 255, 0.6);
      }

      .seats-chip {
        display: inline-block;
        padding: 0.2rem 0.5rem;
        background: rgba(255, 255, 255, 0.1);
        border-radius: 2px;
        font-weight: 700;
        font-size: 0.75rem;
      }

      .amount-val {
        font-size: 0.95rem;
        color: #ffffff;
      }

      .discount-meta {
        font-size: 0.7rem;
        color: #fbbf24;
      }

      .thumb-btn {
        background: transparent;
        border: 1px solid rgba(255, 95, 0, 0.35);
        border-radius: 2px;
        padding: 2px;
        cursor: pointer;
        display: inline-flex;
        overflow: hidden;
      }

      .receipt-thumb-img {
        width: 44px;
        height: 44px;
        object-fit: cover;
        display: block;
      }

      .pdf-thumb {
        width: 44px;
        height: 44px;
        background: rgba(239, 68, 68, 0.2);
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        color: #fca5a5;
        font-size: 0.65rem;
        font-weight: 700;
      }

      .pdf-thumb mat-icon {
        font-size: 18px;
        width: 18px;
        height: 18px;
      }

      .img-thumb-placeholder {
        width: 44px;
        height: 44px;
        background: rgba(255, 95, 0, 0.12);
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        color: #ff5f00;
        font-size: 0.65rem;
        font-weight: 700;
      }

      .img-thumb-placeholder mat-icon {
        font-size: 18px;
        width: 18px;
        height: 18px;
      }

      .status-badge {
        display: inline-flex;
        align-items: center;
        gap: 0.35rem;
        padding: 0.25rem 0.6rem;
        border-radius: 2px;
        font-size: 0.72rem;
        font-weight: 800;
        text-transform: uppercase;
        letter-spacing: 0.04em;
      }

      .status-badge mat-icon {
        font-size: 14px;
        width: 14px;
        height: 14px;
      }

      .status-badge[data-status='aprobado'] {
        background: rgba(16, 185, 129, 0.2);
        border: 1px solid #10b981;
        color: #34d399;
      }

      .status-badge[data-status='pendiente'] {
        background: rgba(255, 95, 0, 0.2);
        border: 1px solid #ff5f00;
        color: #ff8533;
      }

      .status-badge[data-status='rechazado'] {
        background: rgba(239, 68, 68, 0.2);
        border: 1px solid #ef4444;
        color: #fca5a5;
      }

      .review-btn {
        padding: 0.4rem 0.85rem;
        background: rgba(255, 95, 0, 0.2);
        border: 1px solid #ff5f00;
        color: #ffffff;
        font-size: 0.78rem;
        font-weight: 700;
        border-radius: 2px;
        cursor: pointer;
        transition: all 0.2s ease;
      }

      .review-btn:hover {
        background: #ff5f00;
        color: #0b0704;
      }

      /* Modal Backdrop & Card */
      .modal-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(4, 2, 1, 0.65);
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 1.5rem;
        z-index: 1000;
      }

      .receipt-modal-card {
        display: grid;
        grid-template-columns: minmax(320px, 1fr) minmax(360px, 1.2fr);
        width: min(960px, 100%);
        max-height: min(720px, 92vh);
        background: rgba(20, 10, 5, 0.78);
        backdrop-filter: blur(20px);
        -webkit-backdrop-filter: blur(20px);
        border: 1px solid rgba(255, 95, 0, 0.35);
        border-radius: 3px;
        box-shadow: 0 25px 70px rgba(0, 0, 0, 0.7);
        overflow: hidden;
      }

      .receipt-modal-preview {
        background: rgba(8, 4, 2, 0.55);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 1rem;
        overflow: auto;
      }

      .preview-img {
        max-width: 100%;
        max-height: 100%;
        object-fit: contain;
      }

      .pdf-preview-box {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 1rem;
        text-align: center;
        color: #ffffff;
      }

      .pdf-icon-big {
        font-size: 64px;
        width: 64px;
        height: 64px;
        color: #ef4444;
      }

      .open-pdf-btn {
        display: inline-flex;
        align-items: center;
        gap: 0.5rem;
        padding: 0.6rem 1rem;
        background: #ff5f00;
        color: #0b0704;
        text-decoration: none;
        font-weight: 700;
        font-size: 0.8rem;
        border-radius: 2px;
      }

      .receipt-modal-details {
        display: flex;
        flex-direction: column;
        padding: 1.75rem;
        overflow-y: auto;
        gap: 1.25rem;
      }

      .modal-head {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
      }

      .modal-title {
        color: #ffffff;
        font-size: 1.4rem;
        margin: 0;
      }

      .modal-close-btn {
        background: transparent;
        border: none;
        color: #ffffff;
        font-size: 1.75rem;
        cursor: pointer;
        line-height: 1;
      }

      .expected-amount-card {
        background: rgba(30, 16, 9, 0.85);
        border: 1px solid rgba(255, 95, 0, 0.35);
        border-radius: 2px;
        padding: 1rem;
        display: flex;
        flex-direction: column;
        gap: 0.2rem;
      }

      .exp-lbl {
        font-size: 0.72rem;
        font-weight: 700;
        color: rgba(255, 255, 255, 0.65);
        text-transform: uppercase;
      }

      .exp-val {
        font-size: 1.75rem;
        font-weight: 800;
      }

      .exp-hint {
        font-size: 0.72rem;
        color: rgba(255, 255, 255, 0.55);
      }

      .meta-data-list {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 0.65rem 1rem;
        font-size: 0.82rem;
        margin: 0;
      }

      .meta-data-list dt {
        color: rgba(255, 255, 255, 0.5);
      }

      .meta-data-list dd {
        margin: 0;
        color: #ffffff;
      }

      .phone-data-row {
        display: inline-flex;
        align-items: center;
        gap: 0.5rem;
        flex-wrap: wrap;
      }

      .contact-whatsapp-link {
        display: inline-flex;
        align-items: center;
        gap: 0.25rem;
        padding: 0.15rem 0.55rem;
        font-size: 0.76rem;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: #25d366;
        background: rgba(37, 211, 102, 0.12);
        border: 1px solid rgba(37, 211, 102, 0.35);
        border-radius: 9999px;
        text-decoration: none;
        transition: all 0.2s ease;
      }

      .contact-whatsapp-link:hover {
        background: rgba(37, 211, 102, 0.25);
        border-color: #25d366;
        color: #ffffff;
        transform: translateY(-1px);
      }

      .arrow-up-right-icon {
        font-size: 0.85rem !important;
        width: 0.85rem !important;
        height: 0.85rem !important;
        line-height: 0.85rem !important;
      }

      .modal-actions-row {
        display: flex;
        gap: 0.75rem;
      }

      .btn-approve {
        flex: 1;
        padding: 0.75rem 1rem;
        background: rgba(16, 185, 129, 0.15);
        border: 1px solid rgba(16, 185, 129, 0.6);
        color: #34d399;
        font-weight: 700;
        font-size: 0.88rem;
        border-radius: 2px;
        cursor: pointer;
        transition: all 0.2s ease;
      }

      .btn-approve:hover {
        background: rgba(16, 185, 129, 0.3);
        border-color: #10b981;
      }

      .btn-reject {
        flex: 1;
        padding: 0.75rem 1rem;
        background: rgba(239, 68, 68, 0.15);
        border: 1px solid rgba(239, 68, 68, 0.6);
        color: #fca5a5;
        font-weight: 700;
        font-size: 0.88rem;
        border-radius: 2px;
        cursor: pointer;
        transition: all 0.2s ease;
      }

      .btn-reject:hover {
        background: rgba(239, 68, 68, 0.3);
        border-color: #ef4444;
      }

      .btn-download-action {
        flex: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 0.75rem 1rem;
        background: rgba(0, 220, 130, 0.18);
        border: 1px solid rgba(0, 220, 130, 0.45);
        color: #00dc82;
        font-weight: 700;
        font-size: 0.88rem;
        border-radius: 2px;
        text-decoration: none;
        cursor: pointer;
        transition: all 0.2s ease;
      }

      .btn-download-action:hover {
        background: rgba(0, 220, 130, 0.32);
        border-color: #00dc82;
        color: #ffffff;
      }

      .reject-box {
        display: flex;
        flex-direction: column;
        gap: 0.6rem;
        background: rgba(30, 10, 8, 0.7);
        border: 1px solid rgba(239, 68, 68, 0.4);
        padding: 1rem;
        border-radius: 2px;
      }

      .reject-label {
        font-size: 0.78rem;
        font-weight: 700;
        color: #fca5a5;
      }

      .quick-reasons-row {
        display: flex;
        flex-wrap: wrap;
        gap: 0.4rem;
        margin-bottom: 0.25rem;
      }

      .quick-reason-chip {
        padding: 0.25rem 0.55rem;
        font-size: 0.72rem;
        background: rgba(239, 68, 68, 0.12);
        border: 1px solid rgba(239, 68, 68, 0.35);
        color: #fca5a5;
        border-radius: 2px;
        cursor: pointer;
        transition: all 0.15s ease;
      }

      .quick-reason-chip:hover {
        background: rgba(239, 68, 68, 0.28);
        border-color: #ef4444;
        color: #ffffff;
      }

      .reject-textarea {
        background: #0d0604;
        border: 1px solid rgba(239, 68, 68, 0.4);
        color: #ffffff;
        font-size: 0.82rem;
        padding: 0.5rem;
        border-radius: 2px;
        outline: none;
      }

      .reject-actions {
        display: flex;
        justify-content: flex-end;
        gap: 0.5rem;
      }

      .cancel-btn {
        padding: 0.5rem 0.85rem;
        background: transparent;
        border: 1px solid rgba(255, 255, 255, 0.3);
        color: #ffffff;
        font-size: 0.78rem;
        cursor: pointer;
        border-radius: 2px;
      }

      .confirm-reject-btn {
        padding: 0.5rem 0.85rem;
        background: #ef4444;
        border: none;
        color: #ffffff;
        font-size: 0.78rem;
        font-weight: 700;
        cursor: pointer;
        border-radius: 2px;
      }

      .status-summary-box {
        display: flex;
        align-items: center;
        gap: 0.75rem;
        padding: 0.85rem 1rem;
        border-radius: 2px;
      }

      .status-summary-box[data-status='aprobado'] {
        background: rgba(16, 185, 129, 0.15);
        border: 1px solid rgba(16, 185, 129, 0.4);
        color: #34d399;
      }

      .status-summary-box[data-status='pendiente'] {
        background: rgba(245, 158, 11, 0.15);
        border: 1px solid rgba(245, 158, 11, 0.4);
        color: #fbbf24;
      }

      .status-summary-box[data-status='rechazado'] {
        background: rgba(239, 68, 68, 0.15);
        border: 1px solid rgba(239, 68, 68, 0.4);
        color: #fca5a5;
      }

      .rej-text {
        font-size: 0.75rem;
        margin: 0.25rem 0 0;
      }

      .download-link-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 0.5rem;
        padding: 0.65rem;
        background: rgba(255, 255, 255, 0.08);
        border: 1px solid rgba(255, 255, 255, 0.2);
        color: #ffffff;
        text-decoration: none;
        font-size: 0.78rem;
        font-weight: 600;
        border-radius: 2px;
      }

      .download-link-btn:hover {
        background: rgba(255, 255, 255, 0.16);
      }

      .empty-box {
        padding: 4rem 2rem;
        text-align: center;
        background: rgba(20, 10, 5, 0.85);
        border: 1px solid rgba(255, 95, 0, 0.35);
        border-radius: 2px;
      }

      .empty-box mat-icon {
        font-size: 48px;
        width: 48px;
        height: 48px;
        color: rgba(255, 95, 0, 0.5);
        margin-bottom: 0.5rem;
      }

      .empty-box h3 {
        color: #ffffff;
        margin: 0 0 0.5rem;
      }

      .empty-box p {
        color: rgba(255, 255, 255, 0.6);
        margin: 0;
      }

      @media (max-width: 768px) {
        .modal-backdrop {
          padding: 0.5rem !important;
        }

        .receipt-modal-card {
          grid-template-columns: 1fr !important;
          max-height: 94vh !important;
          width: 100% !important;
          max-width: 100% !important;
          overflow-y: auto !important;
        }

        .receipt-modal-preview {
          max-height: 260px !important;
          padding: 0.75rem !important;
          background: rgba(8, 4, 2, 0.7) !important;
          overflow-y: auto !important;
          border-bottom: 1px solid rgba(255, 95, 0, 0.25) !important;
        }

        .receipt-img {
          max-height: 240px !important;
          width: auto !important;
          max-width: 100% !important;
          margin: 0 auto !important;
          display: block !important;
        }

        .receipt-modal-details {
          padding: 1rem 1rem 1.25rem !important;
          gap: 0.75rem !important;
          overflow-y: visible !important;
        }

        .meta-data-list {
          grid-template-columns: 1fr !important;
          gap: 0.4rem !important;
        }

        .modal-actions-row {
          flex-direction: column !important;
          width: 100% !important;
          gap: 0.5rem !important;
        }

        .modal-actions-row button,
        .modal-actions-row a {
          width: 100% !important;
          justify-content: center !important;
          text-align: center !important;
          box-sizing: border-box !important;
        }

        .table-footer-actions {
          flex-direction: column;
          gap: 0.75rem;
        }

        .table-footer-actions .btn-footer-action {
          width: 100%;
          justify-content: center;
        }
      }
    `,
  ],
})
export class AdminReceiptsComponent {
  readonly store = inject(AdminStoreService);
  private readonly experienceService = inject(ExperienceService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly searchQuery = signal<string>('');
  readonly statusFilter = signal<StatusFilter>('todos');
  readonly selected = signal<TransferSubmission | null>(null);
  readonly targetRefQuery = signal<string | null>(null);
  private hasOpenedTargetModal = false;

  constructor() {
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const ref = params.get('ref') || params.get('id');
        if (ref) {
          const clean = ref.trim();
          this.targetRefQuery.set(clean);
          this.searchQuery.set(clean);
          this.hasOpenedTargetModal = false;
        }
      });

    effect(() => {
      const submissions = this.store.submissions();
      const target = this.targetRefQuery()?.toLowerCase().trim();
      if (target && submissions.length > 0 && !this.selected() && !this.hasOpenedTargetModal) {
        const found = submissions.find(
          (s) => s.reference.toLowerCase() === target || s.id.toLowerCase() === target,
        );
        if (found) {
          this.hasOpenedTargetModal = true;
          this.selected.set(found);
        }
      }
    });
  }

  readonly filteredSubmissions = computed(() => {
    let list = this.store.submissions();
    const query = this.searchQuery().trim().toLowerCase();
    const status = this.statusFilter();

    if (status !== 'todos') {
      list = list.filter((s) => s.status === status);
    }

    if (query) {
      list = list.filter((s) => {
        const nameMatch = s.fullName.toLowerCase().includes(query);
        const refMatch = s.reference.toLowerCase().includes(query);
        const dniMatch = s.dni.includes(query);
        const emailMatch = s.email.toLowerCase().includes(query);
        const expMatch = s.experienceTitle.toLowerCase().includes(query);
        return nameMatch || refMatch || dniMatch || emailMatch || expMatch;
      });
    }

    return list;
  });

  refresh(): void {
    void this.store.loadAllSubmissions();
  }

  downloadReceiptsList(): void {
    const list = this.store.submissions();
    const headers = [
      'Referencia',
      'Socio',
      'DNI',
      'Email',
      'Teléfono',
      'Experiencia',
      'Fecha Salida',
      'Cupos',
      'Importe',
      'Descuento',
      'Estado',
      'Fecha Envío',
    ];
    const escapeCsv = (val: any) => {
      let str = val != null ? String(val) : '';
      if (/^[=+\-@\t\r]/.test(str)) {
        str = "'" + str;
      }
      return `"${str.replace(/"/g, '""')}"`;
    };
    const rows = [
      headers.map(escapeCsv).join(','),
      ...list.map((s) =>
        [
          escapeCsv(s.reference),
          escapeCsv(s.fullName),
          escapeCsv(s.dni),
          escapeCsv(s.email),
          escapeCsv(s.phone),
          escapeCsv(s.experienceTitle),
          escapeCsv(s.date),
          escapeCsv(s.participants),
          escapeCsv(s.amountArs),
          escapeCsv(s.discountCode || '—'),
          escapeCsv(s.status.toUpperCase()),
          escapeCsv(new Date(s.submittedAt).toLocaleDateString('es-AR')),
        ].join(','),
      ),
    ];
    const blob = new Blob(['\uFEFF' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `comprobantes_reservas_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  openReceipt(sub: TransferSubmission): void {
    this.selected.set(sub);
  }

  closeReceipt(): void {
    this.selected.set(null);
  }

  onSubmissionStatusChanged(_event: { id: string; status: 'rechazado'; reason: string }): void {
    this.closeReceipt();
  }

  readonly thumbnailUrls = signal<Record<string, string>>({});
  readonly failedThumbnails = signal<Record<string, boolean>>({});
  private readonly resolvingThumbnails = new Set<string>();

  isPdf(mimeType?: string, fileName?: string, url?: string): boolean {
    const type = (mimeType || '').toLowerCase();
    const name = (fileName || '').toLowerCase();
    const u = (url || '').toLowerCase();
    return type.includes('pdf') || name.endsWith('.pdf') || u.includes('.pdf');
  }

  getThumbnailUrl(sub: TransferSubmission): string | null {
    if (this.failedThumbnails()[sub.id]) return null;
    const cached = this.thumbnailUrls()[sub.id];
    if (cached) return cached;

    const rawUrl = sub.receipt.url;
    if (
      rawUrl &&
      (rawUrl.startsWith('http://') ||
        rawUrl.startsWith('https://') ||
        rawUrl.startsWith('data:') ||
        rawUrl.startsWith('blob:'))
    ) {
      return rawUrl;
    }

    const key = sub.receipt.storageKey || rawUrl;
    if (key) {
      void this.resolveThumbnail(sub.id, key);
    }
    return null;
  }

  async resolveThumbnail(id: string, key: string): Promise<void> {
    if (this.resolvingThumbnails.has(id)) return;
    this.resolvingThumbnails.add(id);
    try {
      const signed = await this.store.getSignedReceiptUrl(key);
      if (signed) {
        this.thumbnailUrls.update((m) => ({ ...m, [id]: signed }));
      } else {
        this.failedThumbnails.update((m) => ({ ...m, [id]: true }));
      }
    } catch {
      this.failedThumbnails.update((m) => ({ ...m, [id]: true }));
    } finally {
      this.resolvingThumbnails.delete(id);
    }
  }

  onThumbnailError(id: string): void {
    this.failedThumbnails.update((m) => ({ ...m, [id]: true }));
  }

  getExperienceForSubmission(sub: TransferSubmission): Experience | undefined {
    const list = this.experienceService.experiences();
    if (!list || list.length === 0) return undefined;

    if (sub.experienceId) {
      const match = list.find(
        (e) => e.id === sub.experienceId || e.slug === sub.experienceId,
      );
      if (match) return match;
    }

    if (sub.experienceTitle) {
      const normTitle = sub.experienceTitle.trim().toLowerCase();
      const match = list.find((e) => e.title?.trim().toLowerCase() === normTitle);
      if (match) return match;
    }

    return undefined;
  }

  getExperiencePublicUrl(sub: TransferSubmission): string {
    const exp = this.getExperienceForSubmission(sub);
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
    const exp = this.getExperienceForSubmission(sub);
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
}
