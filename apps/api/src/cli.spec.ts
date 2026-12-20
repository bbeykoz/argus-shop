import { MemoryDb } from '../test/memory-db.js';
import { USER_ID } from '../test/kyc-helpers.js';
import { parseArgs, runCommand, type CliDeps } from './cli.js';

function setup(user: Record<string, unknown> | null, market: 'TR' | 'BG' = 'BG') {
  const dbs = { TR: new MemoryDb(), BG: new MemoryDb() };
  if (user) void dbs[market].user.create({ data: { id: USER_ID, emailHash: 'h:a@b.c', ...user } });
  const log: string[] = [];
  const warn: string[] = [];
  const deps: CliDeps = {
    seeder: { seed: vi.fn(async () => ({ categories: 2, attributes: 3, options: 4 })) },
    places: { import: vi.fn(async () => ({ total: 10, created: 7 })) },
    moderation: { seed: vi.fn(async () => 5) },
    legal: { seed: vi.fn(async () => 7) },
    priceDrops: { digest: vi.fn(async (m: string) => (m === 'TR' ? 2 : 0)) },
    savedSearches: { digest: vi.fn(async (m: string) => (m === 'TR' ? 3 : 1)) },
    search: { reindex: vi.fn(async (m: string) => (m === 'TR' ? 12 : null)) },
    databases: { db: (m: 'TR' | 'BG') => dbs[m] } as unknown as CliDeps['databases'],
    pii: { hash: (_market: unknown, _kind: unknown, value: string) => `h:${value}` },
    audit: {
      record: vi.fn(async (tx: { auditLog: MemoryDb['auditLog'] }, _m, entry) => {
        await tx.auditLog.create({ data: { action: entry.action, metadata: entry.metadata } });
      }),
    } as unknown as CliDeps['audit'],
    log: (line) => log.push(line),
    warn: (line) => warn.push(line),
  };
  return { dbs, deps, log, warn };
}

describe('parseArgs', () => {
  it('--ad değer çiftleri; değersiz son bayrak boş', () => {
    expect(parseArgs(['--email', 'a@b.c', 'x', '--markets'])).toEqual({
      email: 'a@b.c',
      markets: '',
    });
  });
});

describe('runCommand', () => {
  it('db-report ve db-stats-reset: market başına; geçersiz sayı hata', async () => {
    const { deps, log } = setup(null);
    const fake = {
      $queryRawUnsafe: vi.fn(async (sql: string) => {
        if (sql.includes('pg_stat_statements') && !sql.includes('reset')) throw new Error('yok');
        return [];
      }),
      $executeRawUnsafe: vi.fn(async () => 0),
    };
    const withFake = { ...deps, databases: { db: () => fake } as unknown as CliDeps['databases'] };
    await runCommand('db-report', { market: 'tr' }, withFake);
    expect(log[0]).toContain('## TR');
    expect(log[0]).toContain('`pg_stat_statements` yüklü değil');
    await runCommand('db-stats-reset', { market: 'bg' }, withFake);
    expect(log[1]).toBe('BG: pg_stat_statements yok');
    await expect(runCommand('db-report', { top: 'x' }, withFake)).rejects.toThrow('--top');
  });

  it('price-drops: marketlerin özetini gönderir', async () => {
    const { deps, log } = setup(null);
    await runCommand('price-drops', {}, deps);
    await runCommand('price-drops', { market: 'bg' }, deps);
    expect(log).toEqual([
      'TR: 2 fiyat düşüşü e-postası',
      'BG: 0 fiyat düşüşü e-postası',
      'BG: 0 fiyat düşüşü e-postası',
    ]);
  });

  it('saved-searches: marketlerin kayıtlı arama özetini gönderir', async () => {
    const { deps, log } = setup(null);
    await runCommand('saved-searches', {}, deps);
    expect(log).toEqual(['TR: 3 kayıtlı arama e-postası', 'BG: 1 kayıtlı arama e-postası']);
  });

  it('search-reindex: dizini kurar; başka süreç kuruyorsa hata', async () => {
    const { deps, log } = setup(null);
    await runCommand('search-reindex', { market: 'tr' }, deps);
    expect(log).toEqual(['TR: arama dizini yeniden kuruldu (12 ilan)']);
    await expect(runCommand('search-reindex', { market: 'bg' }, deps)).rejects.toThrow(
      'BG: başka bir süreç dizini yeniden kuruyor.',
    );
  });

  it('seed-catalog: tüm marketler veya seçilen market', async () => {
    const { deps, log } = setup(null);
    await runCommand('seed-catalog', {}, deps);
    await runCommand('seed-catalog', { market: 'bg' }, deps);
    expect(log).toEqual([
      'TR: +2 kategori, +3 alan, +4 seçenek',
      'BG: +2 kategori, +3 alan, +4 seçenek',
      'BG: +2 kategori, +3 alan, +4 seçenek',
    ]);
    await expect(runCommand('seed-catalog', { market: 'DE' }, deps)).rejects.toThrow(
      'Geçersiz market: DE',
    );
  });

  it('seed-places, seed-moderation, seed-legal ve seed (hepsi)', async () => {
    const { deps, log } = setup(null);
    await runCommand('seed-places', { market: 'TR' }, deps);
    await runCommand('seed-moderation', { market: 'TR' }, deps);
    await runCommand('seed-legal', { market: 'TR' }, deps);
    await runCommand('seed', { market: 'BG' }, deps);
    expect(log).toEqual([
      'TR: +7 adres birimi (toplam 10)',
      'TR: +5 moderasyon kuralı',
      'TR: +7 yasal metin',
      'BG: +2 kategori, +3 alan, +4 seçenek',
      'BG: +7 adres birimi (toplam 10)',
      'BG: +5 moderasyon kuralı',
      'BG: +7 yasal metin',
    ]);
    expect(deps.seeder.seed).toHaveBeenCalledTimes(1);
    expect(deps.moderation.seed).toHaveBeenCalledTimes(2);
    expect(deps.legal.seed).toHaveBeenCalledTimes(2);
  });

  it('grant-role: kullanıcının marketinde rol ve market ekler, 2FA kapalıysa uyarır', async () => {
    const { dbs, deps, log, warn } = setup({ staffRoles: ['MODERATOR'], staffMarkets: ['BG'] });
    await runCommand(
      'grant-role',
      { email: ' A@B.C ', role: 'CATALOG_ADMIN', markets: 'tr,bg' },
      deps,
    );
    expect(await dbs.BG.user.findUnique({ where: { id: USER_ID } })).toMatchObject({
      staffRoles: ['MODERATOR', 'CATALOG_ADMIN'],
      staffMarkets: ['BG', 'TR'],
    });
    expect(log).toEqual(['BG: roller [MODERATOR, CATALOG_ADMIN], marketler [BG, TR]']);
    expect(warn).toHaveLength(1);
    expect(
      await dbs.BG.auditLog.findFirst({ where: { action: 'staff.role_granted' } }),
    ).toMatchObject({ metadata: { via: 'cli' } });
  });

  it('revoke-roles: tüm rolleri kaldırır; 2FA açık kullanıcıya uyarı yok', async () => {
    const { dbs, deps, warn } = setup(
      { staffRoles: ['ADMIN'], staffMarkets: ['TR'], totpEnabledAt: new Date() },
      'TR',
    );
    await runCommand('grant-role', { email: 'a@b.c', role: 'ADMIN' }, deps);
    expect(warn).toEqual([]);
    expect((await dbs.TR.user.findUnique({ where: { id: USER_ID } }))?.staffMarkets).toEqual([
      'TR',
      'BG',
    ]);
    await runCommand('revoke-roles', { email: 'a@b.c' }, deps);
    expect(await dbs.TR.user.findUnique({ where: { id: USER_ID } })).toMatchObject({
      staffRoles: [],
      staffMarkets: [],
    });
  });

  it('hatalar: rol, kullanıcı, komut', async () => {
    const { deps } = setup({ status: 'SUSPENDED' });
    await expect(runCommand('grant-role', { email: 'a@b.c', role: 'ROOT' }, deps)).rejects.toThrow(
      'Geçersiz rol: ROOT',
    );
    await expect(runCommand('grant-role', { role: 'ADMIN' }, deps)).rejects.toThrow(
      'Etkin kullanıcı bulunamadı.',
    );
    await expect(runCommand('revoke-roles', { email: 'a@b.c' }, deps)).rejects.toThrow(
      'Etkin kullanıcı bulunamadı.',
    );
    await expect(runCommand(undefined, {}, deps)).rejects.toThrow('Bilinmeyen komut');
  });
});
