'use client';

import { Button, cn, Input } from '@argus/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useRouter } from '../i18n/navigation';
import {
  highlight,
  latestOnly,
  suggestGroups,
  type SuggestGroup,
  type SuggestResponse,
} from '../lib/suggest';

const DEBOUNCE_MS = 150;

/**
 * Başlıktaki arama (giydirme a): JavaScript olmadan düz GET formu; açıkken yazdıkça gruplu öneri
 * paneli (kelimeler, kategoriler), ok tuşlarıyla gezinme ve ⌘K / Ctrl+K kısayolu.
 */
export function SearchBox({ action }: { readonly action: string }) {
  const t = useTranslations('web.nav');
  const locale = useLocale();
  const router = useRouter();
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const gate = useMemo(() => latestOnly<SuggestResponse>(), []);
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
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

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

  const expanded = open && items.length > 0;
  const optionId = (index: number) => `${listId}-${index}`;
  let index = -1;

  return (
    <div className="relative ml-2 hidden max-w-xl flex-1 md:block">
      <form
        method="get"
        action={action}
        role="search"
        className="flex gap-2"
        data-testid="header-search"
        onSubmit={(event) => {
          const chosen = items[active];
          if (expanded && chosen) {
            event.preventDefault();
            setOpen(false);
            router.push(chosen.href);
          }
        }}
      >
        <Input
          ref={input}
          name="q"
          type="search"
          role="combobox"
          aria-label={t('search')}
          aria-expanded={expanded}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={expanded && active >= 0 ? optionId(active) : undefined}
          autoComplete="off"
          placeholder={t('searchPlaceholder')}
          maxLength={200}
          // Denetimsiz alan: sayfa etkileşime hazır olmadan yazılan metin hidrasyonda silinmez.
          defaultValue=""
          className="h-10 border-transparent bg-card pr-14 shadow-sm"
          onChange={(event) => {
            setQ(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(event) => {
            if (!expanded) return;
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setActive((a) => (a + 1) % items.length);
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              setActive((a) => (a <= 0 ? items.length - 1 : a - 1));
            } else if (event.key === 'Escape') {
              setOpen(false);
            }
          }}
        />
        <kbd
          aria-hidden
          className="pointer-events-none absolute right-24 top-1/2 hidden -translate-y-1/2 rounded border border-border px-1.5 text-xs text-muted-foreground lg:block"
        >
          {t('shortcut')}
        </kbd>
        <Button type="submit" size="sm" className="h-10 px-5">
          {t('search')}
        </Button>
      </form>
      {expanded ? (
        <div
          id={listId}
          role="listbox"
          aria-label={t('suggest.label')}
          className="absolute inset-x-0 top-full z-50 mt-2 max-h-[70vh] overflow-auto rounded-xl border border-border bg-card-solid p-2 text-foreground shadow-xl"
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
                    onClick={() => setOpen(false)}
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
