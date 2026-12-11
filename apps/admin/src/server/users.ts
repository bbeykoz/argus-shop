import type { Market } from '@argus/types';
import {
  AUDIT_QUERY_KEYS,
  queryString,
  USER_QUERY_KEYS,
  type AuditPage,
  type BusinessDetail,
  type BusinessSummary,
  type BusinessView,
  type UserDetail,
  type UserPage,
} from '../lib/users';
import { api, type ApiResult } from './api';
import { adminPath } from './moderation';

type Params = Readonly<Record<string, string | string[] | undefined>>;

/** Personel ve kullanıcı yönetimi okuma uçları (ADR-0052). */
export function loadUsers(market: Market, params: Params): Promise<ApiResult<UserPage>> {
  return api<UserPage>(adminPath(market, `/users${queryString(params, USER_QUERY_KEYS)}`));
}

export function loadUser(market: Market, id: string): Promise<ApiResult<UserDetail>> {
  return api<UserDetail>(adminPath(market, `/users/${encodeURIComponent(id)}`));
}

export function loadBusinessQueue(
  market: Market,
  view: BusinessView,
  page: number,
): Promise<ApiResult<{ readonly items: readonly BusinessSummary[]; readonly hasMore: boolean }>> {
  return api(adminPath(market, `/business-reviews?status=${view}&page=${page}`));
}

export function loadBusiness(market: Market, userId: string): Promise<ApiResult<BusinessDetail>> {
  return api<BusinessDetail>(adminPath(market, `/business-reviews/${encodeURIComponent(userId)}`));
}

export function loadAuditLog(market: Market, params: Params): Promise<ApiResult<AuditPage>> {
  return api<AuditPage>(adminPath(market, `/audit-log${queryString(params, AUDIT_QUERY_KEYS)}`));
}
