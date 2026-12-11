import { getMarketConfig, type PhishingStatus } from '@argus/config';
import type { Market } from '@argus/types';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ENV, type Env } from '../config/env.js';
import type { RequestContext } from '../context/request-context.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { PhishingDomain } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { displayDomain, isOfficialHost, normalizeHost, registrableDomain } from './domain-names.js';
import { lookalikeOf } from './lookalike.js';
import { PhishingBlocklist } from './phishing-blocklist.service.js';
import { recordSighting } from './sightings.js';

const DAY_MS = 86_400_000;
export const PHISHING_QUEUE_PAGE = 50;
const REPORT_URL_MAX = 500;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type SafetyError = 'notFound' | 'invalidUrl' | 'official' | 'tooMany' | 'notConfirmed';
const error = (key: SafetyError, status: HttpStatus) =>
  new AppException(`safety.errors.${key}`, status);
const notFound = () => error('notFound', HttpStatus.NOT_FOUND);

export interface ReportInput {
  readonly url: string;
  readonly note?: string | undefined;
}

export interface StaffAddInput {
  readonly domain: string;
  readonly note: string;
  readonly confirm: boolean;
}

export interface DecideInput {
  readonly decision: 'CONFIRMED' | 'DISMISSED';
  readonly note: string;
}

export interface TakedownInput {
  readonly status: 'REQUESTED' | 'DONE';
  readonly note: string;
}

/** Bağlantı denetiminin sonucu: dış bağlantı sayfası buna göre açar veya engeller. */
export type LinkVerdict = 'platform' | 'phishing' | 'unknown' | 'invalid';

/**
 * Oltalama koruması (Faz 7f, ADR-0049): resmî alan adları, bağlantı denetimi, kullanıcının sahte
 * site bildirimi ve `RISK` görevlisinin kuyruğu. Doğrulanan alan adı mesajlarda engellenir
 * (`PhishingBlocklist`) ve dış bağlantı sayfasında açılmaz.
 */
@Injectable()
export class PhishingService {
  private readonly official: readonly string[];
  private readonly platform: readonly string[];

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly databases: DatabaseRouter,
    private readonly pii: PiiCrypto,
    private readonly audit: AuditService,
    private readonly blocklist: PhishingBlocklist,
  ) {
    this.official = [...env.OFFICIAL_DOMAINS.keys()];
    this.platform = [...new Set([...this.official, ...env.MARKET_HOSTS.keys()])];
  }

  /** "Güvenli alışveriş" sayfası: önce isteğin marketi, sonra diğerleri. */
  officialDomains(market: Market) {
    const entries = [...this.env.OFFICIAL_DOMAINS].map(([domain, m]) => ({ domain, market: m }));
    return {
      domains: [
        ...entries.filter((e) => e.market === market),
        ...entries.filter((e) => e.market !== market),
      ],
    };
  }

  async checkLink(url: string): Promise<{ verdict: LinkVerdict; host: string | null }> {
    const host = normalizeHost(url);
    if (!host) return { verdict: 'invalid', host: null };
    const display = displayDomain(host);
    if (isOfficialHost(host, this.platform)) return { verdict: 'platform', host: display };
    if (await this.blocklist.match(host)) return { verdict: 'phishing', host: display };
    return { verdict: 'unknown', host: display };
  }

  /**
   * Giriş gerektirmeyen sahte site bildirimi: alan adı kuyruğa girer (veya bildirim sayısı
   * artar). Aynı IP'den günde market ayarındaki kadar bildirim.
   */
  async report(ctx: RequestContext, input: ReportInput, meta: RequestMeta, now = new Date()) {
    const { market } = ctx;
    const host = normalizeHost(input.url);
    if (!host) throw error('invalidUrl', HttpStatus.UNPROCESSABLE_ENTITY);
    if (isOfficialHost(host, this.platform)) {
      throw error('official', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    const config = getMarketConfig(market).phishing;
    const db = this.databases.db(market);
    const ipHash = this.pii.hash(market, 'ip', meta.ip);
    const recent = await db.phishingReport.count({
      where: { ipHash, createdAt: { gte: new Date(now.getTime() - DAY_MS) } },
    });
    if (recent >= config.reportsPerIpPerDay) throw error('tooMany', HttpStatus.TOO_MANY_REQUESTS);

    await db.$transaction(async (tx) => {
      const { row } = await recordSighting(
        tx,
        {
          domain: registrableDomain(host),
          source: 'USER_REPORT',
          lookalikeOf: lookalikeOf(host, this.officialFirst(market), config.keywords),
        },
        now,
      );
      await tx.phishingDomain.update({
        where: { id: row.id },
        data: { reportCount: { increment: 1 } },
      });
      await tx.phishingReport.create({
        data: {
          domainId: row.id,
          url: input.url.trim().slice(0, REPORT_URL_MAX),
          note: input.note ?? null,
          ipHash,
          createdAt: now,
        },
      });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.phishingReported,
        targetId: row.id,
        meta,
        metadata: { domain: row.domain },
      });
    });
  }

  /** Görevli girişi (dış ihbar): istenirse aynı anda doğrulanır. */
  async add(
    market: Market,
    input: StaffAddInput,
    actor: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const host = normalizeHost(input.domain);
    if (!host) throw error('invalidUrl', HttpStatus.UNPROCESSABLE_ENTITY);
    if (isOfficialHost(host, this.platform)) {
      throw error('official', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    const config = getMarketConfig(market).phishing;
    const id = await this.databases.db(market).$transaction(async (tx) => {
      const { row } = await recordSighting(
        tx,
        {
          domain: registrableDomain(host),
          source: 'STAFF',
          lookalikeOf: lookalikeOf(host, this.officialFirst(market), config.keywords),
        },
        now,
      );
      await tx.phishingReport.create({
        data: {
          domainId: row.id,
          url: input.domain.trim().slice(0, REPORT_URL_MAX),
          note: input.note,
          createdAt: now,
        },
      });
      if (input.confirm) {
        await tx.phishingDomain.update({
          where: { id: row.id },
          data: this.decision('CONFIRMED', input.note, actor, now),
        });
      }
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.phishingDomainAdded,
        actorId: actor.userId,
        targetId: row.id,
        meta,
        metadata: { domain: row.domain, confirmed: input.confirm },
      });
      return row.id;
    });
    if (input.confirm) this.blocklist.invalidate();
    return { id };
  }

  /** Kuyruk: duruma göre, en son görülen önce. Varsayılan bekleyenler. */
  async queue(market: Market, status: PhishingStatus = 'NEW', page = 0) {
    const rows = await this.databases.db(market).phishingDomain.findMany({
      where: { status },
      orderBy: [{ lastSeenAt: 'desc' }, { id: 'desc' }],
      skip: page * PHISHING_QUEUE_PAGE,
      take: PHISHING_QUEUE_PAGE + 1,
    });
    return {
      items: rows.slice(0, PHISHING_QUEUE_PAGE).map((r) => this.view(r)),
      hasMore: rows.length > PHISHING_QUEUE_PAGE,
    };
  }

  async detail(market: Market, id: string) {
    const row = await this.find(market, id);
    const reports = await this.databases.db(market).phishingReport.findMany({
      where: { domainId: row.id },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    return {
      ...this.view(row),
      decisionNote: row.decisionNote,
      decidedAt: row.decidedAt?.toISOString() ?? null,
      takedownNote: row.takedownNote,
      takedownAt: row.takedownAt?.toISOString() ?? null,
      // Bildirenin IP özeti gösterilmez.
      reports: reports.map((r) => ({
        url: r.url,
        note: r.note,
        staff: r.ipHash === null,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  /** Doğrulama veya ret; karar değiştirilebilir (gerekçe her seferinde zorunlu). */
  async decide(
    market: Market,
    id: string,
    input: DecideInput,
    actor: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const row = await this.find(market, id);
    await this.databases.db(market).$transaction(async (tx) => {
      await tx.phishingDomain.update({
        where: { id: row.id },
        data: this.decision(input.decision, input.note, actor, now),
      });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.phishingDomainDecided,
        actorId: actor.userId,
        targetId: row.id,
        meta,
        metadata: { domain: row.domain, from: row.status, to: input.decision },
      });
    });
    this.blocklist.invalidate();
  }

  /** Kayıt firmasına veya barındırıcıya kaldırma başvurusunun takibi (yalnızca doğrulanmışta). */
  async takedown(
    market: Market,
    id: string,
    input: TakedownInput,
    actor: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const row = await this.find(market, id);
    if (row.status !== 'CONFIRMED') throw error('notConfirmed', HttpStatus.CONFLICT);
    await this.databases.db(market).$transaction(async (tx) => {
      await tx.phishingDomain.update({
        where: { id: row.id },
        data: { takedown: input.status, takedownNote: input.note, takedownAt: now },
      });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.phishingTakedownUpdated,
        actorId: actor.userId,
        targetId: row.id,
        meta,
        metadata: { domain: row.domain, status: input.status },
      });
    });
  }

  /** Resmî alan adları, isteğin marketininkiler önce (eşit benzerlikte o seçilir). */
  private officialFirst(market: Market): string[] {
    return this.officialDomains(market).domains.map((d) => d.domain);
  }

  private decision(status: 'CONFIRMED' | 'DISMISSED', note: string, actor: AuthUser, now: Date) {
    return {
      status,
      decisionNote: note,
      decidedAt: now,
      decidedById: actor.userId,
      decidedByMarket: actor.market,
    };
  }

  private async find(market: Market, id: string): Promise<PhishingDomain> {
    if (!UUID.test(id)) throw notFound();
    const row = await this.databases.db(market).phishingDomain.findUnique({ where: { id } });
    if (!row) throw notFound();
    return row;
  }

  private view(row: PhishingDomain) {
    return {
      id: row.id,
      domain: row.domain,
      display: displayDomain(row.domain),
      status: row.status,
      sources: row.sources,
      lookalikeOf: row.lookalikeOf,
      addresses: row.addresses,
      hasMx: row.hasMx,
      reportCount: row.reportCount,
      takedown: row.takedown,
      firstSeenAt: row.firstSeenAt.toISOString(),
      lastSeenAt: row.lastSeenAt.toISOString(),
    };
  }
}
