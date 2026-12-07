const { queryRaw, disconnect, adapterArgs } = vi.hoisted(() => ({
  queryRaw: vi.fn(async () => [{ '?column?': 1 }]),
  disconnect: vi.fn(async () => undefined),
  adapterArgs: [] as unknown[],
}));

vi.mock('@prisma/adapter-pg', () => ({
  PrismaPg: class {
    constructor(args: unknown) {
      adapterArgs.push(args);
    }
  },
}));

vi.mock('../generated/prisma/client.js', () => ({
  PrismaClient: class {
    $queryRaw = queryRaw;
    $disconnect = disconnect;
  },
}));

const { DatabaseRouter } = await import('./database-router.js');
const { testEnv, TEST_ENV_SOURCE } = await import('../test-env.js');

describe('DatabaseRouter', () => {
  it('her market için kendi bağlantı dizesiyle ayrı istemci kurar', () => {
    const router = new DatabaseRouter(testEnv());
    expect(adapterArgs).toEqual([
      { connectionString: TEST_ENV_SOURCE.DATABASE_URL_TR },
      { connectionString: TEST_ENV_SOURCE.DATABASE_URL_BG },
    ]);
    expect(router.db('TR')).not.toBe(router.db('BG'));
    expect(() => router.db('XX' as never)).toThrow(/Bilinmeyen market/);
  });

  it('istenen marketi öne alır', () => {
    const router = new DatabaseRouter(testEnv());
    expect(router.marketsStartingWith('BG')).toEqual(['BG', 'TR']);
    expect(router.marketsStartingWith('TR')).toEqual(['TR', 'BG']);
  });

  it('ping SELECT 1 çalıştırır, kapanışta tüm bağlantıları bırakır', async () => {
    const router = new DatabaseRouter(testEnv());
    await router.ping('BG');
    expect(queryRaw).toHaveBeenCalledOnce();
    await router.onModuleDestroy();
    expect(disconnect).toHaveBeenCalledTimes(2);
  });
});
