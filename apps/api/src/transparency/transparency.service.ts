import { getMarketConfig } from '@argus/config';
import { createTranslator } from '@argus/i18n';
import { isLocale, type Locale, type Market } from '@argus/types';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import type { RequestMeta } from '../common/request-meta.js';
import type { DayRange } from '../finance/finance-dashboard.service.js';
import { buildXlsx, XLSX_CONTENT_TYPE } from '../finance-reports/xlsx.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { buildTransparencyReport, transparencyRange } from './transparency-report.js';
import { transparencySheets } from './transparency-sheets.js';

/**
 * DSA şeffaflık raporu (md. 15 ve 24, Faz 8m, ADR-0065): market ve dönem başına sayılar. Rapor
 * saklanmaz, her istekte kayıtlardan hesaplanır; dışa aktarım küçük olduğu için yanıtta gider
 * ve denetim kaydına yazılır. Sitede yayımlama hukuk onayından sonra.
 */
@Injectable()
export class TransparencyService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly audit: AuditService,
  ) {}

  async report(market: Market, input: Partial<DayRange>, now = new Date()) {
    const { timeZone } = getMarketConfig(market);
    const range = transparencyRange(input, timeZone, now);
    return buildTransparencyReport(this.databases.db(market), range, timeZone);
  }

  async export(
    market: Market,
    input: Partial<DayRange> & { readonly locale: string },
    actor: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const config = getMarketConfig(market);
    const locale: Locale = isLocale(input.locale) ? input.locale : config.defaultLocale;
    const report = await this.report(market, input, now);
    const t = createTranslator(locale);
    const file = buildXlsx(transparencySheets(report, t, locale, config.timeZone), {
      currencySymbol: config.currency === 'EUR' ? '€' : '₺',
    });
    await this.audit.record(this.databases.db(market), market, {
      action: AUDIT_ACTIONS.transparencyExported,
      actorId: actor.userId,
      meta,
      metadata: { from: report.from, to: report.to, actorMarket: actor.market },
    });
    return {
      fileName: `${t('admin.transparency.fileName')}-${market.toLowerCase()}-${report.from}-${report.to}.xlsx`,
      contentType: XLSX_CONTENT_TYPE,
      data: Buffer.from(file).toString('base64'),
    };
  }
}
