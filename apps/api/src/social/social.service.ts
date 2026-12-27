import { randomBytes } from 'node:crypto';
import { getMarketConfig, localizedUrl } from '@argus/config';
import type { Locale, Market, SocialProviderName } from '@argus/types';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AuthService, type LoginResult, type MfaRequired } from '../auth/auth.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ENV, perMarket, type Env } from '../config/env.js';
import type { RequestContext } from '../context/request-context.js';
import { normalizeEmail } from '../crypto/normalize.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { User } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { MailService } from '../mail/mail.service.js';
import { renderEmail } from '../mail/templates.js';
import { pkceChallenge } from './dev-social.provider.js';
import { SocialProvider } from './social-provider.js';
import {
  SocialTicketService,
  TICKET_TTL_SECONDS,
  type SocialTicket,
} from './social-ticket.service.js';

/** Sağlayıcı adları marka adıdır, çevrilmez. */
export const PROVIDER_LABELS: Record<SocialProviderName, string> = {
  google: 'Google',
  apple: 'Apple',
};

/** Hesap yok (`signup`) ya da aynı e-postayla üyelik var (`link`): kullanıcı bir adım daha atar. */
export interface SocialPending {
  readonly step: 'signup' | 'link';
  readonly provider: SocialProviderName;
  readonly ticket: string;
  readonly email: string;
  readonly name: string | null;
  /** Var olan hesabın şifresi yoksa önce "Şifremi unuttum" ile belirlenir. */
  readonly hasPassword: boolean;
  /** saniye */
  readonly expiresIn: number;
}

export interface SocialAccountsView {
  readonly hasPassword: boolean;
  readonly providers: readonly SocialProviderName[];
  readonly items: readonly {
    readonly provider: SocialProviderName;
    readonly createdAt: string;
    readonly lastUsedAt: string;
  }[];
}

export interface SocialRegisterInput {
  readonly ticket: string;
  readonly displayName: string;
  readonly locale?: Locale | undefined;
  readonly marketingOptIn?: boolean | undefined;
  readonly inviteCode?: string | undefined;
  readonly deviceName?: string | undefined;
}

export interface SocialLinkInput {
  readonly ticket: string;
  readonly password: string;
  readonly deviceName?: string | undefined;
}

const failed = () => new AppException('auth.errors.socialFailed', HttpStatus.UNAUTHORIZED);
const expired = () => new AppException('auth.errors.socialExpired', HttpStatus.UNAUTHORIZED);

/**
 * Google / Apple ile giriş ve üyelik (rakip 3a, ADR-0121). Kurallar:
 * - Kişi sağlayıcının değişmez kimliğiyle (`sub`) tanınır, e-postayla değil.
 * - Aynı e-postayla üyelik varsa kendiliğinden bağlanmaz: hesabın şifresi bir kez sorulur.
 *   Yoksa sağlayıcı hesabını ele geçiren, Argus hesabını da ele geçirirdi.
 * - İki adımlı doğrulama açık hesapta ikinci adım yine istenir.
 * - Sağlayıcının doğrulamadığı e-posta kabul edilmez.
 */
@Injectable()
export class SocialService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly pii: PiiCrypto,
    private readonly provider: SocialProvider,
    private readonly tickets: SocialTicketService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async start(provider: SocialProviderName, locale: Locale, market: Market) {
    if (!getMarketConfig(market).socialLogin.providers.includes(provider)) {
      throw new AppException('auth.errors.socialUnavailable', HttpStatus.NOT_FOUND);
    }
    const codeVerifier = randomBytes(32).toString('base64url');
    const nonce = randomBytes(24).toString('base64url');
    const redirectUri = localizedUrl(
      perMarket(this.env, 'APP_BASE_URL', market),
      locale,
      'socialCallback',
    );
    const state = await this.tickets.createState(market, {
      provider,
      codeVerifier,
      nonce,
      redirectUri,
    });
    return {
      state,
      url: this.provider.authorizeUrl(provider, {
        locale,
        state,
        nonce,
        codeChallenge: pkceChallenge(codeVerifier),
        redirectUri,
      }),
    };
  }

  async complete(
    input: {
      readonly state: string;
      readonly code: string;
      readonly deviceName?: string | undefined;
    },
    ctx: RequestContext,
    meta: RequestMeta,
  ): Promise<LoginResult | MfaRequired | SocialPending> {
    const taken = await this.tickets.takeState(input.state);
    if (!taken) throw expired();
    const { state } = taken;
    const identity = await this.provider.exchange(state.provider, {
      code: input.code,
      codeVerifier: state.codeVerifier,
      nonce: state.nonce,
      redirectUri: state.redirectUri,
    });
    if (!identity) throw failed();

    const linked = await this.linkedUser(state.provider, identity.subject, taken.market);
    if (linked) {
      const result = await this.auth.externalLogin(
        linked.market,
        linked.user,
        meta,
        input.deviceName,
      );
      await this.databases.db(linked.market).socialAccount.update({
        where: { id: linked.accountId },
        data: { lastUsedAt: new Date() },
      });
      return result;
    }

    if (!identity.email || !identity.emailVerified) {
      throw new AppException('auth.errors.socialEmail', HttpStatus.FORBIDDEN, {
        values: { provider: PROVIDER_LABELS[state.provider] },
      });
    }
    const email = normalizeEmail(identity.email);
    const existing = await this.auth.findUserByEmail(email, ctx.market);
    const ticket: SocialTicket = {
      provider: state.provider,
      subject: identity.subject,
      email,
      name: identity.name,
    };
    return {
      step: existing ? 'link' : 'signup',
      provider: state.provider,
      ticket: await this.tickets.createTicket(taken.market, ticket),
      email,
      name: identity.name,
      hasPassword: existing ? existing.user.passwordHash !== '' : false,
      expiresIn: TICKET_TTL_SECONDS,
    };
  }

  /** Yeni üyelik: e-posta sağlayıcıda doğrulandığı için ayrıca doğrulama e-postası gitmez. */
  async register(
    input: SocialRegisterInput,
    ctx: RequestContext,
    meta: RequestMeta,
  ): Promise<LoginResult | MfaRequired> {
    const found = await this.tickets.ticket(input.ticket);
    if (!found) throw expired();
    const { market, ticket } = found;
    const taken = () => new AppException('auth.errors.socialEmailTaken', HttpStatus.CONFLICT);
    // Bilet verildikten sonra aynı e-postayla üye olunmuş olabilir.
    if (await this.auth.findUserByEmail(ticket.email, market)) throw taken();
    const user = await this.auth.createAccount(
      market,
      {
        email: ticket.email,
        displayName: input.displayName,
        locale: input.locale ?? ctx.locale,
        passwordHash: '',
        emailVerifiedAt: new Date(),
        marketingOptIn: input.marketingOptIn,
        inviteCode: input.inviteCode,
        social: { provider: ticket.provider, subjectHash: this.subjectHash(market, ticket) },
      },
      meta,
    );
    if (!user) throw taken();
    await this.tickets.finish(input.ticket);
    return this.auth.externalLogin(market, user, meta, input.deviceName);
  }

  /** Var olan hesaba bağlama: hesabın şifresi bir kez istenir (giriş kilidi burada da sayar). */
  async link(
    input: SocialLinkInput,
    ctx: RequestContext,
    meta: RequestMeta,
  ): Promise<LoginResult | MfaRequired> {
    const found = await this.tickets.ticket(input.ticket);
    if (!found) throw expired();
    const { ticket } = found;
    const { market, user } = await this.auth.checkPassword(
      { email: ticket.email, password: input.password },
      ctx,
      meta,
    );
    const db = this.databases.db(market);
    const subjectHash = this.subjectHash(market, ticket);
    const now = new Date();
    await db.$transaction(async (tx) => {
      await tx.socialAccount.upsert({
        where: { userId_provider: { userId: user.id, provider: ticket.provider } },
        create: { userId: user.id, provider: ticket.provider, subjectHash },
        update: { subjectHash, lastUsedAt: now },
      });
      // Sağlayıcı e-postanın sahipliğini kanıtladı; şifre de hesabın sahibini.
      if (!user.emailVerifiedAt) {
        await tx.user.update({ where: { id: user.id }, data: { emailVerifiedAt: now } });
      }
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.socialLinked,
        actorId: user.id,
        targetId: user.id,
        meta,
        metadata: { provider: ticket.provider },
      });
    });
    await this.tickets.finish(input.ticket);
    this.mail.sendInBackground({
      to: ticket.email,
      ...renderEmail(user.locale, 'socialLinked', {
        name: user.profile?.displayName ?? '',
        actionUrl: localizedUrl(
          perMarket(this.env, 'APP_BASE_URL', market),
          user.locale,
          'accountSecurity',
        ),
        values: { provider: PROVIDER_LABELS[ticket.provider] },
      }),
    });
    return this.auth.externalLogin(market, user, meta, input.deviceName);
  }

  async mine(auth: AuthUser): Promise<SocialAccountsView> {
    const db = this.databases.db(auth.market);
    const [user, rows] = await Promise.all([
      db.user.findUniqueOrThrow({ where: { id: auth.userId }, select: { passwordHash: true } }),
      db.socialAccount.findMany({
        where: { userId: auth.userId },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    return {
      hasPassword: user.passwordHash !== '',
      providers: getMarketConfig(auth.market).socialLogin.providers,
      items: rows.map((row) => ({
        provider: row.provider as SocialProviderName,
        createdAt: row.createdAt.toISOString(),
        lastUsedAt: row.lastUsedAt.toISOString(),
      })),
    };
  }

  /** Bağlantıyı kaldırma; şifresi olmayan hesap kendini dışarıda bırakamaz. */
  async unlink(auth: AuthUser, provider: SocialProviderName, meta: RequestMeta): Promise<void> {
    const db = this.databases.db(auth.market);
    const user = await db.user.findUniqueOrThrow({
      where: { id: auth.userId },
      select: { passwordHash: true },
    });
    if (user.passwordHash === '') {
      throw new AppException('auth.errors.socialPasswordFirst', HttpStatus.CONFLICT);
    }
    const { count } = await db.socialAccount.deleteMany({
      where: { userId: auth.userId, provider },
    });
    if (count === 0) {
      throw new AppException('auth.errors.socialNotLinked', HttpStatus.NOT_FOUND);
    }
    await this.audit.record(db, auth.market, {
      action: AUDIT_ACTIONS.socialUnlinked,
      actorId: auth.userId,
      targetId: auth.userId,
      meta,
      metadata: { provider },
    });
  }

  private subjectHash(
    market: Market,
    identity: { readonly provider: SocialProviderName; readonly subject: string },
  ): string {
    return this.pii.hash(market, 'social', `${identity.provider}:${identity.subject}`);
  }

  /** Bağlı hesabı bütün marketlerde arar (girişteki e-posta araması gibi, ADR-0005). */
  private async linkedUser(
    provider: SocialProviderName,
    subject: string,
    preferred: Market,
  ): Promise<{ market: Market; user: User; accountId: string } | undefined> {
    const markets = this.databases.marketsStartingWith(preferred);
    const rows = await Promise.all(
      markets.map((market) =>
        this.databases.db(market).socialAccount.findUnique({
          where: { subjectHash: this.subjectHash(market, { provider, subject }) },
          include: { user: true },
        }),
      ),
    );
    const index = rows.findIndex((row) => row !== null && row.user.status !== 'DELETED');
    const row = rows[index];
    const market = markets[index];
    return row && market ? { market, user: row.user, accountId: row.id } : undefined;
  }
}
