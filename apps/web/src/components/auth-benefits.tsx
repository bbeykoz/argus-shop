import { WORLDS } from '@argus/config';
import { getTranslations } from 'next-intl/server';
import { CategoryIcon } from './world/category-icon';
import { WORLD_GLYPHS } from './world/glyph';

const BENEFITS = [
  { id: 'safe', icon: 'shield', tint: '#15803d' },
  { id: 'instant', icon: 'bolt', tint: '#c2410c' },
  { id: 'sell', icon: 'tag', tint: '#2563eb' },
  { id: 'follow', icon: 'heart', tint: '#db2777' },
] as const;

/** Giriş ve kayıt sayfalarının yan panosu (görsel 2): dört dünya ve üyeliğin getirdikleri. */
export async function AuthBenefits() {
  const [t, tWorlds] = await Promise.all([
    getTranslations('web.auth.benefits'),
    getTranslations('web.worlds'),
  ]);
  return (
    <aside
      aria-labelledby="auth-benefits"
      className="auth-panel flex flex-col gap-7 overflow-hidden rounded-3xl p-6 text-white sm:p-9"
      data-testid="auth-benefits"
    >
      <h2
        id="auth-benefits"
        className="max-w-md text-balance text-2xl font-black leading-tight tracking-tight sm:text-4xl"
      >
        {t('title')}
      </h2>
      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {WORLDS.map(({ id, tint }) => (
          <li
            key={id}
            className="flex flex-col items-start gap-2 rounded-2xl bg-black/30 p-3 text-xs font-bold leading-tight"
          >
            <CategoryIcon icon={WORLD_GLYPHS[id]} tint={tint} className="rounded-xl" />
            {tWorlds(`${id}.name`)}
          </li>
        ))}
      </ul>
      <ul className="flex flex-col gap-4">
        {BENEFITS.map(({ id, icon, tint }) => (
          <li key={id} className="flex items-start gap-3">
            <CategoryIcon icon={icon} tint={tint} className="size-9 rounded-xl" />
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-bold">{t(`${id}.title`)}</span>
              <span className="text-sm text-white/80">{t(`${id}.text`)}</span>
            </span>
          </li>
        ))}
      </ul>
    </aside>
  );
}
