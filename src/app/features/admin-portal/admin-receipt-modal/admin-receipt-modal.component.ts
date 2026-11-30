import {
  Component,
  EventEmitter,
  HostListener,
  Output,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { FechaPipe, ArsPipe } from '../../../shared/pipes/format.pipes';
import { AdminStoreService } from '../../../core/services/admin-store.service';
import { ExperienceService } from '../../../core/services/experience.service';
import { Experience } from '../../../core/models/experience.model';
import { TransferSubmission } from '../../../core/models/bank-transfer.model';
import { DEFAULT_CLUB_PROFILE, isClubExperience } from '../../../core/models/club-profile.model';
import { getPublicExperienceUrl, getPublicProviderUrl } from '../../../shared/utils/csv.util';

@Component({
  selector: 'app-admin-receipt-modal',
  standalone: true,
  imports: [CommonModule, MatIconModule, FechaPipe, ArsPipe],
  template: `
    @if (currentSub(); as sub) {
      <div class="modal-backdrop" role="presentation" (click)="close()">
        <div
          class="receipt-modal-card"
          role="dialog"
          aria-modal="true"
          (click)="$event.stopPropagation()"
        >
          <!-- Columna Izquierda: Vista Previa del Archivo -->
          <div class="receipt-modal-preview">
            @if (isPdf(sub.receipt.mimeType, sub.receipt.fileName, sub.receipt.url)) {
              <div class="pdf-preview-box">
                <mat-icon class="pdf-icon-big">picture_as_pdf</mat-icon>
                <strong>{{ sub.receipt.fileName || 'Comprobante.pdf' }}</strong>
                @if (sub.receipt.url && isValidUrl(sub.receipt.url)) {
                  <a
                    [href]="sub.receipt.url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="open-pdf-btn"
                  >
                    <mat-icon>open_in_new</mat-icon>
                    <span>Abrir PDF en pestaña nueva</span>
                  </a>
                }
              </div>
            } @else if (!isValidUrl(sub.receipt.url)) {
              <div class="loading-preview-box">
                <mat-icon class="spin-icon">sync</mat-icon>
                <span>Cargando comprobante...</span>
              </div>
            } @else if (previewError()) {
              <div class="img-fallback-box">
                <mat-icon class="fallback-icon">broken_image</mat-icon>
                <span>No se pudo previsualizar la imagen</span>
                <a
                  [href]="sub.receipt.url"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="open-pdf-btn"
                >
                  <mat-icon>open_in_new</mat-icon>
                  <span>Abrir archivo en pestaña nueva</span>
                </a>
              </div>
            } @else {
              <div class="img-preview-box">
                <img
                  [src]="sub.receipt.url"
                  [alt]="'Comprobante de ' + sub.fullName"
                  class="preview-img"
                  (error)="previewError.set(true)"
                />
              </div>
            }
          </div>

          <!-- Columna Derecha: Detalle y Acciones -->
          <div class="receipt-modal-details">
            <div class="modal-head">
              <div>
                <span class="section-kicker">DETALLE DE COMPROBANTE</span>
                <h2 class="modal-title font-mono">{{ sub.reference }}</h2>
              </div>
              <button
                type="button"
                class="modal-close-btn"
                (click)="close()"
                aria-label="Cerrar modal"
              >
                ×
              </button>
            </div>

            <!-- Cuadro de Monto Esperado -->
            <div class="expected-amount-card">
              <span class="exp-lbl">Importe Transferido</span>
              <strong class="exp-val text-green">{{ sub.amountArs | ars }}</strong>
              <span class="exp-hint"
                >Verificá que el comprobante adjunto coincida con este importe.</span
              >
            </div>

            <!-- Lista de Datos -->
            <dl class="meta-data-list">
              <div>
                <dt>Titular:</dt>
                <dd>
                  <strong>{{ sub.fullName }}</strong>
                </dd>
              </div>
              <div>
                <dt>DNI:</dt>
                <dd class="font-mono">{{ sub.dni }}</dd>
              </div>
              <div>
                <dt>Email:</dt>
                <dd>{{ sub.email }}</dd>
              </div>
              <div>
                <dt>Teléfono:</dt>
                <dd class="phone-data-row">
                  <span>{{ sub.phone || '—' }}</span>
                  @if (getReservationWhatsappLink(sub); as waLink) {
                    <a
                      [href]="waLink"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="contact-whatsapp-link"
                      title="Contactar por WhatsApp sobre esta reserva"
                    >
                      <span>Contactar</span>
                    </a>
                  }
                </dd>
              </div>
              <div>
                <dt>Experiencia:</dt>
                <dd>
                  <a
                    [href]="getExperiencePublicUrl(sub)"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="modal-exp-link"
                    title="Ver experiencia pública en pestaña nueva"
                  >
                    <span>{{ sub.experienceTitle }}</span>
                    <mat-icon class="link-ext-icon">open_in_new</mat-icon>
                  </a>
                </dd>
              </div>
              <div>
                <dt>Responsable:</dt>
                <dd>
                  <a
                    [href]="getSubmissionProviderInfo(sub).url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="modal-prov-link"
                    title="Ver perfil del prestador en pestaña nueva"
                  >
                    <span>{{ getSubmissionProviderInfo(sub).name }}</span>
                    <mat-icon class="link-ext-icon">open_in_new</mat-icon>
                  </a>
                </dd>
              </div>
              <div>
                <dt>Fecha Salida:</dt>
                <dd>{{ sub.date | fecha: 'larga' }}</dd>
              </div>
              <div>
                <dt>Cupos:</dt>
                <dd>{{ sub.participants }} personas</dd>
              </div>
              <div>
                <dt>Enviado el:</dt>
                <dd>{{ sub.submittedAt | fecha: 'corta' }}</dd>
              </div>
              @if (sub.discountCode) {
                <div>
                  <dt>Descuento:</dt>
                  <dd>{{ sub.discountCode }} (-{{ sub.discountArs | ars }})</dd>
                </div>
              }
            </dl>

            <!-- Estado del Comprobante: aprobado o pendiente son verdes -->
            <div class="status-summary-box" [attr.data-status]="sub.status">
              <mat-icon>{{
                sub.status === 'rechazado'
                  ? 'cancel'
                  : 'verified'
              }}</mat-icon>
              <div>
                <strong>
                  @if (sub.status === 'aprobado') {
                    Pago APROBADO
                  } @else if (sub.status === 'rechazado') {
                    Pago RECHAZADO / DADO DE BAJA
                  } @else {
                    Pago APROBADO PENDIENTE DE REVISIÓN
                  }
                </strong>
                @if (sub.reviewedAt) {
                  <span> · {{ sub.reviewedAt | fecha: 'corta' }}</span>
                }
                @if (sub.status === 'rechazado' && sub.rejectionReason) {
                  <p class="rej-text">{{ sub.rejectionReason }}</p>
                }
              </div>
            </div>

            <!-- Acciones de Validación / Descarga: sólo DAR DE BAJA y Descargar comprobante (blanco) -->
            @if (!rejecting()) {
              <div class="modal-actions-row">
                @if (sub.status !== 'rechazado') {
                  <button
                    type="button"
                    class="btn-dar-baja"
                    (click)="rejecting.set(true)"
                    title="Dar de baja reserva, rechazar pago y liberar cupos"
                  >
                    DAR DE BAJA
                  </button>
                }
                <a
                  [href]="sub.receipt.url"
                  [download]="sub.receipt.fileName || 'comprobante.jpg'"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn-download-white"
                  (click)="onDownloadClick($event, sub)"
                  title="Descargar comprobante"
                >
                  <mat-icon class="btn-icon">download</mat-icon>
                  <span>Descargar comprobante</span>
                </a>
              </div>
            } @else {
              <div class="reject-box">
                <label class="reject-label" for="baja-reason-input">Motivo de la baja / rechazo:</label>
                <div class="quick-reasons-row">
                  <button type="button" class="quick-reason-chip" (click)="rejectionReason.set('Comprobante ilegible o borroso.')">Ilegible</button>
                  <button type="button" class="quick-reason-chip" (click)="rejectionReason.set('El monto transferido no coincide con el total de la reserva.')">Monto incorrecto</button>
                  <button type="button" class="quick-reason-chip" (click)="rejectionReason.set('La transferencia no impactó en la cuenta bancaria.')">No acreditado</button>
                  <button type="button" class="quick-reason-chip" (click)="rejectionReason.set('Comprobante duplicado o ya utilizado.')">Duplicado</button>
                  <button type="button" class="quick-reason-chip" (click)="rejectionReason.set('Reserva dada de baja por administración. Ante cualquier duda contactá al Club.')">Baja general</button>
                </div>
                <textarea
                  id="baja-reason-input"
                  class="reject-textarea"
                  rows="2"
                  placeholder="Ej: Reserva dada de baja. Si tenés dudas, contactá al Club..."
                  [value]="rejectionReason()"
                  (input)="rejectionReason.set($any($event.target).value)"
                ></textarea>
                <div class="reject-actions">
                  <button type="button" class="cancel-btn" (click)="rejecting.set(false); rejectError.set(null)">
                    Cancelar
                  </button>
                  <button
                    type="button"
                    class="confirm-reject-btn"
                    [disabled]="rejectionReason().trim().length < 4 || processing()"
                    (click)="confirmBaja(sub.id)"
                  >
                    {{ processing() ? 'Dando de baja...' : 'Confirmar Baja' }}
                  </button>
                </div>
                @if (rejectError(); as err) {
                  <p class="reject-error-msg" role="alert">{{ err }}</p>
                }
              </div>
            }
          </div>
        </div>
      </div>
    }
  `,
  styles: [
    `
      :host {
        display: block;
      }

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

      .img-preview-box {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        height: 100%;
      }

      .preview-img {
        max-width: 100%;
        max-height: 100%;
        object-fit: contain;
        border-radius: 2px;
      }

      .pdf-preview-box {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 1rem;
        text-align: center;
        color: #ffffff;
      }

      .loading-preview-box,
      .img-fallback-box {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 1rem;
        text-align: center;
        color: rgba(255, 255, 255, 0.7);
        font-size: 0.85rem;
      }

      .spin-icon {
        font-size: 48px !important;
        width: 48px !important;
        height: 48px !important;
        color: #ff5f00;
        animation: spin 1.5s linear infinite;
      }

      @keyframes spin {
        from {
          transform: rotate(0deg);
        }
        to {
          transform: rotate(360deg);
        }
      }

      .fallback-icon {
        font-size: 48px !important;
        width: 48px !important;
        height: 48px !important;
        color: rgba(255, 255, 255, 0.4);
      }

      .pdf-icon-big {
        font-size: 64px !important;
        width: 64px !important;
        height: 64px !important;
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
        transition: opacity 0.2s ease;
      }

      .open-pdf-btn:hover {
        opacity: 0.9;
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

      .section-kicker {
        font-size: 0.7rem;
        font-weight: 800;
        color: #ff5f00;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        display: block;
        margin-bottom: 0.25rem;
      }

      .modal-title {
        color: #ffffff;
        font-size: 1.4rem;
        margin: 0;
        font-weight: 800;
        letter-spacing: 0.04em;
      }

      .font-mono {
        font-family: var(--font-mono, monospace);
      }

      .modal-close-btn {
        background: transparent;
        border: none;
        color: #ffffff;
        font-size: 1.75rem;
        cursor: pointer;
        line-height: 1;
        padding: 0 0.25rem;
        opacity: 0.75;
        transition: opacity 0.2s ease;
      }

      .modal-close-btn:hover {
        opacity: 1;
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
        letter-spacing: 0.05em;
      }

      .exp-val {
        font-size: 1.75rem;
        font-weight: 800;
      }

      .text-green {
        color: #00dc82;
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
        font-size: 0.78rem;
      }

      .meta-data-list dd {
        margin: 0;
        color: #ffffff;
      }

      .modal-exp-link,
      .modal-prov-link {
        display: inline-flex;
        align-items: center;
        gap: 0.35rem;
        color: #ffffff;
        text-decoration: none;
        transition: color 0.15s ease;
      }

      .modal-prov-link {
        color: #ff5f00;
        font-weight: 600;
      }

      .modal-exp-link:hover,
      .modal-prov-link:hover {
        text-decoration: underline;
      }

      .link-ext-icon {
        font-size: 14px !important;
        width: 14px !important;
        height: 14px !important;
        opacity: 0.7;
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
        justify-content: center;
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

      .status-summary-box {
        display: flex;
        align-items: center;
        gap: 0.75rem;
        padding: 0.85rem 1rem;
        border-radius: 2px;
      }

      .status-summary-box[data-status='aprobado'],
      .status-summary-box[data-status='pendiente'] {
        background: rgba(16, 185, 129, 0.15);
        border: 1px solid rgba(16, 185, 129, 0.4);
        color: #34d399;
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

      .modal-actions-row {
        display: flex;
        gap: 0.75rem;
      }

      .btn-dar-baja {
        flex: 1;
        padding: 0.75rem 1rem;
        background: rgba(239, 68, 68, 0.15);
        border: 1px solid rgba(239, 68, 68, 0.6);
        color: #fca5a5;
        font-weight: 700;
        font-size: 0.88rem;
        letter-spacing: 0.03em;
        border-radius: 2px;
        cursor: pointer;
        transition: all 0.2s ease;
      }

      .btn-dar-baja:hover {
        background: rgba(239, 68, 68, 0.3);
        border-color: #ef4444;
        color: #ffffff;
      }

      .btn-download-white {
        flex: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 0.45rem;
        padding: 0.75rem 1rem;
        background: #ffffff !important;
        border: 1px solid #ffffff !important;
        color: #000000 !important;
        font-weight: 800;
        font-size: 0.88rem;
        letter-spacing: 0.02em;
        border-radius: 2px;
        text-decoration: none;
        cursor: pointer;
        transition: all 0.2s ease;
      }

      .btn-download-white:hover {
        background: #f1f5f9 !important;
        border-color: #f1f5f9 !important;
        color: #000000 !important;
        transform: translateY(-1px);
        box-shadow: 0 4px 15px rgba(255, 255, 255, 0.25);
      }

      .btn-icon {
        font-size: 1.05rem !important;
        width: 1.05rem !important;
        height: 1.05rem !important;
        line-height: 1.05rem !important;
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
        font-family: inherit;
      }

      .reject-actions {
        display: flex;
        justify-content: flex-end;
        gap: 0.5rem;
      }

      .cancel-btn {
        padding: 0.5rem 0.85rem;
        background: transparent;
        border: 1px solid rgba(255, 255, 255, 0.25);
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

      .confirm-reject-btn:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }

      .reject-error-msg {
        margin: 0;
        font-size: 0.78rem;
        color: #fca5a5;
        background: rgba(239, 68, 68, 0.15);
        border: 1px solid rgba(239, 68, 68, 0.3);
        padding: 0.4rem 0.6rem;
        border-radius: 2px;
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
        }

        .receipt-modal-details {
          padding: 1rem !important;
          gap: 1rem !important;
        }

        .meta-data-list {
          grid-template-columns: 1fr !important;
        }

        .modal-actions-row {
          flex-direction: column !important;
        }
      }
    `,
  ],
})
export class AdminReceiptModalComponent {
  private readonly adminStore = inject(AdminStoreService);
  private readonly experienceService = inject(ExperienceService);

  readonly submission = input<TransferSubmission | null>(null);
  @Output() closed = new EventEmitter<void>();
  @Output() statusChanged = new EventEmitter<{
    id: string;
    status: 'rechazado';
    reason: string;
  }>();

  readonly currentSub = signal<TransferSubmission | null>(null);
  readonly rejecting = signal<boolean>(false);
  readonly rejectionReason = signal<string>('');
  readonly processing = signal<boolean>(false);
  readonly previewError = signal<boolean>(false);
  readonly rejectError = signal<string | null>(null);

  constructor() {
    try {
      effect(() => {
        const sub = this.submission();
        this.currentSub.set(sub);
        this.rejecting.set(false);
        this.rejectionReason.set('');
        this.previewError.set(false);
        this.rejectError.set(null);
        if (sub) {
          void this.resolveSignedUrl(sub);
        }
      });
    } catch {
      // Permite instanciación directa en entornos de testing unitario sin effect scheduler
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.close();
  }

  close(): void {
    this.rejectError.set(null);
    this.closed.emit();
  }

  isValidUrl(url?: string): boolean {
    if (!url) return false;
    return (
      url.startsWith('http://') ||
      url.startsWith('https://') ||
      url.startsWith('data:') ||
      url.startsWith('blob:')
    );
  }

  isPdf(mimeType?: string, fileName?: string, url?: string): boolean {
    const type = (mimeType || '').toLowerCase();
    const name = (fileName || '').toLowerCase();
    const u = (url || '').toLowerCase();
    return type.includes('pdf') || name.endsWith('.pdf') || u.includes('.pdf');
  }

  getReservationWhatsappLink(sub: TransferSubmission): string {
    const raw = (sub.phone || '').replace(/\D/g, '');
    if (!raw) return '';

    let num = raw;
    if (num.startsWith('549')) {
      // standard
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

  async onDownloadClick(event: MouseEvent, sub: TransferSubmission): Promise<void> {
    const url = sub.receipt.url;
    if (!url) return;

    if (url.startsWith('http://') || url.startsWith('https://')) {
      try {
        event.preventDefault();
        const res = await fetch(url);
        if (!res.ok) throw new Error('Fetch failed');
        const blob = await res.blob();
        const blobUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = sub.receipt.fileName || 'comprobante.jpg';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
      } catch {
        // Fallback natural a abrir URL directa
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    }
  }

  async confirmBaja(id: string): Promise<void> {
    const reason = this.rejectionReason().trim();
    if (reason.length < 4 || this.processing()) return;

    this.processing.set(true);
    this.rejectError.set(null);
    try {
      const ok = await this.adminStore.reviewSubmission(id, 'rechazado', reason);
      if (ok) {
        this.statusChanged.emit({ id, status: 'rechazado', reason });
        this.close();
      } else {
        this.rejectError.set('No se pudo registrar la baja del comprobante. Por favor, reintentá.');
      }
    } catch {
      this.rejectError.set('No se pudo registrar la baja del comprobante. Por favor, reintentá.');
    } finally {
      this.processing.set(false);
    }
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
    const club = this.adminStore.clubProfile();
    const clubName = club.name || 'Club de Experiencias';
    const clubSlug = DEFAULT_CLUB_PROFILE.slug;

    if (!exp || isClubExperience(exp)) {
      return {
        name: clubName,
        url: getPublicProviderUrl(clubSlug),
      };
    }

    const provs = this.adminStore.providerStore.providers();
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

  private async resolveSignedUrl(sub: TransferSubmission): Promise<void> {
    const key = sub.receipt.storageKey || sub.receipt.url;
    if (
      key &&
      !key.startsWith('http://') &&
      !key.startsWith('https://') &&
      !key.startsWith('data:') &&
      !key.startsWith('blob:')
    ) {
      const targetId = sub.id;
      const signed = await this.adminStore.getSignedReceiptUrl(key);
      if (signed && signed !== key) {
        this.currentSub.update((s) =>
          s && s.id === targetId ? { ...s, receipt: { ...s.receipt, url: signed } } : s,
        );
      }
    }
  }
}
