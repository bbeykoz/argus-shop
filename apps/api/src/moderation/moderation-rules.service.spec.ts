import { memoryRouter } from '../../test/memory-db.js';
import { OTHER_ID, authFor, meta, rejection } from '../../test/kyc-helpers.js';
import { AuditService } from '../audit/audit.service.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import { testEnv } from '../test-env.js';
import { ModerationRulesService } from './moderation-rules.service.js';
import { foldRule } from './scanner.js';
import { SEED_RULES } from './seed/rules.js';

const ADMIN = { ...authFor('BG'), userId: OTHER_ID };

function setup() {
  const { dbs, router } = memoryRouter();
  const audit = new AuditService(new PiiCrypto(testEnv()));
  const service = new ModerationRulesService(router as unknown as DatabaseRouter, audit);
  return { dbs, service };
}

describe('başlangıç listesi', () => {
  it('her kural geçerli ve katlanmış biçimi tekil', () => {
    const folded = SEED_RULES.map((r) => foldRule(r.term, r.locale));
    expect(new Set(folded).size).toBe(folded.length);
    for (const value of folded) expect(value.split(' ')[0]!.length).toBeGreaterThanOrEqual(2);
  });

  it('her neden üç dilde temsil edilir', () => {
    const reasons = new Set(SEED_RULES.map((r) => r.reason));
    for (const reason of reasons) {
      const locales = new Set(SEED_RULES.filter((r) => r.reason === reason).map((r) => r.locale));
      expect(locales.has('tr') || locales.has(null)).toBe(true);
      expect(locales.has('bg')).toBe(true);
      expect(locales.has('en') || locales.has(null)).toBe(true);
    }
  });
});

describe('ModerationRulesService', () => {
  it('seed: eksikleri ekler, değiştirileni ezmez, market süzgecine uyar', async () => {
    const { dbs, service } = setup();
    const rules = [
      { term: 'Kokain', locale: null, reason: 'DRUGS', action: 'BLOCK' },
      { term: 'iddaa kuponu', locale: 'tr', reason: 'GAMBLING', action: 'REVIEW', markets: ['TR'] },
    ] as const;
    expect(await service.seed('TR', rules)).toBe(2);
    expect(await service.seed('BG', rules)).toBe(1);
    const [row] = await dbs.TR.moderationRule.findMany({ where: { folded: 'kokain' } });
    await dbs.TR.moderationRule.update({ where: { id: row!.id }, data: { active: false } });
    expect(await service.seed('TR', rules)).toBe(0);
    expect(await dbs.TR.moderationRule.findUnique({ where: { id: row!.id } })).toMatchObject({
      active: false,
    });
    expect(await dbs.TR.auditLog.count({ where: { action: 'moderation.rules_seeded' } })).toBe(1);
  });

  it('kural kümesi önbellekte; değişiklik önbelleği boşaltır', async () => {
    const { dbs, service } = setup();
    await service.seed('TR', [{ term: 'kokain', locale: null, reason: 'DRUGS', action: 'BLOCK' }]);
    expect((await service.ruleSet('TR')).size).toBe(1);
    await dbs.TR.moderationRule.create({
      data: { term: 'eroin', folded: 'eroin', action: 'BLOCK', reason: 'DRUGS' },
    });
    expect((await service.ruleSet('TR')).size).toBe(1);
    service.invalidate('TR');
    expect((await service.ruleSet('TR')).size).toBe(2);
    // Kapalı kural kümeye girmez.
    const { id } = await service.create(
      'TR',
      { term: 'tabanca', locale: 'tr', wholeWord: false, action: 'REVIEW', reason: 'WEAPONS' },
      ADMIN,
      meta,
    );
    expect((await service.ruleSet('TR')).size).toBe(3);
    await service.update('TR', id, { active: false }, ADMIN, meta);
    expect((await service.ruleSet('TR')).size).toBe(2);
  });

  it('oluşturma: katlanmış biçimle tekillik, kısa terim, denetim kaydı', async () => {
    const { dbs, service } = setup();
    const input = {
      term: ' Şarap ',
      locale: 'tr',
      wholeWord: true,
      action: 'REVIEW',
      reason: 'ALCOHOL',
    } as const;
    const { id } = await service.create('TR', input, ADMIN, meta);
    expect(await dbs.TR.moderationRule.findUnique({ where: { id } })).toMatchObject({
      term: 'Şarap',
      folded: 'sarap',
      wholeWord: true,
    });
    const duplicate = await rejection(
      service.create('TR', { ...input, term: 'SARAP', locale: null }, ADMIN, meta),
    );
    expect(duplicate.key).toBe('moderation.errors.ruleExists');
    const short = await rejection(service.create('TR', { ...input, term: 'x b' }, ADMIN, meta));
    expect(short.key).toBe('moderation.errors.termTooShort');
    expect(
      await dbs.TR.auditLog.findFirst({ where: { action: 'moderation.rule_created' } }),
    ).toMatchObject({ actorId: OTHER_ID, targetId: id, metadata: { actorMarket: 'BG' } });
  });

  it('güncelleme: terim yeniden katlanır, çakışma ve bulunamadı', async () => {
    const { dbs, service } = setup();
    const base = { locale: 'tr', wholeWord: false, action: 'REVIEW', reason: 'OTHER' } as const;
    const a = await service.create('TR', { ...base, term: 'replika' }, ADMIN, meta);
    await service.create('TR', { ...base, term: 'imitasyon' }, ADMIN, meta);
    await service.update('TR', a.id, { term: 'Birebir Kopya', action: 'BLOCK' }, ADMIN, meta);
    expect(await dbs.TR.moderationRule.findUnique({ where: { id: a.id } })).toMatchObject({
      term: 'Birebir Kopya',
      folded: 'birebir kopya',
      action: 'BLOCK',
    });
    await service.update('TR', a.id, { locale: 'bg' }, ADMIN, meta);
    expect(await dbs.TR.moderationRule.findUnique({ where: { id: a.id } })).toMatchObject({
      locale: 'bg',
    });
    const clash = await rejection(service.update('TR', a.id, { term: 'İmitasyon' }, ADMIN, meta));
    expect(clash.key).toBe('moderation.errors.ruleExists');
    // Kendi terimiyle güncellemek çakışma değildir.
    await service.update('TR', a.id, { term: 'birebir kopya' }, ADMIN, meta);
    const missing = await rejection(service.update('TR', 'nope', { active: true }, ADMIN, meta));
    expect(missing.key).toBe('moderation.errors.ruleNotFound');
  });

  it('silme ve listeleme (süzgeç, arama, sayfa)', async () => {
    const { dbs, service } = setup();
    await service.seed('TR');
    const all = await service.list('TR', {});
    expect(all.items).toHaveLength(50);
    expect(all.nextCursor).toEqual(all.items.at(-1)?.id);
    const next = await service.list('TR', { cursor: all.nextCursor! });
    expect(next.items[0]?.id).not.toBe(all.items[0]?.id);
    const drugs = await service.list('TR', { reason: 'DRUGS', action: 'BLOCK', active: true });
    expect(drugs.items.every((r) => r.reason === 'DRUGS' && r.action === 'BLOCK')).toBe(true);
    const found = await service.list('TR', { q: 'ŞARAP' });
    expect(found.items.map((r) => r.term)).toEqual(['şarap']);

    const id = found.items[0]!.id;
    await service.remove('TR', id, ADMIN, meta);
    expect(await dbs.TR.moderationRule.findUnique({ where: { id } })).toBeNull();
    expect(
      await dbs.TR.auditLog.findFirst({ where: { action: 'moderation.rule_deleted' } }),
    ).toMatchObject({ metadata: { term: 'şarap', reason: 'ALCOHOL' } });
    expect((await rejection(service.remove('TR', id, ADMIN, meta))).key).toBe(
      'moderation.errors.ruleNotFound',
    );
  });

  it('deneme: metin kaydedilmeden iletişim ve kural sonuçları', async () => {
    const { service } = setup();
    await service.seed('BG');
    const result = await service.test('BG', 'Продавам пистолет, 0888 123 456', 'bg');
    expect(result.contacts).toEqual(['phone']);
    expect(result.terms).toEqual([
      expect.objectContaining({ action: 'REVIEW', reason: 'WEAPONS' }),
    ]);
  });
});
