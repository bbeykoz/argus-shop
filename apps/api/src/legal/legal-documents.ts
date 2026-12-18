import { getMarketConfig } from '@argus/config';
import { RECONSENT_TYPES, type Locale, type Market } from '@argus/types';
import type { LegalDocumentType, Prisma } from '../generated/prisma/client.js';
import type { Database } from '../infra/database-router.js';

type Tx = Prisma.TransactionClient | Database;

export interface DocumentVersion {
  readonly version: string;
  readonly publishedAt: Date;
  readonly requiresReconsent: boolean;
}

/** Metni olan satır: yayımlanmış sürüm. Metinsiz eski satırlar yalnızca rıza kaydı içindir. */
export const PUBLISHED = { body: { not: null } } as const;

/**
 * Türün güncel sürümü: metni olan en son yayımlanan satırın sürümü (Faz 9a, ADR-0066). Hiç metin
 * yoksa `null`: çağıran yapılandırmadaki tohum sürümüne düşer.
 */
export async function currentVersion(
  db: Tx,
  type: LegalDocumentType,
): Promise<DocumentVersion | null> {
  const row = await db.legalDocument.findFirst({
    where: { type, ...PUBLISHED },
    orderBy: [{ publishedAt: 'desc' }, { version: 'desc' }],
    select: { version: true, publishedAt: true, requiresReconsent: true },
  });
  return row;
}

/**
 * Sürümün istenen dildeki satırı; o dilde metin yoksa marketin varsayılan dilindeki satır
 * (`fallback: true`). İkisi de yoksa sürümün herhangi bir dildeki ilk satırı.
 */
export async function documentIn<T extends Prisma.LegalDocumentSelect>(
  db: Tx,
  market: Market,
  type: LegalDocumentType,
  version: string,
  locale: Locale,
  select: T,
) {
  const rows = (await db.legalDocument.findMany({
    where: { type, version, ...PUBLISHED },
    select: { ...select, locale: true },
  })) as unknown as (Prisma.LegalDocumentGetPayload<{ select: T }> & { locale: Locale })[];
  const fallbackLocale = getMarketConfig(market).defaultLocale;
  const exact = rows.find((row) => row.locale === locale);
  const row = exact ?? rows.find((row) => row.locale === fallbackLocale) ?? rows[0];
  return row ? { row, fallback: !exact } : null;
}

/** Sürüm sırası: yayım anı, aynı anda sürüm eki (`2026-12-18-2` < `2026-12-18-10`). */
function isEarlier(a: Omit<DocumentVersion, 'requiresReconsent'>, b: typeof a): boolean {
  const diff = a.publishedAt.getTime() - b.publishedAt.getTime();
  if (diff !== 0) return diff < 0;
  return a.version.localeCompare(b.version, 'en', { numeric: true }) < 0;
}

/**
 * Yeniden onay bekleyen türler: türün yeniden onay isteyen son sürümünden önceki bir metni kabul
 * etmiş (veya hiç kabul etmemiş) kullanıcı. Yeni kayıt olan güncel sürümü kabul ettiği için
 * listede çıkmaz.
 */
export async function pendingConsents(db: Tx, userId: string): Promise<LegalDocumentType[]> {
  const pending: LegalDocumentType[] = [];
  for (const type of RECONSENT_TYPES) {
    const required = await db.legalDocument.findFirst({
      where: { type, requiresReconsent: true, ...PUBLISHED },
      orderBy: { publishedAt: 'desc' },
      select: { publishedAt: true, version: true },
    });
    if (!required) continue;
    const documents = await db.legalDocument.findMany({
      where: { type },
      select: { id: true, publishedAt: true, version: true },
    });
    const latest = await db.consent.findFirst({
      where: { userId, documentId: { in: documents.map((d) => d.id) } },
      // Aynı milisaniyedeki kayıtlarda kimlik (UUIDv7, zaman sıralı) son kararı belirler.
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { documentId: true, granted: true },
    });
    const accepted = documents.find((d) => d.id === latest?.documentId);
    if (!latest?.granted || !accepted || isEarlier(accepted, required)) {
      pending.push(type);
    }
  }
  return pending;
}
