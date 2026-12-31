import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { categoryLook, WORLDS } from '@argus/config';
import type { Locale, Market } from '@argus/types';
import { ImageResponse } from 'next/og';
import { getTranslations } from 'next-intl/server';
import { glyphPaths, WORLD_GLYPHS } from '../components/world/glyph';
import { serverEnv } from '../env';
import { homeTopics } from '../lib/home-topics';
import type { CategoryNode } from '../lib/listing-api';
import { SHARE_SIZE, shareImagePath, shareTitleSize, type ShareTarget } from '../lib/share-image';

/** Sayfa bilgilerindeki `openGraph.images` öğesi. */
export const shareImage = (market: Market, locale: Locale, target: ShareTarget) => ({
  url: `${serverEnv().siteUrls[market]}${shareImagePath(locale, target)}`,
  ...SHARE_SIZE,
});

const ORANGE = '#fa7a1f';
const INK = '#eef0f3';

interface Content {
  readonly title: string;
  readonly subtitle: string;
  readonly glyph: string;
  readonly tint: string;
}

/** Görselin yazıları ve simgesi; markette olmayan kategori `null`. */
export async function shareContent(
  locale: Locale,
  target: ShareTarget,
  loadTree: () => Promise<readonly CategoryNode[]>,
): Promise<Content | null> {
  if (target.kind === 'world') {
    const t = await getTranslations({ locale, namespace: 'web.worlds' });
    const { tint } = WORLDS.find(({ id }) => id === target.id)!;
    return {
      title: t(`${target.id}.name`),
      subtitle: t(`${target.id}.tagline`),
      glyph: WORLD_GLYPHS[target.id],
      tint,
    };
  }
  const t = await getTranslations({ locale, namespace: 'web.share' });
  if (target.kind === 'category') {
    const [topic] = homeTopics(await loadTree(), [target.key]);
    return topic
      ? {
          title: topic.name,
          subtitle: t('category'),
          glyph: topic.look.icon,
          tint: topic.look.tint,
        }
      : null;
  }
  const look = {
    home: { glyph: 'sparkles', tint: ORANGE },
    deals: { glyph: 'tag', tint: '#dc2626' },
    'property-index': { glyph: 'home', tint: categoryLook('realEstate').tint },
  }[target.kind];
  return { title: t(`${target.kind}.title`), subtitle: t(`${target.kind}.subtitle`), ...look };
}

// Kiril harfli yazı tipi (CLAUDE.md 6.2). Dosyalar bağımsız çıktıya `next.config.ts` ile girer.
let fonts: Promise<readonly [Buffer, Buffer]> | undefined;
const loadFonts = () =>
  (fonts ??= Promise.all([
    readFile(join(process.cwd(), 'assets/fonts/NotoSans-Regular.ttf')),
    readFile(join(process.cwd(), 'assets/fonts/NotoSans-Bold.ttf')),
  ]));

/** Paylaşım görseli: uzay grisi zemin, logo, başlık ve konunun büyük simgesi. */
export async function renderShareImage(
  { title, subtitle, glyph, tint }: Content,
  appName: string,
): Promise<ArrayBuffer> {
  const [regular, bold] = await loadFonts();
  const image = new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        position: 'relative',
        overflow: 'hidden',
        padding: 72,
        background: 'linear-gradient(135deg, #33353e, #17181d)',
        color: INK,
        fontFamily: 'Noto Sans',
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: -150,
          right: -130,
          width: 640,
          height: 640,
          borderRadius: 640,
          background: tint,
          opacity: 0.28,
        }}
      />
      <div
        style={{
          position: 'absolute',
          bottom: -190,
          left: 260,
          width: 380,
          height: 380,
          borderRadius: 380,
          background: '#0c0d10',
          opacity: 0.35,
        }}
      />
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          width: 700,
          height: '100%',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <svg width="72" height="72" viewBox="0 0 32 32">
            <rect width="32" height="32" rx="8" fill={ORANGE} />
            <path
              d="M4 16c3.2-5.4 7.3-8 12-8s8.8 2.6 12 8c-3.2 5.4-7.3 8-12 8s-8.8-2.6-12-8Z"
              fill={INK}
            />
            <circle cx="16" cy="16" r="5" fill="#2e3038" />
            <circle cx="16" cy="16" r="2" fill={INK} />
          </svg>
          <div style={{ marginLeft: 22, fontSize: 48, fontWeight: 700 }}>{appName}</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div
            style={{
              fontSize: shareTitleSize(title),
              fontWeight: 700,
              lineHeight: 1.08,
              letterSpacing: -2,
            }}
          >
            {title}
          </div>
          <div style={{ marginTop: 26, fontSize: 32, lineHeight: 1.35, color: '#c9cdd5' }}>
            {subtitle}
          </div>
          <div
            style={{ marginTop: 34, width: 132, height: 10, borderRadius: 10, background: ORANGE }}
          />
        </div>
      </div>
      <div
        style={{
          position: 'absolute',
          right: 84,
          top: 165,
          width: 300,
          height: 300,
          borderRadius: 76,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: tint,
          boxShadow: '0 30px 80px rgba(0, 0, 0, 0.45)',
        }}
      >
        <svg
          width="184"
          height="184"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#ffffff"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {glyphPaths(glyph).map((d) => (
            <path key={d} d={d} />
          ))}
        </svg>
      </div>
    </div>,
    {
      ...SHARE_SIZE,
      fonts: [
        { name: 'Noto Sans', data: regular, weight: 400 },
        { name: 'Noto Sans', data: bold, weight: 700 },
      ],
    },
  );
  return image.arrayBuffer();
}
