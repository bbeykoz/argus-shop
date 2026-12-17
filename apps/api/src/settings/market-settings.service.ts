import { isDeepStrictEqual } from 'node:util';
import {
  applyMarketOverrides,
  diffValue,
  getMarketConfig,
  isPublicSettingSection,
  isSettingSection,
  LOCKED_PATHS,
  marketDefaults,
  resolveMarketConfig,
  SETTING_SECTIONS,
  sectionJsonSchema,
  sectionSchema,
  type MarketOverrides,
  type SettingIssue,
  type SettingSection,
} from '@argus/config';
import { encodeId, MARKETS, type Market } from '@argus/types';
import {
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { Redis } from 'ioredis';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuditAction, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ENV, type Env } from '../config/env.js';
import { Prisma, type MarketSetting } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { RedisService } from '../infra/redis.service.js';

/** Başka API örneğindeki değişiklik, Redis yayını kaçsa bile bu süre içinde yüklenir. */
export const SETTINGS_POLL_MS = 30_000;
/** Kaydeden örnek bu kanalda market kodunu yayınlar; diğer örnekler o marketi yeniden yükler. */
export const SETTINGS_CHANNEL = 'argus:market-settings';
export const SETTINGS_HISTORY_LIMIT = 100;

export interface SettingWriteBody {
  readonly version: number;
  readonly reason: string;
}

interface LoadedState {
  /** Satırların sürüm özeti: değişmediyse yeniden doğrulanmaz. */
  readonly signature: string;
  /** Uygulanan (geçerli) farklar. */
  readonly applied: MarketOverrides;
  /** Kayıtlı ama geçersiz olduğu için dosya değerinde kalan bölümler. */
  readonly invalid: readonly SettingSection[];
  readonly updatedAt: Date | null;
}

const EMPTY: LoadedState = { signature: '', applied: {}, invalid: [], updatedAt: null };

/**
 * Kayıtlı farkları uygular. Bir bölüm geçersizse (ör. dosyadaki varsayılan değişti ve fark artık
 * şemaya uymuyor) o bölüm atlanır ve geri kalanı uygulanır: hatalı kayıt uygulamayı durdurmaz.
 */
export function applyStoredOverrides(
  market: Market,
  stored: MarketOverrides,
): { readonly applied: MarketOverrides; readonly invalid: SettingSection[] } {
  const current: MarketOverrides = { ...stored };
  const invalid: SettingSection[] = [];
  for (;;) {
    const result = applyMarketOverrides(market, current);
    if (result.ok) return { applied: current, invalid };
    const bad = new Set(
      result.issues
        .map((issue) => issue.path.split('.')[0] ?? '')
        .filter((section) => isSettingSection(section) && section in current),
    ) as Set<SettingSection>;
    // Sorun hiçbir farka bağlanamıyorsa (ör. çapraz kural) bütün farklar bırakılır.
    const drop = bad.size ? [...bad] : (Object.keys(current) as SettingSection[]);
    for (const section of drop) {
      invalid.push(section);
      delete current[section];
    }
  }
}

const SCHEMAS = new Map<SettingSection, unknown>();
const schemaOf = (section: SettingSection): unknown => {
  if (!SCHEMAS.has(section)) SCHEMAS.set(section, sectionJsonSchema(section));
  return SCHEMAS.get(section);
};

const conflict = () => new AppException('settings.errors.versionConflict', HttpStatus.CONFLICT);

const issuesError = (issues: readonly SettingIssue[]) => {
  const locked = issues.some((issue) => issue.code === 'locked');
  return new AppException(
    locked ? 'settings.errors.locked' : 'settings.errors.invalid',
    HttpStatus.UNPROCESSABLE_ENTITY,
    { fields: issues.map((issue) => ({ field: issue.path, code: issue.reason ?? issue.code })) },
  );
};

const jsonOrNull = (value: unknown) =>
  value === undefined || value === null ? Prisma.DbNull : (value as Prisma.InputJsonValue);

const isUniqueViolation = (error: unknown) =>
  (error as { code?: unknown } | null)?.code === 'P2002';

/**
 * Panelden düzenlenen market ayarları (Faz 8l, ADR-0064). Dosyadaki değerler varsayılandır;
 * veritabanı bölüm başına farkı tutar. `getMarketConfig` eşzamanlı kalır: açılışta, kayıttan
 * sonra, Redis yayınıyla ve `SETTINGS_POLL_MS` aralığıyla bellekteki kayıt yenilenir.
 */
@Injectable()
export class MarketSettingsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MarketSettingsService.name);
  private readonly state = new Map<Market, LoadedState>();
  private timer: NodeJS.Timeout | undefined;
  private subscriber: Redis | undefined;

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.reloadAll();
    this.timer = setInterval(() => void this.reloadAll(), SETTINGS_POLL_MS);
    this.timer.unref();
    this.subscribe();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
    // Abone bağlantısı komut beklemez; Redis yokken `quit` yeniden bağlanmayı bekleyebilir.
    this.subscriber?.disconnect();
    this.subscriber = undefined;
  }

  async reloadAll(): Promise<void> {
    await Promise.all(MARKETS.map((market) => this.reload(market)));
  }

  /** Marketin kayıtlarını okur; sürümler değişmediyse yeniden doğrulamaz. */
  async reload(market: Market): Promise<void> {
    let rows: MarketSetting[];
    try {
      rows = await this.databases
        .db(market)
        .marketSetting.findMany({ orderBy: { section: 'asc' } });
    } catch (error) {
      this.logger.warn(`${market} market ayarları okunamadı: ${String(error)}`);
      return;
    }
    const signature = rows.map((row) => `${row.section}:${row.version}`).join(',');
    if (this.state.get(market)?.signature === signature) return;
    const stored: MarketOverrides = {};
    for (const row of rows) {
      if (row.value !== null && isSettingSection(row.section)) stored[row.section] = row.value;
    }
    const { applied, invalid } = applyStoredOverrides(market, stored);
    if (invalid.length) {
      this.logger.error(`${market} market ayarlarında geçersiz bölüm: ${invalid.join(', ')}`);
    }
    const updatedAt = rows.reduce<Date | null>(
      (latest, row) => (latest && latest > row.updatedAt ? latest : row.updatedAt),
      null,
    );
    this.state.set(market, { signature, applied, invalid, updatedAt });
  }

  /** Herkese açık farklar (web ve yönetim paneli kendi kayıtlarına uygular). */
  publicOverrides(market: Market) {
    const { applied, updatedAt } = this.state.get(market) ?? EMPTY;
    const overrides: MarketOverrides = {};
    for (const [section, value] of Object.entries(applied)) {
      if (isSettingSection(section) && isPublicSettingSection(section)) {
        overrides[section] = value;
      }
    }
    return { overrides, updatedAt: updatedAt?.toISOString() ?? null };
  }

  /** Yönetim görünümü: bölüm başına varsayılan, fark, geçerli değer, sürüm ve şema. */
  async adminView(market: Market) {
    await this.reload(market);
    const rows = await this.databases.db(market).marketSetting.findMany();
    const bySection = new Map(rows.map((row) => [row.section, row]));
    const defaults = marketDefaults(market);
    const effective = getMarketConfig(market);
    const { invalid } = this.state.get(market) ?? EMPTY;
    return {
      market,
      locked: LOCKED_PATHS,
      sections: SETTING_SECTIONS.map((section) => {
        const row = bySection.get(section);
        return {
          section,
          public: isPublicSettingSection(section),
          defaults: defaults[section],
          override: row?.value ?? null,
          effective: effective[section],
          version: row?.version ?? 0,
          invalid: invalid.includes(section),
          updatedAt: row?.updatedAt.toISOString() ?? null,
          updatedBy: row ? encodeId(row.updatedByMarket, row.updatedById) : null,
          schema: schemaOf(section),
        };
      }),
    };
  }

  async history(market: Market, section: string | undefined) {
    if (section !== undefined) this.sectionOf(section);
    const rows = await this.databases.db(market).marketSettingChange.findMany({
      where: section ? { section } : {},
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: SETTINGS_HISTORY_LIMIT,
    });
    return {
      changes: rows.map((row) => ({
        id: row.id,
        section: row.section,
        before: row.before,
        after: row.after,
        version: row.version,
        reason: row.reason,
        revertOfId: row.revertOfId,
        actor: encodeId(row.actorMarket, row.actorId),
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  /** Bölümün bütün değerini alır; varsayılandan farkı saklanır (fark yoksa dosya değeri). */
  async save(
    market: Market,
    auth: AuthUser,
    sectionName: string,
    body: SettingWriteBody & { readonly value: unknown },
    meta: RequestMeta,
  ) {
    const section = this.sectionOf(sectionName);
    const diff = diffValue(sectionSchema(section), marketDefaults(market)[section], body.value);
    await this.write(market, auth, section, diff, body, meta, AUDIT_ACTIONS.marketSettingSaved);
    return this.adminView(market);
  }

  /** Bölümü dosya değerlerine döndürür. */
  async reset(
    market: Market,
    auth: AuthUser,
    sectionName: string,
    body: SettingWriteBody,
    meta: RequestMeta,
  ) {
    const section = this.sectionOf(sectionName);
    await this.write(
      market,
      auth,
      section,
      undefined,
      body,
      meta,
      AUDIT_ACTIONS.marketSettingReset,
    );
    return this.adminView(market);
  }

  /** Bir değişikliği geri alır: bölüm o değişiklikten önceki farka döner. */
  async revert(
    market: Market,
    auth: AuthUser,
    changeId: string,
    body: SettingWriteBody,
    meta: RequestMeta,
  ) {
    const change = z.uuid().safeParse(changeId).success
      ? await this.databases.db(market).marketSettingChange.findUnique({ where: { id: changeId } })
      : null;
    if (!change || !isSettingSection(change.section)) {
      throw new AppException('settings.errors.changeNotFound', HttpStatus.NOT_FOUND);
    }
    await this.write(
      market,
      auth,
      change.section,
      change.before ?? undefined,
      body,
      meta,
      AUDIT_ACTIONS.marketSettingReverted,
      change.id,
    );
    return this.adminView(market);
  }

  private sectionOf(value: string): SettingSection {
    if (!isSettingSection(value)) {
      throw new AppException('settings.errors.sectionUnknown', HttpStatus.NOT_FOUND);
    }
    return value;
  }

  private async write(
    market: Market,
    auth: AuthUser,
    section: SettingSection,
    diff: unknown,
    body: SettingWriteBody,
    meta: RequestMeta,
    action: AuditAction,
    revertOfId?: string,
  ): Promise<void> {
    const db = this.databases.db(market);
    const row = await db.marketSetting.findUnique({ where: { section } });
    if ((row?.version ?? 0) !== body.version) throw conflict();
    const before = row?.value ?? null;
    const after = diff ?? null;
    if (isDeepStrictEqual(before, after)) {
      throw new AppException('settings.errors.unchanged', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    // Aday: geçerli kayıtlardan diğer bölümler + bu bölümün yeni farkı (çapraz kurallar için).
    const { applied } = this.state.get(market) ?? EMPTY;
    const candidate: MarketOverrides = { ...applied };
    if (after === null) delete candidate[section];
    else candidate[section] = after;
    const result = resolveMarketConfig(marketDefaults(market), candidate);
    if (!result.ok) throw issuesError(result.issues);

    const version = body.version + 1;
    const writer = { updatedById: auth.userId, updatedByMarket: auth.market };
    try {
      await db.$transaction(async (tx) => {
        if (row) {
          const { count } = await tx.marketSetting.updateMany({
            where: { section, version: body.version },
            data: { value: jsonOrNull(after), version, ...writer },
          });
          if (count === 0) throw conflict();
        } else {
          await tx.marketSetting.create({
            data: { section, value: jsonOrNull(after), version, ...writer },
          });
        }
        const change = await tx.marketSettingChange.create({
          data: {
            section,
            before: jsonOrNull(before),
            after: jsonOrNull(after),
            version,
            reason: body.reason,
            revertOfId: revertOfId ?? null,
            actorId: auth.userId,
            actorMarket: auth.market,
          },
        });
        await this.audit.record(tx, market, {
          action,
          actorId: auth.userId,
          targetId: change.id,
          meta,
          metadata: {
            section,
            version,
            ...(revertOfId ? { revertOfId } : {}),
            ...(auth.market !== market ? { actorMarket: auth.market } : {}),
          },
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw conflict();
      throw error;
    }
    await this.reload(market);
    await this.publish(market);
  }

  private async publish(market: Market): Promise<void> {
    try {
      await (await this.redis.ready()).publish(SETTINGS_CHANNEL, market);
    } catch (error) {
      // Yayın kaçarsa diğer örnekler yoklamayla yükler.
      this.logger.warn(`Market ayarı yayını gönderilemedi: ${String(error)}`);
    }
  }

  /** Diğer örneklerin kayıtlarını dinler; bağlantı koparsa ioredis yeniden abone olur. */
  private subscribe(): void {
    const subscriber = new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null });
    let reported = false;
    subscriber.on('error', (error) => {
      if (reported) return;
      reported = true;
      this.logger.warn(`Market ayarı aboneliği: ${String(error)}`);
    });
    subscriber.on('ready', () => {
      reported = false;
    });
    subscriber.on('message', (_channel: string, message: string) => {
      const market = MARKETS.find((m) => m === message);
      if (market) void this.reload(market);
    });
    subscriber.subscribe(SETTINGS_CHANNEL).catch(() => undefined);
    this.subscriber = subscriber;
  }
}
