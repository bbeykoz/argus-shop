import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadLocalEnvFile } from './load-env-file.js';

describe('loadLocalEnvFile', () => {
  let dir: string;
  const originalCwd = process.cwd();

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'argus-env-'));
    process.chdir(dir);
  });

  afterEach(() => {
    process.chdir(originalCwd);
    rmSync(dir, { recursive: true, force: true });
    vi.unstubAllEnvs();
    delete process.env.ARGUS_TEST_VALUE;
  });

  it('.env dosyasını yükler, mevcut değişkeni ezmez', () => {
    writeFileSync(join(dir, '.env'), 'ARGUS_TEST_VALUE=dosyadan\nNODE_ENV=dosyadan\n');
    vi.stubEnv('NODE_ENV', 'test');
    loadLocalEnvFile();
    expect(process.env.ARGUS_TEST_VALUE).toBe('dosyadan');
    expect(process.env.NODE_ENV).toBe('test');
  });

  it('dosya yoksa hiçbir şey yapmaz', () => {
    expect(() => loadLocalEnvFile()).not.toThrow();
    expect(process.env.ARGUS_TEST_VALUE).toBeUndefined();
  });

  it('üretimde dosya okumaz', () => {
    writeFileSync(join(dir, '.env'), 'ARGUS_TEST_VALUE=dosyadan\n');
    vi.stubEnv('NODE_ENV', 'production');
    loadLocalEnvFile();
    expect(process.env.ARGUS_TEST_VALUE).toBeUndefined();
  });
});
