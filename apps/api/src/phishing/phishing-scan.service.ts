import { getMarketConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { CertLogProvider } from './cert-log.provider.js';
import { normalizeHost, registrableDomain, splitDomain } from './domain-names.js';
import { DomainResolver, type DnsInfo } from './domain-resolver.js';
import { lookalikeOf, permutations } from './lookalike.js';
import { recordSighting } from './sightings.js';

const HOUR_MS = 3_600_000;
/** Aynı anda en fazla DNS sorgusu (çözümleyiciyi boğmamak için). */
const DNS_CONCURRENCY = 8;

export interface ScanResult {
  readonly candidates: number;
  readonly registered: number;
  readonly certificates: number;
  readonly created: number;
}

async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>) {
  const out: R[] = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      out[index] = await fn(items[index]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/**
 * Sahte alan adı taraması (Faz 7f, ADR-0049), market başına zamanlanmış iş:
 * 1. marketin resmî alan adlarından taklit adayları üretilir, DNS'te kayıtlı olanlar kaydedilir;
 * 2. sertifika şeffaflık kayıtlarında marka adını taşıyan, son iki tarama aralığında görülmüş
 *    ve taklit ölçütüne uyan alan adları kaydedilir.
 * Kayıtlar `RISK` kuyruğuna `NEW` olarak düşer; kararlı kayıtların yalnızca görülme bilgisi
 * güncellenir. Tek adayın veya sağlayıcının hatası taramayı durdurmaz.
 */
@Injectable()
export class PhishingScanService {
  private readonly logger = new Logger(PhishingScanService.name);

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly databases: DatabaseRouter,
    private readonly resolver: DomainResolver,
    private readonly certLog: CertLogProvider,
  ) {}

  async scan(market: Market, now = new Date()): Promise<ScanResult> {
    const config = getMarketConfig(market).phishing;
    const allOfficial = [...this.env.OFFICIAL_DOMAINS.keys()];
    const own = [...this.env.OFFICIAL_DOMAINS]
      .filter(([, m]) => m === market)
      .map(([domain]) => domain);
    const db = this.databases.db(market);
    let candidates = 0;
    let registered = 0;
    let certificates = 0;
    let created = 0;

    for (const official of own) {
      const list = permutations(official, config, allOfficial);
      candidates += list.length;
      const results = await mapLimit(list, DNS_CONCURRENCY, (d) => this.lookup(d));
      for (const [index, dns] of results.entries()) {
        if (!dns) continue;
        registered++;
        const sighting = {
          domain: list[index]!,
          source: 'PERMUTATION' as const,
          lookalikeOf: official,
          dns,
        };
        if ((await recordSighting(db, sighting, now)).created) created++;
      }
    }

    const since = new Date(now.getTime() - 2 * config.scanHours * HOUR_MS);
    const brands = [...new Set(own.map((d) => splitDomain(d).label))];
    for (const brand of brands) {
      const entries = await this.certLog.search(brand, since).catch((error: unknown) => {
        this.logger.warn(`Sertifika kaydı araması başarısız (${brand}): ${String(error)}`);
        return [];
      });
      const seen = new Set<string>();
      for (const entry of entries) {
        const host = normalizeHost(entry.domain);
        if (!host) continue;
        const match = lookalikeOf(host, allOfficial, config.keywords);
        const domain = registrableDomain(host);
        if (!match || seen.has(domain)) continue;
        seen.add(domain);
        certificates++;
        const dns = await this.lookup(domain);
        const sighting = { domain, source: 'CERT_LOG' as const, lookalikeOf: match, dns };
        if ((await recordSighting(db, sighting, now)).created) created++;
      }
    }
    const result = { candidates, registered, certificates, created };
    this.logger.log(`Sahte alan adı taraması ${market}: ${JSON.stringify(result)}`);
    return result;
  }

  private lookup(domain: string): Promise<DnsInfo | null> {
    return this.resolver.lookup(domain).catch(() => null);
  }
}
