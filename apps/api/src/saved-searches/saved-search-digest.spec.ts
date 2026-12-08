import { HttpStatus } from '@nestjs/common';
import { AppException } from '../common/app.exception.js';
import type { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import type { MailService } from '../mail/mail.service.js';
import type { SearchService } from '../search/search.service.js';
import { testEnv } from '../test-env.js';
import { SavedSearchDigestQueue } from './saved-search-digest.queue.js';
import { SavedSearchDigestService, savedSearchUrl } from './saved-search-digest.service.js';

const CATEGORY = '0193a5b2-7c1e-7f00-8a00-0000000000c1';
const PLACE = '0193a5b2-7c1e-7f00-8a00-0000000000a1';
const NOW = new Date('2026-12-08T06:00:00Z');
const SINCE = new Date('2026-12-07T06:00:00Z');

interface Row {
  id: string;
  userId: string;
  name: string;
  categoryId: string | null;
  filters: unknown;
  since: Date;
}

function setup(rows: Row[], counts: Record<string, number | Error>) {
  const db = {
    $queryRaw: vi.fn(async () => rows),
    savedSearch: { updateMany: vi.fn(async () => ({ count: 0 })) },
    user: {
      findMany: vi.fn(async () => [
        { id: 'u1', locale: 'bg', emailEnc: 'enc:ivan@x.bg', profile: { displayName: 'Иван' } },
        { id: 'u2', locale: 'en', emailEnc: 'enc:ann@x.bg', profile: null },
      ]),
    },
  };
  const mail = { sendInBackground: vi.fn() };
  const search = {
    search: vi.fn(async (_m: unknown, _l: unknown, params: { q?: string }) => {
      const count = counts[params.q ?? ''] ?? 0;
      if (count instanceof Error) throw count;
      return { total: { value: count, exact: true } };
    }),
  };
  const service = new SavedSearchDigestService(
    testEnv(),
    { db: () => db } as unknown as DatabaseRouter,
    { decrypt: (_m: unknown, value: string) => value.slice(4) } as unknown as PiiCrypto,
    mail as unknown as MailService,
    search as unknown as SearchService,
  );
  return { db, mail, search, service };
}

const row = (id: string, userId: string, q: string, extra: object = {}): Row => ({
  id,
  userId,
  name: `Arama ${q}`,
  categoryId: CATEGORY,
  filters: { q, ...extra },
  since: SINCE,
});

describe('savedSearchUrl', () => {
  it('arama sayfası adresi: genel süzgeçler web adlarıyla, alanlar a.<key>', () => {
    const url = new URL(
      savedSearchUrl('https://argus.example', 'tr', 'TRY', CATEGORY, {
        q: 'clio',
        placeId: PLACE,
        priceMin: 150_000_00,
        priceMax: 200_000_50,
        safePay: true,
        photos: true,
        business: false,
        sort: 'priceAsc',
        attributes: { brand: { values: ['renault', 'fiat'] }, year: { min: 2015, max: 2020 } },
      }),
    );
    expect(url.pathname).toBe('/tr/arama');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: 'clio',
      place: PLACE,
      min: '150.000',
      max: '200.000,50',
      safe: '1',
      photos: '1',
      seller: 'individual',
      sort: 'priceAsc',
      category: CATEGORY,
      'a.brand': 'renault,fiat',
      'a.year.min': '2015',
      'a.year.max': '2020',
    });
  });

  it('boş süzgeç: yalnızca dil yolu; kurumsal satıcı', () => {
    expect(savedSearchUrl('https://argus.example', 'en', 'EUR', null, {})).toBe(
      'https://argus.example/en/search',
    );
    expect(
      new URL(
        savedSearchUrl('https://a.example', 'bg', 'EUR', null, { business: true }),
      ).searchParams.get('seller'),
    ).toBe('business');
  });
});

describe('SavedSearchDigestService', () => {
  it('kullanıcı başına tek e-posta; yalnızca yeni ilanı olan aramalar; zaman ilerler', async () => {
    const { db, mail, search, service } = setup(
      [
        row('s1', 'u1', 'kolelo'),
        row('s2', 'u1', 'kaska'),
        row('s3', 'u1', 'yok'),
        row('s4', 'u2', 'helmet', { safePay: true, priceMin: 1000 }),
      ],
      { kolelo: 3, kaska: 1, helmet: 1 },
    );
    expect(await service.digest('BG', NOW)).toBe(2);
    expect(search.search).toHaveBeenCalledWith(
      'BG',
      'en',
      {
        q: 'helmet',
        category: CATEGORY,
        priceMin: 1000,
        safePay: true,
        sort: 'newest',
        size: 1,
        attributes: {},
      },
      { publishedAfter: SINCE },
    );
    expect(db.savedSearch.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['s1', 's2', 's3'] } },
      data: { lastNotifiedAt: NOW },
    });
    const [first, second] = mail.sendInBackground.mock.calls.map(
      (c) => (c as unknown as [{ to: string; subject: string; text: string }])[0],
    );
    expect(first!.to).toBe('ivan@x.bg');
    expect(first!.subject).toBe('Нови обяви в запазените ви търсения');
    expect(first!.text).toContain('Arama kolelo: 3 нови обяви');
    expect(first!.text).toContain('Arama kaska: 1 нова обява');
    expect(first!.text).not.toContain('Arama yok');
    expect(first!.text).toContain('/bg/tarsene?q=kolelo');
    expect(second!.to).toBe('ann@x.bg');
    expect(second!.text).toContain('One of your saved searches has new listings');
    expect(second!.text).toContain('Arama helmet: 1 new listing');
  });

  it('yeni ilan yoksa e-posta yok ama zaman yine ilerler', async () => {
    const { db, mail, service } = setup([row('s1', 'u1', 'yok')], {});
    expect(await service.digest('BG', NOW)).toBe(0);
    expect(db.savedSearch.updateMany).toHaveBeenCalledTimes(1);
    expect(mail.sendInBackground).not.toHaveBeenCalled();
  });

  it('kapanan kategori (404) ve bozuk süzgeç 0 sayılır; diğer hatalar yükselir', async () => {
    const gone = new AppException('catalog.errors.categoryNotFound', HttpStatus.NOT_FOUND);
    const { mail, service } = setup(
      [row('s1', 'u1', 'gone'), { ...row('s2', 'u1', 'x'), filters: { sort: 'bad' } }],
      { gone, x: 5 },
    );
    expect(await service.digest('BG', NOW)).toBe(0);
    expect(mail.sendInBackground).not.toHaveBeenCalled();

    const down = new AppException('common.errors.unavailable', HttpStatus.SERVICE_UNAVAILABLE);
    const failing = setup([row('s1', 'u1', 'down')], { down });
    await expect(failing.service.digest('BG', NOW)).rejects.toBe(down);
    expect(failing.db.savedSearch.updateMany).not.toHaveBeenCalled();
  });

  it('arama yoksa kullanıcı sorgusu yapılmaz', async () => {
    const { db, service } = setup([], {});
    expect(await service.digest('TR')).toBe(0);
    expect(db.user.findMany).not.toHaveBeenCalled();
  });
});

describe('SavedSearchDigestQueue', () => {
  it('yalnızca bilinen işi ve marketi çalıştırır; işçi kapalıysa kuyruk kurulmaz', async () => {
    const digest = { digest: vi.fn(async () => 4) };
    const queue = new SavedSearchDigestQueue(
      testEnv({ JOBS_WORKER_ENABLED: 'false' }),
      digest as unknown as SavedSearchDigestService,
    );
    await queue.onApplicationBootstrap();
    expect(await queue.handle({ name: 'digest', data: { market: 'TR' } })).toBe(4);
    expect(digest.digest).toHaveBeenCalledWith('TR');
    await expect(queue.handle({ name: 'x', data: { market: 'TR' } })).rejects.toThrow(
      'Bilinmeyen iş',
    );
    await expect(queue.handle({ name: 'digest', data: { market: 'DE' as 'TR' } })).rejects.toThrow(
      'Bilinmeyen iş',
    );
    await queue.onModuleDestroy();
  });
});
