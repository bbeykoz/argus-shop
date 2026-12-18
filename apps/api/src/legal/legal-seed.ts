import { getMarketConfig } from '@argus/config';
import { isLocale, LEGAL_DOCUMENT_TYPES, LEGAL_SLUGS, type Market } from '@argus/types';
import { Injectable } from '@nestjs/common';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseRouter } from '../infra/database-router.js';
import { PUBLISHED } from './legal-documents.js';

/** Paketle gelen taslak metinler: `prisma/data/legal/<market>/<slug>.<dil>.md`. */
export const LEGAL_DATA_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../prisma/data/legal',
);

export interface SeedText {
  readonly title: string;
  readonly body: string;
}

/**
 * Markdown dosyası: ilk satır `# Başlık`, kalanı gövde. `{{alan}}` yer tutucuları marketin şirket
 * bilgisinden doldurulur (fatura kesen şirket; tescille güncellenecek).
 */
export function parseSeedText(market: Market, source: string): SeedText {
  const issuer = getMarketConfig(market).finance.invoicing.issuer;
  const values: Record<string, string> = {
    legalName: issuer.legalName,
    taxId: issuer.taxId,
    address: `${issuer.address}, ${issuer.postalCode} ${issuer.city}`,
    email: issuer.email,
  };
  const filled = source.replace(/\{\{(\w+)\}\}/g, (match, key: string) => values[key] ?? match);
  const [first = '', ...rest] = filled.replace(/\r\n/g, '\n').split('\n');
  const title = first.replace(/^#\s+/, '').trim();
  if (!first.startsWith('# ') || !title) throw new Error('Yasal metin "# Başlık" ile başlamalı');
  return { title, body: rest.join('\n').trim() };
}

/**
 * Taslak yasal metinleri yükler (Faz 9a, ADR-0066). Türün metni olan bir sürümü varsa dokunmaz
 * (paneldeki yayımlar korunur). Yoksa tohum sürümü (`legalDocuments`) yazılır; o sürümün rıza
 * kaydı için önceden açılmış metinsiz satırları da doldurulur.
 */
@Injectable()
export class LegalSeeder {
  constructor(private readonly databases: DatabaseRouter) {}

  async seed(market: Market, dir = join(LEGAL_DATA_DIR, market.toLowerCase())): Promise<number> {
    const db = this.databases.db(market);
    const files = await readdir(dir).catch(() => [] as string[]);
    const versions = getMarketConfig(market).legalDocuments;
    let written = 0;
    for (const type of LEGAL_DOCUMENT_TYPES) {
      const existing = await db.legalDocument.findFirst({
        where: { type, ...PUBLISHED },
        select: { id: true },
      });
      if (existing) continue;
      const version = versions[type];
      const earlier = await db.legalDocument.findFirst({
        where: { type, version },
        orderBy: { publishedAt: 'asc' },
        select: { publishedAt: true },
      });
      const publishedAt = earlier?.publishedAt ?? new Date();
      for (const file of files) {
        const match = /^([a-z-]+)\.([a-z]{2})\.md$/.exec(file);
        if (!match || match[1] !== LEGAL_SLUGS[type] || !isLocale(match[2])) continue;
        const text = parseSeedText(market, await readFile(join(dir, file), 'utf8'));
        await db.legalDocument.upsert({
          where: { type_version_locale: { type, version, locale: match[2] } },
          create: { type, version, locale: match[2], ...text, publishedAt },
          update: text,
        });
        written += 1;
      }
    }
    return written;
  }
}
