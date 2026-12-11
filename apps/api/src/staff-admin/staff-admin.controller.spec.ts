import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../auth/auth.types.js';
import { STAFF_ROLE } from '../staff/staff.guard.js';
import type { AuditLogService } from './audit-log.service.js';
import type { BusinessReviewService } from './business-review.service.js';
import {
  BusinessReviewController,
  businessRejectSchema,
  StaffRolesController,
  staffRolesSchema,
  StaffUsersController,
} from './staff-admin.controller.js';
import type { StaffUsersService } from './staff-users.service.js';

const user = { userId: 'u', market: 'TR' } as AuthUser;
const meta = { ip: '127.0.0.1', userAgent: 'vitest' };
const ID = '0193a5b2-7c1e-7f00-8a00-000000000001';

describe('personel ve kullanıcı yönetimi uçları', () => {
  it('roller: arama birçok role açık, roller ve denetim ADMIN, belge RISK', () => {
    expect(Reflect.getMetadata(STAFF_ROLE, StaffUsersController)).toEqual([
      'MODERATOR',
      'SUPPORT',
      'ARBITER',
      'RISK',
      'FINANCE',
    ]);
    expect(Reflect.getMetadata(STAFF_ROLE, StaffRolesController)).toEqual(['ADMIN']);
    expect(Reflect.getMetadata(STAFF_ROLE, BusinessReviewController)).toEqual(['RISK']);
  });

  it('kullanıcı arama sorguyu süzer', async () => {
    const s = { search: vi.fn(), detail: vi.fn(), setRoles: vi.fn() };
    const c = new StaffUsersController(s as unknown as StaffUsersService);
    await c.search('bg', ' ali ', 'BANNED', '1', '2');
    await c.search('tr', ['x'], 'ROOT', 'yes', '-1');
    await c.search('tr', '   ', undefined, undefined, undefined);
    expect(s.search.mock.calls).toEqual([
      ['BG', { q: 'ali', status: 'BANNED', staffOnly: true, page: 2 }],
      ['TR', { q: undefined, status: undefined, staffOnly: false, page: 0 }],
      ['TR', { q: undefined, status: undefined, staffOnly: false, page: 0 }],
    ]);
    await c.detail('tr', ID, user, meta);
    expect(s.detail).toHaveBeenCalledWith('TR', ID, user, meta);
  });

  it('roller ve denetim kaydı', async () => {
    const users = { setRoles: vi.fn() };
    const audit = { list: vi.fn() };
    const c = new StaffRolesController(
      users as unknown as StaffUsersService,
      audit as unknown as AuditLogService,
    );
    await c.roles('tr', ID, { roles: ['FINANCE'], markets: ['TR'] }, user, meta);
    expect(users.setRoles).toHaveBeenCalledWith(
      'TR',
      ID,
      { roles: ['FINANCE'], markets: ['TR'] },
      user,
      meta,
    );
    await c.audit('tr', 'kyc', ` tr_${ID} `, 'x'.repeat(80), '2026-12-01', 5, '3');
    expect(audit.list).toHaveBeenCalledWith('TR', {
      action: 'kyc',
      actor: `tr_${ID}`,
      target: 'x'.repeat(60),
      from: '2026-12-01',
      to: undefined,
      page: 3,
    });
  });

  it('kurumsal inceleme uçları', async () => {
    const s = { queue: vi.fn(), detail: vi.fn(), approve: vi.fn(), reject: vi.fn() };
    const c = new BusinessReviewController(s as unknown as BusinessReviewService);
    await c.queue('tr', 'APPROVED', '1');
    await c.queue('tr', 'DRAFT', undefined);
    expect(s.queue.mock.calls).toEqual([
      ['TR', 'APPROVED', 1],
      ['TR', 'PENDING', 0],
    ]);
    await c.detail('tr', ID, user, meta);
    await c.approve('tr', ID, user, meta);
    await c.reject('tr', ID, { note: 'Belge okunmuyor.' }, user, meta);
    expect(s.detail).toHaveBeenCalledWith('TR', ID, user, meta);
    expect(s.approve).toHaveBeenCalledWith('TR', ID, user, meta);
    expect(s.reject).toHaveBeenCalledWith('TR', ID, 'Belge okunmuyor.', user, meta);
  });

  it('gövde şemaları', () => {
    expect(staffRolesSchema.safeParse({ roles: ['FINANCE'], markets: ['TR'] }).success).toBe(true);
    expect(staffRolesSchema.safeParse({ roles: ['ROOT'], markets: [] }).success).toBe(false);
    expect(staffRolesSchema.safeParse({ roles: [], markets: ['DE'] }).success).toBe(false);
    expect(businessRejectSchema.safeParse({ note: ' kısa ' }).success).toBe(false);
    expect(businessRejectSchema.safeParse({ note: 'Belge okunmuyor.' }).success).toBe(true);
  });
});
