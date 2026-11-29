import { defineConfig } from 'astro/config';
import civet from '@danielx/civet/astro';
import solid from '@astrojs/solid-js';
import { parse } from 'yaml';

const topicData = {
  name: 'confu-topic-data',
  enforce: 'pre',
  transform(source, id) {
    if (!id.endsWith('/data/topics.yaml')) return;
    const { categories, topics } = parse(source);
    const entries = Object.entries(topics);
    const labels = Object.fromEntries(entries.map(([slug, { description, arxiv, ...label }]) => [slug, label]));
    const details = Object.fromEntries(entries.map(([slug, { description, arxiv }]) => [slug, { description, arxiv }]));
    // Separate exports let browser bundles omit the guide content and the YAML parser.
    return [
      `export const topicCategories = ${JSON.stringify(categories)};`,
      `export const topicLabels = ${JSON.stringify(labels)};`,
      `export const topicDetails = ${JSON.stringify(details)};`,
    ].join('\n');
  },
};

export default defineConfig({
  output: 'static',
  site: process.env.PAGES_SITE || 'https://confu.org',
  base: process.env.PAGES_BASE || '/',
  prefetch: true,
  integrations: [civet({ ts: 'preserve' }), solid()],
  vite: {
    plugins: [topicData],
    server: { watch: { ignored: ['**/.scratch/**'] } },
  },
});
