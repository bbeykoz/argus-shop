import { describe, expect, it } from 'vitest';
import { DevIpReputationProvider } from './ip-reputation.provider.js';
import { publicIp } from './risk.service.js';

describe('DevIpReputationProvider', () => {
  it('yalnızca belgeleme aralığı 203.0.113.0/24 anonim', async () => {
    const provider = new DevIpReputationProvider();
    expect(await provider.anonymous('203.0.113.7')).toBe(true);
    expect(await provider.anonymous('::ffff:203.0.113.9')).toBe(true);
    expect(await provider.anonymous('198.51.100.1')).toBe(false);
    expect(await provider.anonymous('127.0.0.1')).toBe(false);
  });
});

describe('publicIp', () => {
  it('yerel ağ, geri döngü ve bilinmeyen adres IP sinyali vermez', () => {
    for (const ip of [
      '127.0.0.1',
      '::1',
      '::ffff:127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.1',
      '100.64.0.1',
      '169.254.1.1',
      'fd00::1',
      'fe80::1',
      'unknown',
    ]) {
      expect(publicIp(ip), ip).toBe(false);
    }
    for (const ip of [
      '203.0.113.5',
      '::ffff:198.51.100.7',
      '172.32.0.1',
      '8.8.8.8',
      '2001:db8::1',
    ]) {
      expect(publicIp(ip), ip).toBe(true);
    }
  });
});
