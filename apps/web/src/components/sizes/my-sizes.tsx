import { SIZE_GROUPS, sizeGroupsUnder, sizeGuideFor } from '@argus/config';
import { cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { withAttribute } from '../../lib/active-filters';
import type { CategoryNode } from '../../lib/listing-api';
import { encodeSearch, type FilterAttribute, type SearchState } from '../../lib/search-url';
import { sameSizes, sizeLabel } from '../../lib/size-profile';
import { filterAttributes } from '../../lib/filter-attributes';
import { pageContext } from '../../server/context';
import { loadCategorySchema, loadCategoryTree } from '../../server/listings';
import { categoryPathname } from '../../server/search-pages';
import { loadSizes } from '../../server/size-profile';
import { SizeDialog } from './size-dialog';

const SIZE = 'size';
const LINK =
  'inline-flex items-center gap-2 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-semibold transition-colors hover:border-trust focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none';
const labelOf = (sizes: readonly string[]) => sizes.map(sizeLabel).join(', ');

function TapeIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 20 20"
      width={18}
      height={18}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      className="shrink-0 text-trust"
    >
      <path d="M2 7h16v6H2zM5.5 7v3M9 7v3M12.5 7v3M16 7v3" />
    </svg>
  );
}

/** Kategorinin yolu; bu markette yoksa null. */
function pathOf(
  nodes: readonly CategoryNode[],
  key: string,
): { readonly id: string; readonly path: readonly string[] } | null {
  for (const node of nodes) {
    if (node.key === key) return { id: node.id, path: [node.slug] };
    const rest = pathOf(node.children, key);
    if (rest) return { id: rest.id, path: [node.slug, ...rest.path] };
  }
  return null;
}

/**
 * Kayıtlı bedenlerin şeridi (ADR-0150): her grup, o kategorinin kişiye olan ürünlerine gider.
 * Beden yokken tek cümleyle kaydetmeye çağırır. `under`: yalnızca bu kategorinin altındakiler.
 */
export async function MySizesStrip({
  under,
  store = false,
}: {
  readonly under?: string;
  /** Mağaza görünümünde bağlantılar da mağaza ürünlerine gider. */
  readonly store?: boolean;
}) {
  const groups = under ? sizeGroupsUnder(under) : SIZE_GROUPS;
  if (groups.length === 0) return null;
  const [t, profile, tree, { locale, config }] = await Promise.all([
    getTranslations('web.mySizes'),
    loadSizes(),
    loadCategoryTree(),
    pageContext(),
  ]);
  const links = await Promise.all(
    groups.map(async ({ guide, categoryKey }) => {
      const sizes = profile[guide.id];
      const category = sizes ? pathOf(tree, categoryKey) : null;
      if (!sizes || !category) return null;
      const attributes = filterAttributes(await loadCategorySchema(category.id));
      if (!attributes.some((a) => a.key === SIZE)) return null;
      const state: SearchState = {
        ...(store ? { store: true } : {}),
        attributes: { [SIZE]: { values: sizes } },
      };
      const { query } = encodeSearch(state, { attributes, currency: config.currency, locale });
      return {
        id: guide.id,
        sizes: labelOf(sizes),
        href: categoryPathname(locale, category.path, query),
      };
    }),
  );
  const shown = links.flatMap((link) => link ?? []);
  return (
    <section
      aria-label={t('title')}
      className="flex flex-wrap items-center gap-x-3 gap-y-2.5 rounded-2xl border border-trust/40 bg-trust/10 px-4 py-3"
      data-testid="my-sizes"
    >
      <TapeIcon />
      {shown.length > 0 ? (
        <>
          <p className="text-sm font-semibold">{t('fits')}</p>
          <ul className="flex flex-wrap gap-2">
            {shown.map((link) => (
              <li key={link.id}>
                <a
                  href={link.href}
                  className={cn(LINK, 'border-border bg-card')}
                  data-testid={`my-sizes-${link.id}`}
                >
                  {t(`groups.${link.id}`)}
                  <span className="tabular-nums text-trust">{link.sizes}</span>
                </a>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="min-w-52 flex-1 text-sm">
          <strong className="font-semibold">{t('invite')}</strong>{' '}
          <span className="text-muted-foreground">{t('inviteNote')}</span>
        </p>
      )}
      <div className="ml-auto">
        <SizeDialog key={JSON.stringify(profile)} profile={profile} filled={shown.length === 0} />
      </div>
    </section>
  );
}

/** Beden süzgeci olan kategoride tek dokunuşluk çip: yalnızca bana olanlar. */
export async function MySizesToggle({
  categoryKey,
  state,
  attributes,
  hrefFor,
}: {
  readonly categoryKey: string;
  readonly state: SearchState;
  readonly attributes: readonly FilterAttribute[];
  readonly hrefFor: (state: SearchState) => string;
}) {
  const guide = sizeGuideFor(categoryKey);
  if (!guide || !attributes.some((a) => a.key === SIZE)) return null;
  const [t, profile] = await Promise.all([getTranslations('web.mySizes'), loadSizes()]);
  const mine = profile[guide.id] ?? [];
  const active = mine.length > 0 && sameSizes(state.attributes[SIZE]?.values ?? [], mine);
  return (
    <section
      aria-label={t('title')}
      className="flex flex-wrap items-center gap-2"
      data-testid="my-sizes"
    >
      {mine.length > 0 ? (
        <a
          href={hrefFor(withAttribute(state, attributes, SIZE, active ? {} : { values: mine }))}
          aria-current={active ? 'true' : undefined}
          className={cn(LINK, active ? 'border-trust bg-trust/20' : 'border-border bg-card')}
          data-testid="my-sizes-toggle"
        >
          <TapeIcon />
          {t('only', { sizes: labelOf(mine) })}
          {active ? <span aria-hidden>×</span> : null}
        </a>
      ) : (
        <p className="flex items-center gap-2 text-sm font-semibold">
          <TapeIcon />
          {t('invite')}
        </p>
      )}
      <SizeDialog key={JSON.stringify(profile)} profile={profile} filled={mine.length === 0} />
    </section>
  );
}
