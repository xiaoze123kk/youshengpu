import { defineConfig } from 'vite';
import { alphaTab } from '@coderline/alphatab-vite';
import { fileURLToPath, URL } from 'node:url';
import {webSourcePlugin} from './src/server/web-source-middleware';

export default defineConfig({
  plugins: [alphaTab(),webSourcePlugin()],
  clearScreen: false,
  optimizeDeps:{include:['pdf-lib'],exclude:['@sqlite.org/sqlite-wasm']},
  worker:{format:'es'},
  preview:{headers:{'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp'}},
  server: {
    headers:{'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp'},
    host: '127.0.0.1', port: 5173, strictPort: true,
    // Keep Vite's default private-file exclusions and protect source login profiles.
    fs:{deny:['.env','.env.*','*.{crt,pem,key,p12,pfx,cer,der}','.npmrc','.yarnrc.yml','**/.git/**','**/.cache/**']},
    watch:{ignored:['**/artifacts/**','**/.cache/**','**/src-tauri/target/**','**/src-tauri/gen/**']},
  },
  build: {
    rollupOptions: {
      input: {
        index: fileURLToPath(new URL('./index.html', import.meta.url)),
        verification: fileURLToPath(new URL('./verification.html', import.meta.url)),
        readerSpike: fileURLToPath(new URL('./reader-spike.html', import.meta.url)),
        practice: fileURLToPath(new URL('./practice.html', import.meta.url)),
        prototype: fileURLToPath(new URL('./prototype.html', import.meta.url)),
      },
    },
  },
});
