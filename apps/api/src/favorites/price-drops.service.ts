import { localizedUrl } from '@argus/config';
import { createTranslator, formatMoney, slugify } from '@argus/i18n';
import { listingSlugParam, type Currency, type Market } from '@argus/types';
import { Inject, Injectable } from '@nestjs/common';
import { ENV, perMarket, type Env } from '../config/env.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { MailService } from '../mail/mail.service.js';
import { renderEmail } from '../mail/templates.js';

/** Bir e-postada en fazla bu kadar ilan listelenir (gerisi favoriler sayfasında). */
export const DIGEST_MAX_ITEMS = 20;
/** Tek taramada işlenen en fazla favori (sonraki gün kalanlar devam eder). */
export const DIGEST_BATCH = 5000;

export interface PriceDropRow {
  readonly favoriteId: string;
  readonly userId: string;
  readonly listingId: string;
  readonly title: string;
  readonly currency: string;
  readonly was: bigint;
  readonly now: bigint;
}

/**
 * Favorilerdeki fiyat düşüşü özeti (Faz 2e): günde bir kez, kullanıcı başına tek e-posta.
 * Karşılaştırma son bildirilen fiyatla (yoksa eklendiği andaki fiyatla) yapılır; bildirilen
 * fiyat kaydedilir, aynı düşüş tekrar bildirilmez. Fiyat yükselip yeniden düşerse son
 * bildirilenin altına inmedikçe e-posta gitmez (az ve anlamlı bildirim).
 */
@Injectable()
export class PriceDropService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly databases: DatabaseRouter,
    private readonly pii: PiiCrypto,
    private readonly mail: MailService,
  ) {}

  /** Fiyatı düşen favoriler; e-postası doğrulanmış, etkin kullanıcıların açık bildirimleri. */
  private async drops(market: Market): Promise<PriceDropRow[]> {
    return this.databases.db(market).$queryRaw<PriceDropRow[]>`
      SELECT f."id" AS "favoriteId", f."userId", f."listingId", l."title", l."currency",
             COALESCE(f."notifiedPriceMinor", f."priceAtSave") AS "was", l."priceMinor" AS "now"
      FROM "Favorite" f
      JOIN "Listing" l ON l."id" = f."listingId"
      JOIN "User" u ON u."id" = f."userId"
      WHERE f."notify"
        AND l."status" = 'ACTIVE'
        AND l."priceMinor" IS NOT NULL
        AND l."priceMinor" < COALESCE(f."notifiedPriceMinor", f."priceAtSave")
        AND u."status" IN ('ACTIVE', 'RESTRICTED')
        AND u."emailVerifiedAt" IS NOT NULL
      ORDER BY f."userId", l."priceMinor" - COALESCE(f."notifiedPriceMinor", f."priceAtSave")
      LIMIT ${DIGEST_BATCH}`;
  }

  /** Marketin özet taraması; gönderilen e-posta sayısını döner. */
  async digest(market: Market): Promise<number> {
    const rows = await this.drops(market);
    if (rows.length === 0) return 0;
    const db = this.databases.db(market);
    const byUser = new Map<string, PriceDropRow[]>();
    for (const row of rows) byUser.set(row.userId, [...(byUser.get(row.userId) ?? []), row]);
    const users = await db.user.findMany({
      where: { id: { in: [...byUser.keys()] } },
      select: {
        id: true,
        locale: true,
        emailEnc: true,
        profile: { select: { displayName: true } },
      },
    });
    const baseUrl = perMarket(this.env, 'APP_BASE_URL', market);
    let sent = 0;
    for (const user of users) {
      const drops = byUser.get(user.id) ?? [];
      const locale = user.locale;
      const t = createTranslator(locale);
      const money = (amount: bigint, currency: string) =>
        formatMoney({ amountMinor: Number(amount), currency: currency as Currency }, locale);
      // Önce bildirilen fiyat kaydedilir: e-posta arka planda gider; tarama tekrar çalışırsa
      // aynı düşüş ikinci kez gönderilmez (en fazla bir kez, gerekirse hiç).
      await db.$transaction(
        drops.map((d) =>
          db.favorite.update({
            where: { id: d.favoriteId },
            data: { notifiedPriceMinor: d.now },
          }),
        ),
      );
      this.mail.sendInBackground({
        to: this.pii.decrypt(market, user.emailEnc),
        ...renderEmail(locale, 'priceDrops', {
          name: user.profile?.displayName ?? '',
          actionUrl: localizedUrl(baseUrl, locale, 'accountFavorites'),
          values: { count: drops.length },
          items: drops.slice(0, DIGEST_MAX_ITEMS).map((d) => ({
            text: t('email.priceDrops.item', {
              title: d.title,
              old: money(d.was, d.currency),
              new: money(d.now, d.currency),
            }),
            url: localizedUrl(baseUrl, locale, 'listing', undefined, {
              slug: listingSlugParam(slugify(d.title), d.listingId),
            }),
          })),
        }),
      });
      sent++;
    }
    return sent;
  }
}
