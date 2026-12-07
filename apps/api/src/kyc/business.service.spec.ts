import { authFor, meta, OTHER_ID, rejection, USER_ID } from '../../test/kyc-helpers.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { testEnv } from '../test-env.js';
import { BusinessService } from './business.service.js';

const pii = new PiiCrypto(testEnv());
const company = {
  taxIdType: 'VKN' as const,
  taxId: '1234567890',
  legalName: 'Yılmaz Ticaret Ltd. Şti.',
  addressLine: 'Moda Cad. No: 1',
  city: 'İstanbul',
};
const PREFIX = `kyc/business/tr/${USER_ID}/`;

function profile(overrides: Record<string, unknown> = {}) {
  return {
    userId: USER_ID,
    taxIdType: 'VKN',
    taxIdHash: 'h',
    taxIdEnc: pii.encrypt('TR', '1234567890'),
    legalName: company.legalName,
    taxOffice: null,
    vatNumber: null,
    addressLine: company.addressLine,
    city: company.city,
    district: null,
    postalCode: null,
    invoiceEmail: null,
    documentKeys: [] as string[],
    status: 'DRAFT',
    submittedAt: null,
    reviewedAt: null,
    reviewNote: null,
    ...overrides,
  };
}

function setup(
  options: {
    user?: Record<string, unknown> | null;
    business?: Record<string, unknown> | null;
    owner?: unknown;
    mode?: 'auto' | 'manual';
    objects?: Record<string, { contentType: string; size: number }>;
  } = {},
) {
  const business =
    options.business === null || options.business === undefined ? null : profile(options.business);
  const user =
    options.user === null
      ? null
      : {
          id: USER_ID,
          status: 'ACTIVE',
          identityVerifiedAt: new Date(),
          nationalIdHash: pii.hash('TR', 'nationalId', '10000000146'),
          business,
          ...options.user,
        };
  const db = {
    user: {
      findUnique: vi.fn(async () => user),
      findUniqueOrThrow: vi.fn(async () => ({
        phoneVerifiedAt: new Date(),
        identityVerifiedAt: new Date(),
        business: { status: 'APPROVED' },
        _count: { bankAccounts: 1 },
      })),
      update: vi.fn(async () => ({})),
    },
    businessProfile: {
      findUnique: vi.fn(async (args: { where: { taxIdHash?: string } }) =>
        args.where.taxIdHash ? (options.owner ?? null) : business,
      ),
      upsert: vi.fn(async () => profile()),
      update: vi.fn(async (args: { data: Record<string, unknown> }) => profile(args.data)),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
  };
  const storage = {
    createUpload: vi.fn(async (key: string) => ({
      key,
      uploadUrl: 'u',
      headers: {},
      expiresIn: 600,
    })),
    head: vi.fn(async (key: string) => options.objects?.[key]),
  };
  const audit = { record: vi.fn(async () => undefined) };
  const env = testEnv({ BUSINESS_REVIEW_MODE: options.mode ?? 'manual' });
  const service = new BusinessService(
    { db: () => db } as never,
    pii,
    storage as never,
    audit as never,
    env,
  );
  return { service, db, storage, audit };
}

describe('BusinessService.get / save', () => {
  it('kayıt yoksa null; varsa vergi numarasının yalnızca son 4 hanesi', async () => {
    await expect(setup().service.get(authFor('TR'))).resolves.toBeNull();
    const view = await setup({
      business: { submittedAt: new Date('2026-12-07T00:00:00Z') },
    }).service.get(authFor('TR'));
    expect(view).toMatchObject({
      status: 'DRAFT',
      taxIdLast4: '7890',
      submittedAt: '2026-12-07T00:00:00.000Z',
    });
    expect(JSON.stringify(view)).not.toContain('1234567890');
  });

  it('geçerli VKN kaydedilir (taslak), boş alanlar null', async () => {
    const { service, db, audit } = setup();
    await service.save(authFor('TR'), company, meta);
    const call = db.businessProfile.upsert.mock.calls[0] as unknown as [
      { create: Record<string, unknown> },
    ];
    expect(call[0].create).toMatchObject({
      userId: USER_ID,
      taxIdType: 'VKN',
      taxIdHash: pii.hash('TR', 'taxId', 'VKN:1234567890'),
      status: 'DRAFT',
      taxOffice: null,
      invoiceEmail: null,
    });
    expect(audit.record).toHaveBeenCalled();
  });

  it('isteğe bağlı alanlar yazılır; reddedilen başvuru düzeltilebilir', async () => {
    const { service, db } = setup({ business: { status: 'REJECTED' } });
    await service.save(
      authFor('TR'),
      {
        ...company,
        taxOffice: 'Kadıköy',
        vatNumber: 'X',
        district: 'Moda',
        postalCode: '34710',
        invoiceEmail: 'f@x.com',
      },
      meta,
    );
    const call = db.businessProfile.upsert.mock.calls[0] as unknown as [
      { update: Record<string, unknown> },
    ];
    expect(call[0].update).toMatchObject({
      taxOffice: 'Kadıköy',
      postalCode: '34710',
      status: 'DRAFT',
    });
  });

  it('kilitli, geçersiz, market dışı tür, kimlik uyuşmazlığı ve kullanılan vergi no', async () => {
    const auth = authFor('TR');
    expect(
      (
        await rejection(
          setup({ business: { status: 'PENDING' } }).service.save(auth, company, meta),
        )
      ).key,
    ).toBe('kyc.errors.businessLocked');
    const { service } = setup();
    expect(
      (await rejection(service.save(auth, { ...company, taxId: '1234567891' }, meta))).key,
    ).toBe('kyc.errors.invalidTaxId');
    expect(
      (
        await rejection(
          service.save(auth, { ...company, taxIdType: 'EIK', taxId: '121775454' }, meta),
        )
      ).key,
    ).toBe('kyc.errors.invalidTaxId');
    expect(
      (
        await rejection(
          service.save(auth, { ...company, taxIdType: 'TCKN', taxId: '12345678950' }, meta),
        )
      ).key,
    ).toBe('kyc.errors.taxIdMismatch');
    await expect(
      service.save(auth, { ...company, taxIdType: 'TCKN', taxId: '10000000146' }, meta),
    ).resolves.toBeDefined();
    expect(
      (await rejection(setup({ owner: { userId: OTHER_ID } }).service.save(auth, company, meta)))
        .key,
    ).toBe('kyc.errors.taxIdInUse');
    await expect(
      setup({ owner: { userId: USER_ID } }).service.save(auth, company, meta),
    ).resolves.toBeDefined();
  });

  it('kullanıcı yok 401, kimlik doğrulanmamış 403', async () => {
    expect(
      (await rejection(setup({ user: null }).service.save(authFor('TR'), company, meta))).key,
    ).toBe('common.errors.unauthorized');
    expect(
      (
        await rejection(
          setup({ user: { identityVerifiedAt: null } }).service.save(authFor('TR'), company, meta),
        )
      ).key,
    ).toBe('kyc.errors.identityRequired');
  });
});

describe('BusinessService belge ve gönderim', () => {
  it('yükleme adresi kullanıcının önekinde, uzantı türe göre', async () => {
    const { service, storage } = setup({ business: {} });
    await service.createDocumentUpload(authFor('TR'), 'image/png', 1000);
    const [key, type, size] = storage.createUpload.mock.calls[0] as unknown as [
      string,
      string,
      number,
    ];
    expect(key.startsWith(PREFIX) && key.endsWith('.png')).toBe(true);
    expect([type, size]).toEqual(['image/png', 1000]);
  });

  it('kayıt yoksa 409, boyut/tür geçersizse 400', async () => {
    expect(
      (await rejection(setup().service.createDocumentUpload(authFor('TR'), 'application/pdf', 1)))
        .key,
    ).toBe('kyc.errors.businessMissing');
    const { service } = setup({ business: {} });
    const tooBig = await rejection(
      service.createDocumentUpload(authFor('TR'), 'application/pdf', 10 * 1024 * 1024 + 1),
    );
    expect(tooBig.key).toBe('kyc.errors.invalidDocument');
    expect(tooBig.details.values).toEqual({ megabytes: 10 });
    expect(
      (await rejection(service.createDocumentUpload(authFor('TR'), 'text/html' as never, 1))).key,
    ).toBe('kyc.errors.invalidDocument');
  });

  it('manuel incelemede PENDING olur; tekrar eden anahtarlar tekilleşir', async () => {
    const key = `${PREFIX}a.pdf`;
    const { service, db } = setup({
      business: {},
      objects: { [key]: { contentType: 'application/pdf', size: 10 } },
    });
    const view = await service.submit(authFor('TR'), [key, key], meta);
    expect(view).toMatchObject({ status: 'PENDING', documentCount: 1 });
    expect(db.businessProfile.update).toHaveBeenCalledWith({
      where: { userId: USER_ID },
      data: expect.objectContaining({ status: 'PENDING', reviewedAt: null, documentKeys: [key] }),
    });
  });

  it('otomatik incelemede APPROVED ve seviye yeniden hesaplanır', async () => {
    const key = `${PREFIX}a.png`;
    const { service, db } = setup({
      mode: 'auto',
      business: {},
      objects: { [key]: { contentType: 'image/png', size: 10 } },
    });
    await expect(service.submit(authFor('TR'), [key], meta)).resolves.toMatchObject({
      status: 'APPROVED',
    });
    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: USER_ID },
      data: { kycLevel: 3, type: 'BUSINESS' },
    });
  });

  it('başka önek, alt klasör, yüklenmemiş veya geçersiz nesne reddedilir', async () => {
    const big = `${PREFIX}big.pdf`;
    const html = `${PREFIX}x.pdf`;
    const { service } = setup({
      business: {},
      objects: {
        [big]: { contentType: 'application/pdf', size: 11 * 1024 * 1024 },
        [html]: { contentType: 'text/html', size: 1 },
      },
    });
    const auth = authFor('TR');
    for (const key of [
      `kyc/business/tr/${OTHER_ID}/a.pdf`,
      `${PREFIX}sub/a.pdf`,
      `${PREFIX}missing.pdf`,
    ]) {
      expect((await rejection(service.submit(auth, [key], meta))).key).toBe(
        'kyc.errors.documentMissing',
      );
    }
    expect((await rejection(service.submit(auth, [big], meta))).key).toBe(
      'kyc.errors.invalidDocument',
    );
    expect((await rejection(service.submit(auth, [html], meta))).key).toBe(
      'kyc.errors.invalidDocument',
    );
    expect(
      (
        await rejection(
          setup({ business: { status: 'APPROVED' } }).service.submit(auth, [big], meta),
        )
      ).key,
    ).toBe('kyc.errors.businessLocked');
  });
});
