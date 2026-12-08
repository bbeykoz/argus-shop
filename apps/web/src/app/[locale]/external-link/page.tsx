import { Alert, buttonVariants } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { AuthShell } from '../../../components/page-shell';
import { serverEnv } from '../../../env';
import { Link } from '../../../i18n/navigation';
import { isPlatformUrl, parseOutbound } from '../../../lib/links';

interface Props {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('messaging.outbound');
  return { title: t('title'), robots: { index: false, follow: false } };
}

/**
 * Dış bağlantı ara sayfası (Faz 4b, ADR-0025). Mesajlardaki platform dışı bağlantılar buradan
 * geçer: kullanıcı nereye gittiğini görür ve ödeme bilgisi girmemesi hatırlatılır.
 */
export default async function OutboundPage({ searchParams }: Props) {
  const t = await getTranslations('messaging.outbound');
  const raw = (await searchParams)['url'];
  const url = parseOutbound(typeof raw === 'string' ? raw : null);
  const env = serverEnv();
  if (url && isPlatformUrl(url, [...env.marketHosts.keys()])) redirect(url.toString());
  const host = (await headers()).get('host')?.replace(/:\d+$/, '') ?? '';

  return (
    <AuthShell title={t('title')}>
      {url ? (
        <>
          <p className="text-sm">{t('body')}</p>
          <div className="flex flex-col gap-1 rounded-md border border-border bg-muted px-3 py-2">
            <span className="text-base font-semibold break-all">{url.hostname}</span>
            <span className="text-xs break-all text-muted-foreground">{url.toString()}</span>
          </div>
          <Alert tone="warning">{t('payment', { host })}</Alert>
          <div className="flex flex-wrap gap-2">
            <Link href="/" className={buttonVariants({ variant: 'trust' })}>
              {t('back')}
            </Link>
            <a
              href={url.toString()}
              rel="noopener noreferrer nofollow ugc"
              referrerPolicy="no-referrer"
              className={buttonVariants({ variant: 'outline' })}
            >
              {t('continue')}
            </a>
          </div>
        </>
      ) : (
        <Alert tone="danger">{t('invalid')}</Alert>
      )}
    </AuthShell>
  );
}
