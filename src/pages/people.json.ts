import { editions } from '../lib/catalog.civet';
import { editionPeople } from '../lib/search.civet';

export const GET = () => Response.json(Object.fromEntries(editions.flatMap(edition => {
  const people = editionPeople(edition);
  return people.length ? [[edition.href, people]] : [];
})));
