import { ActivityRecord } from '../../core/models/activity-history.model';
import { ProviderUser } from '../../core/models/bank-transfer.model';
import { DEFAULT_CLUB_PROFILE, isClubExperience } from '../../core/models/club-profile.model';
import { Experience } from '../../core/models/experience.model';
import { ExperienceService } from '../../core/services/experience.service';
import { buildGoogleCalendarUrl } from './google-calendar.util';

export function resolveExperienceRoute(
  experienceService: ExperienceService,
  experienceId: string,
  slug?: string,
): string {
  const exp =
    (slug ? experienceService.getExperienceBySlug(slug) : undefined) ??
    experienceService.getPublishedExperienceById(experienceId) ??
    experienceService.getExperienceById(experienceId);
  if (exp?.slug) {
    return `/experiencias/${exp.slug}`;
  }
  if (slug) {
    return `/experiencias/${slug}`;
  }
  const cleanId = experienceId.replace(/^exp[-_]/, '');
  return cleanId ? `/experiencias/${cleanId}` : '/experiencias';
}

export function resolveProviderSlugForExperience(
  exp: Experience,
  providers: readonly ProviderUser[] = [],
): string | null {
  if (exp.providerSlug) {
    const normalized = exp.providerSlug.trim();
    return normalized.toLowerCase() === 'club' ? DEFAULT_CLUB_PROFILE.slug : normalized;
  }
  if (isClubExperience(exp)) {
    return DEFAULT_CLUB_PROFILE.slug;
  }

  if (exp.providerId) {
    const byId = providers.find((p) => p.slug?.trim() && p.id === exp.providerId);
    if (byId?.slug?.trim()) {
      return byId.slug.trim();
    }
  }

  const expEmail = (exp.providerEmail || '').trim().toLowerCase();
  const expName = (exp.providerName || '').trim().toLowerCase();
  const expAgency = (exp.providerAgency || '').trim().toLowerCase();

  const match = providers.find((p) => {
    if (!p.slug?.trim()) return false;
    const pEmail = (p.email || '').trim().toLowerCase();
    const pName = (p.name || '').trim().toLowerCase();
    const pAgency = (p.agency || '').trim().toLowerCase();

    if (expEmail && pEmail && pEmail === expEmail) return true;
    if (expName && ((pName && pName === expName) || (pAgency && pAgency === expName))) return true;
    if (expAgency && ((pAgency && pAgency === expAgency) || (pName && pName === expAgency))) {
      return true;
    }
    return false;
  });

  return match?.slug?.trim() || null;
}

export function resolveActivityProviderRoute(
  act: ActivityRecord,
  experienceService: ExperienceService,
  providers: readonly ProviderUser[] = [],
): string | null {
  const directSlug = (act.provider?.slug || '').trim();
  if (directSlug) {
    const normalized =
      directSlug.toLowerCase() === 'club' ? DEFAULT_CLUB_PROFILE.slug : directSlug;
    return `/prestadores/${normalized}`;
  }

  const exp =
    (act.slug ? experienceService.getExperienceBySlug(act.slug) : undefined) ??
    experienceService.getPublishedExperienceById(act.experienceId) ??
    experienceService.getExperienceById(act.experienceId);
  if (exp) {
    const slugFromExp = resolveProviderSlugForExperience(exp, providers);
    if (slugFromExp) {
      return `/prestadores/${slugFromExp}`;
    }
  }

  const providerNameNorm = (act.provider?.name || '').trim().toLowerCase();
  if (
    providerNameNorm &&
    providerNameNorm !== 'club de experiencias' &&
    providerNameNorm !== 'club'
  ) {
    const match = providers.find((p) => {
      if (!p.slug) return false;
      const pName = (p.name || '').trim().toLowerCase();
      const pAgency = (p.agency || '').trim().toLowerCase();
      return pName === providerNameNorm || pAgency === providerNameNorm;
    });
    if (match?.slug) {
      return `/prestadores/${match.slug}`;
    }
  }

  return null;
}

export function buildActivityGoogleCalendarUrl(act: ActivityRecord): string {
  const details = [
    `Experiencia reservada en Experiencias Club.`,
    act.receipt?.receiptNumber ? `Recibo Nº: ${act.receipt.receiptNumber}` : '',
    act.provider?.name ? `Prestador: ${act.provider.name}` : '',
    act.provider?.contactPhone ? `Contacto: ${act.provider.contactPhone}` : '',
    act.slug ? `Ficha: https://experiencias.club/experiencias/${act.slug}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return buildGoogleCalendarUrl({
    title: act.title,
    date: act.dateLabel,
    location: act.region || 'Catamarca, Argentina',
    details,
  });
}
