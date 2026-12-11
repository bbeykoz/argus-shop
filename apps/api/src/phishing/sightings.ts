import type { PhishingSource } from '@argus/config';
import type { PhishingDomain } from '../generated/prisma/client.js';
import type { Database } from '../infra/database-router.js';
import type { DnsInfo } from './domain-resolver.js';

type Writer = Pick<Database, 'phishingDomain'>;

export interface Sighting {
  /** Kayıtlı alan adı, ASCII. */
  readonly domain: string;
  readonly source: PhishingSource;
  readonly lookalikeOf: string | null;
  readonly dns?: DnsInfo | null | undefined;
}

/**
 * Şüpheli alan adını kaydeder veya görülme bilgisini günceller (Faz 7f, ADR-0049). Karar
 * (`CONFIRMED`, `DISMISSED`) korunur: reddedilen alan adı yeniden görülünce kuyruğa dönmez.
 * Kaynak listesi tekildir.
 */
export async function recordSighting(
  db: Writer,
  sighting: Sighting,
  now: Date,
): Promise<{ readonly row: PhishingDomain; readonly created: boolean }> {
  const dns = sighting.dns
    ? { addresses: [...sighting.dns.addresses], hasMx: sighting.dns.hasMx }
    : {};
  const existing = await db.phishingDomain.findUnique({ where: { domain: sighting.domain } });
  if (!existing) {
    try {
      const row = await db.phishingDomain.create({
        data: {
          domain: sighting.domain,
          sources: [sighting.source],
          lookalikeOf: sighting.lookalikeOf,
          firstSeenAt: now,
          lastSeenAt: now,
          ...dns,
        },
      });
      return { row, created: true };
    } catch (error) {
      // Eşzamanlı ilk kayıt: tekillik ihlalinde var olan satır güncellenir.
      if ((error as { code?: string }).code !== 'P2002') throw error;
    }
  }
  const current =
    existing ?? (await db.phishingDomain.findUniqueOrThrow({ where: { domain: sighting.domain } }));
  const row = await db.phishingDomain.update({
    where: { id: current.id },
    data: {
      lastSeenAt: now,
      ...dns,
      ...(current.sources.includes(sighting.source)
        ? {}
        : { sources: [...current.sources, sighting.source] }),
      ...(current.lookalikeOf || !sighting.lookalikeOf
        ? {}
        : { lookalikeOf: sighting.lookalikeOf }),
    },
  });
  return { row, created: false };
}
