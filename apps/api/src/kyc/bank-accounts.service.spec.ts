import { authFor, meta, OTHER_ID, rejection, USER_ID } from '../../test/kyc-helpers.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { testEnv } from '../test-env.js';
import { BankAccountsService, maskIban, normalizeIban } from './bank-accounts.service.js';
import { DevIbanVerifier } from './providers.js';

const env = testEnv();
const pii = new PiiCrypto(env);
const TR_IBAN = 'TR330006100519786457841326';
const ACCOUNT_ID = '0193a5b2-7c1e-7f00-8a00-00000000000a';

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: ACCOUNT_ID,
    country: 'TR',
    last4: '1326',
    ibanEnc: pii.encrypt('TR', TR_IBAN),
    holderNameEnc: pii.encrypt('TR', 'Ayşe Yılmaz'),
    isDefault: true,
    verifiedAt: new Date(),
    createdAt: new Date('2026-12-07T10:00:00Z'),
    ...overrides,
  };
}

function fakeDb(user: unknown, ibanOwner: unknown = null) {
  const db = {
    user: {
      findUnique: vi.fn(async () => user),
      findUniqueOrThrow: vi.fn(async () => ({
        phoneVerifiedAt: new Date(),
        identityVerifiedAt: new Date(),
        business: null,
        _count: { bankAccounts: 1 },
      })),
      update: vi.fn(async () => ({})),
    },
    bankAccount: {
      findMany: vi.fn(async () => [row()]),
      findFirst: vi.fn(async (): Promise<unknown> => ibanOwner),
      count: vi.fn(async () => 0),
      create: vi.fn(async () => row()),
      update: vi.fn(async () => ({})),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
  };
  return db;
}

function setup(
  options: {
    user?: Record<string, unknown> | null;
    owner?: unknown;
    ownerMarket?: 'TR' | 'BG';
    verifier?: boolean;
  } = {},
) {
  const user =
    options.user === null
      ? null
      : {
          id: USER_ID,
          status: 'ACTIVE',
          identityVerifiedAt: new Date(),
          legalNameEnc: pii.encrypt('TR', 'Ayşe Yılmaz'),
          business: null,
          ...options.user,
        };
  const ownerMarket = options.ownerMarket ?? 'TR';
  const dbs = {
    TR: fakeDb(user, ownerMarket === 'TR' ? (options.owner ?? null) : null),
    BG: fakeDb(null, ownerMarket === 'BG' ? (options.owner ?? null) : null),
  };
  const databases = { db: (m: 'TR' | 'BG') => dbs[m], marketsStartingWith: () => ['TR', 'BG'] };
  const verifier = new DevIbanVerifier();
  if (options.verifier === false) vi.spyOn(verifier, 'matches').mockResolvedValue(false);
  const audit = { record: vi.fn(async () => undefined) };
  const service = new BankAccountsService(databases as never, pii, verifier, audit as never);
  return { service, dbs, audit };
}

describe('IBAN yardımcıları', () => {
  it('normalizeIban boşlukları atar, ülkeyi çıkarır; geçersizde undefined', () => {
    expect(normalizeIban('tr33 0006 1005 1978 6457 8413 26')).toEqual({
      iban: TR_IBAN,
      country: 'TR',
    });
    expect(normalizeIban('TR330006100519786457841327')).toBeUndefined();
    expect(normalizeIban('')).toBeUndefined();
  });
  it('maskIban yalnızca ülke ve son 4 haneyi gösterir', () => {
    expect(maskIban('BG', '5678')).toBe('BG** **** 5678');
  });
});

describe('BankAccountsService.add', () => {
  const input = { iban: TR_IBAN, holderName: 'yılmaz ayşe' };

  it('ad eşleşirse şifreli kaydeder, ilk hesap varsayılan olur', async () => {
    const { service, dbs, audit } = setup();
    const view = await service.add(authFor('TR'), input, meta);
    expect(view).toMatchObject({
      id: `tr_${ACCOUNT_ID}`,
      ibanMasked: 'TR** **** 1326',
      isDefault: true,
    });
    const data = (
      dbs.TR.bankAccount.create.mock.calls[0] as unknown as [{ data: Record<string, unknown> }]
    )[0].data;
    expect(data).toMatchObject({ country: 'TR', last4: '1326', isDefault: true });
    expect(data.ibanHash).toBe(pii.hash('TR', 'iban', TR_IBAN));
    expect(pii.decrypt('TR', data.ibanEnc as string)).toBe(TR_IBAN);
    expect(dbs.TR.user.update).toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalled();
  });

  it('ikinci hesap varsayılan olmaz', async () => {
    const { service, dbs } = setup();
    dbs.TR.bankAccount.count.mockResolvedValue(1);
    await service.add(authFor('TR'), input, meta);
    expect(dbs.TR.bankAccount.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ isDefault: false }),
    });
  });

  it('onaylı kurumsal hesapta şirket unvanıyla da eklenir', async () => {
    const { service } = setup({
      user: { business: { status: 'APPROVED', legalName: 'Yılmaz Ticaret Ltd. Şti.' } },
    });
    await expect(
      service.add(authFor('TR'), { iban: TR_IBAN, holderName: 'YILMAZ TICARET LTD STI' }, meta),
    ).resolves.toBeDefined();
    const pending = setup({
      user: { business: { status: 'PENDING', legalName: 'Yılmaz Ticaret' } },
    });
    expect(
      (
        await rejection(
          pending.service.add(authFor('TR'), { iban: TR_IBAN, holderName: 'Yılmaz Ticaret' }, meta),
        )
      ).key,
    ).toBe('kyc.errors.ibanNameMismatch');
  });

  it('kullanıcı yok 401, kimlik yok 403', async () => {
    expect(
      (await rejection(setup({ user: null }).service.add(authFor('TR'), input, meta))).key,
    ).toBe('common.errors.unauthorized');
    expect(
      (
        await rejection(
          setup({ user: { identityVerifiedAt: null } }).service.add(authFor('TR'), input, meta),
        )
      ).key,
    ).toBe('kyc.errors.identityRequired');
  });

  it('geçersiz veya başka ülkenin IBAN’ı 400 (ülke kodu mesajda)', async () => {
    const { service } = setup();
    const error = await rejection(
      service.add(authFor('TR'), { ...input, iban: 'BG80BNBG96611020345678' }, meta),
    );
    expect(error.key).toBe('kyc.errors.invalidIban');
    expect(error.details.values).toEqual({ country: 'TR' });
    expect(
      (await rejection(service.add(authFor('TR'), { ...input, iban: 'TR00' }, meta))).key,
    ).toBe('kyc.errors.invalidIban');
  });

  it('aynı hesapta 409 ibanExists, başka hesapta veya başka markette 409 ibanInUse', async () => {
    const own = setup({ owner: { userId: USER_ID } });
    expect((await rejection(own.service.add(authFor('TR'), input, meta))).key).toBe(
      'kyc.errors.ibanExists',
    );
    const other = setup({ owner: { userId: OTHER_ID } });
    expect((await rejection(other.service.add(authFor('TR'), input, meta))).key).toBe(
      'kyc.errors.ibanInUse',
    );
    const otherMarket = setup({ owner: { userId: USER_ID }, ownerMarket: 'BG' });
    expect((await rejection(otherMarket.service.add(authFor('TR'), input, meta))).key).toBe(
      'kyc.errors.ibanInUse',
    );
  });

  it('IBAN sahibinin adı kimlikteki ad-soyadla uyuşmazsa 422, kayıt yazılmaz', async () => {
    const { service, dbs } = setup();
    for (const holderName of ['Mehmet Demir', 'Ayşe', 'Ayşe Yılmaz Demir']) {
      expect(
        (await rejection(service.add(authFor('TR'), { ...input, holderName }, meta))).key,
      ).toBe('kyc.errors.ibanNameMismatch');
    }
    expect(dbs.TR.bankAccount.create).not.toHaveBeenCalled();
    // Kimliği doğrulanmamış kullanıcı IBAN ekleyemez.
    const unverified = setup({ user: { identityVerifiedAt: null } });
    expect((await rejection(unverified.service.add(authFor('TR'), input, meta))).getStatus()).toBe(
      403,
    );
  });

  it('eşzamanlı ekleme yarışında tekil dizin ihlali 409 olur', async () => {
    for (const [winner, key] of [
      [OTHER_ID, 'kyc.errors.ibanInUse'],
      [USER_ID, 'kyc.errors.ibanExists'],
    ] as const) {
      const { service, dbs } = setup();
      dbs.TR.bankAccount.create.mockRejectedValueOnce({ code: 'P2002' });
      // Ön denetimde (iki market) yok, ihlalden sonra kazanan kayıt görünür.
      dbs.TR.bankAccount.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ userId: winner });
      expect((await rejection(service.add(authFor('TR'), input, meta))).key).toBe(key);
    }
    const { service, dbs } = setup();
    dbs.TR.bankAccount.create.mockRejectedValueOnce(new Error('db down'));
    await expect(service.add(authFor('TR'), input, meta)).rejects.toThrow('db down');
  });

  it('banka sahiplik doğrulaması başarısızsa 422', async () => {
    const { service, dbs } = setup({ verifier: false });
    expect((await rejection(service.add(authFor('TR'), input, meta))).key).toBe(
      'kyc.errors.ibanOwnershipFailed',
    );
    expect(dbs.TR.bankAccount.create).not.toHaveBeenCalled();
  });
});

describe('BankAccountsService.list / remove', () => {
  it('listede tam IBAN yok', async () => {
    const { service } = setup();
    const list = await service.list(authFor('TR'));
    expect(list).toEqual([
      {
        id: `tr_${ACCOUNT_ID}`,
        country: 'TR',
        ibanMasked: 'TR** **** 1326',
        last4: '1326',
        holderName: 'Ayşe Yılmaz',
        isDefault: true,
        verified: true,
        createdAt: '2026-12-07T10:00:00.000Z',
      },
    ]);
  });

  it('varsayılan hesap silinince sıradaki varsayılan olur', async () => {
    const { service, dbs, audit } = setup();
    const next = row({ id: '0193a5b2-7c1e-7f00-8a00-00000000000b', isDefault: false });
    dbs.TR.bankAccount.findFirst.mockResolvedValueOnce(row()).mockResolvedValueOnce(next);
    await service.remove(authFor('TR'), `tr_${ACCOUNT_ID}`, meta);
    expect(dbs.TR.bankAccount.update).toHaveBeenNthCalledWith(1, {
      where: { id: ACCOUNT_ID },
      data: { deletedAt: expect.any(Date), isDefault: false },
    });
    expect(dbs.TR.bankAccount.update).toHaveBeenNthCalledWith(2, {
      where: { id: next.id },
      data: { isDefault: true },
    });
    expect(audit.record).toHaveBeenCalled();
  });

  it('varsayılan olmayan hesap silinince başka hesap değişmez; son hesap da silinebilir', async () => {
    const { service, dbs } = setup();
    dbs.TR.bankAccount.findFirst.mockResolvedValueOnce(row({ isDefault: false }));
    await service.remove(authFor('TR'), `tr_${ACCOUNT_ID}`, meta);
    expect(dbs.TR.bankAccount.update).toHaveBeenCalledTimes(1);

    const last = setup();
    last.dbs.TR.bankAccount.findFirst.mockResolvedValueOnce(row()).mockResolvedValueOnce(null);
    await last.service.remove(authFor('TR'), `tr_${ACCOUNT_ID}`, meta);
    expect(last.dbs.TR.bankAccount.update).toHaveBeenCalledTimes(1);
  });

  it('geçersiz, başka markette veya bulunamayan kimlik 404', async () => {
    const { service } = setup();
    for (const id of ['x', `bg_${ACCOUNT_ID}`, `tr_${ACCOUNT_ID}`]) {
      expect((await rejection(service.remove(authFor('TR'), id, meta))).key).toBe(
        'kyc.errors.bankAccountNotFound',
      );
    }
  });
});
