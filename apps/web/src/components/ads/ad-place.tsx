import { getFormatter, getTranslations } from 'next-intl/server';
import type { CSSProperties } from 'react';
import { AD_RAILS, railOf, type AdPlace } from '../../lib/ads';
import { RAIL_CLASSES } from './rails';

const MAP_ID = 'ad-map';

const placeId = (place: AdPlace) => `ad-place-${place.slot}`;

/** Boyut CSS değişkenleriyle: dar ekranda mobil biçim. */
function sizeVars({ desktop, mobile }: AdPlace): CSSProperties {
  const small = mobile ?? desktop;
  return {
    '--ad-w': `${desktop.width}px`,
    '--ad-r': `${desktop.width} / ${desktop.height}`,
    '--ad-mw': `${small.width}px`,
    '--ad-mr': `${small.width} / ${small.height}`,
  } as CSSProperties;
}

/** Yerin çerçevesi: sahibi, adı ve ölçüsü. */
async function PlaceFrame({ place }: { readonly place: AdPlace }) {
  const t = await getTranslations('web.ads');
  return (
    <div className="ad-place" data-ad-source={place.source} style={sizeVars(place)}>
      <span className="ad-place-label">
        <strong>{t(`place.${place.source}`)}</strong>
        <span className="ad-place-name">{t(`slots.${place.slot}`)}</span>
        <span className="ad-place-size">
          <span className="max-md:hidden">{t('place.size', { ...place.desktop })}</span>
          <span className="md:hidden">
            {t('place.size', { ...(place.mobile ?? place.desktop) })}
          </span>
        </span>
      </span>
    </div>
  );
}

/**
 * Boş reklam yerinin işareti (ADR-0110): yalnızca deneme sitesinde. Turuncu Argus'un sattığı yer,
 * mavi Google'ın yeridir. Reklam değildir: gösterim sayılmaz, betik yüklenmez.
 */
export async function AdPlaceholder({
  place,
  className,
}: {
  readonly place: AdPlace;
  readonly className?: string;
}) {
  return (
    <div
      id={placeId(place)}
      className={`ad-place-row ${className ?? ''}`}
      data-testid={`ad-place-${place.slot}`}
    >
      {Array.from({ length: place.count }, (_, i) => (
        <PlaceFrame key={i} place={place} />
      ))}
    </div>
  );
}

/** Dar ekranda görünmeyen yan bannerın notu. */
async function WideOnlyNote({ slot }: { readonly slot: AdPlace['slot'] }) {
  const rail = railOf(slot);
  if (!rail) return null;
  const t = await getTranslations('web.ads');
  return (
    <span className={`text-xs text-muted-foreground ${RAIL_CLASSES[rail].hidden}`}>
      {t('place.wideOnly', { width: AD_RAILS[rail].minWidth })}
    </span>
  );
}

/**
 * Sayfanın reklam haritası: köşedeki düğme yerlerin listesini açar, satıra basınca sayfa o yere
 * kayar ve yer yanıp söner. Açılır pencere yeri burada gerçek boyutunda durur; sayfayı kapatmaz.
 */
export async function AdPlaceMap({ places }: { readonly places: readonly AdPlace[] }) {
  const t = await getTranslations('web.ads');
  const format = await getFormatter();
  return (
    <>
      <button
        type="button"
        popoverTarget={MAP_ID}
        className="float-button ad-map-button"
        data-testid="ad-map"
      >
        <span aria-hidden className="ad-map-count">
          {format.number(places.length)}
        </span>
        <span className="float-button-text">{t('place.map', { count: places.length })}</span>
      </button>
      <div
        id={MAP_ID}
        popover="auto"
        role="dialog"
        aria-label={t('place.mapTitle')}
        className="ad-map"
        data-testid="ad-map-panel"
      >
        <p className="font-bold">{t('place.mapTitle')}</p>
        <p className="text-xs text-muted-foreground">{t('place.mapNote')}</p>
        <ol className="flex flex-col gap-1">
          {places.map((place, i) => (
            <li key={place.slot} data-ad-source={place.source} className="ad-map-item">
              <span aria-hidden className="ad-map-number">
                {format.number(i + 1)}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                {place.popup ? (
                  <span className="font-semibold">{t(`slots.${place.slot}`)}</span>
                ) : (
                  <a href={`#${placeId(place)}`} className="font-semibold hover:underline">
                    {t(`slots.${place.slot}`)}
                  </a>
                )}
                <span className="text-xs text-muted-foreground">
                  {t(`place.${place.source}`)} · {t('place.size', { ...place.desktop })}
                </span>
                <WideOnlyNote slot={place.slot} />
                {place.popup ? (
                  <span className="flex flex-col gap-2 pt-1 text-xs text-muted-foreground">
                    {t('place.popup')}
                    <PlaceFrame place={place} />
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}
