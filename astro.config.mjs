import { defineConfig } from 'astro/config';
import civet from '@danielx/civet/astro';
import solid from '@astrojs/solid-js';

export default defineConfig({
  output: 'static',
  prefetch: true,
  integrations: [civet({ ts: 'preserve' }), solid()],
  vite: { server: { watch: { ignored: ['**/.scratch/**'] } } },
});
