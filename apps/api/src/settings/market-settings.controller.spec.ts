import { describe, expect, it, vi } from 'vitest';
import {
  MarketSettingsAdminController,
  MarketSettingsController,
  settingSaveSchema,
  settingWriteSchema,
} from './market-settings.controller.js';

const user = { userId: 'u', market: 'TR' } as never;
const meta = { ip: '127.0.0.1', userAgent: 'vitest' };
const CHANGE = '0193a000-0000-7000-8000-000000000001';

describe('market ayarı uçları', () => {
  it('herkese açık uç yalnızca bilinen marketi kabul eder', () => {
    const publicOverrides = vi.fn(() => ({ overrides: {}, updatedAt: null }));
    const controller = new MarketSettingsController({ publicOverrides } as never);
    expect(controller.overrides('bg')).toEqual({ overrides: {}, updatedAt: null });
    expect(publicOverrides).toHaveBeenCalledWith('BG');
    expect(() => controller.overrides('xx')).toThrow();
  });

  it('yönetim uçları yol marketini kullanır', async () => {
    const service = {
      adminView: vi.fn(async () => ({})),
      history: vi.fn(async () => ({ changes: [] })),
      save: vi.fn(async () => ({})),
      reset: vi.fn(async () => ({})),
      revert: vi.fn(async () => ({})),
    };
    const controller = new MarketSettingsAdminController(service as never);
    const body = { version: 1, reason: 'Gerekçe' };
    await controller.view('tr');
    await controller.history('tr', 'listing');
    await controller.history('tr', '');
    await controller.save('bg', 'listing', { ...body, value: {} }, user, meta);
    await controller.reset('tr', 'listing', body, user, meta);
    await controller.revert('tr', CHANGE, body, user, meta);
    expect(service.adminView).toHaveBeenCalledWith('TR');
    expect(service.history.mock.calls).toEqual([
      ['TR', 'listing'],
      ['TR', undefined],
    ]);
    expect(service.save).toHaveBeenCalledWith('BG', user, 'listing', { ...body, value: {} }, meta);
    expect(service.reset).toHaveBeenCalledWith('TR', user, 'listing', body, meta);
    expect(service.revert).toHaveBeenCalledWith('TR', user, CHANGE, body, meta);
  });

  it('gerekçe zorunlu, fazladan alan yok', () => {
    expect(settingWriteSchema.safeParse({ version: 0, reason: ' a ' }).success).toBe(false);
    expect(settingWriteSchema.safeParse({ version: -1, reason: 'Gerekçe' }).success).toBe(false);
    expect(settingSaveSchema.safeParse({ version: 0, reason: 'Gerekçe', x: 1 }).success).toBe(
      false,
    );
    expect(settingSaveSchema.safeParse({ version: 0, reason: 'Gerekçe', value: 5 }).success).toBe(
      true,
    );
  });
});
