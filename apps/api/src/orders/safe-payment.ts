import { getMarketConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { perMarket, type Env } from '../config/env.js';

/** Güvenli ödeme açık mı: ortam değişkeni (`PAYMENTS_ENABLED_*`) varsa o, yoksa market ayarı. */
export function safePaymentEnabled(env: Env, market: Market): boolean {
  return perMarket(env, 'PAYMENTS_ENABLED', market) ?? getMarketConfig(market).payments.enabled;
}
