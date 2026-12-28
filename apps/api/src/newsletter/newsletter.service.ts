import { timingSafeEqual } from 'node:crypto';
import { getMarketConfig, localizedUrl } from '@argus/config';
import { isMarket, type Locale, type Market } from '@argus/types';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ENV, perMarket, type Env } from '../config/env.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { MailService, type OutgoingMail } from '../mail/mail.service.js';
import { recordConsents } from '../privacy/consents.js';
import {
  itemCount,
  NewsletterContentService,
  type NewsletterContent,
} from './newsletter-content.service.js';
import { renderNewsletter } from './newsletter-mail.js';
import { isDue, localMoment } from './newsletter-schedule.js';

export const BATCH = 200;
const RECENT_ISSUES = 12;
const FIRST_ID = '00000000-0000-0000-0000-000000000000';
const TOKEN = /^(tr|bg)\.([0-9a-f-]{36})\.([\w-]{43})$/;

interface Recipient {
  readonly id: string;
  readonly locale: Locale;
  readonly emailEnc: string;
}

/**
 * Haftalık bülten (rakip 3a, ADR-0122). Yalnızca pazarlama izni açık, e-postası doğrulanmış
 * etkin üyelere; haftada en çok bir sayı. Her e-postada tek tıkla çıkış vardır, çıkış rıza
 * kaydı olarak yazılır.
 */
@Injectable()
export class NewsletterService {
  private readonly logger = new Logger(NewsletterService.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly content: NewsletterContentService,
    private readonly pii: PiiCrypto,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  // --- Gönderim ------------------------------------------------------------------------------

  /** Saat başı çalışır; günü gelmediyse veya haftanın sayısı bittiyse hiçbir şey yapmaz. */
  async run(market: Market, now = new Date()): Promise<number> {
    const config = getMarketConfig(market);
    const { newsletter } = config;
    if (!newsletter.enabled) return 0;
    const db = this.databases.db(market);
    const moment = localMoment(now, config.timeZone);
    const where = { week: moment.week };
    let issue = await db.newsletterIssue.findUnique({ where });
    // Yarıda kalan sayı (süreç kapandı) sonraki saatte kaldığı yerden sürer.
    if (issue ? issue.status !== 'SENDING' : !isDue(moment, newsletter)) return 0;

    const contents = new Map<Locale, NewsletterContent>();
    for (const locale of config.supportedLocales) {
      contents.set(locale, await this.content.load(market, locale, now));
    }
    if (!issue) {
      const items = itemCount(contents.get(config.defaultLocale)!);
      const enough = items >= newsletter.minItems;
      issue = await db.newsletterIssue.create({
        data: {
          ...where,
          itemCount: items,
          startedAt: now,
          ...(enough ? {} : { status: 'SKIPPED' as const, finishedAt: now }),
        },
      });
      if (!enough) return 0;
    }

    let cursor = issue.cursor ?? FIRST_ID;
    let sent = 0;
    for (;;) {
      const batch = await this.recipients(market, cursor);
      if (batch.length === 0) break;
      const next = batch.at(-1)!.id;
      // Önce ilerleme yazılır: süreç kapanırsa kimseye iki kez gitmez (en fazla bir kez).
      // Koşullu yazım: aynı sayıyı başka bir süreç de gönderiyorsa biri durur.
      const { count } = await db.newsletterIssue.updateMany({
        where: { ...where, status: 'SENDING', cursor: cursor === FIRST_ID ? null : cursor },
        data: { cursor: next, sentCount: { increment: batch.length } },
      });
      if (count === 0) return sent;
      cursor = next;
      for (const recipient of batch) {
        const content = contents.get(recipient.locale) ?? contents.get(config.defaultLocale)!;
        this.mail.sendInBackground(this.message(market, recipient, content));
      }
      await this.mail.idle();
      sent += batch.length;
    }
    await db.newsletterIssue.update({ where, data: { status: 'SENT', finishedAt: now } });
    this.logger.log(`Bülten (${market} ${moment.week}): ${sent} e-posta`);
    return sent;
  }

  private message(market: Market, recipient: Recipient, content: NewsletterContent): OutgoingMail {
    const token = this.unsubscribeToken(market, recipient.id);
    const baseUrl = perMarket(this.env, 'APP_BASE_URL', market);
    const oneClick = new URL('/api/newsletter/unsubscribe', baseUrl);
    oneClick.searchParams.set('token', token);
    return {
      to: this.pii.decrypt(market, recipient.emailEnc),
      ...renderNewsletter({
        locale: recipient.locale,
        baseUrl,
        timeZone: getMarketConfig(market).timeZone,
        content,
        unsubscribeUrl: localizedUrl(baseUrl, recipient.locale, 'newsletterUnsubscribe', {
          token,
        }),
      }),
      // E-posta uygulamasının kendi "abonelikten çık" düğmesi (RFC 8058).
      headers: {
        'List-Unsubscribe': `<${oneClick.href}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    };
  }

  /** Son kararı "izin var" olan etkin üyeler, kimlik sırasıyla. */
  private recipients(market: Market, after: string): Promise<Recipient[]> {
    return this.databases.db(market).$queryRaw<Recipient[]>`
      SELECT u."id", u."locale"::text AS "locale", u."emailEnc"
      FROM "User" u
      JOIN LATERAL (
        SELECT c."granted" FROM "Consent" c
        JOIN "LegalDocument" d ON d."id" = c."documentId" AND d."type" = 'MARKETING_CONSENT'
        WHERE c."userId" = u."id"
        ORDER BY c."createdAt" DESC, c."id" DESC
        LIMIT 1
      ) m ON m."granted"
      WHERE u."id" > ${after}::uuid AND u."status" = 'ACTIVE' AND u."emailVerifiedAt" IS NOT NULL
      ORDER BY u."id"
      LIMIT ${BATCH}`;
  }

  private async audience(market: Market): Promise<number> {
    const [row] = await this.databases.db(market).$queryRaw<{ count: number }[]>`
      SELECT count(*)::int AS "count"
      FROM "User" u
      JOIN LATERAL (
        SELECT c."granted" FROM "Consent" c
        JOIN "LegalDocument" d ON d."id" = c."documentId" AND d."type" = 'MARKETING_CONSENT'
        WHERE c."userId" = u."id"
        ORDER BY c."createdAt" DESC, c."id" DESC
        LIMIT 1
      ) m ON m."granted"
      WHERE u."status" = 'ACTIVE' AND u."emailVerifiedAt" IS NOT NULL`;
    return row?.count ?? 0;
  }

  // --- Panel ---------------------------------------------------------------------------------

  async overview(market: Market) {
    const { enabled, weekday, hour, minItems } = getMarketConfig(market).newsletter;
    const [recipients, issues] = await Promise.all([
      this.audience(market),
      this.databases.db(market).newsletterIssue.findMany({
        orderBy: { startedAt: 'desc' },
        take: RECENT_ISSUES,
      }),
    ]);
    return {
      enabled,
      weekday,
      hour,
      minItems,
      recipients,
      issues: issues.map((issue) => ({
        week: issue.week,
        status: issue.status,
        items: issue.itemCount,
        sent: issue.sentCount,
        startedAt: issue.startedAt.toISOString(),
        finishedAt: issue.finishedAt?.toISOString() ?? null,
      })),
    };
  }

  /** Şu an gönderilse gidecek e-posta. Çıkış bağlantısı kimseye ait değildir. */
  async preview(market: Market, locale: Locale) {
    const content = await this.content.load(market, locale);
    const baseUrl = perMarket(this.env, 'APP_BASE_URL', market);
    const { subject, html } = renderNewsletter({
      locale,
      baseUrl,
      timeZone: getMarketConfig(market).timeZone,
      content,
      unsubscribeUrl: localizedUrl(baseUrl, locale, 'newsletterUnsubscribe'),
    });
    return { subject, html, items: itemCount(content) };
  }

  /** Deneme e-postası yalnızca isteyen personelin kendi adresine gider. */
  async sendTest(market: Market, locale: Locale, auth: AuthUser, meta: RequestMeta) {
    const user = await this.databases.db(auth.market).user.findUniqueOrThrow({
      where: { id: auth.userId },
      select: { emailEnc: true },
    });
    const baseUrl = perMarket(this.env, 'APP_BASE_URL', market);
    this.mail.sendInBackground({
      to: this.pii.decrypt(auth.market, user.emailEnc),
      ...renderNewsletter({
        locale,
        baseUrl,
        timeZone: getMarketConfig(market).timeZone,
        content: await this.content.load(market, locale),
        unsubscribeUrl: localizedUrl(baseUrl, locale, 'newsletterUnsubscribe'),
      }),
    });
    await this.audit.record(this.databases.db(market), market, {
      action: AUDIT_ACTIONS.newsletterTested,
      actorId: auth.userId,
      meta,
      metadata: { locale },
    });
  }

  // --- Çıkış ---------------------------------------------------------------------------------

  /** Süresiz ve durumsuz: eski e-postadaki bağlantı da çalışır. Yalnızca bülteni kapatabilir. */
  unsubscribeToken(market: Market, userId: string): string {
    return `${market.toLowerCase()}.${userId}.${this.pii.hash(market, 'unsubscribe', userId)}`;
  }

  async unsubscribe(token: string, meta: RequestMeta): Promise<void> {
    const invalid = () => new AppException('auth.errors.invalidLink', HttpStatus.BAD_REQUEST);
    const [, segment, userId, signature] = TOKEN.exec(token) ?? [];
    const market = segment?.toUpperCase();
    if (!isMarket(market) || !userId || !signature) throw invalid();
    const expected = Buffer.from(this.pii.hash(market, 'unsubscribe', userId));
    const actual = Buffer.from(signature);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) throw invalid();

    const db = this.databases.db(market);
    const user = await db.user.findUnique({
      where: { id: userId },
      select: { id: true, locale: true, status: true },
    });
    // Silinmiş hesaba zaten e-posta gitmez; istek başarılı sayılır.
    if (!user || user.status === 'DELETED') return;
    const latest = await db.consent.findFirst({
      where: { userId, document: { type: 'MARKETING_CONSENT' } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { granted: true },
    });
    if (!latest?.granted) return;
    await db.$transaction(async (tx) => {
      await recordConsents(
        tx,
        {
          market,
          userId,
          locale: user.locale,
          ipHash: this.pii.hash(market, 'ip', meta.ip),
          userAgent: meta.userAgent ?? null,
        },
        [{ type: 'MARKETING_CONSENT', granted: false }],
      );
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.consentChanged,
        actorId: userId,
        targetId: userId,
        meta,
        metadata: { type: 'MARKETING_CONSENT', granted: false, source: 'newsletter' },
      });
    });
  }
}
