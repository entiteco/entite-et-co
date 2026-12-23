// @ts-check
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

/** @param {string} path */
const local = (path) => fileURLToPath(new URL(path, import.meta.url));

/**
 * Allège Mermaid au build (détails dans les fichiers cibles) : ELK dans un Web Worker, parseur inutilisé exclu.
 * Build uniquement : le pré-bundling des dépendances d'`astro dev` ne gère pas les imports `?worker`.
 * @returns {import('vite').Plugin}
 */
const lightMermaid = () => ({
  name: 'light-mermaid',
  apply: 'build',
  config: () => ({
    worker: { format: 'es' },
    resolve: {
      alias: [
        { find: /^elkjs\/lib\/elk\.bundled\.js$/, replacement: local('./src/lib/mermaid/elk-web-worker.ts') },
        { find: /^@mermaid-js\/parser$/, replacement: local('./src/lib/mermaid/parser-stub.ts') },
      ],
    },
  }),
});

// https://astro.build/config
export default defineConfig({
  site: 'https://www.entite.co',
  output: 'static',
  trailingSlash: 'never',
  build: {
    format: 'directory',
    inlineStylesheets: 'always',
  },
  // Français à la racine (SEO historique conservé), anglais sous /en.
  i18n: {
    defaultLocale: 'fr',
    locales: ['fr', 'en'],
    routing: { prefixDefaultLocale: false },
  },
  prefetch: {
    prefetchAll: true,
    defaultStrategy: 'hover',
  },
  integrations: [
    react(),
    // La page 404 (noindex) est exclue du sitemap.
    // Alternatives hreflang fr/en dans le sitemap.
    sitemap({
      filter: (page) => !/\/404\/?$/.test(page),
      i18n: { defaultLocale: 'fr', locales: { fr: 'fr-FR', en: 'en-US' } },
    }),
  ],
  vite: {
    plugins: [tailwindcss(), lightMermaid()],
  },
});
