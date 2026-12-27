'use client';

import {
  HERO_TARGETS,
  HERO_THEME_IDS,
  HERO_THEMES,
  isBuiltInSlide,
  type HeroSlide,
  type HeroText,
} from '@argus/config';
import { LOCALES, type Locale } from '@argus/types';
import { Badge, Button, cn, Input, Select } from '@argus/ui';
import { useLocale, useTranslations } from 'next-intl';
import { newSlide, withSlide, withText } from '../../lib/slides';

/** Şemadaki en çok karakter (`heroTextSchema`). */
const TEXT_MAX: Record<keyof HeroText, number> = { title: 70, body: 160, cta: 30 };
const TEXT_FIELDS = ['title', 'body', 'cta'] as const;
const MAX_SLIDES = 12;

/** Önizlemede görünen metin: panelde yazılan, yoksa hazır afişin çevirisi. */
function shownTexts(
  slide: HeroSlide,
  locale: Locale,
  builtInText: (name: keyof HeroText) => string,
): HeroText {
  const pick = (name: keyof HeroText) => slide.texts[locale]?.[name] || builtInText(name);
  return { title: pick('title'), body: pick('body'), cta: pick('cta') };
}

/**
 * Ana sayfa afişleri (vitrin 1, ADR-0115): her afiş önizlemesiyle bir kart. Boş dil hazır metni
 * gösterir. Hazır afiş silinmez, kapatılır; panelden eklenen afiş silinebilir.
 */
export function SlidesField({
  path,
  slides,
  builtInIds,
  onChange,
}: {
  readonly path: string;
  readonly slides: readonly HeroSlide[];
  readonly builtInIds: readonly string[];
  readonly onChange: (slides: readonly HeroSlide[]) => void;
}) {
  const t = useTranslations('admin.settings.slides');
  const tHero = useTranslations('web.hero.slides');
  const tLanguage = useTranslations('common.language');
  const locale = useLocale() as Locale;

  const field = (slide: HeroSlide, name: string) => `${path}-${slide.id}-${name}`;
  const change = (slide: HeroSlide, part: Partial<HeroSlide>) =>
    onChange(withSlide(slides, slide.id, part));

  return (
    <div className="flex flex-col gap-4" data-testid={`setting-${path}`}>
      <p className="text-sm text-muted-foreground">{t('hint')}</p>
      {slides
        .toSorted((a, b) => a.order - b.order)
        .map((slide, i) => {
          const theme = HERO_THEMES[slide.theme];
          const builtIn = isBuiltInSlide(slide.id) ? slide.id : null;
          const shown = shownTexts(slide, locale, (name) =>
            builtIn ? tHero(`${builtIn}.${name}`) : '',
          );
          return (
            <section
              key={slide.id}
              aria-label={t('name', { index: i + 1 })}
              className="flex flex-col gap-4 rounded-xl border border-border p-4"
              data-testid={`slide-${slide.id}`}
            >
              <div
                className={cn(
                  'flex min-h-28 flex-col items-start justify-center gap-1.5 rounded-lg p-4 text-white',
                  slide.enabled ? '' : 'opacity-60 grayscale',
                )}
                style={{
                  background: `radial-gradient(20rem 12rem at 90% 10%, ${theme.glow}66, transparent), linear-gradient(120deg, ${theme.from}, ${theme.to})`,
                }}
                data-testid="slide-preview"
              >
                <p className="text-xl font-black leading-tight">{shown.title}</p>
                <p className="text-sm">{shown.body}</p>
                {shown.cta ? (
                  <span className="rounded-md bg-primary px-3 py-1 text-xs font-bold text-primary-foreground">
                    {shown.cta}
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap items-end gap-3">
                <label className="flex items-center gap-2 pb-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={slide.enabled}
                    onChange={(event) => change(slide, { enabled: event.target.checked })}
                    data-testid="slide-enabled"
                  />
                  {t('enabled')}
                </label>
                {slide.enabled ? null : (
                  <span className="pb-2">
                    <Badge tone="neutral">{t('disabled')}</Badge>
                  </span>
                )}
                <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                  {t('order')}
                  <Input
                    type="number"
                    min={1}
                    max={99}
                    className="h-9 w-20 text-foreground"
                    value={slide.order}
                    onChange={(event) => {
                      const order = Math.trunc(event.target.valueAsNumber);
                      if (order >= 1 && order <= 99) change(slide, { order });
                    }}
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                  {t('theme')}
                  <Select
                    className="h-9 text-foreground"
                    value={slide.theme}
                    onChange={(event) =>
                      change(slide, { theme: event.target.value as HeroSlide['theme'] })
                    }
                  >
                    {HERO_THEME_IDS.map((id) => (
                      <option key={id} value={id}>
                        {t(`themes.${id}`)}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                  {t('target')}
                  <Select
                    className="h-9 text-foreground"
                    value={slide.target}
                    onChange={(event) =>
                      change(slide, { target: event.target.value as HeroSlide['target'] })
                    }
                  >
                    {HERO_TARGETS.map((id) => (
                      <option key={id} value={id}>
                        {t(`targets.${id}`)}
                      </option>
                    ))}
                  </Select>
                </label>
                {slide.target === 'CUSTOM' ? (
                  <label className="flex min-w-56 flex-1 flex-col gap-1 text-xs text-muted-foreground">
                    {t('path')}
                    <Input
                      className="h-9 text-foreground"
                      maxLength={300}
                      placeholder={t('pathHint')}
                      value={slide.path ?? ''}
                      onChange={(event) =>
                        change(slide, { path: event.target.value.trim() || null })
                      }
                    />
                  </label>
                ) : null}
              </div>

              <div className="grid gap-4 lg:grid-cols-3">
                {LOCALES.map((language) => (
                  <fieldset key={language} className="flex flex-col gap-2">
                    <legend className="mb-1 text-sm font-semibold">{tLanguage(language)}</legend>
                    {TEXT_FIELDS.map((name) => {
                      const id = field(slide, `${language}-${name}`);
                      return (
                        <div key={name} className="flex flex-col gap-1">
                          <label htmlFor={id} className="text-xs text-muted-foreground">
                            {t(name)}
                          </label>
                          <Input
                            id={id}
                            lang={language}
                            className="h-9"
                            maxLength={TEXT_MAX[name]}
                            placeholder={builtIn ? t('builtIn') : undefined}
                            value={slide.texts[language]?.[name] ?? ''}
                            onChange={(event) =>
                              onChange(
                                slides.map((s) =>
                                  s.id === slide.id
                                    ? withText(s, language, name, event.target.value)
                                    : s,
                                ),
                              )
                            }
                            data-testid={`slide-${language}-${name}`}
                          />
                        </div>
                      );
                    })}
                  </fieldset>
                ))}
              </div>
              {builtInIds.includes(slide.id) ? null : (
                <div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onChange(slides.filter((s) => s.id !== slide.id))}
                    data-testid="slide-remove"
                  >
                    {t('remove')}
                  </Button>
                </div>
              )}
            </section>
          );
        })}
      <div>
        <Button
          type="button"
          variant="outline"
          disabled={slides.length >= MAX_SLIDES}
          onClick={() => onChange([...slides, newSlide(slides)])}
          data-testid="slide-add"
        >
          {t('add')}
        </Button>
      </div>
    </div>
  );
}
