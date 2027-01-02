import {
  FAQ_CUSTOM_MAX,
  FAQ_TOPICS,
  getMarketConfig,
  unknownFaqValue,
  type FaqTopic,
} from '@argus/config';
import type { Locale, Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import {
  draftText,
  endOf,
  faqEntries,
  faqValues,
  isOffered,
  shownText,
  type FaqEntry,
  type FaqText,
} from './faq-items.js';

export interface FaqInput {
  readonly topic: FaqTopic;
  readonly hidden: boolean;
  readonly texts: readonly (FaqText & { readonly locale: Locale })[];
}

type Reader = Pick<Prisma.TransactionClient, 'faqItem'>;

const notFound = () => new AppException('info.errors.faqNotFound', HttpStatus.NOT_FOUND);

/**
 * Sık sorulan sorular (ADR-0153). Hazır soruların metni çeviri dosyalarında durur; panelde yapılan
 * değişiklik ve eklenen sorular `FaqItem` satırıdır. Satırı silmek hazır soruyu ilk hâline döndürür.
 */
@Injectable()
export class FaqService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly audit: AuditService,
  ) {}

  /** Sitedeki liste: istenen dilde, değerleri yerine konmuş; gizlenenler yok. */
  async list(market: Market, locale: Locale) {
    const config = getMarketConfig(market);
    const entries = await this.entries(this.databases.db(market));
    const shown = entries.flatMap((entry) => {
      if (entry.hidden || !isOffered(entry.key, config)) return [];
      const text = shownText(entry, locale, config);
      return text ? [{ id: entry.ref, topic: entry.topic, ...text }] : [];
    });
    return {
      groups: FAQ_TOPICS.map((topic) => ({
        id: topic,
        items: shown
          .filter((item) => item.topic === topic)
          .map(({ id, question, answer }) => ({ id, question, answer })),
      })).filter((group) => group.items.length > 0),
    };
  }

  /** Panel: gizlenenler dahil bütün sorular, yazılan metinler ve hazır metinlerin düzenlenecek hâli. */
  async adminView(market: Market) {
    const config = getMarketConfig(market);
    const locales = config.supportedLocales;
    const entries = await this.entries(this.databases.db(market));
    return {
      locales,
      defaultLocale: config.defaultLocale,
      values: Object.fromEntries(locales.map((locale) => [locale, faqValues(config, locale)])),
      items: entries.map((entry) => ({
        ref: entry.ref,
        builtIn: entry.key !== null,
        topic: entry.topic,
        hidden: entry.hidden,
        offered: isOffered(entry.key, config),
        texts: entry.texts,
        site: entry.key
          ? Object.fromEntries(locales.map((locale) => [locale, draftText(entry.key!, locale)]))
          : null,
      })),
    };
  }

  create(market: Market, staff: AuthUser, input: FaqInput, meta: RequestMeta) {
    return this.save(market, staff, null, input, meta);
  }

  update(market: Market, staff: AuthUser, ref: string, input: FaqInput, meta: RequestMeta) {
    return this.save(market, staff, ref, input, meta);
  }

  /** Eklenen soruyu siler; hazır soruyu ilk metnine ve yerine döndürür. */
  async remove(market: Market, staff: AuthUser, ref: string, meta: RequestMeta): Promise<void> {
    await this.databases.db(market).$transaction(async (tx) => {
      const entry = (await this.entries(tx)).find((item) => item.ref === ref);
      if (!entry) throw notFound();
      await tx.faqItem.deleteMany({ where: entry.key ? { key: entry.key } : { id: ref } });
      await this.record(tx, market, staff, meta, {
        ref,
        change: entry.key ? 'reset' : 'removed',
        texts: entry.texts as Prisma.InputJsonObject,
      });
    });
  }

  /** Bir başlığın yeni sırası; listede eksik ya da fazla soru varsa sayfa eskimiştir. */
  async order(
    market: Market,
    staff: AuthUser,
    topic: FaqTopic,
    refs: readonly string[],
    meta: RequestMeta,
  ): Promise<void> {
    await this.databases.db(market).$transaction(async (tx) => {
      const current = (await this.entries(tx)).filter((entry) => entry.topic === topic);
      const byRef = new Map(current.map((entry) => [entry.ref, entry]));
      const same = refs.length === current.length && new Set(refs).size === refs.length;
      if (!same || !refs.every((ref) => byRef.has(ref))) {
        throw new AppException('info.errors.faqChanged', HttpStatus.CONFLICT);
      }
      for (const [position, ref] of refs.entries()) {
        await this.write(tx, byRef.get(ref)!, { topic, position });
      }
      await this.record(tx, market, staff, meta, { change: 'ordered', topic });
    });
  }

  private async save(
    market: Market,
    staff: AuthUser,
    ref: string | null,
    input: FaqInput,
    meta: RequestMeta,
  ): Promise<{ readonly ref: string }> {
    const config = getMarketConfig(market);
    const locales = input.texts.map((text) => text.locale);
    for (const [index, text] of input.texts.entries()) {
      if (!config.supportedLocales.includes(text.locale)) {
        throw invalid(`texts.${index}.locale`, 'invalid_value');
      }
      if (locales.indexOf(text.locale) !== index) {
        throw invalid(`texts.${index}.locale`, 'duplicate');
      }
      for (const field of ['question', 'answer'] as const) {
        const value = unknownFaqValue(text[field]);
        if (value === null) continue;
        throw new AppException('info.errors.faqUnknownValue', HttpStatus.BAD_REQUEST, {
          values: { value },
          fields: [{ field: `texts.${index}.${field}`, code: 'invalid_value' }],
        });
      }
    }
    const texts = Object.fromEntries(
      input.texts.map(({ locale, question, answer }) => [locale, { question, answer }]),
    );

    return this.databases.db(market).$transaction(async (tx) => {
      const entries = await this.entries(tx);
      const entry = ref === null ? null : entries.find((item) => item.ref === ref);
      if (entry === undefined) throw notFound();
      // Hazır sorunun yazılmayan dilinde sitenin metni görünür; eklenen sorunun başka metni yoktur.
      if (!entry?.key && !locales.includes(config.defaultLocale)) {
        throw new AppException('info.errors.faqDefaultLocale', HttpStatus.BAD_REQUEST, {
          values: { locale: config.defaultLocale },
        });
      }
      const { topic, hidden } = input;
      const position = entry?.topic === topic ? entry.position : endOf(entries, topic);
      let saved = ref;
      if (entry) {
        await this.write(tx, entry, { topic, position, hidden, texts });
      } else {
        if (entries.filter((item) => item.key === null).length >= FAQ_CUSTOM_MAX) {
          throw new AppException('info.errors.faqTooMany', HttpStatus.CONFLICT, {
            values: { max: FAQ_CUSTOM_MAX },
          });
        }
        const row = await tx.faqItem.create({
          data: { topic, position, hidden, texts },
          select: { id: true },
        });
        saved = row.id;
      }
      await this.record(tx, market, staff, meta, {
        ref: saved,
        change: entry ? 'updated' : 'added',
        topic,
        hidden,
        texts,
      });
      return { ref: saved! };
    });
  }

  /** Hazır sorunun satırı ilk değişiklikte oluşur. */
  private async write(
    tx: Reader,
    entry: FaqEntry,
    data: {
      readonly topic: FaqTopic;
      readonly position: number;
      readonly hidden?: boolean;
      readonly texts?: Prisma.InputJsonObject;
    },
  ): Promise<void> {
    if (entry.key) {
      await tx.faqItem.upsert({
        where: { key: entry.key },
        create: { key: entry.key, ...data },
        update: data,
      });
    } else {
      await tx.faqItem.update({ where: { id: entry.ref }, data });
    }
  }

  private async entries(db: Reader): Promise<FaqEntry[]> {
    return faqEntries(
      await db.faqItem.findMany({ orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),
    );
  }

  private record(
    tx: Prisma.TransactionClient,
    market: Market,
    staff: AuthUser,
    meta: RequestMeta,
    metadata: Prisma.InputJsonObject,
  ): Promise<void> {
    return this.audit.record(tx, market, {
      action: AUDIT_ACTIONS.faqChanged,
      actorId: staff.userId,
      meta,
      metadata,
    });
  }
}

function invalid(field: string, code: string) {
  return new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
    fields: [{ field, code }],
  });
}
