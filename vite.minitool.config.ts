import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// 小红书小工具构建：单文件经典脚本（IIFE）+ 独立 CSS，字体随包（woff2 按 unicode-range 分片）。
// 与主构建（vite.config.ts）互不影响：主构建仍是 GitHub Pages 用的多分包 ES module。
export default defineConfig({
  base: './',
  // public/ 里是 PWA 用的 sw.js、manifest 与图标，小工具包不需要，也不允许 sw.js 这类残留
  publicDir: false,
  define: {
    __MINITOOL__: 'true',
    // 小工具包内没有 audio/xinjing.mp3，探测分支整段不生效
    __KS_HAS_XINJING__: 'false',
  },
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    outDir: 'dist-minitool',
    emptyOutDir: true,
    target: 'es2017',
    sourcemap: false,
    cssCodeSplit: false,
    // 字体必须落成独立 woff2 文件：lib 模式会无条件把资源 base64 内联进 CSS，
    // 7.8MiB 字体被撑成 19.9MiB CSS，zip 直接超限；改用普通构建 + iife 输出可控
    assetsInlineLimit: 0,
    modulePreload: false,
    rollupOptions: {
      input: fileURLToPath(new URL('./src/minitool/main.tsx', import.meta.url)),
      output: {
        format: 'iife',
        name: 'Anlewo',
        inlineDynamicImports: true,
        entryFileNames: 'app.js',
        chunkFileNames: 'assets/[name].js',
        assetFileNames: (info) =>
          info.names?.[0]?.endsWith('.css') ? 'assets/style.css' : 'assets/[name][extname]',
      },
    },
  },
});
