import { serverEnv } from '../../../env';
import { APP_LINKS_CACHE, appleAppSiteAssociation } from '../../../lib/app-links';

/** iOS universal link dosyası (ADR-0072); Apple ekip kimliği yoksa 404. */
export function GET() {
  const body = appleAppSiteAssociation(serverEnv().appLinks);
  if (!body) return new Response(null, { status: 404 });
  return Response.json(body, { headers: { 'Cache-Control': APP_LINKS_CACHE } });
}
