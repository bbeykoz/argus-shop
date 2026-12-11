import { Resolver } from 'node:dns/promises';

/** Alan adının DNS durumu: kayıtlı ve kullanımda mı (Faz 7f, ADR-0049). */
export interface DnsInfo {
  /** A ve AAAA kayıtları (en fazla 8). */
  readonly addresses: readonly string[];
  readonly hasMx: boolean;
}

/**
 * Taklit alan adı DNS sorgusu. Alan adı yoksa (NXDOMAIN) veya hiç kaydı yoksa null. Sorgu hatası
 * taramayı durdurmaz: o aday atlanır. Yeni sağlayıcı bu sınıfı genişletir ve `DOMAIN_RESOLVER`
 * ile seçilir.
 */
export abstract class DomainResolver {
  abstract lookup(domain: string): Promise<DnsInfo | null>;
}

const settled = <T>(result: PromiseSettledResult<T[]>): T[] =>
  result.status === 'fulfilled' ? result.value : [];

/** Sistem çözümleyicisi: A, AAAA, MX ve NS kayıtlarına bakar (sorgu başına 5 sn, 1 tekrar). */
export class SystemDomainResolver extends DomainResolver {
  private readonly resolver = new Resolver({ timeout: 5_000, tries: 2 });

  async lookup(domain: string): Promise<DnsInfo | null> {
    const [v4, v6, mx, ns] = await Promise.allSettled([
      this.resolver.resolve4(domain),
      this.resolver.resolve6(domain),
      this.resolver.resolveMx(domain),
      this.resolver.resolveNs(domain),
    ]);
    const addresses = [...settled(v4), ...settled(v6)].slice(0, 8);
    const hasMx = settled(mx).length > 0;
    if (addresses.length === 0 && !hasMx && settled(ns).length === 0) return null;
    return { addresses, hasMx };
  }
}

/**
 * Geliştirme taklidi: ağa çıkmaz; yalnızca `DEV_PHISHING_DOMAINS` listesindeki alan adları
 * kayıtlıdır (belgeleme adresi 192.0.2.1, MX var).
 */
export class DevDomainResolver extends DomainResolver {
  constructor(private readonly registered: readonly string[]) {
    super();
  }

  lookup(domain: string): Promise<DnsInfo | null> {
    return Promise.resolve(
      this.registered.includes(domain) ? { addresses: ['192.0.2.1'], hasMx: true } : null,
    );
  }
}
