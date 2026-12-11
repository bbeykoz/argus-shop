import type { InvoicingConfig } from '@argus/config';
import { MARKETS, type Market } from '@argus/types';
import { getMarketConfig } from '@argus/config';

/** Sağlayıcıya giden fatura: numara ve tutarlar bizde, resmî kayıt sağlayıcıda (ADR-0055). */
export interface EInvoiceInput {
  readonly market: Market;
  readonly number: string;
  readonly issuedAt: Date;
  readonly currency: string;
  readonly vatRateBps: number;
  readonly netMinor: bigint;
  readonly vatMinor: bigint;
  readonly grossMinor: bigint;
  readonly recipient: {
    readonly business: boolean;
    readonly name: string;
    readonly taxId: string | null;
    readonly taxOffice: string | null;
    readonly vatNumber: string | null;
    readonly address: string | null;
  };
  readonly lines: readonly {
    readonly description: string;
    readonly netMinor: bigint;
    readonly vatMinor: bigint;
    readonly grossMinor: bigint;
  }[];
  /** Bizim ürettiğimiz PDF (BG'de belgenin kendisi; TR'de entegratör kendi görünümünü üretir). */
  readonly pdf: Uint8Array;
}

/**
 * e-Fatura / e-Arşiv sağlayıcısı (TR: GİB entegratörü; BG: zorunlu e-fatura yok, kayıt).
 * `issue` aynı numarayla tekrar çağrılabilir olmalı: sağlayıcı numarayı tekil anahtar sayar.
 */
export interface EInvoiceProvider {
  readonly name: InvoicingConfig['provider'];
  issue(input: EInvoiceInput): Promise<{ readonly ref: string }>;
  cancel(ref: string, reason: string): Promise<void>;
}

/** Geliştirme sağlayıcısı: belgeyi kabul etmiş gibi davranır (gerçek entegratör sözleşmeyle). */
export class DevEInvoiceProvider implements EInvoiceProvider {
  readonly name = 'dev' as const;
  issue(input: EInvoiceInput): Promise<{ ref: string }> {
    return Promise.resolve({ ref: `dev-${input.market.toLowerCase()}-${input.number}` });
  }
  cancel(): Promise<void> {
    return Promise.resolve();
  }
}

export class EInvoiceProviders {
  constructor(private readonly byMarket: Readonly<Record<Market, EInvoiceProvider>>) {}
  for(market: Market): EInvoiceProvider {
    return this.byMarket[market];
  }
}

/** Market yapılandırmasındaki adapter adına göre sağlayıcılar. */
export function eInvoiceProvidersFromConfig(): EInvoiceProviders {
  const build = (market: Market): EInvoiceProvider => {
    const name = getMarketConfig(market).finance.invoicing.provider;
    switch (name) {
      case 'dev':
        return new DevEInvoiceProvider();
    }
  };
  return new EInvoiceProviders(
    Object.fromEntries(MARKETS.map((m) => [m, build(m)])) as Record<Market, EInvoiceProvider>,
  );
}
