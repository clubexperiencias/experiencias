import {
  ExperienceAlbumPhoto,
  ProviderExperience,
  ProviderUser,
  RECEIPT_ACCEPTED_TYPES,
  RECEIPT_MAX_BYTES,
} from '../models/bank-transfer.model';
import { Experience } from '../models/experience.model';

export interface ExperienceProposalRequest {
  id: string;
  slug?: string;
  initialSlug?: string;
  slugAliases?: string[];
  slugChangedAt?: string;
  providerId: string;
  providerName: string;
  providerAgency: string;
  providerEmail: string;
  providerPhone?: string;
  providerCbuAlias?: string;
  providerBankName?: string;
  providerCuitDni?: string;
  title: string;
  kicker: string;
  subheading: string;
  category?: 'expediciones' | 'hospedajes' | string;
  region: string;
  difficulty: string;
  duration: string;
  altitude?: string;
  capacity: number;
  season: string;
  dates: string;
  datesOnRequest?: boolean;
  blockBookingWithoutDates?: boolean;
  priceArs: number;
  priceUsd?: number | null;
  promosAndPricing?: string;
  itinerary: string;
  meetingPoint: string;
  meetingPointUrl?: string;
  includedServices: string;
  participantRequirements: string;
  notes?: string;
  coverImage?: string;
  coverImageName?: string;
  coverVideoUrl?: string;
  coverVideoName?: string;
  albumPhotos?: ExperienceAlbumPhoto[];
  galleryImages?: string[];
  status: 'pendiente' | 'aprobada' | 'rechazada';
  createdAt: string;
  reviewedAt?: string;
}

export const MP_PENDING_HOLD_MINUTES = 30;
export const MP_PENDING_HOLD_MS = MP_PENDING_HOLD_MINUTES * 60 * 1000;

export function parseConfirmedProposalDates(datesStr?: string): string[] {
  if (!datesStr) return [];
  const trimmed = datesStr.trim();
  if (!trimmed) {
    return [];
  }
  const matches = trimmed.match(/\b\d{4}-\d{2}-\d{2}(?: (?:[01]\d|2[0-3]):[0-5]\d)?\b/g);
  if (!matches || matches.length === 0) {
    return [];
  }
  return Array.from(new Set(matches)).sort();
}

export function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function validateReceiptFile(file: File): string | null {
  if (!(RECEIPT_ACCEPTED_TYPES as readonly string[]).includes(file.type)) {
    return 'Formato no admitido. Subí una imagen (JPG, PNG, WEBP) o un PDF.';
  }
  if (file.size > RECEIPT_MAX_BYTES) {
    return 'El archivo supera los 5 MB.';
  }
  return null;
}

export function mapLiveExperienceToProvider(live: Experience): ProviderExperience {
  const isClub =
    live.isClubExperience !== false &&
    (live.isClubExperience === true ||
      live.providerSlug === 'club-de-experiencias' ||
      (!live.providerId && !live.providerEmail && !live.providerSlug));
  return {
    id: live.id,
    slug: live.slug,
    initialSlug: live.initialSlug,
    slugAliases: live.slugAliases,
    slugChangedAt: live.slugChangedAt,
    providerId: isClub
      ? 'provider-oficial'
      : live.providerId || (live.providerEmail ? `provider-${live.providerEmail}` : 'provider-oficial'),
    providerName: live.providerName || (isClub ? 'Club de Experiencias' : ''),
    providerAgency: live.providerAgency || (isClub ? 'Club de Experiencias' : undefined),
    providerEmail: live.providerEmail,
    providerSlug: live.providerSlug,
    providerPhone: live.providerPhone,
    providerCbuAlias: live.providerCbuAlias,
    providerCuitDni: live.providerCuitDni,
    providerBankName: live.providerBankName,
    mpConnected: live.mpConnected,
    mpCollectorId: live.mpCollectorId,
    title: live.title,
    shortTitle: live.shortTitle || live.title,
    description: live.description,
    region: live.region,
    meetingPoint: live.meetingPoint,
    meetingPointUrl: live.meetingPointUrl,
    videoUrl: live.videoUrl,
    coverVideoUrl: live.videoUrl,
    itinerary: live.itinerary,
    difficulty: live.difficulty as any,
    durationDays: live.durationDays,
    durationLabel: live.durationLabel,
    priceArs: live.priceArs,
    priceUsd: live.priceUsd,
    capacityPerDate: live.maxSpotsPerGroup,
    dates: live.dates || [],
    datesOnRequest: live.datesOnRequest,
    blockBookingWithoutDates: live.blockBookingWithoutDates,
    dateSlots: live.dateSlots || [],
    displayLocation: live.displayLocation,
    status: live.status,
    coverImage: live.coverImage,
    galleryImages: live.galleryImages,
    albumPhotos: live.albumPhotos,
    pricingPacks: live.pricingPacks,
    highlights: live.highlights,
    included: live.included,
    notIncluded: live.notIncluded,
    altitudeMeters: live.altitudeMeters,
    bestSeason: live.bestSeason,
    detailRoute: live.detailRoute,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  } as ProviderExperience;
}

export const CLUB_OFFICIAL_PROVIDER: ProviderUser = {
  id: 'prov-club',
  email: 'admin@experiencias.club',
  name: 'Club de Experiencias',
  agency: 'Club de Experiencias',
  slug: 'club-de-experiencias',
  bio: 'Cuenta institucional oficial del Club de Experiencias. Administrada conjuntamente por el equipo de administradores.',
  phone: '+54 9 383 456-7890',
  website: 'https://experiencias.club',
  socialMedia: 'instagram.com/experiencias.club',
  cuitDni: '30-71829401-4',
  cbuAlias: 'EXPERIENCIAS.CLUB.MP',
  bankName: 'Mercado Pago / Banco Nación',
  accountHolder: 'Club de Experiencias Catamarca',
  verified: true,
  status: 'aprobado',
  role: 'prestador',
  avatar: '/assets/images/kayak-video.png',
  coverImage: '/assets/images/kayak-club-de-experiencias.jpg',
  joinedAt: '2024-01-01T00:00:00Z',
  tier: 'fundador',
  rubro: 'Operador Oficial del Club',
  region: 'Valle Central y Ambato',
  ratingScore: 5.0,
  ratingCount: 1,
};

export const SEED_PROVIDERS: ProviderUser[] = [CLUB_OFFICIAL_PROVIDER];
