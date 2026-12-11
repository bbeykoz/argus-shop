import { Module } from '@nestjs/common';
import { eInvoiceProvidersFromConfig, EInvoiceProviders } from './e-invoice.provider.js';
import { AdminInvoicesController, MyInvoicesController } from './invoices.controller.js';
import { InvoicesQueue } from './invoices.queue.js';
import { InvoicesService } from './invoices.service.js';

/** Komisyon faturaları ve e-fatura adapter'ı (Faz 8d, ADR-0055). */
@Module({
  controllers: [MyInvoicesController, AdminInvoicesController],
  providers: [
    { provide: EInvoiceProviders, useFactory: eInvoiceProvidersFromConfig },
    InvoicesService,
    InvoicesQueue,
  ],
  exports: [InvoicesService],
})
export class InvoicesModule {}
