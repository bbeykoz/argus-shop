import type { Market } from '@argus/types';
import { fakeRedisService } from '../../test/fake-redis.js';
import { TokenService } from '../auth/token.service.js';
import { AppException } from '../common/app.exception.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { testEnv } from '../test-env.js';
import { DevSocialProvider } from './dev-social.provider.js';
import { SocialTicketService } from './social-ticket.service.js';
import { SocialService, type SocialPending } from './social.service.js';

const env = testEnv();
const pii = new PiiCrypto(env);
const meta = { ip: '203.0.113.7', userAgent: 'vitest' };
const ctx = { market: 'TR', locale: 'tr' } as const;
const SESSION = { accessToken: 'a', user: { id: 'tr_u1', market: 'TR', locale: 'tr' } };
const USER = {
  id: 'u1',
  status: 'ACTIVE',
  locale: 'tr',
  passwordHash: 'hash',
  emailVerifiedAt: null,
  profile: { displayName: 'Ece' },
};

const fakeDb = () => {
  const db = {
    socialAccount: {
      findUnique: vi.fn(async (): Promise<unknown> => null),
      findMany: vi.fn(async (): Promise<unknown[]> => []),
      update: vi.fn(async () => ({})),
      upsert: vi.fn(async () => ({})),
      deleteMany: vi.fn(async () => ({ count: 1 })),
    },
    user: {
      update: vi.fn(async () => ({})),
      findUniqueOrThrow: vi.fn(async () => ({ passwordHash: 'hash' })),
    },
    $transaction: vi.fn(async (run: (tx: unknown) => unknown) => run(db)),
  };
  return db;
};

function setup() {
  const dbs = { TR: fakeDb(), BG: fakeDb() };
  const provider = new DevSocialProvider(pii, 'TR');
  const auth = {
    externalLogin: vi.fn(async () => SESSION),
    findUserByEmail: vi.fn(async (): Promise<unknown> => undefined),
    createAccount: vi.fn(async (): Promise<unknown> => USER),
    checkPassword: vi.fn(async () => ({ market: 'TR', user: USER })),
  };
  const audit = { record: vi.fn(async () => undefined) };
  const mail = { sendInBackground: vi.fn() };
  const redis = fakeRedisService();
  const service = new SocialService(
    {
      db: (m: Market) => dbs[m],
      marketsStartingWith: (m: Market) => (m === 'TR' ? ['TR', 'BG'] : ['BG', 'TR']),
    } as never,
    pii,
    provider,
    new SocialTicketService(redis.service as never, new TokenService(env), pii),
    auth as never,
    audit as never,
    mail as never,
    env,
  );
  return { service, provider, dbs, auth, audit, mail, redis };
}

type Setup = ReturnType<typeof setup>;

/** Düğmeden onay sayfasına, oradan koda kadar. */
async function consented(
  s: Setup,
  identity: { email?: string; name?: string | null; emailVerified?: boolean } = {},
) {
  const started = await s.service.start('google', 'tr', 'TR');
  const url = new URL(started.url);
  const code = s.provider.consent({
    provider: 'google',
    email: identity.email ?? 'Ece@Example.com',
    name: identity.name ?? 'Ece',
    emailVerified: identity.emailVerified ?? true,
    nonce: url.searchParams.get('nonce')!,
    codeChallenge: url.searchParams.get('challenge')!,
  });
  return { state: started.state, code, url };
}

const key = async (promise: Promise<unknown>) => {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(AppException);
  return (error as AppException).key;
};

const pending = async (s: Setup, identity?: Parameters<typeof consented>[1]) => {
  const { state, code } = await consented(s, identity);
  return (await s.service.complete({ state, code }, ctx, meta)) as SocialPending;
};

describe('SocialService: gidiş ve dönüş', () => {
  it('onay sayfasına tek kullanımlık state, nonce ve PKCE ile gider', async () => {
    const s = setup();
    const { url, state } = await consented(s);
    expect(url.origin + url.pathname).toBe('http://tr.localhost:3000/tr/dev-social/google');
    expect(url.searchParams.get('state')).toBe(state);
    // Redis'te düz metin yok.
    expect([...s.redis.client.strings.values()].join()).not.toContain('google');
  });

  it('aynı dönüş ikinci kez çalışmaz; bilinmeyen state ve bozuk kod reddedilir', async () => {
    const s = setup();
    const { state, code } = await consented(s);
    await s.service.complete({ state, code }, ctx, meta);
    expect(await key(s.service.complete({ state, code }, ctx, meta))).toBe(
      'auth.errors.socialExpired',
    );
    expect(await key(s.service.complete({ state: 'bozuk', code }, ctx, meta))).toBe(
      'auth.errors.socialExpired',
    );
    const next = await consented(s);
    expect(await key(s.service.complete({ state: next.state, code: 'bozuk' }, ctx, meta))).toBe(
      'auth.errors.socialFailed',
    );
  });

  it('başka akışın kodu bu akışta geçmez (nonce ve PKCE)', async () => {
    const s = setup();
    const [first, second] = [await consented(s), await consented(s)];
    expect(
      await key(s.service.complete({ state: first.state, code: second.code }, ctx, meta)),
    ).toBe('auth.errors.socialFailed');
  });

  it('bağlı hesapla doğrudan girer, hesabı öbür marketin veritabanında da bulur', async () => {
    const s = setup();
    s.dbs.BG.socialAccount.findUnique.mockResolvedValueOnce({ id: 'sa1', user: USER });
    const { state, code } = await consented(s);
    await expect(s.service.complete({ state, code }, ctx, meta)).resolves.toBe(SESSION);
    expect(s.auth.externalLogin).toHaveBeenCalledWith('BG', USER, meta, undefined);
    expect(s.dbs.BG.socialAccount.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'sa1' } }),
    );
  });

  it('doğrulanmamış e-postayı kabul etmez', async () => {
    const s = setup();
    const { state, code } = await consented(s, { emailVerified: false });
    expect(await key(s.service.complete({ state, code }, ctx, meta))).toBe(
      'auth.errors.socialEmail',
    );
  });
});

describe('SocialService: üyelik', () => {
  it('hesap yoksa üyelik adımı; e-posta doğrulanmış, şifresiz hesap açar ve girer', async () => {
    const s = setup();
    const step = await pending(s);
    expect(step).toMatchObject({
      step: 'signup',
      provider: 'google',
      email: 'ece@example.com',
      name: 'Ece',
      hasPassword: false,
      expiresIn: 900,
    });
    await expect(
      s.service.register(
        { ticket: step.ticket, displayName: 'Ece K.', marketingOptIn: true, inviteCode: 'ABC' },
        ctx,
        meta,
      ),
    ).resolves.toBe(SESSION);
    expect(s.auth.createAccount).toHaveBeenCalledWith(
      'TR',
      expect.objectContaining({
        email: 'ece@example.com',
        displayName: 'Ece K.',
        locale: 'tr',
        passwordHash: '',
        emailVerifiedAt: expect.any(Date),
        marketingOptIn: true,
        inviteCode: 'ABC',
        social: { provider: 'google', subjectHash: expect.any(String) },
      }),
      meta,
    );
    // Bilet bir hesap içindir.
    expect(
      await key(s.service.register({ ticket: step.ticket, displayName: 'Ece' }, ctx, meta)),
    ).toBe('auth.errors.socialExpired');
  });

  it('bu arada aynı e-postayla üye olunduysa hesap açmaz', async () => {
    const s = setup();
    const step = await pending(s);
    s.auth.findUserByEmail.mockResolvedValueOnce({ market: 'BG', user: USER });
    const input = { ticket: step.ticket, displayName: 'Ece' };
    expect(await key(s.service.register(input, ctx, meta))).toBe('auth.errors.socialEmailTaken');
    s.auth.createAccount.mockResolvedValueOnce(undefined);
    expect(await key(s.service.register(input, ctx, meta))).toBe('auth.errors.socialEmailTaken');
  });
});

describe('SocialService: var olan hesaba bağlama', () => {
  it('kendiliğinden bağlamaz; şifreyle bağlar, e-postayı doğrulanmış sayar ve haber verir', async () => {
    const s = setup();
    s.auth.findUserByEmail.mockResolvedValue({ market: 'TR', user: USER });
    const step = await pending(s);
    expect(step).toMatchObject({ step: 'link', hasPassword: true });
    expect(s.dbs.TR.socialAccount.upsert).not.toHaveBeenCalled();

    await expect(
      s.service.link({ ticket: step.ticket, password: 'parola' }, ctx, meta),
    ).resolves.toBe(SESSION);
    expect(s.auth.checkPassword).toHaveBeenCalledWith(
      { email: 'ece@example.com', password: 'parola' },
      ctx,
      meta,
    );
    expect(s.dbs.TR.socialAccount.upsert).toHaveBeenCalledOnce();
    expect(s.dbs.TR.user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { emailVerifiedAt: expect.any(Date) },
    });
    const sent = s.mail.sendInBackground.mock.calls[0]![0] as { to: string; subject: string };
    expect(sent.to).toBe('ece@example.com');
    expect(sent.subject).toContain('Google');
    expect(await key(s.service.link({ ticket: step.ticket, password: 'x' }, ctx, meta))).toBe(
      'auth.errors.socialExpired',
    );
  });

  it('yanlış şifreden sonra aynı biletle yeniden denenir', async () => {
    const s = setup();
    s.auth.findUserByEmail.mockResolvedValue({
      market: 'TR',
      user: { ...USER, passwordHash: '' },
    });
    const step = await pending(s);
    expect(step.hasPassword).toBe(false);
    s.auth.checkPassword.mockRejectedValueOnce(
      new AppException('auth.errors.invalidCredentials', 401),
    );
    const input = { ticket: step.ticket, password: 'x' };
    expect(await key(s.service.link(input, ctx, meta))).toBe('auth.errors.invalidCredentials');
    await expect(s.service.link(input, ctx, meta)).resolves.toBe(SESSION);
  });
});

describe('SocialService: bağlı hesaplar', () => {
  const me = { market: 'TR', userId: 'u1' } as never;

  it('listeler ve kaldırır', async () => {
    const s = setup();
    const at = new Date('2026-12-27T10:00:00Z');
    s.dbs.TR.socialAccount.findMany.mockResolvedValueOnce([
      { provider: 'google', createdAt: at, lastUsedAt: at },
    ]);
    await expect(s.service.mine(me)).resolves.toEqual({
      hasPassword: true,
      providers: ['google', 'apple'],
      items: [{ provider: 'google', createdAt: at.toISOString(), lastUsedAt: at.toISOString() }],
    });
    await s.service.unlink(me, 'google', meta);
    expect(s.audit.record).toHaveBeenCalledWith(
      s.dbs.TR,
      'TR',
      expect.objectContaining({ action: 'auth.social_unlinked' }),
    );
    s.dbs.TR.socialAccount.deleteMany.mockResolvedValueOnce({ count: 0 });
    expect(await key(s.service.unlink(me, 'apple', meta))).toBe('auth.errors.socialNotLinked');
  });

  it('şifresi olmayan hesap son giriş yolunu kaldıramaz', async () => {
    const s = setup();
    s.dbs.TR.user.findUniqueOrThrow.mockResolvedValueOnce({ passwordHash: '' });
    expect(await key(s.service.unlink(me, 'google', meta))).toBe('auth.errors.socialPasswordFirst');
    expect(s.dbs.TR.socialAccount.deleteMany).not.toHaveBeenCalled();
  });
});

describe('DevSocialProvider', () => {
  it('kodun süresi 5 dakikada dolar', async () => {
    let now = new Date('2026-12-27T10:00:00Z');
    const provider = new DevSocialProvider(pii, 'TR', () => now);
    const code = provider.consent({
      provider: 'apple',
      email: 'a@example.com',
      name: null,
      emailVerified: true,
      nonce: 'n'.repeat(12),
      codeChallenge: 'c'.repeat(12),
    });
    now = new Date('2026-12-27T10:06:00Z');
    await expect(
      provider.exchange('apple', {
        code,
        codeVerifier: 'v',
        nonce: 'n'.repeat(12),
        redirectUri: 'http://tr.localhost:3000/tr/giris/donus',
      }),
    ).resolves.toBeNull();
  });
});
