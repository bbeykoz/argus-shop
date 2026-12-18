import { encodeId, LEGAL_DOCUMENT_TYPES, LEGAL_SLUGS } from '@argus/types';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { memoryRouter } from '../../test/memory-db.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import { legalDocumentId, recordConsents } from '../privacy/consents.js';
import { testEnv } from '../test-env.js';
import { CurrentTermsGuard } from './current-terms.guard.js';
import { pendingConsents } from './legal-documents.js';
import { LEGAL_DATA_DIR, LegalSeeder, parseSeedText } from './legal-seed.js';
import { LegalService } from './legal.service.js';

const STAFF = '0193a5b2-7c1e-7f00-8a00-0000000000aa';
const USER = '0193a5b2-7c1e-7f00-8a00-0000000000bb';
const META = { ip: '127.0.0.1', userAgent: 'vitest' };
const auth = (userId: string, market: 'TR' | 'BG' = 'TR'): AuthUser => ({
  userId,
  publicId: encodeId(market, userId),
  market,
  sessionId: userId,
});
const BODY = 'Bu metin taslaktır ve avukat onayı bekler. '.repeat(2);

function setup() {
  const { dbs, router } = memoryRouter();
  const env = testEnv();
  const pii = new PiiCrypto(env);
  const databases = router as unknown as DatabaseRouter;
  const service = new LegalService(databases, new AuditService(pii), pii);
  return { db: dbs.TR, bg: dbs.BG, databases, service };
}

const errorOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppException)
      return { key: error.key, status: error.getStatus(), ...error.details };
    throw error;
  }
  throw new Error('hata bekleniyordu');
};

const terms = (title: string, requiresReconsent = false) => ({
  type: 'TERMS' as const,
  requiresReconsent,
  texts: [
    { locale: 'tr' as const, title, body: BODY, changeSummary: 'Özet' },
    { locale: 'en' as const, title: `${title} (en)`, body: BODY },
  ],
});

describe('LegalService (Faz 9a)', () => {
  it('metin yoksa dizin boş, metin 404', async () => {
    const { service } = setup();
    await expect(service.list('TR', 'tr')).resolves.toEqual({ items: [] });
    expect(await errorOf(service.document('TR', 'TERMS', 'tr'))).toMatchObject({
      key: 'legal.errors.notFound',
      status: 404,
    });
  });

  it('yayımlar; aynı gün ikinci sürüm ek alır, eski sürüm okunabilir kalır, denetim kaydı', async () => {
    const { db, service } = setup();
    const first = await service.publish('TR', auth(STAFF), terms('Sözleşme 1'), META);
    const day = first.published;
    expect(day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const second = await service.publish('TR', auth(STAFF), terms('Sözleşme 2'), META);
    expect(second.published).toBe(`${day}-2`);
    expect(second.current?.version).toBe(`${day}-2`);
    expect(second.texts.map((t) => t.locale).sort()).toEqual(['en', 'tr']);

    const current = await service.document('TR', 'TERMS', 'tr');
    expect(current).toMatchObject({ title: 'Sözleşme 2', current: true, fallback: false });
    expect(current.versions.map((v) => v.version)).toEqual([`${day}-2`, day]);
    expect(current.versions[0]).toMatchObject({ locales: ['tr', 'en'], seeded: false });
    const old = await service.document('TR', 'TERMS', 'tr', day);
    expect(old).toMatchObject({ title: 'Sözleşme 1', current: false });
    expect(
      db.auditLog.rows.filter((row) => row.action === 'legal.published').map((r) => r.metadata),
    ).toEqual([
      { type: 'TERMS', version: day, locales: ['tr', 'en'], requiresReconsent: false },
      { type: 'TERMS', version: `${day}-2`, locales: ['tr', 'en'], requiresReconsent: false },
    ]);
  });

  it('eksik dilde varsayılan dil gösterilir (fallback)', async () => {
    const { service } = setup();
    await service.publish('TR', auth(STAFF), terms('Sözleşme'), META);
    await expect(service.document('TR', 'TERMS', 'bg')).resolves.toMatchObject({
      locale: 'tr',
      fallback: true,
      title: 'Sözleşme',
    });
    await expect(service.list('TR', 'en')).resolves.toMatchObject({
      items: [{ type: 'TERMS', slug: 'terms', title: 'Sözleşme (en)', fallback: false }],
    });
  });

  it('doğrulama: varsayılan dil zorunlu, dil tekrarı, yeniden onay yalnızca sözleşmede', async () => {
    const { service } = setup();
    const base = terms('Sözleşme');
    expect(
      await errorOf(service.publish('BG', auth(STAFF, 'BG'), { ...base, texts: base.texts }, META)),
    ).toMatchObject({ key: 'legal.errors.defaultLocaleRequired', values: { locale: 'bg' } });
    expect(
      await errorOf(
        service.publish(
          'TR',
          auth(STAFF),
          { ...base, texts: [base.texts[0]!, base.texts[0]!] },
          META,
        ),
      ),
    ).toMatchObject({ fields: [{ field: 'texts.1.locale', code: 'duplicate' }] });
    expect(
      await errorOf(
        service.publish(
          'TR',
          auth(STAFF),
          { ...base, type: 'COOKIE_POLICY', requiresReconsent: true },
          META,
        ),
      ),
    ).toMatchObject({ fields: [{ field: 'requiresReconsent', code: 'invalid_value' }] });
  });

  it('yönetim özeti: türler, güncel sürüm ve başlıklar', async () => {
    const { service } = setup();
    await service.publish('TR', auth(STAFF), terms('Sözleşme', true), META);
    const view = await service.adminView('TR');
    expect(view.defaultLocale).toBe('tr');
    expect(view.types).toHaveLength(6);
    expect(view.types[0]).toMatchObject({
      type: 'TERMS',
      reconsentAllowed: true,
      current: { requiresReconsent: true },
      titles: { tr: 'Sözleşme', en: 'Sözleşme (en)' },
    });
    expect(view.types[3]).toMatchObject({
      type: 'COOKIE_POLICY',
      reconsentAllowed: false,
      current: null,
    });
  });

  it('yeniden onay: eski sürümü kabul eden kullanıcı bekler, kabulle kalkar', async () => {
    const { db, service } = setup();
    await service.publish('TR', auth(STAFF), terms('Sözleşme 1'), META);
    const context = { market: 'TR' as const, userId: USER, locale: 'en' as const };
    await recordConsents(db as never, { ...context, ipHash: null, userAgent: null }, [
      { type: 'TERMS', granted: true },
    ]);
    // Kabul edilen satır kullanıcının dilindeki güncel metin.
    const accepted = db.consent.rows[0]!.documentId;
    expect(db.legalDocument.rows.find((r) => r.id === accepted)).toMatchObject({ locale: 'en' });
    await expect(pendingConsents(db as never, USER)).resolves.toEqual([]);

    // Yeniden onay istemeyen yeni sürüm kimseyi bekletmez.
    await service.publish('TR', auth(STAFF), terms('Sözleşme 2'), META);
    await expect(pendingConsents(db as never, USER)).resolves.toEqual([]);

    await service.publish('TR', auth(STAFF), terms('Sözleşme 3', true), META);
    await expect(service.pending(auth(USER))).resolves.toEqual({ pending: ['TERMS'] });
    db.user.rows.push({ id: USER, locale: 'en' });
    await expect(service.accept(auth(USER), ['TERMS'], META)).resolves.toEqual({ pending: [] });
    expect(db.auditLog.rows.at(-1)).toMatchObject({
      action: 'privacy.consent_changed',
      metadata: { type: 'TERMS', granted: true },
    });
    // Bekleyen yoksa kabul yeni kayıt açmaz.
    const before = db.consent.rows.length;
    await service.accept(auth(USER), ['TERMS'], META);
    expect(db.consent.rows).toHaveLength(before);
  });

  it('hiç kabul etmemiş kullanıcı yeniden onay isteyen sürümde bekler', async () => {
    const { db, service } = setup();
    await service.publish('TR', auth(STAFF), terms('Sözleşme', true), META);
    await expect(pendingConsents(db as never, USER)).resolves.toEqual(['TERMS']);
  });

  it('metin yokken rıza satırı yapılandırmadaki sürümle açılır', async () => {
    const { db } = setup();
    const id = await legalDocumentId(db as never, 'TR', 'PRIVACY_NOTICE', 'tr');
    expect(db.legalDocument.rows.find((r) => r.id === id)).toMatchObject({
      type: 'PRIVACY_NOTICE',
      version: '2026-12-07',
      body: null,
    });
  });
});

describe('CurrentTermsGuard', () => {
  const contextFor = (userId: string | undefined) =>
    ({
      getType: () => 'http',
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({
        getRequest: () => ({ authUser: userId ? auth(userId) : undefined }),
      }),
    }) as never;

  it('bekleyen onay varsa 403, yoksa geçer; işaretsiz uçta denetlemez', async () => {
    const { databases, service } = setup();
    const reflector = { getAllAndOverride: vi.fn(() => true) };
    const guard = new CurrentTermsGuard(reflector as never, databases);
    await expect(guard.canActivate(contextFor(USER))).resolves.toBe(true);
    await service.publish('TR', auth(STAFF), terms('Sözleşme', true), META);
    expect(await errorOf(guard.canActivate(contextFor(USER)))).toMatchObject({
      key: 'legal.errors.reconsentRequired',
      status: 403,
    });
    await expect(guard.canActivate(contextFor(undefined))).resolves.toBe(true);
    reflector.getAllAndOverride.mockReturnValue(false);
    await expect(guard.canActivate(contextFor(USER))).resolves.toBe(true);
  });
});

describe('LegalSeeder', () => {
  async function files(entries: Record<string, string>) {
    const dir = await mkdtemp(join(tmpdir(), 'argus-legal-'));
    for (const [name, content] of Object.entries(entries)) {
      await writeFile(join(dir, name), content);
    }
    return dir;
  }

  it('başlığı ayırır, yer tutucuları şirket bilgisiyle doldurur', () => {
    const text = parseSeedText('TR', '# Başlık\n\nSağlayıcı: {{legalName}} ({{unknown}})\n');
    expect(text.title).toBe('Başlık');
    expect(text.body).toContain('Argus Elektronik Ticaret A.Ş.');
    expect(text.body).toContain('{{unknown}}');
    expect(() => parseSeedText('TR', 'Başlıksız')).toThrow();
  });

  it('tohum sürümüyle yükler, rıza için açılmış boş satırı doldurur, ikinci koşu dokunmaz', async () => {
    const { db, databases } = setup();
    const consentRow = await legalDocumentId(db as never, 'TR', 'TERMS', 'tr');
    const dir = await files({
      'terms.tr.md': `# Kullanıcı Sözleşmesi\n\n${BODY}`,
      'terms.en.md': `# Terms of Use\n\n${BODY}`,
      'cookies.tr.md': `# Çerez Politikası\n\n${BODY}`,
      'notes.txt': 'yok sayılır',
      'terms.xx.md': '# Geçersiz dil',
    });
    const seeder = new LegalSeeder(databases);
    await expect(seeder.seed('TR', dir)).resolves.toBe(3);
    expect(db.legalDocument.rows.find((r) => r.id === consentRow)).toMatchObject({
      version: '2026-12-07',
      title: 'Kullanıcı Sözleşmesi',
    });
    expect(db.legalDocument.rows.find((r) => r.type === 'COOKIE_POLICY')).toMatchObject({
      version: '2026-12-18',
      publishedById: null,
    });
    await expect(seeder.seed('TR', dir)).resolves.toBe(0);
    await expect(seeder.seed('TR', join(dir, 'yok'))).resolves.toBe(0);
  });
});

describe('paketle gelen taslak metinler', () => {
  // Proje sahibinin kararı (18.12.2026): TR marketinde tr+en, BG marketinde bg+tr+en.
  const COVERAGE = { tr: ['tr', 'en'], bg: ['bg', 'tr', 'en'] } as const;

  it.each(Object.entries(COVERAGE))(
    '%s: her tür, her dil; başlıklı ve yer tutucusu dolu',
    async (dir, locales) => {
      const market = dir.toUpperCase() as 'TR' | 'BG';
      for (const type of LEGAL_DOCUMENT_TYPES) {
        for (const locale of locales) {
          const source = await readFile(
            join(LEGAL_DATA_DIR, dir, `${LEGAL_SLUGS[type]}.${locale}.md`),
            'utf8',
          );
          const text = parseSeedText(market, source);
          expect(text.title.length).toBeGreaterThan(3);
          expect(text.body.length).toBeGreaterThan(200);
          expect(text.body).not.toMatch(/\{\{\w+\}\}/);
        }
      }
    },
  );
});
