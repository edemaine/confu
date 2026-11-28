import type { APIRoute } from 'astro';
import { calendarFeedPaths, calendarResponse } from '../../../lib/calendar-feeds.civet';

export const getStaticPaths = calendarFeedPaths;
export const GET: APIRoute = ({ props }) => calendarResponse(props);
