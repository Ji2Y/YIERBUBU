import { createReadStream, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

// The camera presence detector runs MediaPipe entirely on-device. Serve its WASM runtime
// from node_modules in dev and copy it into the bundle at build time, so nothing is
// fetched from a CDN at runtime.
const mediapipeWasmDir = join('node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const mediapipeWasmFiles = ['vision_wasm_internal.js', 'vision_wasm_internal.wasm'];

function mediapipeWasm(): Plugin {
  return {
    name: 'yierbubu-mediapipe-wasm',
    configureServer(server) {
      server.middlewares.use('/mediapipe', (req, res, next) => {
        const name = (req.url ?? '').split('?')[0].replace(/^\//, '');
        if (!mediapipeWasmFiles.includes(name)) return next();
        res.setHeader('Content-Type', name.endsWith('.wasm') ? 'application/wasm' : 'text/javascript');
        createReadStream(join(mediapipeWasmDir, name)).pipe(res);
      });
    },
    generateBundle() {
      for (const name of mediapipeWasmFiles) {
        this.emitFile({ type: 'asset', fileName: `mediapipe/${name}`, source: readFileSync(join(mediapipeWasmDir, name)) });
      }
    },
  };
}

export default defineConfig({
  plugins: [mediapipeWasm()],
  build: {
    outDir: 'dist/frontend',
    rollupOptions: {
      input: ['index.html', 'settings.html', 'pet-menu.html', 'update.html'],
    },
  },
  server: {
    host: '127.0.0.1',
    port: 1420,
    strictPort: true,
    watch: {
      ignored: ['**/src-tauri/**', '**/KuroCat/**', '**/study/**'],
    },
  },
});
