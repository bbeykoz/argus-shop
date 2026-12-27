import type { Market } from '@argus/types';
import { AppException } from '../common/app.exception.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { testEnv } from '../test-env.js';
import { AuthService, type LoginResult } from './auth.service.js';
import { TokenService } from './token.service.js';

const env = testEnv();
const pii = new PiiCrypto(env);
const tokens = new TokenService(env);
const meta = { ip: '203.0.113.7', userAgent: 'vitest' };
const trCtx = { market: 'TR', locale: 'tr' } as const;
const USER_ID = '0193a5b2-7c1e-7f00-8a00-0123456789ab';
const SESSION_ID = '0193a5b2-7c1e-7f00-8a00-ba9876543210';
const auth = {
  userId: USER_ID,
  publicId: `tr_${USER_ID}`,
  market: 'TR',
  sessionId: SESSION_ID,
} as const;

function fakeDb() {
  const db = {
    user: {
      findUnique: vi.fn(async (): Promise<unknown> => null),
      create: vi.fn(async () => ({ id: USER_ID })),
      update: vi.fn(async () => ({})),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    oneTimeToken: {
      findUnique: vi.fn(async (): Promise<unknown> => null),
      create: vi.fn(async () => ({})),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    session: {
      create: vi.fn(async () => ({ id: SESSION_ID })),
      findMany: vi.fn(async (): Promise<unknown[]> => []),
      findFirst: vi.fn(async (): Promise<unknown> => null),
      update: vi.fn(async () => ({})),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    refreshToken: {
      findUnique: vi.fn(async (): Promise<unknown> => null),
      create: vi.fn(async () => ({})),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    auditLog: { create: vi.fn(async () => ({})) },
    legalDocument: {
      upsert: vi.fn(async () => ({ id: 'doc' })),
      findFirst: vi.fn(async () => null),
      findMany: vi.fn(async () => []),
    },
    consent: { create: vi.fn(async () => ({})) },
    $transaction: vi.fn(async (arg: unknown): Promise<unknown> =>
      typeof arg === 'function'
        ? (arg as (tx: unknown) => unknown)(db)
        : Promise.all(arg as unknown[]),
    ),
  };
  return db;
}

function setup() {
  const dbs = { TR: fakeDb(), BG: fakeDb() };
  const databases = {
    db: (m: Market) => dbs[m],
    marketsStartingWith: (m: Market) => (m === 'TR' ? ['TR', 'BG'] : ['BG', 'TR']),
  };
  const passwords = {
    hash: vi.fn(async (p: string) => `hash:${p}`),
    verify: vi.fn(async (h: string, p: string) => h === `hash:${p}`),
    verifyDummy: vi.fn(async () => false as const),
    needsRehash: vi.fn(() => false),
  };
  const loginGuard = {
    assertAllowed: vi.fn(async () => undefined),
    recordFailure: vi.fn(async () => false),
    recordSuccess: vi.fn(async () => undefined),
    clearAccount: vi.fn(async () => undefined),
  };
  const revocations = { revoke: vi.fn(async () => undefined) };
  const audit = { record: vi.fn(async () => undefined) };
  const mail = { sendInBackground: vi.fn() };
  const mfaChallenges = {
    create: vi.fn(async () => 'tr.mfa-token'),
    attempt: vi.fn(async (): Promise<unknown> => undefined),
    finish: vi.fn(async () => undefined),
  };
  const totp = { verifySecondFactor: vi.fn(async (): Promise<unknown> => false) };
  const loginAlert = { isNewDevice: vi.fn(async () => false) };
  const notifications = { notifySafely: vi.fn(async () => undefined) };
  const service = new AuthService(
    databases as never,
    pii,
    passwords as never,
    tokens,
    loginGuard as never,
    revocations as never,
    audit as never,
    mail as never,
    mfaChallenges as never,
    totp as never,
    loginAlert as never,
    env,
    notifications as never,
  );
  return {
    service,
    notifications,
    dbs,
    passwords,
    loginGuard,
    revocations,
    audit,
    mail,
    mfaChallenges,
    totp,
    loginAlert,
  };
}

function user(market: Market, overrides: Record<string, unknown> = {}) {
  return {
    id: USER_ID,
    market,
    locale: market === 'TR' ? 'tr' : 'bg',
    emailHash: pii.hash(market, 'email', 'ali@example.com'),
    emailEnc: pii.encrypt(market, 'ali@example.com'),
    emailVerifiedAt: new Date('2026-12-01'),
    passwordHash: 'hash:dogru-parola-123',
    status: 'ACTIVE',
    profile: { displayName: 'Ali' },
    ...overrides,
  };
}

async function rejection(promise: Promise<unknown>): Promise<AppException> {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(AppException);
  return error as AppException;
}

const future = () => new Date(Date.now() + 60_000);
const past = () => new Date(Date.now() - 60_000);

describe('AuthService.externalLogin', () => {
  it('oturumu açar ama ikinci adım yapılmış saymaz', async () => {
    const { service, dbs, audit } = setup();
    const result = (await service.externalLogin(
      'BG',
      user('BG') as never,
      meta,
      'telefon',
    )) as LoginResult;
    expect(result.user).toEqual({ id: `bg_${USER_ID}`, market: 'BG', locale: 'bg' });
    expect(dbs.BG.session.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ secondFactorAt: null, deviceName: 'telefon' }),
    });
    expect(audit.record).toHaveBeenCalledWith(
      dbs.BG,
      'BG',
      expect.objectContaining({ metadata: { method: 'social', newDevice: false } }),
    );
  });

  it('iki adımlı doğrulama açıksa kod ister; kapalı hesabı almaz', async () => {
    const { service, dbs } = setup();
    await expect(
      service.externalLogin('TR', user('TR', { totpEnabledAt: past() }) as never, meta, undefined),
    ).resolves.toMatchObject({ mfaRequired: true, mfaToken: 'tr.mfa-token' });
    expect(dbs.TR.session.create).not.toHaveBeenCalled();
    const error = await rejection(
      service.externalLogin('TR', user('TR', { status: 'DELETED' }) as never, meta, undefined),
    );
    expect(error.key).toBe('auth.errors.accountSuspended');
  });
});

describe('AuthService.checkPassword', () => {
  it('sosyal hesap bağlanırken doğrulanmamış e-postayı kabul eder, yanlış parolayı etmez', async () => {
    const { service, dbs, loginGuard } = setup();
    dbs.TR.user.findUnique.mockResolvedValue(user('TR', { emailVerifiedAt: null }));
    const input = { email: 'ali@example.com', password: 'dogru-parola-123' };
    await expect(service.checkPassword(input, trCtx, meta)).resolves.toMatchObject({
      market: 'TR',
    });
    expect(loginGuard.recordSuccess).toHaveBeenCalledOnce();
    const error = await rejection(
      service.checkPassword({ ...input, password: 'yanlis-parola' }, trCtx, meta),
    );
    expect(error.key).toBe('auth.errors.invalidCredentials');
    expect(loginGuard.recordFailure).toHaveBeenCalledOnce();
  });
});

describe('AuthService.register', () => {
  const input = { email: ' Ali@Example.com ', password: 'dogru-parola-123', displayName: 'Ali' };

  it('pazarlama izni verildiyse üçüncü rıza kaydı', async () => {
    const { service, dbs } = setup();
    await service.register(
      { ...input, marketingOptIn: true },
      { market: 'TR', locale: 'tr' },
      meta,
    );
    expect(dbs.TR.consent.create).toHaveBeenCalledTimes(3);
  });

  it('yeni kullanıcıyı isteğin marketinde, şifreli e-postayla oluşturur ve doğrulama gönderir', async () => {
    const { service, dbs, mail, audit } = setup();
    await service.register(input, { market: 'BG', locale: 'tr' }, meta);

    const data = (
      dbs.BG.user.create.mock.calls[0] as unknown as [{ data: Record<string, unknown> }]
    )[0].data;
    expect(data).toMatchObject({
      market: 'BG',
      locale: 'tr',
      emailHash: pii.hash('BG', 'email', 'ali@example.com'),
      passwordHash: 'hash:dogru-parola-123',
      profile: { create: { displayName: 'Ali' } },
    });
    expect(pii.decrypt('BG', data.emailEnc as string)).toBe('ali@example.com');
    expect(dbs.TR.user.create).not.toHaveBeenCalled();
    // Koşullar ve aydınlatma metni; pazarlama izni verilmedi.
    expect(dbs.BG.consent.create).toHaveBeenCalledTimes(2);
    expect(dbs.BG.legalDocument.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { type_version_locale: { type: 'TERMS', version: '2026-12-07', locale: 'tr' } },
      }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      dbs.BG,
      'BG',
      expect.objectContaining({ action: 'auth.register' }),
    );

    const sent = mail.sendInBackground.mock.calls[0]![0] as {
      to: string;
      subject: string;
      text: string;
    };
    expect(sent.to).toBe('ali@example.com');
    expect(sent.subject).toBe('E-posta adresinizi doğrulayın');
    expect(sent.text).toMatch(
      /http:\/\/bg\.localhost:3000\/tr\/e-posta-dogrula#token=bg\.[\w-]{43}/,
    );
  });

  it('başka markette kayıtlı e-postada hesap oluşturmaz, sahibine bilgi verir', async () => {
    const { service, dbs, mail, audit, passwords } = setup();
    dbs.BG.user.findUnique.mockResolvedValueOnce(user('BG'));
    await expect(service.register(input, trCtx, meta)).resolves.toBeUndefined();
    expect(passwords.hash).toHaveBeenCalledOnce();
    expect(dbs.TR.user.create).not.toHaveBeenCalled();
    expect(dbs.BG.user.create).not.toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(
      dbs.BG,
      'BG',
      expect.objectContaining({ action: 'auth.register_existing' }),
    );
    const sent = mail.sendInBackground.mock.calls[0]![0] as { subject: string; text: string };
    expect(sent.subject).toBe('Вече имате профил в Argus');
    expect(sent.text).toContain('http://bg.localhost:3000/bg/zabravena-parola');
  });

  it('eşzamanlı kayıtta benzersizlik hatasını yutar, diğer hataları iletir', async () => {
    const { service, dbs, mail } = setup();
    dbs.TR.$transaction.mockRejectedValueOnce(
      Object.assign(new Error('unique'), { code: 'P2002' }),
    );
    await expect(service.register(input, trCtx, meta)).resolves.toBeUndefined();
    expect(mail.sendInBackground).not.toHaveBeenCalled();
    dbs.TR.$transaction.mockRejectedValueOnce(new Error('db down'));
    await expect(service.register(input, trCtx, meta)).rejects.toThrow('db down');
  });

  it('silinmiş hesabı var saymaz', async () => {
    const { service, dbs } = setup();
    dbs.TR.user.findUnique.mockResolvedValueOnce(user('TR', { status: 'DELETED' }));
    await service.register(input, trCtx, meta);
    expect(dbs.TR.user.create).toHaveBeenCalledOnce();
  });
});

describe('AuthService.verifyEmail', () => {
  it('geçerli tokenla e-postayı doğrular ve tokenı tüketir', async () => {
    const { service, dbs } = setup();
    const { token } = tokens.newOpaqueToken('TR');
    dbs.TR.oneTimeToken.findUnique.mockResolvedValueOnce({
      id: 't1',
      userId: USER_ID,
      purpose: 'EMAIL_VERIFY',
      usedAt: null,
      expiresAt: future(),
    });
    await service.verifyEmail(token, meta);
    expect(dbs.TR.oneTimeToken.updateMany).toHaveBeenCalledWith({
      where: { id: 't1', usedAt: null },
      data: { usedAt: expect.any(Date) },
    });
    expect(dbs.TR.user.updateMany).toHaveBeenCalledWith({
      where: { id: USER_ID, emailVerifiedAt: null },
      data: { emailVerifiedAt: expect.any(Date) },
    });
  });

  it.each([
    ['biçim hatalı', undefined],
    ['bulunamadı', null],
    ['yanlış amaç', { purpose: 'PASSWORD_RESET', usedAt: null, expiresAt: future() }],
    ['kullanılmış', { purpose: 'EMAIL_VERIFY', usedAt: new Date(), expiresAt: future() }],
    ['süresi dolmuş', { purpose: 'EMAIL_VERIFY', usedAt: null, expiresAt: past() }],
  ])('geçersiz bağlantı: %s', async (_name, record) => {
    const { service, dbs } = setup();
    if (record !== undefined) dbs.TR.oneTimeToken.findUnique.mockResolvedValueOnce(record);
    const token = record === undefined ? 'bozuk' : tokens.newOpaqueToken('TR').token;
    const error = await rejection(service.verifyEmail(token, meta));
    expect(error.key).toBe('auth.errors.invalidLink');
    expect(dbs.TR.user.updateMany).not.toHaveBeenCalled();
  });

  it('eşzamanlı kullanımda ikinci istek reddedilir', async () => {
    const { service, dbs } = setup();
    dbs.TR.oneTimeToken.findUnique.mockResolvedValueOnce({
      id: 't1',
      userId: USER_ID,
      purpose: 'EMAIL_VERIFY',
      usedAt: null,
      expiresAt: future(),
    });
    dbs.TR.oneTimeToken.updateMany.mockResolvedValueOnce({ count: 0 });
    await rejection(service.verifyEmail(tokens.newOpaqueToken('TR').token, meta));
    expect(dbs.TR.user.updateMany).not.toHaveBeenCalled();
  });
});

describe('AuthService.resendVerification', () => {
  it('yalnızca doğrulanmamış etkin hesaba yeni bağlantı gönderir', async () => {
    const { service, dbs, mail } = setup();
    await service.resendVerification('ali@example.com', trCtx);
    dbs.TR.user.findUnique.mockResolvedValueOnce(user('TR'));
    await service.resendVerification('ali@example.com', trCtx);
    expect(mail.sendInBackground).not.toHaveBeenCalled();

    dbs.TR.user.findUnique.mockResolvedValueOnce(user('TR', { emailVerifiedAt: null }));
    await service.resendVerification('ali@example.com', trCtx);
    expect(dbs.TR.oneTimeToken.updateMany).toHaveBeenCalledOnce();
    expect(dbs.TR.oneTimeToken.create).toHaveBeenCalledOnce();
    expect(mail.sendInBackground).toHaveBeenCalledOnce();
  });
});

describe('AuthService.login', () => {
  const input = { email: 'ali@example.com', password: 'dogru-parola-123', deviceName: 'iPhone' };

  it('başarılı girişte oturum ve token çifti oluşturur', async () => {
    const { service, dbs, loginGuard, audit } = setup();
    dbs.TR.user.findUnique.mockResolvedValueOnce(user('TR'));
    const result = (await service.login(
      input,
      { market: 'BG', locale: 'bg' },
      meta,
    )) as LoginResult;

    expect(result.user).toEqual({ id: `tr_${USER_ID}`, market: 'TR', locale: 'tr' });
    expect(result.tokenType).toBe('Bearer');
    expect(result.refreshToken).toMatch(/^tr\./);
    await expect(tokens.verifyAccess(result.accessToken)).resolves.toMatchObject({
      userId: USER_ID,
      market: 'TR',
      sessionId: SESSION_ID,
    });
    const session = (
      dbs.TR.session.create.mock.calls[0] as unknown as [{ data: Record<string, unknown> }]
    )[0].data;
    expect(session).toMatchObject({ userId: USER_ID, deviceName: 'iPhone', userAgent: 'vitest' });
    // Parolayla açılan oturum ikinci adımlı sayılmaz (personel uçları için gerekir).
    expect(session.secondFactorAt).toBeNull();
    expect(session.ipHash).toBe(pii.hash('TR', 'ip', meta.ip));
    expect(loginGuard.recordSuccess).toHaveBeenCalledWith(input.email, meta.ip);
    expect(audit.record).toHaveBeenCalledWith(
      dbs.TR,
      'TR',
      expect.objectContaining({ action: 'auth.login' }),
    );
  });

  it('eski parametreli özeti yeniden özetler', async () => {
    const { service, dbs, passwords } = setup();
    dbs.TR.user.findUnique.mockResolvedValueOnce(user('TR'));
    passwords.needsRehash.mockReturnValueOnce(true);
    await service.login(input, trCtx, meta);
    expect(dbs.TR.user.update).toHaveBeenCalledWith({
      where: { id: USER_ID },
      data: { passwordHash: 'hash:dogru-parola-123' },
    });
  });

  it('bilinmeyen e-postada sahte doğrulama yapar ve aynı hatayı verir', async () => {
    const { service, passwords, loginGuard, audit } = setup();
    const error = await rejection(service.login(input, trCtx, meta));
    expect(error.key).toBe('auth.errors.invalidCredentials');
    expect(error.getStatus()).toBe(401);
    expect(passwords.verifyDummy).toHaveBeenCalledOnce();
    expect(loginGuard.recordFailure).toHaveBeenCalledOnce();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('yanlış parolada sayar ve denetim kaydı yazar; kilitlenirse bunu kaydeder', async () => {
    const { service, dbs, loginGuard, audit } = setup();
    dbs.TR.user.findUnique.mockResolvedValue(user('TR'));
    const error = await rejection(service.login({ ...input, password: 'yanlis' }, trCtx, meta));
    expect(error.key).toBe('auth.errors.invalidCredentials');
    expect(audit.record).toHaveBeenLastCalledWith(
      dbs.TR,
      'TR',
      expect.objectContaining({ action: 'auth.login_failed' }),
    );
    loginGuard.recordFailure.mockResolvedValueOnce(true);
    await rejection(service.login({ ...input, password: 'yanlis' }, trCtx, meta));
    expect(audit.record).toHaveBeenLastCalledWith(
      dbs.TR,
      'TR',
      expect.objectContaining({ action: 'auth.login_blocked' }),
    );
    expect(dbs.TR.session.create).not.toHaveBeenCalled();
  });

  it('kilitliyse parolaya hiç bakmaz', async () => {
    const { service, loginGuard, passwords } = setup();
    loginGuard.assertAllowed.mockRejectedValueOnce(new AppException('auth.errors.locked', 429));
    await rejection(service.login(input, trCtx, meta));
    expect(passwords.verify).not.toHaveBeenCalled();
    expect(passwords.verifyDummy).not.toHaveBeenCalled();
  });

  it('giriş yapamayan durum veya doğrulanmamış hesap 403', async () => {
    const { service, dbs } = setup();
    // Askıya alınan ve kapatılan hesap sınırlı girer (ADR-0048); bilinmeyen durum girmez.
    dbs.TR.user.findUnique.mockResolvedValueOnce(user('TR', { status: 'UNKNOWN' as never }));
    expect((await rejection(service.login(input, trCtx, meta))).key).toBe(
      'auth.errors.accountSuspended',
    );
    dbs.TR.user.findUnique.mockResolvedValueOnce(user('TR', { emailVerifiedAt: null }));
    expect((await rejection(service.login(input, trCtx, meta))).key).toBe(
      'auth.errors.emailNotVerified',
    );
    expect(dbs.TR.session.create).not.toHaveBeenCalled();
  });
});

describe('AuthService iki adımlı giriş', () => {
  const input = { email: 'ali@example.com', password: 'dogru-parola-123', deviceName: 'iPad' };
  const challenge = { market: 'TR', userId: USER_ID, deviceName: 'iPad' };

  it('TOTP açıksa token yerine MFA adımı döner', async () => {
    const { service, dbs, mfaChallenges } = setup();
    dbs.TR.user.findUnique.mockResolvedValueOnce(user('TR', { totpEnabledAt: new Date() }));
    await expect(service.login(input, trCtx, meta)).resolves.toEqual({
      mfaRequired: true,
      mfaToken: 'tr.mfa-token',
      methods: ['totp', 'recovery'],
      expiresIn: 300,
    });
    expect(mfaChallenges.create).toHaveBeenCalledWith('TR', USER_ID, 'iPad');
    expect(dbs.TR.session.create).not.toHaveBeenCalled();
  });

  it('doğru ikinci faktörle oturum açar; yedek kod kullanımı kaydedilir', async () => {
    const { service, dbs, mfaChallenges, totp, audit } = setup();
    mfaChallenges.attempt.mockResolvedValueOnce(challenge);
    dbs.TR.user.findUnique.mockResolvedValueOnce(user('TR', { totpEnabledAt: new Date() }));
    totp.verifySecondFactor.mockResolvedValueOnce('recovery');
    const result = await service.completeMfa('tr.mfa-token', 'abcde-23456', meta);
    expect(result.refreshToken).toMatch(/^tr\./);
    expect(mfaChallenges.finish).toHaveBeenCalledWith('tr.mfa-token');
    const actions = audit.record.mock.calls.map(
      (c) => (c as unknown as [unknown, unknown, { action: string }])[2].action,
    );
    expect(actions).toEqual(['auth.recovery_code_used', 'auth.login']);
    expect(dbs.TR.session.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ deviceName: 'iPad', secondFactorAt: expect.any(Date) }),
      }),
    );
  });

  it('yanlış kodda 401 ve denetim kaydı; oturum yok', async () => {
    const { service, dbs, mfaChallenges, audit } = setup();
    mfaChallenges.attempt.mockResolvedValueOnce(challenge);
    dbs.TR.user.findUnique.mockResolvedValueOnce(user('TR', { totpEnabledAt: new Date() }));
    const error = await rejection(service.completeMfa('tr.mfa-token', '000000', meta));
    expect(error.key).toBe('auth.errors.mfaInvalid');
    expect(audit.record).toHaveBeenCalledWith(
      dbs.TR,
      'TR',
      expect.objectContaining({ action: 'auth.mfa_failed' }),
    );
    expect(mfaChallenges.finish).not.toHaveBeenCalled();
    expect(dbs.TR.session.create).not.toHaveBeenCalled();
  });

  it('süresi dolmuş adım veya kapanmış hesap', async () => {
    const { service, dbs, mfaChallenges } = setup();
    expect((await rejection(service.completeMfa('x', '123456', meta))).key).toBe(
      'auth.errors.mfaExpired',
    );
    mfaChallenges.attempt.mockResolvedValueOnce(challenge);
    dbs.TR.user.findUnique.mockResolvedValueOnce(
      user('TR', { status: 'DELETED', totpEnabledAt: new Date() }),
    );
    expect((await rejection(service.completeMfa('tr.x', '123456', meta))).key).toBe(
      'auth.errors.mfaExpired',
    );
  });
});

describe('AuthService yeni cihaz uyarısı', () => {
  it('yeni cihazdan girişte kullanıcının dilinde e-posta gönderir', async () => {
    const { service, dbs, loginAlert, mail, notifications } = setup();
    dbs.BG.user.findUnique.mockResolvedValueOnce(user('BG'));
    loginAlert.isNewDevice.mockResolvedValueOnce(true);
    await service.login({ email: 'ali@example.com', password: 'dogru-parola-123' }, trCtx, meta);
    const sent = mail.sendInBackground.mock.calls[0]![0] as {
      to: string;
      subject: string;
      text: string;
    };
    expect(sent.to).toBe('ali@example.com');
    expect(sent.subject).toBe('Нов вход в профила ви');
    expect(sent.text).toContain('Устройство: vitest');
    expect(sent.text).toContain('http://bg.localhost:3000/bg/zabravena-parola');
    expect(notifications.notifySafely).toHaveBeenCalledWith(
      { market: 'BG', userId: USER_ID },
      expect.objectContaining({ type: 'newSignIn', data: { device: 'vitest' } }),
    );
  });

  it('bilinen cihazda e-posta göndermez', async () => {
    const { service, dbs, mail } = setup();
    dbs.TR.user.findUnique.mockResolvedValueOnce(user('TR'));
    await service.login({ email: 'ali@example.com', password: 'dogru-parola-123' }, trCtx, meta);
    expect(mail.sendInBackground).not.toHaveBeenCalled();
  });
});

describe('AuthService.refresh', () => {
  function stored(overrides: Record<string, unknown> = {}, session: Record<string, unknown> = {}) {
    return {
      id: 'rt1',
      usedAt: null,
      expiresAt: future(),
      session: {
        id: SESSION_ID,
        userId: USER_ID,
        revokedAt: null,
        expiresAt: future(),
        user: { status: 'ACTIVE' },
        ...session,
      },
      ...overrides,
    };
  }

  it('tokenı döndürür: eskisini kullanılmış işaretler, yenisini kaydeder', async () => {
    const { service, dbs } = setup();
    const { token } = tokens.newOpaqueToken('BG');
    dbs.BG.refreshToken.findUnique.mockResolvedValueOnce(stored());
    const pair = await service.refresh(token, meta);
    expect(pair.refreshToken).toMatch(/^bg\./);
    expect(pair.refreshToken).not.toBe(token);
    expect(dbs.BG.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { id: 'rt1', usedAt: null },
      data: { usedAt: expect.any(Date) },
    });
    expect(dbs.BG.refreshToken.create).toHaveBeenCalledOnce();
    expect(dbs.BG.session.update).toHaveBeenCalledOnce();
  });

  it('kullanılmış token tekrar gelirse oturumu iptal eder', async () => {
    const { service, dbs, revocations, audit } = setup();
    dbs.TR.refreshToken.findUnique.mockResolvedValueOnce(stored({ usedAt: new Date() }));
    const error = await rejection(service.refresh(tokens.newOpaqueToken('TR').token, meta));
    expect(error.key).toBe('auth.errors.invalidSession');
    expect(dbs.TR.session.updateMany).toHaveBeenCalledWith({
      where: { id: { in: [SESSION_ID] }, revokedAt: null },
      data: { revokedAt: expect.any(Date), revokeReason: 'token_reuse' },
    });
    expect(revocations.revoke).toHaveBeenCalledWith([SESSION_ID]);
    expect(audit.record).toHaveBeenCalledWith(
      dbs.TR,
      'TR',
      expect.objectContaining({ action: 'auth.refresh_reuse' }),
    );
  });

  it('eşzamanlı ikinci kullanım da yeniden kullanım sayılır', async () => {
    const { service, dbs, revocations } = setup();
    dbs.TR.refreshToken.findUnique.mockResolvedValueOnce(stored());
    dbs.TR.refreshToken.updateMany.mockResolvedValueOnce({ count: 0 });
    await rejection(service.refresh(tokens.newOpaqueToken('TR').token, meta));
    expect(dbs.TR.refreshToken.create).not.toHaveBeenCalled();
    expect(revocations.revoke).toHaveBeenCalledWith([SESSION_ID]);
  });

  it.each([
    ['biçim hatalı', undefined],
    ['bulunamadı', null],
    ['oturum iptal', stored({}, { revokedAt: new Date() })],
    ['oturum süresi dolmuş', stored({}, { expiresAt: past() })],
    ['token süresi dolmuş', stored({ expiresAt: past() })],
  ])('geçersiz: %s', async (_name, record) => {
    const { service, dbs } = setup();
    if (record !== undefined) dbs.TR.refreshToken.findUnique.mockResolvedValueOnce(record);
    const token = record === undefined ? 'tr.kisa' : tokens.newOpaqueToken('TR').token;
    expect((await rejection(service.refresh(token, meta))).key).toBe('auth.errors.invalidSession');
    expect(dbs.TR.refreshToken.create).not.toHaveBeenCalled();
  });

  it('askıya alınmış kullanıcının oturumunu kapatır', async () => {
    const { service, dbs } = setup();
    dbs.TR.refreshToken.findUnique.mockResolvedValueOnce(
      stored({}, { user: { status: 'DELETED' } }),
    );
    await rejection(service.refresh(tokens.newOpaqueToken('TR').token, meta));
    expect(dbs.TR.session.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ revokeReason: 'account_status' }),
      }),
    );
  });
});

describe('AuthService oturum yönetimi', () => {
  it('çıkış geçerli oturumu iptal eder', async () => {
    const { service, dbs, revocations } = setup();
    await service.logout(auth, meta);
    expect(dbs.TR.session.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ revokeReason: 'manual' }) }),
    );
    expect(revocations.revoke).toHaveBeenCalledWith([SESSION_ID]);
  });

  it('tüm cihazlardan çıkış', async () => {
    const { service, dbs, revocations } = setup();
    dbs.TR.session.findMany.mockResolvedValueOnce([{ id: 'a' }, { id: 'b' }]);
    await service.logoutAll(auth, meta);
    expect(revocations.revoke).toHaveBeenCalledWith(['a', 'b']);
    dbs.TR.session.findMany.mockResolvedValueOnce([]);
    await service.logoutAll(auth, meta);
    expect(revocations.revoke).toHaveBeenCalledOnce();
  });

  it('oturumları genel kimlikle ve geçerli oturum işaretiyle listeler', async () => {
    const { service, dbs } = setup();
    const at = new Date();
    dbs.TR.session.findMany.mockResolvedValueOnce([
      { id: SESSION_ID, deviceName: 'iPhone', userAgent: 'ua', createdAt: at, lastUsedAt: at },
      { id: USER_ID, deviceName: null, userAgent: null, createdAt: at, lastUsedAt: at },
    ]);
    const sessions = await service.listSessions(auth);
    expect(sessions.map((s) => [s.id, s.current])).toEqual([
      [`tr_${SESSION_ID}`, true],
      [`tr_${USER_ID}`, false],
    ]);
  });

  it('başka kullanıcının veya marketin oturumunu iptal edemez', async () => {
    const { service, dbs, revocations } = setup();
    for (const id of ['bozuk', `bg_${SESSION_ID}`, `tr_${SESSION_ID}`]) {
      expect((await rejection(service.revokeSession(auth, id, meta))).getStatus()).toBe(404);
    }
    expect(dbs.TR.session.findFirst).toHaveBeenCalledWith({
      where: { id: SESSION_ID, userId: USER_ID, revokedAt: null },
      select: { id: true },
    });
    dbs.TR.session.findFirst.mockResolvedValueOnce({ id: SESSION_ID });
    await service.revokeSession(auth, `tr_${SESSION_ID}`, meta);
    expect(revocations.revoke).toHaveBeenCalledWith([SESSION_ID]);
  });
});

describe('AuthService şifre sıfırlama', () => {
  it('kayıtlı kullanıcıya kendi dilinde bağlantı gönderir, önceki bağlantıları geçersiz kılar', async () => {
    const { service, dbs, mail } = setup();
    await service.requestPasswordReset('yok@example.com', trCtx, meta);
    expect(mail.sendInBackground).not.toHaveBeenCalled();

    dbs.BG.user.findUnique.mockResolvedValueOnce(user('BG'));
    await service.requestPasswordReset('ali@example.com', trCtx, meta);
    expect(dbs.BG.oneTimeToken.updateMany).toHaveBeenCalledWith({
      where: { userId: USER_ID, purpose: 'PASSWORD_RESET', usedAt: null },
      data: { usedAt: expect.any(Date) },
    });
    const sent = mail.sendInBackground.mock.calls[0]![0] as { text: string };
    expect(sent.text).toMatch(/http:\/\/bg\.localhost:3000\/bg\/nova-parola#token=bg\.[\w-]{43}/);
    expect(sent.text).toContain('30 минути');
  });

  it('askıdaki hesaba bağlantı göndermez', async () => {
    const { service, dbs, mail } = setup();
    dbs.TR.user.findUnique.mockResolvedValueOnce(user('TR', { status: 'DELETED' }));
    await service.requestPasswordReset('ali@example.com', trCtx, meta);
    expect(mail.sendInBackground).not.toHaveBeenCalled();
  });

  it('parolayı değiştirir, tüm oturumları kapatır, kilidi kaldırır ve bildirir', async () => {
    const { service, dbs, revocations, loginGuard, mail, notifications } = setup();
    dbs.TR.oneTimeToken.findUnique.mockResolvedValueOnce({
      id: 't1',
      userId: USER_ID,
      purpose: 'PASSWORD_RESET',
      usedAt: null,
      expiresAt: future(),
      user: user('TR', { emailVerifiedAt: null }),
    });
    dbs.TR.session.findMany.mockResolvedValueOnce([{ id: 's1' }, { id: 's2' }]);
    await service.resetPassword(tokens.newOpaqueToken('TR').token, 'yeni-parola-456', meta);

    expect(dbs.TR.user.update).toHaveBeenCalledWith({
      where: { id: USER_ID },
      data: { passwordHash: 'hash:yeni-parola-456', emailVerifiedAt: expect.any(Date) },
    });
    expect(dbs.TR.session.updateMany).toHaveBeenCalledWith({
      where: { userId: USER_ID, revokedAt: null },
      data: { revokedAt: expect.any(Date), revokeReason: 'password_reset' },
    });
    expect(revocations.revoke).toHaveBeenCalledWith(['s1', 's2']);
    expect(loginGuard.clearAccount).toHaveBeenCalledWith('ali@example.com', meta.ip);
    const sent = mail.sendInBackground.mock.calls[0]![0] as { to: string; subject: string };
    expect(sent).toMatchObject({ to: 'ali@example.com', subject: 'Şifreniz değiştirildi' });
    expect(notifications.notifySafely).toHaveBeenCalledWith(
      { market: 'TR', userId: USER_ID },
      expect.objectContaining({ type: 'passwordChanged' }),
    );
  });

  it.each([
    ['biçim hatalı', undefined],
    ['bulunamadı', null],
    [
      'yanlış amaç',
      { purpose: 'EMAIL_VERIFY', usedAt: null, expiresAt: future(), user: user('TR') },
    ],
    [
      'süresi dolmuş',
      { purpose: 'PASSWORD_RESET', usedAt: null, expiresAt: past(), user: user('TR') },
    ],
    [
      'askıda',
      {
        purpose: 'PASSWORD_RESET',
        usedAt: null,
        expiresAt: future(),
        user: user('TR', { status: 'DELETED' }),
      },
    ],
  ])('geçersiz sıfırlama: %s', async (_name, record) => {
    const { service, dbs } = setup();
    if (record !== undefined) dbs.TR.oneTimeToken.findUnique.mockResolvedValueOnce(record);
    const token = record === undefined ? 'x' : tokens.newOpaqueToken('TR').token;
    expect((await rejection(service.resetPassword(token, 'yeni-parola-456', meta))).key).toBe(
      'auth.errors.invalidLink',
    );
    expect(dbs.TR.user.update).not.toHaveBeenCalled();
  });

  it('eşzamanlı kullanımda ikinci istek reddedilir', async () => {
    const { service, dbs } = setup();
    dbs.TR.oneTimeToken.findUnique.mockResolvedValueOnce({
      id: 't1',
      userId: USER_ID,
      purpose: 'PASSWORD_RESET',
      usedAt: null,
      expiresAt: future(),
      user: user('TR'),
    });
    dbs.TR.oneTimeToken.updateMany.mockResolvedValueOnce({ count: 0 });
    await rejection(
      service.resetPassword(tokens.newOpaqueToken('TR').token, 'yeni-parola-456', meta),
    );
    expect(dbs.TR.user.update).not.toHaveBeenCalled();
  });
});
