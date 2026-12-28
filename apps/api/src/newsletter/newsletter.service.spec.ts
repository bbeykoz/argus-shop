import { applyMarketOverrides } from '@argus/config';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { testEnv } from '../test-env.js';
import { NewsletterService } from './newsletter.service.js';

const env = testEnv();
const pii = new PiiCrypto(env);
const meta = { ip: '203.0.113.7', userAgent: 'vitest' };
const THURSDAY = new Date('2026-12-24T07:30:00Z');
const ID = '0190c2f0-0000-7000-8000-000000000001';
const product = (id: string) => ({
  id,
  slug: 'urun',
  title: 'Ürün',
  price: { amountMinor: 1_000, currency: 'TRY' as const },
  previousPrice: null,
  cover: null,
  store: null,
});
const recipient = (n: number, locale = 'tr') => ({
  id: ID.replace(/1$/, String(n)),
  locale,
  emailEnc: pii.encrypt('TR', `uye${n}@example.com`),
});

function setup(
  options: {
    issue?: object | null;
    batches?: object[][];
    items?: number;
    moved?: number;
    user?: object | null;
    granted?: boolean | null;
  } = {},
) {
  const batches = [...(options.batches ?? [[recipient(1)]]), []];
  const tx = {
    consent: { create: vi.fn(async () => ({})) },
    legalDocument: {
      findFirst: vi.fn(async () => null),
      findUnique: vi.fn(async () => null),
      upsert: vi.fn(async () => ({ id: 'doc' })),
    },
  };
  const db = {
    newsletterIssue: {
      findUnique: vi.fn(async () => options.issue ?? null),
      create: vi.fn(async ({ data }: { data: object }) => ({ cursor: null, ...data })),
      update: vi.fn(async () => ({})),
      updateMany: vi.fn(async () => ({ count: options.moved ?? 1 })),
    },
    user: {
      findUnique: vi.fn(async () =>
        options.user === undefined ? { id: ID, locale: 'tr', status: 'ACTIVE' } : options.user,
      ),
    },
    consent: {
      findFirst: vi.fn(async () =>
        options.granted === null ? null : { granted: options.granted ?? true },
      ),
    },
    $queryRaw: vi.fn(async () => batches.shift() ?? []),
    $transaction: vi.fn(async (run: (client: unknown) => unknown) => run(tx)),
  };
  const items = Array.from({ length: options.items ?? 4 }, (_, i) => product(`p${i}`));
  const content = { load: vi.fn(async () => ({ drops: items, popular: [], coupons: [] })) };
  const mail = { sendInBackground: vi.fn(), idle: vi.fn(async () => undefined) };
  const audit = { record: vi.fn(async () => undefined) };
  const service = new NewsletterService(
    { db: () => db } as never,
    content as never,
    pii,
    mail as never,
    audit as never,
    env,
  );
  return { service, db, tx, content, mail, audit };
}

beforeEach(() => {
  applyMarketOverrides('TR', { newsletter: { enabled: true } });
});
afterEach(() => {
  applyMarketOverrides('TR', {});
});

describe('run', () => {
  it('kapalıyken ve günü değilken hiçbir şey yapmaz', async () => {
    const { service, content, db } = setup();
    expect(await service.run('TR', new Date('2026-12-25T07:30:00Z'))).toBe(0);
    applyMarketOverrides('TR', {});
    expect(await service.run('TR', THURSDAY)).toBe(0);
    expect(content.load).not.toHaveBeenCalled();
    expect(db.newsletterIssue.create).not.toHaveBeenCalled();
  });

  it('herkese kendi dilinde, çıkış başlığıyla gönderir', async () => {
    const { service, mail, db } = setup({ batches: [[recipient(1), recipient(2, 'en')]] });
    expect(await service.run('TR', THURSDAY)).toBe(2);
    const [first, second] = mail.sendInBackground.mock.calls.map(([sent]) => sent);
    expect(first).toMatchObject({ to: 'uye1@example.com' });
    expect(first.html).toContain('lang="tr"');
    expect(second.html).toContain('lang="en"');
    expect(first.headers['List-Unsubscribe']).toMatch(
      /^<https?:\/\/[^>]+\/api\/newsletter\/unsubscribe\?token=tr\.[\w.-]+>$/,
    );
    expect(db.newsletterIssue.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'SENT' }) }),
    );
  });

  it('içerik azsa o haftayı atlar', async () => {
    const { service, mail, db } = setup({ items: 1 });
    expect(await service.run('TR', THURSDAY)).toBe(0);
    expect(db.newsletterIssue.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ status: 'SKIPPED', itemCount: 1 }),
    });
    expect(mail.sendInBackground).not.toHaveBeenCalled();
  });

  it('biten sayı yinelenmez; yarıda kalan başka gün de kaldığı yerden sürer', async () => {
    const done = setup({ issue: { status: 'SENT', cursor: null } });
    expect(await done.service.run('TR', THURSDAY)).toBe(0);

    const half = setup({ issue: { status: 'SENDING', cursor: ID }, batches: [[recipient(2)]] });
    expect(await half.service.run('TR', new Date('2026-12-25T07:30:00Z'))).toBe(1);
    expect(half.db.newsletterIssue.create).not.toHaveBeenCalled();
    expect(half.db.newsletterIssue.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ cursor: ID }) }),
    );
  });

  it('başka süreç ilerlettiyse durur: kimseye iki kez gitmez', async () => {
    const { service, mail } = setup({ moved: 0 });
    expect(await service.run('TR', THURSDAY)).toBe(0);
    expect(mail.sendInBackground).not.toHaveBeenCalled();
  });
});

describe('unsubscribe', () => {
  it('geçerli anahtar izni kapatır ve denetime yazar', async () => {
    const { service, tx, audit } = setup();
    await service.unsubscribe(service.unsubscribeToken('TR', ID), meta);
    expect(tx.consent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: ID, granted: false }),
    });
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      'TR',
      expect.objectContaining({ metadata: expect.objectContaining({ source: 'newsletter' }) }),
    );
  });

  it('bozuk, başka üyeye veya başka markete çevrilmiş anahtar geçmez', async () => {
    const { service, db } = setup();
    const token = service.unsubscribeToken('TR', ID);
    for (const bad of [
      '',
      'tr.x.y',
      token.replace(ID, ID.replace(/1$/, '2')),
      token.replace(/^tr/, 'bg'),
    ]) {
      await expect(service.unsubscribe(bad, meta)).rejects.toMatchObject({
        key: 'auth.errors.invalidLink',
      });
    }
    expect(db.user.findUnique).not.toHaveBeenCalled();
  });

  it('izni zaten kapalı, hiç vermemiş ya da silinmiş üyede kayıt eklenmez', async () => {
    for (const options of [
      { granted: false },
      { granted: null },
      { user: null },
      { user: { id: ID, locale: 'tr', status: 'DELETED' } },
    ]) {
      const { service, db } = setup(options);
      await service.unsubscribe(service.unsubscribeToken('TR', ID), meta);
      expect(db.$transaction).not.toHaveBeenCalled();
    }
  });
});
