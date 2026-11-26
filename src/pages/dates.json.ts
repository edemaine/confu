import { dateIndex } from '../lib/catalog.civet';

export const GET = () => Response.json(dateIndex());
