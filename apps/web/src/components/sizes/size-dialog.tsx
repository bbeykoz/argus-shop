'use client';

import { SIZE_GROUPS } from '@argus/config';
import { Button, cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useId, useRef, useState } from 'react';
import { useRouter } from '../../i18n/navigation';
import { sizeCookie, sizeLabel, type SizeGroup, type SizeProfile } from '../../lib/size-profile';
import { useHydrated } from '../form-parts';

/** Bedenlerin seçildiği pencere; her grupta birden çok beden işaretlenebilir. */
export function SizeDialog({
  profile,
  filled = false,
}: {
  readonly profile: SizeProfile;
  /** Henüz beden yokken asıl çağrı: dolu düğme. */
  readonly filled?: boolean;
}) {
  const t = useTranslations('web.mySizes');
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [chosen, setChosen] = useState<SizeProfile>(profile);
  const hydrated = useHydrated();
  const toggle = (group: SizeGroup, size: string) => {
    const sizes = chosen[group] ?? [];
    setChosen({
      ...chosen,
      [group]: sizes.includes(size) ? sizes.filter((s) => s !== size) : [...sizes, size],
    });
  };
  const save = () => {
    document.cookie = sizeCookie(chosen);
    dialog.current?.close();
    router.refresh();
  };

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant={filled ? 'info' : 'outline'}
        disabled={!hydrated}
        onClick={() => {
          setChosen(profile);
          dialog.current?.showModal();
        }}
        data-testid="my-sizes-open"
      >
        {t(filled ? 'add' : 'edit')}
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby={`${id}-title`}
        className="m-auto w-[min(36rem,calc(100vw-2rem))] rounded-2xl border border-border bg-card-solid p-0 text-foreground backdrop:bg-black/60"
        data-testid="my-sizes-dialog"
      >
        <div className="flex flex-col gap-5 p-5">
          <div className="flex flex-col gap-1">
            <h2 id={`${id}-title`} className="text-lg font-semibold">
              {t('title')}
            </h2>
            <p className="text-sm text-muted-foreground">{t('hint')}</p>
          </div>
          {SIZE_GROUPS.map(({ guide }) => (
            <fieldset key={guide.id} className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-semibold">{t(`groups.${guide.id}`)}</legend>
              <div className="flex flex-wrap gap-2">
                {guide.rows.map(({ size }) => {
                  const active = chosen[guide.id]?.includes(size) ?? false;
                  return (
                    <button
                      key={size}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggle(guide.id, size)}
                      className={cn(
                        'min-h-11 min-w-12 rounded-xl border px-3 text-sm font-semibold tabular-nums transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
                        active
                          ? 'border-trust bg-trust text-trust-foreground'
                          : 'border-border bg-muted/40',
                      )}
                      data-testid={`my-size-${guide.id}-${size}`}
                    >
                      {sizeLabel(size)}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ))}
          <p className="text-xs text-muted-foreground">{t('privacy')}</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={() => dialog.current?.close()}>
              {t('cancel')}
            </Button>
            <Button onClick={save} data-testid="my-sizes-save">
              {t('save')}
            </Button>
          </div>
        </div>
      </dialog>
    </>
  );
}
