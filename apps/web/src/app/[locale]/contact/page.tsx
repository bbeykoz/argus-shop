import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SocialLinks } from '../../../components/info/social-links';
import { Section } from '../../../components/page-shell';
import { Glyph } from '../../../components/world/glyph';
import { Link } from '../../../i18n/navigation';
import { companyRows } from '../../../lib/company';
import { pageContext } from '../../../server/context';
import { infoMetadata } from '../../../server/info';

const WAYS = [
  { id: 'support', icon: 'mail', href: '/account/support/new' },
  { id: 'faq', icon: 'book', href: '/faq' },
  { id: 'phishing', icon: 'shield', href: { pathname: '/safe-shopping', hash: 'report' } },
  { id: 'illegal', icon: 'alert', href: '/report-illegal-content' },
] as const;

export function generateMetadata(): Promise<Metadata> {
  return infoMetadata('contact');
}

/** İletişim (göze çarpanlar 4, ADR-0127): konuya göre yol ve panelde doldurulan şirket bilgileri. */
export default async function ContactPage() {
  const t = await getTranslations('info.contact');
  const tFooter = await getTranslations('web.footer');
  const { config } = await pageContext();
  const { liveChat, enabled } = config.support;
  const rows = companyRows(config.company);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-8 px-4 py-10">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-extrabold tracking-tight" data-testid="info-title">
          {t('title')}
        </h1>
        <p className="text-muted-foreground">{t('lead')}</p>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2" data-testid="contact-ways">
        {WAYS.filter(({ id }) => id !== 'support' || enabled).map(({ id, icon, href }) => (
          <li key={id}>
            <Link
              href={href}
              className="info-card group flex h-full gap-4 rounded-2xl border border-border bg-card p-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              data-testid={`contact-${id}`}
            >
              <span
                aria-hidden
                className="grid size-12 shrink-0 place-items-center rounded-xl bg-muted"
              >
                <Glyph name={icon} className="size-6" />
              </span>
              <span className="flex flex-col gap-1">
                <span className="font-bold">{t(`ways.${id}.title`)}</span>
                <span className="text-sm text-muted-foreground">{t(`ways.${id}.text`)}</span>
                <span className="mt-auto pt-2 text-sm font-semibold text-primary group-hover:underline">
                  {t(`ways.${id}.action`)}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {enabled && liveChat.enabled ? (
        <p className="rounded-2xl bg-muted p-5" data-testid="contact-live-chat">
          {t('liveChat', { from: liveChat.from, to: liveChat.to })}
        </p>
      ) : null}
      {rows.length > 0 ? (
        <Section title={t('company.title')}>
          <dl
            className="grid gap-x-6 gap-y-3 sm:grid-cols-[12rem_1fr]"
            data-testid="company-details"
          >
            {rows.map(({ field, value }) => (
              <div key={field} className="contents">
                <dt className="text-sm text-muted-foreground">{t(`company.${field}`)}</dt>
                <dd className="break-words font-medium max-sm:-mt-2">
                  {field === 'email' ? (
                    <a href={`mailto:${value}`} className="text-primary hover:underline">
                      {value}
                    </a>
                  ) : field === 'phone' ? (
                    <a
                      href={`tel:${value.replace(/[^\d+]/g, '')}`}
                      className="text-primary hover:underline"
                    >
                      {value}
                    </a>
                  ) : (
                    value
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </Section>
      ) : null}
      <SocialLinks company={config.company} label={tFooter('social')} />
    </div>
  );
}
