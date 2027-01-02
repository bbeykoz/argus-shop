import type { Market, PublicId } from '@argus/types';

/** Doğrulanmış erişim tokenından gelen kimlik. */
export interface AuthUser {
  /** Veritabanı kimliği (UUIDv7) */
  readonly userId: string;
  readonly publicId: PublicId;
  /** Kullanıcının verisinin bulunduğu market (veritabanı) */
  readonly market: Market;
  readonly sessionId: string;
  /**
   * Mağaza adına çalışan (Faz 8f, ADR-0058): istek mağaza sahibi (`userId`) adına işlenir,
   * işlemi yapan gerçek kişi budur. Kendi adına isteklerde yok.
   */
  readonly actorId?: string;
}

/** İşlemi yapan gerçek kişi: çalışan temsilinde çalışan, değilse kullanıcının kendisi. */
export const actorOf = (auth: AuthUser): string => auth.actorId ?? auth.userId;

export interface TokenPair {
  readonly tokenType: 'Bearer';
  readonly accessToken: string;
  /** saniye */
  readonly expiresIn: number;
  readonly refreshToken: string;
  readonly refreshTokenExpiresAt: string;
}

export interface RequestWithAuth {
  authUser?: AuthUser;
}

export const AUDIT_ACTIONS = {
  register: 'auth.register',
  registerExisting: 'auth.register_existing',
  emailVerified: 'auth.email_verified',
  login: 'auth.login',
  socialLinked: 'auth.social_linked',
  socialUnlinked: 'auth.social_unlinked',
  loginFailed: 'auth.login_failed',
  loginBlocked: 'auth.login_blocked',
  refreshReuse: 'auth.refresh_reuse',
  logout: 'auth.logout',
  logoutAll: 'auth.logout_all',
  sessionRevoked: 'auth.session_revoked',
  passwordResetRequested: 'auth.password_reset_requested',
  passwordReset: 'auth.password_reset',
  phoneCodeSent: 'auth.phone_code_sent',
  phoneVerified: 'auth.phone_verified',
  mfaFailed: 'auth.mfa_failed',
  recoveryCodeUsed: 'auth.recovery_code_used',
  totpEnabled: 'auth.totp_enabled',
  totpDisabled: 'auth.totp_disabled',
  recoveryCodesRegenerated: 'auth.recovery_codes_regenerated',
  newSignInAlert: 'auth.new_sign_in_alert',
  identityVerification: 'kyc.identity_verification',
  bankAccountAdded: 'kyc.bank_account_added',
  bankAccountRemoved: 'kyc.bank_account_removed',
  businessSaved: 'kyc.business_saved',
  businessSubmitted: 'kyc.business_submitted',
  profileUpdated: 'profile.updated',
  holidayChanged: 'profile.holiday_changed',
  avatarChanged: 'profile.avatar_changed',
  consentChanged: 'privacy.consent_changed',
  dataExportRequested: 'privacy.data_export_requested',
  dataExportCompleted: 'privacy.data_export_completed',
  deletionRequested: 'privacy.deletion_requested',
  deletionCancelled: 'privacy.deletion_cancelled',
  accountAnonymized: 'privacy.account_anonymized',
  categoryCreated: 'catalog.category_created',
  categoryUpdated: 'catalog.category_updated',
  categoryArchived: 'catalog.category_archived',
  attributeCreated: 'catalog.attribute_created',
  attributeUpdated: 'catalog.attribute_updated',
  attributeArchived: 'catalog.attribute_archived',
  optionsChanged: 'catalog.options_changed',
  catalogImageChanged: 'catalog.image_changed',
  catalogSynced: 'catalog.synced',
  catalogSeeded: 'catalog.seeded',
  staffRoleGranted: 'staff.role_granted',
  staffUserViewed: 'staff.user_viewed',
  businessReviewViewed: 'kyc.business_viewed',
  businessApproved: 'kyc.business_approved',
  businessRejected: 'kyc.business_rejected',
  listingApproved: 'listing.approved',
  listingRejected: 'listing.rejected',
  listingPhotoRemoved: 'listing.photo_removed',
  listingVideoApproved: 'listing.video_approved',
  listingVideoRejected: 'listing.video_rejected',
  listingReportsResolved: 'listing.reports_resolved',
  moderationRuleCreated: 'moderation.rule_created',
  moderationRuleUpdated: 'moderation.rule_updated',
  moderationRuleDeleted: 'moderation.rule_deleted',
  moderationRulesSeeded: 'moderation.rules_seeded',
  messagingRestricted: 'messaging.restricted',
  messagingRestrictionLifted: 'messaging.restriction_lifted',
  penaltyApplied: 'penalty.applied',
  penaltyRevoked: 'penalty.revoked',
  penaltyAppealed: 'penalty.appealed',
  penaltyAppealDecided: 'penalty.appeal_decided',
  accountStandingChanged: 'account.standing_changed',
  dsaNoticeSubmitted: 'dsa.notice_submitted',
  dsaNoticeConfirmed: 'dsa.notice_confirmed',
  dsaNoticeResolved: 'dsa.notice_resolved',
  phishingReported: 'phishing.reported',
  phishingDomainAdded: 'phishing.domain_added',
  phishingDomainDecided: 'phishing.domain_decided',
  phishingTakedownUpdated: 'phishing.takedown_updated',
  messagingPhishingBlocked: 'messaging.phishing_blocked',
  messageReportViewed: 'messaging.report_viewed',
  disputeViewed: 'arbitration.dispute_viewed',
  disputeClaimed: 'arbitration.dispute_claimed',
  disputeReleased: 'arbitration.dispute_released',
  disputeDecided: 'arbitration.dispute_decided',
  riskViewed: 'risk.order_viewed',
  riskApproved: 'risk.order_approved',
  riskRejected: 'risk.order_rejected',
  messageReportResolved: 'messaging.report_resolved',
  reviewModerated: 'review.moderated',
  questionModerated: 'question.moderated',
  buyRequestModerated: 'buyRequest.moderated',
  supportOrderClaimed: 'support.order_claimed',
  supportOrderReleased: 'support.order_released',
  supportAccountViewed: 'support.account_viewed',
  supportTicketClaimed: 'support.ticket_claimed',
  supportTicketReleased: 'support.ticket_released',
  supportTicketUpdated: 'support.ticket_updated',
  supportTicketClosed: 'support.ticket_closed',
  mediationVerified: 'support.mediation_verified',
  mediationRejected: 'support.mediation_rejected',
  feeOverrideSaved: 'fees.override_saved',
  withdrawalApproved: 'finance.withdrawal_approved',
  withdrawalRejected: 'finance.withdrawal_rejected',
  paymentCommandRetried: 'finance.command_retried',
  paymentCommandResolved: 'finance.command_resolved',
  reconciliationResolved: 'finance.reconciliation_resolved',
  reportRequested: 'finance.report_requested',
  reportDownloaded: 'finance.report_downloaded',
  invoicesRun: 'finance.invoices_run',
  invoiceRetried: 'finance.invoice_retried',
  invoiceCancelled: 'finance.invoice_cancelled',
  invoiceDownloaded: 'finance.invoice_downloaded',
  storeUpdated: 'store.updated',
  couponCreated: 'coupon.created',
  couponDisabled: 'coupon.disabled',
  multiBuyCreated: 'multi_buy.created',
  multiBuyDisabled: 'multi_buy.disabled',
  newsletterTested: 'newsletter.tested',
  storeImageChanged: 'store.image_changed',
  storeSubscriptionExtended: 'finance.store_subscription_extended',
  storeSubscriptionCancelled: 'finance.store_subscription_cancelled',
  storeInviteCreated: 'store.invite_created',
  storeInviteRevoked: 'store.invite_revoked',
  storeMemberJoined: 'store.member_joined',
  storeMemberRemoved: 'store.member_removed',
  storeMemberLeft: 'store.member_left',
  taxInfoSaved: 'kyc.tax_info_saved',
  feeOverrideDeleted: 'fees.override_deleted',
  adCampaignCreated: 'ads.campaign_created',
  adCampaignUpdated: 'ads.campaign_updated',
  adCampaignStatus: 'ads.campaign_status',
  adCreativeAdded: 'ads.creative_added',
  adCreativeRemoved: 'ads.creative_removed',
  marketSettingSaved: 'settings.saved',
  marketSettingReset: 'settings.reset',
  marketSettingReverted: 'settings.reverted',
  transparencyExported: 'transparency.exported',
  legalPublished: 'legal.published',
  faqChanged: 'faq.changed',
} as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS];
