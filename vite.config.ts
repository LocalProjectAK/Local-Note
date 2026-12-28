import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const APP_ASSETS_EXTENSIONS = new Set([
  '.html',
  '.js',
  '.mjs',
  '.css',
  '.woff2',
  '.woff',
  '.ttf',
  '.png',
  '.svg',
  '.ico',
  '.webmanifest',
]);

function collectDistAssets(
  rootDir: string,
  currentDir: string,
  out: Array<{relPath: string; size: number}>,
): void {
  const entries = fs.readdirSync(currentDir, {withFileTypes: true});
  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      collectDistAssets(rootDir, fullPath, out);
      continue;
    }
    if (!entry.isFile()) continue;
    const rel = path.relative(rootDir, fullPath).split(path.sep).join('/');
    // Exclude app-assets.json itself (circular hash), SW script, workbox helpers, and source maps
    if (
      rel === 'app-assets.json' ||
      rel === 'sw.js' ||
      rel.endsWith('/sw.js') ||
      rel.endsWith('.map') ||
      /^workbox-.*\.js$/i.test(path.basename(rel))
    ) {
      continue;
    }
    const ext = path.extname(rel).toLowerCase();
    if (!APP_ASSETS_EXTENSIONS.has(ext)) continue;
    const stat = fs.statSync(fullPath);
    out.push({relPath: `./${rel}`, size: stat.size});
  }
}

function normalizeBasePath(raw?: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed || trimmed === '/') return '/';
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

export default defineConfig(() => {
  const base = normalizeBasePath(process.env.VITE_BASE_PATH);

  return {
    base,
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        registerType: 'prompt',
        manifestFilename: 'manifest.webmanifest',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: base,
          name: 'Local Note',
          short_name: 'Local Note',
          description:
            'Fast, 100% offline-first, AES-GCM encrypted local notebook for office staff, chemists, and scientists.',
          theme_color: '#0f172a',
          background_color: '#f8fafc',
          display: 'standalone',
          start_url: './?app=1',
          scope: base,
          icons: [
            {
              src: `${base}pwa-192x192.png`,
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${base}pwa-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${base}pwa-maskable-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        injectManifest: {
          globPatterns: [
            '**/*.{js,css,html,ico,png,svg,woff,woff2,mjs,webmanifest}',
          ],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      {
        name: 'emit-app-assets-manifest',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            const urlPath = (req.url ?? '').split('?')[0];
            if (urlPath.endsWith('/app-assets.json')) {
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.setHeader('Cache-Control', 'no-store');
              res.end(
                JSON.stringify({
                  buildId: 'dev',
                  assets: ['./index.html', './manifest.webmanifest'],
                }),
              );
              return;
            }
            next();
          });
        },
        writeBundle: {
          order: 'post',
          handler() {
            const distDir = path.resolve(__dirname, 'dist');
            if (!fs.existsSync(distDir)) return;
            const collected: Array<{relPath: string; size: number}> = [];
            collectDistAssets(distDir, distDir, collected);
            // Deduplicate and sort deterministically
            const byPath = new Map<string, number>();
            for (const item of collected) {
              byPath.set(item.relPath, item.size);
            }
            const sortedEntries = Array.from(byPath.entries()).sort(([a], [b]) =>
              a.localeCompare(b),
            );
            const hash = crypto.createHash('sha256');
            for (const [relPath, size] of sortedEntries) {
              hash.update(`${relPath}:${size}\n`);
            }
            const manifest = {
              buildId: hash.digest('hex').slice(0, 24),
              assets: sortedEntries.map(([relPath]) => relPath),
            };
            fs.writeFileSync(
              path.join(distDir, 'app-assets.json'),
              JSON.stringify(manifest, null, 2),
              'utf8',
            );
          },
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
