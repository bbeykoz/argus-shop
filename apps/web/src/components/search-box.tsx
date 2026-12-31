'use client';

import { Button, cn, Input } from '@argus/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Link, usePathname, useRouter } from '../i18n/navigation';
import {
  highlight,
  latestOnly,
  suggestGroups,
  type SuggestGroup,
  type SuggestResponse,
} from '../lib/suggest';
import type { StartScope } from '../lib/search-start';
import { PhotoSearchButton, PhotoSearchPanel, usePhotoSearch } from './photo-search-button';
import { rememberSearch, SearchStart } from './search-start';

const DEBOUNCE_MS = 150;

const APPLE = /Mac|iPhone|iPad/;
const never = () => () => undefined;

/** Kısayolun tuşu tarayıcıda belli olur; sunucu çiziminde ipucu yoktur. */
const useShortcut = () =>
  useSyncExternalStore(
    never,
    () => (APPLE.test(navigator.platform) ? ('shortcut' as const) : ('shortcutCtrl' as const)),
    () => null,
  );

/** Kutunun yeri: başlık (kısayollu) ya da sayfanın içindeki büyük kutu (bulunamadı sayfası). */
export type SearchPlace = 'header' | 'home';

const PANEL =
  'absolute top-full z-50 mt-2 overflow-auto rounded-xl border border-border bg-card-solid text-foreground shadow-xl';

/**
 * Arama kutusu (giydirme a): JavaScript olmadan düz GET formu. Boşken tıklanınca öneriler
 * (ADR-0110), yazdıkça gruplu öneri paneli (kelimeler, kategoriler) açılır; ok tuşlarıyla
 * gezinilir. Başlıktaki kutunun ⌘K / Ctrl+K kısayolu vardır. Kamera düğmesi, yapıştırılan ya da
 * kutuya bırakılan fotoğraf benzer ilanları arar (rakip 3c).
 */
export function SearchBox({
  action,
  place = 'header',
  photoSearch = false,
  className,
}: {
  readonly action: string;
  readonly place?: SearchPlace;
  /** Fotoğrafla arama açık mı (market ayarı, rakip 3c). */
  readonly photoSearch?: boolean;
  readonly className?: string;
}) {
  const t = useTranslations('web.nav');
  const tHome = useTranslations('web.home');
  const home = place === 'home';
  // Ana sayfada tek arama kutusu başlıktakidir: her türden ilan önerir (göze çarpanlar 6). Öbür
  // sayfalarda mağaza önerileri açılır.
  const onHomePage = usePathname() === '/';
  const general = home || onHomePage;
  const scope: StartScope = general ? 'general' : 'store';
  const shortcut = useShortcut();
  const locale = useLocale();
  const router = useRouter();
  const listId = useId();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const gate = useMemo(() => latestOnly<SuggestResponse>(), []);
  const photo = usePhotoSearch();
  const [q, setQ] = useState('');
  const [groups, setGroups] = useState<SuggestGroup[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const items = groups.flatMap((g) => g.items);

  // Hidrasyondan önce yazılmış metin varsa öneriler onunla başlar.
  useEffect(() => {
    if (input.current?.value) setQ(input.current.value);
  }, []);

  useEffect(() => {
    if (home) return;
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [home]);

  useEffect(() => {
    const text = q.trim();
    if (!text) {
      gate.cancel();
      setGroups([]);
      return;
    }
    const seq = gate.next();
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: text, locale });
        const response = await fetch(`/api/suggest?${params.toString()}`);
        if (!response.ok) throw new Error(String(response.status));
        const data = gate.accept(seq, (await response.json()) as SuggestResponse);
        if (data) {
          setGroups(suggestGroups(data));
          setActive(-1);
        }
      } catch {
        if (gate.accept(seq, { categories: [], queries: [] })) setGroups([]);
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [q, locale, gate]);

  // Fotoğraf bakılırken öneriler yerine onun durumu görünür.
  const busy = photo.state.kind !== 'idle';
  const expanded = open && !busy && items.length > 0;
  const start = open && !busy && q.trim() === '';
  const close = () => setOpen(false);
  const optionId = (index: number) => `${listId}-${index}`;
  let index = -1;

  return (
    <div
      ref={box}
      className={cn('relative', className)}
      onBlur={() =>
        // Odak panele geçtiyse açık kalır; dokunmada tıklama önce işlensin.
        setTimeout(() => {
          if (!box.current?.contains(document.activeElement)) close();
        }, 150)
      }
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        // Tarayıcı Esc'te metni siler; silinen metin öneri panelini yeniden açardı.
        event.preventDefault();
        input.current?.focus();
        close();
      }}
    >
      <form
        method="get"
        action={action}
        role="search"
        className={
          home
            ? 'flex gap-2 rounded-2xl bg-card p-2 shadow-lg ring-1 ring-border focus-within:ring-2 focus-within:ring-ring'
            : '@container flex gap-2'
        }
        data-testid={`${place}-search`}
        onPaste={(event) => {
          if (photoSearch && photo.search(event.clipboardData.files)) event.preventDefault();
        }}
        onDragOver={(event) => {
          if (photoSearch && event.dataTransfer.types.includes('Files')) event.preventDefault();
        }}
        onDrop={(event) => {
          if (photoSearch && photo.search(event.dataTransfer.files)) event.preventDefault();
        }}
        onSubmit={(event) => {
          const chosen = items[active];
          if (expanded && chosen) {
            event.preventDefault();
            if (chosen.href.pathname === '/search') rememberSearch(chosen.label);
            close();
            router.push(chosen.href);
            return;
          }
          rememberSearch(input.current?.value ?? '');
        }}
      >
        <div className="relative min-w-0 flex-1">
          <Input
            ref={input}
            name="q"
            type="search"
            role="combobox"
            aria-label={general ? tHome('searchLabel') : t('search')}
            aria-expanded={expanded || start}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={expanded && active >= 0 ? optionId(active) : undefined}
            autoComplete="off"
            required={home}
            placeholder={general ? tHome('searchPlaceholder') : t('searchPlaceholder')}
            maxLength={200}
            // Denetimsiz alan: sayfa etkileşime hazır olmadan yazılan metin hidrasyonda silinmez.
            defaultValue=""
            className={cn(
              home
                ? 'h-11 border-0 bg-transparent shadow-none focus-visible:ring-0'
                : 'h-10 border-transparent bg-card shadow-sm',
              photoSearch && 'pr-12',
              !home && (photoSearch ? 'lg:@md:pr-24' : 'lg:@md:pr-14'),
            )}
            onChange={(event) => {
              setQ(event.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onClick={() => setOpen(true)}
            onKeyDown={(event) => {
              if (!expanded) return;
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setActive((a) => (a + 1) % items.length);
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setActive((a) => (a <= 0 ? items.length - 1 : a - 1));
              }
            }}
          />
          {home || !shortcut ? null : (
            <kbd
              aria-hidden
              className={cn(
                'pointer-events-none absolute top-1/2 hidden -translate-y-1/2 rounded border border-border px-1.5 text-xs text-muted-foreground lg:@md:block',
                photoSearch ? 'right-12' : 'right-3',
              )}
            >
              {t(shortcut)}
            </kbd>
          )}
          {photoSearch ? (
            <PhotoSearchButton
              photo={photo}
              className="absolute right-1 top-1/2 -translate-y-1/2"
            />
          ) : null}
        </div>
        <Button type="submit" size={home ? 'lg' : 'sm'} className={home ? undefined : 'h-10 px-5'}>
          {t('search')}
        </Button>
      </form>
      {busy ? <PhotoSearchPanel photo={photo} className={cn(PANEL, 'inset-x-0')} /> : null}
      {start ? (
        <SearchStart
          id={listId}
          scope={scope}
          onPick={close}
          onForget={() => input.current?.focus()}
          className={cn(
            PANEL,
            'flex max-h-[75vh] flex-col gap-4 p-3',
            home ? 'inset-x-0 lg:left-auto lg:w-[44rem]' : 'inset-x-0 lg:right-auto lg:w-[44rem]',
          )}
        />
      ) : null}
      {expanded ? (
        <div
          id={listId}
          role="listbox"
          aria-label={t('suggest.label')}
          className={cn(PANEL, 'inset-x-0 max-h-[70vh] p-2')}
          data-testid="search-suggestions"
        >
          {groups.map((group) => (
            <div key={group.kind} role="group" aria-label={t(`suggest.${group.kind}`)}>
              <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t(`suggest.${group.kind}`)}
              </p>
              {group.items.map((item) => {
                index += 1;
                const mine = index;
                return (
                  <Link
                    key={`${group.kind}-${item.label}-${mine}`}
                    id={optionId(mine)}
                    role="option"
                    aria-selected={active === mine}
                    href={item.href}
                    onMouseEnter={() => setActive(mine)}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      if (item.href.pathname === '/search') rememberSearch(item.label);
                      close();
                    }}
                    className={cn(
                      'flex items-baseline justify-between gap-3 rounded-lg px-3 py-2 text-sm',
                      active === mine ? 'bg-muted' : 'hover:bg-muted',
                    )}
                  >
                    <span>
                      {highlight(item.label, q).map((part, i) =>
                        part.match ? (
                          <strong key={i} className="font-semibold text-primary">
                            {part.text}
                          </strong>
                        ) : (
                          <span key={i}>{part.text}</span>
                        ),
                      )}
                    </span>
                    {item.hint ? (
                      <span className="truncate text-xs text-muted-foreground">{item.hint}</span>
                    ) : null}
                  </Link>
                );
              })}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
