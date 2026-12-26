import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { rejection } from '../../test/kyc-helpers.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import type { Env } from '../config/env.js';
import { routeMarket, StaffGuard, type StaffRole } from './staff.guard.js';

const AUTH = { userId: 'u', sessionId: 's', market: 'TR' as const };

function setup(options: {
  role?: StaffRole;
  roles?: StaffRole[];
  user?: Record<string, unknown> | null;
  secondFactor?: boolean;
  params?: Record<string, string>;
  auth?: typeof AUTH | null;
  trialDomain?: string;
}) {
  const reflector = {
    getAllAndOverride: vi.fn(() => options.roles ?? (options.role ? [options.role] : undefined)),
  } as unknown as Reflector;
  const user =
    options.user === null
      ? null
      : { status: 'ACTIVE', staffRoles: ['CATALOG_ADMIN'], staffMarkets: ['TR'], ...options.user };
  const db = {
    user: { findUnique: vi.fn(async () => user) },
    session: {
      findUnique: vi.fn(async () => ({
        secondFactorAt: options.secondFactor === false ? null : new Date(),
      })),
    },
  };
  const databases = { db: vi.fn(() => db) } as unknown as DatabaseRouter;
  const request = {
    authUser: options.auth === null ? undefined : (options.auth ?? AUTH),
    params: options.params,
  };
  const context = {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  const env = { TRIAL_LOGIN_DOMAIN: options.trialDomain ?? '' } as Env;
  return { guard: new StaffGuard(reflector, databases, env), context, db };
}

describe('routeMarket', () => {
  it('yol parametresinden market', () => {
    expect(routeMarket({ market: 'bg' })).toBe('BG');
    expect(routeMarket({ market: 'xx' })).toBeUndefined();
    expect(routeMarket(undefined)).toBeUndefined();
  });
});

describe('StaffGuard', () => {
  it('personel ucu değilse veritabanına bakmadan geçer', async () => {
    const { guard, context, db } = setup({});
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(db.user.findUnique).not.toHaveBeenCalled();
  });

  it('oturum yoksa geçmez', async () => {
    const { guard, context } = setup({ role: 'CATALOG_ADMIN', auth: null });
    await expect(guard.canActivate(context)).resolves.toBe(false);
  });

  it('rol, ikinci adım ve market sırasıyla denetlenir', async () => {
    const ok = setup({ role: 'CATALOG_ADMIN', params: { market: 'tr' } });
    await expect(ok.guard.canActivate(ok.context)).resolves.toBe(true);

    const admin = setup({
      role: 'MODERATOR',
      user: { staffRoles: ['ADMIN'], staffMarkets: ['TR', 'BG'] },
      params: { market: 'bg' },
    });
    await expect(admin.guard.canActivate(admin.context)).resolves.toBe(true);

    const cases: [Parameters<typeof setup>[0], string, number][] = [
      [{ role: 'MODERATOR' }, 'staff.errors.forbidden', 403],
      [{ role: 'CATALOG_ADMIN', user: { status: 'SUSPENDED' } }, 'staff.errors.forbidden', 403],
      [{ role: 'CATALOG_ADMIN', user: null }, 'staff.errors.forbidden', 403],
      [{ role: 'CATALOG_ADMIN', secondFactor: false }, 'staff.errors.secondFactorRequired', 403],
      [{ role: 'CATALOG_ADMIN', params: { market: 'bg' } }, 'staff.errors.marketForbidden', 403],
      [{ role: 'CATALOG_ADMIN', params: { market: 'de' } }, 'common.errors.notFound', 404],
    ];
    for (const [options, code, status] of cases) {
      const { guard, context } = setup(options);
      const error = await rejection(guard.canActivate(context));
      expect([error.key, error.getStatus()]).toEqual([code, status]);
    }
  });

  it('sayılan rollerden biri yeter', async () => {
    const one = setup({ roles: ['MODERATOR', 'CATALOG_ADMIN'] });
    await expect(one.guard.canActivate(one.context)).resolves.toBe(true);
    const none = setup({ roles: ['MODERATOR', 'FINANCE'] });
    const error = await rejection(none.guard.canActivate(none.context));
    expect(error.key).toBe('staff.errors.forbidden');
  });

  it('deneme sunucusunda ikinci adım aranmaz; rol yine aranır', async () => {
    const ok = setup({ role: 'CATALOG_ADMIN', secondFactor: false, trialDomain: 'argus.test' });
    await expect(ok.guard.canActivate(ok.context)).resolves.toBe(true);

    const other = setup({ role: 'MODERATOR', secondFactor: false, trialDomain: 'argus.test' });
    const error = await rejection(other.guard.canActivate(other.context));
    expect(error.key).toBe('staff.errors.forbidden');
  });
});
