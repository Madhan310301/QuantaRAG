import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const port = Number(process.env.PORT || '5173');
const basePath = process.env.BASE_PATH || '/';

const pdfjs = path.dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
const FOLDERS = ['wasm', 'cmaps', 'standard_fonts'];

/** PDF.js loads some helper files by name while drawing a page, so they are served as they are. */
function pdfHelpers(): Plugin {
  return {
    name: 'pdf-helpers',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const m = req.url?.split('?')[0].match(/\/pdfjs\/(\w+)\/([\w.-]+)$/);
        const file = m && FOLDERS.includes(m[1]) ? path.join(pdfjs, m[1], m[2]) : '';
        if (!file || !fs.existsSync(file)) return next();
        if (file.endsWith('.wasm')) res.setHeader('Content-Type', 'application/wasm');
        if (file.endsWith('.js')) res.setHeader('Content-Type', 'text/javascript');
        fs.createReadStream(file).pipe(res);
      });
    },
    generateBundle() {
      for (const folder of FOLDERS)
        for (const name of fs.readdirSync(path.join(pdfjs, folder)))
          this.emitFile({ type: 'asset', fileName: `pdfjs/${folder}/${name}`, source: fs.readFileSync(path.join(pdfjs, folder, name)) });
    },
  };
}

export default defineConfig({
  base: basePath,
  plugins: [react(), pdfHelpers()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
      '@assets': path.resolve(import.meta.dirname, '..', '..', 'attached_assets'),
    },
    dedupe: ['react', 'react-dom'],
  },
  root: path.resolve(import.meta.dirname),
  build: {
    outDir: path.resolve(import.meta.dirname, 'dist/public'),
    emptyOutDir: true,
  },
  server: { port, strictPort: true, host: '0.0.0.0', allowedHosts: true, fs: { allow: ['../..'] } },
  preview: { port, host: '0.0.0.0', allowedHosts: true },
});
