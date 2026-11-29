import { defineConfig } from 'astro/config';
import civet from '@danielx/civet/astro';
import solid from '@astrojs/solid-js';

export default defineConfig({
  output: 'static',
  site: process.env.PAGES_SITE || 'https://confu.org',
  base: process.env.PAGES_BASE || '/',
  prefetch: true,
  integrations: [civet({ ts: 'preserve' }), solid()],
  vite: { server: { watch: { ignored: ['**/.scratch/**'] } } },
});
