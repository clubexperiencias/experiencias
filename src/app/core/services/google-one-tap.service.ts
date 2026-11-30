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
            use_fedcm_for_prompt?: boolean;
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
  private initPromise: Promise<void> | null = null;

  /**
   * Inicializa Google One Tap en la web pública si el usuario no ha iniciado sesión.
   * Lee el client_id de environment.googleClientId, localStorage('experiencias_google_client_id') o window.__SUPABASE_CONFIG__.
   */
  async initializeOneTap(): Promise<void> {
    if (typeof window === 'undefined') return;

    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = this.doInitializeOneTap();
    try {
      await this.initPromise;
    } finally {
      this.initPromise = null;
    }
  }

  private async doInitializeOneTap(): Promise<void> {
    // 1. Si el usuario ya está autenticado en Supabase con sesión activa, no mostramos One Tap
    if (typeof this.supabase?.auth?.getSession === 'function') {
      try {
        const { data } = await this.supabase.auth.getSession();
        if (data?.session?.user) {
          if (typeof console !== 'undefined') {
            console.info(
              '[GoogleOneTap] Usuario con sesión activa en Supabase. One Tap omitido.',
            );
          }
          return;
        }
      } catch {
        // Ignorar fallo de sesión y continuar
      }
    }

    // 2. Si el servicio de socios ya cuenta con socio y cuenta Google vinculada
    const isAuth = await this.newsletter.isAuthenticated();
    const currentMem =
      typeof this.newsletter.currentMember === 'function' ? this.newsletter.currentMember() : null;
    const isLinked = !currentMem || Boolean(currentMem.authUserId || currentMem.googleLinked);
    if (isAuth && isLinked) {
      if (typeof console !== 'undefined') {
        console.info(
          '[GoogleOneTap] Usuario con sesión activa o cuenta vinculada. One Tap omitido.',
        );
      }
      return;
    }

    const clientId =
      (environment as any).googleClientId ||
      (typeof localStorage !== 'undefined'
        ? localStorage.getItem('experiencias_google_client_id')
        : '') ||
      (typeof window !== 'undefined'
        ? (window as any).__SUPABASE_CONFIG__?.googleClientId
        : '') ||
      '';

    if (!clientId || clientId.trim() === '') {
      if (typeof console !== 'undefined') {
        console.warn(
          '[GoogleOneTap] Para habilitar el popup flotante de Google, configurá "googleClientId" en environment.ts o ejecutá en consola: localStorage.setItem("experiencias_google_client_id", "TU_GOOGLE_CLIENT_ID.apps.googleusercontent.com")',
        );
      }
      return;
    }

    if (typeof window !== 'undefined') {
      (window as any).resetGoogleOneTapCooldown = () => this.resetOneTapCooldown();
      (window as any).showGoogleOneTap = () => this.promptOneTap();
    }

    if (this.isInitialized) {
      this.promptOneTap();
      return;
    }

    // Esperar a que la librería de Google Identity Services esté cargada en window
    try {
      await this.waitForGoogleScript();
      if (!window.google?.accounts?.id) return;

      window.google.accounts.id.initialize({
        client_id: clientId.trim(),
        callback: async (response: { credential: string }) => {
          await this.handleCredentialResponse(response);
        },
        auto_select: false,
        cancel_on_tap_outside: false,
        itp_support: true,
        use_fedcm_for_prompt: true,
      });

      this.isInitialized = true;
      this.promptOneTap();
    } catch (err) {
      console.warn('[GoogleOneTap] No se pudo inicializar Google Identity Services:', err);
    }
  }

  resetOneTapCooldown(): void {
    if (typeof document !== 'undefined') {
      document.cookie = 'g_state=;path=/;expires=Thu, 01 Jan 1970 00:00:01 GMT;SameSite=Lax';
      if (typeof console !== 'undefined') {
        console.info('[GoogleOneTap] Cookie g_state restablecida.');
      }
    }
  }

  private promptOneTap(): void {
    if (typeof window === 'undefined' || !window.google?.accounts?.id) return;

    if (typeof console !== 'undefined') {
      console.info('[GoogleOneTap] Solicitando prompt de One Tap a Google...');
    }

    window.google.accounts.id.prompt((notification) => {
      if (notification.isNotDisplayed()) {
        const reason = notification.getNotDisplayedReason();
        console.warn('[GoogleOneTap] Prompt no mostrado por Google. Motivo:', reason);
        if (reason === 'opt_out_or_no_session') {
          console.warn(
            '[GoogleOneTap] Explicación: El navegador no tiene sesión abierta de Google (o están bloqueadas las cookies de terceros).',
          );
        } else if (reason === 'suppressed_by_user') {
          console.warn(
            '[GoogleOneTap] Explicación: Google suprimió el popup temporalmente porque lo cerraste previamente en este navegador (cooldown exponencial). Restableciendo cookie g_state...',
          );
          this.resetOneTapCooldown();
        } else if (reason === 'origin_mismatch') {
          console.warn(
            '[GoogleOneTap] Explicación: El origen actual (URL/puerto) no coincide con los "Orígenes de JavaScript autorizados" en Google Cloud Console.',
          );
        }
      } else if (notification.isSkippedMoment()) {
        console.warn(
          '[GoogleOneTap] Prompt omitido por el usuario:',
          notification.getSkippedReason(),
        );
      } else if (notification.isDismissedMoment()) {
        console.warn(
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

      // Si inició sesión con éxito y estaba en /login o en la landing de waitlist, redirigir
      if (this.router.url === '/login') {
        this.newsletter.checkAndNavigateReturnUrl();
      } else if (this.router.url === '/' || this.router.url === '') {
        this.router.navigate(['/socios/emergentes']);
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
