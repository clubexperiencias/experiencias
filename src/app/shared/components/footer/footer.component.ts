import { Component, Input, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, map } from 'rxjs';
import { NewsletterService } from '../../../core/services/newsletter.service';

export interface FooterLandscape {
  name: string;
  region: string;
  coordsText: string;
  officialUrl?: string;
}

@Component({
  selector: 'app-footer',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './footer.component.html',
  styleUrl: './footer.component.css',
})
export class FooterComponent {
  private readonly router = inject(Router);
  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  readonly newsletter = inject(NewsletterService);

  @Input() landscape?: FooterLandscape;
  @Input() hideSessionBar = false;

  get shouldHideExperiencesBar(): boolean {
    if (this.hideSessionBar) return true;
    const normalize = (value: string) => value.split('?')[0].split('#')[0].replace(/\/+$/, '');
    const url = normalize(this.currentUrl() || this.router.url || '');
    const pathname = typeof window !== 'undefined' ? normalize(window.location.pathname) : '';
    return (
      url === '/experiencias' ||
      pathname === '/experiencias' ||
      url === '/pago' ||
      url.endsWith('/pago') ||
      pathname === '/pago' ||
      pathname.endsWith('/pago') ||
      url.startsWith('/ingresar') ||
      url.startsWith('/login') ||
      url.startsWith('/perfil') ||
      pathname.startsWith('/ingresar') ||
      pathname.startsWith('/login') ||
      pathname.startsWith('/perfil')
    );
  }

  readonly defaultLandscape: FooterLandscape = {
    name: 'Laguna Blanca',
    region: 'Belén | Reserva de UNESCO, Catamarca',
    coordsText: '26°32′S 66°56′O',
    officialUrl:
      'https://www.argentina.gob.ar/jefatura/turismo/best-tourism-villages-argentina/laguna-blanca-catamarca',
  };

  get activeLandscape(): FooterLandscape {
    return this.landscape || this.defaultLandscape;
  }

  get userDisplay(): string {
    const member = this.newsletter.currentMember();
    if (!member) {
      return 'Invitado';
    }
    return member.email;
  }

  get membershipLabel(): string {
    const member = this.newsletter.currentMember();
    if (!member) {
      return 'Sin membresía activa';
    }
    const pos = member.position ? ` #${member.position}` : '';
    if (member.membershipTier === 'fundador') {
      return `Socio Fundador${pos}`;
    }
    if (member.membershipTier === 'activo' || member.subscription?.status === 'active') {
      return `Socio Pleno${pos}`;
    }
    return `Socio Emergente${pos}`;
  }

  logout(): void {
    this.newsletter.resetCurrentSubscription();
    this.router.navigate(['/ingresar']);
  }
}
