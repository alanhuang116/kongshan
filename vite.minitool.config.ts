import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// 包内不带 webfont：把所有 styles/fonts.css 的引用换成空样式，字体走系统回退
const dropWebfonts = {
  name: 'minitool-drop-webfonts',
  enforce: 'pre' as const,
  resolveId(id: string) {
    if (/\/styles\/fonts\.css$/.test(id)) return '\0minitool-empty-fonts.css';
    return null;
  },
  load(id: string) {
    if (id === '\0minitool-empty-fonts.css') return '/* 小工具包内不带 webfont */';
    return null;
  },
};

// 小红书小工具构建：单文件经典脚本（IIFE）+ 独立 CSS，包内不放 webfont。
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
  plugins: [dropWebfonts, react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    outDir: 'dist-minitool',
    emptyOutDir: true,
    target: 'es2017',
    sourcemap: false,
    cssCodeSplit: false,
    assetsInlineLimit: 4096,
    lib: {
      entry: fileURLToPath(new URL('./src/minitool/main.tsx', import.meta.url)),
      name: 'Anlewo',
      formats: ['iife'],
      fileName: () => 'app.js',
      cssFileName: 'style',
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
        assetFileNames: 'assets/[name][extname]',
      },
    },
  },
});
