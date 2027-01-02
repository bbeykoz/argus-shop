import { FAQ_CUSTOM_MAX, FAQ_GROUPS, getMarketConfig } from '@argus/config';
import { getMessages } from '@argus/i18n';
import { encodeId, LOCALES } from '@argus/types';
import { memoryRouter } from '../../test/memory-db.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import { testEnv } from '../test-env.js';
import { draftText, faqValues, siteText } from './faq-items.js';
import { FaqService, type FaqInput } from './faq.service.js';

const STAFF_ID = '0193a5b2-7c1e-7f00-8a00-0000000000aa';
const STAFF: AuthUser = {
  userId: STAFF_ID,
  publicId: encodeId('TR', STAFF_ID),
  market: 'TR',
  sessionId: STAFF_ID,
};
const META = { ip: '127.0.0.1', userAgent: 'vitest' };
const KEYS = FAQ_GROUPS.flatMap((group) => [...group.items]);

function setup() {
  const { dbs, router } = memoryRouter();
  const databases = router as unknown as DatabaseRouter;
  const service = new FaqService(databases, new AuditService(new PiiCrypto(testEnv())));
  const shown = async (topic: string, locale: 'tr' | 'bg' | 'en' = 'tr') =>
    (await service.list('TR', locale)).groups.find((group) => group.id === topic)?.items ?? [];
  return { db: dbs.TR, service, shown };
}

const input = (extra: Partial<FaqInput> = {}): FaqInput => ({
  topic: 'selling',
  hidden: false,
  texts: [{ locale: 'tr', question: 'Fatura kesiyor musunuz?', answer: 'Evet, e-arşiv fatura.' }],
  ...extra,
});

describe('hazır sorular', () => {
  it('her sorunun üç dilde metni var, fazlası yok; değerler metne yerleşir', () => {
    for (const locale of LOCALES) {
      expect(Object.keys(getMessages(locale).info.faq.items).sort()).toEqual([...KEYS].sort());
      const config = getMarketConfig('TR');
      for (const key of KEYS) {
        expect(siteText(key, locale, config).answer, `${locale} ${key}`).not.toMatch(/[{}]/);
      }
      expect(siteText('commission', locale, config).answer).toContain(
        faqValues(config, locale).commission,
      );
      // Düzenlenecek metinde sayı değil adı durur.
      expect(draftText('commission', locale).answer).toContain('{commission}');
      expect(draftText('delete', locale).answer).toContain('{deleteDays}');
      expect(draftText('delete', locale).answer).not.toContain('777');
    }
  });

  it('kapıda ödeme yalnızca açık olduğu markette', async () => {
    const { service } = setup();
    const ids = async (market: 'TR' | 'BG') =>
      (await service.list(market, 'tr')).groups.flatMap((g) => g.items.map((i) => i.id));
    expect(await ids('BG')).toContain('cod');
    expect(await ids('TR')).not.toContain('cod');
    expect(await ids('TR')).toHaveLength(KEYS.length - 1);
  });
});

describe('panelden yönetim (ADR-0153)', () => {
  it('hazır sorunun metni bir dilde değişir, öteki dillerde sitenin metni kalır', async () => {
    const { db, service, shown } = setup();
    await service.update(
      'TR',
      STAFF,
      'commission',
      input({
        texts: [{ locale: 'tr', question: 'Komisyon ne kadar?', answer: 'Yalnızca {commission}.' }],
      }),
      META,
    );
    const rate = faqValues(getMarketConfig('TR'), 'tr').commission;
    expect((await shown('selling')).find((item) => item.id === 'commission')).toEqual({
      id: 'commission',
      question: 'Komisyon ne kadar?',
      answer: `Yalnızca ${rate}.`,
    });
    expect((await shown('selling', 'en')).find((i) => i.id === 'commission')?.question).toBe(
      getMessages('en').info.faq.items.commission.q,
    );
    // Yeri değişmez.
    expect((await shown('selling')).map((item) => item.id)).toEqual([
      'listingFee',
      'commission',
      'payout',
      'store',
    ]);
    expect(db.auditLog.rows).toMatchObject([
      { action: 'faq.changed', actorId: STAFF_ID, metadata: { change: 'updated' } },
    ]);

    await service.remove('TR', STAFF, 'commission', META);
    expect((await shown('selling'))[1]?.question).toBe(
      getMessages('tr').info.faq.items.commission.q,
    );
  });

  it('gizlenen soru sitede yok, panelde durur', async () => {
    const { service, shown } = setup();
    await service.update(
      'TR',
      STAFF,
      'phone',
      input({ topic: 'account', hidden: true, texts: [] }),
      META,
    );
    expect((await shown('account')).map((item) => item.id)).toEqual(['delete']);
    const view = await service.adminView('TR');
    expect(view.items.find((item) => item.ref === 'phone')).toMatchObject({
      hidden: true,
      builtIn: true,
      texts: {},
    });
    expect(view.items.find((item) => item.ref === 'cod')).toMatchObject({ offered: false });
  });

  it('yeni soru başlığın sonuna eklenir, eksik dilde varsayılan dil görünür, silinir', async () => {
    const { service, shown } = setup();
    const { ref } = await service.create('TR', STAFF, input(), META);
    expect((await shown('selling')).at(-1)).toMatchObject({ id: ref });
    expect((await shown('selling', 'en')).at(-1)?.question).toBe('Fatura kesiyor musunuz?');

    await service.update('TR', STAFF, ref, input({ topic: 'safety' }), META);
    expect((await shown('safety')).at(-1)).toMatchObject({ id: ref });
    await service.remove('TR', STAFF, ref, META);
    expect((await shown('safety')).some((item) => item.id === ref)).toBe(false);
    await expect(service.remove('TR', STAFF, ref, META)).rejects.toMatchObject({ status: 404 });
  });

  it('sıra değişir; eskimiş liste reddedilir', async () => {
    const { service, shown } = setup();
    const { ref } = await service.create('TR', STAFF, input(), META);
    const refs = [ref, 'store', 'listingFee', 'commission', 'payout'];
    await service.order('TR', STAFF, 'selling', refs, META);
    expect((await shown('selling')).map((item) => item.id)).toEqual(refs);
    for (const stale of [refs.slice(1), [...refs.slice(1), 'store'], [...refs.slice(1), 'phone']]) {
      await expect(service.order('TR', STAFF, 'selling', stale, META)).rejects.toMatchObject({
        key: 'info.errors.faqChanged',
      });
    }
  });

  it('tanınmayan değer, tekrar eden dil, eksik varsayılan dil ve sınır reddedilir', async () => {
    const { db, service } = setup();
    const text = input().texts[0]!;
    const create = (texts: FaqInput['texts']) =>
      service.create('TR', STAFF, input({ texts }), META);
    await expect(create([{ ...text, answer: 'Kesinti {komisyon}.' }])).rejects.toMatchObject({
      key: 'info.errors.faqUnknownValue',
      details: {
        values: { value: '{komisyon}' },
        fields: [{ field: 'texts.0.answer', code: 'invalid_value' }],
      },
    });
    await expect(create([text, text])).rejects.toMatchObject({ status: 400 });
    await expect(create([{ ...text, locale: 'en' }])).rejects.toMatchObject({
      key: 'info.errors.faqDefaultLocale',
    });
    await expect(service.update('TR', STAFF, 'yok', input(), META)).rejects.toMatchObject({
      status: 404,
    });
    expect(db.faqItem.rows).toHaveLength(0);
    for (let n = 0; n < FAQ_CUSTOM_MAX; n += 1) await create([text]);
    await expect(create([text])).rejects.toMatchObject({ key: 'info.errors.faqTooMany' });
  });
});
