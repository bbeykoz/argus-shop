import { currencySchema, localeSchema, marketSchema } from '@argus/types';
import { z } from 'zod';

export const marketConfigSchema = z
  .object({
    code: marketSchema,
    currency: currencySchema,
    defaultLocale: localeSchema,
    supportedLocales: z.array(localeSchema).nonempty(),
    timeZone: z.string().min(1),
    phoneCountryCode: z.string().regex(/^\+\d{1,3}$/),
    /** Telefon numarası doğrulamasında kullanılan ülke (ISO 3166-1 alfa-2). */
    phoneRegion: z.string().regex(/^[A-Z]{2}$/),
    ibanCountryCode: z.string().regex(/^[A-Z]{2}$/),
    /** Kişi kimlik numarası türü: TR → TCKN (11 hane), BG → ЕГН (10 hane). */
    nationalIdType: z.enum(['TCKN', 'EGN']),
    /** Kurumsal vergi / sicil numarası türleri: TR → VKN veya (şahıs şirketi) TCKN, BG → ЕИК. */
    businessIdTypes: z.array(z.enum(['VKN', 'TCKN', 'EIK'])).nonempty(),
    /** Kimlik doğrulama (satış, para çekme) için alt yaş sınırı. */
    minAge: z.number().int().min(16).max(21),
  })
  .refine((c) => c.supportedLocales.includes(c.defaultLocale), {
    message: 'defaultLocale, supportedLocales içinde olmalı',
    path: ['defaultLocale'],
  })
  .refine(
    (c) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: c.timeZone });
        return true;
      } catch {
        return false;
      }
    },
    { message: 'Geçersiz IANA saat dilimi', path: ['timeZone'] },
  );

export type MarketConfigInput = z.input<typeof marketConfigSchema>;
export type MarketConfig = z.output<typeof marketConfigSchema>;
