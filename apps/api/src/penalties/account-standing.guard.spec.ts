import { HttpStatus, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { AppException } from '../common/app.exception.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { AccountStandingGuard, AllowSuspended, Restrictable } from './account-standing.guard.js';
import type { StandingService } from './standing.service.js';

const NOW = Date.now();
const HOUR = 3_600_000;

class Routes {
  plain() {}
  @AllowSuspended()
  allowed() {}
  @Restrictable()
  restrictable() {}
  @RequireStaff('MODERATOR')
  staff() {}
}

@AllowSuspended()
class OrdersRoutes {
  list() {}
  @AllowSuspended(false)
  create() {}
}

type User = { status: string; restrictedUntil: Date | null } | null;

function setup(users: User[]) {
  const findUnique = vi.fn(async () => users.shift() ?? null);
  const databases = { db: () => ({ user: { findUnique } }) } as unknown as DatabaseRouter;
  const standing = { refresh: vi.fn(async () => null) };
  const guard = new AccountStandingGuard(
    new Reflector(),
    databases,
    standing as unknown as StandingService,
  );
  const run = (
    target: object,
    handler: string,
    auth: object | null = { userId: 'u', market: 'TR' },
  ) =>
    guard.canActivate({
      getType: () => 'http',
      getHandler: () => (target as Record<string, unknown>)[handler],
      getClass: () => target.constructor,
      switchToHttp: () => ({ getRequest: () => ({ authUser: auth ?? undefined }) }),
    } as unknown as ExecutionContext);
  return { run, findUnique, standing };
}

async function denial(promise: Promise<unknown>): Promise<AppException> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  if (!(error instanceof AppException)) throw new Error('AppException bekleniyordu');
  expect(error.getStatus()).toBe(HttpStatus.FORBIDDEN);
  return error;
}

describe('AccountStandingGuard', () => {
  const routes = new Routes();
  const orders = new OrdersRoutes();

  it('oturumsuz, personel ve askıya izinli uç veritabanına bakmaz', async () => {
    const s = setup([]);
    expect(await s.run(routes, 'plain', null)).toBe(true);
    expect(await s.run(routes, 'staff')).toBe(true);
    expect(await s.run(routes, 'allowed')).toBe(true);
    expect(await s.run(orders, 'list')).toBe(true);
    expect(s.findUnique).not.toHaveBeenCalled();
  });

  it('etkin ve kısıtlı hesap genel uçları kullanır; kısıtlı yeni yayın yapamaz', async () => {
    const until = new Date(NOW + 5 * HOUR);
    const s = setup([
      { status: 'ACTIVE', restrictedUntil: null },
      { status: 'RESTRICTED', restrictedUntil: until },
      { status: 'ACTIVE', restrictedUntil: null },
      { status: 'RESTRICTED', restrictedUntil: until },
      { status: 'RESTRICTED', restrictedUntil: null },
    ]);
    expect(await s.run(routes, 'plain')).toBe(true);
    expect(await s.run(routes, 'plain')).toBe(true);
    expect(await s.run(routes, 'restrictable')).toBe(true);
    const timed = await denial(s.run(routes, 'restrictable'));
    expect(timed.key).toBe('penalties.errors.restricted');
    expect(timed.details.values).toEqual({ hours: 5 });
    expect((await denial(s.run(routes, 'restrictable'))).key).toBe(
      'penalties.errors.restrictedIndefinite',
    );
  });

  it('askıya alınan ve kapatılan hesap yalnızca izinli uçları kullanır', async () => {
    const s = setup([
      { status: 'SUSPENDED', restrictedUntil: null },
      { status: 'BANNED', restrictedUntil: null },
      { status: 'SUSPENDED', restrictedUntil: new Date(NOW + 2 * HOUR) },
    ]);
    expect((await denial(s.run(routes, 'plain'))).key).toBe('penalties.errors.suspendedIndefinite');
    expect((await denial(s.run(orders, 'create'))).key).toBe('penalties.errors.banned');
    expect((await denial(s.run(routes, 'restrictable'))).key).toBe('penalties.errors.suspended');
  });

  it('süresi dolan yaptırım kalkar ve yeni durumla karar verilir', async () => {
    const s = setup([
      { status: 'SUSPENDED', restrictedUntil: new Date(NOW - HOUR) },
      { status: 'ACTIVE', restrictedUntil: null },
    ]);
    expect(await s.run(routes, 'plain')).toBe(true);
    expect(s.standing.refresh).toHaveBeenCalledWith('TR', 'u', expect.any(Date));
  });

  it('kullanıcı bulunamazsa karar diğer katmanlara kalır', async () => {
    const s = setup([null]);
    expect(await s.run(routes, 'plain')).toBe(true);
  });
});
