import { hash } from 'argon2';
import { PasswordService } from './password.service.js';

const passwords = new PasswordService();

describe('PasswordService', () => {
  it('argon2id ile özetler ve doğrular', async () => {
    const digest = await passwords.hash('çok-gizli-parola-123');
    expect(digest).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    await expect(passwords.verify(digest, 'çok-gizli-parola-123')).resolves.toBe(true);
    await expect(passwords.verify(digest, 'yanlış')).resolves.toBe(false);
    expect(passwords.needsRehash(digest)).toBe(false);
  });

  it('bozuk özette false döner', async () => {
    await expect(passwords.verify('bozuk', 'x')).resolves.toBe(false);
  });

  it('sahte doğrulama her zaman false', async () => {
    await expect(passwords.verifyDummy('argus-dummy-password-never-matches')).resolves.toBe(false);
    await expect(passwords.verifyDummy('x')).resolves.toBe(false);
  });

  it('zayıf parametreli eski özeti yeniden özetlenecek olarak işaretler', async () => {
    const weak = await hash('x', { memoryCost: 4096, timeCost: 1, parallelism: 1 });
    expect(passwords.needsRehash(weak)).toBe(true);
  });
});
