import type { Market } from '@argus/types';
import { foldForComparison } from '@argus/i18n';

export interface IdentityCheck {
  readonly market: Market;
  readonly nationalId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: Date;
}

export interface IdentityResult {
  readonly status: 'verified' | 'rejected' | 'pending';
  readonly providerRef?: string;
  readonly reason?: string;
}

/**
 * Kimlik doğrulama sağlayıcısı. TR: NVİ KPS (T.C. kimlik no + ad + soyad + doğum yılı),
 * BG: KYC sağlayıcısı (Stripe Identity / Mangopay KYC vb.; çoğu yönlendirmeli ve webhook'lu,
 * bu yüzden `pending` desteklenir). Sözleşmeler yapılınca gerçek sağlayıcılar eklenir.
 */
export abstract class IdentityProvider {
  abstract readonly name: string;
  abstract verify(check: IdentityCheck): Promise<IdentityResult>;
}

/**
 * Geliştirme taklidi: biçim denetiminden geçen her kimliği doğrular. Olumsuz akışı denemek
 * için soyadı "Reddet" olan kimlikler reddedilir.
 */
export class DevIdentityProvider extends IdentityProvider {
  readonly name = 'dev';

  verify(check: IdentityCheck): Promise<IdentityResult> {
    const rejected = foldForComparison(check.lastName) === 'REDDET';
    return Promise.resolve(
      rejected
        ? { status: 'rejected', reason: 'dev_rejected' }
        : { status: 'verified', providerRef: `dev-${check.market.toLowerCase()}` },
    );
  }
}

export interface IbanOwnershipCheck {
  readonly market: Market;
  readonly iban: string;
  readonly holderName: string;
}

/**
 * IBAN'ın gerçekten bu ada kayıtlı olduğunu bankadan doğrular. Ödeme kuruluşunun alt üye işyeri
 * / satıcı kaydı sırasında yapılır (Faz 5).
 */
export abstract class IbanVerifier {
  abstract readonly name: string;
  abstract matches(check: IbanOwnershipCheck): Promise<boolean>;
}

/** Geliştirme taklidi: her zaman eşleşir (ad eşleşmesini ayrıca bizim denetimimiz yapar). */
export class DevIbanVerifier extends IbanVerifier {
  readonly name = 'dev';
  matches(): Promise<boolean> {
    return Promise.resolve(true);
  }
}

/** Market başına kimlik sağlayıcıları (env: IDENTITY_PROVIDER_TR / _BG). */
export class IdentityProviders {
  constructor(private readonly byMarket: Readonly<Record<Market, IdentityProvider>>) {}
  for(market: Market): IdentityProvider {
    return this.byMarket[market];
  }
}
