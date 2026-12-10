import { randomUUID } from 'node:crypto';
import { getMarketConfig } from '@argus/config';
import type { MessageKey } from '@argus/i18n';
import type { Market } from '@argus/types';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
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
} from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { ImageRejected, processMessageImage } from '../listings/image-processor.js';
import { ORDER_RULES, type OrderEvent } from '../orders/order-machine.js';
import { OrderNotifier } from '../orders/order-notifier.service.js';
import { OrderTransitions, type Tx } from '../orders/order-transitions.service.js';
import type { OrderRole } from '../orders/order-view.js';
import { OrdersService } from '../orders/orders.service.js';
import type { DeliveryAddress } from '../shipping/carrier.provider.js';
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
import type {
  AcceptDisputeInput,
  ContestDisputeInput,
  EvidenceUploadInput,
  OpenDisputeInput,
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

const fail = (key: MessageKey, status = HttpStatus.CONFLICT) => new AppException(key, status);
const invalid = (field: string, code = 'invalid_value') =>
  new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
    fields: [{ field, code }],
  });
const notAllowed = () => fail('payment.errors.invalidTransition');
const notFound = () => fail('dispute.errors.notFound', HttpStatus.NOT_FOUND);
const conflict = () => fail('payment.errors.conflict');

interface StoredEvidence {
  readonly kind: EvidenceKind;
  readonly key: string;
  readonly contentType: string;
  readonly size: number;
}

type DisputeWithEvidence = Dispute & { evidence: DisputeEvidence[] };

/**
 * Uyuşmazlık (Faz 7a, ADR-0044). Alıcı sebep, açıklama ve kanıtla açar; satıcı yanıt süresinde
 * kabul eder (iade adresiyle veya doğrudan iade) ya da kendi kanıtıyla itiraz eder; yanıt
 * vermezse talep kabul edilmiş sayılır ve tam iade yapılır. Alıcı karar verilmeden talebi geri
 * çekebilir (sipariş onaylanır). Her adım sipariş geçişiyle aynı veritabanı işleminde.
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
        : dispute?.status === 'AWAITING_SELLER' && dispute.responseDeadline > now;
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
      await this.refund(market, order, dispute, {
        actor: 'SELLER',
        actorId: auth.userId,
        meta,
        now,
      });
      return this.view(auth, publicId, now);
    }
    if (!input.returnAddress) throw invalid('returnAddress', 'required');
    const address = await this.orders.resolveAddress(market, input.returnAddress);
    await this.databases.db(market).$transaction(async (tx) => {
      await this.move(tx, dispute, 'AWAITING_SELLER', {
        status: 'RETURN_PENDING',
        respondedAt: now,
        returnAddressEnc: this.pii.encrypt(market, JSON.stringify(address)),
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
          await this.move(tx, dispute, 'AWAITING_SELLER', {
            status: 'IN_ARBITRATION',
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
        await this.move(tx, dispute, dispute.status, {
          status: 'RESOLVED',
          outcome: 'WITHDRAWN',
          resolvedAt: now,
        });
      },
    });
    return this.view(auth, publicId, now);
  }

  /**
   * Yanıt süresi dolan uyuşmazlıklar kabul edilmiş sayılır: tam iade (proje sahibinin kararı,
   * 10.12.2026). Yanıt vermeyen satıcı iade adresi vermediği için ürünün iadesini isteyemez.
   */
  async sweep(market: Market, now = new Date()): Promise<number> {
    const db = this.databases.db(market);
    const due = await db.dispute.findMany({
      where: { status: 'AWAITING_SELLER', responseDeadline: { lte: now } },
      orderBy: { responseDeadline: 'asc' },
      take: BATCH,
      include: { order: true },
    });
    let accepted = 0;
    for (const { order, ...dispute } of due) {
      try {
        await this.refund(market, order, dispute, { actor: 'SYSTEM', now });
        accepted += 1;
      } catch (error) {
        this.logger.warn(`Uyuşmazlık otomatik kabul edilemedi (${dispute.id}): ${String(error)}`);
      }
    }
    return accepted;
  }

  private async refund(
    market: Market,
    order: Order,
    dispute: Dispute,
    context: { actor: 'SELLER' | 'SYSTEM'; actorId?: string; meta?: RequestMeta; now: Date },
  ) {
    const event: OrderEvent = 'disputeRefunded';
    await this.transitions.apply(market, order.id, event, {
      ...context,
      metadata: { dispute: dispute.id },
      within: async (tx, current) => {
        await this.move(tx, dispute, 'AWAITING_SELLER', {
          status: 'RESOLVED',
          outcome: 'FULL_REFUND',
          refundMinor: current.buyerTotalMinor,
          respondedAt: context.actor === 'SELLER' ? context.now : null,
          resolvedAt: context.now,
        });
      },
    });
  }

  /** Uyuşmazlığın durumunu iyimser kilitle değiştirir; arada değiştiyse çakışma. */
  private async move(
    tx: Tx,
    dispute: Dispute,
    from: DisputeStatus,
    data: Prisma.DisputeUpdateInput,
  ): Promise<void> {
    const { count } = await tx.dispute.updateMany({
      where: { id: dispute.id, status: from, version: dispute.version },
      data: { version: { increment: 1 } },
    });
    if (count === 0) throw conflict();
    await tx.dispute.update({ where: { id: dispute.id }, data });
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
      await this.storage.copy(key, target);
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
    const actions: string[] = [];
    if (
      role === 'seller' &&
      dispute.status === 'AWAITING_SELLER' &&
      dispute.responseDeadline > now
    ) {
      actions.push('accept', 'contest');
    }
    if (role === 'buyer' && WITHDRAWABLE.includes(dispute.status)) actions.push('withdraw');
    return {
      reason: dispute.reason,
      description: dispute.description,
      status: dispute.status,
      outcome: dispute.outcome,
      needsReturn: needsReturn(order.fulfillment, dispute.reason),
      responseDeadline: dispute.responseDeadline.toISOString(),
      sellerStatement: dispute.sellerStatement,
      refund:
        dispute.refundMinor === null
          ? null
          : { amountMinor: Number(dispute.refundMinor), currency: order.currency },
      returnAddress: dispute.returnAddressEnc
        ? (JSON.parse(this.pii.decrypt(market, dispute.returnAddressEnc)) as DeliveryAddress)
        : null,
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
