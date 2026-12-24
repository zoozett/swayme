import { defineConfig } from 'vite';

export default defineConfig({
  root: 'app',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    assetsInlineLimit: 0, // 글꼴 조각을 CSS에 끼워 넣지 않는다
    modulePreload: { polyfill: false },
    chunkSizeWarningLimit: 400,
  },
});
