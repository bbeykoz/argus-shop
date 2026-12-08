import { safeNext } from '@argus/bff';
import type { Locale } from '@argus/types';
import { Card, LogoMark } from '@argus/ui';
import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { LocaleSelect } from '../../../components/locale-select';
import { LoginForm, MfaForm } from '../../../components/login-forms';
import { redirect } from '../../../i18n/navigation';
import { routing } from '../../../i18n/routing';
import { isStaff } from '../../../lib/staff';
import { currentUser, mfaChallenge } from '../../../server/session';

export default async function LoginPage({ params, searchParams }: PageProps<'/[locale]/login'>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const query = await searchParams;
  const next = safeNext(query.next, '') || undefined;

  const staff = await currentUser();
  if (staff && isStaff(staff)) redirect({ href: '/', locale: locale as Locale });

  const mfa = query.step === 'mfa' && (await mfaChallenge()) !== undefined;
  const t = await getTranslations('admin');
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 px-4 py-10">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-lg font-semibold">
          <LogoMark size={32} title={t('title')} />
          {t('title')}
        </span>
        <LocaleSelect />
      </div>
      <Card className="flex flex-col gap-4">
        <h1 className="text-xl font-bold">{mfa ? t('login.mfaTitle') : t('login.title')}</h1>
        <p className="text-sm text-muted-foreground">
          {mfa ? t('login.mfaBody') : t('login.body')}
        </p>
        {mfa ? <MfaForm next={next} /> : <LoginForm next={next} />}
      </Card>
    </main>
  );
}
