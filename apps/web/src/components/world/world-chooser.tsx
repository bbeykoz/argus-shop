import type { WorldConfig, WorldId } from '@argus/config';
import type { CSSProperties } from 'react';
import { Link } from '../../i18n/navigation';
import { Glyph } from './glyph';

export interface WorldChoice {
  readonly config: WorldConfig;
  /** Etkin dilin dünya adresi parçası (`config.slugs[locale]`). */
  readonly slug: string;
  readonly name: string;
  readonly tagline: string;
  /** Biçimlenmiş ilan sayısı metni (ör. "1.234 ilan"). */
  readonly countLabel: string;
  /** Dünyanın en yeni ilanlarından kapak görselleri. */
  readonly covers: readonly string[];
}

const GLYPH: Record<WorldId, string> = {
  classifieds: 'car',
  secondhand: 'tag',
  stores: 'store',
  games: 'gamepad',
};

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * Üzerine gelinen panelin rengi arka plan baloncuklarına geçer. Renkler yapılandırmadan gelir;
 * yalnızca altı haneli onaltılık değerler yazılır.
 */
function tintCss(worlds: readonly WorldChoice[]): string {
  return worlds
    .filter((w) => HEX.test(w.config.tint))
    .map(
      (w) =>
        `html:has(.world-panel[data-panel-world='${w.config.id}']:is(:hover,:focus-within)) .argus-bubbles{--world-tint:${w.config.tint}}`,
    )
    .join('');
}

/**
 * Ana sayfanın dünya seçimi (giydirme a, ADR-0094). Masaüstünde yan yana dört panel; üzerine
 * gelinen panel genişler ve o dünyanın son ilanları kayan bir şeritte görünür. Mobilde 2×2 ızgara.
 * Panel bağlantıdır: dünya sayfası seçimi çereze yazar.
 */
export function WorldChooser({
  worlds,
  label,
}: {
  readonly worlds: readonly WorldChoice[];
  readonly label: string;
}) {
  return (
    <nav aria-label={label} data-testid="world-chooser">
      <style>{tintCss(worlds)}</style>
      <ul className="grid grid-cols-2 gap-3 md:flex md:h-[26rem] md:gap-4">
        {worlds.map((world) => (
          <li
            key={world.config.id}
            className="world-panel group relative min-w-0"
            data-panel-world={world.config.id}
            style={{ '--world-tint': world.config.tint } as CSSProperties}
          >
            <Link
              href={{ pathname: '/explore/[world]', params: { world: world.slug } }}
              className="world-panel-face relative flex h-44 flex-col justify-between overflow-hidden rounded-3xl p-5 text-white shadow-lg ring-1 ring-white/10 transition-shadow duration-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring group-hover:shadow-2xl md:h-full md:p-7"
              data-testid={`world-panel-${world.config.id}`}
            >
              <Glyph
                name={GLYPH[world.config.id]}
                strokeWidth={1.25}
                className="world-panel-glyph pointer-events-none absolute -right-6 -top-6 h-32 w-32 opacity-20 md:h-56 md:w-56"
              />
              <span
                className="w-fit rounded-full bg-white/15 px-3 py-1 text-xs font-semibold tabular-nums backdrop-blur-sm md:text-sm"
                data-testid="world-count"
              >
                {world.countLabel}
              </span>

              {world.covers.length > 0 ? (
                <div className="world-covers" aria-hidden="true">
                  <div className="world-covers-track">
                    {[...world.covers, ...world.covers].map((src, i) => (
                      // Depodaki küçük kapak görseli; şerit süs amaçlıdır.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={`${src}-${i}`}
                        src={src}
                        alt=""
                        width={112}
                        height={84}
                        loading="lazy"
                        className="h-20 w-28 shrink-0 rounded-xl object-cover shadow-md ring-1 ring-white/20"
                      />
                    ))}
                  </div>
                </div>
              ) : null}

              <span className="relative flex flex-col gap-1.5">
                <span className="hyphens-auto text-balance break-words text-lg font-extrabold leading-tight tracking-tight sm:text-xl md:text-2xl xl:text-3xl">
                  {world.name}
                </span>
                <span className="world-panel-tagline hidden text-sm text-white/80 md:block">
                  {world.tagline}
                </span>
                <span
                  aria-hidden="true"
                  className="mt-2 hidden h-10 w-10 items-center justify-center rounded-full bg-primary text-primary-foreground transition-transform duration-300 group-hover:translate-x-2 md:flex"
                >
                  <Glyph name="arrow" strokeWidth={2.25} className="h-5 w-5" />
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
