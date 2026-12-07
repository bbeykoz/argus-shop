import { getTranslations } from 'next-intl/server';

export async function SiteFooter() {
  const t = await getTranslations('web.footer');
  return (
    <footer className="mt-16 border-t border-border bg-card">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-sm text-muted-foreground">
        <p role="note">{t('safety')}</p>
        <p>{t('rights', { year: new Date().getFullYear() })}</p>
      </div>
    </footer>
  );
}
