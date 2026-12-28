import { Link } from '../../i18n/navigation';
import type { HomeTopic } from '../../lib/home-topics';
import { CategoryIcon, tintStyle } from './category-icon';

export interface HomeTopicTile extends HomeTopic {
  /** Biçimlenmiş ilan sayısı; ilanı olmayan kategoride `null`. */
  readonly count: string | null;
  /** Kategorinin popüler ilanlarından birinin kapağı; yoksa kategorinin rengi ve simgesi. */
  readonly cover: string | null;
}

/**
 * Popüler kategoriler (göze çarpanlar 1): şeritteki kökleri yinelemez, doğrudan aranan alt
 * kategorilere fotoğraflı karolarla götürür.
 */
export function HomeTopics({ topics }: { readonly topics: readonly HomeTopicTile[] }) {
  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="home-topics">
      {topics.map((topic) => (
        <li key={topic.id}>
          <Link
            href={{ pathname: '/[...path]', params: { path: [...topic.path] } }}
            style={tintStyle(topic.look.tint)}
            className="category-face group relative flex h-32 flex-col justify-end overflow-hidden rounded-2xl p-3.5 text-white shadow-lg shadow-black/20 transition duration-200 hover:-translate-y-1 hover:shadow-xl hover:shadow-black/40 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring motion-reduce:transform-none motion-reduce:transition-none sm:h-40 sm:p-4"
          >
            {topic.cover ? (
              // Depodaki küçük kapak görseli; kategorinin adı üstünde yazar.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={topic.cover}
                alt=""
                width={320}
                height={240}
                loading="lazy"
                className="absolute inset-0 size-full object-cover transition-transform duration-500 motion-safe:group-hover:scale-105"
              />
            ) : null}
            {/* Yazının altındaki koyu geçiş: her fotoğrafta okunur. */}
            <span
              aria-hidden
              className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/5"
            />
            {/* Simgenin kendi konumu `relative`dir (`.category-face`): köşeye saran öğe yerleştirir. */}
            <span className="absolute left-3 top-3">
              <CategoryIcon
                {...topic.look}
                className="size-9 rounded-xl shadow-md shadow-black/40"
              />
            </span>
            <span className="relative hyphens-auto text-balance break-words text-base font-extrabold leading-tight sm:text-lg">
              {topic.name}
            </span>
            {topic.count ? (
              <span className="relative text-xs font-semibold tabular-nums text-white/90">
                {topic.count}
              </span>
            ) : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}
