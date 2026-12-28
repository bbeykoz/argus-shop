import type { Locale, Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { UUID } from '../catalog/catalog.service.js';
import { AppException } from '../common/app.exception.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { OrdersService } from '../orders/orders.service.js';
import { PlacesService } from '../places/places.service.js';
import type { DeliveryAddress } from '../shipping/carrier.provider.js';
import { MAX_SAVED_ADDRESSES, type SavedAddressInput } from './addresses.schemas.js';

const notFound = () => new AppException('profile.errors.addressNotFound', HttpStatus.NOT_FOUND);

interface Row {
  readonly id: string;
  readonly label: string | null;
  readonly dataEnc: string;
  readonly isDefault: boolean;
}

/** Aynı içerik iki kez kaydedilmez: alan sırasından bağımsız karşılaştırma anahtarı. */
const contentKey = (address: DeliveryAddress) =>
  JSON.stringify(Object.entries(address).toSorted(([a], [b]) => a.localeCompare(b)));

/**
 * Adres defteri (ADR-0126): ödeme sayfasında tek dokunuşla seçilen teslimat adresleri. Adres,
 * siparişteki gibi market anahtarıyla şifreli saklanır; sipariş kendi kopyasını taşır, defterden
 * silinen adres eski siparişi değiştirmez.
 */
@Injectable()
export class AddressesService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly pii: PiiCrypto,
    private readonly orders: OrdersService,
    private readonly places: PlacesService,
  ) {}

  private rows(market: Market, userId: string) {
    return this.databases.db(market).savedAddress.findMany({
      where: { userId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  private read(market: Market, row: Row): DeliveryAddress {
    return JSON.parse(this.pii.decrypt(market, row.dataEnc)) as DeliveryAddress;
  }

  private async view(market: Market, locale: Locale, row: Row) {
    const { placeCode: _, ...address } = this.read(market, row);
    // Yer kaydı kalkmışsa adres yine görünür; kullanıcı düzenlerken yeniden seçer.
    const chain = address.placeId
      ? await this.places.chain(market, locale, address.placeId).catch(() => [])
      : [];
    return {
      id: row.id,
      label: row.label,
      isDefault: row.isDefault,
      address,
      /** Formdaki ilk seçim (TR il, BG област). */
      regionId: chain[0]?.id ?? null,
      /** Yerin adı, alttan üste (Kadıköy, İstanbul). */
      placeNames: chain.map((place) => place.name).toReversed(),
    };
  }

  async list(auth: AuthUser, locale: Locale) {
    const rows = await this.rows(auth.market, auth.userId);
    return {
      items: await Promise.all(rows.map((row) => this.view(auth.market, locale, row))),
      max: MAX_SAVED_ADDRESSES,
    };
  }

  /** Yeni adres. Aynı adres zaten kayıtlıysa yenisi açılmaz, o kayıt döner. İlk adres varsayılandır. */
  async create(auth: AuthUser, locale: Locale, input: SavedAddressInput) {
    const address = await this.orders.resolveAddress(auth.market, input.address);
    const rows = await this.rows(auth.market, auth.userId);
    const key = contentKey(address);
    const same = rows.find((row) => contentKey(this.read(auth.market, row)) === key);
    if (same) return this.view(auth.market, locale, same);
    if (rows.length >= MAX_SAVED_ADDRESSES) {
      throw new AppException('profile.errors.addressLimit', HttpStatus.CONFLICT, {
        values: { max: MAX_SAVED_ADDRESSES },
      });
    }
    const isDefault = rows.length === 0 || input.isDefault === true;
    const row = await this.databases.db(auth.market).$transaction(async (tx) => {
      if (isDefault) {
        await tx.savedAddress.updateMany({
          where: { userId: auth.userId, isDefault: true },
          data: { isDefault: false },
        });
      }
      return tx.savedAddress.create({
        data: {
          userId: auth.userId,
          label: input.label ?? null,
          dataEnc: this.pii.encrypt(auth.market, JSON.stringify(address)),
          isDefault,
        },
      });
    });
    return this.view(auth.market, locale, row);
  }

  async update(auth: AuthUser, locale: Locale, id: string, input: SavedAddressInput) {
    const current = await this.own(auth, id);
    const address = await this.orders.resolveAddress(auth.market, input.address);
    const row = await this.databases.db(auth.market).savedAddress.update({
      where: { id: current.id },
      data: {
        label: input.label ?? null,
        dataEnc: this.pii.encrypt(auth.market, JSON.stringify(address)),
      },
    });
    if (input.isDefault && !row.isDefault) {
      await this.makeDefault(auth, id);
      return this.view(auth.market, locale, { ...row, isDefault: true });
    }
    return this.view(auth.market, locale, row);
  }

  async makeDefault(auth: AuthUser, id: string): Promise<void> {
    const row = await this.own(auth, id);
    await this.databases.db(auth.market).$transaction([
      this.databases.db(auth.market).savedAddress.updateMany({
        where: { userId: auth.userId, isDefault: true },
        data: { isDefault: false },
      }),
      this.databases
        .db(auth.market)
        .savedAddress.update({ where: { id: row.id }, data: { isDefault: true } }),
    ]);
  }

  /** Varsayılan silinirse kalanların en yenisi varsayılan olur. */
  async remove(auth: AuthUser, id: string): Promise<void> {
    const row = await this.own(auth, id);
    await this.databases.db(auth.market).savedAddress.delete({ where: { id: row.id } });
    if (!row.isDefault) return;
    const next = (await this.rows(auth.market, auth.userId))[0];
    if (next) await this.makeDefault(auth, next.id);
  }

  private async own(auth: AuthUser, id: string) {
    const row = UUID.test(id)
      ? await this.databases
          .db(auth.market)
          .savedAddress.findFirst({ where: { id, userId: auth.userId } })
      : null;
    if (!row) throw notFound();
    return row;
  }
}
