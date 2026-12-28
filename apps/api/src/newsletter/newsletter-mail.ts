import { localizedUrl } from '@argus/config';
import { createTranslator, formatDate, formatMoney, formatNumber } from '@argus/i18n';
import { listingSlugParam, type Locale, type Money } from '@argus/types';
import { escapeHtml, type RenderedEmail } from '../mail/templates.js';
import type { NewsletterContent, NewsletterProduct } from './newsletter-content.service.js';

export interface NewsletterMailInput {
  readonly locale: Locale;
  readonly baseUrl: string;
  readonly timeZone: string;
  readonly content: NewsletterContent;
  readonly unsubscribeUrl: string;
}

const FONT = "font-family:Inter,'Noto Sans',Arial,sans-serif";

/**
 * Bülten e-postası. E-posta istemcileri için tablo düzeni ve satır içi biçem; görseller
 * kapalıyken de okunur. Açılma ve tıklama izlenmez: izleme pikseli ve parametresi yoktur.
 */
export function renderNewsletter(input: NewsletterMailInput): RenderedEmail {
  const { locale, baseUrl, content } = input;
  const t = createTranslator(locale);
  const money = (value: Money) => formatMoney(value, locale, { trimZeros: true });
  const link = (item: NewsletterProduct) =>
    localizedUrl(baseUrl, locale, 'listing', undefined, {
      slug: listingSlugParam(item.slug, item.id),
    });
  const home = `${baseUrl.replace(/\/$/, '')}/${locale}`;
  const subject = t(
    content.drops.length > 0 ? 'email.newsletter.subject' : 'email.newsletter.subjectPopular',
    { count: content.drops.length },
  );

  const couponValue = (coupon: NewsletterContent['coupons'][number]) =>
    coupon.percentBps === null
      ? money(coupon.amount as Money)
      : t('email.newsletter.percent', {
          value: formatNumber(coupon.percentBps / 100, locale),
        });
  const couponTerms = (coupon: NewsletterContent['coupons'][number]) =>
    [
      coupon.minBasket.amountMinor > 0
        ? t('email.newsletter.minBasket', { amount: money(coupon.minBasket as Money) })
        : null,
      t('email.newsletter.ends', {
        date: formatDate(new Date(coupon.endsAt), locale, input.timeZone),
      }),
    ]
      .filter(Boolean)
      .join(' · ');

  const sections = [
    { title: t('email.newsletter.drops'), items: content.drops },
    { title: t('email.newsletter.popular'), items: content.popular },
  ].filter(({ items }) => items.length > 0);

  const text = [
    t('email.newsletter.intro'),
    ...sections.map(({ title, items }) =>
      [
        title.toUpperCase(),
        ...items.map((item) => {
          const price = item.previousPrice
            ? `${money(item.previousPrice)} → ${money(item.price)}`
            : money(item.price);
          return `- ${item.title}: ${price}\n  ${link(item)}`;
        }),
      ].join('\n'),
    ),
    ...(content.coupons.length > 0
      ? [
          [
            t('email.newsletter.coupons').toUpperCase(),
            ...content.coupons.map((c) => `- ${c.code}: ${couponValue(c)} (${couponTerms(c)})`),
          ].join('\n'),
        ]
      : []),
    `${t('email.newsletter.visit')}: ${home}`,
    '—',
    t('email.newsletter.reason'),
    `${t('email.newsletter.unsubscribe')}: ${input.unsubscribeUrl}`,
  ].join('\n\n');

  const heading = (title: string) =>
    `<h2 style="margin:28px 0 12px;font-size:18px;line-height:1.3;color:#1f2430">${escapeHtml(title)}</h2>`;
  const cell = (item: NewsletterProduct) => {
    const url = escapeHtml(link(item));
    const percent = item.previousPrice
      ? Math.floor((1 - item.price.amountMinor / item.previousPrice.amountMinor) * 100)
      : 0;
    return [
      `<td width="50%" valign="top" style="padding:0 6px 14px"><a href="${url}" style="display:block;color:#1f2430;text-decoration:none;border:1px solid #e3e6ec;border-radius:12px;overflow:hidden;background:#fff">`,
      item.cover
        ? `<img src="${escapeHtml(item.cover)}" alt="" width="252" style="display:block;width:100%;height:auto;border:0">`
        : '',
      `<span style="display:block;padding:10px 12px 12px;font-size:14px;line-height:1.4">`,
      item.store
        ? `<span style="display:block;font-size:12px;color:#5a6272">${escapeHtml(item.store)}</span>`
        : '',
      `<span style="display:block;font-weight:600">${escapeHtml(item.title)}</span>`,
      `<span style="display:block;margin-top:6px;font-size:16px;font-weight:800;color:${item.previousPrice ? '#b91c1c' : '#1f2430'}">${escapeHtml(money(item.price))}`,
      percent > 0
        ? ` <span style="font-size:12px;font-weight:700;background:#fee2e2;color:#991b1b;border-radius:6px;padding:2px 6px">${escapeHtml(t('email.newsletter.discount', { percent }))}</span>`
        : '',
      '</span>',
      item.previousPrice
        ? `<span style="display:block;font-size:12px;color:#5a6272;text-decoration:line-through">${escapeHtml(money(item.previousPrice))}</span>`
        : '',
      '</span></a></td>',
    ].join('');
  };
  const grid = (items: readonly NewsletterProduct[]) => {
    const rows: string[] = [];
    for (let i = 0; i < items.length; i += 2) {
      const pair = items.slice(i, i + 2).map(cell);
      rows.push(`<tr>${pair.join('')}${pair.length === 1 ? '<td width="50%"></td>' : ''}</tr>`);
    }
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows.join('')}</table>`;
  };

  const html = [
    `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(subject)}</title></head>`,
    `<body style="margin:0;background:#eef0f4;${FONT};color:#1f2430">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" style="padding:20px 10px">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#f8f9fb;border-radius:18px;overflow:hidden">`,
    `<tr><td style="background:#2b303b;padding:26px 24px"><a href="${escapeHtml(home)}" style="color:#fff;font-size:22px;font-weight:900;text-decoration:none;letter-spacing:-0.02em">Argus</a>`,
    `<p style="margin:10px 0 0;color:#d5d9e2;font-size:15px;line-height:1.5">${escapeHtml(t('email.newsletter.intro'))}</p></td></tr>`,
    `<tr><td style="padding:0 18px 24px">`,
    ...sections.map(({ title, items }) => heading(title) + grid(items)),
    content.coupons.length > 0 ? heading(t('email.newsletter.coupons')) : '',
    ...content.coupons.map(
      (c) =>
        `<div style="margin:0 6px 10px;padding:14px 16px;border:2px dashed #f59e0b;border-radius:12px;background:#fffbeb"><span style="font-size:18px;font-weight:900">${escapeHtml(couponValue(c))}</span> <span style="font-weight:700;letter-spacing:0.08em">${escapeHtml(c.code)}</span><br><span style="font-size:12px;color:#5a6272">${escapeHtml(couponTerms(c))}</span></div>`,
    ),
    `<p style="margin:26px 0 0;text-align:center"><a href="${escapeHtml(home)}" style="display:inline-block;background:#c2410c;color:#fff;font-weight:700;padding:13px 26px;border-radius:10px;text-decoration:none">${escapeHtml(t('email.newsletter.visit'))}</a></p>`,
    '</td></tr></table>',
    `<p style="max-width:520px;margin:18px auto 0;font-size:12px;line-height:1.6;color:#5a6272">${escapeHtml(t('email.newsletter.reason'))}<br><a href="${escapeHtml(input.unsubscribeUrl)}" style="color:#1f2430;font-weight:700">${escapeHtml(t('email.newsletter.unsubscribe'))}</a></p>`,
    '</td></tr></table></body></html>',
  ].join('');

  return { subject, text, html };
}
