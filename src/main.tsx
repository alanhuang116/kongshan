import { createRoot } from 'react-dom/client';
import App from './app/App';

createRoot(document.getElementById('root')!).render(<App />);

// TapTap 版才锁竖屏（VITE_ANLEWO_TAPTAP=1 构建时才加载这个模块）；
// 正式站不带这个标志，连模块都不会打进包里，保持横屏不变。
if (import.meta.env.VITE_ANLEWO_TAPTAP === '1') void import('./app/portrait-lock').then((m) => m.lockPortrait());

// 同步（存档 + 笔迹）：关着的时候这一行什么都不做——连这个模块都不会加载
if (import.meta.env.VITE_ANLEWO_SYNC === '1') void import('./app/sync').then((m) => m.start());

// 首页五连击调试面板：仅开发态加载；正式构建两个条件都为假，整块连模块一起被摇掉
if (import.meta.env.DEV || import.meta.env.VITE_ANLEWO_DEV === '1') void import('./app/sync/devtools').then((m) => m.mount());

// 正式版才装离线缓存（开发时会碍事）
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // 头一回打开时页面上的文件是在缓存装好之前取的，再让缓存从头取一遍等于首开下两次（弱网下要多等好几秒）。
  // 所以只在页面已经被缓存接管（也就是来过一次之后）才补存；头一回来就用这次自己的网络请求顺手存进缓存（见 sw.js 的 fetch）。
  const revisited = !!navigator.serviceWorker.controller;
  window.addEventListener('load', () => {
    // 路径都相对页面所在的目录（可能在子目录下）
    const home = new URL('./', location.href).href;
    void navigator.serviceWorker.register(new URL('sw.js', home).href).then(() => navigator.serviceWorker.ready).then((reg) => {
      if (!revisited) return;
      // 来过一次之后：把这一趟用到的同源文件报给它补齐（新添的字体分片、图标等）
      const warm = () => reg.active?.postMessage({ type: 'warm', urls: [...new Set([home, ...performance.getEntriesByType('resource').map((e) => e.name).filter((u) => u.startsWith(location.origin))])] });
      warm(); setTimeout(warm, 15000);
    }).catch(() => { /* 装不上就在线用 */ });
  });
}
