import { createHash } from 'node:crypto';
import { HttpStatus } from '@nestjs/common';
import { AppException } from '../common/app.exception.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Database } from '../infra/database-router.js';

const isUniqueViolation = (error: unknown) =>
  (error as { code?: unknown } | null)?.code === 'P2002';

const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,120}$/;

/** `Idempotency-Key` başlığı zorunlu olan uçlar için denetim. */
export function assertIdempotencyKey(key: string | undefined): asserts key is string {
  if (!key || !IDEMPOTENCY_KEY.test(key)) {
    throw new AppException('payment.errors.idempotencyKeyRequired', HttpStatus.BAD_REQUEST);
  }
}

/** İstek gövdesinin kararlı özeti (anahtar sırası önemsiz). */
export function requestHash(value: unknown): string {
  const stable = (v: unknown): unknown =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, stable((v as Record<string, unknown>)[k])]),
        )
      : Array.isArray(v)
        ? v.map(stable)
        : v;
  return createHash('sha256')
    .update(JSON.stringify(stable(value) ?? null))
    .digest('hex');
}

/**
 * Tekrar korumalı çalıştırma (ADR-0030): aynı `scope` + `key` ikinci kez gelirse iş yeniden
 * yapılmaz, ilk yanıt döner. Aynı anahtar başka gövdeyle gelirse 422; ilki sürüyorsa 409.
 * İş hata verirse anahtar silinir, istemci tekrar deneyebilir. Yanıt JSON'a çevrilebilir olmalı.
 */
export async function idempotent<T>(
  db: Database,
  scope: string,
  key: string,
  hash: string,
  work: () => Promise<T>,
): Promise<T> {
  try {
    await db.idempotencyKey.create({ data: { scope, key, requestHash: hash } });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const existing = await db.idempotencyKey.findUnique({ where: { scope_key: { scope, key } } });
    if (!existing) throw new AppException('payment.errors.conflict', HttpStatus.CONFLICT);
    if (existing.requestHash !== hash) {
      throw new AppException('payment.errors.idempotencyMismatch', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    if (existing.response === null) {
      throw new AppException('payment.errors.conflict', HttpStatus.CONFLICT);
    }
    return existing.response as T;
  }
  try {
    const result = await work();
    await db.idempotencyKey.update({
      where: { scope_key: { scope, key } },
      data: { response: (result ?? null) as Prisma.InputJsonValue },
    });
    return result;
  } catch (error) {
    await db.idempotencyKey.deleteMany({ where: { scope, key } });
    throw error;
  }
}
