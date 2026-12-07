import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { authFor, rejection } from '../../test/kyc-helpers.js';
import { KYC_LEVEL, RequireKycGuard } from './require-kyc.guard.js';

function context(required: number | undefined, auth: unknown) {
  const handler = () => undefined;
  if (required) Reflect.defineMetadata(KYC_LEVEL, required, handler);
  return {
    getHandler: () => handler,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => ({ authUser: auth }) }),
  } as unknown as ExecutionContext;
}

function guard(level: number | null) {
  const db = {
    user: { findUnique: vi.fn(async () => (level === null ? null : { kycLevel: level })) },
  };
  return new RequireKycGuard(new Reflector(), { db: () => db } as never);
}

describe('RequireKycGuard', () => {
  it('seviye istenmeyen uçta geçer', async () => {
    await expect(guard(0).canActivate(context(undefined, undefined))).resolves.toBe(true);
  });

  it('kimliksiz istekte geçmez', async () => {
    await expect(guard(3).canActivate(context(1, undefined))).resolves.toBe(false);
  });

  it('seviye yeterliyse geçer, değilse 403 ve gereken seviye', async () => {
    await expect(guard(2).canActivate(context(2, authFor('TR')))).resolves.toBe(true);
    const error = await rejection(guard(1).canActivate(context(2, authFor('TR'))));
    expect(error.key).toBe('kyc.errors.levelRequired');
    expect(error.getStatus()).toBe(403);
    expect(error.details.values).toEqual({ level: 2 });
    expect((await rejection(guard(null).canActivate(context(1, authFor('BG'))))).key).toBe(
      'kyc.errors.levelRequired',
    );
  });
});
