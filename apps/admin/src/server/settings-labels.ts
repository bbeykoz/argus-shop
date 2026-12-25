import { getTranslations } from 'next-intl/server';
import { planLabel } from '../lib/plan-prices';
import { fieldPaths, fieldTree, labelKey, labelPath, type SettingsSection } from '../lib/settings';

/** Alan yolunun isteğin dilindeki adı (JSON alanının içi: "Alan › anahtar"). */
export async function settingLabels(sections: readonly SettingsSection[]) {
  const t = await getTranslations('settings');
  const tField = await getTranslations('admin.settings.plans');
  const tPlans = await getTranslations('listing.stores.plans');
  const known = new Set(sections.flatMap((s) => fieldPaths(fieldTree(s.schema, s.section))));
  const sectionNames = new Set(sections.map((s) => s.section));
  return (path: string): string => {
    const plan = planLabel(path, tField as never, tPlans as never);
    if (plan) return plan;
    const base = labelPath(path, known);
    const name = sectionNames.has(base.path)
      ? t(`sections.${base.path}` as never)
      : t(`fields.${labelKey(base.path)}` as never);
    return base.rest ? `${name} › ${base.rest}` : name;
  };
}
