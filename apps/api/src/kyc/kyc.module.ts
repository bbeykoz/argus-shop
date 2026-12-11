import { MARKETS, type Market } from '@argus/types';
import { Module } from '@nestjs/common';
import { ENV, type Env, perMarket } from '../config/env.js';
import { BankAccountsService } from './bank-accounts.service.js';
import { BusinessService } from './business.service.js';
import { IdentityService } from './identity.service.js';
import { KycStatusService } from './kyc-status.service.js';
import {
  BankAccountsController,
  BusinessController,
  KycController,
  TaxInfoController,
} from './kyc.controller.js';
import { TaxInfoService } from './tax-info.service.js';
import {
  DevIbanVerifier,
  DevIdentityProvider,
  IbanVerifier,
  type IdentityProvider,
  IdentityProviders,
} from './providers.js';

/** Env değeri → sağlayıcı. Gerçek sağlayıcılar (NVİ KPS, BG KYC) sözleşmeyle eklenir. */
const IDENTITY_PROVIDERS: Record<Env['IDENTITY_PROVIDER_TR'], () => IdentityProvider> = {
  dev: () => new DevIdentityProvider(),
};
const IBAN_VERIFIERS: Record<Env['IBAN_VERIFIER'], () => IbanVerifier> = {
  dev: () => new DevIbanVerifier(),
};

@Module({
  controllers: [KycController, BankAccountsController, BusinessController, TaxInfoController],
  providers: [
    KycStatusService,
    IdentityService,
    BankAccountsService,
    BusinessService,
    TaxInfoService,
    {
      provide: IdentityProviders,
      inject: [ENV],
      useFactory: (env: Env) =>
        new IdentityProviders(
          Object.fromEntries(
            MARKETS.map((market) => [
              market,
              IDENTITY_PROVIDERS[perMarket(env, 'IDENTITY_PROVIDER', market)](),
            ]),
          ) as Record<Market, IdentityProvider>,
        ),
    },
    {
      provide: IbanVerifier,
      inject: [ENV],
      useFactory: (env: Env) => IBAN_VERIFIERS[env.IBAN_VERIFIER](),
    },
  ],
})
export class KycModule {}
