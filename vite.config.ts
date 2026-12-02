import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {createHash} from 'crypto';
import {readFileSync, writeFileSync, existsSync} from 'fs';
import {defineConfig, type Plugin} from 'vite';

// Emits precache-manifest.json listing every built asset so the service worker
// can cache the whole app (including lazily loaded chunks) for offline use.
// Also stamps dist/sw.js with a build hash so every deploy refreshes the cache.
function precacheManifest(): Plugin {
  let outDir = 'dist';
  let buildHash = 'dev';
  return {
    name: 'tamify-precache-manifest',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    generateBundle(_opts, bundle) {
      const files = Object.keys(bundle)
        .filter((f) => !f.endsWith('.map') && f !== 'index.html')
        .map((f) => `./${f}`)
        .sort();
      buildHash = createHash('sha256').update(files.join('|')).digest('hex').slice(0, 10);
      this.emitFile({ type: 'asset', fileName: 'precache-manifest.json', source: JSON.stringify(files) });
    },
    closeBundle() {
      const swPath = path.resolve(outDir, 'sw.js');
      if (existsSync(swPath)) {
        const sw = readFileSync(swPath, 'utf8').replace(/const VERSION = '[^']*';/, `const VERSION = 'tamify-${buildHash}';`);
        writeFileSync(swPath, sw);
      }
    },
  };
}

export default defineConfig(() => {
  return {
    base: './',
    plugins: [react(), tailwindcss(), precacheManifest()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
