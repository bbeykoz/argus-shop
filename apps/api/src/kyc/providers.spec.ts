import { DevIbanVerifier, DevIdentityProvider } from './providers.js';

const check = {
  market: 'BG' as const,
  nationalId: '9001151230',
  firstName: 'Иван',
  lastName: 'Петров',
  birthDate: new Date('1990-01-15'),
};

describe('geliştirme taklitleri', () => {
  it('kimlik: doğrular; "Reddet" soyadını reddeder', async () => {
    const provider = new DevIdentityProvider();
    await expect(provider.verify(check)).resolves.toEqual({
      status: 'verified',
      providerRef: 'dev-bg',
    });
    await expect(provider.verify({ ...check, lastName: 'REDDET' })).resolves.toMatchObject({
      status: 'rejected',
    });
  });

  it('IBAN: eşleşir', async () => {
    await expect(new DevIbanVerifier().matches()).resolves.toBe(true);
  });
});
