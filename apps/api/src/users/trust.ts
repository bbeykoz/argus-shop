import type { TrustWeights } from '@argus/config';
import { ratingPenalty, type ReviewStats } from '../reviews/review-rules.js';

const DAY_MS = 86_400_000;

/** Rozet ve güven puanının dayandığı, kayıtlardan okunan gerçekler. */
export interface TrustFacts {
  readonly createdAt: Date;
  readonly emailVerified: boolean;
  readonly phoneVerified: boolean;
  readonly identityVerified: boolean;
  readonly hasBankAccount: boolean;
  readonly businessApproved: boolean;
  readonly twoFactor: boolean;
  readonly kycLevel: number;
}

export const BADGES = [
  'phoneVerified',
  'identityVerified',
  'verifiedSeller',
  'businessStore',
  'twoFactor',
  'newMember',
] as const;
export type Badge = (typeof BADGES)[number];

/**
 * Profilde gösterilen rozetler (çeviri anahtarı `profile.badges.<rozet>`). Saklanmaz; her seferinde
 * kayıtlardan hesaplanır, böylece doğrulama geri alınınca rozet de kalkar.
 */
export function computeBadges(facts: TrustFacts, newMemberDays: number, now: Date): Badge[] {
  const earned: Record<Badge, boolean> = {
    phoneVerified: facts.phoneVerified,
    identityVerified: facts.identityVerified,
    verifiedSeller: facts.kycLevel >= 2,
    businessStore: facts.businessApproved,
    twoFactor: facts.twoFactor,
    newMember: now.getTime() - facts.createdAt.getTime() < newMemberDays * DAY_MS,
  };
  return BADGES.filter((badge) => earned[badge]);
}

/**
 * Güven puanı (0–100). Ağırlıklar market yapılandırmasından gelir: doğrulama ve hesap yaşı;
 * yeterli yorumla düşük ortalama puan düşürür (Faz 8i, ADR-0061).
 */
export function computeTrustScore(
  facts: TrustFacts,
  weights: TrustWeights,
  now: Date,
  rating: Pick<ReviewStats, 'average'> | null = null,
): number {
  const months = Math.floor((now.getTime() - facts.createdAt.getTime()) / (30 * DAY_MS));
  const score =
    (facts.emailVerified ? weights.emailVerified : 0) +
    (facts.phoneVerified ? weights.phoneVerified : 0) +
    (facts.identityVerified ? weights.identityVerified : 0) +
    (facts.hasBankAccount ? weights.bankAccount : 0) +
    (facts.businessApproved ? weights.business : 0) +
    (facts.twoFactor ? weights.twoFactor : 0) +
    Math.min(Math.max(months, 0) * weights.accountAgePerMonth, weights.accountAgeMax);
  return Math.max(0, Math.min(100, score) - ratingPenalty(rating, weights));
}

/** `TrustFacts` için gereken alanlar (Prisma `select`). */
export const TRUST_SELECT = {
  createdAt: true,
  emailVerifiedAt: true,
  phoneVerifiedAt: true,
  identityVerifiedAt: true,
  totpEnabledAt: true,
  kycLevel: true,
  business: { select: { status: true } },
  _count: { select: { bankAccounts: { where: { deletedAt: null, verifiedAt: { not: null } } } } },
} as const;

export function trustFacts(user: {
  createdAt: Date;
  emailVerifiedAt: Date | null;
  phoneVerifiedAt: Date | null;
  identityVerifiedAt: Date | null;
  totpEnabledAt: Date | null;
  kycLevel: number;
  business: { status: string } | null;
  _count: { bankAccounts: number };
}): TrustFacts {
  return {
    createdAt: user.createdAt,
    emailVerified: user.emailVerifiedAt !== null,
    phoneVerified: user.phoneVerifiedAt !== null,
    identityVerified: user.identityVerifiedAt !== null,
    hasBankAccount: user._count.bankAccounts > 0,
    businessApproved: user.business?.status === 'APPROVED',
    twoFactor: user.totpEnabledAt !== null,
    kycLevel: user.kycLevel,
  };
}
