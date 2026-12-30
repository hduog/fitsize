import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// base './' để bản build chạy được ở bất kỳ thư mục nào (kể cả khi nhúng vào website của shop).
export default defineConfig({
  base: './',
  resolve: {
    alias: {
      // Dùng thẳng mã nguồn measure-core, không cần build trước.
      '@fitsize/measure-core': fileURLToPath(new URL('../../packages/measure-core/src/index.ts', import.meta.url)),
    },
  },
  build: {
    target: 'es2022',
    // Không gộp file wasm/model vào bundle; chúng nằm trong public/mediapipe.
    assetsInlineLimit: 0,
  },
  server: { host: true },
});
