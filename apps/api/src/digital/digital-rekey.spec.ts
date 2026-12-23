import { describe, expect, it, vi } from 'vitest';
import { testEnv } from '../test-env.js';
import { DigitalCrypto } from './digital-crypto.service.js';
import { DigitalRekeyService, REKEY_BUDGET_MS, REKEY_PAGE } from './digital-rekey.service.js';

const KEY = (n: number) => Buffer.alloc(32, n).toString('base64');
const OLD = new DigitalCrypto(testEnv({ DIGITAL_ENC_KEY_TR: KEY(9) }));
const ROTATED = new DigitalCrypto(
  testEnv({ DIGITAL_ENC_KEY_TR: KEY(10), DIGITAL_ENC_KEY_PREVIOUS_TR: KEY(9) }),
);

type Code = { id: string; listingId: string; codeEnc: string };
type Order = { id: string; accountEnc: string | null };

/** Bellekte tablo: `findMany` önek ve imleç koşulunu uygular, `updateMany` koşullu yazar. */
function fakeDb(codes: Code[], orders: Order[]) {
  const page = <R extends { id: string }>(
    rows: R[],
    field: keyof R,
    where: { NOT: Record<string, { startsWith: string }>; id?: { gt: string } },
  ) => {
    const prefix = Object.values(where.NOT)[0]!.startsWith;
    return rows
      .filter((r) => typeof r[field] === 'string' && !(r[field] as string).startsWith(prefix))
      .filter((r) => !where.id || r.id > where.id.gt)
      .sort((a, b) => a.id.localeCompare(b.id))
      .slice(0, REKEY_PAGE);
  };
  const update = <R extends { id: string }>(
    rows: R[],
    field: keyof R,
    args: { where: Record<string, unknown>; data: Record<string, unknown> },
  ) => {
    const row = rows.find(
      (r) => r.id === args.where.id && r[field] === args.where[field as string],
    );
    if (!row) return { count: 0 };
    Object.assign(row, args.data);
    return { count: 1 };
  };
  return {
    digitalCode: {
      findMany: vi.fn(async (args: { where: never }) => page(codes, 'codeEnc', args.where)),
      updateMany: vi.fn(async (args: never) => update(codes, 'codeEnc', args)),
    },
    order: {
      findMany: vi.fn(async (args: { where: never }) => page(orders, 'accountEnc', args.where)),
      updateMany: vi.fn(async (args: never) => update(orders, 'accountEnc', args)),
    },
  };
}

const id = (n: number) => `0193a000-0000-7000-8000-${String(n).padStart(12, '0')}`;

describe('DigitalRekeyService', () => {
  it('eski anahtarla yazılan kod ve hesap bilgilerini güncel anahtarla yazar', async () => {
    const codes: Code[] = [
      { id: id(1), listingId: 'l1', codeEnc: OLD.encrypt('TR', 'code:l1', 'AAAA') },
      { id: id(2), listingId: 'l1', codeEnc: ROTATED.encrypt('TR', 'code:l1', 'BBBB') },
    ];
    const orders: Order[] = [
      { id: id(3), accountEnc: OLD.encrypt('TR', `account:${id(3)}`, 'parola') },
      { id: id(4), accountEnc: null },
    ];
    const db = fakeDb(codes, orders);
    const service = new DigitalRekeyService({ db: () => db } as never, ROTATED);

    await expect(service.rekey('TR')).resolves.toEqual({ rekeyed: 2, failed: 0 });
    expect(codes.every((c) => !ROTATED.isStale('TR', c.codeEnc))).toBe(true);
    expect(ROTATED.decrypt('TR', 'code:l1', codes[0]!.codeEnc)).toBe('AAAA');
    expect(ROTATED.decrypt('TR', `account:${id(3)}`, orders[0]!.accountEnc!)).toBe('parola');
    expect(db.order.findMany.mock.calls[0]?.[0]).toMatchObject({
      where: { accountEnc: { not: null } },
    });
    // Tekrar çalıştırma bir şey yapmaz.
    await expect(service.rekey('TR')).resolves.toEqual({ rekeyed: 0, failed: 0 });
  });

  it('eski anahtar tanımlı değilse veritabanına dokunmaz', async () => {
    const db = fakeDb([], []);
    const service = new DigitalRekeyService({ db: () => db } as never, ROTATED);
    await expect(service.rekey('BG')).resolves.toEqual({ rekeyed: 0, failed: 0 });
    expect(db.digitalCode.findMany).not.toHaveBeenCalled();
  });

  it('açılamayan satırı sayar ve sonrakilere devam eder; sayfalar imleçle gezilir', async () => {
    const codes: Code[] = Array.from({ length: REKEY_PAGE + 1 }, (_, i) => ({
      id: id(i + 1),
      listingId: 'l1',
      codeEnc: OLD.encrypt('TR', 'code:l1', `C${i}`),
    }));
    codes[0]!.codeEnc = OLD.encrypt('TR', 'code:other', 'X');
    const db = fakeDb(codes, []);
    const service = new DigitalRekeyService({ db: () => db } as never, ROTATED);
    await expect(service.rekey('TR')).resolves.toEqual({ rekeyed: REKEY_PAGE, failed: 1 });
    expect(db.digitalCode.findMany).toHaveBeenCalledTimes(2);
  });

  it('süre sınırı dolunca durur, kalanlar sonraki çalıştırmaya kalır', async () => {
    const codes: Code[] = [
      { id: id(1), listingId: 'l1', codeEnc: OLD.encrypt('TR', 'code:l1', 'AAAA') },
    ];
    const db = fakeDb(codes, []);
    const service = new DigitalRekeyService({ db: () => db } as never, ROTATED);
    let now = 0;
    const clock = () => {
      const value = now;
      now += REKEY_BUDGET_MS;
      return value;
    };
    await expect(service.rekey('TR', clock)).resolves.toEqual({ rekeyed: 0, failed: 0 });
    expect(db.digitalCode.findMany).not.toHaveBeenCalled();
  });
});
