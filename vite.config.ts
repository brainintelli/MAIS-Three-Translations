import { defineConfig } from 'vite';

// 相对路径输出，成品是一个可整体搬动的静态文件夹。
export default defineConfig({
  base: './',
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 1500 },
});
