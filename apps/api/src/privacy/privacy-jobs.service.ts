import { getMarketConfig } from '@argus/config';
import { encodeId, MARKETS, type Market } from '@argus/types';
import { Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS } from '../auth/auth.types.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { videoFiles } from '../listing-videos/listing-video.js';
import { photoFiles } from '../listings/listing-photos.js';
import { MailService } from '../mail/mail.service.js';
import { renderEmail } from '../mail/templates.js';
import { reviewPhotoFiles } from '../reviews/review-photos.service.js';
import { StorageService } from '../storage/storage.service.js';
import {
  deleteMessagingRecords,
  deleteSellerConversations,
  EXPORT_NOTIFICATIONS,
  exportConversations,
  redactBuyerMessages,
  redactOrderMessages,
} from './messaging-privacy.js';

const DAY_MS = 86_400_000;
/** Bir taramada en fazla bu kadar hesap anonimleştirilir; kalanlar sonraki taramada. */
const SWEEP_BATCH = 100;
/** Dışa aktarma dosyasında en fazla bu kadar etkinlik kaydı. */
const MAX_ACTIVITY = 1000;

export interface SweepResult {
  readonly anonymized: number;
  readonly expiredExports: number;
}

/**
 * KVKK md. 11 / GDPR md. 15, 17, 20 işleri: veri dışa aktarma dosyası üretimi, bekleme süresi
 * dolan hesapların anonimleştirilmesi ve süresi dolan dışa aktarma dosyalarının silinmesi.
 * Her iş tekrar çalıştırılabilir (idempotent): durum `PENDING` değilse hiçbir şey yapmaz.
 */
@Injectable()
export class PrivacyJobs {
  private readonly logger = new Logger(PrivacyJobs.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly pii: PiiCrypto,
    private readonly storage: StorageService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
  ) {}

  async processExport(market: Market, requestId: string): Promise<void> {
    const db = this.databases.db(market);
    const request = await db.dataRequest.findUnique({ where: { id: requestId } });
    if (!request || request.type !== 'EXPORT' || request.status !== 'PENDING') return;

    const user = await db.user.findUniqueOrThrow({
      where: { id: request.userId },
      include: {
        profile: true,
        sessions: { orderBy: { createdAt: 'asc' } },
        socialAccounts: { orderBy: { createdAt: 'asc' } },
        consents: { include: { document: true }, orderBy: { createdAt: 'asc' } },
        bankAccounts: { orderBy: { createdAt: 'asc' } },
        business: true,
        identityVerifications: { orderBy: { createdAt: 'asc' } },
        dataRequests: { orderBy: { createdAt: 'asc' } },
        listings: {
          orderBy: { createdAt: 'asc' },
          include: { _count: { select: { photos: true } } },
        },
        favoriteLists: { orderBy: { createdAt: 'asc' } },
        favorites: { orderBy: { createdAt: 'asc' } },
        savedSearches: { orderBy: { createdAt: 'asc' } },
        savedAddresses: { orderBy: { createdAt: 'asc' } },
        garageItems: { orderBy: { createdAt: 'asc' }, include: { dates: true } },
        choiceBoards: { orderBy: { createdAt: 'asc' }, include: { items: true } },
        viewingBookings: { orderBy: { startsAt: 'asc' } },
        storeFollows: {
          orderBy: { createdAt: 'asc' },
          select: { createdAt: true, store: { select: { slug: true, name: true } } },
        },
        sellerFollows: {
          orderBy: { createdAt: 'asc' },
          select: {
            createdAt: true,
            seller: { select: { profile: { select: { displayName: true } } } },
          },
        },
        cartItems: { orderBy: { createdAt: 'asc' } },
        listingReports: { orderBy: { createdAt: 'asc' } },
      },
    });
    const activity = await db.auditLog.findMany({
      where: { actorId: user.id },
      orderBy: { createdAt: 'desc' },
      take: MAX_ACTIVITY,
    });
    const [
      conversations,
      notifications,
      notificationPreferences,
      reviews,
      reviewReports,
      questions,
      questionReports,
      buyRequests,
      buyRequestReports,
      supportTickets,
      disputes,
      coupons,
      couponRedemptions,
      invites,
      multiBuys,
    ] = await Promise.all([
      exportConversations(this.databases, market, user.id, (m, id) => this.displayName(m, id)),
      db.notification.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
        take: EXPORT_NOTIFICATIONS,
      }),
      db.notificationPreference.findMany({ where: { userId: user.id } }),
      // Yazdığı ve aldığı yorumlar (Faz 8i): sipariş ve iki taraf aynı markette.
      db.review.findMany({
        where: { OR: [{ buyerId: user.id }, { sellerId: user.id }] },
        orderBy: { createdAt: 'asc' },
        include: { _count: { select: { photos: true } } },
      }),
      // Yorum şikâyetleri yorumun marketinde tutulur: her market taranır.
      Promise.all(
        MARKETS.map((m) =>
          this.databases.db(m).reviewReport.findMany({
            where: { reporterMarket: market, reporterId: user.id },
            orderBy: { createdAt: 'asc' },
          }),
        ),
      ),
      // Sorduğu ve ilanlarında cevapladığı sorular (giydirme e3): başkasının sorusu verilmez.
      db.listingQuestion.findMany({
        where: { OR: [{ askerId: user.id }, { listing: { sellerId: user.id } }] },
        orderBy: { createdAt: 'asc' },
      }),
      db.questionReport.findMany({
        where: { reporterId: user.id },
        orderBy: { createdAt: 'asc' },
      }),
      // Alım ilanları (ADR-0134); gelen öneriler başka satıcıların ilanlarıdır, verilmez.
      db.buyRequest.findMany({ where: { buyerId: user.id }, orderBy: { createdAt: 'asc' } }),
      db.buyRequestReport.findMany({
        where: { reporterId: user.id },
        orderBy: { createdAt: 'asc' },
      }),
      // Destek talepleri (Faz 8j): görevli iç notları kullanıcıya verilmez (ADR-0062).
      db.supportTicket.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'asc' },
        include: {
          messages: {
            where: { internal: false },
            orderBy: { createdAt: 'asc' },
            include: { _count: { select: { attachments: true } } },
          },
        },
      }),
      // Uyuşmazlıklar (ADR-0088): taraf olduğu siparişler; karşı tarafın yazdıkları ve kanıtları
      // onun kişisel verisidir, dosyaya yalnızca kullanıcının kendi metinleri ve kanıtları girer.
      db.dispute.findMany({
        where: { OR: [{ buyerId: user.id }, { sellerId: user.id }] },
        orderBy: { createdAt: 'asc' },
        include: {
          order: { select: { currency: true } },
          evidence: { where: { uploaderId: user.id }, orderBy: { createdAt: 'asc' } },
        },
      }),
      // Kendisine özel ve mağazasının açtığı kuponlar, kullandığı haklar (ADR-0119).
      db.coupon.findMany({
        where: { OR: [{ ownerId: user.id }, { storeUserId: user.id }] },
        orderBy: { createdAt: 'asc' },
      }),
      db.couponRedemption.findMany({
        where: { buyerId: user.id },
        orderBy: { createdAt: 'asc' },
        include: { coupon: { select: { code: true } } },
      }),
      // Davetler (ADR-0120); karşı tarafın kimliği verilmez.
      db.invite.findMany({
        where: { OR: [{ inviterId: user.id }, { inviteeId: user.id }] },
        orderBy: { createdAt: 'asc' },
      }),
      // Mağazasının çoklu alım kampanyaları (ADR-0144); hesap silinince mağazayla birlikte silinir.
      db.multiBuy.findMany({ where: { storeUserId: user.id }, orderBy: { createdAt: 'asc' } }),
    ]);
    const decrypt = (value: string | null) => (value ? this.pii.decrypt(market, value) : null);
    const now = new Date();

    // Alan adları sabit ve İngilizce: dosya makinece okunabilir (GDPR md. 20 taşınabilirlik).
    const document = {
      format: 'argus-data-export/1',
      exportedAt: now.toISOString(),
      account: {
        id: encodeId(market, user.id),
        market,
        locale: user.locale,
        email: decrypt(user.emailEnc),
        emailVerifiedAt: user.emailVerifiedAt,
        phone: decrypt(user.phoneEnc),
        phoneVerifiedAt: user.phoneVerifiedAt,
        type: user.type,
        kycLevel: user.kycLevel,
        status: user.status,
        twoFactorEnabled: user.totpEnabledAt !== null,
        createdAt: user.createdAt,
        identity: user.identityVerifiedAt
          ? {
              verifiedAt: user.identityVerifiedAt,
              nationalId: decrypt(user.nationalIdEnc),
              legalName: decrypt(user.legalNameEnc),
            }
          : null,
      },
      profile: user.profile && {
        displayName: user.profile.displayName,
        bio: user.profile.bio,
        hasAvatar: user.profile.avatarKey !== null,
      },
      sessions: user.sessions.map((s) => ({
        deviceName: s.deviceName,
        userAgent: s.userAgent,
        createdAt: s.createdAt,
        lastUsedAt: s.lastUsedAt,
        revokedAt: s.revokedAt,
      })),
      socialAccounts: user.socialAccounts.map((a) => ({
        provider: a.provider,
        createdAt: a.createdAt,
        lastUsedAt: a.lastUsedAt,
      })),
      consents: user.consents.map((c) => ({
        document: c.document.type,
        version: c.document.version,
        locale: c.document.locale,
        granted: c.granted,
        at: c.createdAt,
      })),
      bankAccounts: user.bankAccounts.map((b) => ({
        iban: decrypt(b.ibanEnc),
        holderName: decrypt(b.holderNameEnc),
        isDefault: b.isDefault,
        createdAt: b.createdAt,
        deletedAt: b.deletedAt,
      })),
      business: user.business && {
        taxIdType: user.business.taxIdType,
        taxId: decrypt(user.business.taxIdEnc),
        legalName: user.business.legalName,
        taxOffice: user.business.taxOffice,
        vatNumber: user.business.vatNumber,
        addressLine: user.business.addressLine,
        city: user.business.city,
        district: user.business.district,
        postalCode: user.business.postalCode,
        invoiceEmail: user.business.invoiceEmail,
        status: user.business.status,
        documents: user.business.documentKeys.length,
        submittedAt: user.business.submittedAt,
      },
      identityVerifications: user.identityVerifications.map((v) => ({
        provider: v.provider,
        status: v.status,
        createdAt: v.createdAt,
        decidedAt: v.decidedAt,
      })),
      dataRequests: user.dataRequests.map((r) => ({
        type: r.type,
        status: r.status,
        createdAt: r.createdAt,
        completedAt: r.completedAt,
      })),
      listings: user.listings.map((l) => ({
        id: l.id,
        status: l.status,
        categoryId: l.categoryId,
        title: l.title,
        description: l.description,
        locale: l.originalLocale,
        attributes: l.attributes,
        price:
          l.priceMinor === null
            ? null
            : { amountMinor: Number(l.priceMinor), currency: l.currency },
        delivery: l.delivery,
        placeId: l.placeId,
        neighborhood: l.neighborhood,
        createdAt: l.createdAt,
        publishedAt: l.publishedAt,
        expiresAt: l.expiresAt,
        soldAt: l.soldAt,
        photos: l._count.photos,
      })),
      favoriteLists: user.favoriteLists.map((f) => ({
        id: f.id,
        name: f.name,
        createdAt: f.createdAt,
      })),
      favorites: user.favorites.map((f) => ({
        listingId: f.listingId,
        listId: f.listId,
        notify: f.notify,
        note: f.note,
        createdAt: f.createdAt,
      })),
      savedSearches: user.savedSearches.map((s) => ({
        name: s.name,
        categoryId: s.categoryId,
        filters: s.filters,
        notify: s.notify,
        createdAt: s.createdAt,
      })),
      garage: user.garageItems.map((item) => ({
        name: item.name,
        categoryId: item.categoryId,
        attributes: item.attributes,
        placeId: item.placeId,
        dates: item.dates.map(({ kind, dueOn }) => ({ kind, dueOn })),
        createdAt: item.createdAt,
      })),
      viewings: user.viewingBookings.map(({ listingId, startsAt, bookedAt }) => ({
        listingId,
        startsAt,
        bookedAt,
      })),
      // Oy verenlerin adları başkasının verisidir: dosyaya yazılmaz.
      choiceBoards: user.choiceBoards.map((board) => ({
        title: board.title,
        listingIds: board.items.map((item) => item.listingId),
        createdAt: board.createdAt,
        expiresAt: board.expiresAt,
      })),
      savedAddresses: user.savedAddresses.map((a) => ({
        label: a.label,
        address: JSON.parse(this.pii.decrypt(market, a.dataEnc)) as unknown,
        isDefault: a.isDefault,
        createdAt: a.createdAt,
      })),
      storeFollows: user.storeFollows.map((f) => ({
        slug: f.store.slug,
        name: f.store.name,
        createdAt: f.createdAt,
      })),
      sellerFollows: user.sellerFollows.map((f) => ({
        name: f.seller.profile?.displayName ?? null,
        createdAt: f.createdAt,
      })),
      cart: user.cartItems.map((item) => ({
        listingId: item.listingId,
        quantity: item.quantity,
        addedPriceMinor: Number(item.addedPriceMinor),
        createdAt: item.createdAt,
      })),
      coupons: coupons.map((c) => ({
        code: c.code,
        role: c.ownerId === user.id ? 'OWNER' : 'STORE',
        kind: c.kind,
        amountMinor: c.amountMinor === null ? null : Number(c.amountMinor),
        percentBps: c.percentBps,
        currency: c.currency,
        endsAt: c.endsAt,
        createdAt: c.createdAt,
      })),
      multiBuys: multiBuys.map((m) => ({
        kind: m.kind,
        minQuantity: m.minQuantity,
        payQuantity: m.payQuantity,
        percentBps: m.percentBps,
        categoryKey: m.categoryKey,
        endsAt: m.endsAt,
        createdAt: m.createdAt,
      })),
      couponRedemptions: couponRedemptions.map((r) => ({
        code: r.coupon.code,
        discountMinor: Number(r.discountMinor),
        status: r.status,
        createdAt: r.createdAt,
      })),
      inviteCode: user.inviteCode,
      invites: invites.map((i) => ({
        role: i.inviterId === user.id ? 'INVITER' : 'INVITEE',
        status: i.status,
        createdAt: i.createdAt,
        decidedAt: i.decidedAt,
      })),
      listingReports: user.listingReports.map((r) => ({
        listingId: r.listingId,
        reason: r.reason,
        note: r.note,
        status: r.status,
        createdAt: r.createdAt,
      })),
      conversations,
      reviews: reviews.map((r) => ({
        role: r.buyerId === user.id ? 'AUTHOR' : 'SUBJECT',
        orderId: r.orderId,
        rating: r.rating,
        comment: r.comment,
        photos: r._count.photos,
        reply: r.reply,
        status: r.status,
        createdAt: r.createdAt,
        editedAt: r.editedAt,
        repliedAt: r.repliedAt,
      })),
      reviewReports: reviewReports.flat().map((r) => ({
        reviewId: r.reviewId,
        reason: r.reason,
        note: r.note,
        status: r.status,
        createdAt: r.createdAt,
      })),
      questions: questions.map((q) => {
        const asked = q.askerId === user.id;
        return {
          role: asked ? 'ASKER' : 'SELLER',
          listingId: q.listingId,
          text: asked ? q.text : null,
          answer: asked ? null : q.answer,
          status: q.status,
          createdAt: q.createdAt,
          answeredAt: q.answeredAt,
        };
      }),
      questionReports: questionReports.map((r) => ({
        questionId: r.questionId,
        reason: r.reason,
        note: r.note,
        status: r.status,
        createdAt: r.createdAt,
      })),
      buyRequests: buyRequests.map((r) => ({
        title: r.title,
        description: r.description,
        categoryId: r.categoryId,
        placeId: r.placeId,
        budgetMinor: r.budgetMinor === null ? null : Number(r.budgetMinor),
        currency: r.currency,
        status: r.status,
        createdAt: r.createdAt,
        expiresAt: r.expiresAt,
      })),
      buyRequestReports: buyRequestReports.map((r) => ({
        requestId: r.requestId,
        reason: r.reason,
        note: r.note,
        status: r.status,
        createdAt: r.createdAt,
      })),
      supportTickets: supportTickets.map((t) => ({
        number: t.number,
        category: t.category,
        subject: t.subject,
        status: t.status,
        createdAt: t.createdAt,
        closedAt: t.closedAt,
        rating: t.rating,
        ratingComment: t.ratingComment,
        messages: t.messages.map((m) => ({
          author: m.author,
          body: m.body,
          attachments: m._count.attachments,
          createdAt: m.createdAt,
        })),
      })),
      disputes: disputes.map((d) => {
        const role = d.buyerId === user.id ? 'BUYER' : 'SELLER';
        const money = (minor: bigint | null) =>
          minor === null ? null : { amountMinor: Number(minor), currency: d.order.currency };
        return {
          role,
          orderId: d.orderId,
          reason: d.reason,
          status: d.status,
          createdAt: d.createdAt,
          statement: role === 'BUYER' ? d.description : d.sellerStatement,
          respondedAt: d.respondedAt,
          appeal: d.appealedBy === role ? { at: d.appealedAt, statement: d.appealStatement } : null,
          decision: d.decidedAt
            ? {
                outcome: d.decisionOutcome,
                reason: d.decisionReason,
                refund: money(d.decisionRefundMinor),
                decidedAt: d.decidedAt,
              }
            : null,
          outcome: d.outcome,
          refund: money(d.refundMinor),
          resolvedAt: d.resolvedAt,
          evidence: d.evidence.map((e) => ({
            kind: e.kind,
            contentType: e.contentType,
            size: e.size,
            createdAt: e.createdAt,
          })),
        };
      }),
      notifications: notifications.map((n) => ({
        type: n.type,
        data: n.data,
        readAt: n.readAt,
        createdAt: n.createdAt,
      })),
      notificationPreferences: notificationPreferences.map((p) => ({
        category: p.category,
        channel: p.channel,
        enabled: p.enabled,
      })),
      activity: activity.map((a) => ({
        action: a.action,
        at: a.createdAt,
        userAgent: a.userAgent,
      })),
    };

    const config = getMarketConfig(market);
    const key = `exports/${market.toLowerCase()}/${user.id}/${request.id}.json`;
    await this.storage.put(
      key,
      JSON.stringify(document, null, 2),
      'application/json; charset=utf-8',
    );
    const expiresAt = new Date(now.getTime() + config.dataExportLinkDays * DAY_MS);
    const url = await this.storage.createDownload(
      key,
      config.dataExportLinkDays * 86_400,
      `argus-${now.toISOString().slice(0, 10)}.json`,
    );
    await db.$transaction(async (tx) => {
      await tx.dataRequest.update({
        where: { id: request.id },
        data: { status: 'COMPLETED', fileKey: key, expiresAt, completedAt: now },
      });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.dataExportCompleted,
        targetId: user.id,
        metadata: { requestId: request.id },
      });
    });
    this.mail.sendInBackground({
      to: this.pii.decrypt(market, user.emailEnc),
      ...renderEmail(user.locale, 'dataExportReady', {
        name: user.profile?.displayName ?? '',
        actionUrl: url,
        values: { days: config.dataExportLinkDays },
      }),
    });
  }

  /** Tüm denemeler başarısız olunca talebi `FAILED` işaretler (kullanıcı yeniden isteyebilir). */
  async markExportFailed(market: Market, requestId: string): Promise<void> {
    await this.databases.db(market).dataRequest.updateMany({
      where: { id: requestId, status: 'PENDING' },
      data: { status: 'FAILED', completedAt: new Date() },
    });
  }

  /**
   * Hesabı anonimleştirir (geri alınamaz). Kişisel veriler ve dosyalar silinir. Rıza kayıtları
   * (ispat yükümlülüğü) ve denetim kayıtları (5651) kişisel veri içermeden kalır.
   */
  async anonymize(market: Market, userId: string, now = new Date()): Promise<boolean> {
    const db = this.databases.db(market);
    const user = await db.user.findUnique({
      where: { id: userId },
      include: {
        profile: true,
        business: true,
        store: true,
        dataRequests: true,
        listings: {
          select: { photos: { select: { uploadKey: true, publicKey: true } }, video: true },
        },
      },
    });
    if (!user || user.status !== 'PENDING_DELETION') return false;

    const email = this.pii.decrypt(market, user.emailEnc);
    // Alıcı tarafındaki iletiler her markette ayrı işlemle içeriksizleşir; tekrar çalıştırılabilir.
    // Fotoğraflar hemen silinir: kayıttaki anahtar kalktı, sonradan bulunamazlar.
    await this.deleteFiles(await redactBuyerMessages(this.databases, market, userId, now));
    await redactOrderMessages(this.databases, market, userId, now);
    // Başka marketteki yorumlara yaptığı şikâyetler o marketin veritabanında (tekrar çalışabilir).
    for (const other of MARKETS.filter((m) => m !== market)) {
      await this.databases
        .db(other)
        .reviewReport.deleteMany({ where: { reporterMarket: market, reporterId: userId } });
    }
    const messageFiles: string[] = [];
    // Destek ekleri (Faz 8j): talepler aşağıda silinir, dosyalar işlemden sonra.
    const supportFiles = await db.supportAttachment.findMany({
      where: { message: { ticket: { userId } } },
      select: { key: true },
    });
    // Yazdığı yorumların fotoğrafları (ADR-0137): kayıt işlemde, dosya işlemden sonra silinir.
    const reviewPhotos = await db.reviewPhoto.findMany({
      where: { review: { buyerId: userId } },
      select: { publicKey: true },
    });
    const files = [
      user.profile?.avatarKey,
      user.store?.logoKey,
      user.store?.coverKey,
      ...(user.business?.documentKeys ?? []),
      ...user.dataRequests.map((r) => r.fileKey),
      ...user.listings.flatMap((l) => [
        ...l.photos.flatMap(photoFiles),
        ...(l.video ? videoFiles(market, l.video) : []),
      ]),
      ...supportFiles.map((f) => f.key),
      ...reviewPhotos.flatMap((photo) => reviewPhotoFiles(photo.publicKey)),
    ].filter((key): key is string => Boolean(key));

    await db.$transaction(async (tx) => {
      const where = { userId };
      await tx.session.deleteMany({ where });
      await tx.oneTimeToken.deleteMany({ where });
      await tx.recoveryCode.deleteMany({ where });
      await tx.socialAccount.deleteMany({ where });
      await tx.bankAccount.deleteMany({ where });
      await tx.businessProfile.deleteMany({ where });
      // Mağaza vitrini ve abonelik durumu gider; abonelik alımları mali kayıt olarak kalır.
      await tx.store.deleteMany({ where });
      await tx.storeSubscription.deleteMany({ where });
      // Kredi, ekip ve davetler (ADR-0058): sahip ve çalışan olarak. Etkinlik kaydı sahibinde
      // gider; başka mağazadaki kaydında yalnızca kimlik kalır.
      await tx.storeCreditGrant.deleteMany({ where });
      await tx.storeMember.deleteMany({ where: { OR: [{ ownerId: userId }, { userId }] } });
      await tx.storeInvite.deleteMany({ where: { ownerId: userId } });
      await tx.storeActivity.deleteMany({ where: { ownerId: userId } });
      await tx.identityVerification.deleteMany({ where });
      await tx.profile.deleteMany({ where });
      await tx.favorite.deleteMany({ where });
      await tx.favoriteList.deleteMany({ where });
      await tx.savedSearch.deleteMany({ where });
      await tx.savedAddress.deleteMany({ where });
      await tx.garageItem.deleteMany({ where });
      await tx.choiceBoard.deleteMany({ where });
      // Gezme randevuları (ADR-0149): aldığı saat yeniden açılır; kendi ilanlarınınki ilanla silinir.
      await tx.viewingSlot.updateMany({
        where: { buyerId: userId },
        data: { buyerId: null, bookedAt: null, remindedHours: null },
      });
      await tx.storeFollow.deleteMany({ where });
      await tx.sellerFollow.deleteMany({ where: { OR: [{ userId }, { sellerId: userId }] } });
      await tx.cartItem.deleteMany({ where });
      // Kuponlar kapanır, kaydı kalır: kullanıldığı siparişin tutar dökümü onunla açıklanır.
      await tx.coupon.updateMany({
        where: { OR: [{ ownerId: userId }, { storeUserId: userId }], disabledAt: null },
        data: { disabledAt: now },
      });
      // Bekleyen davet silinir. Ödülü verilmiş davette yalnızca telefon özeti kalır: aynı kişi
      // hesabını silip yeniden açarak ikinci kez ödül alamaz (ADR-0120).
      await tx.invite.deleteMany({ where: { inviteeId: userId, status: 'PENDING' } });
      // Şikâyet notu kişisel veri içerebilir; açık şikâyetler de kalkar (eşik sayımı düşer).
      await tx.listingReport.deleteMany({ where: { reporterId: userId } });
      // Yorumlar (Faz 8i, ADR-0061): yazdığı metin ve verdiği yanıtlar silinir; yıldız satıcının
      // ortalamasında kalır, adı listede maskeli bile görünmez (profil silindi).
      await tx.review.updateMany({ where: { buyerId: userId }, data: { comment: null } });
      await tx.reviewPhoto.deleteMany({ where: { review: { buyerId: userId } } });
      await tx.review.updateMany({
        where: { sellerId: userId },
        data: { reply: null, repliedAt: null },
      });
      await tx.reviewReport.deleteMany({ where: { reporterMarket: market, reporterId: userId } });
      // Sorular (giydirme e3, ADR-0108): cevapsızlar silinir, cevaplılar kimliksiz kalır. Kendi
      // ilanlarındaki sorular ilanla birlikte aşağıda silinir.
      await tx.questionReport.deleteMany({ where: { reporterId: userId } });
      await tx.listingQuestion.deleteMany({ where: { askerId: userId, answer: null } });
      await tx.listingQuestion.updateMany({
        where: { askerId: userId },
        data: { askerId: null },
      });
      // Alım ilanları (ADR-0134): metin kişisel veri içerebilir; önerilerle birlikte silinir.
      await tx.buyRequestReport.deleteMany({ where: { reporterId: userId } });
      await tx.buyRequest.deleteMany({ where: { buyerId: userId } });
      // Destek talepleri (Faz 8j, ADR-0062): yazışma ve ekler kişisel veri; tümü silinir.
      await tx.supportTicket.deleteMany({ where });
      // İlanlardaki sohbetler (iki tarafın iletileri) ilanla birlikte silinir (ADR-0029).
      messageFiles.push(...(await deleteSellerConversations(tx, userId)));
      await deleteMessagingRecords(tx, userId);
      // İlan metni kişisel veri içerebilir; fiyat geçmişi ve olay kayıtları ilanla birlikte silinir.
      await tx.listing.deleteMany({ where: { sellerId: userId } });
      // Satılmamış dijital kodlar ilanla gider; satılmışlar alıcının siparişinde kalır.
      await tx.digitalCode.deleteMany({ where: { sellerId: userId, status: 'AVAILABLE' } });
      await tx.dataRequest.updateMany({
        where: { userId, type: 'EXPORT' },
        data: { fileKey: null },
      });
      await tx.dataRequest.updateMany({
        where: { userId, type: 'DELETION', status: 'PENDING' },
        data: { status: 'COMPLETED', completedAt: now },
      });
      await tx.user.update({
        where: { id: userId },
        data: {
          status: 'DELETED',
          deletedAt: now,
          deletionScheduledFor: null,
          // Benzersiz alanlar serbest kalır: aynı e-posta/telefon/kimlik yeniden kullanılabilir.
          emailHash: `deleted:${userId}`,
          emailEnc: '',
          emailVerifiedAt: null,
          passwordHash: '',
          phoneHash: null,
          phoneEnc: null,
          phoneVerifiedAt: null,
          totpSecretEnc: null,
          totpEnabledAt: null,
          identityVerifiedAt: null,
          nationalIdHash: null,
          nationalIdEnc: null,
          legalNameEnc: null,
          kycLevel: 0,
          inviteCode: null,
        },
      });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.accountAnonymized,
        targetId: userId,
        metadata: { files: files.length + messageFiles.length },
      });
    });

    await this.deleteFiles([...files, ...messageFiles]);
    this.mail.sendInBackground({
      to: email,
      ...renderEmail(user.locale, 'accountDeleted', { name: user.profile?.displayName ?? '' }),
    });
    return true;
  }

  private async deleteFiles(keys: readonly string[]): Promise<void> {
    for (const key of keys) {
      try {
        await this.storage.delete(key);
      } catch (error) {
        this.logger.error(`Dosya silinemedi (${key}): ${String(error)}`);
      }
    }
  }

  private async displayName(market: Market, userId: string): Promise<string | null> {
    const profile = await this.databases
      .db(market)
      .profile.findUnique({ where: { userId }, select: { displayName: true } });
    return profile?.displayName ?? null;
  }

  /** Periyodik tarama: bekleme süresi dolan hesaplar ve süresi dolan dışa aktarma dosyaları. */
  async sweep(now = new Date()): Promise<SweepResult> {
    let anonymized = 0;
    let expiredExports = 0;
    for (const market of MARKETS) {
      const db = this.databases.db(market);
      const due = await db.user.findMany({
        where: { status: 'PENDING_DELETION', deletionScheduledFor: { lte: now } },
        select: { id: true },
        take: SWEEP_BATCH,
      });
      for (const { id } of due) {
        if (await this.anonymize(market, id, now)) anonymized++;
      }

      const expired = await db.dataRequest.findMany({
        where: { type: 'EXPORT', fileKey: { not: null }, expiresAt: { lte: now } },
        select: { id: true, fileKey: true },
        take: SWEEP_BATCH,
      });
      for (const request of expired) {
        await this.storage.delete(request.fileKey!);
        await db.dataRequest.update({ where: { id: request.id }, data: { fileKey: null } });
        expiredExports++;
      }
    }
    return { anonymized, expiredExports };
  }
}
