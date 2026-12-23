import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import type { Plugin } from 'vite';
import { defineConfig } from 'vite';

/** Writes dist/sw.js with the list of built files and a version derived from their content. */
function serviceWorker(): Plugin {
  let root = '';
  let outDir = '';
  return {
    name: 'service-worker',
    apply: 'build',
    configResolved(config) {
      root = config.root;
      outDir = join(config.root, config.build.outDir);
    },
    closeBundle() {
      const template = readFileSync(join(root, 'sw/sw.js'), 'utf8');
      const files = readdirSync(outDir, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile() && !['sw.js', 'robots.txt', '.DS_Store'].includes(entry.name))
        .map((entry) => join(entry.parentPath, entry.name))
        .sort();

      const hash = createHash('sha256').update(template);
      for (const file of files) hash.update(file.slice(outDir.length)).update(readFileSync(file));

      const urls = files
        .map((file) => `/${relative(outDir, file).split(sep).join('/')}`)
        .map((url) => (url === '/index.html' ? '/' : url));

      writeFileSync(
        join(outDir, 'sw.js'),
        template
          .replace("entite-timer-__VERSION__'", `entite-timer-${hash.digest('hex').slice(0, 12)}'`)
          .replace('= __ASSETS__', `= ${JSON.stringify(urls)}`),
      );
    },
  };
}

export default defineConfig({
  plugins: [tailwindcss(), serviceWorker()],
  build: { target: 'es2022' },
});
