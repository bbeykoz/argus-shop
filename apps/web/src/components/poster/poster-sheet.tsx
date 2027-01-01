import { useTranslations } from 'next-intl';
import type { CSSProperties } from 'react';
import { headlineSize, stripHostSize } from '../../lib/poster';

export type PosterTone = 'orange' | 'gray' | 'mono';

export interface PosterContent {
  readonly headline: string;
  readonly title: string;
  readonly price: string | null;
  readonly facts: readonly { readonly name: string; readonly value: string }[];
  readonly place: string;
  readonly number: number;
  /** Elle yazılabilen kısa adres (`argus.com.tr/i/10000042`). */
  readonly address: string;
  /** Karekod (SVG, data URI). */
  readonly qr: string;
}

/** Yırtılıp alınan kupon sayısı. */
const STRIPS = 8;

/**
 * A4 afiş. Bütün ölçüler afişin genişliğine göredir (`cqw`): önizleme küçük, baskı 210 mm, oranlar
 * aynı. Kâğıt her temada beyazdır; renkler bu yüzden tema değişkeni değildir.
 */
export function PosterSheet({
  headline,
  title,
  price,
  facts,
  place,
  number,
  address,
  qr,
  tone,
  strips,
}: PosterContent & { readonly tone: PosterTone; readonly strips: boolean }) {
  const t = useTranslations('web.poster');
  const host = address.split('/')[0] ?? address;
  const code = (alt: string) => (
    // eslint-disable-next-line @next/next/no-img-element -- veri adresi, iyileştirilecek dosya yok
    <img src={qr} alt={alt} className="block size-full" />
  );
  return (
    <article className="poster-sheet" data-tone={tone} data-testid="poster-sheet">
      <div className="poster-band">
        <p
          className="poster-headline"
          style={{ '--poster-headline': `${headlineSize(headline)}cqw` } as CSSProperties}
          data-testid="poster-headline"
        >
          {headline}
        </p>
      </div>
      <div className="poster-body">
        <div>
          <h3 className="poster-title">{title}</h3>
          {place ? <p className="poster-place">{place}</p> : null}
        </div>
        {price ? (
          <p className="poster-price" data-testid="poster-price">
            {price}
          </p>
        ) : null}
        {facts.length > 0 ? (
          <dl className="poster-facts" style={{ '--poster-facts': facts.length } as CSSProperties}>
            {facts.map((fact) => (
              <div key={fact.name}>
                <dt>{fact.name}</dt>
                <dd>{fact.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        <div className="poster-scan">
          <div className="poster-qr" data-testid="poster-qr">
            {code(t('qrLabel'))}
          </div>
          <div className="poster-call">
            <p className="poster-call-title">{t('scanTitle')}</p>
            <p className="poster-call-text">{t('scanText')}</p>
            <p className="poster-address">
              {host}
              <span>{address.slice(host.length)}</span>
            </p>
            <p className="poster-number">{t('number', { number: String(number) })}</p>
          </div>
        </div>
      </div>
      {strips ? (
        <ul
          className="poster-strips"
          style={{ '--poster-strip-host': `${stripHostSize(host)}cqw` } as CSSProperties}
          aria-hidden
          data-testid="poster-strips"
        >
          {Array.from({ length: STRIPS }, (_, index) => (
            <li key={index}>
              <span className="poster-strip-qr">{code('')}</span>
              <span className="poster-strip-text">
                <b>{number}</b>
                {host}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}
