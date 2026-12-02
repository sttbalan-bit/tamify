// Copies the production web build (dist/) into the Android app's bundled assets.
// Run after `npm run build`:  npm run android:sync
import { cpSync, rmSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';

const dist = path.resolve('dist');
const target = path.resolve('Android/app/src/main/assets');
if (!existsSync(path.join(dist, 'index.html'))) {
  console.error('dist/index.html missing — run `npm run build` first.');
  process.exit(1);
}
// Server bundle and PWA-only files are not needed inside the APK (assets are local already).
const SKIP = new Set(['server.cjs', 'server.cjs.map', 'sw.js', 'precache-manifest.json']);

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
for (const entry of readdirSync(dist)) {
  if (SKIP.has(entry)) continue;
  cpSync(path.join(dist, entry), path.join(target, entry), { recursive: true });
}
console.log(`[android:sync] ${dist} -> ${target}`);
