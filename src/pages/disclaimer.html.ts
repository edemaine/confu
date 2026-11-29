import type { APIRoute } from 'astro';
import { sitePath } from '../lib/site-path.civet';

export const GET: APIRoute = ({ redirect }) => redirect(sitePath('/about/'), 301);
