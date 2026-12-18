import { getMarketConfig } from '@argus/config';
import type { Locale, Market } from '@argus/types';
import type { LegalDocumentType, Prisma } from '../generated/prisma/client.js';
import type { Database } from '../infra/database-router.js';
import { currentVersion, documentIn } from '../legal/legal-documents.js';

type Tx = Prisma.TransactionClient | Database;

export interface ConsentDecision {
  readonly type: LegalDocumentType;
  readonly granted: boolean;
}

export interface ConsentContext {
  readonly market: Market;
  readonly userId: string;
  readonly locale: Locale;
  readonly ipHash: string | null;
  readonly userAgent: string | null;
}

/**
 * Kullanıcının onayladığı yasal metin satırı (Faz 9a, ADR-0066): türün güncel sürümünün
 * kullanıcının dilindeki metni, o dilde yoksa marketin varsayılan dilindeki metni. Henüz metin
 * yayımlanmamışsa sürüm yapılandırmadan (`legalDocuments`) gelir ve kayıt ilk kullanımda oluşur.
 */
export async function legalDocumentId(
  db: Tx,
  market: Market,
  type: LegalDocumentType,
  locale: Locale,
): Promise<string> {
  const current = await currentVersion(db, type);
  if (current) {
    const found = await documentIn(db, market, type, current.version, locale, { id: true });
    if (found) return found.row.id;
  }
  const version = getMarketConfig(market).legalDocuments[type];
  const document = await db.legalDocument.upsert({
    where: { type_version_locale: { type, version, locale } },
    create: { type, version, locale },
    update: {},
    select: { id: true },
  });
  return document.id;
}

/**
 * Zaman damgalı rıza kaydı (KVKK / GDPR). Yalnızca ekleme yapılır: geri alma da yeni satırdır.
 * Hangi metnin hangi sürümünün hangi dilde onaylandığı saklanır.
 */
export async function recordConsents(
  db: Tx,
  context: ConsentContext,
  decisions: readonly ConsentDecision[],
): Promise<void> {
  for (const decision of decisions) {
    await db.consent.create({
      data: {
        userId: context.userId,
        documentId: await legalDocumentId(db, context.market, decision.type, context.locale),
        granted: decision.granted,
        ipHash: context.ipHash,
        userAgent: context.userAgent,
      },
    });
  }
}
