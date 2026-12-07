import { fakeRedisService } from '../../test/fake-redis.js';
import { AppException } from '../common/app.exception.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { testEnv } from '../test-env.js';
import { PhoneOtpService } from './phone-otp.service.js';

const env = testEnv({ OTP_MAX_PER_PHONE_PER_DAY: '2' });

function setup() {
  const redis = fakeRedisService();
  return { otp: new PhoneOtpService(redis.service as never, new PiiCrypto(env), env), redis };
}

async function rejection(promise: Promise<unknown>) {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(AppException);
  return error as AppException;
}

describe('PhoneOtpService', () => {
  it('6 haneli kod üretir; doğru kodla numarayı verir ve kodu siler', async () => {
    const { otp, redis } = setup();
    const code = await otp.issue('TR', 'u1', '+905321234567');
    expect(code).toMatch(/^\d{6}$/);
    const stored = redis.client.hashes.get('otp:phone:u1')!;
    expect(stored.code).not.toContain(code);
    expect(stored.phone).not.toContain('5321234567');
    expect(redis.client.ttls.get('otp:phone:u1')).toBe(300);

    await expect(otp.verify('TR', 'u1', code)).resolves.toBe('+905321234567');
    expect((await rejection(otp.verify('TR', 'u1', code))).key).toBe('auth.errors.noPendingCode');
  });

  it('yeniden gönderme bekleme süresi ve günlük numara sınırı', async () => {
    const { otp, redis } = setup();
    await otp.issue('TR', 'u1', '+905321234567');
    const cooldown = await rejection(otp.issue('TR', 'u1', '+905321234567'));
    expect(cooldown.key).toBe('auth.errors.codeCooldown');
    expect(cooldown.details.headers).toEqual({ 'Retry-After': '60' });

    redis.client.strings.delete('otp:cool:u1');
    await otp.issue('TR', 'u1', '+905321234567');
    redis.client.strings.delete('otp:cool:u1');
    // Başka kullanıcı aynı numaraya: günlük sınır numara başına.
    expect((await rejection(otp.issue('TR', 'u2', '+905321234567'))).key).toBe(
      'auth.errors.codeLimit',
    );
  });

  it('yanlış kodda deneme sayar; hak bitince kod silinir', async () => {
    const { otp } = setup();
    const code = await otp.issue('BG', 'u1', '+359888123456');
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 4; i += 1) {
      expect((await rejection(otp.verify('BG', 'u1', wrong))).key).toBe('auth.errors.invalidCode');
    }
    expect((await rejection(otp.verify('BG', 'u1', wrong))).key).toBe('auth.errors.invalidCode');
    // 5. hatalı denemeden sonra doğru kod da geçmez.
    expect((await rejection(otp.verify('BG', 'u1', code))).key).toBe('auth.errors.noPendingCode');
  });

  it('kod başka kullanıcıya veya markete taşınamaz', async () => {
    const { otp } = setup();
    const code = await otp.issue('TR', 'u1', '+905321234567');
    expect((await rejection(otp.verify('BG', 'u1', code))).key).toBe('auth.errors.invalidCode');
  });

  it('Redis yoksa 503', async () => {
    const otp = new PhoneOtpService(
      { ready: async () => Promise.reject(new Error('down')) } as never,
      new PiiCrypto(env),
      env,
    );
    expect((await rejection(otp.issue('TR', 'u1', '+905321234567'))).getStatus()).toBe(503);
  });
});
