import { buttonVariants, Input } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { TEXT_MAX } from '../../lib/account-lists';
import { AutoSubmitForm } from './auto-submit-form';

/**
 * Hesap listelerinin arama satırı (ADR-0146): betik olmadan da çalışan GET formu. Sekme gibi öbür
 * seçimler gizli alanda kalır; seçim kutuları (`children`) değişince form kendiliğinden gönderilir.
 */
export async function ListSearch({
  action,
  q,
  placeholder,
  hidden = {},
  clearHref,
  children,
}: {
  readonly action: string;
  readonly q: string | undefined;
  readonly placeholder: string;
  readonly hidden?: Readonly<Record<string, string | undefined>>;
  /** Arama ya da süzgeç varken "Temizle" bağlantısı. */
  readonly clearHref: string | null;
  readonly children?: ReactNode;
}) {
  const t = await getTranslations('web.accountSearch');
  return (
    <AutoSubmitForm action={action}>
      {Object.entries(hidden).map(([name, value]) =>
        value ? <input key={name} type="hidden" name={name} value={value} /> : null,
      )}
      <div className="flex min-w-0 flex-1 basis-64 gap-2">
        <Input
          type="search"
          name="q"
          defaultValue={q ?? ''}
          placeholder={placeholder}
          aria-label={placeholder}
          maxLength={TEXT_MAX}
          enterKeyHint="search"
          data-testid="list-search-input"
        />
        <button
          type="submit"
          className={buttonVariants({ variant: 'outline' })}
          data-testid="list-search-submit"
        >
          {t('submit')}
        </button>
      </div>
      {children}
      {clearHref ? (
        <a
          href={clearHref}
          className={buttonVariants({ variant: 'ghost', size: 'sm' })}
          data-testid="list-search-clear"
        >
          {t('clear')}
        </a>
      ) : null}
    </AutoSubmitForm>
  );
}
