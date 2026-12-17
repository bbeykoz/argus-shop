import type { Market } from '@argus/types';
import type { SettingChange, SettingsView } from '../lib/settings';
import { api, type ApiResult } from './api';
import { adminPath } from './moderation';

/** Market ayarları (`/v1/admin/:market/settings`, ADMIN, ADR-0064). */
export function loadSettings(market: Market): Promise<ApiResult<SettingsView>> {
  return api<SettingsView>(adminPath(market, '/settings'));
}

/** Değişiklik geçmişi (son 100); `section` verilirse yalnızca o bölüm. */
export function loadSettingsHistory(
  market: Market,
  section?: string,
): Promise<ApiResult<{ readonly changes: readonly SettingChange[] }>> {
  const query = section ? `?${new URLSearchParams({ section }).toString()}` : '';
  return api(adminPath(market, `/settings/history${query}`));
}
