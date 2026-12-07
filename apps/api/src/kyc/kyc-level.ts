import type { Prisma } from '../generated/prisma/client.js';
import type { Database } from '../infra/database-router.js';

export interface KycFacts {
  readonly phoneVerified: boolean;
  readonly identityVerified: boolean;
  readonly hasBankAccount: boolean;
  readonly businessApproved: boolean;
}

/**
 * KYC seviyeleri (docs/FAZLAR.md, Faz 1):
 * 0 göz atma · 1 telefon doğrulandı (mesaj, satın alma) · 2 + kimlik ve IBAN (satış, para
 * çekme) · 3 + onaylı kurumsal belge (mağaza, yüksek limit). Her seviye öncekini gerektirir.
 */
export function computeKycLevel(facts: KycFacts): 0 | 1 | 2 | 3 {
  if (!facts.phoneVerified) return 0;
  if (!facts.identityVerified || !facts.hasBankAccount) return 1;
  return facts.businessApproved ? 3 : 2;
}

type Tx = Prisma.TransactionClient | Database;

/** Kullanıcının seviyesini kayıtlardan yeniden hesaplar ve yazar. Yeni seviyeyi döner. */
export async function recalculateKycLevel(db: Tx, userId: string): Promise<number> {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      phoneVerifiedAt: true,
      identityVerifiedAt: true,
      business: { select: { status: true } },
      _count: {
        select: { bankAccounts: { where: { deletedAt: null, verifiedAt: { not: null } } } },
      },
    },
  });
  const level = computeKycLevel({
    phoneVerified: user.phoneVerifiedAt !== null,
    identityVerified: user.identityVerifiedAt !== null,
    hasBankAccount: user._count.bankAccounts > 0,
    businessApproved: user.business?.status === 'APPROVED',
  });
  await db.user.update({
    where: { id: userId },
    data: { kycLevel: level, ...(level === 3 ? { type: 'BUSINESS' } : {}) },
  });
  return level;
}
