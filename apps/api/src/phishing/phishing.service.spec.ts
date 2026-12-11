import { describe, expect, it, vi } from 'vitest';
import { rejection } from '../../test/kyc-helpers.js';
import { memoryRouter } from '../../test/memory-db.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import {
  CertLogProvider,
  CrtShCertLogProvider,
  DevCertLogProvider,
  parseCrtSh,
} from './cert-log.provider.js';
import { DevDomainResolver, DomainResolver, type DnsInfo } from './domain-resolver.js';
import { PhishingBlocklist } from './phishing-blocklist.service.js';
import { PhishingScanService } from './phishing-scan.service.js';
import { PhishingService } from './phishing.service.js';
import { testEnv } from '../test-env.js';

const id = (n: number) => `0193a5b2-7c1e-7f00-8a00-${String(n).padStart(12, '0')}`;
const RISK = { userId: id(5), market: 'TR' } as AuthUser;
const META = { ip: '198.51.100.7', userAgent: 'vitest' };
const ctx = { market: 'TR' as const, locale: 'tr' as const };

function setup(overrides: Record<string, string> = {}) {
  const { dbs, router } = memoryRouter();
  const databases = router as unknown as DatabaseRouter;
  const env = testEnv({ OFFICIAL_DOMAINS: 'argus.com.tr=TR,argus.bg=BG', ...overrides });
  const pii = new PiiCrypto(env);
  const blocklist = new PhishingBlocklist(databases);
  const service = new PhishingService(env, databases, pii, new AuditService(pii), blocklist);
  return { dbs, db: dbs.TR, databases, env, blocklist, service };
}

describe('PhishingService bildirim', () => {
  it('kullanıcı bildirimi kayıtlı alan adına iner, sayaç artar, IP düz metin saklanmaz', async () => {
    const s = setup();
    await s.service.report(
      ctx,
      { url: 'https://giris.argus-odeme.com/kart?id=1', note: 'SMS' },
      META,
    );
    await s.service.report(ctx, { url: 'argus-odeme.com' }, META);
    expect(s.db.phishingDomain.rows).toHaveLength(1);
    expect(s.db.phishingDomain.rows[0]).toMatchObject({
      domain: 'argus-odeme.com',
      sources: ['USER_REPORT'],
      status: 'NEW',
      lookalikeOf: 'argus.com.tr',
      reportCount: 2,
    });
    expect(s.db.phishingReport.rows).toHaveLength(2);
    expect(s.db.phishingReport.rows[0]).toMatchObject({
      url: 'https://giris.argus-odeme.com/kart?id=1',
      note: 'SMS',
    });
    expect(JSON.stringify(s.db.phishingReport.rows)).not.toContain(META.ip);
    expect(s.db.auditLog.rows.map((r) => r.action)).toEqual([
      'phishing.reported',
      'phishing.reported',
    ]);
  });

  it('benzemeyen alan adı da kuyruğa girer (benzerlik boş)', async () => {
    const s = setup();
    await s.service.report(ctx, { url: 'http://kargo-takip.xyz/odeme' }, META);
    expect(s.db.phishingDomain.rows[0]).toMatchObject({
      domain: 'kargo-takip.xyz',
      lookalikeOf: null,
    });
  });

  it('geçersiz adres, resmî alan adı ve günlük sınır', async () => {
    const s = setup();
    expect(
      await rejection(s.service.report(ctx, { url: 'javascript:alert(1)' }, META)),
    ).toMatchObject({
      key: 'safety.errors.invalidUrl',
    });
    expect(
      await rejection(s.service.report(ctx, { url: 'https://www.argus.bg/x' }, META)),
    ).toMatchObject({
      key: 'safety.errors.official',
    });
    for (let i = 0; i < 10; i++) {
      await s.service.report(ctx, { url: `sahte-${i}.com` }, META);
    }
    expect(await rejection(s.service.report(ctx, { url: 'sahte-x.com' }, META))).toMatchObject({
      key: 'safety.errors.tooMany',
    });
    // Başka IP etkilenmez.
    await s.service.report(ctx, { url: 'sahte-x.com' }, { ...META, ip: '198.51.100.8' });
  });
});

describe('PhishingService görevli', () => {
  it('görevli girişi hemen doğrulanabilir; liste önbelleği boşalır', async () => {
    const s = setup();
    expect(await s.blocklist.match('argus-pay.com')).toBeNull();
    const { id: domainId } = await s.service.add(
      'TR',
      { domain: 'odeme.argus-pay.com', note: 'Banka ihbarı, ekran görüntüsü ekte.', confirm: true },
      RISK,
      META,
    );
    expect(s.db.phishingDomain.rows[0]).toMatchObject({
      id: domainId,
      domain: 'argus-pay.com',
      sources: ['STAFF'],
      status: 'CONFIRMED',
      decidedById: RISK.userId,
      decidedByMarket: 'TR',
      reportCount: 0,
    });
    expect(await s.blocklist.match('www.argus-pay.com')).toBe('argus-pay.com');
    const detail = await s.service.detail('TR', domainId);
    expect(detail.reports).toEqual([
      expect.objectContaining({ url: 'odeme.argus-pay.com', staff: true }),
    ]);
    expect(
      await rejection(
        s.service.add(
          'TR',
          { domain: 'argus.com.tr', note: 'yanlışlıkla resmî', confirm: false },
          RISK,
          META,
        ),
      ),
    ).toMatchObject({ key: 'safety.errors.official' });
    expect(
      await rejection(
        s.service.add(
          'TR',
          { domain: '::', note: 'geçersiz adres girişi', confirm: false },
          RISK,
          META,
        ),
      ),
    ).toMatchObject({ key: 'safety.errors.invalidUrl' });
  });

  it('kuyruk, karar değişikliği ve kaldırma takibi', async () => {
    const s = setup();
    await s.service.report(ctx, { url: 'arqus.com.tr' }, META);
    const [row] = s.db.phishingDomain.rows;
    const queue = await s.service.queue('TR');
    expect(queue.items).toEqual([
      expect.objectContaining({
        id: row!.id,
        display: 'arqus.com.tr',
        status: 'NEW',
        reportCount: 1,
      }),
    ]);
    expect(queue.hasMore).toBe(false);
    expect((await s.service.queue('TR', 'CONFIRMED')).items).toEqual([]);

    expect(
      await rejection(
        s.service.takedown(
          'TR',
          row!.id as string,
          { status: 'REQUESTED', note: 'kayıt firması' },
          RISK,
          META,
        ),
      ),
    ).toMatchObject({ key: 'safety.errors.notConfirmed' });

    await s.service.decide(
      'TR',
      row!.id as string,
      { decision: 'CONFIRMED', note: 'Giriş sayfası kopyası.' },
      RISK,
      META,
    );
    expect(await s.service.checkLink('https://arqus.com.tr/odeme')).toEqual({
      verdict: 'phishing',
      host: 'arqus.com.tr',
    });
    await s.service.takedown(
      'TR',
      row!.id as string,
      { status: 'REQUESTED', note: 'Kayıt firmasına e-posta.' },
      RISK,
      META,
    );
    expect(s.db.phishingDomain.rows[0]).toMatchObject({ takedown: 'REQUESTED' });

    await s.service.decide(
      'TR',
      row!.id as string,
      { decision: 'DISMISSED', note: 'Gerçek bir kafe sitesi.' },
      RISK,
      META,
    );
    expect(await s.service.checkLink('arqus.com.tr')).toMatchObject({ verdict: 'unknown' });
    expect(s.db.auditLog.rows.map((r) => r.action)).toEqual([
      'phishing.reported',
      'phishing.domain_decided',
      'phishing.takedown_updated',
      'phishing.domain_decided',
    ]);
    expect(await rejection(s.service.detail('TR', 'yok'))).toMatchObject({
      key: 'safety.errors.notFound',
    });
    expect(await rejection(s.service.detail('TR', id(99)))).toMatchObject({
      key: 'safety.errors.notFound',
    });
  });

  it('bağlantı denetimi ve resmî alan adları', async () => {
    const s = setup({ MARKET_HOSTS: 'tr.localhost=TR,bg.localhost=BG' });
    expect(await s.service.checkLink('https://shop.argus.bg/x')).toEqual({
      verdict: 'platform',
      host: 'shop.argus.bg',
    });
    expect(await s.service.checkLink('http://tr.localhost/ilan')).toMatchObject({
      verdict: 'platform',
    });
    expect(await s.service.checkLink('örnek.com')).toEqual({
      verdict: 'unknown',
      host: 'örnek.com',
    });
    expect(await s.service.checkLink('')).toEqual({ verdict: 'invalid', host: null });
    expect(s.service.officialDomains('BG').domains).toEqual([
      { domain: 'argus.bg', market: 'BG' },
      { domain: 'argus.com.tr', market: 'TR' },
    ]);
  });

  it('liste iki marketin doğrulanmış kayıtlarını birleştirir ve önbellekler', async () => {
    const s = setup();
    await s.dbs.BG.phishingDomain.create({
      data: { domain: 'argus-plashtane.bg', status: 'CONFIRMED' } as never,
    });
    await s.db.phishingDomain.create({
      data: { domain: 'argus-odeme.com', status: 'NEW' } as never,
    });
    expect(
      await s.blocklist.findInText('плати тук: argus-plashtane.bg/pay или argus-odeme.com'),
    ).toEqual(['argus-plashtane.bg']);
    expect(await s.blocklist.findInText('merhaba, yarın görüşelim')).toEqual([]);
    // Önbellek: yeni doğrulama ancak boşaltılınca görülür.
    await s.db.phishingDomain.create({
      data: { domain: 'argus-giris.online', status: 'CONFIRMED' } as never,
    });
    expect(await s.blocklist.findInText('https://argus-giris.online')).toEqual([]);
    s.blocklist.invalidate();
    expect(await s.blocklist.findInText('bak: argus-giris.online')).toEqual(['argus-giris.online']);
    expect(await s.blocklist.findInText('argus-giris nokta online')).toEqual([]);
  });
});

class FakeResolver extends DomainResolver {
  constructor(private readonly hits: Record<string, DnsInfo>) {
    super();
  }
  lookup(domain: string) {
    if (domain === 'argus.net') return Promise.reject(new Error('SERVFAIL'));
    return Promise.resolve(this.hits[domain] ?? null);
  }
}

class FakeCertLog extends CertLogProvider {
  calls: [string, Date][] = [];
  constructor(private readonly fail = false) {
    super();
  }
  search(term: string, since: Date) {
    this.calls.push([term, since]);
    if (this.fail) return Promise.reject(new Error('crt.sh 503'));
    return Promise.resolve([
      { domain: 'secure.argus-hesap.online', seenAt: new Date() },
      { domain: 'login.argus-hesap.online', seenAt: new Date() },
      { domain: 'argusmedia.com', seenAt: new Date() },
      { domain: 'argus.com.tr', seenAt: new Date() },
      { domain: 'not a domain', seenAt: new Date() },
    ]);
  }
}

describe('PhishingScanService', () => {
  const NOW = new Date('2026-12-11T09:00:00Z');

  it('kayıtlı adaylar ve sertifika kayıtları kuyruğa girer; karar korunur', async () => {
    const s = setup();
    const dns = { addresses: ['192.0.2.4'], hasMx: true };
    const certLog = new FakeCertLog();
    const scanner = new PhishingScanService(
      s.env,
      s.databases,
      new FakeResolver({
        'argus-odeme.com': dns,
        'arqus.com.tr': { addresses: [], hasMx: true },
        'argus-hesap.online': dns,
      }),
      certLog,
    );
    await s.db.phishingDomain.create({
      data: { domain: 'arqus.com.tr', status: 'DISMISSED', sources: ['USER_REPORT'] } as never,
    });
    const result = await scanner.scan('TR', NOW);
    expect(result).toMatchObject({ registered: 2, certificates: 1, created: 2 });
    expect(result.candidates).toBeGreaterThan(100);
    const rows = Object.fromEntries(s.db.phishingDomain.rows.map((r) => [r.domain, r]));
    expect(rows['argus-odeme.com']).toMatchObject({
      sources: ['PERMUTATION'],
      status: 'NEW',
      lookalikeOf: 'argus.com.tr',
      addresses: ['192.0.2.4'],
      hasMx: true,
    });
    expect(rows['arqus.com.tr']).toMatchObject({
      status: 'DISMISSED',
      sources: ['USER_REPORT', 'PERMUTATION'],
      lastSeenAt: NOW,
    });
    expect(rows['argus-hesap.online']).toMatchObject({ sources: ['CERT_LOG'], hasMx: true });
    expect(rows['argusmedia.com']).toBeUndefined();
    expect(certLog.calls).toEqual([['argus', new Date(NOW.getTime() - 48 * 3_600_000)]]);

    // İkinci tarama yeni kayıt açmaz.
    expect((await scanner.scan('TR', NOW)).created).toBe(0);
  });

  it('sertifika kaydı hatası DNS sonuçlarını bozmaz; dev taklitleri ağa çıkmaz', async () => {
    const s = setup({ DEV_PHISHING_DOMAINS: 'argus-plashtane.bg,argus-hesap.com.tr' });
    const scanner = new PhishingScanService(
      s.env,
      s.databases,
      new DevDomainResolver(s.env.DEV_PHISHING_DOMAINS),
      new FakeCertLog(true),
    );
    expect(await scanner.scan('BG', NOW)).toMatchObject({
      registered: 1,
      certificates: 0,
      created: 1,
    });
    expect(s.dbs.BG.phishingDomain.rows.map((r) => r.domain)).toEqual(['argus-plashtane.bg']);

    const dev = new DevCertLogProvider(s.env.DEV_PHISHING_DOMAINS);
    expect((await dev.search('argus')).map((e) => e.domain)).toEqual([
      'argus-plashtane.bg',
      'argus-hesap.com.tr',
    ]);
  });
});

describe('crt.sh', () => {
  it('yanıt çözülür: çok satırlı adlar, joker, eski kayıtlar', () => {
    const since = new Date('2026-12-01T00:00:00Z');
    expect(
      parseCrtSh(
        [
          {
            name_value: '*.argus-pay.com\nargus-pay.com',
            entry_timestamp: '2026-12-05T10:00:00.123',
          },
          { name_value: 'argus-pay.com', entry_timestamp: '2026-12-06T10:00:00' },
          { name_value: 'eski-argus.com', entry_timestamp: '2026-11-01T10:00:00' },
          { name_value: 'x@argus.com', entry_timestamp: '2026-12-05T10:00:00' },
          { name_value: 5, entry_timestamp: '2026-12-05T10:00:00' },
          null,
        ],
        since,
      ),
    ).toEqual([{ domain: 'argus-pay.com', seenAt: new Date('2026-12-06T10:00:00Z') }]);
    expect(parseCrtSh({ error: true }, since)).toEqual([]);
  });

  it('istek: terim, json, süresi dolmuşlar hariç; hata ve geçersiz terim', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify([]), { status: 200 }));
    const provider = new CrtShCertLogProvider(fetcher as unknown as typeof fetch);
    expect(await provider.search('argus', new Date())).toEqual([]);
    const url = (fetcher.mock.calls[0] as unknown as [URL])[0];
    expect(url.searchParams.get('q')).toBe('%argus%');
    expect(url.searchParams.get('exclude')).toBe('expired');
    expect(await provider.search('a b', new Date())).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const failing = new CrtShCertLogProvider(
      (async () => new Response('busy', { status: 503 })) as unknown as typeof fetch,
    );
    await expect(failing.search('argus', new Date())).rejects.toThrow('503');
  });
});
