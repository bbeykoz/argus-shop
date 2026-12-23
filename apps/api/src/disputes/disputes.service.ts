import { randomUUID } from 'node:crypto';
import { getMarketConfig, type ParcelSize } from '@argus/config';
import type { MessageKey } from '@argus/i18n';
import type { Market } from '@argus/types';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { UUID } from '../catalog/catalog.service.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type {
  Dispute,
  DisputeEvidence,
  DisputeParty,
  DisputeStatus,
  EvidenceKind,
  Order,
  Prisma,
  Shipment,
  ShipmentStatus,
} from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { ImageRejected, processMessageImage } from '../listings/image-processor.js';
import { ORDER_RULES, type OrderEvent } from '../orders/order-machine.js';
import { OrderNotifier } from '../orders/order-notifier.service.js';
import { OrderTransitions } from '../orders/order-transitions.service.js';
import type { OrderRole } from '../orders/order-view.js';
import { OrdersService } from '../orders/orders.service.js';
import { CarrierProviders, type DeliveryAddress } from '../shipping/carrier.provider.js';
import { StorageService } from '../storage/storage.service.js';
import {
  evidenceKindOf,
  evidencePrefix,
  evidenceRequired,
  evidenceUploadPrefix,
  needsReturn,
  reasonsFor,
  SNIFF_BYTES,
  videoMatches,
} from './dispute-evidence.js';
import { applyPatches, metadataPatches, type Patch, VideoRejected } from './video-metadata.js';
import {
  chargeSeller,
  HANDED_OVER,
  moveDispute,
  outboundShipped,
  parcelCost,
} from './dispute-money.js';
import type {
  AcceptDisputeInput,
  AppealDisputeInput,
  ContestDisputeInput,
  EvidenceUploadInput,
  OpenDisputeInput,
  RejectReturnInput,
  ReturnShipmentInput,
} from './disputes.schemas.js';

/** Kanıtın imzalı görüntüleme adresi süresi (saniye). */
const EVIDENCE_URL_TTL = 600;
const BATCH = 100;
/** Alıcının geri çekebileceği uyuşmazlık durumları (karar verilmeden önce). */
const WITHDRAWABLE: readonly DisputeStatus[] = [
  'AWAITING_SELLER',
  'RETURN_PENDING',
  'IN_ARBITRATION',
];

const HOUR = 3_600_000;

const shipmentView = (shipment: Shipment | null) =>
  shipment
    ? {
        carrier: shipment.carrier,
        status: shipment.status,
        shipmentCode: shipment.shipmentCode,
        trackingNumber: shipment.trackingNumber,
        labelUrl: shipment.labelUrl,
      }
    : null;

const fail = (key: MessageKey, status = HttpStatus.CONFLICT) => new AppException(key, status);
const invalid = (field: string, code = 'invalid_value') =>
  new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
    fields: [{ field, code }],
  });
const notAllowed = () => fail('payment.errors.invalidTransition');
const notFound = () => fail('dispute.errors.notFound', HttpStatus.NOT_FOUND);

interface StoredEvidence {
  readonly kind: EvidenceKind;
  readonly key: string;
  readonly contentType: string;
  readonly size: number;
}

type DisputeWithEvidence = Dispute & { evidence: DisputeEvidence[] };

export interface DisputeSweepResult {
  /** Satıcı yanıt vermedi: tam iade. */
  readonly accepted: number;
  /** Alıcı iadeyi süresinde kargoya vermedi: satıcı lehine kapandı. */
  readonly returnsExpired: number;
  /** Satıcı teslim edilen iadeyi süresinde kontrol etmedi: tam iade. */
  readonly inspectionsExpired: number;
  /** İade kargosu yolda takıldı: hakeme düştü (Faz 7c). */
  readonly returnsLost: number;
  readonly returnReminders: number;
}

type RefundContext = {
  actor: 'SELLER' | 'SYSTEM';
  actorId?: string;
  meta?: RequestMeta;
  now: Date;
};

/**
 * Uyuşmazlık (Faz 7a, ADR-0044). Alıcı sebep, açıklama ve kanıtla açar; satıcı yanıt süresinde
 * kabul eder (iade adresiyle veya doğrudan iade) ya da kendi kanıtıyla itiraz eder; yanıt
 * vermezse talep kabul edilmiş sayılır ve tam iade yapılır. Alıcı karar verilmeden talebi geri
 * çekebilir (sipariş onaylanır). Her adım sipariş geçişiyle aynı veritabanı işleminde.
 *
 * İade kargosu (Faz 7b, ADR-0045): alıcı yalnızca platform kodu alır (satıcının adresini görmez)
 * ve süresinde kargoya verir; vermezse satıcı lehine kapanır. İade teslim edilince satıcı kontrol
 * süresinde onaylar (tam iade) veya kanıtla itiraz eder (hakem); yanıt vermezse tam iade. İadeyle
 * biten uyuşmazlıkta iade kargosu ücreti satıcının bakiyesinden alınır (haksız çıkan öder).
 */
@Injectable()
export class DisputesService {
  private readonly logger = new Logger(DisputesService.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly orders: OrdersService,
    private readonly transitions: OrderTransitions,
    private readonly storage: StorageService,
    private readonly pii: PiiCrypto,
    private readonly notifier: OrderNotifier,
    @Inject(CarrierProviders) private readonly carriers: CarrierProviders,
  ) {}

  /** Kanıt dosyası için süreli, imzalı yükleme adresi (kanıt sunabilecek tarafa). */
  async createUpload(
    auth: AuthUser,
    publicId: string,
    input: EvidenceUploadInput,
    now = new Date(),
  ) {
    const { order, role } = await this.orders.locate(auth, publicId);
    const dispute = await this.find(auth.market, order.id);
    const canSubmit =
      role === 'buyer'
        ? !dispute && this.disputable(order, now)
        : (dispute?.status === 'AWAITING_SELLER' && dispute.responseDeadline > now) ||
          (dispute?.status === 'AWAITING_INSPECTION' &&
            !!dispute.inspectDeadline &&
            dispute.inspectDeadline > now);
    if (!canSubmit) throw notAllowed();
    this.assertFile(auth.market, input.contentType, input.size);
    const key = `${evidenceUploadPrefix(auth.market, order.id)}${randomUUID()}`;
    return this.storage.createUpload(key, input.contentType, input.size);
  }

  /** Alıcı uyuşmazlık açar: sebep ilanla tutarlı, kanıt (gelmedi hariç) zorunlu. */
  async open(
    auth: AuthUser,
    publicId: string,
    input: OpenDisputeInput,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const market = auth.market;
    const { order, role } = await this.orders.locate(auth, publicId);
    if (role !== 'buyer') throw notAllowed();
    if (!reasonsFor(order.fulfillment).includes(input.reason)) throw invalid('reason');
    // Kargo teslim bildirmeden yalnızca "ürün gelmedi" denebilir.
    if (order.status === 'SHIPPED' && input.reason !== 'NOT_ARRIVED') throw invalid('reason');
    if (!this.disputable(order, now)) {
      const guard = ORDER_RULES.issueReported.guard?.(order, now);
      throw fail(guard ?? 'payment.errors.invalidTransition');
    }
    const keys = this.uploadKeys(market, order.id, input.uploadKeys);
    if (evidenceRequired(input.reason) && keys.length === 0) {
      throw fail('dispute.errors.evidenceRequired', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    const evidence = await this.store(market, order.id, keys);
    const deadline = new Date(
      now.getTime() + getMarketConfig(market).disputes.sellerResponseHours * 3_600_000,
    );
    const result = await this.guarded(evidence, () =>
      this.transitions.apply(market, order.id, 'issueReported', {
        actor: 'BUYER',
        actorId: auth.userId,
        meta,
        now,
        metadata: { reason: input.reason, evidence: evidence.length },
        within: async (tx, current) => {
          await tx.dispute.create({
            data: {
              orderId: current.id,
              buyerId: current.buyerId,
              sellerId: current.sellerId,
              reason: input.reason,
              description: input.description,
              responseDeadline: deadline,
              evidence: { create: this.evidenceRows(evidence, 'BUYER', auth.userId) },
            },
          });
        },
      }),
    );
    if (result.replayed) await this.discard(evidence);
    return this.view(auth, publicId, now);
  }

  /** Taraflara uyuşmazlık: durum, sebep, iki tarafın kanıtı (süreli adres), iade adresi. */
  async view(auth: AuthUser, publicId: string, now = new Date()) {
    const { order, role } = await this.orders.locate(auth, publicId);
    const dispute = await this.find(auth.market, order.id);
    if (!dispute) throw notFound();
    return this.present(auth.market, order, dispute, role, now);
  }

  /**
   * Satıcı kabul eder. Ürün alıcıdaysa iade adresi zorunlu: uyuşmazlık iade kargosunu bekler
   * (Faz 7b), para emanette kalır. Gelmeyen ürün ve dijitalde tam iade hemen yapılır.
   */
  async accept(
    auth: AuthUser,
    publicId: string,
    input: AcceptDisputeInput,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const market = auth.market;
    const { order, dispute } = await this.awaitingSeller(auth, publicId, now);
    if (!needsReturn(order.fulfillment, dispute.reason)) {
      await this.refund(market, order, dispute, 'AWAITING_SELLER', {
        actor: 'SELLER',
        actorId: auth.userId,
        meta,
        now,
      });
      return this.view(auth, publicId, now);
    }
    if (!input.returnAddress) throw invalid('returnAddress', 'required');
    const address = await this.orders.resolveAddress(market, input.returnAddress);
    const days = getMarketConfig(market).disputes.returnShipDays;
    await this.databases.db(market).$transaction(async (tx) => {
      await moveDispute(tx, dispute, 'AWAITING_SELLER', {
        status: 'RETURN_PENDING',
        respondedAt: now,
        returnAddressEnc: this.pii.encrypt(market, JSON.stringify(address)),
        returnDeadline: new Date(now.getTime() + days * 24 * HOUR),
      });
      await tx.orderEvent.create({
        data: {
          orderId: order.id,
          event: 'disputeReturnRequested',
          from: order.status,
          to: order.status,
          actor: 'SELLER',
          actorId: auth.userId,
          ip: meta.ip ?? null,
          userAgent: meta.userAgent ?? null,
        },
      });
    });
    await this.notifier.disputeAccepted(market, order);
    return this.view(auth, publicId, now);
  }

  /** Satıcı itiraz eder: açıklama ve en az bir kanıtla; uyuşmazlık hakeme geçer. */
  async contest(
    auth: AuthUser,
    publicId: string,
    input: ContestDisputeInput,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const market = auth.market;
    const { order, dispute } = await this.awaitingSeller(auth, publicId, now);
    const keys = this.uploadKeys(market, order.id, input.uploadKeys);
    if (keys.length === 0) {
      throw fail('dispute.errors.evidenceRequired', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    const evidence = await this.store(market, order.id, keys);
    await this.guarded(evidence, () =>
      this.transitions.apply(market, order.id, 'disputeEscalated', {
        actor: 'SELLER',
        actorId: auth.userId,
        meta,
        now,
        within: async (tx) => {
          await moveDispute(tx, dispute, 'AWAITING_SELLER', {
            status: 'IN_ARBITRATION',
            escalation: 'SELLER_CONTESTED',
            sellerStatement: input.statement,
            respondedAt: now,
            escalatedAt: now,
            evidence: { create: this.evidenceRows(evidence, 'SELLER', auth.userId) },
          });
        },
      }),
    );
    return this.view(auth, publicId, now);
  }

  /** Alıcı talebini geri çeker: sipariş onaylanır, para satıcıya geçer. */
  async withdraw(auth: AuthUser, publicId: string, meta: RequestMeta, now = new Date()) {
    const market = auth.market;
    const { order, role } = await this.orders.locate(auth, publicId);
    if (role !== 'buyer') throw notAllowed();
    const dispute = await this.find(market, order.id);
    if (!dispute) throw notFound();
    if (!WITHDRAWABLE.includes(dispute.status)) throw notAllowed();
    await this.transitions.apply(market, order.id, 'disputeWithdrawn', {
      actor: 'BUYER',
      actorId: auth.userId,
      meta,
      now,
      within: async (tx) => {
        await moveDispute(tx, dispute, dispute.status, {
          status: 'RESOLVED',
          outcome: 'WITHDRAWN',
          resolvedAt: now,
        });
      },
    });
    return this.view(auth, publicId, now);
  }

  /**
   * Alıcı iade kargo kodu alır. Gönderi satıcının iade adresine açılır; alıcı adresi görmez,
   * yalnızca kodu (kargo şubesinde veya dolapta kullanır). Aynı istek mevcut gönderiyi döner.
   */
  async shipReturn(
    auth: AuthUser,
    publicId: string,
    input: ReturnShipmentInput,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const market = auth.market;
    const { order, role } = await this.orders.locate(auth, publicId);
    if (role !== 'buyer') throw notAllowed();
    const dispute = await this.find(market, order.id);
    if (!dispute) throw notFound();
    const db = this.databases.db(market);
    if (await this.returnShipment(market, order.id)) return this.view(auth, publicId, now);
    if (dispute.status !== 'RETURN_PENDING') throw notAllowed();
    if (!dispute.returnDeadline || dispute.returnDeadline <= now) {
      throw fail('payment.errors.tooLate');
    }
    if (!getMarketConfig(market).shipping.carriers.includes(input.carrier)) {
      throw fail('payment.errors.carrierUnavailable');
    }
    const recipient = this.returnAddress(market, dispute);
    // Satıcı teslim noktası seçtiyse gönderi o firmayla gider.
    const carrier = recipient.carrier ?? input.carrier;
    const result = await this.carriers.for(market).createShipment({
      market,
      orderId: order.id,
      carrier,
      parcelSize: (order.parcelSize ?? 'M') as ParcelSize,
      recipient,
      idempotencyKey: `return:${order.id}`,
    });
    try {
      await db.$transaction(async (tx) => {
        await tx.shipment.create({
          data: {
            orderId: order.id,
            kind: 'RETURN',
            carrier,
            mode: 'PLATFORM',
            status: 'CREATED',
            shipmentCode: result.shipmentCode,
            trackingNumber: result.trackingNumber,
            labelUrl: result.labelUrl ?? null,
            providerRef: result.providerRef,
          },
        });
        await tx.orderEvent.create({
          data: {
            orderId: order.id,
            event: 'disputeReturnCreated',
            from: order.status,
            to: order.status,
            actor: 'BUYER',
            actorId: auth.userId,
            ip: meta.ip ?? null,
            userAgent: meta.userAgent ?? null,
            metadata: { carrier },
          },
        });
      });
    } catch (error) {
      // Aynı anda gelen ikinci istek: gönderi zaten açıldı.
      if ((error as { code?: unknown }).code !== 'P2002') throw error;
    }
    return this.view(auth, publicId, now);
  }

  /**
   * İade gönderisinin takip hareketi (kargo servisi kaydettikten sonra çağırır). Teslim alındı:
   * yolda. Teslim edildi: satıcının kontrol süresi başlar. Alıcıya geri döndü (teslim
   * edilemedi): hakem inceler. Tekrar gelen veya geç gelen hareket durumu geri almaz.
   */
  async returnTracked(market: Market, shipment: Shipment, status: ShipmentStatus, at: Date) {
    let dispute = await this.find(market, shipment.orderId);
    if (!dispute) return;
    const db = this.databases.db(market);
    const now = new Date();
    if (HANDED_OVER.includes(status) && dispute.status === 'RETURN_PENDING') {
      await db.$transaction((tx) =>
        moveDispute(tx, dispute!, 'RETURN_PENDING', {
          status: 'RETURN_IN_TRANSIT',
          returnMovedAt: now,
        }),
      );
      dispute = (await this.find(market, shipment.orderId))!;
    } else if (dispute.status === 'RETURN_IN_TRANSIT') {
      // Her hareket yolda takılma süresini yeniden başlatır (ADR-0046).
      await db.dispute.updateMany({
        where: { id: dispute.id, status: 'RETURN_IN_TRANSIT' },
        data: { returnMovedAt: now },
      });
    }
    if (status === 'DELIVERED' && dispute.status === 'RETURN_IN_TRANSIT') {
      const hours = getMarketConfig(market).disputes.inspectHours;
      // Kontrol süresi bildirimin ulaştığı andan başlar (geç gelen teslim hareketi süreyi yemez).
      const start = at > now ? at : now;
      const current = dispute;
      await db.$transaction((tx) =>
        moveDispute(tx, current, 'RETURN_IN_TRANSIT', {
          status: 'AWAITING_INSPECTION',
          returnDeliveredAt: at,
          inspectDeadline: new Date(start.getTime() + hours * HOUR),
        }),
      );
      const order = await db.order.findUniqueOrThrow({ where: { id: shipment.orderId } });
      await this.notifier.returnDelivered(market, order, hours);
    }
    if (status === 'RETURNED' && dispute.status === 'RETURN_IN_TRANSIT') {
      const current = dispute;
      await this.transitions.apply(market, shipment.orderId, 'disputeEscalated', {
        actor: 'SYSTEM',
        metadata: { dispute: current.id, returnShipment: 'RETURNED' },
        within: async (tx) => {
          await moveDispute(tx, current, 'RETURN_IN_TRANSIT', {
            status: 'IN_ARBITRATION',
            escalation: 'RETURN_FAILED',
            escalatedAt: now,
          });
        },
      });
    }
  }

  /** Satıcı iadeyi kontrol etti, sorun yok: tam iade; iade kargosu ücreti satıcıdan. */
  async returnReceived(auth: AuthUser, publicId: string, meta: RequestMeta, now = new Date()) {
    const { order, dispute } = await this.awaitingInspection(auth, publicId, now);
    await this.refund(
      auth.market,
      order,
      dispute,
      'AWAITING_INSPECTION',
      { actor: 'SELLER', actorId: auth.userId, meta, now },
      true,
    );
    return this.view(auth, publicId, now);
  }

  /** Satıcı iadeye itiraz eder: açıklama ve en az bir kanıtla; uyuşmazlık hakeme geçer. */
  async returnRejected(
    auth: AuthUser,
    publicId: string,
    input: RejectReturnInput,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const market = auth.market;
    const { order, dispute } = await this.awaitingInspection(auth, publicId, now);
    const keys = this.uploadKeys(market, order.id, input.uploadKeys);
    if (keys.length === 0) {
      throw fail('dispute.errors.evidenceRequired', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    const evidence = await this.store(market, order.id, keys);
    await this.guarded(evidence, () =>
      this.transitions.apply(market, order.id, 'disputeEscalated', {
        actor: 'SELLER',
        actorId: auth.userId,
        meta,
        now,
        metadata: { dispute: dispute.id, returnRejected: true },
        within: async (tx) => {
          await moveDispute(tx, dispute, 'AWAITING_INSPECTION', {
            status: 'IN_ARBITRATION',
            escalation: 'RETURN_REJECTED',
            sellerStatement: input.statement,
            escalatedAt: now,
            evidence: { create: this.evidenceRows(evidence, 'SELLER', auth.userId) },
          });
        },
      }),
    );
    return this.view(auth, publicId, now);
  }

  /**
   * Taraf hakem kararına itiraz eder (bir kez, süresinde; ADR-0046). Karar uygulanmaz, uyuşmazlık
   * kuyruğa döner; itirazı ilk kararı veren hakem inceleyemez.
   */
  async appeal(
    auth: AuthUser,
    publicId: string,
    input: AppealDisputeInput,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const market = auth.market;
    const { order, role } = await this.orders.locate(auth, publicId);
    const dispute = await this.find(market, order.id);
    if (!dispute) throw notFound();
    if (
      dispute.status !== 'DECIDED' ||
      dispute.appealedAt ||
      !dispute.appealDeadline ||
      dispute.appealDeadline <= now
    ) {
      throw fail('dispute.errors.appealClosed');
    }
    await this.databases.db(market).$transaction(async (tx) => {
      await moveDispute(tx, dispute, 'DECIDED', {
        status: 'IN_ARBITRATION',
        appealedAt: now,
        appealedBy: role === 'buyer' ? 'BUYER' : 'SELLER',
        appealStatement: input.statement,
        firstArbiterId: dispute.decidedById,
        firstArbiterMarket: dispute.decidedByMarket,
        arbiterId: null,
        arbiterMarket: null,
        arbiterClaimedAt: null,
        escalatedAt: now,
      });
      await tx.orderEvent.create({
        data: {
          orderId: order.id,
          event: 'disputeAppealed',
          from: order.status,
          to: order.status,
          actor: role === 'buyer' ? 'BUYER' : 'SELLER',
          actorId: auth.userId,
          ip: meta.ip ?? null,
          userAgent: meta.userAgent ?? null,
        },
      });
    });
    await this.notifier.disputeAppealed(market, order, role === 'buyer' ? 'seller' : 'buyer');
    return this.view(auth, publicId, now);
  }

  /**
   * Süre taraması. Yanıt süresi dolan uyuşmazlık kabul edilmiş sayılır: tam iade (proje
   * sahibinin kararı, 10.12.2026); yanıt vermeyen satıcı iade adresi vermediği için ürünün
   * iadesini isteyemez. İade kargolama süresi dolan: kargo firmasına sorulur, teslim alınmadıysa
   * satıcı lehine kapanır. Kontrol süresi dolan: tam iade. Kargolama süresi dolmadan alıcıya bir
   * kez hatırlatılır.
   */
  async sweep(market: Market, now = new Date()): Promise<DisputeSweepResult> {
    const db = this.databases.db(market);
    const each = async (
      where: Prisma.DisputeWhereInput,
      orderBy: Prisma.DisputeOrderByWithRelationInput,
      work: (order: Order, dispute: Dispute) => Promise<boolean>,
    ) => {
      const due = await db.dispute.findMany({
        where,
        orderBy,
        take: BATCH,
        include: { order: true },
      });
      let done = 0;
      for (const { order, ...dispute } of due) {
        try {
          if (await work(order, dispute)) done += 1;
        } catch (error) {
          this.logger.warn(`Uyuşmazlık süresi işlenemedi (${dispute.id}): ${String(error)}`);
        }
      }
      return done;
    };
    const accepted = await each(
      { status: 'AWAITING_SELLER', responseDeadline: { lte: now } },
      { responseDeadline: 'asc' },
      async (order, dispute) => {
        await this.refund(market, order, dispute, 'AWAITING_SELLER', { actor: 'SYSTEM', now });
        return true;
      },
    );
    const returnsExpired = await each(
      { status: 'RETURN_PENDING', returnDeadline: { lte: now } },
      { returnDeadline: 'asc' },
      (order, dispute) => this.expireReturn(market, order, dispute, now),
    );
    const inspectionsExpired = await each(
      { status: 'AWAITING_INSPECTION', inspectDeadline: { lte: now } },
      { inspectDeadline: 'asc' },
      async (order, dispute) => {
        await this.refund(
          market,
          order,
          dispute,
          'AWAITING_INSPECTION',
          { actor: 'SYSTEM', now },
          true,
        );
        return true;
      },
    );
    const lostDays = getMarketConfig(market).disputes.returnLostDays;
    const returnsLost = await each(
      {
        status: 'RETURN_IN_TRANSIT',
        returnMovedAt: { lte: new Date(now.getTime() - lostDays * 24 * HOUR) },
      },
      { returnMovedAt: 'asc' },
      async (order, dispute) => {
        await this.transitions.apply(market, order.id, 'disputeEscalated', {
          actor: 'SYSTEM',
          now,
          metadata: { dispute: dispute.id, returnLost: true },
          within: async (tx) => {
            await moveDispute(tx, dispute, 'RETURN_IN_TRANSIT', {
              status: 'IN_ARBITRATION',
              escalation: 'RETURN_LOST',
              escalatedAt: now,
            });
          },
        });
        return true;
      },
    );
    const hours = getMarketConfig(market).disputes.returnReminderHours;
    const returnReminders = await each(
      {
        status: 'RETURN_PENDING',
        returnReminderAt: null,
        returnDeadline: { gt: now, lte: new Date(now.getTime() + hours * HOUR) },
      },
      { returnDeadline: 'asc' },
      async (order, dispute) => {
        // Koşullu işaret: iki tarama aynı uyuşmazlığı iki kez hatırlatmaz.
        const { count } = await db.dispute.updateMany({
          where: { id: dispute.id, returnReminderAt: null },
          data: { returnReminderAt: now },
        });
        if (count === 0) return false;
        const left = Math.max(
          1,
          Math.ceil((dispute.returnDeadline!.getTime() - now.getTime()) / HOUR),
        );
        await this.notifier.returnReminder(market, order, left);
        return true;
      },
    );
    return { accepted, returnsExpired, inspectionsExpired, returnsLost, returnReminders };
  }

  /**
   * İade kargolama süresi doldu. Kod alınıp kargoya verildiyse ama bildirim henüz gelmediyse
   * kargo firmasına sorulur: teslim alındıysa iade yolda sayılır. Değilse satıcı lehine kapanır.
   */
  private async expireReturn(market: Market, order: Order, dispute: Dispute, now: Date) {
    const shipment = await this.returnShipment(market, order.id);
    if (shipment && (await this.handedOver(market, shipment))) {
      await this.databases.db(market).$transaction((tx) =>
        moveDispute(tx, dispute, 'RETURN_PENDING', {
          status: 'RETURN_IN_TRANSIT',
          returnMovedAt: now,
        }),
      );
      return false;
    }
    await this.transitions.apply(market, order.id, 'returnExpired', {
      actor: 'SYSTEM',
      now,
      metadata: { dispute: dispute.id },
      within: async (tx) => {
        await moveDispute(tx, dispute, 'RETURN_PENDING', {
          status: 'RESOLVED',
          outcome: 'SELLER_FAVOR',
          resolvedAt: now,
        });
      },
    });
    return true;
  }

  private async handedOver(market: Market, shipment: Shipment): Promise<boolean> {
    if (HANDED_OVER.includes(shipment.status)) return true;
    const updates = await this.carriers.for(market).track({
      market,
      carrier: shipment.carrier as ReturnShipmentInput['carrier'],
      trackingNumber: shipment.trackingNumber ?? '',
    });
    return updates.length > 0;
  }

  /**
   * Tam iade; satıcı haksız çıkmıştır. Gidiş kargosu (kargolu siparişte, gönderi yapıldıysa) ve
   * iade kargosuyla dönen üründe iade kargosu bedeli (anlaşmalı tarife, paket boyutu) satıcının
   * bakiyesinden kargo hesabına alınır; bakiye eksiye düşebilir, sonraki satışlardan mahsup
   * edilir (ADR-0045, ADR-0046).
   */
  private async refund(
    market: Market,
    order: Order,
    dispute: Dispute,
    from: DisputeStatus,
    context: RefundContext,
    chargeReturn = false,
  ) {
    const event: OrderEvent = 'disputeRefunded';
    const outbound = await outboundShipped(this.databases.db(market), order);
    await this.transitions.apply(market, order.id, event, {
      ...context,
      metadata: { dispute: dispute.id },
      within: async (tx, current) => {
        const returnCost = chargeReturn ? parcelCost(market, current) : null;
        const outboundCost = outbound && current.shippingMinor > 0n ? current.shippingMinor : null;
        await moveDispute(tx, dispute, from, {
          status: 'RESOLVED',
          outcome: 'FULL_REFUND',
          refundMinor: current.buyerTotalMinor,
          returnShippingMinor: returnCost,
          returnShippingParty: returnCost ? 'SELLER' : null,
          outboundShippingMinor: outboundCost,
          ...(from === 'AWAITING_SELLER'
            ? { respondedAt: context.actor === 'SELLER' ? context.now : null }
            : {}),
          resolvedAt: context.now,
        });
        if (returnCost) await chargeSeller(tx, current, dispute, 'returnShipping', returnCost);
        if (outboundCost)
          await chargeSeller(tx, current, dispute, 'outboundShipping', outboundCost);
      },
    });
  }

  private async awaitingSeller(auth: AuthUser, publicId: string, now: Date) {
    const { order, role } = await this.orders.locate(auth, publicId);
    if (role !== 'seller') throw notAllowed();
    const dispute = await this.find(auth.market, order.id);
    if (!dispute) throw notFound();
    if (dispute.status !== 'AWAITING_SELLER') throw notAllowed();
    if (dispute.responseDeadline <= now) throw fail('payment.errors.tooLate');
    return { order, dispute };
  }

  private async awaitingInspection(auth: AuthUser, publicId: string, now: Date) {
    const { order, role } = await this.orders.locate(auth, publicId);
    if (role !== 'seller') throw notAllowed();
    const dispute = await this.find(auth.market, order.id);
    if (!dispute) throw notFound();
    if (dispute.status !== 'AWAITING_INSPECTION') throw notAllowed();
    if (!dispute.inspectDeadline || dispute.inspectDeadline <= now) {
      throw fail('payment.errors.tooLate');
    }
    return { order, dispute };
  }

  private returnShipment(market: Market, orderId: string): Promise<Shipment | null> {
    return this.databases.db(market).shipment.findUnique({
      where: { orderId_kind: { orderId, kind: 'RETURN' } },
    });
  }

  private returnAddress(market: Market, dispute: Dispute): DeliveryAddress {
    if (!dispute.returnAddressEnc) throw notAllowed();
    return JSON.parse(this.pii.decrypt(market, dispute.returnAddressEnc)) as DeliveryAddress;
  }

  /** Sipariş şu anda uyuşmazlığa açılabilir mi (makine kuralıyla aynı). */
  private disputable(order: Order, now: Date): boolean {
    const rule = ORDER_RULES.issueReported;
    return (
      rule.from.includes(order.status) &&
      (!rule.fulfillments || rule.fulfillments.includes(order.fulfillment)) &&
      !rule.guard?.(order, now)
    );
  }

  private find(market: Market, orderId: string): Promise<DisputeWithEvidence | null> {
    return this.databases.db(market).dispute.findUnique({
      where: { orderId },
      include: { evidence: { orderBy: { createdAt: 'asc' } } },
    });
  }

  private assertFile(market: Market, contentType: string, size: number) {
    const rules = getMarketConfig(market).disputes.evidence;
    const kind = evidenceKindOf(contentType);
    if (!kind) throw invalid('contentType');
    const max = kind === 'IMAGE' ? rules.imageMaxBytes : rules.videoMaxBytes;
    if (size <= 0 || size > max) throw invalid('size', 'too_big');
  }

  /** Yükleme anahtarları: tekrarsız, sınır içinde, bu siparişin geçici önekinde. */
  private uploadKeys(market: Market, orderId: string, keys: readonly string[]): string[] {
    const unique = [...new Set(keys)];
    if (unique.length > getMarketConfig(market).disputes.evidence.max) {
      throw invalid('uploadKeys', 'too_big');
    }
    const prefix = evidenceUploadPrefix(market, orderId);
    for (const key of unique) {
      if (!key.startsWith(prefix) || !UUID.test(key.slice(prefix.length))) {
        throw invalid('uploadKeys');
      }
    }
    return unique;
  }

  /**
   * Yüklenen dosyaları doğrular ve kalıcı yere taşır. Görsel çözülüp yeniden kodlanır (yön,
   * konum dahil meta veri temizliği, WebP); video baş baytlarından doğrulanır. Geçersiz dosya
   * silinir ve istek reddedilir; o ana kadar taşınanlar da silinir.
   */
  private async store(market: Market, orderId: string, keys: string[]): Promise<StoredEvidence[]> {
    const stored: StoredEvidence[] = [];
    try {
      for (const key of keys) stored.push(await this.storeOne(market, orderId, key));
    } catch (error) {
      await this.discard(stored);
      throw error;
    }
    return stored;
  }

  private async storeOne(market: Market, orderId: string, key: string): Promise<StoredEvidence> {
    const rules = getMarketConfig(market).disputes.evidence;
    const object = await this.storage.head(key);
    const kind = object ? evidenceKindOf(object.contentType) : null;
    const max = kind === 'IMAGE' ? rules.imageMaxBytes : rules.videoMaxBytes;
    if (!object || !kind || object.size > max) throw this.rejected();
    const target = `${evidencePrefix(market, orderId)}${randomUUID()}`;
    if (kind === 'VIDEO') {
      const head = await this.storage.peek(key, SNIFF_BYTES);
      if (!videoMatches(object.contentType, head)) {
        await this.storage.delete(key);
        throw this.rejected();
      }
      // Konum ve cihaz meta verisi silinir (ADR-0088); görüntü yeniden kodlanmaz.
      let patches: Patch[];
      try {
        patches = await metadataPatches(object.size, (offset, length) =>
          this.storage.range(key, offset, length),
        );
      } catch (error) {
        if (!(error instanceof VideoRejected)) throw error;
        await this.storage.delete(key);
        throw this.rejected();
      }
      if (patches.length === 0) await this.storage.copy(key, target);
      else {
        await this.storage.rewrite(key, target, object.size, object.contentType, (chunk, at) =>
          applyPatches(chunk, at, patches),
        );
      }
      await this.storage.delete(key);
      return { kind, key: target, contentType: object.contentType, size: object.size };
    }
    let body: Uint8Array;
    try {
      const processed = await processMessageImage(await this.storage.get(key, max));
      body = processed.variants.at(-1)!.body;
    } catch (error) {
      if (!(error instanceof ImageRejected)) throw error;
      await this.storage.delete(key);
      throw this.rejected();
    }
    const webp = `${target}.webp`;
    await this.storage.put(webp, body, 'image/webp', 'private');
    await this.storage.delete(key);
    return { kind, key: webp, contentType: 'image/webp', size: body.length };
  }

  private rejected() {
    return fail('dispute.errors.evidenceInvalid', HttpStatus.UNPROCESSABLE_ENTITY);
  }

  /** İşlem başarısız olursa taşınan kanıtları siler (kayıtsız dosya kalmasın). */
  private async guarded<T>(
    evidence: readonly StoredEvidence[],
    work: () => Promise<T>,
  ): Promise<T> {
    try {
      return await work();
    } catch (error) {
      await this.discard(evidence);
      throw error;
    }
  }

  private async discard(evidence: readonly StoredEvidence[]) {
    await Promise.all(evidence.map((e) => this.storage.delete(e.key).catch(() => undefined)));
  }

  private evidenceRows(
    evidence: readonly StoredEvidence[],
    party: DisputeParty,
    uploaderId: string,
  ) {
    return evidence.map((e) => ({
      party,
      uploaderId,
      kind: e.kind,
      key: e.key,
      contentType: e.contentType,
      size: e.size,
    }));
  }

  private async present(
    market: Market,
    order: Order,
    dispute: DisputeWithEvidence,
    role: OrderRole,
    now: Date,
  ) {
    const [shipment, redelivery] = await Promise.all([
      this.returnShipment(market, order.id),
      this.databases.db(market).shipment.findUnique({
        where: { orderId_kind: { orderId: order.id, kind: 'REDELIVERY' } },
      }),
    ]);
    const actions: string[] = [];
    if (
      dispute.status === 'DECIDED' &&
      !dispute.appealedAt &&
      dispute.appealDeadline &&
      dispute.appealDeadline > now
    ) {
      actions.push('appeal');
    }
    if (role === 'seller') {
      if (dispute.status === 'AWAITING_SELLER' && dispute.responseDeadline > now) {
        actions.push('accept', 'contest');
      }
      if (
        dispute.status === 'AWAITING_INSPECTION' &&
        dispute.inspectDeadline &&
        dispute.inspectDeadline > now
      ) {
        actions.push('returnReceived', 'returnRejected');
      }
    }
    if (role === 'buyer') {
      if (
        dispute.status === 'RETURN_PENDING' &&
        !shipment &&
        dispute.returnDeadline &&
        dispute.returnDeadline > now
      ) {
        actions.push('shipReturn');
      }
      if (WITHDRAWABLE.includes(dispute.status)) actions.push('withdraw');
    }
    const money = (amount: bigint | null) =>
      amount === null ? null : { amountMinor: Number(amount), currency: order.currency };
    return {
      reason: dispute.reason,
      description: dispute.description,
      status: dispute.status,
      outcome: dispute.outcome,
      needsReturn: needsReturn(order.fulfillment, dispute.reason),
      responseDeadline: dispute.responseDeadline.toISOString(),
      sellerStatement: dispute.sellerStatement,
      refund: money(dispute.refundMinor),
      // İade adresi yalnızca satıcıya: alıcı gönderiyi platform koduyla verir (ADR-0045).
      returnAddress:
        role === 'seller' && dispute.returnAddressEnc ? this.returnAddress(market, dispute) : null,
      returnDeadline: dispute.returnDeadline?.toISOString() ?? null,
      returnShipment: shipmentView(shipment),
      // Hakem kararıyla ürün alıcıya geri gönderilir: satıcı bu kodla kargolar (ADR-0046).
      redelivery: shipmentView(redelivery),
      escalation: dispute.escalation,
      decision:
        dispute.decisionOutcome && dispute.decidedAt
          ? {
              outcome: dispute.decisionOutcome,
              refund: money(dispute.decisionRefundMinor),
              reason: dispute.decisionReason,
              sendBack: dispute.decisionSendBack,
              decidedAt: dispute.decidedAt.toISOString(),
              appealDeadline: dispute.appealDeadline?.toISOString() ?? null,
              final: dispute.appealedAt !== null || dispute.status === 'RESOLVED',
            }
          : null,
      appeal: dispute.appealedAt
        ? {
            by: dispute.appealedBy,
            statement: dispute.appealStatement,
            at: dispute.appealedAt.toISOString(),
          }
        : null,
      returnDeliveredAt: dispute.returnDeliveredAt?.toISOString() ?? null,
      inspectDeadline: dispute.inspectDeadline?.toISOString() ?? null,
      // Satıcıdan alınan kargo bedelleri yalnızca satıcıya; alıcının iadesinden düşülen iade kargosu
      // iki tarafa.
      returnShipping:
        dispute.returnShippingParty === 'BUYER' || role === 'seller'
          ? money(dispute.returnShippingMinor)
          : null,
      outboundShipping: role === 'seller' ? money(dispute.outboundShippingMinor) : null,
      createdAt: dispute.createdAt.toISOString(),
      respondedAt: dispute.respondedAt?.toISOString() ?? null,
      resolvedAt: dispute.resolvedAt?.toISOString() ?? null,
      evidence: await Promise.all(
        dispute.evidence.map(async (e) => ({
          party: e.party,
          kind: e.kind,
          contentType: e.contentType,
          url: await this.storage.createDownload(e.key, EVIDENCE_URL_TTL),
          createdAt: e.createdAt.toISOString(),
        })),
      ),
      actions,
    };
  }
}
