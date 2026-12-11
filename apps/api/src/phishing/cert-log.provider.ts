/** Sertifika şeffaflık kaydında görülen alan adı (Faz 7f, ADR-0049). */
export interface CertLogEntry {
  readonly domain: string;
  readonly seenAt: Date;
}

/**
 * Sertifika şeffaflık (CT) kayıtlarında arama: adında `term` geçen ve `since` sonrasında
 * kaydedilen sertifikaların alan adları. Hata taramanın DNS kısmını durdurmaz. Yeni sağlayıcı bu
 * sınıfı genişletir ve `CERT_LOG_PROVIDER` ile seçilir.
 */
export abstract class CertLogProvider {
  abstract search(term: string, since: Date): Promise<CertLogEntry[]>;
}

const TERM = /^[a-z0-9-]{3,63}$/;

interface CrtShRow {
  readonly name_value?: unknown;
  readonly entry_timestamp?: unknown;
}

/** crt.sh JSON yanıtını çözer: satırdaki her ad ayrı kayıttır; joker (`*.`) atılır. */
export function parseCrtSh(rows: unknown, since: Date): CertLogEntry[] {
  if (!Array.isArray(rows)) return [];
  const out = new Map<string, Date>();
  for (const row of rows as CrtShRow[]) {
    if (typeof row?.name_value !== 'string' || typeof row.entry_timestamp !== 'string') continue;
    const seenAt = new Date(`${row.entry_timestamp.replace(/Z?$/, '')}Z`);
    if (Number.isNaN(seenAt.getTime()) || seenAt < since) continue;
    for (const name of row.name_value.split('\n')) {
      const domain = name.trim().toLowerCase().replace(/^\*\./, '');
      if (!domain || domain.includes('@') || domain.includes('*')) continue;
      const previous = out.get(domain);
      if (!previous || previous < seenAt) out.set(domain, seenAt);
    }
  }
  return [...out].map(([domain, seenAt]) => ({ domain, seenAt }));
}

/** crt.sh (ücretsiz, anahtarsız): `%term%` araması, süresi dolmuşlar hariç; 30 sn zaman aşımı. */
export class CrtShCertLogProvider extends CertLogProvider {
  constructor(private readonly fetcher: typeof fetch = fetch) {
    super();
  }

  async search(term: string, since: Date): Promise<CertLogEntry[]> {
    if (!TERM.test(term)) return [];
    const url = new URL('https://crt.sh/');
    url.searchParams.set('q', `%${term}%`);
    url.searchParams.set('output', 'json');
    url.searchParams.set('exclude', 'expired');
    const response = await this.fetcher(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`crt.sh yanıtı ${response.status}`);
    return parseCrtSh(await response.json(), since);
  }
}

/** Geliştirme taklidi: ağa çıkmaz; `DEV_PHISHING_DOMAINS` içinde terimi geçenler, şu an görülmüş. */
export class DevCertLogProvider extends CertLogProvider {
  constructor(private readonly domains: readonly string[]) {
    super();
  }

  search(term: string): Promise<CertLogEntry[]> {
    const seenAt = new Date();
    return Promise.resolve(
      this.domains.filter((d) => d.includes(term)).map((domain) => ({ domain, seenAt })),
    );
  }
}
