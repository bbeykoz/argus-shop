import {
  GARAGE_FORMS,
  GARAGE_REMINDERS_OF,
  getMarketConfig,
  type GarageForm,
  type GarageReminder,
} from '@argus/config';
import { createTranslator } from '@argus/i18n';
import type { Currency, Locale, Market } from '@argus/types';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { AppException, type FieldIssue } from '../common/app.exception.js';
import type { Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { ListingsService } from '../listings/listings.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { localDate } from '../orders/deadlines.js';
import { PlacesService, type PlaceView } from '../places/places.service.js';
import { isoDay, WEEK_MS, weekStart } from '../property-index/index-week.js';
import { PriceInsightService, type ValueEstimate } from '../search/price-insight.service.js';
import {
  changeSinceFirst,
  daysBetween,
  pickFields,
  reminderDue,
  sameThing,
  weeklyHistory,
  yearLater,
  type HistoryPoint,
} from './garage-rules.js';
import type { GarageItemInput } from './garage.schemas.js';

/** Ev için gereken en üst yer düzeyi: ilçe (ilan sihirbazıyla aynı). */
const MIN_PLACE_LEVEL = 2;
/** Haftalık kayıtta bir seferde okunan araç ve ev. */
const BATCH = 200;
/** Aynı anda hesaplanan değer (arama motoru yükü). */
const PARALLEL = 4;
/** Bir günde gönderilen en çok hatırlatma; kalanlar ertesi gün. */
const REMIND_BATCH = 5_000;
/** Buradan açılan ilan bu durumlardaysa yenisi açılmaz. */
const OPEN_LISTING = ['DRAFT', 'PENDING_REVIEW', 'ACTIVE', 'PASSIVE', 'RESERVED'] as const;

type ItemRow = Prisma.GarageItemGetPayload<{ include: { values: true; dates: true } }>;
type Values = Readonly<Record<string, unknown>>;

interface Amount {
  readonly amountMinor: number;
  readonly currency: Currency;
}

export interface GarageItemView {
  readonly id: string;
  readonly kind: GarageForm['kind'];
  readonly categoryId: string;
  /** Kullanıcının verdiği ad. */
  readonly name: string | null;
  /** Alanlarından yazılan ad ("Renault Clio 1.0 TCe"). */
  readonly title: string;
  readonly facts: readonly { readonly key: string; readonly name: string; readonly text: string }[];
  readonly values: Values;
  /** İlden seçilen birime, dile göre adlarıyla. */
  readonly place: readonly PlaceView[] | null;
  readonly estimate: {
    readonly value: Amount;
    readonly low: Amount;
    readonly high: Amount;
    readonly count: number;
    readonly scope: ValueEstimate['scope'];
  } | null;
  /** Bugün aynı aracın bir yaş büyüğü; evde ve ölçülemeyince null. */
  readonly nextYear: Amount | null;
  readonly change: ReturnType<typeof changeSinceFirst>;
  readonly history: readonly HistoryPoint[];
  readonly dates: readonly {
    readonly kind: GarageReminder;
    readonly dueOn: string | null;
    readonly daysLeft: number | null;
  }[];
  readonly listing: { readonly id: string; readonly status: string } | null;
}

const notFound = () => new AppException('listing.errors.garageNotFound', HttpStatus.NOT_FOUND);
const invalid = (fields: readonly FieldIssue[]) =>
  new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, { fields });

/**
 * Garajım ve Evim (ADR-0141): kullanıcının aracı ya da evi, benzer yayındaki ilanlardan tahmini
 * değeri, değerin haftalık geçmişi ve muayene/sigorta hatırlatmaları. Yalnızca sahibi görür.
 */
@Injectable()
export class GarageService {
  private readonly logger = new Logger(GarageService.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly catalog: CatalogService,
    private readonly places: PlacesService,
    private readonly insight: PriceInsightService,
    private readonly listings: ListingsService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(auth: AuthUser, locale: Locale, now = new Date()) {
    const { market } = auth;
    const { garage, currency } = this.config(market);
    const db = this.databases.db(market);
    const [rows, forms] = await Promise.all([
      db.garageItem.findMany({
        where: { userId: auth.userId },
        orderBy: { createdAt: 'asc' },
        include: { values: { orderBy: { week: 'asc' } }, dates: true },
      }),
      this.forms(market),
    ]);
    const listed = rows.flatMap((row) => (row.listingId ? [row.listingId] : []));
    const [names, listings] = await Promise.all([
      this.catalog.categoryNames(market, locale, [...forms.keys()]),
      listed.length === 0
        ? []
        : db.listing.findMany({
            where: { id: { in: listed }, sellerId: auth.userId, status: { in: [...OPEN_LISTING] } },
            select: { id: true, status: true },
          }),
    ]);
    const byId = new Map(listings.map((listing) => [listing.id, listing]));
    const items = await Promise.all(
      rows.map(async (row) => {
        const form = forms.get(row.categoryId);
        // Kategorisi markette kapanan kayıt gösterilmez; açılınca geri gelir.
        if (!form) return [];
        return [
          await this.view(market, locale, row, form, byId.get(row.listingId ?? '') ?? null, now),
        ];
      }),
    );
    return {
      items: items.flat(),
      max: garage.maxItems,
      currency,
      categories: [...forms].map(([id, form]) => ({
        id,
        key: form.key,
        name: names.get(id) ?? form.key,
        kind: form.kind,
        fields: form.fields,
        required: form.required,
        dates: GARAGE_REMINDERS_OF[market][form.kind],
      })),
    };
  }

  async create(auth: AuthUser, input: GarageItemInput, now = new Date()): Promise<{ id: string }> {
    const { market } = auth;
    const { garage } = this.config(market);
    const db = this.databases.db(market);
    const data = await this.prepare(market, input);
    if ((await db.garageItem.count({ where: { userId: auth.userId } })) >= garage.maxItems) {
      throw new AppException('listing.errors.garageFull', HttpStatus.CONFLICT, {
        values: { max: garage.maxItems },
      });
    }
    const { id } = await db.garageItem.create({
      data: { ...data.item, userId: auth.userId, dates: { create: data.dates } },
    });
    await this.record(market, { id, ...data.item }, now);
    return { id };
  }

  async update(auth: AuthUser, id: string, input: GarageItemInput, now = new Date()) {
    const { market } = auth;
    this.config(market);
    const db = this.databases.db(market);
    const current = await this.owned(auth, id);
    const data = await this.prepare(market, input);
    const kept = new Map(current.dates.map((date) => [date.kind, date]));
    const same =
      current.categoryId === data.item.categoryId &&
      current.placeId === data.item.placeId &&
      sameThing(current.attributes as Values, data.item.attributes as Values);
    await db.$transaction([
      db.garageItem.update({ where: { id }, data: data.item }),
      db.garageDate.deleteMany({ where: { itemId: id } }),
      db.garageDate.createMany({
        data: data.dates.map((date) => {
          const old = kept.get(date.kind);
          // Günü değişmeyen işlem için aynı hatırlatma yeniden gitmez.
          const unchanged = old?.dueOn.getTime() === date.dueOn.getTime();
          return { itemId: id, ...date, sentDays: unchanged ? old.sentDays : null };
        }),
      }),
      ...(same ? [] : [db.garageValue.deleteMany({ where: { itemId: id } })]),
    ]);
    await this.record(market, { id, ...data.item }, now);
    return { id };
  }

  async remove(auth: AuthUser, id: string): Promise<void> {
    const { count } = await this.databases
      .db(auth.market)
      .garageItem.deleteMany({ where: { id, userId: auth.userId } });
    if (count === 0) throw notFound();
  }

  /** Bilgileri ve tahmini değeri dolu ilan taslağı; açık ilanı varsa o döner. */
  async draft(auth: AuthUser, locale: Locale, id: string): Promise<{ id: string }> {
    const { market } = auth;
    this.config(market);
    const db = this.databases.db(market);
    const row = await this.owned(auth, id);
    if (row.listingId) {
      const open = await db.listing.findFirst({
        where: { id: row.listingId, sellerId: auth.userId, status: { in: [...OPEN_LISTING] } },
        select: { id: true },
      });
      if (open) return open;
    }
    const attributes = row.attributes as Values;
    const [title, estimate] = await Promise.all([
      this.title(market, locale, row.categoryId, attributes),
      this.insight.estimate(market, { ...row, attributes }),
    ]);
    const { year } = attributes;
    const listing = await this.listings.create(auth, locale, {
      categoryId: row.categoryId,
      title: typeof year === 'number' ? `${title} ${year}` : title,
      attributes,
      ...(row.placeId ? { placeId: row.placeId } : {}),
      ...(estimate ? { priceMinor: estimate.medianMinor } : {}),
    });
    await db.garageItem.update({ where: { id }, data: { listingId: listing.id } });
    return listing;
  }

  /** Haftanın değerleri; aynı hafta yeniden çalışırsa kayıt yenilenir. Yazılan kayıt sayısını döner. */
  async snapshot(market: Market, now = new Date()): Promise<number> {
    const { garage, timeZone } = getMarketConfig(market);
    if (!garage.enabled) return 0;
    const db = this.databases.db(market);
    const week = weekStart(now, timeZone);
    await db.garageValue.deleteMany({
      where: { week: { lt: new Date(week.getTime() - garage.historyWeeks * WEEK_MS) } },
    });
    let written = 0;
    for (let after: string | undefined; ;) {
      const rows = await db.garageItem.findMany({
        where: {
          user: { status: { in: ['ACTIVE', 'RESTRICTED'] } },
          ...(after ? { id: { gt: after } } : {}),
        },
        orderBy: { id: 'asc' },
        take: BATCH,
      });
      for (let i = 0; i < rows.length; i += PARALLEL) {
        const done = await Promise.all(
          rows.slice(i, i + PARALLEL).map((row) => this.record(market, row, now)),
        );
        written += done.filter(Boolean).length;
      }
      after = rows.at(-1)?.id;
      if (rows.length < BATCH) return written;
    }
  }

  /** Günlük hatırlatmalar: her işlem için her basamak (30, 7, 1 gün) en fazla bir kez. */
  async remind(market: Market, now = new Date()): Promise<number> {
    const { garage, timeZone } = getMarketConfig(market);
    if (!garage.enabled) return 0;
    const db = this.databases.db(market);
    const today = new Date(`${localDate(now, timeZone)}T00:00:00.000Z`);
    const horizon = new Date(today.getTime() + Math.max(...garage.remindDays) * 86_400_000);
    const dates = await db.garageDate.findMany({
      where: {
        dueOn: { gte: today, lte: horizon },
        item: { user: { status: { in: ['ACTIVE', 'RESTRICTED'] } } },
      },
      orderBy: { dueOn: 'asc' },
      take: REMIND_BATCH,
      include: { item: { include: { user: { select: { id: true, locale: true } } } } },
    });
    let sent = 0;
    for (const { item, kind, dueOn, sentDays, itemId } of dates) {
      const days = daysBetween(today, dueOn);
      const step = reminderDue(days, sentDays, garage.remindDays);
      if (step === null) continue;
      // Önce işaretlenir: tarama tekrar çalışırsa aynı hatırlatma ikinci kez gitmez.
      const { count } = await db.garageDate.updateMany({
        where: { itemId, kind, dueOn, sentDays },
        data: { sentDays: step },
      });
      if (count === 0) continue;
      try {
        const name =
          item.name ??
          (await this.title(market, item.user.locale, item.categoryId, item.attributes as Values));
        await this.notifications.notifySafely(
          { market, userId: item.user.id },
          { type: 'garageReminder', data: { item: name, reminder: kind, days } },
        );
        sent += 1;
      } catch (error) {
        this.logger.warn(`Garaj hatırlatması gönderilemedi: ${(error as Error).message}`);
      }
    }
    return sent;
  }

  private config(market: Market) {
    const config = getMarketConfig(market);
    if (!config.garage.enabled) throw notFound();
    return config;
  }

  /** Markette açık garaj kategorileri: kimlik → form. */
  private async forms(market: Market): Promise<Map<string, GarageForm & { readonly key: string }>> {
    const ids = await this.catalog.idsByKeys(market, Object.keys(GARAGE_FORMS));
    const keys = await this.catalog.keysById(market, ids);
    const order = Object.keys(GARAGE_FORMS);
    return new Map(
      ids
        .map((id) => ({ id, key: keys.get(id) ?? '' }))
        .filter(({ key }) => GARAGE_FORMS[key] !== undefined)
        .sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
        .map(({ id, key }) => [id, { ...GARAGE_FORMS[key]!, key }]),
    );
  }

  private async owned(auth: AuthUser, id: string) {
    const row = await this.databases.db(auth.market).garageItem.findFirst({
      where: { id, userId: auth.userId },
      include: { dates: true },
    });
    if (!row) throw notFound();
    return row;
  }

  private async prepare(market: Market, input: GarageItemInput) {
    const form = (await this.forms(market)).get(input.categoryId);
    if (!form) throw invalid([{ field: 'categoryId', code: 'invalid_value' }]);
    const result = await this.catalog.validate(
      market,
      input.categoryId,
      pickFields(form, input.attributes),
      { partial: true },
    );
    const issues: FieldIssue[] = result.ok ? [] : [...result.issues];
    if (result.ok) {
      for (const key of form.required) {
        if (result.values[key] === undefined) {
          issues.push({ field: `attributes.${key}`, code: 'invalid_type' });
        }
      }
    }
    let placeId: string | null = null;
    if (form.kind === 'HOME') {
      const place = input.placeId ? await this.places.find(market, input.placeId) : undefined;
      if (!place || place.level < MIN_PLACE_LEVEL) {
        issues.push({ field: 'placeId', code: 'invalid_value' });
      } else placeId = place.id;
    }
    if (!result.ok || issues.length > 0) throw invalid(issues);
    const kinds = GARAGE_REMINDERS_OF[market][form.kind];
    return {
      item: {
        categoryId: input.categoryId,
        name: input.name ?? null,
        attributes: result.values as Prisma.InputJsonObject,
        placeId,
      },
      dates: kinds.flatMap((kind) => {
        const day = input.dates[kind];
        return day ? [{ kind, dueOn: new Date(`${day}T00:00:00.000Z`) }] : [];
      }),
    };
  }

  /** Bu haftanın değerini yazar; hesaplanamazsa yazmaz. */
  private async record(
    market: Market,
    row: {
      readonly id: string;
      readonly categoryId: string;
      readonly attributes: unknown;
      readonly placeId: string | null;
    },
    now: Date,
  ): Promise<boolean> {
    const estimate = await this.insight.estimate(market, {
      categoryId: row.categoryId,
      attributes: row.attributes as Values,
      placeId: row.placeId,
    });
    if (!estimate) return false;
    const { currency, timeZone } = getMarketConfig(market);
    const week = weekStart(now, timeZone);
    const value = { medianMinor: BigInt(estimate.medianMinor), currency };
    await this.databases.db(market).garageValue.upsert({
      where: { itemId_week: { itemId: row.id, week } },
      create: { itemId: row.id, week, ...value },
      update: value,
    });
    return true;
  }

  private async view(
    market: Market,
    locale: Locale,
    row: ItemRow,
    form: GarageForm,
    listing: { readonly id: string; readonly status: string } | null,
    now: Date,
  ): Promise<GarageItemView> {
    const { currency, garage, timeZone } = getMarketConfig(market);
    const values = row.attributes as Values;
    const input = { categoryId: row.categoryId, attributes: values, placeId: row.placeId };
    const older = form.kind === 'VEHICLE' ? yearLater(values, garage.yearlyKm) : null;
    const [estimate, next, facts, title, place] = await Promise.all([
      this.insight.estimate(market, input),
      older ? this.insight.estimate(market, { ...input, attributes: older }) : null,
      this.catalog.displayAttributes(market, locale, row.categoryId, values),
      this.title(market, locale, row.categoryId, values),
      row.placeId ? this.places.chain(market, locale, row.placeId).catch(() => null) : null,
    ]);
    const amount = (amountMinor: number): Amount => ({ amountMinor, currency });
    const history = weeklyHistory(
      row.values.filter((value) => value.currency === currency),
      weekStart(now, timeZone),
      estimate?.medianMinor ?? null,
    );
    const today = new Date(`${localDate(now, timeZone)}T00:00:00.000Z`);
    const dueOn = new Map(row.dates.map((date) => [date.kind, date.dueOn]));
    const number = new Intl.NumberFormat(locale, { useGrouping: false });
    const grouped = new Intl.NumberFormat(locale);
    return {
      id: row.id,
      kind: form.kind,
      categoryId: row.categoryId,
      name: row.name,
      title,
      facts: facts.map((fact) => ({
        key: fact.key,
        name: fact.name,
        text:
          fact.label ??
          [
            typeof fact.value === 'number'
              ? (fact.key === 'year' ? number : grouped).format(fact.value)
              : String(fact.value),
            fact.unit,
          ]
            .filter(Boolean)
            .join(' '),
      })),
      values,
      place,
      estimate: estimate && {
        value: amount(estimate.medianMinor),
        low: amount(estimate.lowMinor),
        high: amount(estimate.highMinor),
        count: estimate.count,
        scope: estimate.scope,
      },
      nextYear: next && amount(next.medianMinor),
      change: changeSinceFirst(history),
      history,
      dates: GARAGE_REMINDERS_OF[market][form.kind].map((kind) => {
        const due = dueOn.get(kind);
        return {
          kind,
          dueOn: due ? isoDay(due) : null,
          daysLeft: due ? daysBetween(today, due) : null,
        };
      }),
      listing,
    };
  }

  /** Alanlardan ad: araçta marka, seri ve model; evde oda ve alan. */
  private async title(
    market: Market,
    locale: Locale,
    categoryId: string,
    values: Values,
  ): Promise<string> {
    const shown = await this.catalog.displayAttributes(market, locale, categoryId, values);
    const label = new Map(shown.map((fact) => [fact.key, fact.label ?? String(fact.value)]));
    const words = ['brand', 'series', 'model'].flatMap((key) => label.get(key) ?? []);
    if (words.length > 0) return words.join(' ');
    return createTranslator(locale)('listing.garage.homeTitle', {
      rooms: label.get('rooms') ?? '',
      area: label.get('area') ?? '',
    });
  }
}
