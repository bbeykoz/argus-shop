import { fakeRedisService } from '../../test/fake-redis.js';
import { testEnv } from '../test-env.js';
import { MfaChallengeService } from './mfa-challenge.service.js';
import { TokenService } from './token.service.js';

const env = testEnv();

function setup() {
  const redis = fakeRedisService();
  return {
    challenges: new MfaChallengeService(redis.service as never, new TokenService(env), env),
    redis,
  };
}

describe('MfaChallengeService', () => {
  it('market önekli token üretir, deneme hakkıyla çözer ve bitirir', async () => {
    const { challenges, redis } = setup();
    const token = await challenges.create('BG', 'u1', undefined);
    expect(token).toMatch(/^bg\./);
    await expect(challenges.attempt(token)).resolves.toEqual({
      market: 'BG',
      userId: 'u1',
      deviceName: undefined,
    });
    await challenges.finish(token);
    await expect(challenges.attempt(token)).resolves.toBeUndefined();
    expect(redis.client.hashes.size).toBe(0);
  });

  it('5 denemeden sonra geçersizdir', async () => {
    const { challenges } = setup();
    const token = await challenges.create('TR', 'u1', 'iPhone');
    for (let i = 0; i < 5; i += 1) {
      await expect(challenges.attempt(token)).resolves.toMatchObject({ deviceName: 'iPhone' });
    }
    await expect(challenges.attempt(token)).resolves.toBeUndefined();
  });

  it('biçimi hatalı tokenı reddeder', async () => {
    const { challenges } = setup();
    await expect(challenges.attempt('bozuk')).resolves.toBeUndefined();
    await expect(challenges.finish('bozuk')).resolves.toBeUndefined();
  });
});
