import type { PropertyTabConfig, PropertyTabId } from '@argus/config';
import { currencySymbol } from '@argus/i18n';
import type { CategoryNode } from '../../lib/listing-api';
import { propertyTabs } from '../../lib/property-panel';
import { pageContext } from '../../server/context';
import { loadCategorySchema, loadPlaces } from '../../server/listings';
import { searchPathname } from '../../server/search-pages';
import { PropertyPanel } from './property-panel';

/** Emlak girişinin panelini katalogdan kurar: bütün sekmelerin alanları tek seferde gelir. */
export async function PropertyHero({
  config: tabs,
  root,
  initialTab,
  hrefOf,
}: {
  readonly config: readonly PropertyTabConfig[];
  readonly root: CategoryNode;
  readonly initialTab: PropertyTabId | undefined;
  readonly hrefOf: (tab: PropertyTabId) => string;
}) {
  const { market, locale, config } = await pageContext();
  const nodes = root.children.filter((node) => tabs.some((tab) => tab.categoryKey === node.key));
  const [provinces, ...loaded] = await Promise.all([
    loadPlaces(),
    ...nodes.map((node) => loadCategorySchema(node.id)),
  ]);
  const schemas = new Map(
    loaded.flatMap((schema) => (schema ? [[schema.categoryId, schema]] : [])),
  );
  const panel = propertyTabs(tabs, root, schemas);
  const first = panel.find((tab) => tab.id === initialTab) ?? panel[0];
  if (!first) return null;
  return (
    <PropertyPanel
      // Geri tuşu ya da bağlantıyla başka sekme açılınca panel oradan başlar.
      key={first.id}
      tabs={panel}
      initialTab={first.id}
      tabHrefs={Object.fromEntries(panel.map((tab) => [tab.id, hrefOf(tab.id)]))}
      action={searchPathname(locale)}
      provinces={provinces}
      market={market}
      currency={config.currency}
      symbol={currencySymbol(config.currency, locale)}
      locale={locale}
    />
  );
}
