import {
  indexMetadata,
  PropertyIndexPage,
} from '../../../../../components/property-index/index-page';

type Props = PageProps<'/[locale]/property-index/[city]/[district]'>;

async function slugs(params: Props['params']) {
  const { city, district } = await params;
  return [city, district];
}

export const generateMetadata = async ({ params }: Props) => indexMetadata(await slugs(params));

/** Emlak endeksi: ilçe (ADR-0132). */
export default async function DistrictIndexPage({ params }: Props) {
  return <PropertyIndexPage slugs={await slugs(params)} />;
}
