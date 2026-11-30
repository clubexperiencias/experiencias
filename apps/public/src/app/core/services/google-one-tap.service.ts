import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { SUPABASE_CLIENT } from '../supabase/supabase.client';
import { NewsletterService } from './newsletter.service';
import { environment } from '../../../environments/environment';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential: string }) => void | Promise<void>;
            auto_select?: boolean;
            cancel_on_tap_outside?: boolean;
            itp_support?: boolean;
            prompt_parent_id?: string;
          }) => void;
          prompt: (notification?: (notification: {
            isNotDisplayed: () => boolean;
            getNotDisplayedReason: () => string;
            isSkippedMoment: () => boolean;
            getSkippedReason: () => string;
            isDismissedMoment: () => boolean;
            getDismissedReason: () => string;
            getMomentType: () => string;
          }) => void) => void;
          cancel: () => void;
        };
      };
    };
  }
}

@Injectable({
  providedIn: 'root',
})
export class GoogleOneTapService {
  private readonly supabase = inject(SUPABASE_CLIENT);
  private readonly newsletter = inject(NewsletterService);
  private readonly router = inject(Router);

  private isInitialized = false;

  /**
   * Inicializa Google One Tap en la web pública si el usuario no ha iniciado sesión.
   * Lee el client_id de environment.googleClientId o de localStorage('experiencias_google_client_id').
   */
  async initializeOneTap(): Promise<void> {
    if (typeof window === 'undefined') return;

    // Si el usuario ya está autenticado en Supabase, no mostramos el One Tap
    const isAuth = await this.newsletter.isAuthenticated();
    if (isAuth) {
      return;
    }

    const clientId =
      (environment as any).googleClientId ||
      (typeof localStorage !== 'undefined'
        ? localStorage.getItem('experiencias_google_client_id')
        : '') ||
      '';

    if (!clientId || clientId.trim() === '') {
      // Si aún no está configurado el Client ID de Google, dejamos constancia informativa para configuración
      if (typeof console !== 'undefined') {
        console.info(
          '[GoogleOneTap] Para habilitar el popup flotante de Google, configurá "googleClientId" en environment.ts o ejecutá en consola: localStorage.setItem("experiencias_google_client_id", "TU_GOOGLE_CLIENT_ID.apps.googleusercontent.com")',
        );
      }
      return;
    }

    if (this.isInitialized) {
      this.promptOneTap();
      return;
    }

    // Esperar a que la librería de Google Identity Services esté cargada en window
    this.waitForGoogleScript()
      .then(() => {
        if (!window.google?.accounts?.id) return;

        window.google.accounts.id.initialize({
          client_id: clientId.trim(),
          callback: async (response: { credential: string }) => {
            await this.handleCredentialResponse(response);
          },
          auto_select: false,
          cancel_on_tap_outside: true,
          itp_support: true,
        });

        this.isInitialized = true;
        this.promptOneTap();
      })
      .catch((err) => {
        console.warn('[GoogleOneTap] No se pudo cargar el SDK de Google Identity Services:', err);
      });
  }

  private promptOneTap(): void {
    if (typeof window === 'undefined' || !window.google?.accounts?.id) return;

    window.google.accounts.id.prompt((notification) => {
      if (notification.isNotDisplayed()) {
        console.debug(
          '[GoogleOneTap] Prompt no mostrado:',
          notification.getNotDisplayedReason(),
        );
      } else if (notification.isSkippedMoment()) {
        console.debug(
          '[GoogleOneTap] Prompt omitido por el usuario:',
          notification.getSkippedReason(),
        );
      } else if (notification.isDismissedMoment()) {
        console.debug(
          '[GoogleOneTap] Prompt cerrado por el usuario:',
          notification.getDismissedReason(),
        );
      }
    });
  }

  private async handleCredentialResponse(response: { credential: string }): Promise<void> {
    if (!response?.credential) return;

    try {
      this.newsletter.markGoogleLoginPending();

      // Autenticar la credencial ID Token directamente en Supabase
      const { data, error } = await this.supabase.auth.signInWithIdToken({
        provider: 'google',
        token: response.credential,
      });

      if (error) {
        console.error('[GoogleOneTap] Error al iniciar sesión en Supabase:', error.message);
        return;
      }

      // Si inició sesión con éxito y estaba en /login, redirigir a perfil o destino guardado
      if (this.router.url === '/login') {
        this.newsletter.checkAndNavigateReturnUrl();
      }
    } catch (err: unknown) {
      console.error('[GoogleOneTap] Error inesperado en el flujo de One Tap:', err);
    }
  }

  private waitForGoogleScript(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (typeof window === 'undefined') {
        resolve();
        return;
      }

      if (window.google?.accounts?.id) {
        resolve();
        return;
      }

      let attempts = 0;
      const interval = setInterval(() => {
        attempts++;
        if (window.google?.accounts?.id) {
          clearInterval(interval);
          resolve();
        } else if (attempts > 50) {
          // 5 segundos de espera máxima
          clearInterval(interval);
          reject(new Error('Timeout esperando Google Identity Services SDK'));
        }
      }, 100);
    });
  }
}
