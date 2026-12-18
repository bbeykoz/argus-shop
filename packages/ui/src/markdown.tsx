import type { ReactNode } from 'react';
import { cn } from './cn.js';

/**
 * Yasal metinler için güvenli Markdown alt kümesi (Faz 9a, ADR-0066): `##`/`###` başlık,
 * paragraf, `-` ve `1.` listeleri, `>` alıntı, `**kalın**` ve `[metin](adres)` bağlantısı.
 * Ham HTML işlenmez: her şey React metni olarak kaçırılır. Bağlantı yalnızca site içi yol (`/…`)
 * veya `https://` olabilir; diğerleri düz metin kalır.
 */
type Block =
  | { readonly kind: 'heading'; readonly level: 2 | 3; readonly text: string }
  | { readonly kind: 'paragraph'; readonly text: string }
  | { readonly kind: 'quote'; readonly text: string }
  | { readonly kind: 'list'; readonly ordered: boolean; readonly items: readonly string[] };

const BULLET = /^\s*[-*]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;

export function parseMarkdown(source: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let quote: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;

  const flush = () => {
    if (paragraph.length) blocks.push({ kind: 'paragraph', text: paragraph.join(' ') });
    if (quote.length) blocks.push({ kind: 'quote', text: quote.join(' ') });
    if (list) blocks.push({ kind: 'list', ordered: list.ordered, items: list.items });
    paragraph = [];
    quote = [];
    list = null;
  };

  for (const raw of source.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      flush();
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      flush();
      // Sayfa başlığı h1'dir; metindeki başlıklar h2/h3'e sıkıştırılır.
      blocks.push({
        kind: 'heading',
        level: heading[1]!.length <= 2 ? 2 : 3,
        text: heading[2]!.trim(),
      });
      continue;
    }
    if (line.startsWith('>')) {
      if (paragraph.length || list) flush();
      quote.push(line.replace(/^>\s?/, ''));
      continue;
    }
    const bullet = BULLET.exec(line);
    const numbered = bullet ? null : NUMBERED.exec(line);
    if (bullet || numbered) {
      const ordered = Boolean(numbered);
      if (paragraph.length || quote.length || (list && list.ordered !== ordered)) flush();
      list ??= { ordered, items: [] };
      list.items.push((bullet ?? numbered)![1]!.trim());
      continue;
    }
    if (list && /^\s{2,}/.test(raw)) {
      // Liste maddesinin devam satırı.
      const items = (list as { items: string[] }).items;
      items[items.length - 1] = `${items[items.length - 1]} ${line.trim()}`;
      continue;
    }
    if (quote.length || list) flush();
    paragraph.push(line.trim());
  }
  flush();
  return blocks;
}

export function safeHref(href: string): string | null {
  const value = href.trim();
  if (/^\/(?!\/)/.test(value)) return value;
  if (/^https:\/\/[^\s]+$/i.test(value)) return value;
  return null;
}

/** Dış bağlantının `rel` değeri (arayüz metni değil). */
const EXTERNAL_REL = 'noopener noreferrer nofollow';

const INLINE = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;

function inline(text: string, key: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  let index = 0;
  for (const match of text.matchAll(INLINE)) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const id = `${key}-${(index += 1)}`;
    if (match[1] !== undefined) {
      nodes.push(<strong key={id}>{match[1]}</strong>);
    } else {
      const href = safeHref(match[3]!);
      nodes.push(
        href ? (
          <a
            key={id}
            href={href}
            className="text-primary underline underline-offset-4"
            {...(href.startsWith('https://') ? { rel: EXTERNAL_REL } : {})}
          >
            {match[2]}
          </a>
        ) : (
          match[2]
        ),
      );
    }
    last = match.index + match[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

export interface MarkdownProps {
  readonly source: string;
  readonly className?: string;
  readonly 'data-testid'?: string;
}

export function Markdown({ source, className, ...rest }: MarkdownProps) {
  return (
    <div className={cn('flex flex-col gap-3 text-sm leading-relaxed', className)} {...rest}>
      {parseMarkdown(source).map((block, i) => {
        const key = `b${i}`;
        switch (block.kind) {
          case 'heading':
            return block.level === 2 ? (
              <h2 key={key} className="mt-3 text-lg font-semibold">
                {inline(block.text, key)}
              </h2>
            ) : (
              <h3 key={key} className="mt-2 text-base font-semibold">
                {inline(block.text, key)}
              </h3>
            );
          case 'quote':
            return (
              <blockquote key={key} className="border-l-4 border-border pl-3 text-muted-foreground">
                {inline(block.text, key)}
              </blockquote>
            );
          case 'list': {
            const items = block.items.map((item, j) => (
              <li key={`${key}-${j}`}>{inline(item, `${key}-${j}`)}</li>
            ));
            return block.ordered ? (
              <ol key={key} className="flex list-decimal flex-col gap-1 pl-5">
                {items}
              </ol>
            ) : (
              <ul key={key} className="flex list-disc flex-col gap-1 pl-5">
                {items}
              </ul>
            );
          }
          default:
            return <p key={key}>{inline(block.text, key)}</p>;
        }
      })}
    </div>
  );
}
