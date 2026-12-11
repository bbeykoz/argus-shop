import { describe, expect, it } from 'vitest';
import { DevEInvoiceProvider, eInvoiceProvidersFromConfig } from './e-invoice.provider.js';

describe('e-fatura sağlayıcısı', () => {
  it('yapılandırmadan market başına; geliştirme sağlayıcısı numarayı referans yapar', async () => {
    const providers = eInvoiceProvidersFromConfig();
    expect(providers.for('TR').name).toBe('dev');
    expect(providers.for('BG')).toBeInstanceOf(DevEInvoiceProvider);
    const issued = await providers.for('BG').issue({ market: 'BG', number: '0000000001' } as never);
    expect(issued).toEqual({ ref: 'dev-bg-0000000001' });
    await expect(providers.for('TR').cancel('dev-tr-x', 'test')).resolves.toBeUndefined();
  });
});
