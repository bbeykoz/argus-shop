import type { Money } from './orders';

/** Arkadaş daveti (API `/v1/me/invites`, `/v1/invites/:code`; rakip 2, ADR-0120). */
export interface InviteTerms {
  readonly reward: Money;
  readonly minBasket: Money;
  readonly validDays: number;
  readonly delayDays: number;
  readonly monthlyLimit: number;
}

export type MyInvites =
  | { readonly enabled: false }
  | (InviteTerms & {
      readonly enabled: true;
      readonly code: string;
      /** Davetle üye olanlar. */
      readonly joined: number;
      /** İlk siparişi veya süresi beklenenler. */
      readonly waiting: number;
      /** Kazanılan kuponlar. */
      readonly rewards: number;
    });

export interface InvitePreview extends InviteTerms {
  readonly code: string;
  readonly inviter: string;
}
