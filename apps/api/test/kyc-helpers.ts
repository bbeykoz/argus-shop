import { AppException } from '../src/common/app.exception.js';

/** Birim testleri için ortak yardımcılar (üretim kodunda kullanılmaz). */
export const USER_ID = '0193a5b2-7c1e-7f00-8a00-0123456789ab';
export const OTHER_ID = '0193a5b2-7c1e-7f00-8a00-0123456789ac';
export const meta = { ip: '1.2.3.4', userAgent: 'ua' };

export function authFor(market: 'TR' | 'BG') {
  return {
    userId: USER_ID,
    publicId: `${market.toLowerCase() as 'tr' | 'bg'}_${USER_ID}`,
    market,
    sessionId: USER_ID,
  } as const;
}

export async function rejection(promise: Promise<unknown>): Promise<AppException> {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(AppException);
  return error as AppException;
}
