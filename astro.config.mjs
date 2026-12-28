import { defineConfig } from 'astro/config';
import { origin, writeSearchFiles } from './scripts/build-search-index.mjs';

export default defineConfig({
  site: origin,
  output: 'static',
  trailingSlash: 'always',
  integrations: [{
    name: 'public-search-files',
    hooks: {
      'astro:build:done': async ({ dir, pages }) => writeSearchFiles(dir, pages)
    }
  }]
});
