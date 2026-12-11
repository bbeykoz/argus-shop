import { MARKETS } from '@argus/types';
import { Injectable } from '@nestjs/common';
import { DatabaseRouter } from '../infra/database-router.js';
import { linkHost } from '../messaging/fraud-scanner.js';
import { findContacts } from '../moderation/contact.js';
import { normalizeHost, registrableDomain } from './domain-names.js';

/** Liste önbelleğinin ömrü: onaylanan alan adı en geç bu sürede bütün örneklerde engellenir. */
const CACHE_MS = 60_000;

/**
 * Doğrulanmış sahte alan adları (Faz 7f, ADR-0049): iki marketin `CONFIRMED` kayıtlarının
 * birleşimi. Sohbet marketler arası olduğu için liste ortaktır. Örnek başına 60 sn önbellek;
 * kararı veren örnek önbelleği hemen boşaltır.
 */
@Injectable()
export class PhishingBlocklist {
  private cache: { readonly domains: ReadonlySet<string>; readonly at: number } | null = null;
  private loading: Promise<ReadonlySet<string>> | null = null;

  constructor(private readonly databases: DatabaseRouter) {}

  async domains(now = Date.now()): Promise<ReadonlySet<string>> {
    if (this.cache && now - this.cache.at < CACHE_MS) return this.cache.domains;
    this.loading ??= this.load(now).finally(() => {
      this.loading = null;
    });
    return this.loading;
  }

  invalidate(): void {
    this.cache = null;
  }

  /** Host doğrulanmış bir sahte alan adına (veya alt alan adına) aitse o alan adı. */
  async match(host: string): Promise<string | null> {
    const registrable = registrableDomain(host);
    return (await this.domains()).has(registrable) ? registrable : null;
  }

  /**
   * Metindeki bağlantılardan doğrulanmış sahte alan adlarına gidenler (tekil). İletişim
   * taramasının bulduğu bağlantılara ("argus-odeme nokta com") ek olarak her sözcük alan adı
   * olarak denenir: tarama yalnızca bilinen uzantıları tanır, liste ise her uzantıyı içerebilir.
   */
  async findInText(text: string): Promise<string[]> {
    const candidates = [
      ...findContacts(text)
        .filter((hit) => hit.kind === 'link')
        .map((hit) => linkHost(hit.value)),
      ...text.normalize('NFKC').split(/[\s<>"'()[\]{},;]+/u),
    ];
    const hosts = candidates
      .map((value) => (value.includes('.') ? normalizeHost(value) : null))
      .filter((host): host is string => host !== null);
    if (hosts.length === 0) return [];
    const blocked = await this.domains();
    return [...new Set(hosts.map(registrableDomain).filter((d) => blocked.has(d)))];
  }

  private async load(now: number): Promise<ReadonlySet<string>> {
    const rows = await Promise.all(
      MARKETS.map((market) =>
        this.databases.db(market).phishingDomain.findMany({
          where: { status: 'CONFIRMED' },
          select: { domain: true },
        }),
      ),
    );
    const domains = new Set(rows.flat().map((r) => r.domain));
    this.cache = { domains, at: now };
    return domains;
  }
}
