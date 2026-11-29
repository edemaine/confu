import type { APIRoute } from 'astro';
import { editions, series } from '../../lib/catalog.civet';
import { seriesLocationMap } from '../../lib/location-map.civet';
import { validateLocations } from '../../lib/locations.civet';

export function getStaticPaths() {
  if (import.meta.env.PROD) validateLocations(editions);
  return series.flatMap(item => {
    const map = seriesLocationMap(item);
    return map ? [{ params: { series: item.slug }, props: { background: map.background } }] : [];
  });
}

export const GET: APIRoute = ({ props }) => new Response(props.background, {
  headers: { 'Content-Type': 'image/svg+xml' },
});
